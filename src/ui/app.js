// Training app: connect the pod kit, keep a library of exercises, run one, show the result.
import { Kit } from '../pods/kit.js';
import { WebBluetoothTransport } from '../pods/transport.js';
import { Motor } from '../desafios/motor.js';
import {
  novoExercicio, validarExercicio, validarDuelo, PONTUACOES, ACENDIMENTOS, STROOP, APAGAR, pontuacoesPermitidas, ordemSequencia, podsAlvo, podsBase,
} from '../desafios/modelo.js';
import { criarBiblioteca } from '../desafios/biblioteca.js';
import { disposicaoPreset, desenharEsquema, PRESETS } from './esquema.js';
import { criarSom } from './som.js';

const $ = (id) => document.getElementById(id);
const CORES_DUELO = [[0, 120, 255], [255, 90, 0]];
const NOMES_DUELO = ['Azul', 'Laranja'];

const DESAFIOS_EM_BREVE = [
  ['Reação BlazePod', 'Mais toques em 30 s'], ['RM Supino', 'Força · kg'], ['RM Peso Morto', 'Força · kg'],
  ['RM Agachamento', 'Força · kg'], ['Push-ups máx.', 'Repetições'], ['Pull-ups máx.', 'Repetições'],
  ['Remo', 'Ergómetro'], ['SkiErg', 'Ergómetro'], ['Echo Bike', 'Ergómetro'], ['BikeErg', 'Ergómetro'],
  ['StairMaster', 'Ergómetro'], ['Passadeira', 'Distâncias'], ['Ergathlon', 'Combinado'],
];

// ---------- state ----------
const armazenamento = (() => {
  try { localStorage.setItem('pd-teste', '1'); localStorage.removeItem('pd-teste'); return localStorage; } catch {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  }
})();
const biblioteca = criarBiblioteca(armazenamento);
const transport = new WebBluetoothTransport();
// Each pod keeps its number across sessions (pod id -> number).
const memoria = {
  ler() { try { return JSON.parse(armazenamento.getItem('pd-numeros') || '{}'); } catch { return {}; } },
  get(id) { return this.ler()[id]; },
  // A number belongs to one pod only: the last pod that received it.
  set(id, n) {
    const m = Object.fromEntries(Object.entries(this.ler()).filter(([k, v]) => k !== id && v !== n));
    armazenamento.setItem('pd-numeros', JSON.stringify({ ...m, [id]: n }));
  },
};
const kit = new Kit(transport, { memoria });
let aLigarConhecidos = false;
let pendente = null; // device picked but whose advertisement could not be read
let atual = null; // exercise being run
let rascunho = null; // exercise being edited
let motor = null;
let relogio = null;
let wakeLock = null;
const som = criarSom();

// ---------- navigation ----------
const VOLTAR = { treino: 'inicio', editor: 'treino', resultado: 'treino' };
function mostrar(id) {
  ['inicio', 'treino', 'editor', 'execucao', 'resultado'].forEach((s) => $(s).classList.toggle('hide', s !== id));
  $('btn-voltar').classList.toggle('hide', !VOLTAR[id]);
  $('btn-voltar').dataset.destino = VOLTAR[id] || 'inicio';
  window.scrollTo(0, 0);
}
$('btn-voltar').onclick = () => { const d = $('btn-voltar').dataset.destino; mostrar(d); if (d === 'treino') desenharTreino(); };

// ---------- home ----------
for (const [titulo, sub] of DESAFIOS_EM_BREVE) {
  const c = document.createElement('div');
  c.className = 'card em-breve';
  c.setAttribute('aria-disabled', 'true');
  c.innerHTML = '<span class="card-titulo"></span><span class="card-sub"></span>';
  c.querySelector('.card-titulo').textContent = titulo;
  c.querySelector('.card-sub').textContent = sub;
  $('cards-desafios').append(c);
}
$('card-treino').onclick = () => { mostrar('treino'); desenharTreino(); ligarConhecidos(); };

