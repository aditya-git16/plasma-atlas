// Plasma parameters from electron density and temperature. SI units, temperatures in eV.
// Collision formulas: NRL Plasma Formulary (2016), pp. 28 and 34. Checked against its table on p. 40.

export const E = 1.602176634e-19; // C
export const EPS0 = 8.8541878128e-12; // F/m
export const ME = 9.1093837015e-31; // kg
export const HBAR = 1.054571817e-34; // J s
export const EV_TO_K = 11604.518;
export const C = 299792458; // m/s
export const MU0 = 1.25663706212e-6; // H/m
export const AMU = 1.6605390666e-27; // kg

/**
 * Share of hydrogen that is ionised in thermal equilibrium at T (eV), with n atoms and ions together per m³:
 * the Saha equation x²/(1 − x) = (1/n) (mₑT / 2πħ²)^{3/2} e^{−13.6 eV/T}, counting the ground state only.
 */
export function ionised(T: number, n: number): number {
  const s = (((ME * T * E) / (2 * Math.PI * HBAR ** 2)) ** 1.5 * Math.exp(-13.605693 / T)) / n;
  return 2 / (1 + Math.sqrt(1 + 4 / s)); // the positive root, in a form that does not lose digits
}

export interface PlasmaInput {
  /** electron density, m⁻³ */
  n: number;
  /** electron temperature, eV */
  T: number;
  /** size of the plasma, m */
  L: number;
  /** mean ion charge */
  Z?: number;
  /** neutral gas density (m⁻³) and electron–neutral momentum-transfer cross-section (m²) */
  gas?: { n: number; sigma: number };
}

export interface PlasmaParams {
  debye: number; // m
  omega: number; // rad/s
  fp: number; // Hz
  nd: number; // electrons in a Debye sphere
  spacing: number; // mean distance between electrons, m
  lnL: number;
  lnLClamped: boolean;
  nuEi: number; // 1/s
  nuEn: number; // 1/s
  nu: number; // 1/s
  mfp: number; // m
  fermi: number; // eV
  sizeRatio: number; // L / λD
  gasRatio: number; // ωp / ν_en, Infinity without neutral gas
}

/** λD = √(ε₀T/ne²), electrons only. */
export const debyeLength = (n: number, T: number) => Math.sqrt((EPS0 * T) / (n * E));
/** ωp = √(ne²/ε₀mₑ). */
export const plasmaOmega = (n: number) => Math.sqrt((n * E * E) / (EPS0 * ME));
/** N_D = (4π/3) n λD³. */
export const debyeNumber = (n: number, T: number) => (4 / 3) * Math.PI * n * debyeLength(n, T) ** 3;

/** NRL electron–ion Coulomb logarithm. Meaningless near 1, so it is held at 2 or above. */
export function coulombLog(n: number, T: number, Z = 1): { value: number; clamped: boolean } {
  const root = Math.sqrt(n * 1e-6); // cm⁻³
  const raw = T < 10 * Z * Z ? 23 - Math.log((root * Z) / T ** 1.5) : 24 - Math.log(root / T);
  return raw < 2 ? { value: 2, clamped: true } : { value: raw, clamped: false };
}

export function compute({ n, T, L, Z = 1, gas }: PlasmaInput): PlasmaParams {
  const debye = debyeLength(n, T);
  const omega = plasmaOmega(n);
  const lnL = coulombLog(n, T, Z);
  const speed = Math.sqrt((8 * E * T) / (Math.PI * ME)); // mean thermal speed
  // NRL: ν = 2.91×10⁻⁶ nₑ lnΛ T^(-3/2) for Z = 1; nᵢZ² = nₑZ for higher charge
  const nuEi = (2.91e-6 * Z * n * 1e-6 * lnL.value) / T ** 1.5;
  const nuEn = gas ? gas.n * gas.sigma * speed : 0;
  const nu = nuEi + nuEn;
  return {
    debye,
    omega,
    fp: omega / (2 * Math.PI),
    nd: debyeNumber(n, T),
    spacing: n ** (-1 / 3),
    lnL: lnL.value,
    lnLClamped: lnL.clamped,
    nuEi,
    nuEn,
    nu,
    mfp: speed / nu,
    fermi: ((HBAR * HBAR) / (2 * ME) / E) * (3 * Math.PI * Math.PI * n) ** (2 / 3),
    sizeRatio: L / debye,
    gasRatio: nuEn ? omega / nuEn : Infinity,
  };
}

