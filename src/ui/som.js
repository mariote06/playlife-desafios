// Beeps for the attempt phases, synthesised with Web Audio (no sound files).

const AVISO_MS = 3000;
const SONS = {
  contagem: { hz: 880, ms: 120 },
  inicio: { hz: 1320, ms: 450 },
  aviso: { hz: 988, ms: 120 },
  fim: { hz: 440, ms: 650 },
};

// Which beeps a phase plays, in ms from the phase start.
export function sinaisSonoros({ fase, duracaoMs = null, estado = null }) {
  const ultimos = (tipo) => {
    if (duracaoMs == null) return [];
    const out = [];
    for (let t = duracaoMs - AVISO_MS; t < duracaoMs; t += 1000) if (t > 0) out.push({ emMs: t, tipo });
    return out;
  };
  if (fase === 'contagem') return [0, 1000, 2000].filter((t) => t < (duracaoMs ?? 3000)).map((emMs) => ({ emMs, tipo: 'contagem' }));
  if (fase === 'trabalho') return [{ emMs: 0, tipo: 'inicio' }, ...ultimos('aviso')];
  if (fase === 'descanso') return [{ emMs: 0, tipo: 'fim' }, ...ultimos('contagem')];
  if (fase === 'fim') return estado === 'concluida' ? [{ emMs: 0, tipo: 'fim' }] : [];
  return [];
}

export function criarSom() {
  let ctx = null;
  let ligado = true;
  let timers = [];

  const bip = (tipo) => {
    if (!ligado || !ctx) return;
    const { hz, ms } = SONS[tipo];
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = hz;
    ganho.gain.setValueAtTime(0.0001, t0);
    ganho.gain.exponentialRampToValueAtTime(0.35, t0 + 0.01);
    ganho.gain.setValueAtTime(0.35, t0 + ms / 1000 - 0.03);
    ganho.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
    osc.connect(ganho).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + ms / 1000 + 0.02);
  };

  return {
    // Must run inside a user gesture (the "Começar" tap) so mobile browsers allow audio.
    preparar() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!ctx && AC) ctx = new AC();
        ctx?.resume?.();
      } catch { ctx = null; }
    },
    // Replaces any pending beeps with the ones for this phase.
    fase(estado) {
      timers.forEach(clearTimeout);
      timers = sinaisSonoros(estado).map((s) => setTimeout(() => bip(s.tipo), s.emMs));
    },
    parar() { timers.forEach(clearTimeout); timers = []; },
    get ligado() { return ligado; },
    alternar() { ligado = !ligado; return ligado; },
  };
}