// ---------- kit ----------
function msgKit(texto, erro = false) {
  $('kit-msg').textContent = texto;
  $('kit-msg').classList.toggle('erro', erro);
}

const ERROS_KIT = {
  SEM_BLUETOOTH: 'Este browser não tem Bluetooth. Usa o Chrome no Android (ou o Bluefy no iPhone).',
  POD_REPETIDO: 'Esse pod já está ligado.',
  KIT_CHEIO: 'O kit já tem 6 pods.',
};

async function ligar(opcoes) {
  msgKit('A ligar…');
  try {
    const n = await kit.addPod(opcoes);
    pendente = null;
    $('manual').classList.add('hide');
    msgKit(`Pod ${n} ligado.`);
    piscar(n);
  } catch (e) {
    if (e.message === 'SEM_ANUNCIO') {
      pendente = e.device || null;
      $('manual').classList.remove('hide');
      msgKit('Não consegui ler o código do pod automaticamente.', true);
    } else if (e.name === 'NotFoundError') {
      msgKit('Nenhum pod escolhido.');
    } else {
      msgKit(ERROS_KIT[e.message] || `Não foi possível ligar: ${e.message}`, true);
    }
  }
  desenharTreino();
}

$('btn-ligar').onclick = () => ligar();
$('btn-manual').onclick = () => {
  const hex = $('mfr-input').value.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '').slice(-10);
  if (hex.length < 10) return msgKit('Código inválido: faltam bytes (são precisos pelo menos 5).', true);
  const bytes = Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));
  ligar({ device: pendente || undefined, manualMfr: bytes });
};
$('btn-identificar').onclick = async () => {
  $('btn-identificar').disabled = true;
  await kit.identify();
  desenharTreino();
};

// Reconnect, without the chooser, every pod this site already knows and that is not in the kit.
async function ligarConhecidos() {
  if (aLigarConhecidos) return;
  aLigarConhecidos = true;
  const ligados = new Set([...kit.pods.values()].map((l) => l.id));
  // Pods that own a number connect first, so a pod without one cannot take it.
  const lista = (await transport.conhecidos()).filter((d) => !ligados.has(d.id))
    .sort((a, b) => (memoria.get(a.id) == null) - (memoria.get(b.id) == null));
  const falhas = [];
  let novos = 0;
  for (const device of lista) {
    if (kit.size >= 6) break;
    msgKit(`A ligar pods guardados… (${novos + falhas.length + 1}/${lista.length})`);
    try {
      await kit.addPod({ device });
      novos++;
    } catch {
      falhas.push(memoria.get(device.id) ?? '?');
    }
    desenharKit();
  }
  aLigarConhecidos = false;
  if (falhas.length) {
    msgKit(`${falhas.map((n) => `Pod ${n}`).join(', ')} não respondeu. Está ligado e perto? Toca nele e usa "Ligar pod".`, true);
  } else if (novos) msgKit(`${novos} pod(s) ligados automaticamente.`);
  if (novos) kit.numbers().forEach((n) => piscar(n));
  desenharKit();
}

async function piscar(n) {
  await kit.setColor(n, [255, 90, 0]);
  setTimeout(() => kit.setColor(n, [0, 0, 0]), 600);
}

kit.on('disconnect', (n) => {
  if (!motor || motor.acabou) msgKit(`Pod ${n} desligou-se.`, true);
  desenharKit();
});

function desenharKit() {
  const ul = $('lista-pods');
  ul.replaceChildren();
  for (const n of kit.numbers()) {
    const li = document.createElement('li');
    li.className = 'pod';
    li.innerHTML = `<span class="num">${n}</span><button>Piscar</button>`;
    li.querySelector('button').onclick = () => piscar(n);
    ul.append(li);
  }
  $('btn-identificar').disabled = kit.size === 0;
  $('btn-ligar').disabled = kit.size >= 6;
}

// ---------- library ----------
const modoDe = (ex) => ex.modo || 'solo';

