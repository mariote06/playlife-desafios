// BlazePod exercise configuration (the same shape a challenge's `blazepod` block will use).
import { MAX_PODS } from '../pods/kit.js';

export const PONTUACOES = {
  toques_tempo: 'Mais toques em tempo fixo',
  tempo_n: 'Menor tempo para N toques',
  precisao: 'Precisão (toca no verde, evita o vermelho)',
};

export function novoExercicio() {
  return {
    nome: 'Treino livre',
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
  if (e.pontuacao === 'tempo_n' && e.intervalos.blocos !== 1) erros.push('Tempo para N toques usa 1 bloco');
  if (e.pontuacao === 'tempo_n' && !(e.nToques >= 1)) erros.push('Número de toques tem de ser pelo menos 1');
  if (e.pontuacao === 'precisao' && pods.length < 2) erros.push('Precisão precisa de pelo menos 2 pods');
  if (e.pontuacao !== 'tempo_n' && !(e.intervalos.trabalhoS > 0)) erros.push('Tempo de trabalho tem de ser maior que 0');
  if (!(e.intervalos.blocos >= 1)) erros.push('Tem de haver pelo menos 1 bloco');
  if (e.intervalos.descansoS < 0) erros.push('Descanso não pode ser negativo');
  return erros;
}
