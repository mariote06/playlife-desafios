// Training app: connect the pod kit, configure an exercise, run it, show the result.
import { Kit } from '../pods/kit.js';
import { WebBluetoothTransport } from '../pods/transport.js';
import { Motor, validarDuelo } from '../desafios/motor.js';
import { novoExercicio, validarExercicio, PONTUACOES } from '../desafios/modelo.js';
import { disposicaoPreset, desenharEsquema, PRESETS } from './esquema.js';

const $ = (id) => document.getElementById(id);
const CORES_DUELO = [[0, 120, 255], [255, 90, 0]];
const NOMES_DUELO = ['Azul', 'Laranja'];
const GUARDAR = 'pd-exercicio';

const DESAFIOS_EM_BREVE = [
  ['Reação BlazePod', 'Mais toques em 30 s'], ['RM Supino', 'Força · kg'], ['RM Peso Morto', 'Força · kg'],
  ['RM Agachamento', 'Força · kg'], ['Push-ups máx.', 'Repetições'], ['Pull-ups máx.', 'Repetições'],
  ['Remo', 'Ergómetro'], ['SkiErg', 'Ergómetro'], ['Echo Bike', 'Ergómetro'], ['BikeErg', 'Ergómetro'],
  ['StairMaster', 'Ergómetro'], ['Passadeira', 'Distâncias'], ['Ergathlon', 'Combinado'],
];

// ---------- state ----------
const transport = new WebBluetoothTransport();
// Each pod keeps its number across sessions (pod id -> number in localStorage).
const memoria = {
  ler() { try { return JSON.parse(localStorage.getItem('pd-numeros') || '{}'); } catch { return {}; } },
  get(id) { return this.ler()[id]; },
  set(id, n) { try { localStorage.setItem('pd-numeros', JSON.stringify({ ...this.ler(), [id]: n })); } catch { /* ignore */ } },
};
const kit = new Kit(transport, { memoria });
let aLigarConhecidos = false;
let exercicio = carregar();
let modo = 'solo';
let pendente = null; // device picked but whose advertisement could not be read
let motor = null;
let relogio = null;
let wakeLock = null;

function carregar() {
  const base = novoExercicio();
  try {
    const s = JSON.parse(localStorage.getItem(GUARDAR) || 'null');
    if (s) return { ...base, ...s, intervalos: { ...base.intervalos, ...s.intervalos }, disposicao: s.disposicao || base.disposicao };
  } catch { /* storage unavailable: use defaults */ }
  base.disposicao = disposicaoPreset('leque', 3, 3);
  return base;
}
function guardar() {
  try { localStorage.setItem(GUARDAR, JSON.stringify(exercicio)); } catch { /* ignore */ }
}

// ---------- navigation ----------
function mostrar(id) {
  ['inicio', 'treino', 'execucao', 'resultado'].forEach((s) => $(s).classList.toggle('hide', s !== id));
  $('btn-voltar').classList.toggle('hide', id === 'inicio' || id === 'execucao');
  $('btn-voltar').dataset.destino = id === 'resultado' ? 'treino' : 'inicio';
  window.scrollTo(0, 0);
}
$('btn-voltar').onclick = () => mostrar($('btn-voltar').dataset.destino);

// ---------- home ----------
for (const [titulo, sub] of DESAFIOS_EM_BREVE) {
  const c = document.createElement('div');
  c.className = 'card em-breve';
  c.setAttribute('aria-disabled', 'true');
  c.innerHTML = `<span class="card-titulo"></span><span class="card-sub"></span>`;
  c.querySelector('.card-titulo').textContent = titulo;
  c.querySelector('.card-sub').textContent = sub;
  $('cards-desafios').append(c);
}
$('card-treino').onclick = () => { mostrar('treino'); atualizar(); ligarConhecidos(); };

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
  atualizar();
}

$('btn-ligar').onclick = () => ligar();

