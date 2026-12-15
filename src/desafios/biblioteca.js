// Saved exercises on this device (localStorage-like storage), seeded with examples.
import { novoExercicio } from './modelo.js';
import { disposicaoPreset } from '../ui/esquema.js';

const CHAVE = 'pd-biblioteca';

function exemplo(id, campos, [preset, n, dist]) {
  return { ...novoExercicio(), id, ...campos, disposicao: disposicaoPreset(preset, n, dist) };
}

export const EXEMPLOS = [
  exemplo('exemplo-reacao', { nome: 'Reação 30 s', descricao: 'Toca no pod que acende. Quantos consegues em 30 s?' }, ['leque', 3, 2]),
  exemplo('exemplo-5-direcoes', {
    nome: '5 direções — primeiro passo', acendimento: 'cores',
    descricao: '5 pods em arco à frente. Um pé fica fixo, o outro toca no pod da cor que aparece no ecrã.',
  }, ['leque', 5, 1]),
  exemplo('exemplo-sprint', { nome: 'Sprint 20 toques', pontuacao: 'tempo_n', nToques: 20, descricao: 'Apaga 20 pods o mais depressa possível.' }, ['linha', 4, 3]),
  exemplo('exemplo-sequencia', {
    nome: 'Sequência 1-6', acendimento: 'sequencia', intervalos: { blocos: 3, trabalhoS: 20, descansoS: 10 },
    descricao: 'Os pods acendem por ordem, à volta. 3 blocos de 20 s.',
  }, ['circulo', 6, 2]),
  exemplo('exemplo-apaga-tudo', { nome: 'Apaga tudo', acendimento: 'todos', pontuacao: 'tempo_n', nToques: 30, descricao: 'Acendem todos: apaga-os e voltam a acender. Tempo para 30 toques.' }, ['circulo', 6, 2]),
  exemplo('exemplo-verde-vermelho', { nome: 'Verde sim, vermelho não', pontuacao: 'precisao', descricao: 'Toca só no verde. O vermelho tira pontos.' }, ['leque', 4, 2]),
];

const copia = (x) => JSON.parse(JSON.stringify(x));

export function criarBiblioteca(storage) {
  let lista;
  try {
    const raw = storage.getItem(CHAVE);
    lista = raw == null ? null : JSON.parse(raw);
  } catch { lista = null; }
  if (!Array.isArray(lista)) lista = copia(EXEMPLOS);
  const gravar = () => { try { storage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* storage full or blocked */ } };
  gravar();
  return {
    listar: () => copia(lista),
    obter: (id) => { const e = lista.find((x) => x.id === id); return e ? copia(e) : null; },
    guardar(ex) {
      const i = lista.findIndex((x) => x.id === ex.id);
      if (i >= 0) lista[i] = copia(ex); else lista.push(copia(ex));
      gravar();
      return ex.id;
    },
    duplicar(id) {
      const e = lista.find((x) => x.id === id);
      if (!e) return null;
      const novo = { ...copia(e), id: novoExercicio().id, nome: `${e.nome} (cópia)` };
      lista.splice(lista.indexOf(e) + 1, 0, novo);
      gravar();
      return novo.id;
    },
    apagar(id) { lista = lista.filter((x) => x.id !== id); gravar(); },
  };
}

const sem = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Search by name (case/accent-insensitive), total pods needed and lighting mode.
export function filtrarExercicios(lista, { texto = '', pods = null, acendimento = null } = {}) {
  const q = sem(texto.trim());
  return lista.filter((e) => (!q || sem(e.nome).includes(q))
    && (pods == null || e.disposicao.pods.length === pods)
    && (!acendimento || (e.acendimento || 'um') === acendimento));
}
