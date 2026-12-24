// Links, journeys, model spacing and the figure: everything about the map that needs no browser.
import { describe, expect, it } from 'vitest';
import { figureSvg } from '../src/figure.ts';
import { along, PATHS, pathById } from '../src/paths.ts';
import { compute, HEIGHTS } from '../src/physics.ts';
import { RANGE, SIZE, standApart, SX, SZ } from '../src/scene.ts';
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
    for (const bad of ['#nothing', '#height=__proto__', '#wave=1e9', '#wave=', '#own=1,2', '#own=a,b,c', '#cam=1,2,3', '#path=x', '#%E0%A4%A', '#show=constructor', '#tour=radio'])
      expect(read(bad), bad).toEqual(START);
  });
});

describe('journeys and tours', () => {
  it('pass through their stops and stay on the map', () => {
    for (const p of PATHS) {
      p.stops.forEach((q, i) => expect(along(p, i / (p.stops.length - 1)).n / q.n).toBeCloseTo(1, 6));
      for (let u = 0; u <= 1; u += 0.05) {
        const q = along(p, u);
        expect(Math.log10(q.n)).toBeGreaterThan(RANGE.n[0]);
        expect(Math.log10(q.n)).toBeLessThan(RANGE.n[1]);
        expect(Math.log10(q.T)).toBeGreaterThan(RANGE.T[0]);
        expect(Math.log10(q.T)).toBeLessThan(RANGE.T[1]);
      }
      for (const id of p.ids) expect(byId.has(id)).toBe(true);
    }
  });
  it('tours only name things that exist', () => {
    for (const s of TOURS.flatMap((t) => t.steps)) {
      if (s.id) expect(byId.has(s.id)).toBe(true);
      if (s.path) expect(pathById.has(s.path)).toBe(true);
    }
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