// Reconnect, without the chooser, every pod this site already knows and that is not in the kit.
async function ligarConhecidos() {
  if (aLigarConhecidos) return;
  aLigarConhecidos = true;
  const ligados = new Set([...kit.pods.values()].map((l) => l.id));
  const lista = (await transport.conhecidos()).filter((d) => !ligados.has(d.id));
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
    atualizar();
  }
  aLigarConhecidos = false;
  if (falhas.length) {
    msgKit(`${falhas.map((n) => `Pod ${n}`).join(', ')} não respondeu. Está ligado e perto? Toca nele e usa "Ligar pod".`, true);
  } else if (novos) msgKit(`${novos} pod(s) ligados automaticamente.`);
  if (novos) kit.numbers().forEach((n) => piscar(n));
  atualizar();
}
$('btn-manual').onclick = () => {
  const hex = $('mfr-input').value.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '').slice(-10);
  if (hex.length < 10) return msgKit('Código inválido: faltam bytes (são precisos pelo menos 5).', true);
  const bytes = Uint8Array.from(hex.match(/../g).map((h) => parseInt(h, 16)));
  ligar({ device: pendente || undefined, manualMfr: bytes });
};
$('btn-identificar').onclick = async () => {
  $('btn-identificar').disabled = true;
  await kit.identify();
  atualizar();
};

async function piscar(n) {
  await kit.setColor(n, [255, 90, 0]);
  setTimeout(() => kit.setColor(n, [0, 0, 0]), 600);
}

