// Small animated drawings that explain one idea each. White paper, black ink; colour marks the plasma, the wave and heat.
// Shares, ratios and bars are computed. Positions, speeds and wavelengths are chosen so that they can be seen.
import { compute, fmtFreq, fmtTemp, sci, wave, WAVE_RANGE, WAVES, E, type PlasmaInput } from './physics.ts';
import { explain, shares, type Explained } from './explain.ts';
import { byId, ZOO } from './zoo.ts';

export const INK = '#111', GREY = '#6b6b6b', PALE = '#cfcfcf', HEAT = '#d9661a', BLUE = '#2f74d8', TINT = '#8a4df0';
const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k); };
/** repeatable random number for thing i */
export const rnd = (i: number, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
/** back and forth between 0 and 1 */
export const tri = (x: number) => 1 - Math.abs((((x % 2) + 2) % 2) - 1);

interface Text { at?: CanvasTextAlign; col?: string; bold?: boolean; size?: number }
export class Pen {
  constructor(readonly c: CanvasRenderingContext2D, readonly w: number, readonly h: number) {}
  line(x1: number, y1: number, x2: number, y2: number, col = INK, wide = 1.2, dash: number[] = []) {
    this.path([[x1, y1], [x2, y2]], col, wide, dash);
  }
  path(pts: [number, number][], col = INK, wide = 1.2, dash: number[] = []) {
    const { c } = this;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.setLineDash(dash);
    c.strokeStyle = col;
    c.lineWidth = wide;
    c.lineJoin = c.lineCap = 'round';
    c.stroke();
    c.setLineDash([]);
  }
  head(x: number, y: number, a: number, col = INK, size = 9) {
    const { c } = this;
    c.beginPath();
    c.moveTo(x, y);
    for (const s of [-1, 1]) c.lineTo(x - size * Math.cos(a + s * 0.45), y - size * Math.sin(a + s * 0.45));
    c.closePath();
    c.fillStyle = col;
    c.fill();
  }
  arrow(x1: number, y1: number, x2: number, y2: number, col = INK, wide = 1.6, size = 9) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    if (Math.hypot(x2 - x1, y2 - y1) < 3) return;
    this.line(x1, y1, x2 - Math.cos(a) * size * 0.7, y2 - Math.sin(a) * size * 0.7, col, wide);
    this.head(x2, y2, a, col, size);
  }
  text(s: string, x: number, y: number, { at = 'left', col = INK, bold = false, size = 13 }: Text = {}) {
    const { c } = this;
    c.font = `${bold ? '700 ' : ''}${size}px Arial, Helvetica, sans-serif`;
    c.textAlign = at;
    c.textBaseline = 'middle';
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(255,255,255,.85)';
    c.strokeText(s, x, y);
    c.fillStyle = col;
    c.fillText(s, x, y);
  }
  dot(x: number, y: number, r: number, col = INK, alpha = 1) {
    const { c } = this;
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fillStyle = col;
    c.fill();
    c.globalAlpha = 1;
  }
  ring(x: number, y: number, r: number, col = INK, wide = 1.2, dash: number[] = [], from = 0, to = TAU) {
    const { c } = this;
    c.beginPath();
    c.arc(x, y, r, from, to);
    c.setLineDash(dash);
    c.strokeStyle = col;
    c.lineWidth = wide;
    c.stroke();
    c.setLineDash([]);
  }
  box(x: number, y: number, w: number, h: number, fill: string, alpha = 1, stroke = '') {
    const { c } = this;
    c.globalAlpha = alpha;
    c.fillStyle = fill;
    c.fillRect(x, y, w, h);
    c.globalAlpha = 1;
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 1.2;
      c.strokeRect(x, y, w, h);
    }
  }
  ion(x: number, y: number, r = 6) {
    this.dot(x, y, r, '#fff');
    this.ring(x, y, r, '#555', 1.1);
    this.line(x - r * 0.45, y, x + r * 0.45, y, '#555', 1.1);
    this.line(x, y - r * 0.45, x, y + r * 0.45, '#555', 1.1);
  }
  electron(x: number, y: number, col = TINT, r = 3) {
    this.dot(x, y, r + 1, '#fff');
    this.dot(x, y, r, col);
  }
  /** A wave running from one point to another. `size` gives its height along the way (u from 0 to 1). */
  wave(x1: number, y1: number, x2: number, y2: number, t: number, size: (u: number) => number, col: string, head = true, long = 26) {
    const len = Math.hypot(x2 - x1, y2 - y1), a = Math.atan2(y2 - y1, x2 - x1), end = head ? len - 8 : len, pts: [number, number][] = [];
    for (let s = 0; s <= end; s += 1.5) {
      const settle = head ? clamp((end - s) / 9) : 1, y = size(s / len) * settle * Math.sin((s / long - t * 1.1) * TAU);
      pts.push([x1 + Math.cos(a) * s - Math.sin(a) * y, y1 + Math.sin(a) * s + Math.cos(a) * y]);
    }
    this.path(pts, col, 1.9);
    if (head) this.head(x2, y2, a, col, 11);
  }
}

export interface Diagram {
  /** height, px */
  h: number;
  /** in words, for people who cannot see it */
  alt: string;
  draw(p: Pen, t: number): void;
}

