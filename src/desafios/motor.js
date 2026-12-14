// Runs one BlazePod attempt: countdown, work/rest blocks, lighting and scoring.
const realClock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};

const CONTAGEM_MS = 3000;
const LIMITE_TEMPO_N_MS = 120000;
const OFF = [0, 0, 0];

export class Motor {
  constructor({ kit, exercicio, clock = realClock, rng = Math.random, duelo = null }) {
    this.kit = kit;
    this.ex = exercicio;
    this.clock = clock;
    this.rng = rng;
    this.duelo = duelo;
    this.layout = exercicio.disposicao.pods.map((p) => p.n);
    this.listeners = { estado: [], toque: [] };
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
    this.promise = new Promise((resolve) => { this.resolve = resolve; });
    this.setFase('contagem', { duracaoMs: CONTAGEM_MS });
    this.after(CONTAGEM_MS, () => this.iniciarBloco());
    return this.promise;
  }

  parar() { if (!this.acabou) this.terminar('interrompida', 'Parado pelo TEF'); }

  iniciarBloco() {
    this.bloco++;
    this.inicioBloco = this.clock.now();
    this.atual = { pontuacao: 0, acertos: 0, erros: 0 };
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
    this.alvo = null;
    this.kit.allOff();
    const b = this.atual;
    if (this.ex.pontuacao === 'tempo_n') b.pontuacao = Math.round(this.clock.now() - this.inicioBloco);
    else if (this.ex.pontuacao === 'precisao') b.pontuacao = Math.max(0, b.acertos - b.erros);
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

  // Solo: one lit pod at a time; never the same pod twice in a row.
  acender() {
    this.cancel(this.distratorTimer);
    const anterior = this.alvo?.n;
    const n = this.escolherPod(anterior != null ? [anterior] : []);
    const distrator = this.ex.pontuacao === 'precisao' && this.rng() < this.ex.ratioDistrator;
    this.alvo = { n, distrator };
    this.kit.setColor(n, distrator ? this.ex.corDistrator : this.ex.corAlvo, { offOnTap: true });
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
    if (!this.alvo || n !== this.alvo.n) return;
    const acerto = !this.alvo.distrator;
    if (acerto) this.atual.acertos++; else this.atual.erros++;
    const toque = { n, ms: tap.elapsedMs, acerto, t, bloco: this.bloco };
    this.toques.push(toque);
    this.emit('toque', toque);
    if (this.ex.pontuacao === 'tempo_n' && this.atual.acertos >= this.ex.nToques) return this.fimBloco();
    this.acender();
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

export function validarDuelo(ex) {
  if (ex.pontuacao !== 'toques_tempo') return 'Duelo só com "mais toques em tempo fixo"';
  if (ex.disposicao.pods.length < 3) return 'Duelo precisa de pelo menos 3 pods';
  return null;
}
