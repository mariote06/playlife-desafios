// Training app: connect the pod kit, keep a library of exercises, run one, show the result.
import { Kit } from '../pods/kit.js';
import { WebBluetoothTransport } from '../pods/transport.js';
import { Motor } from '../desafios/motor.js';
import {
  novoExercicio, validarExercicio, validarDuelo, sentido, PONTUACOES, PAPEIS, PALETA, papelDe, podsDistrator, podsNecessarios, ACENDIMENTOS, STROOP, APAGAR, pontuacoesPermitidas, ordemSequencia, podsAlvo, podsBase,
} from '../desafios/modelo.js';
import { criarBiblioteca, filtrarExercicios } from '../desafios/biblioteca.js';
import { criarHistorico } from '../desafios/historico.js';
import { criarBibliotecaRemota } from '../dados/remota.js';
import { ligarFirebase, configurado, erroAuth } from '../dados/ligar.js';
import { disposicaoPreset, desenharEsquema, PRESETS, encaixar, adicionarPod, removerPod } from './esquema.js';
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
// Training app (TEF phones) or management app (index.html?gestao, on a PC).
const MODO = new URLSearchParams(location.search).has('gestao') ? 'gestao' : 'treino';
document.body.dataset.modo = MODO;
const bibliotecaLocal = criarBiblioteca(armazenamento);
// Shared library once Firebase is configured; until then each phone keeps its own (editable) list.
let biblioteca = configurado() ? criarBibliotecaRemota(null, armazenamento) : bibliotecaLocal;
let podeEditar = MODO === 'treino' && !configurado();
let souAdmin = false;
let ligacao = null;
const historico = criarHistorico(armazenamento);
const filtro = { texto: '', pods: null, acendimento: null };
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
const ECRAS = ['login', 'pessoas', 'importar', 'inicio', 'rapido', 'treino', 'resultados', 'pods', 'editor', 'execucao', 'resultado'];
const COM_NAV = ['inicio', 'rapido', 'treino', 'resultados', 'pods'];
const VOLTAR = { editor: 'treino', resultado: 'treino' };
const DESENHAR = {
  inicio: () => desenharInicio(),
  rapido: () => desenharRapido(),
  treino: () => { desenharTreino(); if (MODO === 'treino') ligarConhecidos(); },
  pessoas: () => desenharPessoas(),
  importar: () => desenharImportar(),
  resultados: () => desenharHistorico(),
  pods: () => { desenharKit(); ligarConhecidos(); },
};
function mostrar(id) {
  ECRAS.forEach((s) => $(s).classList.toggle('hide', s !== id));
  // On a PC the management editor opens beside the list.
  const lado = MODO === 'gestao' && id === 'editor';
  if (lado) $('treino').classList.remove('hide');
  document.querySelector('main').classList.toggle('lado-a-lado', lado);
  if (MODO === 'gestao') {
    const tab = { treino: 'tab-jogos', editor: 'tab-jogos', pessoas: 'tab-pessoas', importar: 'tab-importar' }[id];
    document.querySelectorAll('#gestao-tabs button').forEach((b) => b.classList.toggle('ativo', b.id === tab));
  }
  document.body.classList.toggle('sem-nav', !COM_NAV.includes(id));
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('ativo', b.dataset.ecra === id));
  $('btn-voltar').classList.toggle('hide', !VOLTAR[id]);
  $('btn-voltar').dataset.destino = VOLTAR[id] || 'inicio';
  window.scrollTo(0, 0);
}
function ir(id) { mostrar(id); DESENHAR[id]?.(); }
document.querySelectorAll('#nav button').forEach((b) => { b.onclick = () => ir(b.dataset.ecra); });
$('btn-voltar').onclick = () => ir($('btn-voltar').dataset.destino);
$('kit-chip').onclick = () => ir('pods');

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
$('card-treino').onclick = () => ir('treino');
$('card-rapido').onclick = () => ir('rapido');