// ── a wave meets this plasma ──────────────────────────────────
export function slab(o: PlasmaInput, f: number, tint = TINT, col = BLUE, caption = ''): Diagram {
  const e = explain(o, f), s = shares(e);
  const room = caption ? 16 : 0; // so that the heat rises clear of the caption
  return {
    h: 188 + room,
    alt: `A wave meets the plasma: ${s.back} bounces back, ${s.heat} turns to heat, ${s.through} gets through.`,
    draw: (p, t) => {
      if (caption) p.text(caption, 0, 8, { bold: true });
      drawSlab(p, t, e, tint, col, room);
    },
  };
}
function drawSlab(p: Pen, t: number, e: Explained, tint: string, col: string, top: number, caption = '') {
  const s = shares(e), thin = e.x > 1 && e.strength < 1.5;
  const xL = p.w * (thin ? 0.42 : 0.37), xR = p.w * (thin ? 0.58 : 0.63), yIn = top + 58, yBack = top + 116, y0 = top + 24, y1 = top + 150, amp = 12;
  if (caption) p.text(caption, 0, top + 8, { bold: true });
  // the plasma: ions stay, electrons follow the wave as well as they can
  p.box(xL, y0, xR - xL, y1 - y0, tint, 0.15);
  if (e.A > 0.04) p.box(xL, y0, xR - xL, y1 - y0, HEAT, 0.3 * e.A);
  const cols = thin ? 2 : 4, answer = e.x / Math.hypot(1, e.g), swing = 9 * (answer / (1 + answer)) * (e.g > 1 ? 0.6 : 1) + 0.8;
  const drop = -Math.log(Math.max(Math.sqrt(e.T), 0.015));
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < 5; j++) {
      const u = (i + 0.5) / cols, x = xL + (xR - xL) * u, y = y0 + 14 + j * 24.5;
      p.ion(x - 5, y, 5);
      const strong = e.cause === 'mirror' || e.cause === 'metal' ? Math.exp(-u * 2.2) : 1;
      // with many collisions an electron is knocked about instead of swinging
      const n = Math.floor(t * 9 + rnd(i, j) * 9), hit = e.g > 1 ? (rnd(n, i * 7 + j) - 0.5) * 9 : 0;
      p.electron(x + 7 + (e.g > 1 ? (rnd(n, j * 5 + i) - 0.5) * 6 : 0), y - swing * strong * Math.sin((x / 26 - t * 1.1) * TAU) + hit * 0.5, tint, 2.6);
    }
  // in, along the upper lane; back, along the lower one
  p.wave(2, yIn, xL - 1, yIn, t, () => amp, col);
  p.wave(xL, yIn, xR, yIn, t, (u) => amp * Math.exp(-u * drop), col, false);
  if (e.T > 0.01) p.wave(xR, yIn, p.w - 2, yIn, t, () => amp * Math.sqrt(e.T), col);
  if (e.R > 0.01) p.wave(xL - 1, yBack, 2, yBack, t, () => amp * Math.sqrt(e.R), col);
  if (e.A > 0.04)
    for (let i = 0; i < 3; i++) {
      const u = (t * 0.45 + i / 3) % 1, x = xL + (xR - xL) * (0.25 + 0.25 * i), y = y0 - 1 - u * 15;
      p.c.globalAlpha = Math.sin(u * Math.PI) * clamp(e.A * 2.5);
      p.path(Array.from({ length: 9 }, (_, k): [number, number] => [x + 3 * Math.sin(k * 0.9 + t * 3), y - k * 1.6]), HEAT, 1.8);
      p.c.globalAlpha = 1;
    }
  const mid = (xL + xR) / 2, faint = (v: number) => (v > 0.01 ? INK : '#8a8a8a'), size = p.w < 330 ? 12 : 13;
  p.text('wave in', 2, yIn - 23, { size });
  p.text(`${s.through} gets`, p.w - 2, yIn - 31, { at: 'right', col: faint(e.T), bold: e.fate === 'passes', size });
  p.text('through', p.w - 2, yIn - 16, { at: 'right', col: faint(e.T), bold: e.fate === 'passes', size });
  p.text(`${s.back} bounces back`, 2, yBack + 24, { col: faint(e.R), bold: e.fate === 'reflects', size });
  p.text(`${s.heat} turns to heat`, mid, y1 + 15, { at: 'center', col: e.A > 0.01 ? HEAT : '#8a8a8a', bold: e.fate === 'absorbed', size });
}

/** What becomes of every wave from radio to X-rays, with the current one marked. */
export function sweep(o: PlasmaInput, f: number, tint = TINT): Diagram & { at(x: number, w: number): number } {
  const c = compute(o), [lo, hi] = WAVE_RANGE, N = 170;
  const all = Array.from({ length: N + 1 }, (_, i) => wave(10 ** (lo + ((hi - lo) * i) / N), c, o.L));
  return {
    h: 150,
    alt: `Shares of each wave that bounce, turn to heat and pass, from radio to X-rays. The plasma frequency is ${fmtFreq(c.fp)}.`,
    at: (x, w) => lo + (hi - lo) * clamp(x / w),
    draw(p) {
      const top = 26, bot = 116, X = (k: number) => ((k - lo) / (hi - lo)) * p.w, Y = (v: number) => bot - v * (bot - top);
      const band = (a: (i: number) => number, b: (i: number) => number, col: string) => {
        const { c: g } = p;
        g.beginPath();
        for (let i = 0; i <= N; i++) g.lineTo((i / N) * p.w, Y(a(i)));
        for (let i = N; i >= 0; i--) g.lineTo((i / N) * p.w, Y(b(i)));
        g.fillStyle = col;
        g.fill();
      };
      band((i) => all[i]!.R, () => 0, '#a9c4ef');
      band((i) => all[i]!.R + all[i]!.A, (i) => all[i]!.R, '#f4bd90');
      p.box(0, top, p.w, bot - top, '#fff', 0, PALE);
      // name each region where it is widest
      for (const [name, get] of [['bounces', (i: number) => [0, all[i]!.R]], ['heat', (i: number) => [all[i]!.R, all[i]!.R + all[i]!.A]], ['passes', (i: number) => [1 - all[i]!.T, 1]]] as [string, (i: number) => [number, number]][]) {
        let from = -1, best = [0, 0];
        for (let i = 0; i <= N + 1; i++) {
          const [a, b] = i <= N ? get(i) : [0, 0];
          if (b! - a! > 0.35 && from < 0) from = i;
          else if (b! - a! <= 0.35 && from >= 0) {
            if (i - from > best[1]! - best[0]!) best = [from, i];
            from = -1;
          }
        }
        const mid = Math.round((best[0]! + best[1]!) / 2);
        if (((best[1]! - best[0]!) / N) * p.w > 40 && mid <= N) p.text(name, clamp((mid / N) * p.w, 28, p.w - 28), Y((get(mid)[0] + get(mid)[1]) / 2), { at: 'center', size: 12 });
      }
      const fp = Math.log10(c.fp);
      if (fp > lo && fp < hi) {
        p.line(X(fp), top, X(fp), bot, tint, 1.6, [4, 3]);
        p.text('electrons’ own rhythm', clamp(X(fp), 66, p.w - 66), top - 11, { at: 'center', col: GREY, size: 12 });
      }
      const x = X(Math.log10(f));
      p.line(x, top - 2, x, bot + 4, INK, 1.8);
      p.head(x, bot + 1, -Math.PI / 2, INK, 9);
      for (const [name, k] of [['AM', 6], ['Wi-Fi', 9.4], ['light', 14.75], ['X-ray', 18.1]] as const) p.text(name, clamp(X(k), 14, p.w - 18), bot + 22, { at: 'center', col: GREY, size: 12 });
    },
  };
}

