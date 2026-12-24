// "What is a plasma?": six short cards below the map, each with one small animated drawing. page.ts writes the words
// into the page, main.ts starts the drawings. The ionised share is computed; everything else is an illustration.
import { clamp, drawShield, ease, GREY, HEAT, INK, PALE, Pen, rnd, TINT, tri, type Diagram } from './diagrams.ts';
import { EV_TO_K, ionised, sci } from './physics.ts';
import { byId } from './zoo.ts';

export interface Card { id: string; title: string; say: string; art: Diagram }
const H = 236, TAU = Math.PI * 2;
/** hydrogen atoms and ions together, per m³, in the drawing of the ionised share */
export const SAHA_N = 1e20;

const atom = (p: Pen, x: number, y: number, a: number, r = 11) => {
  p.dot(x, y, r + 1, '#fff');
  p.ring(x, y, r, '#b5b5b5', 1);
  p.ion(x, y, 5);
  p.electron(x + r * Math.cos(a), y + r * Math.sin(a), TINT, 2.7);
};

const states: Diagram = {
  h: H,
  alt: 'Heating a solid gives a liquid, then a gas, then a plasma, in which electrons and ions move separately.',
  draw(p, t) {
    const gap = 40, w = (p.w - gap) / 2, h = 84, at = [[0, 0], [w + gap, 0], [0, 126], [w + gap, 126]] as const;
    ['Solid', 'Liquid', 'Gas', 'Plasma'].forEach((name, k) => {
      const [x0, y0] = at[k]!, { c } = p;
      p.box(x0 + 0.6, y0 + 0.6, w - 1.2, h, k === 3 ? '#f3edff' : '#fff', 1, PALE);
      p.text(name, x0 + w / 2, y0 + h + 13, { at: 'center', bold: true });
      c.save();
      c.beginPath();
      c.rect(x0 + 1, y0 + 1, w - 2, h - 1);
      c.clip();
      if (k < 2)
        for (let i = 0; i < 27; i++) {
          const row = Math.floor(i / 9), col = i % 9, s = (w - 26) / 8, shake = k ? 0 : 1.3, flow = k ? 7 : 0;
          const x = x0 + 13 + col * s + (k ? 5 * (rnd(i) - 0.5) : 0) + shake * Math.sin(t * 17 + i * 2.1) + flow * Math.sin(t * (0.7 + 0.5 * rnd(i, 1)) + i);
          const y = y0 + h - 14 - row * (k ? 17 : 15) + shake * Math.cos(t * 19 + i * 1.7) + flow * 0.5 * Math.cos(t * (0.8 + 0.5 * rnd(i, 2)) + i * 2);
          p.dot(x, y, 6, '#8d8d8d');
        }
      const roam = (i: number, v: number, s: number, pad: number): [number, number] => [x0 + pad + (w - 2 * pad) * tri(rnd(i, s) * 2 + t * v * (0.5 + rnd(i, s + 1))), y0 + pad + (h - 2 * pad) * tri(rnd(i, s + 2) * 2 + t * v * (0.5 + rnd(i, s + 3)))];
      if (k === 2) for (let i = 0; i < 7; i++) p.dot(...roam(i, 0.35, 3, 8), 6, '#8d8d8d');
      if (k === 3) {
        for (let i = 0; i < 7; i++) p.ion(...roam(i, 0.25, 30, 9), 5.5);
        for (let i = 0; i < 7; i++) p.electron(...roam(i, 1.3, 50, 5), TINT, 2.7);
      }
      c.restore();
    });
    const warm = (x1: number, y1: number, x2: number, y2: number) => p.arrow(x1, y1, x2, y2, HEAT, 1.8, 8);
    warm(w + 6, 42, w + gap - 6, 42);
    warm(w + gap - 4, 100, w + 4, 122);
    warm(w + 6, 168, w + gap - 6, 168);
    p.text('heat', w + gap / 2, 28, { at: 'center', size: 12, col: HEAT });
  },
};

const ionise: Diagram = {
  h: H,
  alt: 'A fast electron hits an atom and frees an electron. The two hit two more atoms, and then there are four.',
  draw(p, t) {
    const k = (t % 7) / 7 * 3.5, cy = 104, X = [0.27, 0.58].map((u) => u * p.w), far = p.w - 14;
    const spot: [number, number][] = [[X[0]!, cy], [X[1]!, cy - 48], [X[1]!, cy + 48]];
    const hitAt = [1, 2, 2];
    spot.forEach(([x, y], i) => {
      const u = k - hitAt[i]!;
      if (u < 0) return atom(p, x, y, t * 3 + i * 2, 15);
      p.ion(x, y, 6);
      if (u < 0.3) p.ring(x, y, 12 + u * 60, HEAT, 2.4 * (1 - u / 0.3));
      p.text('ion', x, y + 19, { at: 'center', size: 12, col: GREY });
    });
    const go = (a: readonly [number, number], b: readonly [number, number], u: number) => {
      if (u < 0 || u > 1) return;
      const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, l = Math.hypot(b[0] - a[0], b[1] - a[1]), back = Math.min(26, u * l, (1 - u) * 90);
      p.line(x - ((b[0] - a[0]) / l) * back, y - ((b[1] - a[1]) / l) * back, x, y, '#cdb8f7', 2);
      p.electron(x, y, TINT, 4);
    };
    go([-6, cy], spot[0]!, k);
    go(spot[0]!, spot[1]!, k - 1);
    go(spot[0]!, spot[2]!, k - 1);
    for (const i of [1, 2]) for (const s of [-1, 1]) if (k > 2) go(spot[i]!, [far, spot[i]![1] + s * 26], 1 - (1 - clamp((k - 2) / 1.3)) ** 2);
    const n = k < 1 ? 1 : k < 2 ? 2 : 4;
    p.text(`free electrons: ${n}`, p.w / 2, 204, { at: 'center', bold: true, size: 14, col: TINT });
    p.text('hydrogen: each hit needs at least 13.6 eV', p.w / 2, 225, { at: 'center', size: 12, col: GREY });
  },
};