function desenharInicio() {
  const r = historico.listar()[0];
  $('ultimo-resultado').classList.toggle('hide', !r);
  if (r) {
    $('ultimo-resultado').textContent = '';
    $('ultimo-resultado').append('Último: ', Object.assign(document.createElement('b'), { textContent: `${r.exercicio} · ${r.valor} ${r.unidade}` }), ` · ${dataHora(r.data)}`);
  }
}

const dataHora = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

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
let conhecidosTentados = false; // once per app opening; later reconnects use "Ligar pod"
async function ligarConhecidos() {
  if (aLigarConhecidos || conhecidosTentados) return;
  conhecidosTentados = true;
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
  $('kit-chip-txt').textContent = `${kit.size}/6`;
  $('kit-chip').classList.toggle('ligado', kit.size > 0);
}

// ---------- library ----------
const modoDe = (ex) => ex.modo || 'solo';

function resumo(ex) {
  const p = podsAlvo(ex).length;
  const nb = podsBase(ex).length;
  const nd = podsDistrator(ex).length;
  const bases = (nb ? ` + ${nb} base${nb > 1 ? 's' : ''}` : '') + (nd ? ` + ${nd} distrator${nd > 1 ? 'es' : ''}` : '');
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
  const precisos = podsNecessarios(ex);
  const falta = kit.missingFor(precisos.length);
  if (falta) return `${falta} — liga-os no separador Pods`;
  const ausentes = precisos.filter((n) => !kit.numbers().includes(n));
  return ausentes.length ? `Falta ligar o pod ${ausentes.join(', ')}` : null;
}

const ICONES = { comecar: '▶', editar: '✎', duplicar: '⧉', apagar: '🗑' };

function desenharFiltros() {
  const chip = (cont, valor, texto, ativo, aoClicar) => {
    const b = document.createElement('button');
    b.textContent = texto;
    b.dataset.valor = valor;
    b.classList.toggle('ativo', ativo);
    b.onclick = aoClicar;
    cont.append(b);
  };
  $('filtro-pods').replaceChildren();
  chip($('filtro-pods'), '', 'Todos os pods', filtro.pods == null, () => { filtro.pods = null; desenharTreino(); });
  for (let n = 1; n <= 6; n++) chip($('filtro-pods'), n, `${n} pods`, filtro.pods === n, () => { filtro.pods = n; desenharTreino(); });
  $('filtro-modo').replaceChildren();
  chip($('filtro-modo'), '', 'Todos os modos', !filtro.acendimento, () => { filtro.acendimento = null; desenharTreino(); });
  for (const [k, t] of Object.entries(ACENDIMENTOS)) chip($('filtro-modo'), k, t, filtro.acendimento === k, () => { filtro.acendimento = k; desenharTreino(); });
  $('btn-filtros').classList.toggle('ativo', filtro.pods != null || !!filtro.acendimento);
}

