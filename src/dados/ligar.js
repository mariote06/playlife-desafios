// Loads the Firebase SDK from the CDN and returns { repo, auth, adminEmail }, or null when not configured.
import { FIREBASE, ADMIN_EMAIL } from './config.js';
import { criarRepo } from './repo.js';

const VERSAO = '13.5.1';

export const configurado = () => !!(globalThis.__ligacaoFalsa || FIREBASE);

export async function ligarFirebase() {
  if (globalThis.__ligacaoFalsa) return globalThis.__ligacaoFalsa; // tests
  if (!FIREBASE) return null;
  const base = `https://www.gstatic.com/firebasejs/${VERSAO}/`;
  const [{ initializeApp }, fs, au] = await Promise.all([
    import(`${base}firebase-app.js`), import(`${base}firebase-firestore.js`), import(`${base}firebase-auth.js`),
  ]);
  const app = initializeApp(FIREBASE);
  const repo = criarRepo({ fs, db: fs.getFirestore(app) });
  const auth = au.getAuth(app);
  const utilizador = (u) => (u ? { uid: u.uid, email: u.email } : null);
  return {
    repo,
    adminEmail: ADMIN_EMAIL,
    auth: {
      entrar: async (email, senha) => utilizador((await au.signInWithEmailAndPassword(auth, email, senha)).user),
      async registar(email, senha, nome) {
        const c = await au.createUserWithEmailAndPassword(auth, email, senha);
        await repo.pessoas.registar(c.user.uid, email, nome);
        return utilizador(c.user);
      },
      sair: () => au.signOut(auth),
      recuperar: (email) => au.sendPasswordResetEmail(auth, email),
      aoMudar: (cb) => au.onAuthStateChanged(auth, (u) => cb(utilizador(u))),
    },
  };
}

// Firebase auth error codes -> Portuguese messages.
export function erroAuth(e) {
  if (!e?.code && e?.message && !/[a-z]+\/[a-z-]+/.test(e.message)) return e.message; // our own messages
  const c = e?.code || e?.message || '';
  if (/invalid-credential|wrong-password|user-not-found/.test(c)) return 'Email ou senha errados.';
  if (/email-already-in-use/.test(c)) return 'Já existe uma conta com este email. Usa "Entrar".';
  if (/weak-password/.test(c)) return 'A senha tem de ter pelo menos 6 caracteres.';
  if (/invalid-email/.test(c)) return 'Email inválido.';
  if (/network/.test(c)) return 'Sem ligação à internet.';
  if (/permission-denied|insufficient/.test(c)) return 'Sem permissão para esta ação.';
  return `Erro: ${c}`;
}