// ── shared pieces ─────────────────────────────────────────────
interface Bar { name: string; v: number; text: string; col: string }
/** Bars on a log scale, with a line at the value that matters. */
function bars(p: Pen, t: number, rows: Bar[], lo: number, hi: number, mark: { v: number; text: string } | null, top = 30, step = 34) {
  const x0 = 2, X = (v: number) => x0 + ((clamp(Math.log10(v), lo, hi) - lo) / (hi - lo)) * (p.w - 80), grow = ease(t / 1.2);
  if (mark) p.line(X(mark.v), top - 6, X(mark.v), top + rows.length * step - 8, INK, 1.4, [4, 3]);
  rows.forEach((r, i) => {
    const y = top + i * step, from = mark ? X(mark.v) : x0, to = from + (X(r.v) - from) * grow;
    p.text(r.name, x0, y, { size: 13 });
    p.box(Math.min(from, to), y + 9, Math.max(Math.abs(to - from), 2), 9, r.col, 0.85);
    p.text(r.text, Math.max(from, to) + 7, y + 14, { size: 12, col: GREY });
  });
  if (mark) p.text(mark.text, X(mark.v), top + rows.length * step + 3, { at: X(mark.v) < 60 ? 'left' : 'center', size: 12 });
}
const of = (id: string) => byId.get(id)!;
const tintOf = (id: string) => of(id).tint[1]!;
const now = (t: number, every: number) => (t % every) / every;

/** Electrons gathering round a charge, in a strip 168 px high. */
export function drawShield(p: Pen, t: number) {
  const cx = p.w * 0.36, cy = 84, R = 44;
  p.box(0, 0, p.w, 168, TINT, 0.07);
  for (let i = 0; i < 26; i++) {
    const x = rnd(i, 3) * p.w, y = rnd(i, 4) * 164 + 2;
    if (Math.hypot(x - cx, y - cy) > R * 0.9) p.ion(x, y, 4.5);
  }
  // free electrons everywhere, and extra ones close to the charge
  for (let i = 0; i < 64; i++) {
    const near = i < 26, a = rnd(i, 1) * TAU + t * (near ? 0.9 : 0.12) * (rnd(i, 5) - 0.5) * 3, r = near ? 15 + 34 * rnd(i, 2) ** 1.5 * ease(t / 1.6) + 90 * (1 - ease(t / 1.6)) : 0;
    const x = near ? cx + r * Math.cos(a) : ((rnd(i, 6) + t * 0.03 * (rnd(i, 7) - 0.5) + 1) % 1) * p.w, y = near ? cy + r * Math.sin(a) : ((rnd(i, 8) + t * 0.05 * (rnd(i, 9) - 0.5) + 1) % 1) * 164 + 2;
    p.electron(x, clamp(y, 3, 165), TINT, 2.6);
  }
  p.dot(cx, cy, 12, INK);
  p.line(cx - 5, cy, cx + 5, cy, '#fff', 2);
  p.line(cx, cy - 5, cx, cy + 5, '#fff', 2);
  p.ring(cx, cy, R, INK, 1.4, [5, 4]);
  p.arrow(cx, cy, cx + R, cy, INK, 1.4, 7);
  p.text('Debye length', cx + R + 8, cy, { bold: true });
  return { cx, R };
}

