// The Firestore repo against the emulator (run with npm run test:regras).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as fs from 'firebase/firestore';
import { criarRepo } from '../../src/dados/repo.js';
import { novoExercicio } from '../../src/desafios/modelo.js';

const ADMIN = 'admin@playlife.test';
let env;
before(async () => {
  const rules = readFileSync('firestore.rules', 'utf8').replaceAll('__ADMIN_EMAIL__', ADMIN);
  env = await initializeTestEnvironment({ projectId: 'demo-playlife', firestore: { rules, host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
});
after(async () => env.cleanup());

test('a full exercise round-trips through Firestore', async () => {
  const repo = criarRepo({ fs, db: env.authenticatedContext('adm', { email: ADMIN }).firestore() });
  const ex = { ...novoExercicio(), id: 'ex-1', nome: 'Livre', stroop: undefined };
  ex.disposicao = { tipo: 'livre', distanciaM: 2, pods: [{ n: 1, x: 0, y: 2, papel: 'alvo', cor: [0, 0, 255] }, { n: 2, x: 0, y: 0.8, papel: 'base' }] };
  await repo.jogos.guardar(ex);
  const lido = (await repo.jogos.listar()).find((j) => j.id === 'ex-1');
  assert.deepEqual(lido.disposicao, ex.disposicao);
  assert.equal(lido.nome, 'Livre');
  assert.match(lido.atualizadoEm, /^\d{4}-\d{2}-\d{2}T/);
});

test('live updates and delete', async () => {
  const db = env.authenticatedContext('adm', { email: ADMIN }).firestore();
  const repo = criarRepo({ fs, db });
  const vistas = [];
  const parar = repo.jogos.ouvir((l) => vistas.push(l.map((j) => j.id).sort().join()));
  await repo.jogos.guardar({ ...novoExercicio(), id: 'ex-2', nome: 'Dois' });
  await repo.jogos.apagar('ex-1');
  await new Promise((r) => setTimeout(r, 300));
  parar();
  assert.equal(vistas.at(-1), 'ex-2');
});

test('people: register own profile, admin lists and grants', async () => {
  const novo = criarRepo({ fs, db: env.authenticatedContext('u1', { email: 'u1@x.pt' }).firestore() });
  await novo.pessoas.registar('u1', 'u1@x.pt', 'Ana');
  assert.deepEqual(await novo.pessoas.perfil('u1'), { uid: 'u1', email: 'u1@x.pt', nome: 'Ana', podeEditar: false });
  const adm = criarRepo({ fs, db: env.authenticatedContext('adm', { email: ADMIN }).firestore() });
  await adm.pessoas.definirPermissao('u1', true);
  const lista = await adm.pessoas.listar();
  assert.equal(lista.find((p) => p.uid === 'u1').podeEditar, true);
});
