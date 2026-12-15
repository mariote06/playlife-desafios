import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motor } from '../src/desafios/motor.js';
import { novoExercicio } from '../src/desafios/modelo.js';
import { disposicaoPreset } from '../src/ui/esquema.js';
import { FakeClock, FakeKit, seededRng } from './helpers/fakes.js';

const WHITE = [255, 255, 255];
const GREEN = [0, 255, 0];

function setup(campos, alvos = 3, bases = 0) {
  const ex = { ...novoExercicio(), ...campos, bases, disposicao: disposicaoPreset('leque', alvos, 2, bases) };
  ex.intervalos = campos.intervalos || { blocos: 1, trabalhoS: 30, descansoS: 0 };
  const clock = new FakeClock();
  const kit = new FakeKit(ex.disposicao.pods.map((p) => p.n));
  const motor = new Motor({ kit, exercicio: ex, clock, rng: seededRng(5) });
  return { clock, kit, motor };
}
const alvo = (kit) => kit.litWith(GREEN)[0];

test('targets never light on base pods', async () => {
  const { clock, kit, motor } = setup({}, 3, 2);
  motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 20; i++) {
    const n = alvo(kit);
    assert.ok(n >= 1 && n <= 3, `target ${n}`);
    kit.tap(n);
    await clock.advance(10);
    kit.tap(kit.litWith(WHITE)[0]);
    await clock.advance(10);
  }
});

test('after a target, all bases light white and the next target waits', async () => {
  const { clock, kit, motor } = setup({}, 3, 2);
  const avisos = [];
  motor.on('base', (b) => avisos.push(b.aguardar));
  motor.iniciar();
  await clock.advance(3000);
  kit.tap(alvo(kit));
  await clock.advance(10);
  assert.deepEqual(kit.litWith(WHITE).sort(), [4, 5]);
  assert.equal(alvo(kit), undefined);
  assert.deepEqual(avisos, [true]);
});

test('a target tap while waiting for the base is ignored', async () => {
  const { clock, kit, motor } = setup({}, 3, 1);
  const fim = motor.iniciar();
  await clock.advance(3000);
  const primeiro = alvo(kit);
  kit.tap(primeiro);
  await clock.advance(10);
  kit.tap(primeiro === 1 ? 2 : 1, 0x21, 200); // unlit target: ignored anyway
  kit.tap(primeiro, 0x25, 200);
  await clock.advance(30000);
  assert.equal((await fim).pontuacao, 1);
});

test('tapping any base turns the other bases off, lights the next target, scores nothing', async () => {
  const { clock, kit, motor } = setup({}, 3, 2);
  const avisos = [];
  motor.on('base', (b) => avisos.push(b.aguardar));
  const fim = motor.iniciar();
  await clock.advance(3000);
  kit.tap(alvo(kit));
  await clock.advance(10);
  kit.tap(5);
  await clock.advance(10);
  assert.deepEqual(kit.litWith(WHITE), []);
  assert.ok(alvo(kit) >= 1 && alvo(kit) <= 3);
  assert.deepEqual(avisos, [true, false]);
  await clock.advance(30000);
  const r = await fim;
  assert.equal(r.pontuacao, 1);
  assert.equal(r.toques.length, 1);
});

test('block ending while waiting for the base ends cleanly', async () => {
  const { clock, kit, motor } = setup({ intervalos: { blocos: 1, trabalhoS: 5, descansoS: 0 } }, 3, 1);
  const fim = motor.iniciar();
  await clock.advance(3000);
  kit.tap(alvo(kit));
  await clock.advance(6000);
  const r = await fim;
  assert.equal(r.estado, 'concluida');
  assert.equal(kit.lit.size, 0);
});

test('toque_delay: untapped target goes out after the delay and counts as missed', async () => {
  const { clock, kit, motor } = setup({ apagar: 'toque_delay', delayS: 2 });
  const fim = motor.iniciar();
  await clock.advance(3000);
  const a = alvo(kit);
  await clock.advance(2000);
  assert.notEqual(alvo(kit), undefined);
  assert.notEqual(alvo(kit), a);
  kit.tap(alvo(kit));
  await clock.advance(30000);
  const r = await fim;
  assert.ok(r.falhados >= 1);
  assert.equal(r.pontuacao, 1);
  assert.equal(r.blocos[0].falhados, r.falhados);
});