function desenharTreino() {
  desenharKit();
  desenharFiltros();
  $('lista-msg').textContent = '';
  const ul = $('biblioteca');
  ul.replaceChildren();
  const todos = biblioteca.listar();
  for (const ex of filtrarExercicios(todos, filtro)) {
    const li = document.createElement('li');
    li.className = 'exercicio';
    li.dataset.id = ex.id;
    const acoes = podeEditar ? Object.entries(ICONES) : [['comecar', ICONES.comecar]];
    li.innerHTML = `<div class="ex-visual"><svg viewBox="0 0 10 10"></svg></div>
      <span class="ex-pods"></span>
      <div class="ex-texto"><div class="ex-nome"></div><div class="ex-info"></div>
        <div class="ex-desc"></div><button class="ex-mais hide">Mais</button><div class="ex-recorde"></div></div>
      <div class="acoes">${acoes.map(([c, i]) => `<button class="${c}" aria-label="${c}">${i}</button>`).join('')}</div>`;
    li.querySelector('.ex-pods').textContent = `● ${ex.disposicao.pods.length}`;
    li.querySelector('.ex-nome').textContent = ex.nome;
    li.querySelector('.ex-info').textContent = resumo(ex);
    const desc = li.querySelector('.ex-desc');
    desc.textContent = ex.descricao || '';
    const mais = li.querySelector('.ex-mais');
    if ((ex.descricao || '').length > 90) {
      mais.classList.remove('hide');
      mais.onclick = () => { const a = desc.classList.toggle('aberta'); mais.textContent = a ? 'Menos' : 'Mais'; };
    }
    const best = historico.melhor(ex.id);
    li.querySelector('.ex-recorde').textContent = best ? `🏆 Recorde: ${best.valor} ${best.unidade}` : '';
    desenharEsquema(li.querySelector('svg'), ex.disposicao, { mini: true });
    li.querySelector('.comecar').onclick = () => comecar(ex.id);
    ul.append(li);
    if (!podeEditar) continue;
    li.querySelector('.editar').onclick = () => abrirEditor(ex);
    li.querySelector('.duplicar').onclick = () => { escrever(biblioteca.duplicar(ex.id)); desenharTreino(); };
    const apagar = li.querySelector('.apagar');
    apagar.onclick = () => {
      if (!apagar.classList.contains('confirmar')) {
        apagar.classList.add('confirmar');
        apagar.textContent = 'Confirmar?';
        setTimeout(() => { apagar.classList.remove('confirmar'); apagar.textContent = ICONES.apagar; }, 4000);
        return;
      }
      escrever(biblioteca.apagar(ex.id));
      desenharTreino();
    };
  }
  $('btn-novo').classList.toggle('hide', !podeEditar);
  if (!todos.length) {
    $('lista-msg').textContent = podeEditar ? 'Ainda não há jogos. Carrega em ＋ para criar um.'
      : 'Ainda não há jogos na biblioteca da Playlife (ou estás sem internet na primeira abertura).';
  }
  else if (!ul.children.length) $('lista-msg').textContent = 'Nenhum exercício com estes filtros.';
}

$('pesquisa').addEventListener('input', () => { filtro.texto = $('pesquisa').value; desenharTreino(); });
$('btn-filtros').onclick = () => $('filtros').classList.toggle('hide');

$('btn-novo').onclick = () => {
  const ex = novoExercicio();
  ex.nome = 'Novo exercício';
  ex.disposicao = disposicaoPreset('leque', 3, 2);
  abrirEditor(ex);
};

// ---------- quick training ----------
const MODOS_RAPIDO = ['um', 'cores', 'sequencia', 'todos'];
function exercicioRapido() {
  const n = Number($('rapido-pods').value);
  const ex = { ...novoExercicio(), id: 'rapido', nome: 'Treino rápido', acendimento: $('rapido-modo').value };
  ex.intervalos = { blocos: 1, trabalhoS: Number($('rapido-tempo').value), descansoS: 0 };
  ex.disposicao = disposicaoPreset('leque', n, 2);
  return ex;
}
function desenharRapido() {
  const ex = exercicioRapido();
  desenharEsquema($('rapido-esquema'), ex.disposicao);
  $('rapido-msg').textContent = validarExercicio(ex)[0] || '';
}
['rapido-pods', 'rapido-tempo', 'rapido-modo'].forEach((id) => $(id).addEventListener('change', desenharRapido));
$('btn-rapido').onclick = () => {
  const ex = exercicioRapido();
  const bloqueio = validarExercicio(ex)[0] || motivoBloqueio(ex);
  if (bloqueio) { $('rapido-msg').textContent = bloqueio; return; }
  comecarEx(ex);
};

