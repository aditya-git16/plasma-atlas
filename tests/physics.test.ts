// The map's physics, checked against the NRL Plasma Formulary table "Approximate Magnitudes in Some Typical
// Plasmas" (2016, p. 40). That table is rounded to one digit, so agreement is checked to within its rounding.
import { describe, expect, it } from 'vitest';
import { AMU, C, compute, cutoffDensity, debyeLength, debyeNumber, LENSES, plasmaOmega, fmtFreq, fmtKelvin, fmtLength, fmtTemp, gyroradius, ionised, magnetics, ME, sci, wave } from '../src/physics.ts';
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

describe('waves', () => {
  const still = (omega: number, nu = 0) => ({ omega, nu });
  it('puts the cutoff where the plasma frequency equals the wave', () => {
    for (const f of [1e6, 2.4e9, 5.6e14]) expect(plasmaOmega(cutoffDensity(f)) / (2 * Math.PI * f)).toBeCloseTo(1, 9);
    expect(cutoffDensity(1e6)).toBeCloseTo(1.24e10, -8);
  });
  it('shares out all of the power, at any setting', () => {
    for (const s of ZOO)
      for (let k = 5; k <= 18.6; k += 0.1) {
        const w = wave(10 ** k, compute(s), s.L);
        for (const x of [w.T, w.R, w.A]) expect(x).toBeGreaterThanOrEqual(0);
        expect(w.T + w.R + w.A).toBeCloseTo(1, 9);
      }
  });
  it('matches the known answer for a thin sheet: T = 1/(1 + (ωp²L/2ωc)²)', () => {
    const omega = 1e10, L = 1e-5; // far thinner than the skin depth, 3 cm
    for (const w of [1e5, 1e6, 1e7, 1e8]) {
      const x = (omega ** 2 * L) / (2 * w * C);
      expect(wave(w / (2 * Math.PI), still(omega), L).T).toBeCloseTo(1 / (1 + x * x), 3);
    }
  });
  it('matches tunnelling through a sheet with no collisions: T = 1/(1 + ((k² + κ²)/2kκ · sinh κL)²)', () => {
    const omega = 2e10, w = 1e10, L = 0.02, k = w / C, q = Math.sqrt(omega ** 2 - w ** 2) / C;
    const want = 1 / (1 + (((k * k + q * q) / (2 * k * q)) * Math.sinh(q * L)) ** 2);
    const got = wave(w / (2 * Math.PI), still(omega), L);
    expect(got.T).toBeCloseTo(want, 9);
    expect(got.A).toBeCloseTo(0, 9);
  });
  it('matches absorption in a long, thin gas: T = exp(−νωp²L/ω²c)', () => {
    const omega = 1e9, w = 1e11, nu = 1e8, L = 5e3;
    expect(wave(w / (2 * Math.PI), still(omega, nu), L).T).toBeCloseTo(Math.exp((-nu * omega ** 2 * L) / (w * w * C)), 3);
  });
});

describe('magnetic field', () => {
  it('reproduces the NRL coefficients for gyroradius and beta', () => {
    expect(gyroradius(1, ME, 1e-4) * 100).toBeCloseTo(2.38, 2); // cm, 1 eV in 1 gauss
    expect((gyroradius(1, 1.00728 * AMU, 1e-4) * 100) / 102).toBeCloseTo(1, 2);
    // NRL: β = 4.03×10⁻¹¹ nT/B² for one species, in cm⁻³, eV and gauss
    expect(magnetics(1e20, 1e4, 5, { name: 'H', A: 1, Z: 1, T: 0 }).beta / ((4.03e-11 * 1e14 * 1e4) / 5e4 ** 2)).toBeCloseTo(1, 2);
  });
});

describe('ionised share of hydrogen', () => {
  it('matches a textbook case and the equation it solves', () => {
    // half ionised near 9,600 K at an electron pressure of 20 N/m² (Carroll & Ostlie, Modern Astrophysics, sec. 8.1)
    const T = 9600 / 11604.518, ne = 20 / (T * 1.602176634e-19);
    expect(ionised(T, 2 * ne)).toBeCloseTo(0.5, 1);
    for (const K of [3000, 8000, 12000, 30000]) {
      const x = ionised(K / 11604.518, 1e20), rhs = (2.4146830e21 * K ** 1.5 * Math.exp(-157887.5 / K)) / 1e20;
      expect(x ** 2 / (1 - x) / rhs, `${K} K`).toBeCloseTo(1, 2);
    }
  });
  it('rises with temperature and falls with density', () => {
    expect(ionised(0.5, 1e20)).toBeLessThan(ionised(0.6, 1e20));
    expect(ionised(1, 1e22)).toBeLessThan(ionised(1, 1e20));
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
