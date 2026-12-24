// Connects the map, the panel, the trays and the buttons in index.html.
import './style.css';
import { createMap, waveColour, type PlasmaMap } from './scene.ts';
import { ownLive, ownPanel, ownText, specimenPanel, tourPanel, wavesPanel, whyText, whyTitle, type Own } from './panel.ts';
import { BASICS } from './basics.ts';
import { DIAGRAMS, show, slab, sweep, type Diagram } from './diagrams.ts';
import { explain } from './explain.ts';
import { byId, ZOO, type Group, type Specimen } from './zoo.ts';
import { band, compute, fmtFreq, fmtLength, fmtTemp, HEIGHTS, sci, wave, WAVES, type Fate, type HeightKey, type LensKey } from './physics.ts';
import { TOURS, tourById, type Tour } from './tours.ts';
import { read, START, write, type State } from './state.ts';
import { FIGURE, figureSvg, type Mine } from './figure.ts';

const root = document.querySelector<HTMLElement>('[data-plasma]')!;
const $ = <T extends HTMLElement>(s: string, from: ParentNode = root) => from.querySelector<T>(s)!;
const $$ = (s: string) => root.querySelectorAll<HTMLElement>(s);
const panel = $('[data-panel]'), body = $('[data-body]'), foot = $('[data-foot]');
type Mode = 'wave' | 'tour';

let map: PlasmaMap | null = null;
const state: State = { ...START };
let chosen: Specimen | null = null;
let last: Specimen | null = null;
let own: Own | null = null;
let mode: Mode | null = null;
let tour: { tour: Tour; step: number } | null = null;

// ── the address ───────────────────────────────────────────────
let later = 0;
function remember() {
  clearTimeout(later);
  // browsers limit how often the address may change, and a slider changes it constantly
  later = window.setTimeout(() => {
    const h = write({ ...state, cam: null });
    history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
  }, 200);
}
const frequency = () => (state.wave === null ? null : 10 ** state.wave);

// ── the panel ─────────────────────────────────────────────────
function cover() {
  const side = innerWidth > 760, open = !panel.hidden;
  map?.setCover({ w: open && side ? panel.offsetWidth : 0, h: open && !side ? panel.offsetHeight : open && mode === 'wave' ? foot.offsetHeight * 0.75 : 0 });
}
/** The drawings in the general explanation of waves. The rest belong to steps of the tours. */
const at = (id: string, f: number, words: string) => slab(byId.get(id)!, f, byId.get(id)!.tint[1], waveColour(f), words);
const ART: Record<string, Diagram> = {
  ...DIAGRAMS,
  slow: at('ionosphere', 1e6, 'AM radio meets the ionosphere'),
  fast: at('ionosphere', 1e8, 'FM radio meets the ionosphere'),
  hot: at('nebula', 1e6, 'AM radio meets the Orion Nebula'),
  thin: at('neon', 1e6, 'AM radio meets a neon tube'),
};
/** Explains what the wave does to the plasma in the panel, if there are both. */
let swept: { at(x: number, w: number): number } | null = null;
function explainWave() {
  const box = body.querySelector<HTMLElement>('[data-why]'), o = chosen ?? own, f = frequency();
  if (!box) return;
  box.hidden = f === null || !o;
  if (f === null || !o) return;
  const e = explain(o, f), tint = chosen?.tint[1] ?? own?.from?.tint[1] ?? '#444', s = sweep(o, f, tint);
  $('[data-why-wave]', box).textContent = whyTitle(f);
  $('[data-why-text]', box).innerHTML = whyText(e);
  show($<HTMLCanvasElement>('[data-art=slab]', box), slab(o, f, tint, waveColour(f)), false);
  show($<HTMLCanvasElement>('[data-art=sweep]', box), s, false);
  swept = s;
}
function open(html: string) {
  body.innerHTML = html;
  panel.hidden = false;
  panel.scrollTop = 0;
  root.dataset.side = mode === 'tour' ? 'tour' : 'plain';
  body.querySelectorAll<HTMLCanvasElement>('canvas[data-art]').forEach((c) => {
    const d = ART[c.dataset.art!];
    if (d) show(c, d);
  });
  root.dataset.open = '';
  body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
}
function shut() {
  panel.hidden = true;
  delete root.dataset.open;
}
function select(id: string | null) {
  const s = id ? byId.get(id) : undefined;
  if (!s) return close();
  if (tour) setMode(null);
  if (s === chosen && !panel.hidden) return;
  if (state.show && !s.groups.includes(state.show)) setShow(null);
  if (chosen && chosen !== s) last = chosen;
  chosen = s;
  own = state.own = null;
  state.id = s.id;
  open(specimenPanel(s, last === s ? null : last));
  explainWave();
  cover();
  map?.select(s.id);
  remember();
}
function close() {
  if (mode === 'tour') return setMode(null);
  if (panel.hidden && !chosen) return;
  if (chosen) last = chosen;
  chosen = own = null;
  state.id = state.own = null;
  shut();
  cover();
  map?.clear();
  remember();
}
function live() {
  if (!own) return;
  const text = ownText(own);
  for (const k of ['n', 'T', 'L'] as const) {
    $(`#own-${k}-out`, body).textContent = text[k];
    const input = $<HTMLInputElement>(`#own-${k}`, body);
    input.value = Math.log10(own[k]).toFixed(2);
    input.setAttribute('aria-valuetext', text[k]);
  }
  $('[data-live]', body).innerHTML = ownLive(own);
  explainWave();
}
function make(o: Own) {
  const fresh = !own;
  if (tour) setMode(null);
  if (chosen) last = chosen;
  chosen = null;
  own = o;
  state.id = null;
  state.own = { n: o.n, T: o.T, L: o.L };
  if (fresh) open(ownPanel(o));
  live();
  cover();
  map?.setProbe(o, fresh);
  remember();
}