function resumo(ex) {
  const p = podsAlvo(ex).length;
  const nb = podsBase(ex).length;
  const bases = nb ? ` + ${nb} base${nb > 1 ? 's' : ''}` : '';
  const apagar = (ex.apagar || 'toque') !== 'toque' ? ` · ${APAGAR[ex.apagar].toLowerCase()} ${ex.delayS} s` : '';
  const tempo = ex.pontuacao === 'tempo_n' ? `${ex.nToques} toques` : `${ex.intervalos.trabalhoS} s`;
  const blocos = ex.intervalos.blocos > 1 ? `${ex.intervalos.blocos} × ` : '';
  const duelo = modoDe(ex) === 'duelo' ? ' · duelo' : '';
  const stroop = ex.stroop ? ' · Stroop' : '';
  return `${p} pods${bases} · ${ACENDIMENTOS[ex.acendimento || 'um']} · ${blocos}${tempo}${apagar}${duelo}${stroop}`;
}

function errosDe(ex) {
  const erros = validarExercicio(ex);
  if (modoDe(ex) === 'duelo') { const d = validarDuelo(ex); if (d) erros.push(d); }
  return erros;
}

function motivoBloqueio(ex) {
  const precisos = ex.disposicao.pods.map((p) => p.n);
  const falta = kit.missingFor(precisos.length);
  if (falta) return falta;
  const ausentes = precisos.filter((n) => !kit.numbers().includes(n));
  return ausentes.length ? `Falta ligar o pod ${ausentes.join(', ')}` : null;
}

function desenharTreino() {
  desenharKit();
  $('lista-msg').textContent = '';
  const ul = $('biblioteca');
  ul.replaceChildren();
  for (const ex of biblioteca.listar()) {
    const li = document.createElement('li');
    li.className = 'exercicio';
    li.dataset.id = ex.id;
    li.innerHTML = `<svg viewBox="0 0 10 10"></svg><div><div class="ex-nome"></div><div class="ex-info"></div></div>
      <div class="acoes"><button class="comecar">Começar</button><button class="editar">Editar</button>
      <button class="duplicar">Duplicar</button><button class="apagar">Apagar</button></div>`;
    li.querySelector('.ex-nome').textContent = ex.nome;
    li.querySelector('.ex-info').textContent = resumo(ex);
    desenharEsquema(li.querySelector('svg'), ex.disposicao, { mini: true });
    li.querySelector('.comecar').onclick = () => comecar(ex.id);
    li.querySelector('.editar').onclick = () => abrirEditor(ex);
    li.querySelector('.duplicar').onclick = () => { biblioteca.duplicar(ex.id); desenharTreino(); };
    const apagar = li.querySelector('.apagar');
    apagar.onclick = () => {
      if (!apagar.classList.contains('confirmar')) {
        apagar.classList.add('confirmar');
        apagar.textContent = 'Confirmar?';
        setTimeout(() => { apagar.classList.remove('confirmar'); apagar.textContent = 'Apagar'; }, 4000);
        return;
      }
      biblioteca.apagar(ex.id);
      desenharTreino();
    };
    ul.append(li);
  }
  if (!ul.children.length) $('lista-msg').textContent = 'Ainda não tens exercícios. Carrega em "+ Novo".';
}

$('btn-novo').onclick = () => {
  const ex = novoExercicio();
  ex.nome = 'Novo exercício';
  ex.disposicao = disposicaoPreset('leque', 3, 2);
  abrirEditor(ex);
};

// ---------- editor ----------
const sel = (id, opcoes, valor) => {
  $(id).replaceChildren(...opcoes.map(([v, t]) => new Option(t, v, false, String(v) === String(valor))));
};
sel('acendimento', Object.entries(ACENDIMENTOS), 'um');
sel('stroop', Object.entries(STROOP), '');
sel('bases', [0, 1, 2, 3].map((n) => [n, n ? `${n}` : 'Sem bases']), 0);
sel('apagar', Object.entries(APAGAR), 'toque');
sel('nPods', [1, 2, 3, 4, 5, 6].map((n) => [n, `${n}`]), 3);
sel('preset', Object.entries(PRESETS), 'leque');

