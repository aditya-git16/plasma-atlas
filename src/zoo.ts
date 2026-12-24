// The fifteen plasmas on the map. n is electron density (m⁻³), T electron temperature (eV), L size (m).
// nRange/TRange are what the coloured pool on the floor covers. Every marker is one typical point, not a constant.
import type { PlasmaInput } from './physics.ts';

export interface Source {
  label: string;
  url: string;
}
export interface Specimen extends PlasmaInput {
  id: string;
  name: string;
  what: string;
  /** why it sits where it does on the map */
  why: string;
  /** what the drawn colour means */
  colour: string;
  /** what L measures */
  sizeOf: string;
  nRange: [number, number];
  TRange: [number, number];
  basis: 'measured' | 'predicted' | 'estimate';
  /** how the coordinates were obtained, when not read straight from the source */
  note?: string;
  /** outer, middle and core tint of the glow */
  tint: [string, string, string];
  sources: Source[];
}

const NRL: Source = { label: 'NRL Plasma Formulary, p. 40', url: 'https://www.nrl.navy.mil/ppd/content/nrl-plasma-formulary' };

export const ZOO: Specimen[] = [
  {
    id: 'solar-wind',
    name: 'Solar wind',
    what: 'Plasma streaming off the Sun, measured here as it passes the Earth.',
    why: 'Only a few electrons in a sugar cube of space. An electron can cross from the Sun to the Earth and hardly collide with anything.',
    colour: 'Far too thin to see. Drawn in grey.',
    sizeOf: 'Sun to Earth',
    n: 7e6, T: 12, L: 1.496e11,
    nRange: [3e6, 2e7], TRange: [7, 20],
    basis: 'measured',
    tint: ['#c9c9c9', '#8d8d8d', '#f2c14e'],
    sources: [
      { label: 'Wilson et al. 2018, temperatures near 1 AU', url: 'https://arxiv.org/abs/1802.08585' },
      { label: 'Electron densities at 1 AU, table', url: 'https://arxiv.org/abs/2107.08125' },
    ],
  },
  {
    id: 'nebula',
    name: 'Orion Nebula',
    what: 'A cloud of hydrogen lit and ionised by a handful of very hot young stars.',
    why: 'Thinner than the vacuum in almost any laboratory, yet so large that it is one of the clearest plasmas on the map: size makes up for density.',
    colour: 'Pink from hydrogen, blue-green from oxygen near the stars. The eye sees it mostly as grey-green.',
    sizeOf: 'width of the nebula',
    n: 3e9, T: 0.78, L: 2e17,
    nRange: [5e8, 1e10], TRange: [0.7, 0.95],
    basis: 'measured',
    tint: ['#f7a8c4', '#e8588c', '#3fbfae'],
    sources: [
      { label: 'O’Dell et al. 2017, Huygens region', url: 'https://arxiv.org/abs/1610.06595' },
      NRL,
    ],
  },
  {
    id: 'aurora',
    name: 'Aurora',
    what: 'Electrons falling along the Earth’s magnetic field hit the upper atmosphere and make it glow.',
    why: 'The coldest plasma here. Its electrons are a few times hotter than room temperature, but there is so little air at 110 km that they stay free.',
    colour: 'True colours: green (557.7 nm) and, higher up, red (630 nm), both from oxygen atoms.',
    sizeOf: 'height of the curtain',
    n: 2e11, T: 0.1, L: 1e5, gas: { n: 2e18, sigma: 1e-19 },
    nRange: [1.5e10, 1e12], TRange: [0.04, 0.5],
    basis: 'estimate',
    note: 'The marker is a middle value for the auroral E region. The range spans quiet night to strong precipitation.',
    tint: ['#c0476f', '#3fbf6b', '#a6f0a0'],
    sources: [
      { label: 'NRL Plasma Formulary, p. 42, ionospheric parameters', url: 'https://www.nrl.navy.mil/ppd/content/nrl-plasma-formulary' },
      { label: 'AFRL Handbook of Geophysics, ch. 9', url: 'https://www.ngdc.noaa.gov/stp/space-weather/online-publications/miscellaneous/afrl_publications/handbook_1985/Chptr09.pdf' },
    ],
  },
  {
    id: 'corona',
    name: 'Solar corona',
    what: 'The Sun’s outer atmosphere, visible to the eye only during a total eclipse.',
    why: 'Hundreds of times hotter than the Sun’s surface, and so thin that the heat hardly weighs anything.',
    colour: 'Really pearl white. Drawn in pale gold so that it shows on a white page.',
    sizeOf: 'one solar radius',
    n: 1e15, T: 100, L: 6.96e8,
    nRange: [1e14, 1e16], TRange: [86, 260],
    basis: 'measured',
    tint: ['#efd9a6', '#e2b75c', '#fff0c4'],
    sources: [NRL, { label: 'NASA Imagine: the corona', url: 'https://imagine.gsfc.nasa.gov/science/questions/corona.html' }],
  },
  {
    id: 'flame',
    name: 'Candle flame',
    what: 'Burning fuel makes a few ions as a by-product of its chemistry.',
    why: 'The border case. It shields charges like a plasma, but its electrons hit gas molecules long before they can oscillate, so it mostly behaves as hot gas.',
    colour: 'True colours, but not plasma light: blue from CH and C₂ molecules, yellow from glowing soot.',
    sizeOf: 'width of the flame',
    n: 1e16, T: 0.2, L: 0.01, gas: { n: 3.3e24, sigma: 1e-19 },
    nRange: [1e15, 1e18], TRange: [0.15, 0.3],
    basis: 'measured',
    note: 'Density is for hydrocarbon–air flames in general. Temperature is taken as the flame temperature, about 2,300 K.',
    tint: ['#ffb02e', '#ff8a1f', '#fff1b8'],
    sources: [{ label: 'Aithal 2018, charged species in combustion', url: 'https://onlinelibrary.wiley.com/doi/10.1155/2018/9047698' }],
  },
  {
    id: 'neon',
    name: 'Neon sign',
    what: 'A small current through a glass tube of neon at about a hundredth of an atmosphere.',
    why: 'Electrons at 35,000 K in a tube you can touch. There are so few of them, and they are so light, that they barely warm the gas.',
    colour: 'True colour: orange-red, from neon atoms.',
    sizeOf: 'inside of the tube',
    n: 2e16, T: 3, L: 0.012, gas: { n: 3.2e23, sigma: 2e-20 },
    nRange: [2e14, 1e17], TRange: [2, 7.5],
    basis: 'estimate',
    note: 'Scaled up from probe measurements at 1 mA in a 3 cm tube (2.2×10¹⁴ m⁻³, 7 eV) to the 20 mA and 12 mm of a sign, since density follows current per area.',
    tint: ['#ff7a45', '#ff3d12', '#ffc79a'],
    sources: [{ label: 'PK-4 neon discharge parameters', url: 'https://arxiv.org/abs/1911.05591' }],
  },
  {
    id: 'icp',
    name: 'Chip etcher',
    what: 'An inductively coupled plasma (ICP). A radio-frequency coil heats low-pressure gas above a silicon wafer.',
    why: 'Dense enough to etch quickly, thin enough that ions reach the wafer without being knocked off course.',
    colour: 'Pink-violet, as in argon. Real etch gases shift the colour.',
    sizeOf: 'width of the chamber',
    n: 5e17, T: 3.5, L: 0.25, gas: { n: 3.2e20, sigma: 7e-20 },
    nRange: [1e16, 1e18], TRange: [3, 6],
    basis: 'measured',
    note: 'The range is from the GEC reference reactor. The marker is a typical point inside it.',
    tint: ['#c98bf0', '#b04fe0', '#ffc4f0'],
    sources: [{ label: 'Miller et al. 1995, GEC reference cell ICP', url: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4887237/' }],
  },
  {
    id: 'hall',
    name: 'Hall thruster',
    what: 'A spacecraft engine. Electrons trapped by a magnetic field ionise xenon, and an electric field throws the ions out.',
    why: 'The magnetic field holds electrons long enough to heat them to tens of electronvolts, hotter than any other plasma here at its density.',
    colour: 'Close to true: the pale blue of xenon ions.',
    sizeOf: 'width of the ring channel',
    n: 2.8e18, T: 25, L: 0.025, gas: { n: 1e19, sigma: 2e-19 },
    nRange: [5e17, 4e18], TRange: [10, 32],
    basis: 'measured',
    note: 'Peak values inside two laboratory thrusters. The neutral density is an estimate.',
    tint: ['#7fc4ff', '#2f8df0', '#e0f4ff'],
    sources: [
      { label: 'Haas 2001, probe maps inside the P5 thruster', url: 'https://pepl.engin.umich.edu/pdf/2001_haas_thesis.pdf' },
      { label: 'Smirnov et al., 100 W cylindrical thruster', url: 'https://collaborate.princeton.edu/en/publications/plasma-measurements-in-a-100-w-cylindrical-hall-thruster/' },
    ],
  },
  {
    id: 'appj',
    name: 'Cold plasma jet',
    what: 'An atmospheric-pressure plasma jet (APPJ): helium pushed through short high-voltage pulses, cool enough to touch.',
    why: 'Electrons at 12,000 K inside gas near room temperature. Each pulse ends before they can pass their heat on.',
    colour: 'Close to true: violet, mostly from nitrogen in the surrounding air.',
    sizeOf: 'width of the jet',
    n: 2e19, T: 1, L: 0.002, gas: { n: 2.4e25, sigma: 6e-20 },
    nRange: [1e19, 1e20], TRange: [0.1, 2],
    basis: 'measured',
    note: 'Peak values during the pulse, by laser scattering.',
    tint: ['#a78bff', '#7b4dff', '#f0d4ff'],
    sources: [
      { label: 'Hübner et al. 2015, helium jet on a surface', url: 'https://doi.org/10.1088/0963-0252/24/5/054005' },
      { label: 'Queen’s University Belfast, helium jet plume', url: 'https://meetings-archive.aps.org/gec/2013/dt2/7' },
    ],
  },
  {
    id: 'arc',
    name: 'Welding arc',
    what: 'About 100 amperes through argon at atmospheric pressure, from a tungsten tip to the metal.',
    why: 'Collisions are so frequent that electrons and gas share one temperature, about 20,000 K. That is why it melts steel and a neon sign does not.',
    colour: 'Close to true: blue-white.',
    sizeOf: 'length of the arc',
    n: 5e22, T: 1.7, L: 0.005, gas: { n: 2.7e23, sigma: 3e-20 },
    nRange: [1e22, 2e23], TRange: [0.9, 2.1],
    basis: 'measured',
    tint: ['#8fb4ff', '#4f7dff', '#cddcff'],
    sources: [
      { label: 'Goehlich et al. 1991, Thomson scattering on an argon arc', url: 'https://doi.org/10.1088/0741-3335/33/1/002' },
    ],
  },
  {
    id: 'lightning',
    name: 'Lightning',
    what: 'A return stroke: tens of thousands of amperes through a channel about as thick as a finger.',
    why: 'Air is ionised almost completely within microseconds. The channel has no time to expand, so its density stays close to that of air.',
    colour: 'Close to true: blue-white with violet from nitrogen.',
    sizeOf: 'width of the channel',
    n: 1e24, T: 2.1, L: 0.01,
    nRange: [1e23, 4.3e24], TRange: [1.5, 3.4],
    basis: 'measured',
    note: 'Highest near the peak of the stroke, then falling as the channel cools and widens.',
    tint: ['#a096ff', '#5b4bff', '#e6e8ff'],
    sources: [
      { label: 'Uman et al. 1964, a stroke near peak temperature', url: 'https://scilit.com/publications/4e0a9524348a99d265dd164da576a571' },
      { label: 'Spectroscopy of simulated lightning', url: 'https://link.springer.com/article/10.1038/srep33906' },
    ],
  },
  {
    id: 'euv',
    name: 'EUV tin droplet',
    what: 'A laser hits a tin droplet 26 µm wide. The plasma shines at 13.5 nm, the light that prints the newest chips.',
    why: 'Tin must lose about ten electrons to emit at 13.5 nm. That fixes the temperature near 30–40 eV.',
    colour: 'Its useful light is extreme ultraviolet, invisible to us. Drawn in violet.',
    sizeOf: 'width of the emitting region',
    n: 3.6e24, T: 38, L: 2e-4, Z: 12,
    nRange: [3e24, 8e24], TRange: [25, 40],
    basis: 'measured',
    tint: ['#b06bff', '#8a2be2', '#fff0ff'],
    sources: [{ label: 'Tomita et al. 2017, Scientific Reports 7, 12328', url: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5624956/' }],
  },
  {
    id: 'tokamak',
    name: 'Tokamak core',
    what: 'Fusion plasma held in a ring by magnetic fields. These numbers are for ITER, which is still being built.',
    why: 'About 270 million K, but 200,000 times thinner than air. Magnetic fields can only hold so much pressure, so it has to be thin.',
    colour: 'The core is transparent and shines in X-rays. Only the cooler edge glows pink, as drawn.',
    sizeOf: 'width of the plasma ring',
    n: 1.2e20, T: 23000, L: 4,
    nRange: [1e19, 2e20], TRange: [1000, 25000],
    basis: 'predicted',
    note: 'A simulation of ITER’s planned operation. The range covers tokamaks running today.',
    tint: ['#ff9ac2', '#ff4f93', '#e9d5ff'],
    sources: [{ label: 'Howard et al. 2024, ITER profile prediction', url: 'https://arxiv.org/abs/2404.17040' }],
  },
  {
    id: 'sun-core',
    name: 'Centre of the Sun',
    what: 'Gravity squeezes hydrogen to 150 times the density of water, and it fuses, slowly.',
    why: 'Cooler than a fusion reactor. The Sun makes up for it with density, size and billions of years.',
    colour: 'Shines in X-rays that never escape directly. Drawn in gold.',
    sizeOf: 'width of the fusing core',
    n: 6e31, T: 1350, L: 3.5e8,
    nRange: [3e31, 7e31], TRange: [1000, 1400],
    basis: 'estimate',
    note: 'Density worked out from 150 g/cm³ with about a third of the mass in hydrogen, the rest helium. At 15.7 million K the electrons are only 2–3 times above the quantum limit, so classical formulas are approximate.',
    tint: ['#ffc23d', '#ff9500', '#fff3c0'],
    sources: [
      { label: 'NASA, facts about the Sun', url: 'https://svs.gsfc.nasa.gov/vis/a000000/a004600/a004668/MM_FATS_Infographic_w_NASA_ID.pdf' },
      { label: 'NASA Sun lithograph', url: 'https://www.nasa.gov/wp-content/uploads/2009/12/sun_lithograph.pdf' },
    ],
  },
  {
    id: 'icf',
    name: 'Laser fusion hot spot',
    what: 'Inertial confinement fusion (ICF) at the National Ignition Facility: 192 lasers crush a fuel capsule until its centre ignites.',
    why: 'Nothing holds it. It has to burn in about a tenth of a nanosecond, before it flies apart, so it needs enormous density.',
    colour: 'Shines in X-rays. Drawn in blue-violet, with the lasers in blue.',
    sizeOf: 'width of the hot spot',
    n: 1.6e31, T: 11000, L: 1e-4,
    nRange: [6e30, 3e31], TRange: [4900, 13000],
    basis: 'estimate',
    note: 'Shot N210808. Density worked out from the reported 569 Gbar and 11 keV, using P = 2nT.',
    tint: ['#8a7dff', '#4a3aff', '#ffffff'],
    sources: [
      { label: 'Hot-spot radius and temperature, Plasma 7 (2024) 10', url: 'https://doi.org/10.3390/plasma7010010' },
      { label: 'Hot-spot pressure, Phys. Plasmas 31, 010702 (2024)', url: 'https://pubs.aip.org/aip/pop/article/31/1/010702/2932646/Effects-of-alpha-ion-stopping-on-ignition-and' },
    ],
  },
];

export const byId = new Map(ZOO.map((s) => [s.id, s]));
