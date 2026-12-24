// Journeys across the map: one plasma, or one machine, whose density and temperature change along the way.
// The stops are known points. Between them the line is straight on the map, which is a guide and not data.
import type { Source } from './zoo.ts';

export interface Stop {
  name: string;
  n: number;
  T: number;
  L: number;
}
export interface Path {
  id: string;
  name: string;
  say: string;
  /** models that belong to this journey and stay bright */
  ids: string[];
  stops: Stop[];
  sources: Source[];
}

export const PATHS: Path[] = [
  {
    id: 'sun',
    name: 'Sun to Earth',
    say: 'From the centre of the Sun to the wind that passes the Earth. It cools all the way to the surface, then the thin outer atmosphere is hot again.',
    ids: ['sun-core', 'corona', 'solar-wind'],
    stops: [
      { name: 'Centre of the Sun', n: 6e31, T: 1350, L: 3.5e8 },
      { name: 'Where the boiling layer begins', n: 1e29, T: 188, L: 2e8 },
      { name: 'Visible surface', n: 1e20, T: 0.55, L: 1.5e5 },
      { name: 'Chromosphere', n: 5e16, T: 0.6, L: 2e6 },
      { name: 'Transition region', n: 1e16, T: 9, L: 1e5 },
      { name: 'Corona', n: 1e15, T: 100, L: 6.96e8 },
      { name: 'Solar wind at the Earth', n: 7e6, T: 12, L: 1.496e11 },
    ],
    sources: [
      { label: 'Bahcall et al. 2001: 2.18 million K and 0.19 g/cm³ where the boiling layer begins', url: 'https://arxiv.org/abs/astro-ph/0010346' },
      { label: 'Fontenla et al. 2009, models of the surface and above; the values here are rounded', url: 'https://doi.org/10.1088/0004-637X/707/1/482' },
    ],
  },
  {
    id: 'tokamak',
    name: 'Tokamak, core to wall',
    say: 'One machine, a few metres. The core must be hotter than the Sun, and the same plasma must arrive at the wall too cool to melt it.',
    ids: ['tokamak'],
    stops: [
      { name: 'Core', n: 1.2e20, T: 23000, L: 4 },
      { name: 'Top of the edge barrier', n: 8e19, T: 4500, L: 4 },
      { name: 'Last closed surface', n: 3.9e19, T: 162, L: 0.05 },
      { name: 'Divertor, near the plate', n: 6e20, T: 2, L: 0.05 },
    ],
    sources: [
      { label: 'Howard et al. 2024, ITER core', url: 'https://arxiv.org/abs/2404.17040' },
      { label: 'ITER edge modelling: 3.9×10¹⁹ per m³ and 162 eV at the last closed surface', url: 'https://www-pub.iaea.org/MTCD/publications/PDF/csp_019c/pdf/ctp_07.pdf' },
      { label: 'Divertor density of 6×10²⁰ per m³ near 1 eV, measured in DIII-D', url: 'https://www.osti.gov/biblio/20895172' },
    ],
  },
  {
    id: 'lightning',
    name: 'Lightning cooling',
    say: 'The first 30 microseconds of a stroke. The channel widens and cools, and most of its electrons find an ion again.',
    ids: ['lightning'],
    stops: [
      { name: 'At the start', n: 1e24, T: 2.59, L: 0.01 },
      { name: 'After 30 microseconds', n: 1.5e23, T: 1.38, L: 0.03 },
    ],
    sources: [{ label: 'Orville 1968, part III: 30,000 to 16,000 K, 10¹⁸ to 1.5×10¹⁷ per cm³', url: 'https://doi.org/10.1175/1520-0469(1968)025%3C0852:AHSTRS%3E2.0.CO;2' }],
  },
];
export const pathById = new Map(PATHS.map((p) => [p.id, p]));

/** The point a fraction u (0 to 1) of the way along: equal time for each leg, straight in logarithms. */
export function along(p: Path, u: number): Stop & { leg: number } {
  const x = Math.min(Math.max(u, 0), 1) * (p.stops.length - 1);
  const leg = Math.min(Math.floor(x), p.stops.length - 2), k = x - leg;
  const a = p.stops[leg]!, b = p.stops[leg + 1]!;
  const mix = (c: number, d: number) => 10 ** (Math.log10(c) * (1 - k) + Math.log10(d) * k);
  return { name: (k < 0.5 ? a : b).name, n: mix(a.n, b.n), T: mix(a.T, b.T), L: mix(a.L, b.L), leg };
}
