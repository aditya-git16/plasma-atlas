// The state of the map as the part of the address after #, so that a link can reopen the same view.
// "#tokamak" alone opens a plasma, as it always has. Everything else is optional: "#tokamak&height=field&wave=6".
import { HEIGHTS, LENSES, WAVE_RANGE, type HeightKey, type LensKey } from './physics.ts';
import { byId, GROUPS, type Group } from './zoo.ts';
import { pathById } from './paths.ts';

/** x, y, z looked at, then distance, tilt and compass angle */
export type Cam = [number, number, number, number, number, number];
export interface State {
  id: string | null;
  own: { n: number; T: number; L: number } | null;
  lens: LensKey;
  height: HeightKey;
  show: Group | null;
  flat: boolean;
  /** log₁₀ of the wave's frequency, or null when it is off */
  wave: number | null;
  path: string | null;
  tour: { id: string; step: number } | null;
  cam: Cam | null;
}
export const START: State = { id: null, own: null, lens: 'debye', height: 'debye', show: null, flat: false, wave: null, path: null, tour: null, cam: null };

const short = (x: number) => String(Number(x.toFixed(3)));
export function write(s: State): string {
  if (s.tour) return `tour=${s.tour.id}.${s.tour.step + 1}`;
  const out: string[] = [];
  if (s.id) out.push(s.id);
  if (s.own) out.push(`own=${[s.own.n, s.own.T, s.own.L].map((v) => short(Math.log10(v))).join(',')}`);
  if (s.lens !== START.lens) out.push(`lines=${s.lens}`);
  if (s.height !== START.height) out.push(`height=${s.height}`);
  if (s.show) out.push(`show=${s.show}`);
  if (s.flat) out.push('view=2d');
  if (s.wave !== null) out.push(`wave=${short(s.wave)}`);
  if (s.path) out.push(`path=${s.path}`);
  if (s.cam) out.push(`cam=${s.cam.map(short).join(',')}`);
  return out.join('&');
}

const numbers = (v: string, count: number, lo: number, hi: number): number[] | null => {
  const a = v.split(',').map(Number);
  return a.length === count && v.split(',').every((t) => t.trim() !== '') && a.every((x) => Number.isFinite(x) && x >= lo && x <= hi) ? a : null;
};
/** Reads an address. Anything unknown or out of range is ignored, since links get cut and edited. */
export function read(hash: string): State {
  const s: State = { ...START };
  let text = hash.replace(/^#/, '');
  try {
    text = decodeURIComponent(text);
  } catch {
    return s;
  }
  for (const part of text.split('&')) {
    const [k, v] = part.split('=') as [string, string | undefined];
    if (v === undefined) {
      if (byId.has(k)) s.id = k;
    } else if (k === 'own') {
      const a = numbers(v, 3, -8, 36);
      if (a) s.own = { n: 10 ** a[0]!, T: 10 ** a[1]!, L: 10 ** a[2]! };
    } else if (k === 'lines' && Object.hasOwn(LENSES, v)) s.lens = v as LensKey;
    else if (k === 'height' && Object.hasOwn(HEIGHTS, v)) s.height = v as HeightKey;
    else if (k === 'show' && Object.hasOwn(GROUPS, v)) s.show = v as Group;
    else if (k === 'view') s.flat = v === '2d';
    else if (k === 'wave') s.wave = numbers(v, 1, WAVE_RANGE[0], WAVE_RANGE[1])?.[0] ?? null;
    else if (k === 'path' && pathById.has(v)) s.path = v;
    else if (k === 'cam') s.cam = numbers(v, 6, -400, 400) as Cam | null;
    else if (k === 'tour') {
      const m = /^([a-z]+)\.(\d+)$/.exec(v);
      if (m) s.tour = { id: m[1]!, step: Number(m[2]) - 1 };
    }
  }
  if (s.id) s.own = null;
  return s;
}