function abrirEditor(ex) {
  rascunho = JSON.parse(JSON.stringify(ex));
  rascunho.acendimento ||= 'um';
  rascunho.modo ||= 'solo';
  $('nome').value = rascunho.nome;
  $('descricao').value = rascunho.descricao || '';
  $('acendimento').value = rascunho.acendimento;
  $('stroop').value = rascunho.stroop || '';
  $('modo').value = rascunho.modo;
  $('trabalhoS').value = rascunho.intervalos.trabalhoS;
  $('nToques').value = rascunho.nToques;
  $('blocos').value = rascunho.intervalos.blocos;
  $('descansoS').value = rascunho.intervalos.descansoS;
  $('nPods').value = podsAlvo(rascunho).length;
  $('bases').value = podsBase(rascunho).length;
  $('apagar').value = rascunho.apagar || 'toque';
  $('delayS').value = rascunho.delayS ?? 3;
  $('preset').value = rascunho.disposicao.tipo || 'leque';
  $('distancia').value = rascunho.disposicao.distanciaM;
  $('ordem').value = rascunho.sequencia ? rascunho.sequencia.join(' ') : '';
  preencherPontuacoes();
  mostrar('editor');
  atualizarEditor();
}

function preencherPontuacoes() {
  const permitidas = pontuacoesPermitidas(rascunho.acendimento);
  if (!permitidas.includes(rascunho.pontuacao)) rascunho.pontuacao = permitidas[0];
  sel('pontuacao', permitidas.map((p) => [p, PONTUACOES[p]]), rascunho.pontuacao);
}

function lerEditor() {
  const num = (id) => Number($(id).value);
  rascunho.nome = $('nome').value.trim() || 'Sem nome';
  rascunho.descricao = $('descricao').value.trim();
  rascunho.acendimento = $('acendimento').value;
  rascunho.stroop = rascunho.acendimento === 'cores' ? $('stroop').value || null : null;
  rascunho.modo = $('modo').value;
  rascunho.pontuacao = $('pontuacao').value;
  preencherPontuacoes();
  rascunho.nToques = num('nToques');
  rascunho.intervalos = { blocos: num('blocos'), trabalhoS: num('trabalhoS'), descansoS: num('descansoS') };
  if (rascunho.pontuacao === 'tempo_n') rascunho.intervalos.blocos = 1;
  rascunho.apagar = $('apagar').value;
  rascunho.delayS = num('delayS');
  const tipo = $('preset').value;
  const n = num('nPods');
  const nb = num('bases');
  const d = num('distancia');
  const atualDisp = rascunho.disposicao;
  if (atualDisp.tipo !== tipo || podsAlvo(rascunho).length !== n || podsBase(rascunho).length !== nb || atualDisp.distanciaM !== d) {
    rascunho.disposicao = disposicaoPreset(tipo, n, d, nb);
  }
  rascunho.bases = nb;
  const ordem = ($('ordem').value.match(/\d+/g) || []).map(Number);
  rascunho.sequencia = ordem.length ? ordem : null;
  rascunho.sequencia = rascunho.acendimento === 'sequencia' && rascunho.sequencia ? ordemSequencia(rascunho) : rascunho.sequencia;
}

function atualizarEditor() {
  const tempoN = rascunho.pontuacao === 'tempo_n';
  $('lbl-trabalho').classList.toggle('hide', tempoN);
  $('lbl-ntoques').classList.toggle('hide', !tempoN);
  $('blocos').disabled = tempoN;
  $('blocos').value = rascunho.intervalos.blocos;
  $('lbl-ordem').classList.toggle('hide', rascunho.acendimento !== 'sequencia');
  $('lbl-stroop').classList.toggle('hide', rascunho.acendimento !== 'cores');
  $('lbl-delay').classList.toggle('hide', (rascunho.apagar || 'toque') === 'toque');
  if (rascunho.acendimento === 'sequencia') $('ordem').placeholder = `por omissão: ${ordemSequencia(rascunho).join(' ')}`;
  desenharEsquema($('esquema'), rascunho.disposicao);
  const erros = errosDe(rascunho);
  $('erros').textContent = erros.join(' · ');
  $('btn-guardar').disabled = erros.length > 0;
}