// ── one drawing for each step of a tour ───────────────────────
export const DIAGRAMS: Record<string, Diagram> = {
  ionise: {
    h: 220,
    alt: 'Left, a gas: every electron stays with its atom. Right, a plasma: electrons and ions move separately.',
    draw(p, t) {
      const gap = 44, w = (p.w - gap) / 2, h = 150, top = 26;
      p.text('Gas', w / 2, 10, { at: 'center', bold: true });
      p.text('Plasma', w + gap + w / 2, 10, { at: 'center', bold: true });
      p.box(0.6, top, w - 1, h, '#fff', 1, PALE);
      p.box(w + gap, top, w - 1, h, TINT, 0.09, PALE);
      p.arrow(w + 7, top + h / 2, w + gap - 7, top + h / 2);
      p.text('heat', w + gap / 2, top + h / 2 - 14, { at: 'center', size: 12, col: HEAT });
      const place = (i: number, speed: number, k: number, pad: number): [number, number] => [pad + (w - 2 * pad) * tri(rnd(i, k) * 2 + t * speed * (0.4 + rnd(i, k + 1))), top + pad + (h - 2 * pad) * tri(rnd(i, k + 2) * 2 + t * speed * (0.4 + rnd(i, k + 3)))];
      for (let i = 0; i < 9; i++) {
        const [x, y] = place(i, 0.11, 0, 17), a = t * 3 + i;
        p.ring(x, y, 11, PALE, 1);
        p.ion(x, y, 5.5);
        p.electron(x + 11 * Math.cos(a), y + 11 * Math.sin(a), TINT, 2.8);
      }
      for (let i = 0; i < 9; i++) {
        const [x, y] = place(i, 0.09, 20, 12);
        p.ion(x + w + gap, y, 5.5);
      }
      for (let i = 0; i < 9; i++) {
        const [x, y] = place(i, 0.75, 40, 7);
        p.electron(x + w + gap, y, TINT, 2.8);
      }
      p.text('each electron', w / 2, top + h + 14, { at: 'center', size: 12, col: GREY });
      p.text('stays with its atom', w / 2, top + h + 29, { at: 'center', size: 12, col: GREY });
      p.text('electrons run free,', w + gap + w / 2, top + h + 14, { at: 'center', size: 12, col: GREY });
      p.text('ions are left behind', w + gap + w / 2, top + h + 29, { at: 'center', size: 12, col: GREY });
    },
  },
  shield: {
    h: 292,
    alt: 'Electrons crowd round a positive charge. Beyond about one Debye length, the charge can hardly be felt.',
    draw(p, t) {
      const { cx, R } = drawShield(p, t);
      // how strongly the charge is felt, on the same scale as the drawing above
      const base = 268, x = (r: number) => cx + r * R, v = (r: number) => 24 / r;
      p.line(cx, 186, cx, base, PALE);
      p.line(cx, base, p.w, base, INK);
      p.line(x(1), 168, x(1), base, INK, 1, [4, 4]);
      const rs = Array.from({ length: 90 }, (_, i) => 0.3 + (i / 89) * ((p.w - cx) / R - 0.35));
      p.path(rs.map((r) => [x(r), base - v(r)]), '#999', 1.6, [2, 4]);
      p.path(rs.map((r) => [x(r), base - v(r) * Math.exp(-r)]), TINT, 2.4);
      p.text('pull of the', cx - 8, 208, { at: 'right', size: 12, col: GREY });
      p.text('charge', cx - 8, 223, { at: 'right', size: 12, col: GREY });
      p.text('in empty space', x(1.55), base - 32, { size: 12, col: GREY });
      p.text('in a plasma', x(1.85), base + 13, { size: 12, col: TINT });
      p.text('distance', p.w - 2, base + 13, { at: 'right', size: 12, col: GREY });
    },
  },
  size: {
    h: 196,
    alt: 'How many Debye lengths fit across: from a few hundred in a candle flame to about ten to the eighteen in the Orion Nebula.',
    draw(p, t) {
      p.text('Debye lengths across', 2, 8, { bold: true });
      bars(p, t, ['flame', 'neon', 'tokamak', 'nebula'].map((id) => ({ name: of(id).name, v: compute(of(id)).sizeRatio, text: sci(compute(of(id)).sizeRatio), col: tintOf(id) })), 0, 19, { v: 1, text: '1: too small to hide a charge' });
    },
  },
  share: {
    h: 230,
    alt: 'How many electrons share one Debye sphere. Inside Jupiter there is less than one.',
    draw(p, t) {
      p.text('Electrons in one Debye sphere', 2, 8, { bold: true });
      bars(p, t, ['nebula', 'tokamak', 'neon', 'sun-core', 'jupiter'].map((id) => ({ name: of(id).name, v: compute(of(id)).nd, text: sci(compute(of(id)).nd), col: tintOf(id) })), -4, 11, { v: 1, text: '1: nobody to share with' });
    },
  },
  swing: {
    h: 282,
    alt: 'After a push, electrons around a returning spacecraft swing many times, in a neon sign about once, and in a candle flame they creep back without swinging.',
    draw(p, t) {
      const k = now(t, 7), T = 5 * TAU;
      ['reentry', 'neon', 'flame'].forEach((id, row) => {
        const y = 50 + row * 90, q = 1 / compute(of(id)).gasRatio, x0 = 40; // collisions per radian of the swing
        // x'' + q x' + x = 0, released from rest
        const pos = (s: number) => {
          const h = q / 2;
          if (h < 1) { const w = Math.sqrt(1 - h * h); return Math.exp(-h * s) * (Math.cos(w * s) + (h / w) * Math.sin(w * s)); }
          const w = Math.sqrt(h * h - 1), a = -h + w, b = -h - w;
          return (a * Math.exp(b * s) - b * Math.exp(a * s)) / (a - b);
        };
        p.text(of(id).name, 2, y - 41, { bold: true });
        p.text(['swings many times', 'about one swing', 'only creeps back'][row]!, p.w - 2, y - 41, { at: 'right', size: 12, col: GREY });
        p.line(x0, y, p.w, y, PALE);
        const n = 220, seen = clamp(k * 1.15);
        p.path(Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + (i / n) * (p.w - x0), y - 26 * pos((i / n) * T)]).filter((_, i) => i / n <= seen), tintOf(id), 2.2);
        const v = pos(seen * T);
        p.line(16, y - 29, 16, y + 29, PALE, 1);
        p.ion(16, y, 6);
        p.electron(16, y - 26 * v, tintOf(id), 5);
        p.dot(x0 + seen * (p.w - x0), y - 26 * v, 3.4, tintOf(id));
      });
      p.text('time after a push', p.w - 2, 274, { at: 'right', size: 12, col: GREY });
    },
  },
  verdict: {
    h: 222,
    alt: 'The three tests for five plasmas.',
    draw(p) {
      const ids = ['nebula', 'tokamak', 'neon', 'flame', 'jupiter'], X = [0.5, 0.71, 0.91].map((u) => u * p.w);
      [['wide', 'enough'], ['enough', 'electrons'], ['swings', 'freely']].forEach((h, i) => h.forEach((s, j) => p.text(s, X[i]!, 9 + j * 15, { at: 'center', size: 12, col: GREY })));
      ids.forEach((id, i) => {
        const y = 56 + i * 34, c = compute(of(id));
        p.line(0, y - 17, p.w, y - 17, '#e4e4e4', 1);
        p.text(of(id).name, 2, y);
        [c.sizeRatio, c.nd, c.gasRatio].forEach((v, j) => {
          const x = X[j]!;
          if (v >= 10) { p.dot(x, y, 10, tintOf(id), 0.9); p.path([[x - 4, y], [x - 1, y + 4], [x + 5, y - 4]], '#fff', 2); }
          else if (v >= 1) { p.ring(x, y, 9.5, INK, 1.3); p.line(x - 4, y, x + 4, y, INK, 2); }
          else { p.line(x - 5, y - 5, x + 5, y + 5, INK, 2); p.line(x + 5, y - 5, x - 5, y + 5, INK, 2); }
        });
      });
    },
  },

  spring: {
    h: 206,
    alt: 'Push the electrons to one side and the ions pull them back. They overshoot and swing, at the plasma frequency.',
    draw(p, t) {
      const s = Math.cos(t * 2.2), dx = 26 * s, x0 = p.w * 0.2, x1 = p.w * 0.8, y0 = 34, y1 = 146;
      p.box(x0, y0, x1 - x0, y1 - y0, '#fff', 1, PALE);
      p.box(x0 + dx, y0, x1 - x0, y1 - y0, TINT, 0.14);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) p.ion(x0 + ((i + 0.5) / 6) * (x1 - x0), y0 + 16 + j * 27, 6);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) p.electron(x0 + ((i + 0.5) / 6) * (x1 - x0) + dx, y0 + 25 + j * 27, TINT, 3.2);
      if (Math.abs(s) > 0.25) {
        const right = s > 0, from = right ? x1 + dx - 4 : x0 + dx + 4;
        p.arrow(from + (right ? 34 : -34) * Math.abs(s), 90, from, 90, INK, 2.4, 11);
      }
      p.text('ions, too heavy to move', p.w / 2, 14, { at: 'center', size: 12, col: GREY });
      p.text('electrons are pulled back, overshoot, and swing', p.w / 2, 166, { at: 'center', size: 12, col: TINT });
      p.text('More electrons, stronger pull, faster swing', p.w / 2, 190, { at: 'center', bold: true });
    },
  },
  compare: {
    h: 376,
    alt: 'A slow wave bounces off the ionosphere. A fast one goes through.',
    draw(p, t) {
      const o = of('ionosphere');
      drawSlab(p, t, explain(o, 1e6), o.tint[1]!, BLUE, 0, 'Slower than the electrons: AM radio');
      drawSlab(p, t, explain(o, 1e8), o.tint[1]!, BLUE, 192, 'Faster than the electrons: FM radio');
    },
  },
  'sky-am': { h: 268, alt: 'AM radio goes up, bounces off the ionosphere and comes down beyond the horizon.', draw: (p, t) => sky(p, t, false) },
  'sky-fm': { h: 268, alt: 'FM radio goes up, through the ionosphere and out into space. Beyond the horizon there is nothing to hear.', draw: (p, t) => sky(p, t, true) },
  'craft-low': { h: 240, alt: 'At 2.4 GHz the signal bounces off the glowing plasma round the capsule.', draw: (p, t) => craft(p, t, 2.4e9) },
  'craft-high': { h: 240, alt: 'At 30 GHz the signal goes through the plasma and reaches the crew.', draw: (p, t) => craft(p, t, 3e10) },
  leaky: slab(of('neon'), 1e6, of('neon').tint[1], BLUE, 'AM radio meets a neon tube'),
  tally: {
    h: 262,
    alt: 'For each kind of wave, how many of the 21 plasmas it passes, bounces off or heats.',
    draw(p, t) {
      const x0 = 86, w = p.w - x0 - 2, grow = ease(t / 1.2);
      p.text(`How the ${ZOO.length} plasmas treat each wave`, 2, 8, { bold: true });
      WAVES.forEach((q, i) => {
        const y = 38 + i * 24, n = { reflects: 0, absorbed: 0, passes: 0 };
        for (const s of ZOO) n[wave(q.f, compute(s), s.L).fate]++;
        const on = q.name === 'Green laser';
        p.text(q.name, 2, y, { bold: on });
        let x = x0;
        for (const [k, col] of [['reflects', '#a9c4ef'], ['absorbed', '#f4bd90'], ['passes', '#fff']] as const) {
          const l = (n[k] / ZOO.length) * w * grow;
          if (l > 0) p.box(x, y - 8, l, 16, col, 1, on ? INK : '#bbb');
          if (l > 15) p.text(String(n[k]), x + l / 2, y, { at: 'center', size: 12 });
          x += l;
        }
      });
      [['bounces', '#a9c4ef'], ['heat', '#f4bd90'], ['passes', '#fff']].forEach(([name, col], i) => {
        p.box(x0 + i * 84, 238, 12, 12, col!, 1, '#bbb');
        p.text(name!, x0 + 18 + i * 84, 244, { size: 12, col: GREY });
      });
    },
  },

  collide: {
    h: 226,
    alt: 'Slow nuclei push each other away. Fast ones touch and fuse into helium, throwing out a neutron.',
    draw(p, t) {
      const nucleus = (x: number, y: number, n: number) => {
        p.dot(x, y, 9, HEAT);
        p.text('+', x, y, { at: 'center', col: '#fff', bold: true, size: 14 });
        for (let i = 0; i < n; i++) p.dot(x + (i ? -9 : 9), y + (i ? 8 : 7), 7, '#a8a8a8');
      };
      const mid = p.w / 2;
      p.text('Cool: they push each other away', 2, 10, { bold: true });
      const a = now(t, 4), d = 34 + 120 * Math.abs(2 * a - 1) ** 1.4;
      nucleus(mid - d, 56, 1);
      nucleus(mid + d, 56, 2);
      const out = a > 0.5 ? 1 : -1;
      p.arrow(mid - d - 20 * out + (out < 0 ? 0 : -4), 84, mid - d - 20 * out - 22 * out + (out < 0 ? 0 : -4), 84, GREY, 1.4, 8);
      p.arrow(mid + d + 20 * out, 84, mid + d + 42 * out, 84, GREY, 1.4, 8);
      p.line(0, 106, p.w, 106, '#e4e4e4', 1);
      p.text('Hot: they hit hard enough to fuse', 2, 124, { bold: true });
      const b = now(t, 3), y = 172;
      if (b < 0.45) {
        const s = 12 + (mid - 26) * (1 - b / 0.45);
        for (const k of [1, 2, 3]) for (const side of [-1, 1]) p.line(mid + side * (s + 16 + k * 7), y - 8 + k * 5, mid + side * (s + 26 + k * 9), y - 8 + k * 5, PALE, 1.4);
        nucleus(mid - s, y, 1);
        nucleus(mid + s, y, 2);
      } else {
        const u = (b - 0.45) / 0.55, fly = u * (mid - 20);
        p.dot(mid, y, 14 + 46 * u, '#ffcf87', 0.75 * (1 - u) ** 1.5);
        const hx = mid - fly * 0.3;
        for (const [i, j] of [[-6, -6], [6, 6]] as const) { p.dot(hx + i, y + j, 8, HEAT); p.text('+', hx + i, y + j, { at: 'center', col: '#fff', bold: true, size: 12 }); }
        for (const [i, j] of [[6, -6], [-6, 6]] as const) p.dot(hx + i, y + j, 7, '#a8a8a8');
        p.text('helium', hx, y + 30, { at: 'center', size: 12 });
        p.dot(mid + fly, y, 7, '#a8a8a8');
        p.text('neutron', clamp(mid + fly, 0, p.w - 26), y + 30, { at: 'center', size: 12 });
        p.text('energy', mid + 6, y - 32, { at: 'center', col: HEAT, bold: true });
      }
    },
  },
  gravity: {
    h: 256,
    alt: 'In the Sun, gravity pulling in balances the pressure of the hot gas pushing out.',
    draw(p, t) {
      const cx = p.w / 2, cy = 124, R = 98 + Math.sin(t * 1.3), pulse = 3 * Math.sin(t * 1.8);
      const g = p.c.createRadialGradient(cx, cy, 4, cx, cy, R);
      g.addColorStop(0, '#ff9d1c');
      g.addColorStop(0.28, '#ffc766');
      g.addColorStop(1, '#fff3da');
      p.c.fillStyle = g;
      p.c.beginPath();
      p.c.arc(cx, cy, R, 0, TAU);
      p.c.fill();
      p.ring(cx, cy, R, INK, 1.3);
      p.ring(cx, cy, 25, INK, 1, [3, 3]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.39, c = Math.cos(a), s = Math.sin(a);
        p.arrow(cx + c * (R - 4 + pulse), cy + s * (R - 4 + pulse), cx + c * (R - 34 + pulse), cy + s * (R - 34 + pulse), INK, 2.2, 10);
        p.arrow(cx + c * (30 - pulse), cy + s * (30 - pulse), cx + c * (56 - pulse), cy + s * (56 - pulse), HEAT, 2.2, 10);
      }
      p.text('gravity pulls in', 2, 240);
      p.text('hot gas pushes out', p.w - 2, 240, { at: 'right', col: HEAT });
      p.text('fuses here', cx, cy, { at: 'center', size: 12, bold: true });
    },
  },
  field: {
    h: 246,
    alt: 'Without a magnetic field, fast particles fly into the wall. With one, they spiral along the field and stay away from it.',
    draw(p, t) {
      const col = tintOf('tokamak'), tube = (y: number, name: string) => {
        p.text(name, 2, y - 50, { bold: true });
        p.box(0, y - 38, p.w, 7, '#bdbdbd');
        p.box(0, y + 31, p.w, 7, '#bdbdbd');
        p.text('wall', p.w - 4, y - 49, { at: 'right', size: 12, col: GREY });
      };
      tube(60, 'No magnetic field');
      for (let i = 0; i < 7; i++) {
        const k = (t * 0.45 + rnd(i, 1)) % 1, a = (rnd(i, 2) - 0.5) * 2.2, side = i % 2 ? 1 : -1, x = p.w * (0.1 + 0.8 * rnd(i, 3)) + a * 40 * k, y = 60 + side * 28 * Math.min(k * 1.25, 1);
        p.line(x - a * 14, y - side * 10, x, y, col, 1, [2, 3]);
        p.dot(x, y, 4, col, k > 0.8 ? 1 - (k - 0.8) * 5 : 1);
        if (k > 0.8) p.ring(x, 60 + side * 30, (k - 0.8) * 50, HEAT, 1.6);
      }
      tube(182, 'With a magnetic field');
      for (const y of [168, 182, 196]) { p.line(0, y, p.w, y, '#aaa', 1); p.head(p.w - 3, y, 0, '#aaa', 8); }
      for (let i = 0; i < 3; i++) {
        const y = 168 + i * 14, k = (t * 0.13 + i * 0.37) % 1, x = k * (p.w + 60) - 30, turn = (s: number): [number, number] => [s + 3 * Math.cos(s * 0.42), y + 8 * Math.sin(s * 0.42)];
        p.path(Array.from({ length: 60 }, (_, j) => turn(x - 90 + j * 1.5)), col, 1.7);
        p.dot(...turn(x), 4.2, col);
      }
      p.text('A tokamak bends these lines into a ring, so they have no ends.', 2, 236, { size: p.w < 380 ? 11 : 12, col: GREY });
    },
  },
  squeeze: {
    h: 236,
    alt: 'Lasers heat the skin of a capsule. The skin blows off, which drives the fuel inwards until it is dense and hot enough to burn.',
    draw(p, t) {
      const w = p.w / 3, cy = 84, k = now(t, 6), on = Math.min(2, Math.floor(k * 3)), u = (k * 3) % 1, col = tintOf('icf');
      const names = [['1', 'X-rays heat', 'the skin'], ['2', 'Skin flies off,', 'fuel is driven in'], ['3', 'Dense and hot,', 'the fuel burns']];
      for (let i = 0; i < 3; i++) {
        const cx = w * (i + 0.5), live = i === on, a = live ? 1 : 0.35, s = live ? u : 0.6;
        p.c.globalAlpha = a;
        const R = Math.min(30, w * 0.27);
        for (let j = 0; j < 8; j++) {
          const q = (j / 8) * TAU + 0.2, c = Math.cos(q), n = Math.sin(q), outer = Math.min(56, w * 0.47);
          if (i === 0) p.arrow(cx + c * outer, cy + n * outer, cx + c * (outer - (outer - R - 3) * (0.4 + 0.6 * s)), cy + n * (outer - (outer - R - 3) * (0.4 + 0.6 * s)), HEAT, 1.8, 8);
          if (i === 1) {
            p.dot(cx + c * (R + s * 24), cy + n * (R + s * 24), 3.2, HEAT, a * (1 - s * 0.7));
            const r = R * (1 - 0.55 * s);
            p.arrow(cx + c * (r + 1), cy + n * (r + 1), cx + c * (r - 9), cy + n * (r - 9), INK, 1.6, 7);
          }
        }
        if (i === 0) { p.dot(cx, cy, R, col, 0.18 * a); p.ring(cx, cy, R, INK, 3); }
        if (i === 1) { const r = R * (1 - 0.55 * s); p.dot(cx, cy, r, col, (0.2 + 0.3 * s) * a); p.ring(cx, cy, r, INK, 2); }
        if (i === 2) { p.dot(cx, cy, 9 + 46 * ease(s), '#ffcf87', a * (1 - s) * 0.9); p.dot(cx, cy, 9 + 5 * s, HEAT, a); p.dot(cx, cy, 5, '#fff', a * (1 - s)); }
        p.c.globalAlpha = 1;
        const c = live ? INK : '#8a8a8a', size = p.w < 380 ? 11 : 12;
        p.text(names[i]![0]!, cx, 158, { at: 'center', bold: true, col: c, size: 15 });
        p.text(names[i]![1]!, cx, 178, { at: 'center', col: c, size });
        p.text(names[i]![2]!, cx, 194, { at: 'center', col: c, size });
        if (i) p.head(w * i + 4, cy, 0, PALE, 10);
      }
      p.text('All of this takes about ten billionths of a second.', p.w / 2, 224, { at: 'center', size: 12, col: GREY });
    },
  },
  trade: {
    h: 330,
    alt: 'The Sun, a tokamak and laser fusion compared by temperature, density and how long the fuel is held.',
    draw(p, t) {
      const ids = ['sun-core', 'tokamak', 'icf'], short = ['Sun', 'Tokamak', 'Laser'];
      const held = { 'sun-core': [1e17, 'billions of years'], tokamak: [3, 'seconds'], icf: [1e-10, 'a tenth of a billionth of a second'] } as Record<string, [number, string]>;
      const sets: [string, number, number, (id: string) => [number, string]][] = [
        ['How hot', 2.7, 4.7, (id) => [of(id).T, fmtTemp(of(id).T)]],
        ['How hard the electrons push (atmospheres)', -1, 13, (id) => { const a = (of(id).n * of(id).T * E) / 101325; return [a, sci(a)]; }],
        ['How long it is held, roughly', -11, 19, (id) => held[id]!],
      ];
      sets.forEach(([name, lo, hi, get], k) => {
        const top = 10 + k * 110, x0 = 62, grow = ease(t / 1.2 - k * 0.3);
        p.text(name, 2, top, { bold: true });
        ids.forEach((id, i) => {
          const [v, text] = get(id), y = top + 23 + i * 25, len = clamp((Math.log10(v) - lo) / (hi - lo), 0.01) * (p.w - x0) * grow, inside = len > (p.w - x0) * 0.55;
          p.text(short[i]!, 2, y, { size: 12, col: GREY });
          p.box(x0, y - 8, len, 16, tintOf(id), 0.55);
          if (grow > 0.9) p.text(text, inside ? x0 + len - 6 : x0 + len + 6, y, { size: 12, at: inside ? 'right' : 'left' });
        });
      });
    },
  },
};

