import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarBibliotecaRemota } from '../src/dados/remota.js';

const memoria = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

// Repo double: holds games and lets the test push snapshots.
function repoFalso(inicial = []) {
  let ouvinte = null;
  const dados = new Map(inicial.map((j) => [j.id, j]));
  return {
    guardados: [], apagados: [],
    jogos: {
      ouvir(cb) { ouvinte = cb; cb([...dados.values()]); return () => { ouvinte = null; }; },
      async guardar(j) { this.parent.guardados.push(j.id); dados.set(j.id, j); ouvinte?.([...dados.values()]); },
      async apagar(id) { this.parent.apagados.push(id); dados.delete(id); ouvinte?.([...dados.values()]); },
    },
    empurrar(lista) { ouvinte?.(lista); },
    init() { this.jogos.parent = this; return this; },
  }.init();
}

const J = (id, nome) => ({ id, nome, disposicao: { pods: [{ n: 1, x: 0, y: 2 }] } });

test('lists the shared games sorted by name and keeps a local copy', () => {
  const st = memoria();
  const b = criarBibliotecaRemota(repoFalso([J('b', 'Sprint'), J('a', 'Reação')]), st);
  assert.deepEqual(b.listar().map((j) => j.nome), ['Reação', 'Sprint']);
  const offline = criarBibliotecaRemota(null, st);
  assert.deepEqual(offline.listar().map((j) => j.nome), ['Reação', 'Sprint']);
});

test('notifies when the shared library changes', () => {
  const repo = repoFalso([J('a', 'Reação')]);
  const b = criarBibliotecaRemota(repo, memoria());
  const vistas = [];
  b.aoMudar((l) => vistas.push(l.length));
  repo.empurrar([J('a', 'Reação'), J('c', 'Cores')]);
  assert.deepEqual(vistas, [2]);
  assert.equal(b.obter('c').nome, 'Cores');
});

test('save, duplicate and delete go to the shared repo', async () => {
  const repo = repoFalso([J('a', 'Reação')]);
  const b = criarBibliotecaRemota(repo, memoria());
  const ex = b.obter('a');
  ex.nome = 'Reação 20 s';
  await b.guardar(ex);
  assert.equal(b.obter('a').nome, 'Reação 20 s');
  const id = await b.duplicar('a');
  assert.equal(b.obter(id).nome, 'Reação 20 s (cópia)');
  await b.apagar('a');
  assert.equal(b.obter('a'), null);
  assert.deepEqual(repo.guardados.slice(0, 1), ['a']);
  assert.deepEqual(repo.apagados, ['a']);
});

test('returned games are copies', () => {
  const b = criarBibliotecaRemota(repoFalso([J('a', 'Reação')]), memoria());
  b.listar()[0].nome = 'mexido';
  assert.equal(b.obter('a').nome, 'Reação');
});

test('without a repo the library is read-only', async () => {
  const b = criarBibliotecaRemota(null, memoria());
  assert.equal(b.podeEscrever, false);
  await assert.rejects(b.guardar(J('x', 'X')), /SEM_LIGACAO/);
});