['nome', 'descricao', 'acendimento', 'stroop', 'bases', 'apagar', 'delayS', 'modo', 'pontuacao', 'trabalhoS', 'nToques', 'blocos', 'descansoS', 'nPods', 'preset', 'distancia', 'ordem']
  .forEach((id) => $(id).addEventListener('change', () => { lerEditor(); atualizarEditor(); }));
$('nome').addEventListener('input', () => { lerEditor(); atualizarEditor(); });

$('btn-guardar').onclick = () => {
  lerEditor();
  if (errosDe(rascunho).length) return atualizarEditor();
  biblioteca.guardar(rascunho);
  rascunho = null;
  mostrar('treino');
  desenharTreino();
};
$('btn-cancelar').onclick = () => { rascunho = null; mostrar('treino'); desenharTreino(); };

// ---------- run ----------
const fmt = (ms) => (ms / 1000).toFixed(ms < 10000 ? 1 : 0);
const css = ([r, g, b]) => `rgb(${r},${g},${b})`;

function placar(ex, acertos, erros) {
  const p = $('placar');
  if (modoDe(ex) === 'duelo') {
    p.innerHTML = CORES_DUELO.map((_, i) => `<div class="caixa ${i ? 'b' : 'a'}"><b>${acertos[i]}</b><small>${NOMES_DUELO[i]}</small></div>`).join('');
  } else {
    const comErros = ex.pontuacao === 'precisao' || ex.acendimento === 'cores';
    const e = comErros ? `<div class="caixa"><b>${erros}</b><small>erros</small></div>` : '';
    p.innerHTML = `<div class="caixa"><b>${acertos[0]}</b><small>toques</small></div>${e}`;
  }
}

// Target colour fills the bottom 3/4 of the screen; text dark on light colours.
function mostrarAlvo(a) {
  $('alvo').classList.toggle('hide', !a);
  $('execucao').classList.toggle('com-alvo', !!a);
  if (!a) return;
  const fundo = a.fundo || a.cor;
  const [r, g, b] = fundo;
  $('alvo').style.background = css(fundo);
  $('alvo').style.color = 0.299 * r + 0.587 * g + 0.114 * b >= 140 ? '#111' : '#fff';
  $('alvo-nome').textContent = a.palavra || a.nome;
}

async function comecar(id) {
  const ex = biblioteca.obter(id);
  if (!ex) return desenharTreino();
  const bloqueio = errosDe(ex)[0] || motivoBloqueio(ex);
  if (bloqueio) {
    $('lista-msg').textContent = `${ex.nome}: ${bloqueio}`;
    return;
  }
  atual = ex;
  som.preparar(); // still inside the tap, before any await
  mostrar('execucao');
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
  motor = new Motor({ kit, exercicio: ex, duelo: modoDe(ex) === 'duelo' ? { cores: CORES_DUELO } : null });
  const acertos = [0, 0];
  let erros = 0;
  let estado = null;
  placar(ex, acertos, 0);
  $('ultimo').textContent = '';
  mostrarAlvo(null);
  motor.on('estado', (e) => {
    estado = e;
    som.fase(e);
    const nomes = { contagem: 'Prepara…', trabalho: 'Toca!', descanso: 'Descansa', fim: 'Fim' };
    $('fase').textContent = nomes[e.fase];
    $('fase').className = `fase ${e.fase}`;
    $('bloco').textContent = e.bloco && e.blocos > 1 ? `Bloco ${e.bloco} de ${e.blocos}` : '';
    if (e.fase !== 'trabalho') mostrarAlvo(null);
  });
  motor.on('alvo', (a) => mostrarAlvo(a));
  motor.on('base', (b) => {
    $('fase').textContent = b.aguardar ? 'Volta à base' : 'Toca!';
    $('fase').className = `fase ${b.aguardar ? 'base' : 'trabalho'}`;
  });
  motor.on('toque', (t) => {
    if (t.acerto) acertos[t.jogador || 0]++; else erros++;
    placar(ex, acertos, erros);
    $('ultimo').textContent = `Pod ${t.n} · ${t.ms} ms${t.acerto ? '' : ' · erro'}`;
  });
  clearInterval(relogio);
  relogio = setInterval(() => {
    if (!estado || estado.fase === 'fim') return;
    const passado = performance.now() - estado.inicio;
    $('tempo').textContent = estado.duracaoMs == null
      ? fmt(passado)
      : Math.max(0, Math.ceil((estado.duracaoMs - passado) / 1000));
  }, 100);
  const r = await motor.iniciar();
  clearInterval(relogio);
  try { await wakeLock?.release(); } catch { /* ignore */ }
  mostrarResultado(ex, r);
}

