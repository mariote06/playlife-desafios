// BlazePod exercise configuration (the same shape a challenge's `blazepod` block will use).
import { MAX_PODS } from '../pods/kit.js';

export const PONTUACOES = {
  toques_tempo: 'Mais toques em tempo fixo',
  tempo_n: 'Menor tempo para N toques',
  precisao: 'Precisão (toca no verde, evita o vermelho)',
};

export const ACENDIMENTOS = {
  um: 'Um de cada vez',
  cores: 'Cor certa entre várias',
  sequencia: 'Sequência',
  todos: 'Apagar todos',
};

export const PALETA = [
  { nome: 'Verde', rgb: [0, 255, 0] },
  { nome: 'Vermelho', rgb: [255, 0, 0] },
  { nome: 'Azul', rgb: [0, 0, 255] },
  { nome: 'Amarelo', rgb: [255, 200, 0] },
  { nome: 'Roxo', rgb: [160, 0, 255] },
  { nome: 'Branco', rgb: [255, 255, 255] },
];

export const APAGAR = {
  toque: 'Por toque',
  delay: 'Por delay',
  toque_delay: 'Por toque e delay',
};

export const PAPEIS = {
  alvo: 'Alvo',
  base: 'Base',
  distrator: 'Distrator',
  off: 'Não usado',
};

// A pod's role; the legacy `base: true` flag means 'base'.
export const papelDe = (p) => p.papel || (p.base ? 'base' : 'alvo');
const comPapel = (e, papel) => e.disposicao.pods.filter((p) => papelDe(p) === papel).map((p) => p.n);
export const podsAlvo = (e) => comPapel(e, 'alvo');
export const podsBase = (e) => comPapel(e, 'base');
export const podsDistrator = (e) => comPapel(e, 'distrator');
// Pods that must be connected to run the exercise (unused pods never light).
export const podsNecessarios = (e) => e.disposicao.pods.filter((p) => papelDe(p) !== 'off').map((p) => p.n);

export const STROOP = {
  '': 'Desligado',
  palavra: 'Toca na cor escrita (fundo engana)',
  fundo: 'Toca na cor do fundo (palavra engana)',
};

export function pontuacoesPermitidas(acendimento) {
  return acendimento === 'um' ? ['toques_tempo', 'tempo_n', 'precisao'] : ['toques_tempo', 'tempo_n'];
}

// Custom order if every entry is a pod of the layout; otherwise 1..n.
// Legacy custom list if valid; else targets sorted by their `ordem` (unordered last, by number).
export function ordemSequencia(e) {
  const nums = podsAlvo(e);
  const ok = Array.isArray(e.sequencia) && e.sequencia.length > 0 && e.sequencia.every((n) => nums.includes(n));
  if (ok) return [...e.sequencia];
  const alvos = e.disposicao.pods.filter((p) => papelDe(p) === 'alvo');
  const chave = (p) => (p.ordem >= 1 ? p.ordem : 1000 + p.n);
  return [...alvos].sort((a, b) => chave(a) - chave(b)).map((p) => p.n);
}

const novoId = () => `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function novoExercicio() {
  return {
    id: novoId(),
    nome: 'Treino livre',
    descricao: '',
    acendimento: 'um',
    sequencia: null,
    bases: 0,
    apagar: 'toque',
    delayS: 3,
    pontuacao: 'toques_tempo',
    nToques: 20,
    corAlvo: [0, 255, 0],
    corDistrator: [255, 0, 0],
    ratioDistrator: 0.3,
    distratorMs: 1500,
    disposicao: {
      distanciaM: 3,
      pods: [
        { n: 1, x: -2, y: 2 },
        { n: 2, x: 0, y: 3 },
        { n: 3, x: 2, y: 2 },
      ],
    },
    intervalos: { blocos: 1, trabalhoS: 30, descansoS: 0 },
  };
}

export function sentido(e) {
  return e.pontuacao === 'tempo_n' ? 'menor' : 'maior';
}

export function validarExercicio(e) {
  const erros = [];
  const pods = e.disposicao.pods;
  if (pods.length > MAX_PODS) erros.push('Máximo 6 pods');
  if (pods.length < 1) erros.push('Mínimo 1 pod');
  if (new Set(pods.map((p) => p.n)).size !== pods.length) erros.push('Números de pod repetidos');
  if (!(e.pontuacao in PONTUACOES)) erros.push('Tipo de pontuação inválido');
  const acendimento = e.acendimento || 'um';
  if (!(acendimento in ACENDIMENTOS)) erros.push('Modo de acender inválido');
  else if (!pontuacoesPermitidas(acendimento).includes(e.pontuacao)) erros.push('Pontuação não disponível neste modo');
  if (acendimento === 'cores' && podsAlvo(e).length < 2) erros.push('Cores precisa de pelo menos 2 pods');
  const nBases = podsBase(e).length;
  if (!(Number.isInteger(e.bases ?? 0) && (e.bases ?? 0) >= 0 && (e.bases ?? 0) <= 3) || nBases > 3) erros.push('Bases entre 0 e 3');
  if (pods.length >= 1 && podsAlvo(e).length < 1) erros.push('Tem de haver pelo menos 1 pod alvo');
  if (podsDistrator(e).length && acendimento !== 'um') erros.push('Distratores só com "um de cada vez"');
  const fixas = pods.filter((p) => papelDe(p) === 'alvo' && p.cor).map((p) => p.cor.join());
  if (acendimento === 'cores' && new Set(fixas).size !== fixas.length) erros.push('Cores fixas repetidas');
  if (nBases > 0 && !['um', 'sequencia'].includes(acendimento)) erros.push('Bases só com "um de cada vez" ou "sequência"');
  const apagar = e.apagar || 'toque';
  if (!(apagar in APAGAR)) erros.push('Modo de apagar inválido');
  else if (apagar !== 'toque') {
    if (!(e.delayS >= 1 && e.delayS <= 20)) erros.push('Delay entre 1 e 20 s');
    if (acendimento === 'todos') erros.push('Delay não disponível em "apagar todos"');
  }
  if (e.stroop && !(e.stroop in STROOP)) erros.push('Opção Stroop inválida');
  else if (e.stroop && acendimento !== 'cores') erros.push('Stroop só com "cor certa entre várias"');
  if (e.pontuacao === 'tempo_n' && e.intervalos.blocos !== 1) erros.push('Tempo para N toques usa 1 bloco');
  if (e.pontuacao === 'tempo_n' && !(e.nToques >= 1)) erros.push('Número de toques tem de ser pelo menos 1');
  if (e.pontuacao === 'precisao' && podsAlvo(e).length < 2) erros.push('Precisão precisa de pelo menos 2 pods');
  if (e.pontuacao !== 'tempo_n' && !(e.intervalos.trabalhoS > 0)) erros.push('Tempo de trabalho tem de ser maior que 0');
  if (!(e.intervalos.blocos >= 1)) erros.push('Tem de haver pelo menos 1 bloco');
  if (e.intervalos.descansoS < 0) erros.push('Descanso não pode ser negativo');
  return erros;
}

export function validarDuelo(ex) {
  if ((ex.acendimento || 'um') !== 'um') return 'Duelo só com "um de cada vez"';
  if (podsBase(ex).length) return 'Duelo sem bases';
  if (podsDistrator(ex).length) return 'Duelo sem distratores';
  if (ex.pontuacao !== 'toques_tempo') return 'Duelo só com "mais toques em tempo fixo"';
  if (podsAlvo(ex).length < 3) return 'Duelo precisa de pelo menos 3 pods';
  return null;
}
