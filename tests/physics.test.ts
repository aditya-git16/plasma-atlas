// The map's physics, checked against the NRL Plasma Formulary table "Approximate Magnitudes in Some Typical
// Plasmas" (2016, p. 40). That table is rounded to one digit, so agreement is checked to within its rounding.
import { describe, expect, it } from 'vitest';
import { compute, debyeLength, debyeNumber, LENSES, plasmaOmega, fmtFreq, fmtKelvin, fmtLength, fmtTemp, sci } from '../src/physics.ts';
import { ZOO } from '../src/zoo.ts';

// n (cm⁻³), T (eV), ωpe (1/s), λD (cm), nλD³, ν_ei (1/s)
const NRL: [string, number, number, number, number, number, number][] = [
  ['interstellar gas', 1, 1, 6e4, 7e2, 4e8, 7e-5],
  ['gaseous nebula', 1e3, 1, 2e6, 20, 8e6, 6e-2],
  ['solar corona', 1e9, 1e2, 2e9, 2e-1, 8e6, 60],
  ['diffuse hot plasma', 1e12, 1e2, 6e10, 7e-3, 4e5, 40],
  ['gas discharge', 1e14, 1, 6e11, 7e-5, 40, 2e9],
  ['warm plasma', 1e14, 10, 6e11, 2e-4, 8e2, 1e7],
  ['hot plasma', 1e14, 1e2, 6e11, 7e-4, 4e4, 4e6],
  ['thermonuclear', 1e15, 1e4, 2e12, 2e-3, 8e6, 5e4],
  ['theta pinch', 1e16, 1e2, 6e12, 7e-5, 4e3, 3e8],
  ['dense hot', 1e18, 1e2, 6e13, 7e-6, 4e2, 2e10],
  ['laser plasma', 1e20, 1e2, 6e14, 7e-7, 40, 2e12],
];
const within = (got: number, want: number, factor: number) => {
  expect(got / want).toBeGreaterThan(1 / factor);
  expect(got / want).toBeLessThan(factor);
};

describe('plasma parameters', () => {
  it.each(NRL)('matches the NRL table: %s', (name, n, T, w, ld, nl3, nu) => {
    const p = compute({ n: n * 1e6, T, L: 1 });
    within(p.omega, w, 1.25);
    within(p.debye * 100, ld, 1.25);
    within(n * (p.debye * 100) ** 3, nl3, 1.7); // the table cubes an already rounded λD
    // Two table entries disagree with the ν_e formula printed on p. 28 of the same document:
    // "diffuse hot" prints 40 (formula: 4×10⁴) and "warm" prints 10⁷ (formula: 9×10⁷). The formula is used here.
    if (name !== 'diffuse hot plasma' && name !== 'warm plasma') within(p.nuEi, nu, 1.6);
  });

  it('reproduces the NRL coefficients for λD and N_D', () => {
    expect(debyeLength(1e6, 1)).toBeCloseTo(7.43, 1);
    expect(debyeNumber(1e6, 1) / 1.72e9).toBeCloseTo(1, 2);
    expect(plasmaOmega(1e6) / 5.64e4).toBeCloseTo(1, 2);
  });

  it('draws floor lines that agree with the full calculation', () => {
    for (const s of ZOO) {
      const at = (k: keyof typeof LENSES) => LENSES[k].a * Math.log10(s.n) + LENSES[k].b * Math.log10(s.T) + LENSES[k].c;
      const p = compute(s);
      expect(at('debye')).toBeCloseTo(Math.log10(p.debye), 6);
      expect(at('frequency')).toBeCloseTo(Math.log10(p.fp), 6);
      expect(at('number')).toBeCloseTo(Math.log10(p.nd), 6);
    }
  });

  it('formats across the whole map', () => {
    expect(sci(2.8e18)).toBe('2.8×10¹⁸');
    expect(sci(1e6)).toBe('10⁶');
    expect(sci(9.99e6)).toBe('10⁷');
    expect(fmtLength(2.3e-5)).toBe('23 µm');
    expect(fmtLength(1e-3)).toBe('1 mm');
    expect(fmtLength(1.4e-10)).toBe('140 pm');
    expect([0.1, 0.25, 1, 3, 38, 100, 1000, 11000, 1e5].map(fmtTemp)).toEqual(['0.1 eV', '0.25 eV', '1 eV', '3 eV', '38 eV', '100 eV', '1 keV', '11 keV', '100 keV']);
    expect([24e3, 98e9, 7e16].map(fmtFreq)).toEqual(['24 kHz', '98 GHz', '70 PHz']);
    expect([2e17, 1.496e11, 4, 0.0053].map(fmtLength)).toEqual(['21 light-years', '1 AU', '4 m', '5.3 mm']);
    expect(fmtKelvin(3)).toBe('35,000 K');
    expect(fmtKelvin(23000)).toBe('270 million K');
  });
});

describe('zoo data', () => {
  it('keeps each marker inside its documented range, with a source', () => {
    expect(new Set(ZOO.map((s) => s.id)).size).toBe(ZOO.length);
    for (const s of ZOO) {
      expect(s.n).toBeGreaterThanOrEqual(s.nRange[0]);
      expect(s.n).toBeLessThanOrEqual(s.nRange[1]);
      expect(s.T).toBeGreaterThanOrEqual(s.TRange[0]);
      expect(s.T).toBeLessThanOrEqual(s.TRange[1]);
      expect(s.sources.length).toBeGreaterThan(0);
      expect(compute(s).sizeRatio).toBeGreaterThan(1);
    }
  });
});
