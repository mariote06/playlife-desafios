import { test } from 'node:test';
import assert from 'node:assert/strict';
import { disposicaoPreset, PRESETS } from '../src/ui/esquema.js';

const dist = (p) => Math.hypot(p.x, p.y);

test('leque: n pods on an arc at the given distance, numbered 1..n', () => {
  for (let n = 1; n <= 6; n++) {
    const d = disposicaoPreset('leque', n, 3);
    assert.equal(d.pods.length, n);
    assert.deepEqual(d.pods.map((p) => p.n), Array.from({ length: n }, (_, i) => i + 1));
    d.pods.forEach((p) => assert.ok(Math.abs(dist(p) - 3) < 0.01));
    assert.equal(d.distanciaM, 3);
  }
});

test('linha: pods in a row at y = distance, spaced 1 m apart, centred', () => {
  const d = disposicaoPreset('linha', 4, 2);
  assert.deepEqual(d.pods.map((p) => p.y), [2, 2, 2, 2]);
  assert.deepEqual(d.pods.map((p) => p.x), [-1.5, -0.5, 0.5, 1.5]);
});

test('circulo: pods around the client at the given distance', () => {
  const d = disposicaoPreset('circulo', 6, 2);
  d.pods.forEach((p) => assert.ok(Math.abs(dist(p) - 2) < 0.01));
  assert.equal(new Set(d.pods.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)).size, 6);
});

test('presets have Portuguese labels', () => {
  assert.deepEqual(Object.keys(PRESETS), ['leque', 'linha', 'circulo']);
  assert.equal(PRESETS.leque, 'Leque à frente');
});

test('bases are added last, flagged, close to the client', () => {
  const d = disposicaoPreset('leque', 3, 3, 2);
  assert.equal(d.pods.length, 5);
  assert.deepEqual(d.pods.map((p) => !!p.base), [false, false, false, true, true]);
  assert.deepEqual(d.pods.map((p) => p.n), [1, 2, 3, 4, 5]);
  d.pods.filter((p) => p.base).forEach((p) => assert.ok(Math.hypot(p.x, p.y) < 1));
  assert.equal(d.bases, 2);
});
