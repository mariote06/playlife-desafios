// A kit of up to 6 numbered pods on top of a PodTransport.
import { encodeColor } from './protocol.js';

export const MAX_PODS = 6;
const WHITE = [255, 255, 255];
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Kit {
  // memoria: Map-like (get/set) pod id -> number, so each pod keeps its number across sessions.
  constructor(transport, { sleep = realSleep, memoria = null } = {}) {
    this.transport = transport;
    this.sleep = sleep;
    this.memoria = memoria;
    this.pods = new Map(); // n -> link
    this.listeners = { tap: [], disconnect: [] };
  }

  get size() { return this.pods.size; }
  numbers() { return [...this.pods.keys()].sort((a, b) => a - b); }

  on(event, cb) { this.listeners[event].push(cb); }
  emit(event, ...args) { this.listeners[event].forEach((cb) => cb(...args)); }

  // Lowest free number, so a pod that reconnects after a drop fills its old slot.
  nextNumber() {
    for (let n = 1; n <= MAX_PODS; n++) if (!this.pods.has(n)) return n;
    return null;
  }

  async addPod(options) {
    if (this.size >= MAX_PODS) throw new Error('KIT_CHEIO');
    const link = await this.transport.pickAndConnect(options);
    if ([...this.pods.values()].some((l) => l.id === link.id)) throw new Error('POD_REPETIDO');
    const preferido = options?.numero ?? this.memoria?.get(link.id);
    const n = preferido >= 1 && preferido <= MAX_PODS && !this.pods.has(preferido) ? preferido : this.nextNumber();
    this.memoria?.set(link.id, n);
    this.pods.set(n, link);
    link.onTap((tap) => this.emit('tap', n, tap));
    link.onDisconnect(() => {
      if (this.pods.get(n) !== link) return;
      this.pods.delete(n);
      this.emit('disconnect', n);
    });
    return n;
  }

  async setColor(n, [r, g, b], { offOnTap = false } = {}) {
    const link = this.pods.get(n);
    if (link) await link.setColor(encodeColor(r, g, b, offOnTap));
  }

  async allOff() {
    await Promise.all(this.numbers().map((n) => this.setColor(n, [0, 0, 0])));
  }

  // Pod n blinks n times so the TEF can place it at position n.
  async identify({ onMs = 300, offMs = 200 } = {}) {
    await Promise.all(this.numbers().map(async (n) => {
      for (let i = 0; i < n; i++) {
        await this.setColor(n, WHITE);
        await this.sleep(onMs);
        await this.setColor(n, [0, 0, 0]);
        await this.sleep(offMs);
      }
    }));
  }

  missingFor(count) {
    return this.size >= count ? null : `Faltam ${count - this.size} pods ligados (${this.size}/${count})`;
  }

  async disconnectAll() {
    await Promise.all([...this.pods.values()].map((l) => l.disconnect().catch(() => {})));
  }
}
