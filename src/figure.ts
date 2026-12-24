// The flat map as a figure for a paper or a slide: a vector drawing made from the data, not a picture of the screen.
import { compute, fmtFreq, fmtLength, fmtTemp, LENSES, sup, type LensKey } from './physics.ts';
import type { Specimen } from './zoo.ts';

/** Your own experiment: one point, or a range when the two ends differ. */
export interface Mine {
  name: string;
  n: [number, number];
  T: [number, number];
}
export interface FigureOptions {
  plasmas: Specimen[];
  mine: Mine[];
  lens: LensKey | null;
}
const W = 960, H = 640, M = { l: 86, r: 78, t: 44, b: 66 };
export const FIGURE = { width: W, height: H };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const FONT = 'Arial, Helvetica, sans-serif';
const fmtLens: Record<LensKey, (k: number) => string> = { debye: (k) => fmtLength(10 ** k), frequency: (k) => fmtFreq(10 ** k), number: (k) => (k === 0 ? '1' : `10${sup(k)}`) };
const lensName: Record<LensKey, string> = { debye: 'Debye length', frequency: 'Plasma frequency', number: 'Electrons per Debye sphere' };

export function figureSvg({ plasmas, mine, lens }: FigureOptions): string {
  // the axes grow to hold every range shown
  const ns = [...plasmas.flatMap((s) => s.nRange), ...mine.flatMap((m) => m.n)].map(Math.log10);
  const Ts = [...plasmas.flatMap((s) => s.TRange), ...mine.flatMap((m) => m.T)].map(Math.log10);
  const N: [number, number] = [Math.floor(Math.min(...ns, 14) - 0.4), Math.ceil(Math.max(...ns, 20) + 0.4)];
  const T: [number, number] = [Math.floor((Math.min(...Ts, 0) - 0.25) * 2) / 2, Math.ceil((Math.max(...Ts, 1) + 0.25) * 2) / 2];
  const x = (n: number) => M.l + ((n - N[0]) / (N[1] - N[0])) * (W - M.l - M.r);
  const y = (t: number) => H - M.b - ((t - T[0]) / (T[1] - T[0])) * (H - M.t - M.b);
  const f = (v: number) => v.toFixed(1);
  const text = (px: number, py: number, s: string, o = '') => `<text x="${f(px)}" y="${f(py)}" ${o}>${esc(s)}</text>`;
  const out: string[] = [];

  const every = N[1] - N[0] > 16 ? 3 : N[1] - N[0] > 8 ? 2 : 1;
  for (let k = Math.ceil(N[0] / every) * every; k <= N[1]; k += every) out.push(`<path d="M${f(x(k))} ${H - M.b}V${M.t}" stroke="#e4e4e4"/>`, text(x(k), H - M.b + 20, `10${sup(k)}`, 'text-anchor="middle" fill="#444"'));
  for (let k = Math.ceil(T[0]); k <= T[1]; k++) out.push(`<path d="M${M.l} ${f(y(k))}H${W - M.r}" stroke="#e4e4e4"/>`, text(M.l - 10, y(k) + 4, fmtTemp(10 ** k), 'text-anchor="end" fill="#444"'));

  /** A straight line a·n + b·T = q across the frame; returns where it leaves at the top or right. */
  const line = (a: number, b: number, q: number, style: string): [number, number] | null => {
    const pts: [number, number][] = [];
    if (b) for (const n of N) { const t = (q - a * n) / b; if (t >= T[0] - 1e-9 && t <= T[1] + 1e-9) pts.push([n, t]); }
    if (a) for (const t of T) { const n = (q - b * t) / a; if (n >= N[0] - 1e-9 && n <= N[1] + 1e-9) pts.push([n, t]); }
    if (pts.length < 2) return null;
    pts.sort((p, r) => p[1] - r[1] || p[0] - r[0]);
    const s = pts[0]!, e = pts[pts.length - 1]!;
    out.push(`<path d="M${f(x(s[0]))} ${f(y(s[1]))}L${f(x(e[0]))} ${f(y(e[1]))}" ${style}/>`);
    return e;
  };
  if (lens) {
    const { a, b, c } = LENSES[lens], v = N.flatMap((n) => T.map((t) => a * n + b * t + c));
    const step = Math.max(lens === 'number' ? 2 : 1, Math.ceil((Math.max(...v) - Math.min(...v)) / 14));
    for (let k = Math.ceil(Math.min(...v) / step) * step; k <= Math.max(...v); k += step) {
      const e = line(a, b, k - c, 'stroke="#9a9a9a" stroke-width=".9"');
      if (!e) continue;
      if (e[1] > T[1] - 1e-6) out.push(text(x(e[0]), M.t - 7, fmtLens[lens](k), 'text-anchor="middle" font-size="11" fill="#666"'));
      else out.push(text(W - M.r + 6, y(e[1]) + 4, fmtLens[lens](k), 'font-size="11" fill="#666"'));
    }
    out.push(text(W - M.r, M.t - 24, `Grey lines: ${lensName[lens]}`, 'text-anchor="end" font-size="11" fill="#666"'));
  }
  line(LENSES.number.a, LENSES.number.b, -LENSES.number.c, 'stroke="#111" stroke-width="1.4"');
  line(-2 / 3, 1, Math.log10(compute({ n: 1, T: 1, L: 1 }).fermi), 'stroke="#111" stroke-width="1.4" stroke-dasharray="6 4"');

  // names: above, below, right or left, whichever is free first
  const taken: [number, number, number, number][] = [];
  const names: string[] = [];
  const name = (s: string, bx: [number, number, number, number], bold: boolean) => {
    const w = s.length * (bold ? 7 : 6.4) + 4, h = 14, cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2;
    const spots: [number, number][] = [[cx - w / 2, bx[1] - h - 2], [cx - w / 2, bx[3] + 2], [bx[2] + 4, cy - h / 2], [bx[0] - w - 4, cy - h / 2]];
    for (let k = 1; k < 7; k++) spots.push([cx - w / 2, bx[1] - h - 2 - 13 * k], [cx - w / 2, bx[3] + 2 + 13 * k]);
    const free = ([a, b]: [number, number]) => a > M.l && a + w < W - M.r && b > M.t && b + h < H - M.b && !taken.some((q) => a < q[2] && a + w > q[0] && b < q[3] && b + h > q[1]);
    const at = spots.find(free) ?? spots[0]!;
    if (spots.indexOf(at) > 3) out.push(`<path d="M${f(at[0] + w / 2)} ${f(at[1] < cy ? at[1] + h : at[1])}L${f(cx)} ${f(cy)}" stroke="#777" stroke-width=".8"/>`);
    taken.push([at[0], at[1], at[0] + w, at[1] + h]);
    names.push(text(at[0] + w / 2, at[1] + 11, s, `text-anchor="middle" font-size="12" ${bold ? 'font-weight="700"' : ''} stroke="#fff" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"`));
  };
  const dots: [string, number, number, boolean][] = [];
  for (const s of plasmas) {
    const a = x(Math.log10(s.nRange[0])), b = x(Math.log10(s.nRange[1])), c = y(Math.log10(s.TRange[1])), d = y(Math.log10(s.TRange[0]));
    out.push(`<ellipse cx="${f((a + b) / 2)}" cy="${f((c + d) / 2)}" rx="${f(Math.max((b - a) / 2, 6))}" ry="${f(Math.max((d - c) / 2, 6))}" fill="${s.tint[1]}" fill-opacity=".28" stroke="${s.tint[1]}" stroke-opacity=".7"/>`);
    dots.push([s.name, x(Math.log10(s.n)), y(Math.log10(s.T)), false]);
  }
  for (const m of mine) {
    const a = x(Math.log10(m.n[0])), b = x(Math.log10(m.n[1])), c = y(Math.log10(m.T[1])), d = y(Math.log10(m.T[0]));
    if (b - a > 2 || d - c > 2) out.push(`<rect x="${f(a - 1)}" y="${f(c - 1)}" width="${f(b - a + 2)}" height="${f(d - c + 2)}" fill="#111" fill-opacity=".1" stroke="#111" stroke-width="1.6"/>`);
    dots.push([m.name, (a + b) / 2, (c + d) / 2, true]);
  }
  for (const [, px, py, own] of dots) {
    out.push(own ? `<path d="M${f(px)} ${f(py - 6)}l6 6l-6 6l-6 -6z" fill="#111"/>` : `<circle cx="${f(px)}" cy="${f(py)}" r="3" fill="#111"/>`);
    taken.push([px - 6, py - 6, px + 6, py + 6]);
  }
  for (const [s, px, py, own] of [...dots].sort((a, b) => Number(b[3]) - Number(a[3]))) name(s, [px - 6, py - 7, px + 6, py + 7], own);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" font-size="12.5" fill="#111">
<title>Plasmas by electron density and temperature</title>
<rect width="${W}" height="${H}" fill="#fff"/>
<g fill="none">${out.filter((s) => s.startsWith('<path') && s.includes('#e4e4e4')).join('')}</g>
${out.filter((s) => !(s.startsWith('<path') && s.includes('#e4e4e4'))).join('\n')}
${names.join('\n')}
<rect x="${M.l}" y="${M.t}" width="${W - M.l - M.r}" height="${H - M.t - M.b}" fill="none" stroke="#111"/>
${text((M.l + W - M.r) / 2, H - M.b + 42, 'Electron density (m⁻³)', 'text-anchor="middle" font-size="14"')}
<text transform="translate(20 ${(M.t + H - M.b) / 2}) rotate(-90)" text-anchor="middle" font-size="14">Electron temperature</text>
${text(M.l, H - 8, 'Solid line: one electron per Debye sphere. Dashed: temperature equals the Fermi energy.', 'font-size="10.5" fill="#666"')}
</svg>`;
}