// ---------- editor ----------
const sel = (id, opcoes, valor) => {
  $(id).replaceChildren(...opcoes.map(([v, t]) => new Option(t, v, false, String(v) === String(valor))));
};
sel('acendimento', Object.entries(ACENDIMENTOS), 'um');
sel('rapido-pods', [1, 2, 3, 4, 5, 6].map((n) => [n, `${n}`]), 3);
sel('rapido-modo', MODOS_RAPIDO.map((k) => [k, ACENDIMENTOS[k]]), 'um');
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
  $('nPods').value = Math.max(1, podsAlvo(rascunho).length);
  $('bases').value = podsBase(rascunho).length;
  $('apagar').value = rascunho.apagar || 'toque';
  $('delayS').value = rascunho.delayS ?? 3;
  $('preset').value = rascunho.disposicao.tipo || 'leque';
  $('distancia').value = rascunho.disposicao.distanciaM;
  podSel = null;
  document.querySelector('details.modelo').open = false;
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
  rascunho.bases = podsBase(rascunho).length;
}

function atualizarEditor() {
  const tempoN = rascunho.pontuacao === 'tempo_n';
  $('lbl-trabalho').classList.toggle('hide', tempoN);
  $('lbl-ntoques').classList.toggle('hide', !tempoN);
  $('blocos').disabled = tempoN;
  $('blocos').value = rascunho.intervalos.blocos;
  $('lbl-stroop').classList.toggle('hide', rascunho.acendimento !== 'cores');
  $('lbl-delay').classList.toggle('hide', (rascunho.apagar || 'toque') === 'toque');
  desenharEditorPods();
  const erros = errosDe(rascunho);
  $('erros').textContent = erros.join(' · ');
  $('btn-guardar').disabled = erros.length > 0;
}

['nome', 'descricao', 'acendimento', 'stroop', 'apagar', 'delayS', 'modo', 'pontuacao', 'trabalhoS', 'nToques', 'blocos', 'descansoS']
  .forEach((id) => $(id).addEventListener('change', () => { lerEditor(); atualizarEditor(); }));
$('nome').addEventListener('input', () => { lerEditor(); atualizarEditor(); });

$('btn-guardar').onclick = () => {
  lerEditor();
  if (errosDe(rascunho).length) return atualizarEditor();
  escrever(biblioteca.guardar(rascunho));
  rascunho = null;
  ir('treino');
};
$('btn-cancelar').onclick = () => { rascunho = null; ir('treino'); };

// ---------- free-form pod layout ----------
let podSel = null; // pod number open in the panel
const podDe = (n) => rascunho.disposicao.pods.find((p) => p.n === n);
const distTxt = (p) => `${(Math.round(Math.hypot(p.x, p.y) * 10) / 10).toString().replace('.', ',')} m do cliente`;

function mudarDisposicao(d) {
  rascunho.disposicao = { ...d, tipo: 'livre' };
  rascunho.sequencia = null; // order now lives on the pods
  rascunho.bases = podsBase(rascunho).length;
  atualizarEditor();
}

function desenharEditorPods() {
  desenharEsquema($('esquema'), rascunho.disposicao, { grelha: true, selecionado: podSel, ordem: rascunho.acendimento === 'sequencia' });
  $('btn-add-pod').disabled = rascunho.disposicao.pods.length >= 6;
  const p = podSel != null ? podDe(podSel) : null;
  if (!p) { podSel = null; $('pod-painel').classList.add('hide'); return; }
  $('pod-painel').classList.remove('hide');
  $('pod-titulo').textContent = `Pod ${p.n} · ${distTxt(p)}`;
  const papel = papelDe(p);
  $('pod-papeis').replaceChildren(...Object.entries(PAPEIS).map(([k, t]) => {
    const b = document.createElement('button');
    b.textContent = t; b.dataset.papel = k; b.classList.toggle('ativo', papel === k);
    b.onclick = () => { const q = podDe(podSel); q.papel = k; delete q.base; if (k !== 'alvo') { delete q.cor; delete q.ordem; } mudarDisposicao(rascunho.disposicao); };
    return b;
  }));
  $('pod-cor-bloco').classList.toggle('hide', papel !== 'alvo');
  const nenhuma = document.createElement('button');
  nenhuma.textContent = 'Nenhuma'; nenhuma.dataset.cor = ''; nenhuma.classList.toggle('ativo', !p.cor);
  nenhuma.onclick = () => { delete podDe(podSel).cor; mudarDisposicao(rascunho.disposicao); };
  $('pod-cores').replaceChildren(nenhuma, ...PALETA.map((c) => {
    const b = document.createElement('button');
    b.className = 'cor'; b.title = c.nome; b.dataset.cor = c.nome; b.style.background = `rgb(${c.rgb.join(',')})`;
    b.classList.toggle('ativo', !!p.cor && p.cor.join() === c.rgb.join());
    b.onclick = () => { podDe(podSel).cor = [...c.rgb]; mudarDisposicao(rascunho.disposicao); };
    return b;
  }));
  $('pod-ordem-bloco').classList.toggle('hide', !(rascunho.acendimento === 'sequencia' && papel === 'alvo'));
  $('pod-ordem').value = p.ordem || '';
}

