import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoExercicio, validarExercicio, sentido, podsNecessarios } from '../src/desafios/modelo.js';

const comPods = (n) => {
  const e = novoExercicio();
  e.disposicao.pods = Array.from({ length: n }, (_, i) => ({ n: i + 1, x: i, y: 1 }));
  return e;
};

test('default exercise is valid', () => assert.deepEqual(validarExercicio(comPods(3)), []));
test('more than 6 pods is rejected', () => assert.ok(validarExercicio(comPods(7)).includes('Máximo 6 pods')));
test('fewer than 1 pod is rejected', () => assert.ok(validarExercicio(comPods(0)).includes('Mínimo 1 pod')));
test('repeated pod numbers are rejected', () => {
  const e = comPods(2);
  e.disposicao.pods[1].n = 1;
  assert.ok(validarExercicio(e).includes('Números de pod repetidos'));
});
test('tempo_n uses a single block', () => {
  const e = comPods(3);
  e.pontuacao = 'tempo_n';
  e.intervalos.blocos = 2;
  assert.ok(validarExercicio(e).includes('Tempo para N toques usa 1 bloco'));
});
test('work time must be positive', () => {
  const e = comPods(3);
  e.intervalos.trabalhoS = 0;
  assert.ok(validarExercicio(e).includes('Tempo de trabalho tem de ser maior que 0'));
});
test('precision needs at least 2 pods', () => {
  const e = comPods(1);
  e.pontuacao = 'precisao';
  assert.ok(validarExercicio(e).includes('Precisão precisa de pelo menos 2 pods'));
});
test('direction of score', () => {
  assert.equal(sentido({ pontuacao: 'toques_tempo' }), 'maior');
  assert.equal(sentido({ pontuacao: 'precisao' }), 'maior');
  assert.equal(sentido({ pontuacao: 'tempo_n' }), 'menor');
});
test('pods needed equals layout size', () => assert.equal(podsNecessarios(comPods(5)), 5));

import { pontuacoesPermitidas, ordemSequencia, validarDuelo, ACENDIMENTOS, PALETA } from '../src/desafios/modelo.js';

test('new exercise has id, description and lighting mode', () => {
  const e = novoExercicio();
  assert.match(e.id, /^ex-/);
  assert.equal(e.descricao, '');
  assert.equal(e.acendimento, 'um');
  assert.notEqual(novoExercicio().id, e.id);
});
test('four lighting modes with Portuguese labels', () => {
  assert.deepEqual(Object.keys(ACENDIMENTOS), ['um', 'cores', 'sequencia', 'todos']);
  assert.equal(PALETA.length, 6);
  assert.deepEqual(PALETA[0], { nome: 'Verde', rgb: [0, 255, 0] });
});
test('scoring allowed per mode', () => {
  assert.deepEqual(pontuacoesPermitidas('um'), ['toques_tempo', 'tempo_n', 'precisao']);
  assert.deepEqual(pontuacoesPermitidas('cores'), ['toques_tempo', 'tempo_n']);
  const e = comPods(3);
  e.acendimento = 'todos';
  e.pontuacao = 'precisao';
  assert.ok(validarExercicio(e).includes('Pontuação não disponível neste modo'));
});
test('cores needs at least 2 pods', () => {
  const e = comPods(1);
  e.acendimento = 'cores';
  assert.ok(validarExercicio(e).includes('Cores precisa de pelo menos 2 pods'));
});
test('sequence order: custom when valid, else 1..n', () => {
  const e = comPods(4);
  e.acendimento = 'sequencia';
  assert.deepEqual(ordemSequencia(e), [1, 2, 3, 4]);
  e.sequencia = [1, 3, 2, 4, 3];
  assert.deepEqual(ordemSequencia(e), [1, 3, 2, 4, 3]);
  e.sequencia = [1, 6];
  assert.deepEqual(ordemSequencia(e), [1, 2, 3, 4]);
});
test('duel only with one-at-a-time lighting', () => {
  const e = comPods(3);
  e.acendimento = 'cores';
  assert.equal(validarDuelo(e), 'Duelo só com "um de cada vez"');
});

test('stroop only with colour choice', () => {
  const e = comPods(4);
  e.stroop = 'palavra';
  assert.ok(validarExercicio(e).includes('Stroop só com "cor certa entre várias"'));
  e.acendimento = 'cores';
  assert.deepEqual(validarExercicio(e), []);
  e.stroop = 'outra';
  assert.ok(validarExercicio(e).includes('Opção Stroop inválida'));
});
