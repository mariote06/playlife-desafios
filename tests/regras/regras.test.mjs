// Firestore security rules, run against the emulator:
//   npx firebase emulators:exec --only firestore --project demo-playlife "node --test tests/regras/"
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';

const ADMIN = 'admin@playlife.test';
let env;
const jogo = (id, extra = {}) => ({ id, nome: 'Reação', disposicao: { pods: [{ n: 1, x: 0, y: 2 }] }, ...extra });

before(async () => {
  const rules = readFileSync('firestore.rules', 'utf8').replaceAll('__ADMIN_EMAIL__', ADMIN);
  env = await initializeTestEnvironment({ projectId: 'demo-playlife', firestore: { rules, host: '127.0.0.1', port: 8080 } });
});
after(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'jogos/j1'), jogo('j1'));
    await setDoc(doc(db, 'pessoas/editor'), { email: 'e@x.pt', nome: 'Editora', podeEditar: true });
    await setDoc(doc(db, 'pessoas/tef'), { email: 't@x.pt', nome: 'TEF', podeEditar: false });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const como = (uid, email) => env.authenticatedContext(uid, { email }).firestore();

test('anyone can read the games (TEF app has no login)', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'jogos/j1')));
  await assertSucceeds(getDocs(collection(anon(), 'jogos')));
});

test('nobody without permission can write games', async () => {
  await assertFails(setDoc(doc(anon(), 'jogos/j2'), jogo('j2')));
  await assertFails(setDoc(doc(como('tef', 't@x.pt'), 'jogos/j2'), jogo('j2')));
  await assertFails(deleteDoc(doc(como('tef', 't@x.pt'), 'jogos/j1')));
});

test('admin and approved editors can create, edit and delete games', async () => {
  await assertSucceeds(setDoc(doc(como('adm', ADMIN), 'jogos/j2'), jogo('j2')));
  await assertSucceeds(setDoc(doc(como('editor', 'e@x.pt'), 'jogos/j3'), jogo('j3')));
  await assertSucceeds(deleteDoc(doc(como('editor', 'e@x.pt'), 'jogos/j1')));
});

test('a game must be well formed (id matches, at most 6 pods)', async () => {
  await assertFails(setDoc(doc(como('adm', ADMIN), 'jogos/j2'), jogo('outro')));
  const sete = { pods: Array.from({ length: 7 }, (_, i) => ({ n: i + 1, x: i, y: 1 })) };
  await assertFails(setDoc(doc(como('adm', ADMIN), 'jogos/j2'), jogo('j2', { disposicao: sete })));
});

test('people register themselves without permission', async () => {
  await assertSucceeds(setDoc(doc(como('novo', 'n@x.pt'), 'pessoas/novo'), { email: 'n@x.pt', nome: 'Novo', podeEditar: false }));
  await assertFails(setDoc(doc(como('esperto', 's@x.pt'), 'pessoas/esperto'), { email: 's@x.pt', nome: 'S', podeEditar: true }));
  await assertFails(setDoc(doc(como('a', 'a@x.pt'), 'pessoas/outro'), { email: 'a@x.pt', nome: 'A', podeEditar: false }));
});

test('only the admin grants permission and lists people', async () => {
  await assertFails(updateDoc(doc(como('tef', 't@x.pt'), 'pessoas/tef'), { podeEditar: true }));
  await assertFails(updateDoc(doc(como('editor', 'e@x.pt'), 'pessoas/tef'), { podeEditar: true }));
  await assertSucceeds(updateDoc(doc(como('adm', ADMIN), 'pessoas/tef'), { podeEditar: true }));
  await assertFails(updateDoc(doc(como('adm', ADMIN), 'pessoas/tef'), { email: 'outro@x.pt' }));
  await assertSucceeds(getDocs(collection(como('adm', ADMIN), 'pessoas')));
  await assertFails(getDocs(collection(como('editor', 'e@x.pt'), 'pessoas')));
});

test('people read their own profile only', async () => {
  await assertSucceeds(getDoc(doc(como('tef', 't@x.pt'), 'pessoas/tef')));
  await assertFails(getDoc(doc(como('tef', 't@x.pt'), 'pessoas/editor')));
});
