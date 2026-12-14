import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAuthPayload, encodeColor, decodeTap, TAP, COMPANY_ID } from '../src/pods/protocol.js';

const hex = (s) => Uint8Array.from(s.match(/../g).map((h) => parseInt(h, 16)));
const dv = (s) => new DataView(hex(s).buffer);

test('company id is Coyotta 0x09D7', () => assert.equal(COMPANY_ID, 0x09d7));
test('auth payload matches reference vector', () => {
  assert.deepEqual([...computeAuthPayload(hex('5A01DEADBEEF'))], [0x73, 0x65, 0x61, 0x03, 0x48, 0x60, 0xb6]);
});
test('auth for real pod FD:AC (8C011437FBA1)', () => {
  assert.deepEqual([...computeAuthPayload(hex('8C011437FBA1'))], [0x73, 0x65, 0x61, 0xa1, 0x82, 0x86, 0xed]);
});
test('auth uses only last 5 bytes', () => {
  assert.deepEqual(computeAuthPayload(hex('AC01654AEFB9')), computeAuthPayload(hex('AD01654AEFB9')));
});
test('auth rejects short data', () => assert.throws(() => computeAuthPayload(hex('01020304'))));
test('colour is G,B,R with optional off-on-tap', () => {
  assert.deepEqual([...encodeColor(255, 90, 0)], [90, 0, 255]);
  assert.deepEqual([...encodeColor(255, 0, 0, true)], [0, 0, 255, 1]);
});
test('decodeTap reads state and little-endian ms', () => {
  assert.deepEqual(decodeTap(dv('25A8610000000000')), { state: TAP.LIT_OFF, elapsedMs: 25000, lit: true });
  assert.equal(decodeTap(dv('0000000000000000')).lit, false);
  assert.equal(decodeTap(dv('2110000000000000')).lit, true);
});