body.addEventListener('click', (e) => {
  const t = e.target as HTMLElement, b = t.closest<HTMLElement>('button');
  if (t.dataset.art === 'sweep' && swept) setWave(swept.at((e as MouseEvent).offsetX, t.clientWidth));
  else if (b?.dataset.tour) goTour(tourById.get(b.dataset.tour)!, 0);
  else if (b?.dataset.tourStep) turn(Number(b.dataset.tourStep));
  else if (b?.dataset.go) select(b.dataset.go);
  else if (b?.dataset.act === 'tweak' && chosen) make({ n: chosen.n, T: chosen.T, L: chosen.L, Z: chosen.Z, gas: chosen.gas, from: chosen });
  else if (b?.dataset.act === 'keep' && own) {
    addMine({ name: $<HTMLInputElement>('#own-name', body).value.trim() || 'My plasma', n: [own.n, own.n], T: [own.T, own.T] });
    openFigure();
  }
});
body.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  const k = t.dataset.own as 'n' | 'T' | 'L' | undefined;
  if (!k || !own) return;
  own[k] = 10 ** Number(t.value);
  state.own = { n: own.n, T: own.T, L: own.L };
  live();
  map?.setProbe(own, false);
  remember();
});
$('[data-close]').addEventListener('click', close);

// ── the bar ───────────────────────────────────────────────────
const lensSelect = $<HTMLSelectElement>('[data-lens]'), heightSelect = $<HTMLSelectElement>('[data-height]'), showSelect = $<HTMLSelectElement>('[data-show]');
function setLens(k: LensKey) {
  lensSelect.value = state.lens = k;
  map?.setLens(k);
  remember();
}
function setHeight(k: HeightKey) {
  const moved = state.height !== k;
  heightSelect.value = state.height = k;
  heightSelect.title = HEIGHTS[k].say;
  for (const s of ZOO) {
    const v = HEIGHTS[k].value(s, compute(s)), extra = $(`[data-id="${s.id}"] small`);
    extra.innerHTML = `${sci(s.n)} per m³, ${fmtTemp(s.T)}<br>${k === 'debye' ? `Debye length ${fmtLength(compute(s).debye)}` : v === null ? 'no field given' : HEIGHTS[k].format(10 ** v)}`;
  }
  if (moved) map?.setHeight(k);
  remember();
}
function setShow(g: Group | null) {
  if (state.show === g) return;
  state.show = g;
  showSelect.value = g ?? '';
  root.toggleAttribute('data-part', g !== null);
  if (g && chosen && !chosen.groups.includes(g)) close();
  map?.setShown(g ? new Set(ZOO.filter((s) => s.groups.includes(g)).map((s) => s.id)) : null);
  tally();
  remember();
}
function setFlat(on: boolean) {
  if (state.flat === on) return;
  state.flat = on;
  $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === '2d') === on)));
  root.toggleAttribute('data-flat', on);
  map?.setFlat(on);
  remember();
}
lensSelect.addEventListener('change', () => setLens(lensSelect.value as LensKey));
heightSelect.addEventListener('change', () => setHeight(heightSelect.value as HeightKey));
showSelect.addEventListener('change', () => setShow((showSelect.value || null) as Group | null));
$$('[data-view]').forEach((b) => b.addEventListener('click', () => setFlat(b.dataset.view === '2d')));
$$('[data-zoom]').forEach((b) => b.addEventListener('click', () => map?.zoom(Number(b.dataset.zoom))));
$('[data-home]').addEventListener('click', () => {
  if (tour) setMode(null);
  setShow(null);
  if (panel.hidden) map?.clear();
  else close();
});
const linkButton = $('[data-link]');
linkButton.addEventListener('click', async () => {
  const cam = map && !chosen && !tour ? map.getCam() : null;
  const url = `${location.origin}${location.pathname}#${write({ ...state, cam })}`;
  try {
    await navigator.clipboard.writeText(url);
    linkButton.textContent = 'Copied';
  } catch {
    location.hash = write({ ...state, cam }); // no clipboard: at least put it in the address bar
    linkButton.textContent = 'In address bar';
  }
  setTimeout(() => (linkButton.textContent = 'Copy link'), 1800);
});