/** The curved Earth, its ionosphere, a transmitter, and a listener far beyond the horizon. */
function sky(p: Pen, t: number, fast: boolean) {
  const cx = p.w / 2, R = p.w * 0.95, ground = 186, cy = ground + R, tint = of('ionosphere').tint[1]!;
  const at = (a: number, h: number): [number, number] => [cx + Math.sin(a) * (R + h), cy - Math.cos(a) * (R + h)];
  const arc = (h: number) => Array.from({ length: 41 }, (_, i) => at(-0.62 + (i / 40) * 1.24, h));
  const { c } = p;
  c.beginPath();
  [...arc(92), ...arc(128).reverse()].forEach(([x, y]) => c.lineTo(x, y));
  c.fillStyle = tint;
  c.globalAlpha = 0.28;
  c.fill();
  c.globalAlpha = 1;
  c.beginPath();
  arc(0).forEach(([x, y]) => c.lineTo(x, y));
  c.lineTo(p.w, p.h);
  c.lineTo(0, p.h);
  c.fillStyle = '#efefef';
  c.fill();
  p.path(arc(0), INK, 1.4);
  p.text('space', 4, 10, { size: 12, col: GREY });
  const [lx, ly] = at(0.02, 110);
  p.text('ionosphere', lx, ly - 1, { at: 'center', size: 12, bold: true });
  // mast on the left, radio on the right
  const A = -0.4, B = 0.4, [ax, ay] = at(A, 0), [tx, ty] = at(A, 24), [bx, by] = at(B, 0), [rx, ry] = at(B, 12);
  p.path([[ax - 6, ay], [tx, ty], [ax + 7, ay]], INK, 1.5);
  p.text('transmitter', ax + 4, ay + 26, { at: 'center', size: 12 });
  p.box(rx - 9, ry - 6, 18, 12, '#fff', 1, INK);
  p.dot(rx - 3, ry, 3, INK);
  p.line(rx + 6, ry - 6, rx + 11, ry - 17, INK, 1.4);
  p.text('radio beyond', bx - 4, by + 24, { at: 'center', size: 12 });
  p.text('the horizon', bx - 4, by + 39, { at: 'center', size: 12 });
  const [mx, my] = at(0, 92);
  if (fast) {
    const a = Math.atan2(my - ty, mx - tx) * 1.05, l = Math.min((p.w - 18 - tx) / Math.cos(a), (ty - 8) / -Math.sin(a));
    p.wave(tx, ty, tx + Math.cos(a) * l, ty + Math.sin(a) * l, t, () => 6, BLUE, true, 15);
    p.text('FM goes out to space', 4, 30, { col: BLUE, bold: true });
    p.text('silence', rx + 4, ry - 28, { at: 'center', size: 12, col: GREY });
  } else {
    p.wave(tx, ty, mx, my + 3, t, () => 6, BLUE, false, 26);
    p.wave(mx, my + 3, rx - 4, ry - 12, t, () => 6, BLUE, true, 26);
    p.text('AM bounces off', p.w - 2, 12, { at: 'right', col: BLUE, bold: true });
    for (const k of [0, 1]) p.ring(rx, ry - 4, 14 + 9 * ((t * 0.8 + k / 2) % 1), BLUE, 1.2, [], -0.9, 0.5);
  }
}

