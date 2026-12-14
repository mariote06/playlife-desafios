import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motor } from '../src/desafios/motor.js';
import { novoExercicio, PALETA } from '../src/desafios/modelo.js';
import { FakeClock, FakeKit, seededRng } from './helpers/fakes.js';

function setup(campos, pods = 5) {
  const ex = { ...novoExercicio(), ...campos };
  ex.disposicao = { distanciaM: 1, pods: Array.from({ length: pods }, (_, i) => ({ n: i + 1, x: i, y: 1 })) };
  ex.intervalos = campos.intervalos || { blocos: 1, trabalhoS: 30, descansoS: 0 };
  const clock = new FakeClock();
  const kit = new FakeKit(ex.disposicao.pods.map((p) => p.n));
  const motor = new Motor({ kit, exercicio: ex, clock, rng: seededRng(11) });
  return { clock, kit, motor };
}

test('cores: every pod lit in a distinct palette colour, target announced', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'cores' });
  const alvos = [];
  motor.on('alvo', (a) => alvos.push(a));
  motor.iniciar();
  await clock.advance(3000);
  const cores = [...kit.lit.values()].map((v) => v.rgb.join());
  assert.equal(kit.lit.size, 5);
  assert.equal(new Set(cores).size, 5);
  [...kit.lit.values()].forEach((v) => assert.equal(v.offOnTap, false));
  assert.equal(alvos.length, 1);
  assert.ok(PALETA.some((p) => p.nome === alvos[0].nome && p.rgb.join() === alvos[0].cor.join()));
  assert.equal(kit.litWith(alvos[0].cor).length, 1);
});

test('cores: right pod scores, wrong pod is an error, both reshuffle; score = hits - errors', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'cores' });
  let alvo;
  motor.on('alvo', (a) => { alvo = a; });
  const fim = motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 4; i++) { kit.tap(kit.litWith(alvo.cor)[0], 0x21, 300); await clock.advance(10); }
  const errado = [...kit.lit.keys()].find((n) => n !== kit.litWith(alvo.cor)[0]);
  const antes = alvo;
  kit.tap(errado, 0x21, 300);
  await clock.advance(10);
  assert.notEqual(alvo, antes);
  await clock.advance(30000);
  const r = await fim;
  assert.equal(r.erros, 1);
  assert.equal(r.pontuacao, 3);
});

test('cores: taps on unlit pods are ignored', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'cores' });
  const fim = motor.iniciar();
  await clock.advance(3000);
  kit.tap(2, 0x00, 0);
  await clock.advance(30000);
  const r = await fim;
  assert.equal(r.toques.length, 0);
});

test('cores: tempo_n counts time to N correct taps', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'cores', pontuacao: 'tempo_n', nToques: 3 });
  let alvo;
  motor.on('alvo', (a) => { alvo = a; });
  const fim = motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 3; i++) { await clock.advance(400); kit.tap(kit.litWith(alvo.cor)[0], 0x21, 400); }
  const r = await fim;
  assert.equal(r.pontuacao, 1200);
});

test('sequencia: pods light one at a time in the given order, looping', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'sequencia', sequencia: [2, 4, 1] });
  motor.iniciar();
  await clock.advance(3000);
  const vistos = [];
  for (let i = 0; i < 6; i++) {
    assert.equal(kit.lit.size, 1);
    const n = [...kit.lit.keys()][0];
    vistos.push(n);
    kit.tap(n);
    await clock.advance(10);
  }
  assert.deepEqual(vistos, [2, 4, 1, 2, 4, 1]);
});

test('todos: all light, each tap clears one, then all relight', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'todos' }, 4);
  const fim = motor.iniciar();
  await clock.advance(3000);
  assert.equal(kit.lit.size, 4);
  for (const n of [3, 1, 4]) { kit.tap(n); await clock.advance(10); }
  assert.deepEqual([...kit.lit.keys()], [2]);
  kit.tap(3); // already off: ignored
  kit.tap(2);
  await clock.advance(10);
  assert.equal(kit.lit.size, 4);
  await clock.advance(30000);
  assert.equal((await fim).pontuacao, 4);
});

test('stroop palavra: the word names the target, the background is another lit colour', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'cores', stroop: 'palavra' });
  const alvos = [];
  motor.on('alvo', (a) => alvos.push(a));
  const fim = motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 20; i++) {
    const a = alvos.at(-1);
    assert.equal(a.palavra, a.nome);
    assert.notEqual(a.fundo.join(), a.cor.join());
    assert.equal(kit.litWith(a.fundo).length, 1, 'background colour is on another pod');
    kit.tap(kit.litWith(a.cor)[0], 0x21, 300);
    await clock.advance(10);
  }
  await clock.advance(30000);
  assert.equal((await fim).pontuacao, 20);
});

test('stroop fundo: the background is the target, the word names another lit colour', async () => {
  const { clock, kit, motor } = setup({ acendimento: 'cores', stroop: 'fundo' });
  const alvos = [];
  motor.on('alvo', (a) => alvos.push(a));
  motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 20; i++) {
    const a = alvos.at(-1);
    assert.equal(a.fundo.join(), a.cor.join());
    assert.notEqual(a.palavra, a.nome);
    assert.ok(PALETA.some((p) => p.nome === a.palavra && kit.litWith(p.rgb).length === 1));
    kit.tap(kit.litWith(a.cor)[0], 0x21, 300);
    await clock.advance(10);
  }
});

test('without stroop, word and background both show the target', async () => {
  const { clock, motor } = setup({ acendimento: 'cores' });
  let a;
  motor.on('alvo', (x) => { a = x; });
  motor.iniciar();
  await clock.advance(3000);
  assert.equal(a.palavra, a.nome);
  assert.equal(a.fundo.join(), a.cor.join());
});
