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

export const STROOP = {
  '': 'Desligado',
  palavra: 'Toca na cor escrita (fundo engana)',
  fundo: 'Toca na cor do fundo (palavra engana)',
};

export function pontuacoesPermitidas(acendimento) {
  return acendimento === 'um' ? ['toques_tempo', 'tempo_n', 'precisao'] : ['toques_tempo', 'tempo_n'];
}

// Custom order if every entry is a pod of the layout; otherwise 1..n.
export function ordemSequencia(e) {
  const nums = e.disposicao.pods.map((p) => p.n);
  const ok = Array.isArray(e.sequencia) && e.sequencia.length > 0 && e.sequencia.every((n) => nums.includes(n));
  return ok ? [...e.sequencia] : nums;
}

const novoId = () => `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function novoExercicio() {
  return {
    id: novoId(),
    nome: 'Treino livre',
    descricao: '',
    acendimento: 'um',
    sequencia: null,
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

export function podsNecessarios(e) {
  return e.disposicao.pods.length;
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
  if (acendimento === 'cores' && pods.length < 2) erros.push('Cores precisa de pelo menos 2 pods');
  if (e.stroop && !(e.stroop in STROOP)) erros.push('Opção Stroop inválida');
  else if (e.stroop && acendimento !== 'cores') erros.push('Stroop só com "cor certa entre várias"');
  if (e.pontuacao === 'tempo_n' && e.intervalos.blocos !== 1) erros.push('Tempo para N toques usa 1 bloco');
  if (e.pontuacao === 'tempo_n' && !(e.nToques >= 1)) erros.push('Número de toques tem de ser pelo menos 1');
  if (e.pontuacao === 'precisao' && pods.length < 2) erros.push('Precisão precisa de pelo menos 2 pods');
  if (e.pontuacao !== 'tempo_n' && !(e.intervalos.trabalhoS > 0)) erros.push('Tempo de trabalho tem de ser maior que 0');
  if (!(e.intervalos.blocos >= 1)) erros.push('Tem de haver pelo menos 1 bloco');
  if (e.intervalos.descansoS < 0) erros.push('Descanso não pode ser negativo');
  return erros;
}

export function validarDuelo(ex) {
  if ((ex.acendimento || 'um') !== 'um') return 'Duelo só com "um de cada vez"';
  if (ex.pontuacao !== 'toques_tempo') return 'Duelo só com "mais toques em tempo fixo"';
  if (ex.disposicao.pods.length < 3) return 'Duelo precisa de pelo menos 3 pods';
  return null;
}