// ── magnetic field ────────────────────────────────────────────

/** The main ion. T is its temperature in eV or, for a beam, the energy it has been given. */
export interface Ion {
  name: string;
  /** mass in atomic mass units, and charge */
  A: number;
  Z: number;
  T: number;
  beam?: boolean;
}
export interface Magnetics {
  electron: number; // gyroradius, m
  ion: number; // gyroradius, m
  beta: number; // plasma pressure over magnetic pressure
}
/** Gyroradius r = √(T m / e) / (Z B), with the thermal speed √(T/m) used by the NRL formulary. */
export const gyroradius = (T: number, m: number, B: number, Z = 1) => Math.sqrt((T * m) / E) / (Z * B);
export function magnetics(n: number, T: number, B: number, ion: Ion): Magnetics {
  const beam = ion.beam ? Math.SQRT2 : 1; // a beam of energy E moves at √(2E/m)
  return {
    electron: gyroradius(T, ME, B),
    ion: gyroradius(ion.T, ion.A * AMU, B, ion.Z) * beam,
    beta: (n * E * (T + (ion.beam ? 0 : ion.T / ion.Z)) * 2 * MU0) / B ** 2,
  };
}

// ── what a wave does ──────────────────────────────────────────

export type Fate = 'passes' | 'reflects' | 'absorbed';
export interface Wave {
  /** shares of the wave's power that pass, bounce back and are absorbed; they add up to 1 */
  T: number;
  R: number;
  A: number;
  fate: Fate;
}
/** Density at which the plasma frequency equals the wave's: n_c = ε₀mₑω²/e². */
export const cutoffDensity = (f: number) => (EPS0 * ME * (2 * Math.PI * f) ** 2) / (E * E);

/**
 * How a plasma answers a wave of frequency f (Hz): the Drude medium ε = 1 − ωp²/(ω(ω + iν)). Returns ε − 1 in its
 * real and imaginary parts, kept separate because it can be as small as 10⁻²⁰, and the refractive index a + ib.
 */
export function medium(f: number, { omega, nu }: Pick<PlasmaParams, 'omega' | 'nu'>) {
  const w = 2 * Math.PI * f, x = (omega / w) ** 2, g = nu / w;
  const dr = -x / (1 + g * g), ei = (x * g) / (1 + g * g), er = 1 + dr, size = Math.hypot(er, ei);
  // written so that a tiny b is not lost
  if (er > 0) {
    const a = Math.sqrt((size + er) / 2);
    return { x, g, dr, ei, a, b: ei / (2 * a) };
  }
  const b = Math.sqrt((size - er) / 2);
  return { x, g, dr, ei, a: ei / (2 * b), b };
}

/**
 * A wave of frequency f (Hz) meets a flat, even sheet of plasma of thickness L, head on. The sheet is a Drude
 * medium, ε = 1 − ωp²/(ω(ω + iν)), and both faces reflect. Magnetic field, spectral lines, scattering and the
 * real shape are left out, so this says what the free electrons do and nothing more.
 */