const fraction: Diagram = {
  h: H,
  alt: 'The share of hydrogen atoms that are ionised rises from almost none at 6,000 kelvin to almost all at 16,000 kelvin.',
  draw(p, t) {
    const lo = 4000, hi = 18000, K = lo + (hi - lo) * ease(tri(t / 5)), x = ionised(K / EV_TO_K, SAHA_N);
    const cols = 15, rows = 4, s = p.w / cols;
    // each atom gives up its electron at its own point along the way, so the count always matches the share
    for (let i = 0; i < cols * rows; i++) {
      const cx = ((i % cols) + 0.5) * s, cy = 11 + Math.floor(i / cols) * 21, turn = ((i * 37) % 60 + 0.5) / 60, free = ease((x - turn) * 30 + 0.5);
      p.ion(cx, cy, 5);
      const a = t * 3 + i, r = 8 + 9 * free;
      p.electron(cx + r * Math.cos(a), cy + (r * (1 - free * 0.45)) * Math.sin(a), free > 0.5 ? TINT : '#9a9a9a', 2.3);
    }
    const x0 = 34, x1 = p.w - 8, y0 = 200, y1 = 106, X = (k: number) => x0 + ((k - lo) / (hi - lo)) * (x1 - x0), Y = (v: number) => y0 - v * (y0 - y1);
    p.line(x0, y0, x1, y0, INK);
    p.line(x0, y1, x0, y0, PALE);
    p.text('100%', x0 - 4, y1, { at: 'right', size: 11, col: GREY });
    p.text('0', x0 - 4, y0, { at: 'right', size: 11, col: GREY });
    p.path(Array.from({ length: 80 }, (_, i): [number, number] => { const k = lo + (i / 79) * (hi - lo); return [X(k), Y(ionised(k / EV_TO_K, SAHA_N))]; }), TINT, 2.2);
    for (const k of [6000, 10000, 14000]) p.text(`${k.toLocaleString('en')} K`, X(k), y0 + 12, { at: 'center', size: 11, col: GREY });
    p.line(X(K), y0, X(K), Y(x), INK, 1, [3, 3]);
    p.dot(X(K), Y(x), 5, INK);
    const left = K > 11000;
    p.text(`${x < 0.005 ? '<1' : x > 0.995 ? '>99' : Math.round(x * 100)}% ionised`, X(K) + (left ? -12 : 12), clamp(Y(x) + (left ? 16 : -14), y1 + 8, y0 - 12), { at: left ? 'right' : 'left', bold: true });
    p.text(`hydrogen, ${sci(SAHA_N)} per m³`, p.w / 2, y0 + 29, { at: 'center', size: 12, col: GREY });
  },
};

const neutral: Diagram = {
  h: H,
  alt: 'A small circle holds unequal numbers of positive and negative charges. A larger one holds almost equal numbers.',
  draw(p, t) {
    const cx = p.w / 2, cy = 90, R = 13 + 72 * ease(tri(t / 4.5));
    let plus = 0, minus = 0;
    p.box(0, 0, p.w, 180, TINT, 0.05);
    const cols = Math.round(p.w / 18), rows = 10;
    for (let i = 0; i < cols * rows; i++) {
      const x = ((i % cols) + 0.5 + (rnd(i, 1) - 0.5) * 0.8) * (p.w / cols), y = (Math.floor(i / cols) + 0.5 + (rnd(i, 2) - 0.5) * 0.8) * (180 / rows);
      const a = rnd(i, 3) * TAU + t * (0.6 + rnd(i, 4)) * (i % 2 ? 1 : -1), r = 6 + 5 * rnd(i, 5), ex = x + r * Math.cos(a), ey = clamp(y + r * Math.sin(a), 4, 176);
      const inI = Math.hypot(x - cx, y - cy) < R, inE = Math.hypot(ex - cx, ey - cy) < R;
      if (inI) plus++;
      if (inE) minus++;
      p.c.globalAlpha = inI ? 1 : 0.35;
      p.ion(x, y, 4);
      p.c.globalAlpha = 1;
      p.dot(ex, ey, 2.5, TINT, inE ? 1 : 0.3);
    }
    p.ring(cx, cy, R, INK, 2);
    const all = plus + minus, off = all ? Math.abs(plus - minus) / all : 0;
    p.text(`${plus} positive`, cx - 12, 200, { at: 'right', bold: true });
    p.text(`${minus} negative`, cx + 12, 200, { bold: true, col: TINT });
    p.text(all ? `out of balance by ${Math.round(off * 100)}%` : 'nothing inside', cx, 222, { at: 'center', size: 12, col: GREY });
  },
};