test('toque_delay: a tap cancels the delay (no false miss)', async () => {
  const { clock, kit, motor } = setup({ apagar: 'toque_delay', delayS: 2, intervalos: { blocos: 1, trabalhoS: 10, descansoS: 0 } });
  const fim = motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 8; i++) { await clock.advance(1000); kit.tap(alvo(kit)); }
  await clock.advance(10000);
  const r = await fim;
  assert.equal(r.pontuacao, 8);
  assert.ok(r.falhados <= 1, `falhados ${r.falhados}`);
});

test('delay: the pod stays lit after a tap, counts once, next comes after the delay', async () => {
  const { clock, kit, motor } = setup({ apagar: 'delay', delayS: 3 });
  const fim = motor.iniciar();
  await clock.advance(3000);
  const a = alvo(kit);
  assert.equal(kit.lit.get(a).offOnTap, false);
  kit.tap(a, 0x21, 300);
  kit.tap(a, 0x21, 320);
  await clock.advance(1000);
  assert.equal(alvo(kit), a);
  await clock.advance(2000);
  assert.notEqual(alvo(kit), a);
  await clock.advance(30000);
  const r = await fim;
  assert.equal(r.toques.filter((t) => t.acerto).length, 1);
  assert.equal(r.falhados, r.blocos[0].falhados);
});

test('with bases, a missed target also sends the client back to base', async () => {
  const { clock, kit, motor } = setup({ apagar: 'toque_delay', delayS: 2 }, 3, 1);
  motor.iniciar();
  await clock.advance(3000);
  await clock.advance(2000);
  assert.deepEqual(kit.litWith(WHITE), [4]);
  assert.equal(alvo(kit), undefined);
});

test('cores with delay: an unanswered round reshuffles and counts as missed', async () => {
  const { clock, motor } = setup({ acendimento: 'cores', apagar: 'toque_delay', delayS: 1, intervalos: { blocos: 1, trabalhoS: 5, descansoS: 0 } }, 4);
  let n = 0;
  motor.on('alvo', () => n++);
  const fim = motor.iniciar();
  await clock.advance(3000 + 5000);
  const r = await fim;
  assert.ok(n >= 4, `rounds ${n}`);
  assert.ok(r.falhados >= 4);
});

function setupPods(pods, campos = {}) {
  const ex = { ...novoExercicio(), ...campos, disposicao: { tipo: 'livre', distanciaM: 2, pods } };
  ex.intervalos = campos.intervalos || { blocos: 1, trabalhoS: 30, descansoS: 0 };
  const clock = new FakeClock();
  const kit = new FakeKit(pods.map((p) => p.n));
  const motor = new Motor({ kit, exercicio: ex, clock, rng: seededRng(9) });
  return { clock, kit, motor };
}

test('distractor pods light red, expire, and a tap on them is an error', async () => {
  const RED = [255, 0, 0];
  const pods = [{ n: 1, x: -1, y: 2, papel: 'alvo' }, { n: 2, x: 1, y: 2, papel: 'alvo' }, { n: 3, x: 0, y: 3, papel: 'distrator' }];
  const { clock, kit, motor } = setupPods(pods);
  const fim = motor.iniciar();
  await clock.advance(3000);
  let vistoVermelho = false, erros = 0, certos = 0;
  for (let i = 0; i < 40; i++) {
    const r = kit.litWith(RED)[0];
    if (r != null) {
      assert.equal(r, 3, 'only the distractor pod lights red');
      vistoVermelho = true;
      if (erros === 0) { kit.tap(r); erros++; } else await clock.advance(1500);
    } else { kit.tap(kit.litWith(GREEN)[0]); certos++; }
    await clock.advance(10);
  }
  await clock.advance(30000);
  const res = await fim;
  assert.ok(vistoVermelho);
  assert.equal(res.erros, 1);
  assert.equal(res.pontuacao, certos - 1);
});

test('fixed colour and unused pods', async () => {
  const AZUL = [0, 0, 255];
  const pods = [{ n: 1, x: -1, y: 2, papel: 'alvo', cor: AZUL }, { n: 2, x: 1, y: 2, papel: 'alvo' }, { n: 3, x: 0, y: 3, papel: 'off' }];
  const { clock, kit, motor } = setupPods(pods);
  motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 20; i++) {
    assert.ok(!kit.lit.has(3), 'unused pod never lights');
    const [n, v] = [...kit.lit][0];
    assert.equal(v.rgb.join(), (n === 1 ? AZUL : GREEN).join());
    kit.tap(n);
    await clock.advance(10);
  }
});
