import { PALETA, ordemSequencia, podsAlvo, podsBase, podsDistrator } from './modelo.js';

// Runs one BlazePod attempt: countdown, work/rest blocks, lighting and scoring.
const realClock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};

const CONTAGEM_MS = 3000;
const LIMITE_TEMPO_N_MS = 120000;
const OFF = [0, 0, 0];
const BRANCO = [255, 255, 255];

export class Motor {
  constructor({ kit, exercicio, clock = realClock, rng = Math.random, duelo = null }) {
    this.kit = kit;
    this.ex = exercicio;
    this.clock = clock;
    this.rng = rng;
    this.duelo = duelo;
    this.layout = podsAlvo(exercicio); // target pods
    this.bases = podsBase(exercicio);
    this.distratores = podsDistrator(exercicio);
    this.corFixa = new Map(exercicio.disposicao.pods.filter((p) => p.cor).map((p) => [p.n, p.cor]));
    this.acendimento = exercicio.acendimento || 'um';
    this.apagar = exercicio.apagar || 'toque';
    this.delayMs = (exercicio.delayS || 3) * 1000;
    this.ordem = ordemSequencia(exercicio);
    this.listeners = { estado: [], toque: [], alvo: [], base: [] };
    this.timers = new Set();
    this.fase = 'parado';
    this.acabou = false;
    kit.on('tap', (n, tap) => this.onTap(n, tap));
    kit.on('disconnect', (n) => { if (this.ativo()) this.terminar('interrompida', `Pod ${n} desligou-se`); });
  }

  on(event, cb) { this.listeners[event].push(cb); }
  emit(event, data) { this.listeners[event].forEach((cb) => cb(data)); }
  ativo() { return !this.acabou && this.fase !== 'parado'; }

  after(ms, fn) {
    const id = this.clock.setTimeout(() => { this.timers.delete(id); if (!this.acabou) fn(); }, ms);
    this.timers.add(id);
    return id;
  }
  cancel(id) { if (id != null) { this.clock.clearTimeout(id); this.timers.delete(id); } }

  setFase(fase, extra = {}) {
    this.fase = fase;
    this.emit('estado', { fase, blocos: this.ex.intervalos.blocos, inicio: this.clock.now(), ...extra });
  }

  iniciar() {
    this.toques = [];
    this.blocos = [];
    this.bloco = 0;
    this.falhados = 0;
    this.promise = new Promise((resolve) => { this.resolve = resolve; });
    this.setFase('contagem', { duracaoMs: CONTAGEM_MS });
    this.after(CONTAGEM_MS, () => this.iniciarBloco());
    return this.promise;
  }

  parar() { if (!this.acabou) this.terminar('interrompida', 'Parado pelo TEF'); }

  iniciarBloco() {
    this.bloco++;
    this.inicioBloco = this.clock.now();
    this.atual = { pontuacao: 0, acertos: 0, erros: 0, falhados: 0 };
    this.aguardaBase = false;
    this.jogadores = this.duelo ? this.duelo.cores.map((cor) => ({ cor, pod: null, pontos: 0 })) : null;
    const { trabalhoS } = this.ex.intervalos;
    const tempoN = this.ex.pontuacao === 'tempo_n';
    this.setFase('trabalho', { bloco: this.bloco, duracaoMs: tempoN ? null : trabalhoS * 1000 });
    if (tempoN) this.after(LIMITE_TEMPO_N_MS, () => this.terminar('interrompida', 'Mais de 120 s'));
    else this.after(trabalhoS * 1000, () => this.fimBloco());
    if (this.duelo) this.jogadores.forEach((j) => this.acenderJogador(j));
    else this.acender();
  }

  fimBloco() {
    this.cancel(this.distratorTimer);
    this.cancel(this.delayTimer);
    this.aguardaBase = false;
    this.alvo = null;
    this.ronda = null;
    this.restantes = null;
    this.kit.allOff();
    const b = this.atual;
    if (this.ex.pontuacao === 'tempo_n') b.pontuacao = Math.round(this.clock.now() - this.inicioBloco);
    else if (this.ex.pontuacao === 'precisao' || this.acendimento === 'cores' || this.distratores.length) b.pontuacao = Math.max(0, b.acertos - b.erros);
    else b.pontuacao = b.acertos;
    if (this.jogadores) b.duelo = this.jogadores.map((j) => j.pontos);
    this.blocos.push(b);
    const { blocos, descansoS } = this.ex.intervalos;
    if (this.bloco >= blocos) return this.terminar('concluida');
    if (descansoS > 0) {
      this.setFase('descanso', { bloco: this.bloco, duracaoMs: descansoS * 1000 });
      this.after(descansoS * 1000, () => this.iniciarBloco());
    } else this.iniciarBloco();
  }