$('pod-ordem').addEventListener('change', () => {
  const v = Number($('pod-ordem').value);
  const q = podDe(podSel);
  if (v >= 1) q.ordem = Math.min(6, Math.round(v)); else delete q.ordem;
  mudarDisposicao(rascunho.disposicao);
});
$('btn-fechar-pod').onclick = () => { podSel = null; desenharEditorPods(); };
$('btn-remover-pod').onclick = () => { const d = removerPod(rascunho.disposicao, podSel); podSel = null; mudarDisposicao(d); };
$('btn-add-pod').onclick = () => {
  const d = adicionarPod(rascunho.disposicao);
  if (!d) return;
  podSel = d.pods.length;
  mudarDisposicao(d);
};
$('btn-modelo').onclick = () => {
  podSel = null;
  mudarDisposicao(disposicaoPreset($('preset').value, Number($('nPods').value), Number($('distancia').value), Number($('bases').value)));
  rascunho.disposicao.tipo = $('preset').value;
};

// Drag a pod (snaps to 0.5 m); a tap without movement opens its panel.
(() => {
  const svg = $('esquema');
  let arrasto = null;
  const metros = (ev) => {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const m = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: m.x, y: -m.y };
  };
  svg.addEventListener('pointerdown', (ev) => {
    const g = ev.target.closest('.esq-pod');
    if (!g || !rascunho) return;
    ev.preventDefault();
    svg.setPointerCapture(ev.pointerId);
    arrasto = { n: Number(g.dataset.n), x0: ev.clientX, y0: ev.clientY, moveu: false };
  });
  svg.addEventListener('pointermove', (ev) => {
    if (!arrasto) return;
    if (!arrasto.moveu && Math.hypot(ev.clientX - arrasto.x0, ev.clientY - arrasto.y0) < 6) return;
    arrasto.moveu = true;
    const m = metros(ev);
    const p = podDe(arrasto.n);
    const x = encaixar(m.x), y = encaixar(m.y);
    if (x === p.x && y === p.y) return;
    if (rascunho.disposicao.pods.some((q) => q.n !== p.n && q.x === x && q.y === y)) return;
    p.x = x; p.y = y;
    rascunho.disposicao.tipo = 'livre';
    $('pod-dist').textContent = `Pod ${p.n} · ${distTxt(p)}`;
    desenharEsquema(svg, rascunho.disposicao, { grelha: true, selecionado: arrasto.n, ordem: rascunho.acendimento === 'sequencia' });
  });
  const largar = () => {
    if (!arrasto) return;
    const { n, moveu } = arrasto;
    arrasto = null;
    podSel = moveu ? podSel : n;
    atualizarEditor();
  };
  svg.addEventListener('pointerup', largar);
  svg.addEventListener('pointercancel', largar);
})();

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

function comecar(id) {
  const ex = biblioteca.obter(id);
  if (!ex) return desenharTreino();
  const bloqueio = errosDe(ex)[0] || motivoBloqueio(ex);
  if (bloqueio) {
    $('lista-msg').textContent = `${ex.nome}: ${bloqueio}`;
    return;
  }
  comecarEx(ex);
}