// ── the wave has a tray above the bar, the tours use the panel ─
function setMode(m: Mode | null) {
  if (mode === m) return;
  if (mode === 'wave') setWave(null);
  if (mode === 'tour') endTour();
  mode = m;
  $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $$('[data-tray]').forEach((t) => (t.hidden = t.dataset.tray !== m));
  root.toggleAttribute('data-busy', m === 'wave');
  if (m === 'wave') setWave(state.wave ?? 6);
  if (m === 'tour') open(tourPanel(null, 0));
  cover();
  map?.refit();
}
$$('[data-mode]').forEach((b) =>
  b.addEventListener('click', () => {
    const m = b.dataset.mode as Mode, next = mode === m ? null : m;
    if (m === 'tour' && mode !== 'tour') close();
    setMode(next);
  }),
);

const waveInput = $<HTMLInputElement>('#wave'), SIGN: Record<Fate, string> = { passes: '→', reflects: '↩', absorbed: '×' };
$('[data-wave-picks]').innerHTML = WAVES.map((w) => `<button type="button" class="link" data-f="${Math.log10(w.f).toFixed(3)}">${w.name}</button>`).join('');
$('[data-wave-picks]').addEventListener('click', (e) => {
  const f = (e.target as HTMLElement).dataset.f;
  if (f) setWave(Number(f));
});
waveInput.addEventListener('input', () => setWave(Number(waveInput.value)));
function setWave(k: number | null) {
  state.wave = k;
  const f = frequency();
  map?.setWave(f);
  if (f !== null && k !== null) {
    waveInput.value = String(k);
    $('[data-wave-out]').textContent = `${fmtFreq(f)}, ${fmtLength(299792458 / f)} long: ${band(f)}`;
    waveInput.setAttribute('aria-valuetext', `${fmtFreq(f)}, ${band(f)}`);
    waveInput.style.accentColor = waveColour(f);
    $$('[data-f]').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.f) - k) < 0.011)));
  }
  tally();
  explainWave();
  remember();
}
/** Marks every name with what the wave does there, and counts them. */
function tally() {
  const f = frequency(), count: Record<Fate, number> = { passes: 0, reflects: 0, absorbed: 0 };
  let changed = false;
  for (const s of ZOO) {
    const tag = $(`[data-id="${s.id}"] [data-fate]`);
    const fate = f === null ? null : wave(f, compute(s), s.L).fate, text = fate ? SIGN[fate] : '';
    if (fate && (!state.show || s.groups.includes(state.show))) count[fate]++;
    if (tag.textContent !== text) {
      tag.textContent = text;
      tag.title = fate ?? '';
      changed = true;
    }
  }
  if (changed) map?.measure();
  $('[data-wave-tally]').innerHTML = `→ passes <b>${count.passes}</b> &nbsp; ↩ reflects <b>${count.reflects}</b> &nbsp; × is absorbed by <b>${count.absorbed}</b>`;
}

