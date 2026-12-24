// The numbers beside the map, for a chosen plasma or for one the reader makes up.
import { band, compute, fmtField, fmtFreq, fmtKelvin, fmtLength, fmtShare, fmtTemp, magnetics, sci, wave, type Magnetics, type PlasmaInput, type PlasmaParams } from './physics.ts';
import { ZOO, type Specimen } from './zoo.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function ratio(now: number, then: number): string {
  const r = now / then;
  if (r > 0.95 && r < 1.05) return 'same';
  return r >= 1 ? `×${sci(r)}` : `÷${sci(1 / r)}`;
}

function numbers(p: PlasmaParams, prev: { name: string; p: PlasmaParams } | null): string {
  const rows: [string, string, string, string][] = [
    ['Debye length', fmtLength(p.debye), 'beyond this, a charge is hidden by its neighbours', prev ? ratio(p.debye, prev.p.debye) : ''],
    ['Plasma frequency', fmtFreq(p.fp), 'how fast electrons swing back when pushed', prev ? ratio(p.fp, prev.p.fp) : ''],
    ['Electrons in a Debye sphere', sci(p.nd), 'how many share the work of hiding a charge', prev ? ratio(p.nd, prev.p.nd) : ''],
    ['Collisions per electron', `${sci(p.nu)} /s`, p.nuEn > p.nuEi ? 'mostly with neutral gas' : 'mostly with ions', prev ? ratio(p.nu, prev.p.nu) : ''],
  ];
  return `
    ${prev ? `<p class="versus">Right column: compared with ${esc(prev.name)}</p>` : ''}
    <dl class="nums">${rows.map(([k, v, why, r]) => `<div><dt>${k}<small>${why}</small></dt><dd>${v}</dd>${prev ? `<dd class="ratio">${r}</dd>` : ''}</div>`).join('')}</dl>`;
}

function ladder(p: PlasmaParams, L: number, tint: string, m: Magnetics | null = null): string {
  const rows: [string, number, boolean][] = [
    ['Between electrons', p.spacing, false],
    ['Debye length', p.debye, true],
    ['Between collisions', p.mfp, false],
    ...(m ? ([['Electron orbit', m.electron, false], ['Ion orbit', m.ion, false]] as [string, number, boolean][]) : []),
    ['Whole plasma', L, false],
  ];
  const logs = rows.map((r) => Math.log10(r[1]));
  const lo = Math.min(...logs), span = Math.max(Math.max(...logs) - lo, 1);
  const free = p.mfp > L;
  return `
    <h3>${m ? 'Six' : 'Four'} lengths, on one log scale</h3>
    <div class="ladder">${rows
      .map(([k, v, on], i) => `<span>${k}</span><span class="track"><i style="left:${(((logs[i]! - lo) / span) * 100).toFixed(1)}%;${on ? `background:${tint};border-color:${tint}` : ''}"></i></span><span>${fmtLength(v)}</span>`)
      .join('')}</div>
    <p class="note">${
      free
        ? 'An electron crosses the whole plasma without colliding: it is collisionless.'
        : `An electron collides about ${sci(L / p.mfp)} times over the width of the plasma: it is collisional.`
    }</p>`;
}

function field(s: Specimen, m: Magnetics): string {
  const e = s.L / m.electron, i = s.L / m.ion;
  const holds =
    e > 3 && i > 3 ? 'The field holds both electrons and ions: they circle many times within the plasma.'
    : e > 3 ? 'The field holds the electrons but not the ions, whose circles are about as wide as the plasma or wider.'
    : 'The field is too weak to hold either.';
  const beta = m.beta > 3 ? 'The plasma pushes the field around.' : m.beta < 0.3 ? 'The field is in charge.' : 'Plasma and field push about equally hard.';
  return `
    <h3>Magnetic field</h3>
    <dl class="nums">
      <div><dt>Field<small>${s.ion!.beam ? `${esc(s.ion!.name)} beam of ${fmtTemp(s.ion!.T)}` : `${esc(s.ion!.name)}s at ${fmtTemp(s.ion!.T)}`}</small></dt><dd>${fmtField(s.B!)}</dd></div>
      <div><dt>Plasma pressure over field pressure<small>called beta</small></dt><dd>${sci(m.beta)}</dd></div>
    </dl>
    <p class="note">${holds} ${beta} ${s.fieldNote ? esc(s.fieldNote) : ''}</p>`;
}

/** What the wave that is switched on does here. */
export function waveNote(o: PlasmaInput, f: number | null): string {
  if (f === null) return '';
  const w = wave(f, compute(o), o.L);
  const word = { passes: 'mostly passes', reflects: 'mostly bounces off', absorbed: 'is mostly absorbed' }[w.fate];
  return `<p class="wave">A ${fmtFreq(f)} wave (${band(f)}) ${word}: ${fmtShare(w.T)} through, ${fmtShare(w.R)} back, ${fmtShare(w.A)} absorbed.</p>`;
}

