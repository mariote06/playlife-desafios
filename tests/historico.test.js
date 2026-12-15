import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarHistorico } from '../src/desafios/historico.js';
import { filtrarExercicios } from '../src/desafios/biblioteca.js';
import { novoExercicio } from '../src/desafios/modelo.js';
import { disposicaoPreset } from '../src/ui/esquema.js';

const memoria = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('results are stored newest first and survive re-creation', () => {
  const st = memoria();
  const h = criarHistorico(st);
  h.adicionar({ exercicio: 'A', pontuacao: 10, unidade: 'toques', estado: 'concluida', data: '2026-12-15T08:00:00Z' });
  h.adicionar({ exercicio: 'B', pontuacao: 12, unidade: 'toques', estado: 'concluida', data: '2026-12-15T08:05:00Z' });
  assert.deepEqual(criarHistorico(st).listar().map((r) => r.exercicio), ['B', 'A']);
});

test('history keeps the last 100 results', () => {
  const h = criarHistorico(memoria());
  for (let i = 0; i < 105; i++) h.adicionar({ exercicio: `E${i}`, pontuacao: i });
  const l = h.listar();
  assert.equal(l.length, 100);
  assert.equal(l[0].exercicio, 'E104');
});

test('best result per exercise respects score direction', () => {
  const h = criarHistorico(memoria());
  h.adicionar({ exercicio: 'Sprint', exercicioId: 's', pontuacao: 9000, sentido: 'menor', estado: 'concluida' });
  h.adicionar({ exercicio: 'Sprint', exercicioId: 's', pontuacao: 8000, sentido: 'menor', estado: 'concluida' });
  h.adicionar({ exercicio: 'Sprint', exercicioId: 's', pontuacao: 7000, sentido: 'menor', estado: 'interrompida' });
  assert.equal(h.melhor('s').pontuacao, 8000);
  assert.equal(h.melhor('nada'), null);
});

test('corrupt history storage starts empty', () => {
  const st = memoria();
  st.setItem('pd-historico', '{oops');
  assert.deepEqual(criarHistorico(st).listar(), []);
});

const ex = (nome, n, campos = {}) => ({ ...novoExercicio(), nome, ...campos, disposicao: disposicaoPreset('leque', n, 2, campos.bases || 0) });
const lista = [ex('Reação 30 s', 3), ex('5 direções', 5, { acendimento: 'cores' }), ex('Base e volta', 2, { bases: 1 })];

test('filter by text ignores case and accents', () => {
  assert.deepEqual(filtrarExercicios(lista, { texto: 'REACAO' }).map((e) => e.nome), ['Reação 30 s']);
  assert.deepEqual(filtrarExercicios(lista, { texto: 'dire' }).map((e) => e.nome), ['5 direções']);
});

test('filter by total pods needed and lighting mode', () => {
  assert.deepEqual(filtrarExercicios(lista, { pods: 3 }).map((e) => e.nome), ['Reação 30 s', 'Base e volta']);
  assert.deepEqual(filtrarExercicios(lista, { acendimento: 'cores' }).map((e) => e.nome), ['5 direções']);
  assert.equal(filtrarExercicios(lista, {}).length, 3);
});