$('[data-theory]').addEventListener('click', () => {
  close();
  open(wavesPanel);
  cover();
  map?.refit();
});

function goTour(t: Tour, step: number) {
  const n = Math.min(Math.max(step, 0), t.steps.length - 1), s = t.steps[n]!;
  setMode('tour');
  own = state.own = null;
  tour = { tour: t, step: n };
  state.tour = { id: t.id, step: n };
  chosen = null; // so that changing the wave or the filter does not touch the last step's plasma
  setLens(s.lens ?? 'debye');
  setHeight(s.height ?? 'debye');
  setShow(s.show ?? null);
  setWave(s.f ? Math.log10(s.f) : null);
  map?.setFocus(s.look ?? null);
  open(tourPanel(t, n));
  cover();
  if (s.id) map?.select(s.id);
  else map?.clear();
  remember();
}
function endTour() {
  shut();
  if (tour) {
    tour = state.tour = null;
    setWave(null);
    setLens('debye');
    setHeight('debye');
    setShow(null);
    map?.setFocus(null);
  }
  cover();
  map?.clear();
  remember();
}
const turn = (by: number) => {
  if (!tour) return;
  if (tour.step + by >= tour.tour.steps.length) setMode(null);
  else goTour(tour.tour, tour.step + by);
};
document.addEventListener('keydown', (e) => {
  if (dialog.open || (e.target as HTMLElement).closest('input, select')) return;
  if (e.key === 'Escape') {
    if (!panel.hidden) close();
    else setMode(null);
  } else if (tour && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    turn(e.key === 'ArrowRight' ? 1 : -1);
  }
});

// ── the figure ────────────────────────────────────────────────
const dialog = document.querySelector<HTMLDialogElement>('[data-dialog]')!;
const mineBox = $('[data-mine]', dialog), figShow = $<HTMLSelectElement>('[data-fig-show]', dialog), figLens = $<HTMLSelectElement>('[data-fig-lens]', dialog), add = $('[data-add]', dialog);
const STORE = 'plasma-zoo-figure', MAX = 5;
let mine: Mine[] = [];
const good = (m: Mine) => typeof m?.name === 'string' && [m.n, m.T].every((r) => Array.isArray(r) && r.length === 2 && r.every((v) => Number.isFinite(v) && v > 0) && r[0]! <= r[1]!) && m.n[1] < 1e42 && m.n[0] > 1e-6 && m.T[1] < 1e10 && m.T[0] > 1e-9;
try {
  const kept: unknown = JSON.parse(localStorage.getItem(STORE) ?? '[]');
  if (Array.isArray(kept)) mine = (kept as Mine[]).filter(good).slice(0, MAX);
} catch { /* private browsing, or an old format: start empty */ }
function addMine(m: Mine) {
  mine = [...mine, m].slice(-MAX);
}
const COLUMNS = [['name', 'Name'], ['n0', 'Density from (m⁻³)'], ['n1', 'to'], ['T0', 'Temperature from (eV)'], ['T1', 'to']] as const;
function rows() {
  mineBox.replaceChildren(
    ...mine.map((m, i) => {
      const f = document.createElement('fieldset');
      const values = { name: m.name, n0: m.n[0], n1: m.n[1], T0: m.T[0], T1: m.T[1] };
      for (const [k, text] of COLUMNS) {
        const l = document.createElement('label'), input = document.createElement('input');
        const v = Number(values[k]);
        input.value = k === 'name' ? m.name : v >= 1e4 || v < 0.01 ? Number(v.toPrecision(3)).toExponential().replace('+', '') : String(Number(v.toPrecision(3)));
        input.dataset.k = k;
        input.dataset.i = String(i);
        l.append(text, input);
        f.append(l);
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'link';
      b.textContent = 'Remove';
      b.addEventListener('click', () => {
        mine.splice(i, 1);
        rows();
        draw();
      });
      f.append(b);
      return f;
    }),
  );
  add.hidden = mine.length >= MAX;
}
const figure = () => {
  const g = figShow.value;
  return figureSvg({ plasmas: g === 'none' ? [] : g ? ZOO.filter((s) => s.groups.includes(g as Group)) : ZOO, mine, lens: (figLens.value || null) as LensKey | null });
};
function draw() {
  $('[data-preview]', dialog).innerHTML = figure();
  try {
    localStorage.setItem(STORE, JSON.stringify(mine));
  } catch { /* storage is off: the figure still works */ }
}
mineBox.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement, i = Number(t.dataset.i);
  const read_ = (k: string) => mineBox.querySelector<HTMLInputElement>(`[data-i="${i}"][data-k="${k}"]`)!;
  const next: Mine = { name: read_('name').value.slice(0, 40), n: [Number(read_('n0').value), Number(read_('n1').value)], T: [Number(read_('T0').value), Number(read_('T1').value)] };
  const ok = good(next);
  t.setAttribute('aria-invalid', String(!ok));
  if (!ok) return;
  mineBox.querySelectorAll(`[data-i="${i}"]`).forEach((x) => x.removeAttribute('aria-invalid'));
  mine[i] = next;
  draw();
});
add.addEventListener('click', () => {
  addMine({ name: 'My plasma', n: [1e16, 1e17], T: [2, 5] });
  rows();
  draw();
});
function openFigure() {
  figShow.value = state.show ?? '';
  figLens.value = state.lens;
  rows();
  draw();
  dialog.showModal();
}
$('[data-figure]').addEventListener('click', openFigure);
$('[data-dialog-close]', dialog).addEventListener('click', () => dialog.close());
for (const s of [figShow, figLens]) s.addEventListener('change', draw);
function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
dialog.querySelectorAll<HTMLElement>('[data-save]').forEach((b) =>
  b.addEventListener('click', async () => {
    const svg = new Blob([figure()], { type: 'image/svg+xml' });
    if (b.dataset.save === 'svg') return save(svg, 'plasma-map.svg');
    const url = URL.createObjectURL(svg), img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas'), scale = 4; // 3,840 px wide: 550 dots per inch across a 7-inch page
    c.width = FIGURE.width * scale;
    c.height = FIGURE.height * scale;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    c.toBlob((p) => p && save(p, 'plasma-map.png'));
  }),
);

