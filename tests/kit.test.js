import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from '../src/pods/kit.js';
import { FakeTransport, noSleep } from './helpers/fakes.js';

async function kitWith(n, ids) {
  const tr = new FakeTransport(ids);
  const kit = new Kit(tr, { sleep: noSleep });
  for (let i = 0; i < n; i++) await kit.addPod();
  return { kit, tr };
}

test('pods are numbered 1..n in connection order', async () => {
  const tr = new FakeTransport();
  const kit = new Kit(tr, { sleep: noSleep });
  assert.equal(await kit.addPod(), 1);
  assert.equal(await kit.addPod(), 2);
  assert.equal(kit.size, 2);
});

test('same pod twice is rejected', async () => {
  const { kit } = await kitWith(1, ['a', 'a']);
  await assert.rejects(kit.addPod(), /POD_REPETIDO/);
  assert.equal(kit.size, 1);
});

test('a 7th pod is rejected', async () => {
  const { kit } = await kitWith(6);
  await assert.rejects(kit.addPod(), /KIT_CHEIO/);
});

test('setColor writes GBR bytes to that pod only', async () => {
  const { kit, tr } = await kitWith(3);
  await kit.setColor(2, [0, 255, 0], { offOnTap: true });
  assert.deepEqual(tr.links[1].writes, [[255, 0, 0, 1]]);
  assert.equal(tr.links[0].writes.length, 0);
});

test('taps are emitted with the pod number', async () => {
  const { kit, tr } = await kitWith(3);
  const got = [];
  kit.on('tap', (n, t) => got.push([n, t.elapsedMs, t.lit]));
  tr.links[2].tap(0x25, 312);
  assert.deepEqual(got, [[3, 312, true]]);
});

test('a dropped pod emits disconnect and leaves the kit', async () => {
  const { kit, tr } = await kitWith(2);
  const got = [];
  kit.on('disconnect', (n) => got.push(n));
  tr.links[0].drop();
  assert.deepEqual(got, [1]);
  assert.equal(kit.size, 1);
  assert.deepEqual(kit.numbers(), [2]);
});

test('missingFor explains what is missing', async () => {
  const { kit } = await kitWith(4);
  assert.equal(kit.missingFor(5), 'Faltam 1 pods ligados (4/5)');
  assert.equal(kit.missingFor(4), null);
});

test('identify blinks pod n exactly n times in white', async () => {
  const { kit, tr } = await kitWith(3);
  await kit.identify();
  const on = (l) => l.writes.filter((w) => w[0] === 255 && w[1] === 255 && w[2] === 255).length;
  assert.deepEqual(tr.links.map(on), [1, 2, 3]);
  tr.links.forEach((l) => assert.deepEqual(l.writes.at(-1), [0, 0, 0]));
});

test('allOff turns every pod off', async () => {
  const { kit, tr } = await kitWith(2);
  await kit.allOff();
  tr.links.forEach((l) => assert.deepEqual(l.writes, [[0, 0, 0]]));
});

test('a preferred number is used when free', async () => {
  const tr = new FakeTransport(['a', 'b']);
  const kit = new Kit(tr, { sleep: noSleep });
  assert.equal(await kit.addPod({ numero: 4 }), 4);
  assert.equal(await kit.addPod({ numero: 4 }), 1);
});

test('numbers are remembered per pod id', async () => {
  const memoria = new Map();
  const tr = new FakeTransport(['a', 'b']);
  const kit = new Kit(tr, { sleep: noSleep, memoria });
  await kit.addPod();
  await kit.addPod();
  assert.deepEqual([...memoria], [['a', 1], ['b', 2]]);
  const kit2 = new Kit(new FakeTransport(['b', 'a']), { sleep: noSleep, memoria });
  assert.equal(await kit2.addPod(), 2);
  assert.equal(await kit2.addPod(), 1);
});
