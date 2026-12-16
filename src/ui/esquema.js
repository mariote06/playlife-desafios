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

// ---- free-form editing helpers (metres, 0.5 m grid) ----
export const encaixar = (v) => Math.round(v * 2) / 2 || 0;

export function adicionarPod(disp) {
  if (disp.pods.length >= 6) return null;
  const n = disp.pods.length + 1;
  const livre = [[0, 1.5], [-1.5, 1.5], [1.5, 1.5], [0, 3], [-3, 0], [3, 0]].find(([x, y]) => !disp.pods.some((p) => p.x === x && p.y === y)) || [0, 2];
  return { ...disp, tipo: 'livre', pods: [...disp.pods, { n, x: livre[0], y: livre[1], papel: 'alvo' }] };
}

// Removing a pod renumbers the rest 1..k so they match the connected kit.
export function removerPod(disp, n) {
  const pods = disp.pods.filter((p) => p.n !== n).map((p, i) => ({ ...p, n: i + 1 }));
  return { ...disp, tipo: 'livre', pods };
}

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs, text) => {
  const e = document.createElementNS(NS, name);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (text != null) e.textContent = text;
  return e;
};

// colours: optional map n -> css colour, to mirror what each pod shows live.
const papel = (p) => p.papel || (p.base ? 'base' : 'alvo');
const FILL = { alvo: '#2f80ff', base: '#e8e8e8', distrator: '#ff5c5c', off: 'none' };
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

// grelha: draw a 0.5 m grid with a fixed minimum extent (editor); selecionado: highlighted pod;
// ordem: show sequence order badges.
export function desenharEsquema(svg, disposicao, { cores = {}, mini = false, grelha = false, selecionado = null, ordem = false } = {}) {
  const pods = disposicao.pods;
  const span = Math.max(grelha ? 4 : 1, ...pods.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))) + 0.8;
  svg.replaceChildren();
  svg.setAttribute('viewBox', `${-span} ${-span} ${2 * span} ${2 * span}`);
  // In the editor grid pods have a fixed real size (~0.3 m radius) so close pods do not overlap.
  const s = grelha ? 0.3 : span / 6;
  if (grelha) {
    const lim = Math.floor(span * 2) / 2;
    for (let v = -lim; v <= lim + 1e-9; v += 0.5) {
      const forte = Math.abs(v % 1) < 1e-9;
      svg.append(el('line', { x1: v, y1: -span, x2: v, y2: span, class: forte ? 'esq-grelha forte' : 'esq-grelha' }));
      svg.append(el('line', { x1: -span, y1: v, x2: span, y2: v, class: forte ? 'esq-grelha forte' : 'esq-grelha' }));
    }
  } else svg.append(el('circle', { cx: 0, cy: 0, r: span - 0.3, class: 'esq-guia' }));
  svg.append(el('text', { x: 0, y: s * 0.55, class: 'esq-cliente', 'font-size': s * (grelha ? 2.2 : 1.6), 'text-anchor': 'middle' }, '★'));
  for (const p of pods) {
    const pp = papel(p);
    const base = pp === 'base';
    const g = el('g', { class: `esq-pod esq-${pp}${selecionado === p.n ? ' esq-sel' : ''}`, 'data-n': p.n });
    const fill = cores[p.n] || (pp === 'alvo' && p.cor ? rgb(p.cor) : (mini && pp === 'alvo' ? '#3a3f45' : FILL[pp]));
    g.append(el('circle', { cx: p.x, cy: -p.y, r: s * (base ? 0.9 : 1.1), fill }));
    g.append(el('text', { x: p.x, y: -p.y + s * 0.4, 'font-size': s * (base ? 1 : 1.3), 'text-anchor': 'middle' }, String(p.n)));
    if (ordem && pp === 'alvo' && p.ordem >= 1) {
      g.append(el('circle', { cx: p.x + s * 0.9, cy: -p.y - s * 0.9, r: s * 0.55, class: 'esq-ordem' }));
      g.append(el('text', { x: p.x + s * 0.9, y: -p.y - s * 0.9 + s * 0.25, 'font-size': s * 0.7, 'text-anchor': 'middle', class: 'esq-ordem-t' }, `${p.ordem}º`));
    }
    svg.append(g);
  }
  if (mini) return;
  if (grelha) {
    svg.append(el('text', { x: span - 0.15, y: span - 0.2, class: 'esq-dist', 'font-size': 0.35, 'text-anchor': 'end' }, 'cada quadrado = 0,5 m'));
    return;
  }
  svg.append(el('text', { x: 0, y: span - 0.15, class: 'esq-dist', 'font-size': s * 0.8, 'text-anchor': 'middle' },
    `distância cliente → pods: ${disposicao.distanciaM} m`));
}