// ── the basics below the map ──────────────────────────────────
for (const b of BASICS) show(document.querySelector<HTMLCanvasElement>(`[data-basic="${b.id}"]`)!, b.art);
const glide = (el: Element) => el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
// handled here so that following it does not reset the map, as a new address would
document.querySelector('[data-basics]')!.addEventListener('click', (e) => {
  e.preventDefault();
  glide(document.querySelector('#basics')!);
});
document.querySelector('[data-start-tour]')!.addEventListener('click', (e) => {
  e.preventDefault();
  goTour(TOURS[0]!, 0);
  glide(document.body);
});

// ── start ─────────────────────────────────────────────────────
try {
  map = createMap(root, $<HTMLCanvasElement>('[data-canvas]'), {
    onSelect: select,
    onProbe: (n, T) => make(own ? { ...own, n, T } : { n, T, L: 0.01, from: null }),
  });
} catch (err) {
  console.error(err);
  $('[data-fail]').hidden = false;
  root.dataset.failed = '';
}
setHeight('debye');
let pinned = 0; // until when a linked camera must not be moved by the layout settling
/** Sets everything up as a link describes it. */
function restore() {
  const s = read(location.hash);
  if (s.tour) {
    const t = tourById.get(s.tour.id) ?? TOURS[0]!;
    return goTour(t, s.tour.step);
  }
  setMode(null);
  setLens(s.lens);
  setHeight(s.height);
  setShow(s.show);
  setFlat(s.flat);
  if (s.wave !== null) {
    state.wave = s.wave;
    setMode('wave');
  }
  if (s.id) select(s.id);
  else if (s.own) make({ ...s.own, from: null });
  else close();
  if (s.cam) {
    map?.setCam(s.cam);
    pinned = performance.now() + 1000;
  }
}
// links such as #tokamak open that plasma, so an article can point straight at one
window.addEventListener('hashchange', restore);
new ResizeObserver(() => {
  cover();
  if (performance.now() > pinned) map?.refit();
}).observe(foot);
// after the map has measured itself, which would otherwise undo a linked camera
requestAnimationFrame(() => requestAnimationFrame(restore));