/** A returning capsule in its shell of plasma, and a signal sent to it. */
function craft(p: Pen, t: number, f: number) {
  const o = of('reentry'), e = explain(o, f), pass = e.fate === 'passes', cx = p.w * 0.7, cy = 122, { c } = p, tint = o.tint[1]!, s = shares(e);
  // plasma: thick in front, trailing away behind
  for (let i = 5; i >= 0; i--) {
    c.beginPath();
    c.ellipse(cx + 6 + i * 2.5, cy + 4, 70 + i * 4 + 1.5 * Math.sin(t * 5 + i), 76 + i * 3 + 1.5 * Math.cos(t * 4 + i), 0, 0, TAU);
    c.fillStyle = tint;
    c.globalAlpha = 0.09;
    c.fill();
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 34; i++) {
    const a = rnd(i, 1) * TAU, r = 50 + 22 * rnd(i, 2), shake = 3 * Math.sin(t * 7 + i * 2);
    p.electron(cx + 6 + Math.cos(a) * r + shake, cy + 4 + Math.sin(a) * (r + 5), tint, 2.4);
  }
  c.beginPath();
  for (const [x, y] of [[-34, 26], [-15, -30], [15, -30], [34, 26]] as const) c.lineTo(cx + x, cy + y);
  c.quadraticCurveTo(cx, cy + 44, cx - 34, cy + 26);
  c.closePath();
  c.fillStyle = '#fff';
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 1.5;
  c.stroke();
  p.text('crew', cx, cy + 6, { at: 'center', size: 12, bold: true });
  p.text('plasma', cx, cy + 96, { at: 'center', size: 12, col: HEAT });
  // the dish
  const dx = 20, dy = 128, face = cx - 74;
  p.ring(dx - 8, dy, 20, INK, 1.8, [], -0.95, 0.95);
  p.line(dx + 1, dy + 16, dx - 6, dy + 46, INK, 1.6);
  p.line(dx - 16, dy + 46, dx + 8, dy + 46, INK, 1.6);
  p.text('ground', 2, dy + 62, { size: 12 });
  p.text(fmtFreq(f), dx + 14, 82, { col: BLUE, bold: true });
  if (pass) {
    p.wave(dx + 16, dy - 14, cx - 26, cy - 3, t, (u) => 8 * (u > 0.7 ? Math.sqrt(e.T) : 1), BLUE, true, 15);
    p.text(`${s.through} gets through`, p.w - 2, 14, { at: 'right', bold: true });
  } else {
    p.wave(dx + 16, dy - 14, face, cy - 8, t, () => 8, BLUE, true, 26);
    p.wave(face, cy + 12, dx + 16, dy + 28, t, () => 8 * Math.sqrt(e.R), BLUE, true, 26);
    p.text(`${s.back} bounces off`, p.w - 2, 14, { at: 'right', bold: true });
    p.text('no contact', cx, cy - 42, { at: 'center', size: 12, bold: true });
  }
}