async function comecarEx(ex) {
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
const textoSom = () => {
  const t = som.ligado ? '🔊 Som ligado' : '🔇 Som desligado';
  $('btn-som').textContent = t;
  $('btn-som-def').textContent = t;
};
$('btn-som-def').onclick = () => $('btn-som').onclick();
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
  const anterior = r.duelo ? null : historico.melhor(ex.id);
  const recorde = ok && !r.duelo && (!anterior || (sentido(ex) === 'menor' ? r.pontuacao < anterior.pontuacao : r.pontuacao > anterior.pontuacao));
  $('res-recorde').classList.toggle('hide', !(recorde && anterior));
  historico.adicionar({
    exercicio: ex.nome, exercicioId: ex.id, pontuacao: r.pontuacao, valor, unidade,
    estado: r.estado, sentido: sentido(ex), duelo: !!r.duelo,
  });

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
  if (!atual) return ir('treino');
  if (motivoBloqueio(atual)) { ir('treino'); $('lista-msg').textContent = `${atual.nome}: ${motivoBloqueio(atual)}`; return; }
  comecarEx(atual);
};
$('btn-config').onclick = () => ir(atual?.id === 'rapido' ? 'rapido' : 'treino');
$('btn-inicio').onclick = () => ir('inicio');

function desenharHistorico() {
  const lista = historico.listar();
  $('historico-vazio').classList.toggle('hide', lista.length > 0);
  $('historico').replaceChildren(...lista.map((r) => {
    const li = document.createElement('li');
    li.className = `res-item ${r.estado}`;
    li.innerHTML = '<span class="r-nome"></span><span class="r-valor"></span><span class="r-data"></span>';
    li.querySelector('.r-nome').textContent = r.exercicio;
    li.querySelector('.r-valor').textContent = r.valor;
    li.querySelector('.r-valor').append(Object.assign(document.createElement('small'), { textContent: r.unidade }));
    li.querySelector('.r-data').textContent = `${dataHora(r.data)}${r.estado === 'concluida' ? '' : ' · interrompida'}`;
    return li;
  }));
}

// Writes to the shared library are async; a refusal (e.g. permission removed) is shown and the list re-syncs.
function escrever(p) {
  Promise.resolve(p).catch((e) => {
    $('lista-msg').textContent = `Não foi possível gravar: ${erroAuth(e)}`;
    desenharTreino();
  });
}

// ---------- management: login, people, import ----------
const loginMsg = (t) => { $('login-msg').textContent = t || ''; };
async function acaoLogin(fn) {
  loginMsg('');
  const email = $('login-email').value.trim();
  const senha = $('login-senha').value;
  if (!ligacao) return loginMsg('A gestão precisa de ligação ao Firebase (ainda não configurado ou sem internet).');
  try { await fn(email, senha); } catch (e) { loginMsg(erroAuth(e)); }
}
$('btn-entrar').onclick = () => acaoLogin((e, s) => ligacao.auth.entrar(e, s));
$('btn-registar').onclick = () => acaoLogin((e, s) => {
  const nome = $('login-nome').value.trim();
  if (!nome) throw new Error('Escreve o teu nome para criar a conta.');
  return ligacao.auth.registar(e, s, nome);
});
$('btn-recuperar').onclick = () => acaoLogin(async (e) => {
  if (!e) throw new Error('Escreve o teu email.');
  await ligacao.auth.recuperar(e);
  loginMsg('Enviámos um email para definires nova senha.');
});
$('btn-sair-espera').onclick = () => ligacao?.auth.sair();
$('tab-sair').onclick = () => ligacao?.auth.sair();
$('tab-jogos').onclick = () => ir('treino');
$('tab-pessoas').onclick = () => ir('pessoas');
$('tab-importar').onclick = () => ir('importar');

