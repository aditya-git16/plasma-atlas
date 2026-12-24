// Connects the map, the panel and the buttons in index.html.
import './style.css';
import { createMap, type PlasmaMap } from './scene.ts';
import { ownLive, ownPanel, ownText, specimenPanel, type Own } from './panel.ts';
import { byId, type Specimen } from './zoo.ts';
import type { LensKey } from './physics.ts';

const root = document.querySelector<HTMLElement>('[data-plasma]')!;
const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
const panel = $('[data-panel]');
const body = $('[data-body]');
let map: PlasmaMap | null = null;
let chosen: Specimen | null = null;
let last: Specimen | null = null;
let own: Own | null = null;

const cover = () => ({ w: panel.offsetWidth, h: panel.offsetHeight });
const remember = (id: string | null) => history.replaceState(null, '', id ? `#${id}` : location.pathname + location.search);

function open(html: string, focus: boolean) {
  body.innerHTML = html;
  panel.hidden = false;
  panel.scrollTop = 0;
  root.dataset.open = '';
  if (focus) body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
}
function select(id: string | null) {
  const s = id ? byId.get(id) : undefined;
  if (!s) return close();
  if (s === chosen) return;
  if (chosen) last = chosen;
  chosen = s;
  own = null;
  open(specimenPanel(s, last === s ? null : last), true);
  map?.select(s.id, cover());
  remember(s.id);
}
function close() {
  if (panel.hidden) return;
  if (chosen) last = chosen;
  chosen = own = null;
  panel.hidden = true;
  delete root.dataset.open;
  map?.clear();
  remember(null);
}
function live() {
  if (!own) return;
  const text = ownText(own);
  for (const k of ['n', 'T', 'L'] as const) {
    body.querySelector(`#own-${k}-out`)!.textContent = text[k];
    const input = body.querySelector<HTMLInputElement>(`#own-${k}`)!;
    input.value = Math.log10(own[k]).toFixed(2);
    input.setAttribute('aria-valuetext', text[k]);
  }
  body.querySelector('[data-live]')!.innerHTML = ownLive(own);
}
function make(o: Own) {
  const fresh = !own;
  if (chosen) last = chosen;
  chosen = null;
  own = o;
  if (fresh) open(ownPanel(o), true);
  live();
  map?.setProbe(o, cover(), fresh);
  remember(null);
}

body.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (b?.dataset.go) select(b.dataset.go);
  else if (b?.dataset.act === 'tweak' && chosen) make({ n: chosen.n, T: chosen.T, L: chosen.L, Z: chosen.Z, gas: chosen.gas, from: chosen });
});
body.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  const k = t.dataset.own as 'n' | 'T' | 'L' | undefined;
  if (!k || !own) return;
  own[k] = 10 ** Number(t.value);
  live();
  map?.setProbe(own, cover(), false);
});
$('[data-close]').addEventListener('click', close);
root.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') close();
});
const press = (sel: string, on: HTMLElement) => root.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', String(b === on)));
root.querySelectorAll<HTMLElement>('[data-lens]').forEach((b) =>
  b.addEventListener('click', () => {
    press('[data-lens]', b);
    map?.setLens(b.dataset.lens as LensKey);
  }),
);
root.querySelectorAll<HTMLElement>('[data-view]').forEach((b) =>
  b.addEventListener('click', () => {
    press('[data-view]', b);
    root.toggleAttribute('data-flat', b.dataset.view === '2d');
    map?.setFlat(b.dataset.view === '2d');
  }),
);
root.querySelectorAll<HTMLElement>('[data-zoom]').forEach((b) => b.addEventListener('click', () => map?.zoom(Number(b.dataset.zoom))));
$('[data-home]').addEventListener('click', () => {
  if (panel.hidden) map?.clear();
  else close();
});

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
const fromHash = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  if (byId.has(id)) select(id);
};
// links such as #tokamak open that plasma, so an article can point straight at one
window.addEventListener('hashchange', fromHash);
requestAnimationFrame(fromHash);
