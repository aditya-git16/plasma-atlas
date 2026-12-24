// The parts of the page that come from the data. vite.config.ts writes them into index.html at build time,
// so the names, the table and the equations are there even without JavaScript or WebGL.
import katex from 'katex';
import { compute, fmtField, fmtFreq, fmtLength, fmtTemp, HEIGHTS, sci } from './physics.ts';
import { PATHS } from './paths.ts';
import { TOURS } from './tours.ts';
import { GROUPS, ZOO } from './zoo.ts';

const labels = ZOO.map(
  (s) =>
    `<button type="button" data-id="${s.id}"><span>${s.name}</span><i data-fate></i><small>${sci(s.n)} per m³, ${fmtTemp(s.T)}<br>Debye length ${fmtLength(compute(s).debye)}</small></button>`,
).join('');

const heads = ['Plasma', 'Density (m⁻³)', 'Temperature', 'Size', 'Debye length', 'Plasma frequency', 'N<sub>D</sub>', 'Collisions (s⁻¹)', 'Magnetic field'];
const rows = ZOO.map((s) => {
  const p = compute(s);
  return [s.name, sci(s.n), fmtTemp(s.T), fmtLength(s.L), fmtLength(p.debye), fmtFreq(p.fp), sci(p.nd), sci(p.nu), s.B ? fmtField(s.B) : ''];
});
const table = `<table>
<thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}</tbody>
</table>`;

const formulas = [
  ['Debye length: how far a charge can be felt before other charges hide it.', String.raw`\lambda_D = \sqrt{\frac{\varepsilon_0 T_e}{n_e e^2}}`],
  ['Plasma frequency: how fast the electrons swing back after a push.', String.raw`\omega_p = \sqrt{\frac{n_e e^2}{\varepsilon_0 m_e}}, \qquad f_p = \frac{\omega_p}{2\pi}`],
  ['Electrons in a Debye sphere: how many take part in hiding one charge.', String.raw`N_D = \tfrac{4}{3}\pi\, n_e \lambda_D^3`],
  [
    'Collision rate, in s⁻¹: first with ions (density per cm³, temperature in eV), then with neutral gas where there is any (SI units).',
    String.raw`\nu = 2.91\times10^{-6}\, \frac{Z\, n_e \ln\Lambda}{T_e^{3/2}} \;+\; n_g\, \sigma\, \bar v_e`,
  ],
  ['Size of the circle an electron or ion makes in a magnetic field B, and the pressure of the plasma compared with that of the field.', String.raw`r = \frac{\sqrt{T m}}{Z e B}, \qquad \beta = \frac{n_e (T_e + T_i/Z)}{B^2 / 2\mu_0}`],
  ['What a wave of frequency ω meets. Reflection at both faces and absorption inside follow from ε for a flat sheet as thick as the plasma.', String.raw`\varepsilon = 1 - \frac{\omega_p^2}{\omega(\omega + i\nu)}, \qquad n_c = \frac{\varepsilon_0 m_e \omega^2}{e^2}`],
]
  .map(([say, tex]) => `<p>${say}</p><div class="formula">${katex.renderToString(tex!, { displayMode: true, output: 'mathml' })}</div>`)
  .join('\n');

const options = (o: [string, string][]) => o.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
const heights = options(Object.entries(HEIGHTS).map(([k, h]) => [k, h.name]));
const groups = options([['', `All ${ZOO.length}`], ...Object.entries(GROUPS)]);
const list = (kind: string, items: { id: string; name: string }[]) => items.map((t) => `<button type="button" class="link" data-${kind}="${t.id}">${t.name}</button>`).join('');

export const fillPage = (html: string) =>
  html.replace('<!--labels-->', () => labels).replace('<!--table-->', () => table).replace('<!--formulas-->', () => formulas).replace('<!--heights-->', () => heights).replaceAll('<!--groups-->', () => groups).replace('<!--tours-->', () => list('tour', TOURS)).replace('<!--paths-->', () => list('path', PATHS));