// ── putting them on the page ──────────────────────────────────
const running = new Map<HTMLCanvasElement, { d: Diagram; t0: number }>();
let frame = 0;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function paint(canvas: HTMLCanvasElement, d: Diagram, t: number) {
  const w = canvas.clientWidth, h = d.h, k = Math.min(devicePixelRatio || 1, 2);
  if (!w) return;
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) {
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
  }
  const c = canvas.getContext('2d')!;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, w, h);
  d.draw(new Pen(c, w, h), t);
}
function loop(now_: number) {
  frame = 0;
  for (const [canvas, r] of running) {
    if (!canvas.isConnected) running.delete(canvas);
    else {
      const b = canvas.getBoundingClientRect();
      if (b.bottom > 0 && b.top < innerHeight) paint(canvas, r.d, calm() ? 2.3 : Math.max(0, (now_ - r.t0) / 1000));
    }
  }
  if (running.size && !calm()) frame = requestAnimationFrame(loop);
}
/** Draws a diagram on a canvas until the canvas leaves the page. Showing another one keeps the clock running. */
export function show(canvas: HTMLCanvasElement, d: Diagram, restart = true) {
  canvas.style.height = `${d.h}px`;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', d.alt);
  running.set(canvas, { d, t0: restart ? performance.now() : (running.get(canvas)?.t0 ?? performance.now()) });
  if (!frame) frame = requestAnimationFrame(loop);
}
