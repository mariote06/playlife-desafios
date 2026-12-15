// Results history on this device (newest first, last 100).
const CHAVE = 'pd-historico';
const MAX = 100;

export function criarHistorico(storage) {
  let lista;
  try { lista = JSON.parse(storage.getItem(CHAVE) || '[]'); } catch { lista = []; }
  if (!Array.isArray(lista)) lista = [];
  const gravar = () => { try { storage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* storage full or blocked */ } };
  return {
    listar: () => lista.map((r) => ({ ...r })),
    adicionar(r) {
      lista.unshift({ data: new Date().toISOString(), ...r });
      lista = lista.slice(0, MAX);
      gravar();
    },
    melhor(exercicioId) {
      const ok = lista.filter((r) => r.exercicioId === exercicioId && r.estado === 'concluida');
      if (!ok.length) return null;
      const menor = ok[0].sentido === 'menor';
      return ok.reduce((b, r) => ((menor ? r.pontuacao < b.pontuacao : r.pontuacao > b.pontuacao) ? r : b));
    },
  };
}
