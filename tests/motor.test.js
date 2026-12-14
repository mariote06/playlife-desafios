import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motor } from '../src/desafios/motor.js';
import { novoExercicio } from '../src/desafios/modelo.js';
import { FakeClock, FakeKit, seededRng } from './helpers/fakes.js';

const GREEN = [0, 255, 0];
const RED = [255, 0, 0];

function setup(cfg = {}, pods = 3) {
  const ex = Object.assign(novoExercicio(), cfg);
  ex.disposicao = { distanciaM: 3, pods: Array.from({ length: pods }, (_, i) => ({ n: i + 1, x: i, y: 1 })) };
  if (cfg.intervalos) ex.intervalos = cfg.intervalos;
  const clock = new FakeClock();
  const kit = new FakeKit(ex.disposicao.pods.map((p) => p.n));
  const motor = new Motor({ kit, exercicio: ex, clock, rng: seededRng(7) });
  return { ex, clock, kit, motor };
}
const target = (kit) => kit.litWith(GREEN)[0];

test('countdown of 3 s before anything lights', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 1, trabalhoS: 30, descansoS: 0 } });
  const fases = [];
  motor.on('estado', (e) => fases.push(e.fase));
  motor.iniciar();
  await clock.advance(2999);
  assert.equal(kit.lit.size, 0);
  await clock.advance(1);
  assert.equal(kit.lit.size, 1);
  assert.deepEqual(fases, ['contagem', 'trabalho']);
});

test('toques_tempo counts valid hits in the work time', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 1, trabalhoS: 30, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 12; i++) { kit.tap(target(kit), 0x25, 300 + i); await clock.advance(1000); }
  await clock.advance(30000);
  const r = await fim;
  assert.equal(r.estado, 'concluida');
  assert.equal(r.pontuacao, 12);
  assert.equal(r.toques.filter((t) => t.acerto).length, 12);
  assert.equal(r.mediaMs, 305.5);
});

test('taps on unlit pods and on non-target pods are ignored', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 1, trabalhoS: 10, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(3000);
  const t = target(kit);
  const other = [1, 2, 3].find((n) => n !== t);
  kit.tap(t, 0x00, 0);
  kit.tap(other, 0x25, 200);
  await clock.advance(10000);
  const r = await fim;
  assert.equal(r.pontuacao, 0);
  assert.equal(r.toques.length, 0);
});

test('a second tap on the same pod does not score twice', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 1, trabalhoS: 10, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(3000);
  const t = target(kit);
  kit.tap(t, 0x25, 250);
  kit.tap(t, 0x25, 260);
  await clock.advance(10000);
  assert.equal((await fim).pontuacao, 1);
});

test('the same pod is never lit twice in a row', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 1, trabalhoS: 60, descansoS: 0 } });
  motor.iniciar();
  await clock.advance(3000);
  let prev = target(kit);
  for (let i = 0; i < 40; i++) {
    kit.tap(prev, 0x25, 200);
    await clock.advance(10);
    const now = target(kit);
    assert.notEqual(now, prev);
    prev = now;
  }
});

test('tempo_n scores the time to N hits', async () => {
  const { clock, kit, motor } = setup({ pontuacao: 'tempo_n', nToques: 5, intervalos: { blocos: 1, trabalhoS: 0, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 5; i++) { await clock.advance(500); kit.tap(target(kit), 0x25, 500); }
  const r = await fim;
  assert.equal(r.estado, 'concluida');
  assert.equal(r.pontuacao, 2500);
});

test('tempo_n gives up after 120 s', async () => {
  const { clock, motor } = setup({ pontuacao: 'tempo_n', nToques: 5, intervalos: { blocos: 1, trabalhoS: 0, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(3000 + 120000);
  assert.equal((await fim).estado, 'interrompida');
});

test('precisao: hits minus errors, distractors expire', async () => {
  const { clock, kit, motor } = setup({ pontuacao: 'precisao', ratioDistrator: 0.5, distratorMs: 1500, intervalos: { blocos: 1, trabalhoS: 60, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(3000);
  let hits = 0, errs = 0, expired = 0;
  while (hits < 4 || errs < 1 || expired < 1) {
    const g = kit.litWith(GREEN)[0];
    const r = kit.litWith(RED)[0];
    if (g) { kit.tap(g, 0x25, 400); hits++; await clock.advance(10); }
    else if (r && errs < 1) { kit.tap(r, 0x25, 400); errs++; await clock.advance(10); }
    else if (r) { await clock.advance(1500); expired++; }
    if (clock.now() > 50000) break;
  }
  await clock.advance(60000);
  const res = await fim;
  assert.equal(res.erros, errs);
  assert.equal(res.pontuacao, Math.max(0, hits - errs));
  assert.ok(expired >= 1);
});

test('intervals: blocks summed, all off during rest', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 3, trabalhoS: 10, descansoS: 5 } });
  const fases = [];
  motor.on('estado', (e) => fases.push(`${e.fase}${e.bloco ?? ''}`));
  const fim = motor.iniciar();
  await clock.advance(3000);
  kit.tap(target(kit)); await clock.advance(10000);
  assert.equal(kit.lit.size, 0);
  await clock.advance(5000);
  kit.tap(target(kit)); kit.tap(target(kit)); await clock.advance(10000 + 5000);
  await clock.advance(10000);
  const r = await fim;
  assert.deepEqual(r.blocos.map((b) => b.pontuacao), [1, 2, 0]);
  assert.equal(r.pontuacao, 3);
  assert.deepEqual(fases, ['contagem', 'trabalho1', 'descanso1', 'trabalho2', 'descanso2', 'trabalho3', 'fim']);
});

test('a pod disconnect interrupts the attempt', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 1, trabalhoS: 30, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(5000);
  kit.drop(2);
  const r = await fim;
  assert.equal(r.estado, 'interrompida');
  assert.equal(r.motivo, 'Pod 2 desligou-se');
});

test('parar() interrupts and turns everything off', async () => {
  const { clock, kit, motor } = setup();
  const fim = motor.iniciar();
  await clock.advance(4000);
  motor.parar();
  const r = await fim;
  assert.equal(r.estado, 'interrompida');
  assert.equal(kit.lit.size, 0);
});