kit.on('disconnect', (n) => {
  if (!motor || motor.acabou) msgKit(`Pod ${n} desligou-se.`, true);
  atualizar();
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

// ---------- exercise form ----------
const sel = (id, opcoes, valor) => {
  $(id).replaceChildren(...opcoes.map(([v, t]) => new Option(t, v, false, String(v) === String(valor))));
};
sel('pontuacao', Object.entries(PONTUACOES), exercicio.pontuacao);
sel('nPods', [1, 2, 3, 4, 5, 6].map((n) => [n, `${n}`]), exercicio.disposicao.pods.length);
sel('preset', Object.entries(PRESETS), exercicio.disposicao.tipo || 'leque');

function preencherForm() {
  $('pontuacao').value = exercicio.pontuacao;
  $('trabalhoS').value = exercicio.intervalos.trabalhoS;
  $('nToques').value = exercicio.nToques;
  $('blocos').value = exercicio.intervalos.blocos;
  $('descansoS').value = exercicio.intervalos.descansoS;
  $('distancia').value = exercicio.disposicao.distanciaM;
  $('modo').value = modo;
}

function lerForm() {
  const num = (id) => Number($(id).value);
  modo = $('modo').value;
  exercicio.pontuacao = $('pontuacao').value;
  exercicio.nToques = num('nToques');
  exercicio.intervalos = { blocos: num('blocos'), trabalhoS: num('trabalhoS'), descansoS: num('descansoS') };
  if (exercicio.pontuacao === 'tempo_n') exercicio.intervalos.blocos = 1;
  exercicio.disposicao = disposicaoPreset($('preset').value, num('nPods'), num('distancia'));
  guardar();
}

['modo', 'pontuacao', 'trabalhoS', 'nToques', 'blocos', 'descansoS', 'nPods', 'preset', 'distancia']
  .forEach((id) => $(id).addEventListener('change', () => { lerForm(); preencherForm(); atualizar(); }));

function errosConfig() {
  const erros = validarExercicio(exercicio);
  if (modo === 'duelo') { const d = validarDuelo(exercicio); if (d) erros.push(d); }
  return erros;
}

function motivoBloqueio() {
  const precisos = exercicio.disposicao.pods.map((p) => p.n);
  const falta = kit.missingFor(precisos.length);
  if (falta) return falta;
  const ausentes = precisos.filter((n) => !kit.numbers().includes(n));
  if (ausentes.length) return `Falta ligar o pod ${ausentes.join(', ')}`;
  return null;
}

function atualizar() {
  const tempoN = exercicio.pontuacao === 'tempo_n';
  $('lbl-trabalho').classList.toggle('hide', tempoN);
  $('lbl-ntoques').classList.toggle('hide', !tempoN);
  $('blocos').disabled = tempoN;
  desenharKit();
  desenharEsquema($('esquema'), exercicio.disposicao);
  const erros = errosConfig();
  $('erros').textContent = erros.join(' · ');
  const motivo = motivoBloqueio();
  $('motivo-bloqueio').textContent = motivo || '';
  $('btn-comecar').disabled = erros.length > 0 || !!motivo;
}

// ---------- run ----------
const fmt = (ms) => (ms / 1000).toFixed(ms < 10000 ? 1 : 0);

function placar(acertos, erros) {
  const p = $('placar');
  if (modo === 'duelo') {
    p.innerHTML = CORES_DUELO.map((_, i) => `<div class="caixa ${i ? 'b' : 'a'}"><b>${acertos[i]}</b><small>${NOMES_DUELO[i]}</small></div>`).join('');
  } else {
    const e = exercicio.pontuacao === 'precisao' ? `<div class="caixa"><b>${erros}</b><small>erros</small></div>` : '';
    p.innerHTML = `<div class="caixa"><b>${acertos}</b><small>toques</small></div>${e}`;
  }
}

async function comecar() {
  lerForm();
  if (errosConfig().length || motivoBloqueio()) return atualizar();
  mostrar('execucao');
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
  motor = new Motor({ kit, exercicio, duelo: modo === 'duelo' ? { cores: CORES_DUELO } : null });
  const acertos = [0, 0];
  let erros = 0;
  let estado = null;
  placar(modo === 'duelo' ? acertos : 0, 0);
  $('ultimo').textContent = '';
  motor.on('estado', (e) => {
    estado = e;
    const nomes = { contagem: 'Prepara…', trabalho: 'Toca!', descanso: 'Descansa', fim: 'Fim' };
    $('fase').textContent = nomes[e.fase];
    $('fase').className = `fase ${e.fase}`;
    $('bloco').textContent = e.bloco && e.blocos > 1 ? `Bloco ${e.bloco} de ${e.blocos}` : '';
  });
  motor.on('toque', (t) => {
    if (t.acerto) acertos[t.jogador || 0]++; else erros++;
    placar(modo === 'duelo' ? acertos : acertos[0], erros);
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
  mostrarResultado(r);
}

$('btn-comecar').onclick = comecar;
$('btn-parar').onclick = () => motor?.parar();

// ---------- result ----------
function mostrarResultado(r) {
  const ok = r.estado === 'concluida';
  $('res-estado').textContent = ok ? 'Concluída' : `Interrompida — ${r.motivo}`;
  $('res-estado').className = `res-estado ${ok ? 'ok' : 'erro'}`;
  let unidade = 'toques';
  let valor = String(r.pontuacao);
  if (r.duelo) {
    valor = `${r.duelo.pontuacoes[0]}–${r.duelo.pontuacoes[1]}`;
    unidade = r.duelo.vencedor == null ? 'empate' : `ganha ${NOMES_DUELO[r.duelo.vencedor]}`;
  } else if (exercicio.pontuacao === 'tempo_n') {
    valor = ok ? (r.pontuacao / 1000).toFixed(2) : '—';
    unidade = 's';
  } else if (exercicio.pontuacao === 'precisao') unidade = 'pontos';
  $('res-pontuacao').textContent = valor;
  $('res-unidade').textContent = unidade;

  const acertos = r.toques.filter((t) => t.acerto).map((t) => t.ms);
  const caixas = [
    ['Toques certos', acertos.length],
    ['Erros', r.erros],
    ['Reação média', r.mediaMs == null ? '—' : `${Math.round(r.mediaMs)} ms`],
    ['Melhor reação', acertos.length ? `${Math.min(...acertos)} ms` : '—'],
  ];
  if (r.blocos.length > 1) {
    caixas.push(['Por bloco', r.blocos.map((b) => (exercicio.pontuacao === 'tempo_n' ? (b.pontuacao / 1000).toFixed(2) : b.pontuacao)).join(' · ')]);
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
  if (motivoBloqueio()) { mostrar('treino'); return atualizar(); }
  comecar();
};
$('btn-config').onclick = () => { mostrar('treino'); atualizar(); };
$('btn-inicio').onclick = () => mostrar('inicio');

// ---------- boot ----------
preencherForm();
lerForm();
if (!WebBluetoothTransport.available()) msgKit(ERROS_KIT.SEM_BLUETOOTH, true);