async function aoMudarUtilizador(u) {
  podeEditar = false;
  souAdmin = false;
  $('gestao-tabs').classList.add('hide');
  $('login-espera').classList.add('hide');
  $('login-form').classList.remove('hide');
  if (!u) { mostrar('login'); return; }
  souAdmin = !!ligacao.adminEmail && u.email === ligacao.adminEmail;
  const perfil = await ligacao.repo.pessoas.perfil(u.uid).catch(() => null);
  podeEditar = souAdmin || !!perfil?.podeEditar;
  if (!podeEditar) {
    $('login-form').classList.add('hide');
    $('login-espera').classList.remove('hide');
    mostrar('login');
    return;
  }
  $('gestao-tabs').classList.remove('hide');
  $('tab-pessoas').classList.toggle('hide', !souAdmin);
  $('tabs-quem').textContent = `${perfil?.nome || u.email}${souAdmin ? ' · administrador' : ''}`;
  ir('treino');
}

async function desenharPessoas() {
  $('pessoas-msg').textContent = '';
  let lista = [];
  try { lista = await ligacao.repo.pessoas.listar(); } catch (e) { $('pessoas-msg').textContent = erroAuth(e); }
  $('pessoas-lista').replaceChildren(...lista.map((p) => {
    const li = document.createElement('li');
    li.className = 'pessoa';
    li.innerHTML = '<div class="p-quem"><div class="p-nome"></div><div class="p-email"></div></div><label><input type="checkbox"> Pode editar</label>';
    li.querySelector('.p-nome').textContent = p.nome || '(sem nome)';
    li.querySelector('.p-email').textContent = p.email;
    const cb = li.querySelector('input');
    const admin = p.email === ligacao.adminEmail;
    cb.checked = admin || !!p.podeEditar;
    cb.disabled = admin;
    if (admin) li.querySelector('label').lastChild.textContent = ' Administrador';
    cb.onchange = async () => {
      try { await ligacao.repo.pessoas.definirPermissao(p.uid, cb.checked); } catch (e) {
        cb.checked = !cb.checked;
        $('pessoas-msg').textContent = erroAuth(e);
      }
    };
    return li;
  }));
}

function desenharImportar() {
  $('importar-msg').textContent = '';
  $('importar-lista').replaceChildren(...bibliotecaLocal.listar().map((ex) => {
    const li = document.createElement('li');
    li.className = 'imp';
    li.innerHTML = '<label><input type="checkbox"> <span></span></label>';
    li.querySelector('input').dataset.id = ex.id;
    li.querySelector('span').textContent = `${ex.nome} — ${resumo(ex)}`;
    return li;
  }));
}
$('btn-importar').onclick = async () => {
  const ids = [...document.querySelectorAll('#importar-lista input:checked')].map((i) => i.dataset.id);
  if (!ids.length) { $('importar-msg').textContent = 'Escolhe pelo menos um exercício.'; return; }
  try {
    for (const id of ids) await biblioteca.guardar(bibliotecaLocal.obter(id));
    $('importar-msg').textContent = `${ids.length} exercício(s) enviados para a biblioteca da Playlife.`;
  } catch (e) { $('importar-msg').textContent = `Falhou: ${erroAuth(e)}`; }
};

async function ligarDados() {
  if (!configurado()) return;
  ligacao = await ligarFirebase().catch(() => null);
  biblioteca = criarBibliotecaRemota(ligacao?.repo || null, armazenamento);
  biblioteca.aoMudar(() => { if (!$('treino').classList.contains('hide')) desenharTreino(); });
  if (MODO === 'gestao') {
    if (!ligacao) { mostrar('login'); loginMsg('Sem ligação ao Firebase. Verifica a internet e recarrega a página.'); return; }
    ligacao.auth.aoMudar(aoMudarUtilizador);
  }
}

// ---------- boot ----------
if (!WebBluetoothTransport.available() && MODO === 'treino') msgKit(ERROS_KIT.SEM_BLUETOOTH, true);
if (MODO === 'gestao') {
  mostrar('login');
  if (!configurado()) loginMsg('A gestão ainda não está ligada ao Firebase. Falta a configuração do projeto.');
} else {
  ir('inicio');
  desenharKit();
}
ligarDados();
