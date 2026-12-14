import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarBiblioteca, EXEMPLOS } from '../src/desafios/biblioteca.js';
import { validarExercicio } from '../src/desafios/modelo.js';

const memoria = (inicial) => {
  const m = new Map(inicial ? [['pd-biblioteca', inicial]] : []);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('six valid examples seed an empty library', () => {
  const b = criarBiblioteca(memoria());
  assert.equal(b.listar().length, 6);
  assert.equal(EXEMPLOS.length, 6);
  EXEMPLOS.forEach((e) => assert.deepEqual(validarExercicio(e), [], e.nome));
  const cinco = b.listar().find((e) => e.nome === '5 direções — primeiro passo');
  assert.equal(cinco.acendimento, 'cores');
  assert.equal(cinco.disposicao.pods.length, 5);
});

test('unreadable storage falls back to examples', () => {
  assert.equal(criarBiblioteca(memoria('{not json')).listar().length, 6);
  assert.equal(criarBiblioteca(memoria('"texto"')).listar().length, 6);
});

test('save, get, duplicate and delete persist', () => {
  const st = memoria();
  const b = criarBiblioteca(st);
  const id = b.listar()[0].id;
  const ex = b.obter(id);
  ex.nome = 'Alterado';
  b.guardar(ex);
  const copia = b.duplicar(id);
  assert.equal(b.obter(copia).nome, 'Alterado (cópia)');
  assert.notEqual(copia, id);
  b.apagar(id);
  const b2 = criarBiblioteca(st);
  assert.equal(b2.obter(id), null);
  assert.equal(b2.listar().length, 6);
});

test('returned exercises are copies', () => {
  const b = criarBiblioteca(memoria());
  const e = b.listar()[0];
  e.nome = 'mexido';
  assert.notEqual(b.listar()[0].nome, 'mexido');
});

test('deleting everything leaves an empty list (no reseed)', () => {
  const st = memoria();
  const b = criarBiblioteca(st);
  b.listar().forEach((e) => b.apagar(e.id));
  assert.equal(criarBiblioteca(st).listar().length, 0);
});