  escolherPod(excluir) {
    const livres = this.layout.filter((n) => !excluir.includes(n));
    const opcoes = livres.length ? livres : this.layout;
    return opcoes[Math.floor(this.rng() * opcoes.length)];
  }

  acender() {
    if (this.acendimento === 'cores') this.acenderCores();
    else if (this.acendimento === 'sequencia') this.acenderSequencia();
    else if (this.acendimento === 'todos') return this.acenderTodos();
    else this.acenderUm();
    this.armarDelay();
  }

  // Lights-out by delay: the target goes out after delayMs; untouched = missed.
  armarDelay() {
    this.tocado = false;
    if (this.apagar === 'toque' || !this.alvo || this.alvo.distrator) return;
    const alvo = this.alvo;
    this.delayTimer = this.after(this.delayMs, () => {
      if (!this.tocado) { this.atual.falhados++; this.falhados++; }
      if (this.acendimento !== 'cores') this.kit.setColor(alvo.n, OFF);
      this.depoisDoAlvo();
    });
  }

  // After a target: back to base (all bases lit white, any one counts) or straight to the next target.
  depoisDoAlvo() {
    if (!this.bases.length) return this.acender();
    this.alvo = { n: this.alvo?.n, distrator: false, passado: true };
    this.aguardaBase = true;
    this.bases.forEach((n) => this.kit.setColor(n, BRANCO, { offOnTap: true }));
    this.emit('base', { aguardar: true });
  }

  voltouBase(n) {
    this.aguardaBase = false;
    this.bases.filter((b) => b !== n).forEach((b) => this.kit.setColor(b, OFF));
    this.emit('base', { aguardar: false });
    this.acender();
  }

  // Every pod lit in a distinct colour; the target colour is announced on screen.
  acenderCores() {
    const cores = [...PALETA];
    for (let i = cores.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [cores[i], cores[j]] = [cores[j], cores[i]];
    }
    const anterior = this.alvo?.n;
    // Pods with a fixed colour keep it; the others get distinct remaining colours.
    const fixas = new Set([...this.corFixa.values()].map((c) => c.join()));
    const livres = cores.filter((c) => !fixas.has(c.rgb.join()));
    let i = 0;
    this.ronda = new Map(this.layout.map((n) => {
      const f = this.corFixa.get(n);
      return [n, f ? (PALETA.find((c) => c.rgb.join() === f.join()) || { nome: 'Cor', rgb: f }) : livres[i++]];
    }));
    this.layout.forEach((n) => this.kit.setColor(n, this.ronda.get(n).rgb, { offOnTap: false }));
    const n = this.escolherPod(anterior != null ? [anterior] : []);
    this.alvo = { n, distrator: false };
    const c = this.ronda.get(n);
    // Stroop: the decoy is the colour of another lit pod.
    const outros = this.layout.filter((x) => x !== n);
    const engano = this.ronda.get(outros[Math.floor(this.rng() * outros.length)]);
    const stroop = this.ex.stroop;
    this.emit('alvo', {
      cor: c.rgb,
      nome: c.nome,
      palavra: stroop === 'fundo' ? engano.nome : c.nome,
      fundo: stroop === 'palavra' ? engano.rgb : c.rgb,
    });
  }

  acenderSequencia() {
    this.passo = (this.passo ?? -1) + 1;
    const n = this.ordem[this.passo % this.ordem.length];
    this.alvo = { n, distrator: false };
    this.kit.setColor(n, this.corDe(n), { offOnTap: this.apagar !== 'delay' });
  }

  corDe(n) { return this.corFixa.get(n) || this.ex.corAlvo; }

  acenderTodos() {
    this.restantes = new Set(this.layout);
    this.layout.forEach((n) => this.kit.setColor(n, this.corDe(n), { offOnTap: true }));
  }