function tests(p: PlasmaParams, hasGas: boolean, own: boolean): string {
  const grade = (x: number) => (x < 1 ? 'no' : x < 10 ? 'just' : 'yes');
  const word = { yes: 'Yes', just: 'Barely', no: 'No' };
  const rows: [string, string, string][] = [
    ['Is it wider than its Debye length?', grade(p.sizeRatio), `${sci(p.sizeRatio)} fit across`],
    ['Do many electrons share a Debye sphere?', grade(p.nd), sci(p.nd)],
    ['Does it oscillate faster than it hits gas?', grade(p.gasRatio), Number.isFinite(p.gasRatio) ? `ω<sub>p</sub>/ν = ${sci(p.gasRatio)}` : own || !hasGas ? 'no neutral gas counted' : ''],
  ];
  let after = '';
  if (p.gasRatio < 1) after = 'Gas collisions stop it oscillating. It still hides charges, so jets like this are called plasmas anyway.';
  else if (p.nd < 1) after = 'With less than one electron per Debye sphere, the formulas for shielding no longer mean much here.';
  return `
    <h3>Does it behave like a plasma?</h3>
    <ul class="tests">${rows.map(([q, g, v]) => `<li><span>${q}</span><b class="${g}">${word[g as keyof typeof word]}</b><small>${v}</small></li>`).join('')}</ul>
    ${after ? `<p class="note">${after}</p>` : ''}`;
}

const BASIS = { measured: 'Measured', predicted: 'Predicted', estimate: 'Estimated' };

export function specimenPanel(s: Specimen, prev: Specimen | null, f: number | null): string {
  const p = compute(s);
  const m = s.B && s.ion ? magnetics(s.n, s.T, s.B, s.ion) : null;
  const i = ZOO.indexOf(s);
  const back = ZOO[(i - 1 + ZOO.length) % ZOO.length]!, next = ZOO[(i + 1) % ZOO.length]!;
  return `
    <h2 tabindex="-1">${esc(s.name)}</h2>
    <p>${esc(s.what)}</p>
    <dl class="given">
      <div><dt>Density</dt><dd>${sci(s.n)} per m³</dd></div>
      <div><dt>Electrons at</dt><dd>${fmtTemp(s.T)}<small>${fmtKelvin(s.T)}</small></dd></div>
      <div><dt>Size</dt><dd>${fmtLength(s.L)}<small>${esc(s.sizeOf)}</small></dd></div>
    </dl>
    <p>${esc(s.why)}</p>
    <div data-wave-note>${waveNote(s, f)}</div>
    ${numbers(p, prev ? { name: prev.name, p: compute(prev) } : null)}
    ${ladder(p, s.L, s.tint[1], m)}
    ${m ? field(s, m) : ''}
    ${tests(p, !!s.gas, false)}
    ${s.T < p.fermi ? '<p class="note">These electrons are quantum: classical formulas fail here.</p>' : ''}
    <h3>Where the numbers come from</h3>
    <p class="note">${BASIS[s.basis]}. Range ${sci(s.nRange[0])} to ${sci(s.nRange[1])} per m³, ${fmtTemp(s.TRange[0])} to ${fmtTemp(s.TRange[1])}. ${s.note ? esc(s.note) : ''}</p>
    <ul class="src">${s.sources.map((c) => `<li><a href="${esc(c.url)}">${esc(c.label)}</a></li>`).join('')}</ul>
    <h3>Colour</h3>
    <p class="note">${esc(s.colour)}</p>
    <p><button type="button" class="link" data-act="tweak">Change its numbers</button></p>
    <nav class="step" aria-label="Other plasmas"><button type="button" class="link" data-go="${back.id}">${esc(back.name)}</button><button type="button" class="link" data-go="${next.id}">${esc(next.name)}</button></nav>`;
}

const slider = (id: string, label: string, min: number, max: number, v: number, text: string) => `
  <label for="own-${id}"><span>${label}</span><output id="own-${id}-out">${text}</output></label>
  <input id="own-${id}" type="range" data-own="${id}" min="${min}" max="${max}" step="0.05" value="${v.toFixed(2)}" />`;

export type Own = PlasmaInput & { from: Specimen | null };

export function ownPanel(o: Own): string {
  return `
    <h2 tabindex="-1">${o.from ? `${esc(o.from.name)}, changed` : 'Your own plasma'}</h2>
    <p>Move the sliders, or click another spot on the floor.</p>
    <div class="own">
      ${slider('n', 'Density', 2, 33, Math.log10(o.n), '')}
      ${slider('T', 'Electron temperature', -1.5, 5, Math.log10(o.T), '')}
      ${slider('L', 'Size', -6, 23, Math.log10(o.L), '')}
    </div>
    <p class="keep"><label for="own-name">Name</label><input id="own-name" type="text" maxlength="40" value="${esc(o.from ? `${o.from.name}, changed` : 'My plasma')}" /><button type="button" class="link" data-act="keep">Add to figure</button></p>
    <div data-live></div>`;
}
export function ownLive(o: Own, f: number | null): string {
  const p = compute(o);
  const dist = (s: Specimen) => Math.hypot(Math.log10(s.n / o.n), 2 * Math.log10(s.T / o.T));
  const near = [...ZOO].sort((a, b) => dist(a) - dist(b))[0]!;
  return `
    ${waveNote(o, f)}
    ${numbers(p, o.from ? { name: `the original ${o.from.name.toLowerCase()}`, p: compute(o.from) } : null)}
    ${ladder(p, o.L, '#111')}
    ${tests(p, !!o.gas, true)}
    <p class="note">${o.gas ? 'Neutral gas is kept the same as in the original.' : ''} ${o.T < p.fermi ? 'These electrons are quantum: classical formulas fail here.' : ''}</p>
    <p>Nearest on the map: <button type="button" class="link" data-go="${near.id}">${esc(near.name)}</button></p>`;
}
export const ownText = (o: Own) => ({ n: `${sci(o.n)} per m³`, T: `${fmtTemp(o.T)}, ${fmtKelvin(o.T)}`, L: fmtLength(o.L) });
