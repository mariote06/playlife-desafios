// Pod layouts (metres, client at origin, +y in front) and their SVG drawing.
export const PRESETS = {
  leque: 'Leque à frente',
  linha: 'Linha à frente',
  circulo: 'Círculo à volta',
};

const r2 = (v) => Math.round(v * 100) / 100;

// Bases (0-3) are numbered after the targets and sit beside the client.
const POS_BASES = { 1: [[0, 0.8]], 2: [[-0.7, 0.4], [0.7, 0.4]], 3: [[-0.85, 0.2], [0, 0.85], [0.85, 0.2]] };

export function disposicaoPreset(tipo, n, distanciaM, bases = 0) {
  let pts;
  if (tipo === 'linha') {
    pts = Array.from({ length: n }, (_, i) => ({ x: i - (n - 1) / 2, y: distanciaM }));
  } else if (tipo === 'circulo') {
    pts = Array.from({ length: n }, (_, i) => {
      const a = Math.PI / 2 - (2 * Math.PI * i) / n;
      return { x: distanciaM * Math.cos(a), y: distanciaM * Math.sin(a) };
    });
  } else {
    // Fan from left (180°) to right (0°); a single pod goes straight ahead.
    pts = Array.from({ length: n }, (_, i) => {
      const a = n === 1 ? Math.PI / 2 : Math.PI - (Math.PI * i) / (n - 1);
      return { x: distanciaM * Math.cos(a), y: distanciaM * Math.sin(a) };
    });
  }
  const alvos = pts.map((p, i) => ({ n: i + 1, x: r2(p.x), y: r2(p.y) }));
  const pb = (POS_BASES[bases] || []).map(([x, y], i) => ({ n: n + i + 1, x, y, base: true }));
  return { tipo, distanciaM, bases: pb.length, pods: [...alvos, ...pb] };
}

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs, text) => {
  const e = document.createElementNS(NS, name);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (text != null) e.textContent = text;
  return e;
};

// colours: optional map n -> css colour, to mirror what each pod shows live.
export function desenharEsquema(svg, disposicao, { cores = {}, mini = false } = {}) {
  const pods = disposicao.pods;
  const span = Math.max(1, ...pods.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))) + 0.8;
  svg.replaceChildren();
  svg.setAttribute('viewBox', `${-span} ${-span} ${2 * span} ${2 * span}`);
  const s = span / 6;
  svg.append(el('circle', { cx: 0, cy: 0, r: span - 0.3, class: 'esq-guia' }));
  svg.append(el('text', { x: 0, y: s * 0.55, class: 'esq-cliente', 'font-size': s * 1.6, 'text-anchor': 'middle' }, '★'));
  for (const p of pods) {
    const g = el('g', { class: `esq-pod${p.base ? ' esq-base' : ''}`, 'data-n': p.n });
    g.append(el('circle', { cx: p.x, cy: -p.y, r: s * (p.base ? 0.9 : 1.1), fill: cores[p.n] || (p.base ? '#e8e8e8' : '#3a3f45') }));
    g.append(el('text', { x: p.x, y: -p.y + s * 0.4, 'font-size': s * (p.base ? 1 : 1.3), 'text-anchor': 'middle' }, String(p.n)));
    svg.append(g);
  }
  if (mini) return;
  svg.append(el('text', { x: 0, y: span - 0.15, class: 'esq-dist', 'font-size': s * 0.8, 'text-anchor': 'middle' },
    `distância cliente → pods: ${disposicao.distanciaM} m`));
}