const shield: Diagram = {
  h: H,
  alt: 'Electrons crowd round a positive charge, so that it can hardly be felt beyond the Debye length.',
  draw(p, t) {
    p.c.save();
    p.c.translate(0, 8);
    drawShield(p, t % 8);
    p.c.restore();
    p.text('inside the circle the charge is felt,', p.w / 2, 198, { at: 'center', size: 12, col: GREY });
    p.text('outside it is hidden', p.w / 2, 215, { at: 'center', size: 12, col: GREY });
  },
};

const together: Diagram = {
  h: H,
  alt: 'In a gas, atoms affect each other only when they hit. In a plasma, a wave runs through all the electrons together.',
  draw(p, t) {
    // gas: a push is handed on, one atom at a time
    p.text('Gas: one at a time', 0, 8, { bold: true });
    const n = 6, s = (p.w - 30) / (n - 1), k = (t * 1.3) % (n + 0.6), r = 8;
    for (let i = 0; i < n; i++) {
      const u = clamp(k - i), moving = u > 0 && u < 1 && i < n - 1, x = 15 + i * s + (i < n - 1 ? u * (s - 2 * r) : 0);
      if (moving) p.line(x - 24 * Math.min(u * 3, 1), 44, x, 44, PALE, 5);
      p.dot(x, 44, r, moving ? INK : '#a3a3a3');
      if (i && k - i > 0 && k - i < 0.22) p.ring(15 + i * s - r, 44, 6 + (k - i) * 50, HEAT, 1.8);
    }
    p.line(0, 72, p.w, 72, '#e4e4e4', 1);
    // plasma: electrons sway in a wave, and crowd together and thin out as it passes
    p.text('Plasma: all together', 0, 90, { bold: true });
    const top = 104, cols = Math.round(p.w / 15), rows = 6, long = p.w / 2.2, sway = 11, phase = (x: number) => (x / long) * TAU - t * 2.4;
    for (let x = 0; x < p.w; x += 3) p.box(x, top, 3.3, 100, TINT, 0.05 + 0.13 * (0.5 - 0.5 * Math.cos(phase(x))));
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const x = ((i + 0.5 + (rnd(i, j) - 0.5) * 0.5) / cols) * p.w, y = top + ((j + 0.5 + (rnd(j, i + 9) - 0.5) * 0.6) / rows) * 100;
        const e = x + sway * Math.sin(phase(x));
        if (e > 3 && e < p.w - 3) p.electron(e, y, TINT, 2.6);
      }
    p.text('electrons crowd and spread as a wave passes', p.w / 2, 222, { at: 'center', size: 12, col: GREY });
  },
};

const neon = byId.get('neon')!, oneIn = Math.round(neon.gas!.n / neon.n / 1e6);
export const BASICS: Card[] = [
  { id: 'states', title: 'The fourth state of matter', art: states, say: 'Heat a solid and it melts, then boils into a gas. Heat the gas enough and its atoms come apart: electrons break free and leave charged ions behind. That mixture is a plasma. The Sun and the stars are made of it.' },
  { id: 'ionise', title: 'How it forms: ionisation', art: ionise, say: 'A fast electron hits an atom and knocks another electron out. Now there are two, and each can free one more. In a neon sign, a voltage speeds the electrons up. In a star, heat does it. In a nebula, ultraviolet light frees them directly.' },
  { id: 'fraction', title: 'How much is ionised', art: fraction, say: `The ionisation fraction is the share of atoms that have lost an electron. In warm hydrogen it climbs from almost none to almost all within a few thousand degrees. A plasma can manage with very little: in a neon sign, only about one atom in ${oneIn} million is ionised.` },
  { id: 'neutral', title: 'Neutral overall', art: neutral, say: 'A plasma is full of charges, but holds almost exactly as many positive as negative. In a tiny spot the numbers may differ. Over larger distances they even out, because any imbalance pulls charges back. This is called quasi-neutrality.' },
  { id: 'shield', title: 'It hides charges', art: shield, say: 'Put a charge into a plasma and electrons gather round it until it can hardly be felt from outside. The distance this takes is the Debye length. It ranges from kilometres between galaxies to less than an atom’s width inside the Sun.' },
  { id: 'together', title: 'It acts as one', art: together, say: 'Atoms in a gas ignore each other until they collide. Charges push and pull from a distance, so each electron feels many others at once and they move together. This collective behaviour is what sets a plasma apart from a gas with a few charges in it.' },
];
