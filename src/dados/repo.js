// Firestore access for games and people. `fs` is the Firestore modular API
// (from the CDN in the browser, from npm in tests); `db` a Firestore instance.

// Firestore rejects undefined values: a JSON round-trip drops them.
const limpar = (o) => JSON.parse(JSON.stringify(o));

export function criarRepo({ fs, db }) {
  const jogosCol = () => fs.collection(db, 'jogos');
  const lerJogos = (snap) => snap.docs.map((d) => d.data()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  return {
    jogos: {
      async listar() { return lerJogos(await fs.getDocs(jogosCol())); },
      ouvir(cb, aoErro = () => {}) { return fs.onSnapshot(jogosCol(), (snap) => cb(lerJogos(snap)), aoErro); },
      async guardar(ex) {
        await fs.setDoc(fs.doc(db, 'jogos', ex.id), limpar({ ...ex, atualizadoEm: new Date().toISOString() }));
      },
      async apagar(id) { await fs.deleteDoc(fs.doc(db, 'jogos', id)); },
    },
    pessoas: {
      async registar(uid, email, nome) {
        await fs.setDoc(fs.doc(db, 'pessoas', uid), { email, nome, podeEditar: false });
      },
      async perfil(uid) {
        const d = await fs.getDoc(fs.doc(db, 'pessoas', uid));
        return d.exists() ? { uid, ...d.data() } : null;
      },
      async listar() {
        const s = await fs.getDocs(fs.collection(db, 'pessoas'));
        return s.docs.map((d) => ({ uid: d.id, ...d.data() })).sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt'));
      },
      async definirPermissao(uid, podeEditar) { await fs.updateDoc(fs.doc(db, 'pessoas', uid), { podeEditar }); },
    },
  };
}
