import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  novoExercicio, validarExercicio, validarDuelo, podsAlvo, podsBase, podsDistrator, podsNecessarios, ordemSequencia, PAPEIS,
} from '../src/desafios/modelo.js';
import { encaixar, adicionarPod, removerPod } from '../src/ui/esquema.js';

const ex = (pods, campos = {}) => ({ ...novoExercicio(), ...campos, disposicao: { tipo: 'livre', distanciaM: 2, pods } });
const P = (n, papel, extra = {}) => ({ n, x: n, y: 1, papel, ...extra });

test('four roles with Portuguese labels', () => {
  assert.deepEqual(Object.keys(PAPEIS), ['alvo', 'base', 'distrator', 'off']);
  assert.equal(PAPEIS.off, 'Não usado');
});

test('roles split the pods; legacy base flag still counts as base', () => {
  const e = ex([P(1, 'alvo'), { n: 2, x: 0, y: 0.7, base: true }, P(3, 'distrator'), P(4, 'off'), { n: 5, x: 1, y: 2 }]);
  assert.deepEqual(podsAlvo(e), [1, 5]);
  assert.deepEqual(podsBase(e), [2]);
  assert.deepEqual(podsDistrator(e), [3]);
  assert.deepEqual(podsNecessarios(e), [1, 2, 3, 5]);
});

test('distractor pods only with one-at-a-time, never in a duel', () => {
  assert.deepEqual(validarExercicio(ex([P(1, 'alvo'), P(2, 'alvo'), P(3, 'distrator')])), []);
  assert.ok(validarExercicio(ex([P(1, 'alvo'), P(2, 'distrator')], { acendimento: 'sequencia' })).includes('Distratores só com "um de cada vez"'));
  assert.equal(validarDuelo(ex([P(1, 'alvo'), P(2, 'alvo'), P(3, 'alvo'), P(4, 'distrator')])), 'Duelo sem distratores');
});

test('needs at least one target; off pods do not count', () => {
  assert.ok(validarExercicio(ex([P(1, 'off'), P(2, 'base')])).includes('Tem de haver pelo menos 1 pod alvo'));
});

test('fixed colours must differ in colour-choice mode', () => {
  const verde = [0, 255, 0];
  const e = ex([P(1, 'alvo', { cor: verde }), P(2, 'alvo', { cor: verde }), P(3, 'alvo')], { acendimento: 'cores' });
  assert.ok(validarExercicio(e).includes('Cores fixas repetidas'));
});

test('sequence order comes from the pods when set', () => {
  const e = ex([P(1, 'alvo', { ordem: 3 }), P(2, 'alvo', { ordem: 1 }), P(3, 'alvo', { ordem: 2 }), P(4, 'base')], { acendimento: 'sequencia' });
  assert.deepEqual(ordemSequencia(e), [2, 3, 1]);
  const semOrdem = ex([P(1, 'alvo'), P(2, 'alvo', { ordem: 1 })], { acendimento: 'sequencia' });
  assert.deepEqual(ordemSequencia(semOrdem), [2, 1]);
});

test('snap to 0.5 m', () => {
  assert.equal(encaixar(1.26), 1.5);
  assert.equal(encaixar(-0.74), -0.5);
  assert.equal(encaixar(0.2), 0);
});

test('add a pod (max 6) and remove one with renumbering', () => {
  let d = { tipo: 'livre', distanciaM: 2, pods: [P(1, 'alvo'), P(2, 'base')] };
  d = adicionarPod(d);
  assert.deepEqual(d.pods.map((p) => p.n), [1, 2, 3]);
  assert.equal(d.pods[2].papel, 'alvo');
  assert.equal(d.tipo, 'livre');
  const cheio = { pods: Array.from({ length: 6 }, (_, i) => P(i + 1, 'alvo')) };
  assert.equal(adicionarPod(cheio), null);
  const r = removerPod(d, 1);
  assert.deepEqual(r.pods.map((p) => [p.n, p.papel]), [[1, 'base'], [2, 'alvo']]);
});