  // One lit pod at a time; never the same pod twice in a row.
  acenderUm() {
    this.cancel(this.distratorTimer);
    const anterior = this.alvo?.n;
    // Distractor pods join the draw; a precision exercise can also turn any target into a decoy.
    const todos = [...this.layout, ...this.distratores];
    const livres = todos.filter((x) => x !== anterior);
    const opcoes = livres.length ? livres : todos;
    const n = opcoes[Math.floor(this.rng() * opcoes.length)];
    const distrator = this.distratores.includes(n) || (this.ex.pontuacao === 'precisao' && this.rng() < this.ex.ratioDistrator);
    this.alvo = { n, distrator };
    this.kit.setColor(n, distrator ? this.ex.corDistrator : this.corDe(n), { offOnTap: distrator || this.apagar !== 'delay' });
    if (distrator) {
      this.distratorTimer = this.after(this.ex.distratorMs, () => {
        this.kit.setColor(n, OFF);
        this.acender();
      });
    }
  }

  // Duel: each player always has one pod lit in their colour, never the same pod.
  acenderJogador(j) {
    const ocupados = this.jogadores.map((x) => x.pod).filter((p) => p != null);
    j.pod = this.escolherPod([...ocupados, j.anterior].filter((p) => p != null));
    this.kit.setColor(j.pod, j.cor, { offOnTap: true });
  }

  onTap(n, tap) {
    if (this.fase !== 'trabalho' || !tap.lit) return;
    const t = Math.round(this.clock.now() - this.inicioBloco);
    if (this.jogadores) return this.onTapDuelo(n, tap, t);
    if (this.aguardaBase) {
      if (this.bases.includes(n)) this.voltouBase(n);
      return;
    }
    if (this.tocado && this.apagar === 'delay') return; // counted once; waits for the delay
    let acerto;
    if (this.acendimento === 'todos') {
      if (!this.restantes?.has(n)) return;
      this.restantes.delete(n);
      acerto = true;
    } else if (this.acendimento === 'cores') {
      if (!this.ronda?.has(n)) return;
      acerto = n === this.alvo.n;
    } else {
      if (!this.alvo || n !== this.alvo.n) return;
      acerto = !this.alvo.distrator;
    }
    if (acerto) this.atual.acertos++; else this.atual.erros++;
    const toque = { n, ms: tap.elapsedMs, acerto, t, bloco: this.bloco };
    this.toques.push(toque);
    this.emit('toque', toque);
    this.tocado = true;
    if (this.ex.pontuacao === 'tempo_n' && this.atual.acertos >= this.ex.nToques) return this.fimBloco();
    if (this.acendimento === 'todos') return this.restantes.size > 0 ? undefined : this.acender();
    if (this.apagar === 'delay' && !this.alvo.distrator) return;
    this.cancel(this.delayTimer);
    this.depoisDoAlvo();
  }

  onTapDuelo(n, tap, t) {
    const idx = this.jogadores.findIndex((j) => j.pod === n);
    if (idx < 0) return;
    const j = this.jogadores[idx];
    j.pontos++;
    this.atual.acertos++;
    const toque = { n, ms: tap.elapsedMs, acerto: true, t, bloco: this.bloco, jogador: idx };
    this.toques.push(toque);
    this.emit('toque', toque);
    j.anterior = n;
    j.pod = null;
    this.acenderJogador(j);
  }

  terminar(estado, motivo = null) {
    if (this.acabou) return;
    this.acabou = true;
    [...this.timers].forEach((id) => this.cancel(id));
    this.kit.allOff();
    this.fase = 'fim';
    const acertos = this.toques.filter((x) => x.acerto);
    const resultado = {
      estado,
      motivo,
      pontuacao: this.blocos.reduce((s, b) => s + b.pontuacao, 0),
      blocos: this.blocos,
      toques: this.toques,
      erros: this.toques.filter((x) => !x.acerto).length,
      falhados: this.falhados,
      mediaMs: acertos.length ? acertos.reduce((s, x) => s + x.ms, 0) / acertos.length : null,
    };
    if (this.duelo) {
      const p = this.blocos.reduce((acc, b) => acc.map((v, i) => v + (b.duelo?.[i] || 0)), [0, 0]);
      resultado.duelo = { pontuacoes: p, vencedor: p[0] === p[1] ? null : p[0] > p[1] ? 0 : 1 };
    }
    this.emit('estado', { fase: 'fim', inicio: this.clock.now(), estado, motivo });
    this.resolve(resultado);
  }
}

export { validarDuelo } from './modelo.js';
