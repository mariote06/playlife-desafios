import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motor, validarDuelo } from '../src/desafios/motor.js';
import { novoExercicio } from '../src/desafios/modelo.js';
import { FakeClock, FakeKit, seededRng } from './helpers/fakes.js';

const A = [0, 120, 255];
const B = [255, 90, 0];

function setup(pods = 4, cfg = {}) {
  const ex = Object.assign(novoExercicio(), cfg);
  ex.disposicao = { distanciaM: 3, pods: Array.from({ length: pods }, (_, i) => ({ n: i + 1, x: i, y: 1 })) };
  ex.intervalos = { blocos: 1, trabalhoS: 20, descansoS: 0 };
  const clock = new FakeClock();
  const kit = new FakeKit(ex.disposicao.pods.map((p) => p.n));
  const motor = new Motor({ kit, exercicio: ex, clock, rng: seededRng(3), duelo: { cores: [A, B] } });
  return { clock, kit, motor };
}

test('each player always has one lit pod, never the same pod', async () => {
  const { clock, kit, motor } = setup();
  motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 30; i++) {
    const a = kit.litWith(A), b = kit.litWith(B);
    assert.equal(a.length, 1);
    assert.equal(b.length, 1);
    assert.notEqual(a[0], b[0]);
    kit.tap(i % 2 ? a[0] : b[0]);
    await clock.advance(10);
  }
});

test('taps are credited by the colour the pod showed', async () => {
  const { clock, kit, motor } = setup();
  const fim = motor.iniciar();
  await clock.advance(3000);
  for (let i = 0; i < 3; i++) { kit.tap(kit.litWith(A)[0]); await clock.advance(10); }
  kit.tap(kit.litWith(B)[0]);
  await clock.advance(20000);
  const r = await fim;
  assert.deepEqual(r.duelo, { pontuacoes: [3, 1], vencedor: 0 });
});

test('a tie has no winner', async () => {
  const { clock, kit, motor } = setup();
  const fim = motor.iniciar();
  await clock.advance(3000);
  kit.tap(kit.litWith(A)[0]); kit.tap(kit.litWith(B)[0]);
  await clock.advance(20000);
  assert.equal((await fim).duelo.vencedor, null);
});

test('duel only with toques_tempo and at least 3 pods', () => {
  const ex = novoExercicio();
  assert.equal(validarDuelo(ex), null);
  assert.equal(validarDuelo({ ...ex, pontuacao: 'tempo_n' }), 'Duelo só com "mais toques em tempo fixo"');
  assert.equal(validarDuelo({ ...ex, disposicao: { pods: [{ n: 1 }, { n: 2 }] } }), 'Duelo precisa de pelo menos 3 pods');
});
