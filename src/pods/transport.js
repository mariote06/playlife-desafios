// PodTransport: how the app reaches pods. Web Bluetooth today; a Capacitor
// transport can replace it (same pickAndConnect/PodLink contract) if iPhone needs it.
import { COMPANY_ID, UUID, computeAuthPayload, decodeTap } from './protocol.js';

/**
 * @typedef {Object} PodLink
 * @property {string} id
 * @property {string} name
 * @property {(bytes: Uint8Array) => Promise<void>} setColor
 * @property {(cb: (tap: {state:number, elapsedMs:number, lit:boolean}) => void) => void} onTap
 * @property {(cb: () => void) => void} onDisconnect
 * @property {() => Promise<void>} disconnect
 */

// Chrome rejects a GATT write while another is in progress on the same device,
// so each pod's writes go through a promise chain.
export function serializar(fn) {
  let fila = Promise.resolve();
  return (...args) => {
    const r = fila.then(() => fn(...args));
    fila = r.catch(() => {});
    return r;
  };
}

export class PodTransport {
  /** @returns {Promise<PodLink>} */
  async pickAndConnect() { throw new Error('not implemented'); }
}

export class WebBluetoothTransport extends PodTransport {
  constructor({ adTimeoutMs = 10000, log = () => {} } = {}) {
    super();
    this.adTimeoutMs = adTimeoutMs;
    this.log = log;
  }

  static available() { return typeof navigator !== 'undefined' && !!navigator.bluetooth; }

  // Pods this site was already allowed to use (no chooser). Empty if the browser lacks getDevices().
  async conhecidos() {
    if (!WebBluetoothTransport.available() || !navigator.bluetooth.getDevices) return [];
    try {
      return (await navigator.bluetooth.getDevices()).filter((d) => d.name === 'BlazePod');
    } catch {
      return [];
    }
  }

  // Step 1: the TEF picks a pod in the browser chooser.
  async pick() {
    if (!WebBluetoothTransport.available()) throw new Error('SEM_BLUETOOTH');
    return navigator.bluetooth.requestDevice({
      filters: [{ name: 'BlazePod' }],
      optionalServices: [UUID.UART_SERVICE, UUID.COLOR_SERVICE, UUID.TAP_SERVICE],
      optionalManufacturerData: [COMPANY_ID],
    });
  }

  // Step 2: read the current advertisement (it changes on every pod restart).
  async readManufacturerData(device) {
    if (!device.watchAdvertisements) throw new Error('SEM_ANUNCIO');
    return new Promise((resolve, reject) => {
      const ac = new AbortController();
      const timer = setTimeout(() => { ac.abort(); reject(new Error('SEM_ANUNCIO')); }, this.adTimeoutMs);
      const onAd = (ev) => {
        const data = ev.manufacturerData && ev.manufacturerData.get(COMPANY_ID);
        if (!data || data.byteLength < 5) return;
        clearTimeout(timer);
        ac.abort();
        device.removeEventListener('advertisementreceived', onAd);
        resolve(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      };
      device.addEventListener('advertisementreceived', onAd);
      device.watchAdvertisements({ signal: ac.signal }).catch((e) => {
        if (e.name === 'AbortError') return;
        clearTimeout(timer);
        reject(new Error('SEM_ANUNCIO'));
      });
    });
  }

  // Step 3: connect, authenticate, subscribe to taps.
  async connect(device, mfr) {
    const server = await device.gatt.connect();
    const svc = (s) => server.getPrimaryService(s);
    const uart = await (await svc(UUID.UART_SERVICE)).getCharacteristic(UUID.UART_RX);
    await uart.writeValueWithResponse(computeAuthPayload(mfr));
    const color = await (await svc(UUID.COLOR_SERVICE)).getCharacteristic(UUID.COLOR_CHAR);
    const tapChar = await (await svc(UUID.TAP_SERVICE)).getCharacteristic(UUID.TAP_CHAR);
    const tapCbs = [];
    const discCbs = [];
    tapChar.addEventListener('characteristicvaluechanged', (ev) => {
      const tap = decodeTap(ev.target.value);
      tapCbs.forEach((cb) => cb(tap));
    });
    await tapChar.startNotifications();
    device.addEventListener('gattserverdisconnected', () => discCbs.forEach((cb) => cb()));
    const escrever = serializar((bytes) => color.writeValueWithoutResponse(bytes));
    return {
      id: device.id,
      name: device.name || 'BlazePod',
      setColor: (bytes) => escrever(bytes).catch(() => {}), // a lost colour write must not stop an attempt
      onTap: (cb) => tapCbs.push(cb),
      onDisconnect: (cb) => discCbs.push(cb),
      disconnect: async () => { if (device.gatt.connected) device.gatt.disconnect(); },
    };
  }

  // manualMfr: bytes typed by the TEF when the browser cannot read advertisements.
  async pickAndConnect({ device, manualMfr } = {}) {
    const dev = device || (await this.pick());
    const mfr = manualMfr || (await this.readManufacturerData(dev).catch((e) => {
      e.device = dev; // lets the UI retry with manual data without re-picking
      throw e;
    }));
    return this.connect(dev, mfr);
  }
}