export function wave(f: number, { omega, nu }: Pick<PlasmaParams, 'omega' | 'nu'>, L: number): Wave {
  const k = (2 * Math.PI * f) / C, { dr, ei, a, b } = medium(f, { omega, nu });
  // reflection at one face, r = (1 − m)/(1 + m) = −(ε − 1)/(1 + m)²
  const pr = (1 + a) ** 2 - b * b, pi = 2 * (1 + a) * b, pp = pr * pr + pi * pi;
  const rr = -(dr * pr + ei * pi) / pp, ri = -(ei * pr - dr * pi) / pp;
  const R1 = rr * rr + ri * ri, fade = Math.exp(-2 * b * k * L);
  let T: number, R: number;
  if (a * k * L > Math.PI / 2) {
    // many wavelengths thick: the ripples from the two faces average out, so powers add instead of amplitudes
    const d = 1 - (R1 * fade) ** 2;
    T = d > 1e-15 ? ((1 - R1) ** 2 * fade) / d : 0;
    R = d > 1e-15 ? R1 + ((1 - R1) ** 2 * R1 * fade * fade) / d : 1;
  } else {
    // thin: add the amplitudes. t = (1 − r²)q/(1 − r²q²), R from r(1 − q²)/(1 − r²q²), q = exp(imkL)
    const s = Math.exp(-b * k * L), c = Math.cos(a * k * L) * s, d = Math.sin(a * k * L) * s;
    const r2r = rr * rr - ri * ri, r2i = 2 * rr * ri, q2r = c * c - d * d, q2i = 2 * c * d;
    const nr = 1 - (r2r * q2r - r2i * q2i), ni = -(r2r * q2i + r2i * q2r), nn = nr * nr + ni * ni;
    T = (((1 - r2r) ** 2 + r2i * r2i) * s * s) / nn;
    R = (R1 * ((1 - q2r) ** 2 + q2i * q2i)) / nn;
  }
  T = Math.min(1, Math.max(0, T));
  R = Math.min(1 - T, Math.max(0, R));
  const A = Math.max(0, 1 - T - R);
  return { T, R, A, fate: T >= R && T >= A ? 'passes' : R >= A ? 'reflects' : 'absorbed' };
}
export const WAVE_RANGE = [5, 18.6] as const; // log₁₀ of Hz
export const WAVES: { name: string; f: number }[] = [
  { name: 'AM radio', f: 1e6 },
  { name: 'FM radio', f: 1e8 },
  { name: 'Wi-Fi', f: 2.4e9 },
  { name: 'Satellite', f: 3e10 },
  { name: 'CO₂ laser', f: C / 10.6e-6 },
  { name: 'Green laser', f: C / 532e-9 },
  { name: 'EUV', f: C / 13.5e-9 },
  { name: 'X-ray', f: 2.418e18 }, // 10 keV
];
/** What people call this part of the spectrum. */
export function band(f: number): string {
  const nm = (C / f) * 1e9;
  if (f < 3e5) return 'long-wave radio';
  if (f < 3e6) return 'AM radio';
  if (f < 3e7) return 'short-wave radio';
  if (f < 3e8) return 'FM radio and TV';
  if (f < 3e11) return 'microwaves';
  if (nm > 750) return 'infrared';
  if (nm > 380) return 'visible light';
  if (nm > 121) return 'ultraviolet';
  if (nm > 10) return 'extreme ultraviolet';
  return 'X-rays';
}

// ── what height can stand for ─────────────────────────────────

export interface HeightAxis {
  name: string;
  /** what the floor and one tick mean, in words */
  say: string;
  /** log₁₀ of the quantity; null when there is none to show */
  value: (s: PlasmaInput & { B?: number }, p: PlasmaParams) => number | null;
  format: (v: number) => string;
  floor: number;
  top: number;
  /** a value worth marking on the way up */
  mark?: number;
}
export const HEIGHTS = {
  debye: {
    name: 'Debye lengths across',
    say: 'Height is how many Debye lengths fit across. On the floor, a thing stops being a plasma.',
    value: (_, p) => Math.log10(p.sizeRatio),
    format: (v) => `${sci(v)} Debye lengths across`,
    floor: 0,
    top: 20,
  },
  pressure: {
    name: 'Electron pressure',
    say: 'Height is the pressure of the electrons alone. One atmosphere is 10⁵ Pa.',
    value: (s) => Math.log10(s.n * s.T * E),
    format: (v) => `${sci(v)} Pa from electrons`,
    floor: -13,
    top: 17,
    mark: 5,
  },
  collisions: {
    name: 'Collisions across',
    say: 'Height is how often an electron collides while crossing. Below the ring, it usually crosses without hitting anything.',
    value: (s, p) => Math.log10(s.L / p.mfp),
    format: (v) => `${sci(v)} collisions across`,
    floor: -5,
    top: 21,
    mark: 0,
  },
  field: {
    name: 'Magnetic field',
    say: 'Height is magnetic field strength. Plasmas on the floor are ones where no field is given.',
    value: (s) => (s.B ? Math.log10(s.B) : null),
    format: (v) => fmtField(v),
    floor: -11,
    top: 1,
  },
} as const satisfies Record<string, HeightAxis>;
export type HeightKey = keyof typeof HEIGHTS;

