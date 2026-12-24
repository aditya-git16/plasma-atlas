// Why a wave passes, bounces or fades here: three questions with this plasma's own numbers, and the answer they lead to.
import { band, C, compute, fmtFreq, fmtLength, fmtShare, medium, sci, wave, type PlasmaInput, type Wave } from './physics.ts';

/** What decides the outcome. */
export type Cause = 'mirror' | 'metal' | 'step' | 'fast' | 'thin' | 'gassy' | 'haze' | 'lossy';
export interface Explained extends Wave {
  cause: Cause;
  /** (plasma frequency / wave frequency)², which is also density over cutoff density */
  x: number;
  /** collisions per radian of the wave, ν/ω */
  g: number;
  /** distance over which the wave's power falls to about a third (1/e), m */
  depth: number;
  /** the current the whole sheet can carry, compared with what it takes to stop the wave: (ωL/2c)|ε − 1| */
  strength: number;
  L: number;
  title: string;
  why: string;
  asks: { q: string; a: string; say: string }[];
}

const times = (r: number) => (r < 1.95 ? r.toFixed(1) : sci(r));

export function explain(o: PlasmaInput, f: number): Explained {
  const p = compute(o), w = wave(f, p, o.L), { x, g, b, dr, ei } = medium(f, p), k = (2 * Math.PI * f) / C;
  const depth = 1 / (2 * b * k), strength = (k * o.L * Math.hypot(dr, ei)) / 2, fp = fmtFreq(p.fp), many = o.L / depth;
  const hits = p.nu / f; // collisions in one cycle of the wave
  const target = p.nuEn > p.nuEi ? 'gas atoms' : 'ions';

  const cause: Cause =
    w.fate === 'reflects' ? (g >= 1 ? 'metal' : x > 1 ? 'mirror' : 'step')
    : w.fate === 'passes' ? (x < 1 ? 'fast' : g >= 1 ? 'gassy' : 'thin')
    : x < 1 ? 'haze' : 'lossy';
  const title = { passes: 'It mostly passes', reflects: 'It mostly bounces back', absorbed: 'It is mostly absorbed' }[w.fate];
  const why = {
    mirror: `The electrons swing against the wave and send out a wave of their own. Ahead, the two cancel. Backwards, the new one is what we call the reflection.`,
    metal: `Collisions stop the electrons swinging freely, but there are so many that the wave drives a strong current. The plasma acts like a sheet of metal, and metal reflects.`,
    step: `The electrons are a little too slow to stop the wave, but they slow it enough for the edge to act like a glass surface, only a much stronger one.`,
    fast: `The wave turns round before the electrons have moved far. They hardly answer, so it goes on as if through empty space.`,
    thin: `The electrons do push back, but there are too few of them across this thin plasma. Much of the wave leaks out of the far side.`,
    gassy: `There are enough electrons to stop it, but they keep hitting ${target} and never get going. The current they carry is too weak to stop the wave.`,
    haze: `The wave gets in and makes the electrons swing. Each collision with the ${target} turns a little of that swing into heat. The plasma is thick enough for this to use up most of the wave.`,
    lossy: `The wave drives the electrons, and they lose the energy at once by hitting ${target}. The wave ends up as heat.`,
  }[cause];
  const asks = [
    {
      q: 'Can the electrons keep up?',
      a: x > 1 ? 'Yes' : 'No',
      say: x > 1 ? `They can swing at ${fp}, ${times(Math.sqrt(x))} times as fast as this wave.` : `They can only swing at ${fp}. This wave is ${times(1 / Math.sqrt(x))} times faster.`,
    },
    {
      q: 'Do collisions get in the way?',
      a: g > 1 ? 'Yes' : g > 0.03 ? 'A little' : 'Hardly',
      say: hits >= 1 ? `Each electron hits ${target} about ${sci(hits)} times in one beat of the wave.` : `An electron hits something about once in ${sci(1 / hits)} beats of the wave.`,
    },
    x > 1
      ? {
          q: 'Is there enough plasma to stop it?',
          a: strength > 1.5 ? 'Yes' : strength > 0.4 ? 'Just about' : 'No',
          say:
            strength > 1.5 && many > 1 ? `The wave fades within about ${fmtLength(depth)}, and this plasma is ${fmtLength(o.L)} across.`
            : strength > 1.5 ? `It is only ${fmtLength(o.L)} across, yet its electrons carry ${sci(strength)} times the current that takes.`
            : `Across its ${fmtLength(o.L)}, the electrons carry ${strength < 0.95 ? 'only ' : ''}${strength.toFixed(strength < 0.095 ? 2 : 1)} times the current that takes.`,
        }
      : {
          q: 'Does it lose much on the way?',
          a: many > 1.5 ? 'Yes' : many > 0.3 ? 'Some' : 'Hardly',
          say: `It takes about ${fmtLength(depth)} of this plasma to use up most of the wave. There is ${fmtLength(o.L)} of it.`,
        },
  ];
  return { ...w, cause, x, g, depth, strength, L: o.L, title, why, asks };
}
export const waveName = (f: number) => `${band(f)}, ${fmtFreq(f)}`;
export const shares = (w: Wave) => ({ back: fmtShare(w.R), heat: fmtShare(w.A), through: fmtShare(w.T) });