$('btn-parar').onclick = () => motor?.parar();
const textoSom = () => { $('btn-som').textContent = som.ligado ? '🔊 Som ligado' : '🔇 Som desligado'; };
$('btn-som').onclick = () => {
  som.alternar();
  try { armazenamento.setItem('pd-som', som.ligado ? '1' : '0'); } catch { /* ignore */ }
  textoSom();
};
if (armazenamento.getItem('pd-som') === '0') som.alternar();
textoSom();

// ---------- result ----------
function mostrarResultado(ex, r) {
  const ok = r.estado === 'concluida';
  $('res-estado').textContent = ok ? `Concluída · ${ex.nome}` : `Interrompida — ${r.motivo}`;
  $('res-estado').className = `res-estado ${ok ? 'ok' : 'erro'}`;
  let unidade = 'toques';
  let valor = String(r.pontuacao);
  if (r.duelo) {
    valor = `${r.duelo.pontuacoes[0]}–${r.duelo.pontuacoes[1]}`;
    unidade = r.duelo.vencedor == null ? 'empate' : `ganha ${NOMES_DUELO[r.duelo.vencedor]}`;
  } else if (ex.pontuacao === 'tempo_n') {
    valor = ok ? (r.pontuacao / 1000).toFixed(2) : '—';
    unidade = 's';
  } else if (ex.pontuacao === 'precisao' || ex.acendimento === 'cores') unidade = 'pontos';
  $('res-pontuacao').textContent = valor;
  $('res-unidade').textContent = unidade;

  const acertos = r.toques.filter((t) => t.acerto).map((t) => t.ms);
  const caixas = [
    ['Toques certos', acertos.length],
    ['Erros', r.erros],
    ...((ex.apagar || 'toque') !== 'toque' ? [['Falhados', r.falhados]] : []),
    ['Reação média', r.mediaMs == null ? '—' : `${Math.round(r.mediaMs)} ms`],
    ['Melhor reação', acertos.length ? `${Math.min(...acertos)} ms` : '—'],
  ];
  if (r.blocos.length > 1) {
    caixas.push(['Por bloco', r.blocos.map((b) => (ex.pontuacao === 'tempo_n' ? (b.pontuacao / 1000).toFixed(2) : b.pontuacao)).join(' · ')]);
  }
  $('res-detalhe').replaceChildren(...caixas.map(([t, v]) => {
    const d = document.createElement('div');
    d.innerHTML = '<b></b><small></small>';
    d.querySelector('b').textContent = v;
    d.querySelector('small').textContent = t;
    return d;
  }));
  mostrar('resultado');
}

$('btn-repetir').onclick = () => {
  if (!atual) return mostrar('treino');
  if (motivoBloqueio(atual)) { mostrar('treino'); desenharTreino(); $('lista-msg').textContent = `${atual.nome}: ${motivoBloqueio(atual)}`; return; }
  comecar(atual.id);
};
$('btn-config').onclick = () => { mostrar('treino'); desenharTreino(); };
$('btn-inicio').onclick = () => mostrar('inicio');

// ---------- boot ----------
if (!WebBluetoothTransport.available()) msgKit(ERROS_KIT.SEM_BLUETOOTH, true);