/** Every map quantity is a power law, so log₁₀q = a·log₁₀n + b·log₁₀T + c: straight lines on the map. */
export const LENSES = {
  debye: { a: -0.5, b: 0.5, c: Math.log10(debyeLength(1, 1)) },
  frequency: { a: 0.5, b: 0, c: Math.log10(plasmaOmega(1) / (2 * Math.PI)) },
  number: { a: -0.5, b: 1.5, c: Math.log10(debyeNumber(1, 1)) },
} as const;
export type LensKey = keyof typeof LENSES;

// ── formatting ────────────────────────────────────────────────

const SUP: Record<string, string> = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const sup = (k: number) => [...String(k)].map((c) => SUP[c] ?? c).join('');
const sig2 = (x: number) => String(Number(x.toPrecision(2)));

/** 2.8×10¹⁸, 10⁶, 420 */
export function sci(x: number): string {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  if (x >= 0.01 && x < 1e4) return Number(x.toPrecision(2)).toLocaleString('en-GB', { maximumFractionDigits: 3 });
  let k = Math.floor(Math.log10(x) + 1e-9);
  let m = Number((x / 10 ** k).toPrecision(2));
  if (m >= 10) {
    m = 1;
    k += 1;
  }
  return m === 1 ? `10${sup(k)}` : `${m}×10${sup(k)}`;
}

function scaled(x: number, units: [number, string][]): string {
  const last = units[units.length - 1]!;
  const [size, name] = units.find(([s]) => x >= s * 0.9995) ?? last;
  const v = x / size;
  return `${v >= 999_999 || v < 0.01 ? sci(v) : v >= 100 ? Math.round(Number(v.toPrecision(2))).toLocaleString('en-GB') : sig2(v)} ${name}`;
}

export const fmtLength = (m: number) =>
  scaled(m, [
    [9.4607e15, 'light-years'],
    [1.496e11, 'AU'],
    [1e3, 'km'],
    [1, 'm'],
    [1e-2, 'cm'],
    [1e-3, 'mm'],
    [1e-6, 'µm'],
    [1e-9, 'nm'],
    [1e-12, 'pm'],
  ]);
export const fmtFreq = (hz: number) =>
  scaled(hz, [
    [1e18, 'EHz'],
    [1e15, 'PHz'],
    [1e12, 'THz'],
    [1e9, 'GHz'],
    [1e6, 'MHz'],
    [1e3, 'kHz'],
    [1, 'Hz'],
  ]);
export const fmtField = (B: number) =>
  scaled(B, [
    [1, 'T'],
    [1e-3, 'mT'],
    [1e-6, 'µT'],
    [1e-9, 'nT'],
    [1e-12, 'pT'],
  ]);
export const fmtShare = (x: number) => (x > 0.995 && x < 1 ? '>99%' : x > 0 && x < 0.005 ? '<1%' : `${Math.round(x * 100)}%`);
export const fmtTemp = (eV: number) => (eV < 999.5 ? `${eV >= 100 ? Math.round(Number(eV.toPrecision(2))) : sig2(eV)} eV` : scaled(eV, [[1e3, 'keV']]));
export const fmtKelvin = (eV: number) => {
  const K = eV * EV_TO_K;
  return K >= 1e6 ? `${sig2(K / 1e6)} million K` : `${Number(K.toPrecision(2)).toLocaleString('en-GB')} K`;
};
