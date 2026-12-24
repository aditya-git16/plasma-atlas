// Links, journeys, model spacing and the figure: everything about the map that needs no browser.
import { describe, expect, it } from 'vitest';
import { figureSvg } from '../src/figure.ts';
import { BASICS } from '../src/basics.ts';
import { DIAGRAMS, Pen } from '../src/diagrams.ts';
import { explain } from '../src/explain.ts';
import { compute, cutoffDensity, HEIGHTS, WAVES } from '../src/physics.ts';
import { SIZE, standApart, SX, SZ } from '../src/scene.ts';
import { read, START, write, type State } from '../src/state.ts';
import { TOURS } from '../src/tours.ts';
import { byId, GROUPS, ZOO } from '../src/zoo.ts';

describe('links', () => {
  it('keeps the old short form', () => {
    expect(read('#tokamak')).toEqual({ ...START, id: 'tokamak' });
    expect(write({ ...START, id: 'appj' })).toBe('appj');
    expect(write(START)).toBe('');
  });
  it('survives a round trip', () => {
    const s: State = { ...START, own: { n: 1e18, T: 10, L: 0.01 }, lens: 'number', height: 'field', show: 'space', flat: true, wave: 9.38, cam: [1.5, 0, -2, 60, 0.9, 0.2] };
    const back = read(`#${write(s)}`);
    expect(back.own!.n / 1e18).toBeCloseTo(1, 2);
    expect({ ...back, own: null }).toEqual({ ...s, own: null });
    expect(read('#tour=radio.3').tour).toEqual({ id: 'radio', step: 2 });
  });
  it('ignores what it does not understand', () => {
    for (const bad of ['#nothing', '#height=__proto__', '#wave=1e9', '#wave=', '#own=1,2', '#own=a,b,c', '#cam=1,2,3', '#path=tokamak', '#%E0%A4%A', '#show=constructor', '#tour=radio'])
      expect(read(bad), bad).toEqual(START);
  });
});

describe('tours', () => {
  it('only name things that exist', () => {
    for (const s of TOURS.flatMap((t) => t.steps)) {
      for (const id of [...(s.id ? [s.id] : []), ...(s.look ?? [])]) expect(byId.has(id), id).toBe(true);
      expect(Object.hasOwn(DIAGRAMS, s.art), s.art).toBe(true);
    }
  });
  it('show every drawing exactly once', () => {
    expect(TOURS.flatMap((t) => t.steps.map((s) => s.art)).sort()).toEqual(Object.keys(DIAGRAMS).sort());
  });
});

describe('the basics', () => {
  /** Draws on a canvas that only remembers the words. */
  const words = (id: string, t: number, w: number) => {
    const said: string[] = [];
    const c = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (s: string) => said.push(s) : () => {}), set: () => true });
    BASICS.find((b) => b.id === id)!.art.draw(new Pen(c as CanvasRenderingContext2D, w, 236), t);
    return said.join(' ');
  };
  it('shows a plasma closer to neutral the more of it is counted', () => {
    for (const w of [300, 345]) {
      const small: number[] = [], large: number[] = [];
      for (let t = 0; t < 90; t += 0.1) {
        const [, plus, minus] = /(\d+) positive (\d+) negative/.exec(words('neutral', t, w))!.map(Number) as [number, number, number];
        const off = Math.abs(plus - minus) / Math.max(plus + minus, 1);
        if (plus + minus < 12) small.push(off);
        if (plus + minus > 90) large.push(off);
      }
      const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
      expect(mean(small), `${w} px`).toBeGreaterThan(5 * mean(large));
      expect(mean(large)).toBeLessThan(0.03);
    }
  });
});

describe('why a wave does what it does', () => {
  const all = ZOO.flatMap((s) => WAVES.map((w) => ({ s, f: w.f, e: explain(s, w.f) })));
  it('gives an explanation that agrees with the answer', () => {
    for (const { s, f, e } of all) {
      const where = `${s.id} at ${f}`;
      expect(e.R + e.T + e.A, where).toBeCloseTo(1, 6);
      expect({ mirror: 'reflects', metal: 'reflects', step: 'reflects', fast: 'passes', thin: 'passes', gassy: 'passes', haze: 'absorbed', lossy: 'absorbed' }[e.cause], where).toBe(e.fate);
      // "can the electrons keep up?" is the same question as "is it denser than the cutoff?"
      expect(e.asks[0]!.a === 'Yes', where).toBe(s.n > cutoffDensity(f));
      expect(JSON.stringify(e), where).not.toMatch(/NaN|Infinity|undefined|null/);
    }
  });
  it('never lets a wave through a plasma it says is enough to stop it', () => {
    for (const { s, f, e } of all) if (e.x > 1 && e.strength > 1.5 && e.L > 3 * e.depth) expect(e.T, `${s.id} at ${f}`).toBeLessThan(0.05);
  });
});

describe('the map', () => {
  it('stands every model clear of the others', () => {
    const at = standApart(ZOO.map((s) => ({ x: Math.log10(s.n) * SX, y: Math.log10(compute(s).sizeRatio) * 0.48, z: -Math.log10(s.T) * SZ })));
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) expect(Math.hypot(at[i]!.x - at[j]!.x, at[i]!.z - at[j]!.z), `${ZOO[i]!.id} ${ZOO[j]!.id}`).toBeGreaterThan(2.4 * SIZE);
  });
  it('keeps every height on its axis', () => {
    for (const [k, h] of Object.entries(HEIGHTS))
      for (const s of ZOO) {
        const v = h.value(s, compute(s));
        if (v === null) continue;
        expect(v, `${k} ${s.id}`).toBeGreaterThan(h.floor);
        expect(v, `${k} ${s.id}`).toBeLessThan(h.top);
      }
  });
  it('has something in every group, and an ion wherever there is a field', () => {
    for (const g of Object.keys(GROUPS)) expect(ZOO.some((s) => (s.groups as string[]).includes(g))).toBe(true);
    for (const s of ZOO) expect(!!s.B).toBe(!!s.ion);
  });
});

describe('the figure', () => {
  const mine = { name: 'A <b> & "c"', n: [1e16, 1e17] as [number, number], T: [2, 5] as [number, number] };
  it('draws every plasma, escapes names and has no broken numbers', () => {
    const svg = figureSvg({ plasmas: ZOO, mine: [mine], lens: 'debye' });
    for (const s of ZOO) expect(svg).toContain(`>${s.name}</text>`);
    expect(svg).toContain('A &lt;b&gt; &amp; &quot;c&quot;');
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
  });
  it('works with nothing but one point on it', () => {
    for (const lens of ['frequency', 'number', null] as const) expect(figureSvg({ plasmas: [], mine: [{ ...mine, n: [1e16, 1e16], T: [3, 3] }], lens })).not.toMatch(/NaN|Infinity/);
  });
});
