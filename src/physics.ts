// Plasma parameters from electron density and temperature. SI units, temperatures in eV.
// Collision formulas: NRL Plasma Formulary (2016), pp. 28 and 34. Checked against its table on p. 40.

export const E = 1.602176634e-19; // C
export const EPS0 = 8.8541878128e-12; // F/m
export const ME = 9.1093837015e-31; // kg
export const HBAR = 1.054571817e-34; // J s
export const EV_TO_K = 11604.518;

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
export const fmtTemp = (eV: number) => (eV < 999.5 ? `${eV >= 100 ? Math.round(Number(eV.toPrecision(2))) : sig2(eV)} eV` : scaled(eV, [[1e3, 'keV']]));
export const fmtKelvin = (eV: number) => {
  const K = eV * EV_TO_K;
  return K >= 1e6 ? `${sig2(K / 1e6)} million K` : `${Number(K.toPrecision(2)).toLocaleString('en-GB')} K`;
};
