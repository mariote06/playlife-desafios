// Test doubles for the pod transport layer and timers.
export class FakeLink {
  constructor(id) {
    this.id = id;
    this.name = 'BlazePod';
    this.writes = [];
    this._tap = [];
    this._disc = [];
  }
  async setColor(bytes) { this.writes.push([...bytes]); }
  onTap(cb) { this._tap.push(cb); }
  onDisconnect(cb) { this._disc.push(cb); }
  async disconnect() { this.drop(); }
  tap(state, elapsedMs) {
    const t = { state, elapsedMs, lit: state === 0x21 || state === 0x25 };
    this._tap.forEach((cb) => cb(t));
  }
  drop() { this._disc.forEach((cb) => cb()); }
}

export class FakeTransport {
  constructor(ids = []) { this.ids = [...ids]; this.links = []; }
  async pickAndConnect() {
    const id = this.ids.length ? this.ids.shift() : `pod-${this.links.length + 1}`;
    const link = new FakeLink(id);
    this.links.push(link);
    return link;
  }
}

export const noSleep = () => Promise.resolve();
