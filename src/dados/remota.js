// Shared game library on top of the repo, with a local copy for offline use.
// Same sync read API as the local library (listar/obter); writes are async.
import { novoExercicio } from '../desafios/modelo.js';

const CHAVE = 'pd-jogos-cache';
const copia = (x) => JSON.parse(JSON.stringify(x));
const ordenar = (l) => [...l].sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));

export function criarBibliotecaRemota(repo, storage) {
  let lista;
  try { lista = JSON.parse(storage.getItem(CHAVE) || '[]'); } catch { lista = []; }
  if (!Array.isArray(lista)) lista = [];
  const ouvintes = [];
  const definir = (l) => {
    lista = ordenar(l);
    try { storage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* ignore */ }
  };
  let primeira = true;
  repo?.jogos.ouvir((l) => {
    definir(l);
    if (primeira) { primeira = false; return; }
    ouvintes.forEach((cb) => cb(copia(lista)));
  });
  const exigir = () => { if (!repo) throw new Error('SEM_LIGACAO'); };
  return {
    podeEscrever: !!repo,
    listar: () => copia(lista),
    obter: (id) => { const e = lista.find((x) => x.id === id); return e ? copia(e) : null; },
    aoMudar(cb) { ouvintes.push(cb); },
    async guardar(ex) {
      exigir();
      definir([...lista.filter((x) => x.id !== ex.id), copia(ex)]);
      await repo.jogos.guardar(ex);
      return ex.id;
    },
    async duplicar(id) {
      exigir();
      const e = lista.find((x) => x.id === id);
      if (!e) return null;
      const novo = { ...copia(e), id: novoExercicio().id, nome: `${e.nome} (cópia)` };
      await this.guardar(novo);
      return novo.id;
    },
    async apagar(id) {
      exigir();
      definir(lista.filter((x) => x.id !== id));
      await repo.jogos.apagar(id);
    },
  };
}
