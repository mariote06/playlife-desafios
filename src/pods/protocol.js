// BlazePod BLE protocol (reverse-engineered: github.com/sasodoma/blazepod-hacking).
// Verified against Playlife pods on 2026-12-14.

export const COMPANY_ID = 0x09d7; // Coyotta

export const UUID = {
  UART_SERVICE: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  UART_RX: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  COLOR_SERVICE: '50c97bfa-4cb8-4c84-b745-0e58a0280cd6',
  COLOR_CHAR: '50c912a2-4cb8-4c84-b745-0e58a0280cd6',
  TAP_SERVICE: '50c928bd-4cb8-4c84-b745-0e58a0280cd6',
  TAP_CHAR: '50c9727e-4cb8-4c84-b745-0e58a0280cd6',
};

export const TAP = { OFF: 0x00, LIT_STAY: 0x21, LIT_OFF: 0x25 };

// Auth: "sea" + custom CRC32 over bytes 1..4 of the last 5 manufacturer-data bytes,
// with the polynomial offset by the first of those 5 bytes.
// The advertisement changes on every pod restart, so this must run at connect time.
export function computeAuthPayload(mfr) {
  if (!mfr || mfr.length < 5) throw new Error('manufacturer data too short');
  const tail = mfr.slice(-5);
  const poly = (0xedb88321 + (tail[0] % 50)) >>> 0;
  let crc = 0xffffffff;
  for (let i = 1; i < 5; i++) {
    crc = (crc ^ tail[i]) >>> 0;
    for (let j = 0; j < 8; j++) crc = crc & 1 ? ((crc >>> 1) ^ poly) >>> 0 : crc >>> 1;
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  crc = (crc + ((crc << 3) >>> 0)) >>> 0;
  crc = (crc ^ (crc >>> 11)) >>> 0;
  crc = (crc + ((crc << 15) >>> 0)) >>> 0;
  return new Uint8Array([0x73, 0x65, 0x61, crc & 0xff, (crc >>> 8) & 0xff, (crc >>> 16) & 0xff, (crc >>> 24) & 0xff]);
}

// Pods expect G, B, R; optional 4th byte 0x01 turns the pod off when tapped.
export function encodeColor(r, g, b, offOnTap = false) {
  return new Uint8Array(offOnTap ? [g, b, r, 1] : [g, b, r]);
}

export function decodeTap(view) {
  const state = view.getUint8(0);
  return { state, elapsedMs: view.getUint32(1, true), lit: state === TAP.LIT_STAY || state === TAP.LIT_OFF };
}
