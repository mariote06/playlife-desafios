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

// Deterministic timers. advance() runs due timers in order and lets promises settle.
export class FakeClock {
  constructor() { this.t = 0; this.timers = []; this.seq = 0; }
  now() { return this.t; }
  setTimeout(fn, ms) { const id = ++this.seq; this.timers.push({ id, at: this.t + Math.max(0, ms), fn }); return id; }
  clearTimeout(id) { this.timers = this.timers.filter((x) => x.id !== id); }
  async settle() { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); }
  async advance(ms) {
    const end = this.t + ms;
    await this.settle();
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = this.timers[0];
      if (!next || next.at > end) break;
      this.timers.shift();
      this.t = next.at;
      next.fn();
      await this.settle();
    }
    this.t = end;
    await this.settle();
  }
}

// Kit double that remembers which pods are lit and in which colour.
export class FakeKit {
  constructor(numbers) { this.nums = numbers; this.lit = new Map(); this.log = []; this.l = { tap: [], disconnect: [] }; }
  numbers() { return [...this.nums]; }
  on(e, cb) { this.l[e].push(cb); }
  async setColor(n, rgb, { offOnTap = false } = {}) {
    this.log.push({ n, rgb: [...rgb], offOnTap });
    if (rgb.every((v) => v === 0)) this.lit.delete(n); else this.lit.set(n, { rgb: [...rgb], offOnTap });
  }
  async allOff() { this.log.push('off'); this.lit.clear(); }
  tap(n, state = 0x25, ms = 300) {
    const t = { state, elapsedMs: ms, lit: state === 0x21 || state === 0x25 };
    if (t.lit && this.lit.get(n)?.offOnTap) this.lit.delete(n);
    this.l.tap.forEach((cb) => cb(n, t));
  }
  litWith(rgb) { return [...this.lit].filter(([, v]) => v.rgb.join() === rgb.join()).map(([n]) => n); }
  drop(n) { this.nums = this.nums.filter((x) => x !== n); this.l.disconnect.forEach((cb) => cb(n)); }
}

export function seededRng(seed = 42) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
