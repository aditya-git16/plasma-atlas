// The 3D map. Right = denser, back = hotter, up = whatever height stands for: Debye lengths across, unless changed.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { C, compute, cutoffDensity, fmtFreq, fmtLength, fmtTemp, HEIGHTS, LENSES, sci, sup, wave, type HeightAxis, type HeightKey, type LensKey } from './physics.ts';
import { along, type Path } from './paths.ts';
import type { Cam } from './state.ts';
import { ZOO, type Specimen } from './zoo.ts';
import { buildSpecimen, type Model } from './specimens.ts';
import { noiseTexture, type Shared } from './volume.ts';

export const RANGE = { n: [2, 33], T: [-1.5, 4.7] } as const; // log₁₀ of m⁻³ and eV
export const SX = 1.95, SZ = 6.2, SIZE = 1.32;
/** world height of the top of whichever axis is in use, and how far apart two models must stand */
const TALL = 9.6, APART = 2.45 * SIZE;
const MID = (RANGE.n[0] + RANGE.n[1]) / 2;
const wx = (logn: number) => (logn - MID) * SX;
const wz = (logT: number) => -(logT - 1.6) * SZ;
const X0 = wx(RANGE.n[0]), X1 = wx(RANGE.n[1]), ZF = wz(RANGE.T[0]), ZB = wz(RANGE.T[1]);
const DEG = Math.PI / 180;

export interface MapEvents {
  onSelect: (id: string | null) => void;
  onProbe: (n: number, T: number) => void;
}
interface Item {
  s: Specimen;
  model: Model;
  root: THREE.Group;
  /** the exact spot on the map */
  x: number;
  z: number;
  /** where the model stands: the same spot, or a little aside if another model is in the way */
  mx: number;
  mz: number;
  tx: number; // where it is moving to
  tz: number;
  y: number; // height now, and where it is going
  goal: number;
  stem: THREE.LineSegments;
  ticks: THREE.LineSegments;
  ring: THREE.LineLoop;
  mark: number | null; // height of the marked value
  stemMat: THREE.LineBasicMaterial;
  pool: THREE.ShaderMaterial;
  dot: THREE.MeshBasicMaterial;
  beam: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  fate: { t: number; r: number };
  fade: number;
  shown: boolean;
  label: HTMLElement;
  size: { w: number; h: number };
  lead: number; // px its name is raised above its usual place
  slot: number; // which place its name is in
  off: { x: number; y: number; vx: number; vy: number } | null; // where its name is drawn, measured from the model
}
interface View {
  target: THREE.Vector3;
  r: number;
  phi: number;
  theta: number;
  flat: number;
  ox: number;
  oy: number;
}
const LENS_FMT: Record<LensKey, (k: number) => string> = {
  debye: (k) => fmtLength(10 ** k),
  frequency: (k) => fmtFreq(10 ** k),
  number: (k) => (k === 0 ? '1' : `10${sup(k)}`),
};
const LENS_NAME: Record<LensKey, string> = { debye: 'Debye length', frequency: 'plasma frequency', number: 'electrons per Debye sphere' };
const LENS_TITLE: Record<LensKey, string> = { debye: 'Debye length', frequency: 'Plasma frequency', number: 'Electrons per Debye sphere' };
/** Height of each model's top, where its name sits, if it is not about 1. */
const TOP: Record<string, number> = { flame: 0.86, neon: 0.72, icp: 0.96, corona: 0.95, nebula: 0.95, icf: 0.75, 'solar-wind': 0.85, tokamak: 0.9 };
/** Where else a name can go, in model sizes right and up from the middle, when the place above is taken. */
const SPOTS: [number, number][] = [[0, -1.02], [0.8, 0], [-0.8, 0], [0.7, -0.7], [-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]];
const LENS_STEP: Record<LensKey, number> = { debye: 1, frequency: 1, number: 2 };

/** From the usual angle, a step back moves a model this far up the screen, and a step up this far. */
const BACK = 0.6, UP = 0.8;
/**
 * Moves models that would overlap apart, as little as possible, both on the flat map and as seen from the usual
 * angle, where y is height. Their dots stay where the numbers put them.
 */
export function standApart(at: { x: number; y: number; z: number }[], gap = APART): { x: number; z: number }[] {
  const p = at.map((a) => ({ ...a }));
  const seen = gap * 0.9; // a slight overlap at an angle is harmless
  for (let step = 0; step < 600; step++) {
    let moved = false;
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++) {
        const a = p[i]!, b = p[j]!;
        const dx = b.x - a.x || 1e-3, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < gap - 1e-3) {
          const push = (gap - d) / 2 / d;
          a.x -= dx * push; a.z -= dz * push;
          b.x += dx * push; b.z += dz * push;
          moved = true;
          continue;
        }
        const v = dz * BACK - (b.y - a.y) * UP, e = Math.hypot(dx, v);
        if (e < seen - 1e-3) {
          const push = (seen - e) / 2 / Math.max(e, 0.05);
          a.x -= dx * push; a.z -= v * push * BACK;
          b.x += dx * push; b.z += v * push * BACK;
          moved = true;
        }
      }
    if (!moved) break;
  }
  return p.map(({ x, z }) => ({ x, z }));
}

/** Radio in blue, infrared in dark red, visible light in its own colour, everything shorter in violet. */
export function waveColour(f: number): string {
  const nm = (C / f) * 1e9;
  if (nm > 1e6) return '#3b82e6';
  if (nm > 700) return '#9c1c1c';
  if (nm < 400) return '#6a1fa8';
  const stops: [number, number, number, number][] = [[400, 95, 20, 190], [450, 30, 60, 230], [490, 0, 150, 190], [530, 20, 160, 40], [580, 200, 160, 0], [620, 230, 90, 0], [700, 190, 10, 10]];
  const i = Math.max(1, stops.findIndex((q) => nm <= q[0]));
  const a = stops[i - 1]!, b = stops[i]!, k = (nm - a[0]) / (b[0] - a[0]);
  return `rgb(${[1, 2, 3].map((c) => Math.round(a[c]! + (b[c]! - a[c]!) * k)).join(',')})`;
}

export function createMap(root: HTMLElement, canvas: HTMLCanvasElement, events: MapEvents) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // colours are used exactly as written: no lighting model, no tone mapping
  THREE.ColorManagement.enabled = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0xffffff, 1);
  renderer.autoClear = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.8, 900);
  const shared: Shared = {
    uTime: { value: still ? 1.3 : 0 },
    uNoise: { value: noiseTexture() },
    uDepth: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uNear: { value: camera.near },
    uFar: { value: camera.far },
    uPx: { value: 1.2 },
  };
  const depthRT = new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  shared.uDepth.value = depthRT.depthTexture;

  // ── floor ───────────────────────────────────────────────────
  let lens: LensKey = 'debye';
  const L0 = LENSES[lens];
  const floorU = { uLens: { value: new THREE.Vector3(L0.a, L0.b, L0.c) }, uStep: { value: 1 }, uTime: shared.uTime, uWave: { value: 0 }, uCut: { value: 0 }, uWCol: { value: new THREE.Color('#3b82e6') } };
  const floorGeo = new THREE.PlaneGeometry(X1 - X0, ZF - ZB).rotateX(-Math.PI / 2).translate((X0 + X1) / 2, 0, (ZF + ZB) / 2);
  const f = (x: number) => x.toFixed(5);
  const floor = new THREE.Mesh(
    floorGeo,
    new THREE.ShaderMaterial({
      uniforms: floorU,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `varying vec2 vW; void main() { vW = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLens, uWCol; uniform float uStep, uTime, uWave, uCut; varying vec2 vW;
        float line(float v, float px) { float w = fwidth(v); float d = abs(fract(v - .5) - .5) / max(w, 1e-6); return smoothstep(px + .6, px - .4, d) * smoothstep(.45, .12, w); }
        void main() {
          float n = vW.x / ${f(SX)} + ${f(MID)}, T = -vW.y / ${f(SZ)} + 1.6;
          float a = max(line(n / 3., .5), line(T, .5)) * .11;
          float q = (uLens.x * n + uLens.y * T + uLens.z) / uStep;
          a = max(a, line(q, .55) * .42);
          // region where fewer than one electron fits in a Debye sphere, and where electrons turn quantum
          float nd = ${f(LENSES.number.a)} * n + ${f(LENSES.number.b)} * T + ${f(LENSES.number.c)};
          float ef = ${f(Math.log10(compute({ n: 1, T: 1, L: 1 }).fermi))} + .66667 * n;
          float h1 = line((vW.x + vW.y) * 1.4, .4), h2 = line((vW.x - vW.y) * 1.4, .4);
          float e1 = fwidth(nd), e2 = fwidth(ef - T);
          a = max(a, h1 * smoothstep(e1, 0., nd) * .17);
          a = max(a, h2 * smoothstep(0., e2, ef - T) * .17);
          a = max(a, smoothstep(1.4, .4, abs(nd) / e1) * .75);
          a = max(a, smoothstep(1.4, .4, abs(ef - T) / e2) * .75);
          gl_FragColor = vec4(vec3(.05), a);
          // Dotted wave fronts drift in from the thin side. In a thick plasma the wave stretches as the density nears
          // the cutoff, k = sqrt(1 - n / nc), and goes no further. The phase is that k added up along the way.
          float s = (vW.x - uCut) / ${f(SX)};
          if (uWave > .01 && s < 0.) {
            float u = sqrt(max(1. - pow(10., s), 1e-4)), gap = 1.7;
            float phase = (s < -3. ? s + .26653 : .868589 * (u - .5 * log((1. + u) / (1. - u)))) * ${f(SX)} / gap - uTime * .32;
            float row = floor(phase + .5), across = vW.y / .62 + .5 * mod(row, 2.);
            vec2 to = vec2((phase - row) * gap / u, (fract(across) - .5) * .62);
            float px = max(fwidth(vW.x), fwidth(vW.y)), size = max(.055, px * .9), dotted = smoothstep(size + px, size - px * .3, length(to));
            dotted *= uWave * .62 * smoothstep(0., .25, -s);
            gl_FragColor = vec4(mix(gl_FragColor.rgb, uWCol, dotted / max(dotted + a * (1. - dotted), 1e-4)), dotted + a * (1. - dotted));
          }
        }`,
    }),
  );
  floor.renderOrder = -3;
  scene.add(floor);
  const inkLine = (o: number) => new THREE.LineBasicMaterial({ color: '#111', transparent: true, opacity: o, depthWrite: false });
  const frame = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([[X0, ZB], [X1, ZB], [X1, ZF], [X0, ZF]].map(([x, z]) => new THREE.Vector3(x, 0, z))),
    inkLine(0.85),
  );
  frame.renderOrder = -3;
  scene.add(frame);

  // ── the plasmas ─────────────────────────────────────────────
  const labels = root.querySelector<HTMLElement>('[data-labels]')!;
  let axis: HeightAxis = HEIGHTS.debye;
  const PER = () => TALL / (axis.top - axis.floor);
  /** Height on the map of a value on the axis in use. Things with no value lie on the floor. */
  const heightOf = (v: number | null) => (v === null ? 0 : THREE.MathUtils.clamp(v - axis.floor, 0, axis.top - axis.floor + 1) * PER());
  const items: Item[] = ZOO.map((s) => {
    const x = wx(Math.log10(s.n)), z = wz(Math.log10(s.T));
    const model = buildSpecimen(s, shared);
    const g = new THREE.Group();
    g.scale.setScalar(SIZE);
    g.add(model.group);
    scene.add(g);

    // pool of colour: the documented range of density and temperature
    const [n0, n1] = s.nRange.map((v) => wx(Math.log10(v))) as [number, number];
    const [t0, t1] = s.TRange.map((v) => wz(Math.log10(v))) as [number, number];
    const w = Math.max(n1 - n0, 0.5), d = Math.max(t0 - t1, 0.5);
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.5, d * 1.5).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { uCol: { value: new THREE.Color(s.tint[1]) }, uO: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 vU; void main() { vU = (uv - .5) * 3.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform vec3 uCol; uniform float uO; varying vec2 vU; void main() { float r = length(vU); gl_FragColor = vec4(uCol, (.34 * smoothstep(1.4, .1, r) + .1 * smoothstep(1.03, .97, r)) * uO); }`,
      }),
    );
    pool.position.set((n0 + n1) / 2, 0, (t0 + t1) / 2);
    pool.renderOrder = -2;
    scene.add(pool);

    const stemMat = inkLine(0.8);
    const stem = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]), stemMat);
    const marks = new THREE.LineSegments(new THREE.BufferGeometry(), stemMat);
    const circle = Array.from({ length: 28 }, (_, i) => new THREE.Vector3(Math.cos((i / 28) * 2 * Math.PI) * 0.22, 0, Math.sin((i / 28) * 2 * Math.PI) * 0.22));
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(circle), stemMat);
    for (const o of [stem, marks]) {
      o.matrixAutoUpdate = false;
      o.frustumCulled = false;
    }
    scene.add(stem, marks, ring);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#111', depthWrite: false, transparent: true });
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24).rotateX(-Math.PI / 2), dotMat);
    dot.position.set(x, 0.002, z);
    dot.renderOrder = -1;
    scene.add(dot);

    // The wave that shines through it, if one is on: a dotted track slants in from the upper left, and what gets
    // through carries on, what is reflected leaves to the lower left, and what is absorbed fades away inside.
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.6),
      new THREE.ShaderMaterial({
        uniforms: { uT: { value: 1 }, uR: { value: 0 }, uOn: { value: 0 }, uTime: shared.uTime, uCol: { value: new THREE.Color('#3b82e6') }, uK: { value: 7 }, uNear_: { value: 0 } }, // from afar the tracks would only be clutter, so they appear on zooming in or pointing
        transparent: true,
        depthWrite: false,
        depthTest: false,
        vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: /* glsl */ `
          uniform float uT, uR, uOn, uTime, uK, uNear_; uniform vec3 uCol; varying vec2 vP;
          const vec2 FACE = vec2(-.52, .1);
          float px, gap; vec2 ink = vec2(0.); // the dots, and the pale rim that keeps them readable on a coloured glow
          void put(float d, float size, float a) {
            ink.x = max(ink.x, smoothstep(size + px * .7, size - px * .5, d) * a);
            ink.y = max(ink.y, smoothstep(size + max(px * 2.2, .02), size, d) * a * .75);
          }
          // dots gliding along from a, in direction dir. Their strength goes from s0 to s1 between u0 and u1.
          void track(vec2 a, vec2 dir, float len, float s0, float s1, float u0, float u1, bool head) {
            vec2 q = vP - a; float u = dot(q, dir), v = dir.x * q.y - dir.y * q.x, go = uTime * .42, i = floor((u - go) / gap + .5);
            for (float j = -1.; j <= 1.; j++) {
              float at = (i + j) * gap, c = at + go, s = mix(s0, s1, smoothstep(u0, u1, c));
              if (c < 0. || c > len || s < .06) continue;
              float ends = smoothstep(0., .3, c + (s0 == s1 && !head ? 0. : 1.)) * (head ? smoothstep(len, len - .12, c) : 1.);
              put(length(vec2(u - c, v - .085 * sin(uK * at))), max(.0095, min(px * 1.9, .026 + px * .2)) * (.55 + .45 * s), ends * (.35 + .65 * s));
            }
            if (head && s1 > .2) { // an arrowhead where it leaves
              vec2 h = vec2(len + .02 - u, abs(v)); float k = clamp(dot(h, vec2(.8, .6)), 0., .15);
              put(length(h - vec2(.8, .6) * k), max(.0045, px * .85), .35 + .65 * s1);
            }
          }
          void main() {
            px = max(fwidth(vP.x), fwidth(vP.y));
            gap = .1 * exp2(ceil(log2(max(px * 5. / .1, .3)))); // the further away, the fewer dots
            vec2 dir = normalize(vec2(1., -.3));
            track(FACE - dir * .98, dir, .98, 1., 1., 0., 1., false);
            track(FACE, dir, 2., 1., uT, .1, 1., true);
            if (uR > .06) track(FACE, vec2(-dir.x, dir.y), .95, uR, uR, 0., 1., true);
            float al = max(ink.x, ink.y) * uOn * max(uNear_, smoothstep(.033, .021, px)); if (al < .01) discard;
            gl_FragColor = vec4(mix(vec3(1.), uCol, ink.x / max(max(ink.x, ink.y), 1e-3)), al);
          }`,
      }),
    );
    beam.renderOrder = 5;
    beam.visible = false;
    scene.add(beam);

    const label = labels.querySelector<HTMLElement>(`[data-id="${s.id}"]`)!;
    return {
      s, model, root: g, x, z, mx: x, mz: z, tx: x, tz: z, y: 0, goal: 0, stem, ticks: marks, ring, mark: null, stemMat,
      pool: pool.material, dot: dotMat, beam, fate: { t: 1, r: 0 }, fade: 1, shown: true, label, size: { w: 0, h: 0 }, lead: 0, slot: 0, off: null,
    };
  });
  function setGoals() {
    for (const it of items) {
      const v = axis.value(it.s, compute(it.s));
      it.goal = heightOf(v);
      it.mark = axis.mark !== undefined && v !== null && v > axis.mark + 0.4 ? (axis.mark - axis.floor) * PER() : null;
      const pts: THREE.Vector3[] = [], decades = it.goal / PER();
      for (let k = 1; k < decades; k++) {
        const y = k / decades, t = k % 5 ? 0.05 : 0.12;
        pts.push(new THREE.Vector3(-t, y, 0), new THREE.Vector3(t, y, 0));
      }
      it.ticks.geometry.dispose();
      it.ticks.geometry = new THREE.BufferGeometry().setFromPoints(pts.length ? pts : [new THREE.Vector3(), new THREE.Vector3()]);
    }
    standApart(items.map((it) => ({ x: it.x, y: topOf(it.goal, 0), z: it.z }))).forEach((q, i) => {
      items[i]!.tx = q.x;
      items[i]!.tz = q.z;
    });
  }
  /** Where the middle of a model is. Even one with nothing to show stands on the floor, not in it. */
  const topOf = (y: number, fl: number) => Math.max(y, 0.92 * SIZE) * (1 - fl) + 0.02;
  setGoals();
  for (const it of items) {
    it.mx = it.tx;
    it.mz = it.tz;
    if (still) it.y = it.goal;
  }

  // ── the density a wave cannot get past ──────────────────────
  const gate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.05, ZF - ZB).rotateX(-Math.PI / 2).translate(0, 0.004, (ZF + ZB) / 2),
    new THREE.MeshBasicMaterial({ color: '#3b82e6', transparent: true, depthWrite: false }),
  );
  gate.renderOrder = -1;
  gate.visible = false;
  scene.add(gate);
  let gateGoal = 0, waveOn = false;

  // ── a journey across the map ────────────────────────────────
  const route = new THREE.Group();
  scene.add(route);
  const walker = new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 20), new THREE.MeshBasicMaterial({ color: '#1549a1', depthTest: false, transparent: true }));
  walker.renderOrder = 6;
  const walkerStem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), new THREE.LineBasicMaterial({ color: '#1549a1' }));
  let path: Path | null = null, pathU = 0, stopTicks: Tick[] = [];
  const pathMats: THREE.ShaderMaterial[] = [];
  const pathPoint = (p: Path, u: number, fl: number) => {
    const q = along(p, u);
    return new THREE.Vector3(wx(Math.log10(q.n)), heightOf(axis.value(q, compute(q))) * (1 - fl) + 0.03, wz(Math.log10(q.T)));
  };
  /** A flat ribbon through points, with arrowheads that run along it. */
  function ribbon(pts: THREE.Vector3[], width: number, opacity: number) {
    const pos: number[] = [], uv: number[] = [], index: number[] = [];
    let run = 0;
    pts.forEach((p, i) => {
      const a = pts[Math.max(i - 1, 0)]!, b = pts[Math.min(i + 1, pts.length - 1)]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      if (i) run += p.distanceTo(pts[i - 1]!);
      for (const side of [-1, 1]) {
        pos.push(p.x + nx * side * width, p.y, p.z + nz * side * width);
        uv.push(run, side);
      }
      if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uO: { value: opacity } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float uTime, uO; varying vec2 vU; void main() { float s = fract((vU.x + abs(vU.y) * .22 - uTime * .9) / .8); float a = mix(.28, 1., smoothstep(.55, .6, s) * smoothstep(1., .95, s)); gl_FragColor = vec4(.082, .286, .631, a * uO * smoothstep(1., .8, abs(vU.y))); }`,
    });
    pathMats.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 1;
    m.frustumCulled = false;
    return m;
  }
  function drawPath() {
    route.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    route.clear();
    pathMats.length = 0;
    for (const t of stopTicks) t.el.remove();
    stopTicks = [];
    if (!path) return;
    const N = 60 * (path.stops.length - 1);
    const high = Array.from({ length: N + 1 }, (_, i) => pathPoint(path!, i / N, flatGoal));
    route.add(ribbon(high.map((p) => new THREE.Vector3(p.x, 0.012, p.z)), 0.13, 0.95));
    if (!flatGoal) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(high), new THREE.LineBasicMaterial({ color: '#1549a1', transparent: true, opacity: 0.55 }));
      route.add(line);
    }
    path.stops.forEach((q, i) => {
      const p = pathPoint(path!, i / (path!.stops.length - 1), flatGoal);
      const foot = new THREE.Mesh(new THREE.CircleGeometry(0.15, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1549a1' }));
      foot.position.set(p.x, 0.02, p.z);
      route.add(foot);
      const t = tick(q.name, 'stop', p.x, p.z, -50, i % 2 ? 45 : -145);
      stopTicks.push(t);
    });
    route.add(walker, walkerStem);
    setWalker();
  }
  function setWalker() {
    if (!path) return;
    const p = pathPoint(path, pathU, flat);
    walker.position.copy(p);
    walkerStem.position.set(p.x, 0, p.z);
    walkerStem.scale.y = p.y;
  }

  // ── your own plasma ─────────────────────────────────────────
  const probe = new THREE.Group();
  const probeStem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), inkLine(0.9));
  const probeBall = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 20), new THREE.MeshBasicMaterial({ color: '#111' }));
  const probeRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.28, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#111', side: THREE.DoubleSide }));
  probe.add(probeStem, probeBall, probeRing);
  probe.visible = false;
  scene.add(probe);
  let probeHeight = 0, own: { n: number; T: number; L: number } | null = null;

  // guide lines from a point to the axes
  const guide = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)), inkLine(1));
  guide.renderOrder = -1;
  guide.frustumCulled = false;
  guide.visible = false;
  scene.add(guide);
  function setGuide(x: number | null, z = 0) {
    guide.visible = x !== null;
    if (x === null) return;
    guide.geometry.attributes.position!.array.set([x, 0.003, z, x, 0.003, ZF, x, 0.003, z, X0, 0.003, z]);
    guide.geometry.attributes.position!.needsUpdate = true;
  }

  // ── labels on the floor ─────────────────────────────────────
  const ticks = root.querySelector<HTMLElement>('[data-ticks]')!;
  interface Tick {
    el: HTMLElement;
    at: THREE.Vector3;
    dx: number;
    dy: number;
    lens?: boolean;
  }
  const tick = (text: string, cls: string, x: number, z: number, dx: number, dy: number): Tick => {
    const el = document.createElement('span');
    el.textContent = text;
    el.className = cls;
    ticks.append(el);
    return { el, at: new THREE.Vector3(x, 0, z), dx, dy };
  };
  const fixed: Tick[] = [];
  for (let k = 3; k <= 33; k += 3) fixed.push(tick(`10${sup(k)}`, 'tick', wx(k), ZF, -50, 12));
  for (let k = -1; k <= 4; k++) fixed.push(tick(fmtTemp(10 ** k), 'tick', X0, wz(k), -100, -50));
  fixed.push(tick('Electron density, per m³', 'axis', 0, ZF, -50, 150));
  const cutTick = tick('', 'cutoff', 0, ZF, 0, 0);
  let cutWidth = 0; // measured again whenever its words change
  fixed.push(tick('Electron\ntemperature', 'axis', X0, wz(0.5), -155, -50));
  fixed.push(tick('Not a normal plasma: fewer than one electron per Debye sphere', 'region', wx(28.6), wz(-0.45), -50, -50));
  fixed.push(tick('Quantum electrons', 'region', wx(31.6), wz(0.75), -50, -50));
  let lensTicks: Tick[] = [];
  function makeLensTicks() {
    for (const t of lensTicks) t.el.remove();
    lensTicks = [];
    const { a, b, c } = LENSES[lens], step = LENS_STEP[lens];
    const val = (n: number, T: number) => a * n + b * T + c;
    const corners = [val(RANGE.n[0], RANGE.T[0]), val(RANGE.n[1], RANGE.T[0]), val(RANGE.n[0], RANGE.T[1]), val(RANGE.n[1], RANGE.T[1])];
    for (let k = Math.ceil(Math.min(...corners) / step) * step; k <= Math.max(...corners); k += step) {
      // where this line leaves the map at the back, or failing that on the right
      const nBack = (k - c - b * RANGE.T[1]) / a;
      if (nBack > RANGE.n[0] + 0.3 && nBack < RANGE.n[1] - 0.2) lensTicks.push(tick(LENS_FMT[lens](k), 'contour', wx(nBack), ZB, -50, -140));
      else if (b) {
        const T = (k - c - a * RANGE.n[1]) / b;
        if (T > RANGE.T[0] && T <= RANGE.T[1]) lensTicks.push(tick(LENS_FMT[lens](k), 'contour', X1, wz(T), 10, -50));
      }
    }
    // say once, in words, what the lines are
    const back = lensTicks.filter((t) => t.at.z === ZB);
    const mid = back[Math.floor(back.length * (a > 0 ? 0.72 : 0.25))];
    if (mid) mid.el.innerHTML = `<b>${LENS_TITLE[lens]}</b><br>${mid.el.textContent}`;
  }
  makeLensTicks();

  // ── camera ──────────────────────────────────────────────────
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !still;
  controls.dampingFactor = 0.055;
  controls.zoomToCursor = true;
  controls.maxPolarAngle = 86 * DEG;
  controls.minDistance = 3.4;
  controls.rotateSpeed = 0.6;
  let W = 1, H = 1, dpr = Math.min(devicePixelRatio, 2);
  let flat = 0, flatGoal = 0, ox = 0, oy = 0;
  let selected: Item | null = null;
  let hovered: Item | null = null;
  let cover = { w: 0, h: 0 }; // how much of the map a panel hides on the right, and at the bottom
  const foot = root.querySelector<HTMLElement>('[data-foot]')!, intro = root.querySelector<HTMLElement>('[data-intro]')!;
  let tween: { from: View; to: View; t: number; dur: number } | null = null;
  let homeR = 60;

  const sph = new THREE.Spherical(), tmp = new THREE.Vector3(), up = new THREE.Vector3(), q0 = new THREE.Quaternion();
  const qFlat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const current = (): View => {
    sph.setFromVector3(tmp.copy(camera.position).sub(controls.target));
    return { target: controls.target.clone(), r: sph.radius, phi: sph.phi, theta: sph.theta, flat, ox, oy };
  };
  function apply(v: View) {
    controls.target.copy(v.target);
    camera.position.setFromSphericalCoords(v.r, Math.max(v.phi, 1e-4), v.theta).add(v.target);
    camera.lookAt(v.target);
    flat = v.flat;
    ox = v.ox;
    oy = v.oy;
    camera.setViewOffset(W, H, ox, oy, W, H);
  }
  function fly(to: View, dur = 1.3) {
    // use up any spin left over from a drag, or it would carry on after the flight
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = !still;
    const from = current();
    from.theta = to.theta + Math.atan2(Math.sin(from.theta - to.theta), Math.cos(from.theta - to.theta));
    // near the top-down view the compass angle is arbitrary, so do not spin through it
    if (from.phi < 0.02) from.theta = to.theta;
    tween = { from, to, t: 0, dur: still ? 0 : dur };
    if (still) apply(to);
  }

  /** The whole map, or the part of it in use, fitted into what the panels leave free. */
  function homeView(fl = flatGoal): View {
    const side = cover.w, tall = (W - side) / H < 0.85;
    const pts: THREE.Vector3[] = [];
    const shown = items.filter((it) => it.shown), some = shown.length < items.length && !path;
    for (const it of path ? items.filter((i) => path!.ids.includes(i.s.id)) : shown) {
      const y = topOf(it.goal, fl);
      for (const dx of some ? [-1.5, 1.5] : [0]) pts.push(new THREE.Vector3(it.tx + dx, y + (fl ? 0 : 1.4), it.tz - (fl ? 1.2 : 0)), new THREE.Vector3(it.tx + dx, fl ? 0 : y - 1.2, it.tz + (fl ? 1.2 : 0)));
      pts.push(new THREE.Vector3(it.x, 0, it.z));
    }
    if (path) for (let i = 0; i <= 24; i++) pts.push(pathPoint(path, i / 24, fl), pathPoint(path, i / 24, 1));
    else if (!some) for (const [x, z] of [[X0, ZF], [X1, ZF], [X0, ZB], [X1, ZB]] as const) pts.push(new THREE.Vector3(x, 0, z));
    const box = new THREE.Box3().setFromPoints(pts);
    const v: View = {
      target: some || path ? new THREE.Vector3((box.min.x + box.max.x) / 2, fl ? 0 : (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2) : new THREE.Vector3(0, fl ? 0 : 1.2, 0),
      r: 40,
      phi: fl ? 1e-4 : (tall ? 44 : 53) * DEG,
      theta: fl ? 0 : (tall ? 76 : 10) * DEG,
      flat: fl,
      ox: 0,
      oy: 0,
    };
    // back away until everything is in view
    const cam = camera.clone();
    cam.clearViewOffset();
    const quiet = 'open' in root.dataset || 'busy' in root.dataset || some; // the introduction steps aside
    const head = fl ? 96 : quiet ? 48 : W < 1000 || tall ? intro.offsetHeight + 44 : 64;
    const base = Math.max(cover.h + 24, foot.offsetHeight + (W < 760 ? 34 : 74));
    const top = 1 - (2 * head) / H, low = 1 - (2 * base) / H;
    let lo = 10, hi = 420;
    let mid = { x: 0, y: 0 };
    for (let i = 0; i < 24; i++) {
      const r = (lo + hi) / 2;
      cam.position.setFromSphericalCoords(r, v.phi, v.theta).add(v.target);
      cam.lookAt(v.target);
      cam.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) {
        tmp.copy(p).project(cam);
        x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x);
        y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
      }
      const padX = some ? 0.1 : W < 700 ? (fl ? 0.21 : 0.15) : 0.1, wide = 2 - 2 * padX - (2 * side) / W;
      if (x1 - x0 < wide && y1 - y0 < top + low) hi = r;
      else lo = r;
      mid = { x: (x0 + x1) / 2 + side / W, y: (y0 + y1) / 2 - (top - low) / 2 };
    }
    v.r = hi;
    v.ox = (mid.x * W) / 2;
    v.oy = (-mid.y * H) / 2;
    // the controls must allow this distance, or they pull the camera back in
    homeR = v.r;
    controls.maxDistance = v.r * 1.5;
    return v;
  }
  function focusView(it: Item): View {
    const fl = flatGoal;
    const t = new THREE.Vector3(it.tx, topOf(it.goal, fl), it.tz);
    const free = Math.min((W - cover.w) * 1.05, (H - cover.h) * 1.12);
    const r = (6.8 * SIZE * H) / Math.max(free, 120) / 1.05;
    const c = current();
    const theta = fl ? 0 : Math.max(-35 * DEG, Math.min(35 * DEG, c.theta));
    return { target: t, r: Math.max(r, 3.4), phi: fl ? 1e-4 : 74 * DEG, theta, flat: fl, ox: cover.w / 2, oy: cover.h / 2 };
  }
  const goalView = () => {
    const hv = homeView();
    return selected ? focusView(selected) : hv;
  };
  function cancel() {
    if (tween && !still) tween = null;
  }

  function resize() {
    W = Math.max(root.clientWidth, 1);
    H = Math.max(root.clientHeight, 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(shared.uRes.value);
    depthRT.setSize(shared.uRes.value.x, shared.uRes.value.y);
    shared.uPx.value = 1.05 * dpr;
    for (const it of items) it.size = { w: it.label.offsetWidth, h: it.label.offsetHeight };
  }
  function reframe(jump = false) {
    resize();
    const to = goalView();
    if (jump) {
      tween = null;
      apply(to);
      controls.update();
    } else fly(to, 0.8);
  }

  // ── pointer ─────────────────────────────────────────────────
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const cursor = root.querySelector<HTMLElement>('[data-cursor]')!;
  function pick(e: PointerEvent): { item: Item | null; floor: { n: number; T: number; x: number; z: number } | null } {
    const b = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
    ray.setFromCamera(ndc, camera);
    let item: Item | null = null, best = Infinity;
    for (const it of items) {
      if (it.fade < 0.3 || !it.shown) continue;
      const d = ray.ray.distanceToPoint(it.root.position), reach = tmp.copy(it.root.position).sub(ray.ray.origin).dot(ray.ray.direction);
      if (d < SIZE && reach < best) {
        best = reach;
        item = it;
      }
    }
    let floorHit = null;
    if (!item && ray.ray.intersectPlane(plane, hit) && hit.x >= X0 && hit.x <= X1 && hit.z <= ZF && hit.z >= ZB)
      floorHit = { x: hit.x, z: hit.z, n: hit.x / SX + MID, T: -hit.z / SZ + 1.6 };
    return { item, floor: floorHit };
  }
  function hover(it: Item | null) {
    if (hovered === it) return;
    hovered?.label.classList.remove('on');
    hovered = it;
    it?.label.classList.add('on');
    if (it) setGuide(it.x, it.z);
    else restoreGuide();
  }
  function restoreGuide() {
    if (selected) setGuide(selected.x, selected.z);
    else if (probe.visible) setGuide(probe.position.x, probe.position.z);
    else setGuide(null);
  }
  let down: { x: number; y: number; t: number } | null = null;
  let pressed: Item | null = null, chosen = -1e9; // the name a press began on, and when a press last chose something
  canvas.addEventListener('pointerdown', (e) => {
    cancel();
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    cursor.hidden = true;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const p = pick(e);
    hover(p.item);
    canvas.style.cursor = p.item ? 'pointer' : p.floor ? 'crosshair' : 'grab';
    cursor.hidden = !p.floor || !!selected;
    if (p.floor && !selected) {
      setGuide(p.floor.x, p.floor.z);
      const { a, b, c } = LENSES[lens];
      const b0 = canvas.getBoundingClientRect();
      cursor.textContent = `${sci(10 ** p.floor.n)} per m³, ${fmtTemp(10 ** p.floor.T)}\n${LENS_NAME[lens]} ${lens === 'number' ? sci(10 ** (a * p.floor.n + b * p.floor.T + c)) : LENS_FMT[lens](a * p.floor.n + b * p.floor.T + c)}`;
      cursor.style.transform = `translate(${Math.min(e.clientX - b0.left + 16, W - 230)}px, ${Math.min(e.clientY - b0.top + 18, H - 50)}px)`;
    } else if (!p.item) restoreGuide();
  });
  canvas.addEventListener('pointerleave', () => {
    hover(null);
    cursor.hidden = true;
    restoreGuide();
  });
  canvas.addEventListener('pointercancel', () => (pressed = null));
  canvas.addEventListener('pointerup', (e) => {
    const name = pressed;
    pressed = null;
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 600 || e.button !== 0) return;
    chosen = performance.now();
    if (name) return events.onSelect(name.s.id);
    const p = pick(e);
    if (p.item) events.onSelect(p.item.s.id);
    else if (p.floor) events.onProbe(10 ** p.floor.n, 10 ** p.floor.T);
    else events.onSelect(null);
  });
  // The wheel zooms. Once fully zoomed out, a fresh scroll moves the page instead of being trapped here.
  let lastWheel = 0, passing = false;
  canvas.addEventListener(
    'wheel',
    (e) => {
      const now = performance.now(), fresh = now - lastWheel > 260;
      lastWheel = now;
      const atEnd = camera.position.distanceTo(controls.target) >= homeR * 0.97;
      // if the browser itself is zoomed in, pinching must be able to undo that
      const magnified = (visualViewport?.scale ?? 1) > 1.01;
      if (e.ctrlKey || fresh || magnified) passing = magnified || (e.deltaY > 0 && atEnd && !e.ctrlKey && !selected);
      if (passing) return e.stopImmediatePropagation();
      if (e.ctrlKey) e.preventDefault();
      cancel();
    },
    { capture: true, passive: false },
  );
  // Names, trays and the menu lie on top of the map. A pinch there (which arrives as a wheel with ctrl held) must zoom
  // the map too: left alone, the browser magnifies the whole page and pushes the menu off the screen.
  const pass = (e: WheelEvent) => {
    const copy = new WheelEvent('wheel', e);
    canvas.dispatchEvent(copy);
    if (copy.defaultPrevented) e.preventDefault();
  };
  root.addEventListener(
    'wheel',
    (e) => {
      if (e.target === canvas) return;
      const inPanel = !!(e.target as Element).closest('[data-panel]');
      if (labels.contains(e.target as Node) || (e.ctrlKey && !inPanel)) pass(e);
      else if (e.ctrlKey && (visualViewport?.scale ?? 1) <= 1.01) e.preventDefault();
    },
    { passive: false },
  );
  // Safari on a Mac reports a pinch in its own way
  if (!('ontouchstart' in window)) {
    let scale = 1;
    root.addEventListener('gesturestart', (e) => {
      e.preventDefault();
      scale = 1;
    });
    root.addEventListener('gesturechange', (e) => {
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      e.preventDefault();
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -Math.log(g.scale / scale) * 100, ctrlKey: true, clientX: g.clientX, clientY: g.clientY, bubbles: true, cancelable: true }));
      scale = g.scale;
    });
  }
  for (const it of items) {
    // a press on a name is a press on the map: it can turn into a drag, and only a still one opens the plasma
    it.label.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      pressed = it;
      canvas.dispatchEvent(new PointerEvent('pointerdown', e));
    });
    it.label.addEventListener('click', (e) => {
      if (e.detail === 0 || performance.now() - chosen > 400) events.onSelect(it.s.id); // the keyboard
    });
    it.label.addEventListener('pointerenter', () => hover(it));
    it.label.addEventListener('pointerleave', () => hover(null));
    it.label.addEventListener('focus', () => hover(it));
    it.label.addEventListener('blur', () => hover(null));
  }

  // ── every frame ─────────────────────────────────────────────
  const place = (el: HTMLElement, x: number, y: number, show: boolean) => {
    const v = show ? 'visible' : 'hidden';
    if (el.style.visibility !== v) el.style.visibility = v;
    if (show) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  };
  const project = (p: THREE.Vector3) => {
    tmp.copy(p).project(camera);
    return { x: ((tmp.x + 1) / 2) * W, y: ((1 - tmp.y) / 2) * H, ok: tmp.z < 1 && tmp.x > -1.02 && tmp.x < 1.02 && tmp.y > -1.02 && tmp.y < 1.02 };
  };
  const lensNow = floorU.uLens.value, lensGoal = new THREE.Vector3().copy(lensNow);

  function step(dt: number) {
    const ease = still ? 1 : 1 - Math.exp(-dt * 7);
    if (tween) {
      tween.t += dt;
      const k = tween.dur ? Math.min(tween.t / tween.dur, 1) : 1;
      const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      const { from: a, to: b } = tween;
      const mix = (x: number, y: number) => x + (y - x) * e;
      apply({
        target: a.target.clone().lerp(b.target, e),
        r: Math.exp(mix(Math.log(a.r), Math.log(b.r))),
        phi: mix(a.phi, b.phi), theta: mix(a.theta, b.theta), flat: mix(a.flat, b.flat), ox: mix(a.ox, b.ox), oy: mix(a.oy, b.oy),
      });
      if (k >= 1) tween = null;
    } else {
      controls.target.set(
        THREE.MathUtils.clamp(controls.target.x, X0, X1),
        THREE.MathUtils.clamp(controls.target.y, 0, TALL),
        THREE.MathUtils.clamp(controls.target.z, ZB, ZF),
      );
      controls.update(dt);
      flat += (flatGoal - flat) * ease;
    }
    lensNow.lerp(lensGoal, still ? 1 : 1 - Math.exp(-dt * 5));
    floorU.uStep.value = LENS_STEP[lens];
    if (!still) shared.uTime.value += dt;

    camera.updateMatrixWorld();
    const dir = selected ? tmp.copy(selected.root.position).sub(camera.position).clone() : null;
    const reach = dir ? dir.length() : 0;
    dir?.normalize();
    const now = performance.now();
    items.forEach((it, i) => {
      let goal = it.shown ? 1 : 0;
      if (path && !selected) goal = path.ids.includes(it.s.id) ? 1 : 0.1;
      if (dir && it !== selected) {
        // step aside if standing in the line of sight, otherwise become a pale ghost
        const rel = tmp.copy(it.root.position).sub(camera.position), ahead = rel.dot(dir);
        goal = !it.shown || (ahead > 0 && ahead < reach + 1.5 && rel.addScaledVector(dir, -ahead).length() < 2.8 * SIZE) ? 0 : 0.14;
      }
      it.fade += (goal - it.fade) * ease;
      if (Math.abs(goal - it.fade) < 0.004) it.fade = goal;
      it.model.setFade(it.fade);
      it.pool.uniforms.uO!.value = Math.max(it.fade, it.shown ? 0.35 : 0.06);
      it.dot.opacity = it.shown ? 1 : 0.15;
      // models rise to their height one after another when the page opens, and all together afterwards
      if (now - born > i * 28) it.y += (it.goal - it.y) * (still ? 1 : 1 - Math.exp(-dt * 4.2));
      const glide = still ? 1 : 1 - Math.exp(-dt * 4.2);
      it.mx += (it.tx - it.mx) * glide;
      it.mz += (it.tz - it.mz) * glide;
      const y = topOf(it.y, flat), aside = Math.hypot(it.mx - it.x, it.mz - it.z) > 0.1;
      it.root.position.set(it.mx, y, it.mz);
      it.root.quaternion.copy(q0).slerp(qFlat, flat);
      // the stem leans if the model had to stand aside, so it always ends at the exact spot
      const up_ = Math.max(y - 0.8 * SIZE * (1 - flat), 0.001), share = Math.min(up_ / Math.max(y, 0.001), 1);
      it.stem.matrix.set(1, (it.mx - it.x) * share, 0, it.x, 0, up_, 0, 0, 0, (it.mz - it.z) * share, 1, it.z, 0, 0, 0, 1);
      it.ticks.matrix.copy(it.stem.matrix);
      it.stem.visible = it.fade > 0.02 && (flat < 0.9 || aside);
      it.ticks.visible = it.stem.visible && flat < 0.5;
      it.stemMat.opacity = 0.8 * Math.max(it.fade, it.shown ? 0.12 : 0) * (aside ? 1 - flat * 0.3 : 1 - flat);
      const m = it.mark === null ? 0 : it.mark / Math.max(it.y, 0.01);
      it.ring.visible = it.mark !== null && flat < 0.5 && m < 1 && it.fade > 0.1;
      if (it.ring.visible) it.ring.position.set(it.x + (it.mx - it.x) * m, it.mark!, it.z + (it.mz - it.z) * m);
      const px = (SIZE * H) / Math.tan(13 * DEG) / Math.max(camera.position.distanceTo(it.root.position), 1);
      it.model.own.uSteps.value = THREE.MathUtils.clamp(px / 6, 30, 64);
      if (it.fade > 0.02) for (const u of it.model.updates) u(shared.uTime.value);
      const b = it.beam.material.uniforms;
      b.uOn!.value += ((waveOn && (!selected || it === selected) ? it.fade : 0) - b.uOn!.value) * ease;
      b.uNear_!.value += ((it === hovered ? 1 : 0) - b.uNear_!.value) * ease;
      b.uT!.value += (it.fate.t - b.uT!.value) * ease;
      b.uR!.value += (it.fate.r - b.uR!.value) * ease;
      it.beam.visible = b.uOn!.value > 0.02;
      if (it.beam.visible) {
        it.beam.position.copy(it.root.position);
        it.beam.quaternion.copy(camera.quaternion);
        it.beam.scale.setScalar(SIZE);
      }
    });
    gate.position.x += (gateGoal - gate.position.x) * ease;
    floorU.uWave.value += ((waveOn && !selected ? 1 : waveOn ? 0.35 : 0) - floorU.uWave.value) * ease;
    floorU.uCut.value = gate.position.x;
    gate.visible = waveOn && gate.position.x > X0 && gate.position.x < X1;
    cutTick.at.x = gate.position.x;
    if (path) setWalker();
    if (probe.visible) {
      const y = Math.max(probeHeight * (1 - flat), 0.02);
      probeBall.position.y = y;
      probeStem.scale.y = y;
    }
  }

  const born = performance.now();
  function layout(dt: number) {
    // plasma names: nearest first, and a name gives way if it would cover another
    const taken: [number, number, number, number][] = [];
    const right = W - cover.w;
    cutTick.el.hidden = !gate.visible;
    if (gate.visible) {
      const q = project(cutTick.at);
      cutWidth ||= cutTick.el.offsetWidth;
      if (q.ok) taken.push([q.x - 3, q.y - 1, q.x + cutWidth + 3, q.y + 19]); // names keep clear of the cutoff
    }
    const discs = items.filter((it) => it.fade > 0.5).map((it) => {
      const q = project(it.root.position);
      return { it, x: q.x, y: q.y, r: ((SIZE * H) / 2 / Math.tan(13 * DEG) / camera.position.distanceTo(it.root.position)) * 1.05 };
    });
    const order = [...items].sort((a, b) => (a === hovered ? -1 : b === hovered ? 1 : camera.position.distanceToSquared(a.root.position) - camera.position.distanceToSquared(b.root.position)));
    for (const it of order) {
      const { w, h } = it.size;
      const clampX = (x: number) => Math.max(4, Math.min(right - w - 4, x)); // keep names on the visible part of the map
      const free = (x: number, y: number) => !taken.some(([a, b, c, d]) => x < c && x + w > a && y < d && y + h > b);
      const at = (dx: number, dy: number) => {
        const q = project(up.set(SIZE * dx, SIZE * dy, 0).applyQuaternion(it.root.quaternion).add(it.root.position));
        const x = clampX(dx > 0 ? q.x : dx < 0 ? q.x - w : q.x - w / 2), y = dx ? q.y - h / 2 : dy > 0 ? q.y - h : q.y;
        return { x, y, ok: q.ok, free: free(x, y) };
      };
      // Try every place and take the best: near the model, clear of other names, and not in front of another model.
      const above = at(0, TOP[it.s.id] ?? 1.08);
      const place_ = (i: number) => {
        if (!i) return above;
        if (i <= SPOTS.length) return at(SPOTS[i - 1]![0], SPOTS[i - 1]![1]);
        const y = above.y - (i - SPOTS.length) * 9; // raised, on a thin line
        return { ...above, y, free: free(above.x, y) };
      };
      const cost = (i: number, q: { x: number; y: number }) => {
        let c = i <= SPOTS.length ? i * 0.12 : 0.5 + (i - SPOTS.length) * 0.16;
        for (const d of discs) {
          if (d.it === it) continue;
          const gx = Math.max(q.x - d.x, d.x - q.x - w, 0), gy = Math.max(q.y - d.y, d.y - q.y - h, 0);
          c += Math.max(0, 1 - Math.hypot(gx, gy) / d.r) * 1.6;
        }
        return c + (i === it.slot ? -0.9 : 0); // staying put is worth something, or names flicker as the map turns
      };
      let p = above, slot = 0, best = Infinity;
      for (let i = 0; i <= SPOTS.length + 26; i++) {
        const q = place_(i);
        if (!q.free || !q.ok) continue;
        const c = cost(i, q);
        if (c < best) (best = c), (p = q), (slot = i);
      }
      it.slot = slot;
      const show = it.shown && p.ok && (it === hovered || (it.fade > 0.6 && p.free && !selected));
      // names glide between places, measured from the model so that they keep up with the camera
      const c = project(it.root.position), goal = { x: p.x - c.x, y: p.y - c.y };
      if (!show) it.off = null;
      else if (!it.off || still) it.off = { ...goal, vx: 0, vy: 0 };
      else {
        // a spring without bounce, so a name eases out of one place and into the next instead of darting
        const o = it.off, w = 9, e = Math.exp(-w * dt), ax = o.x - goal.x, ay = o.y - goal.y, jx = (o.vx + w * ax) * dt, jy = (o.vy + w * ay) * dt;
        it.off = { x: goal.x + (ax + jx) * e, y: goal.y + (ay + jy) * e, vx: (o.vx - w * jx) * e, vy: (o.vy - w * jy) * e };
      }
      const x = clampX(c.x + (it.off?.x ?? goal.x)), y = c.y + (it.off?.y ?? goal.y);
      const lead = it.slot > SPOTS.length ? Math.max(0, Math.round(above.y - y)) : 0;
      if (it.lead !== lead) it.label.style.setProperty('--lead', `${(it.lead = lead)}px`);
      place(it.label, x, y, show);
      if (show) taken.push([p.x - 2, p.y - 1, p.x + w + 2, p.y + h + 1]);
    }
    const hush = selected ? 'hush' : '';
    if (ticks.dataset.state !== hush) ticks.dataset.state = hush;
    for (const t of [...fixed, ...lensTicks, ...stopTicks, cutTick]) {
      const p = project(t.at);
      if (path && t.el.className === 'region') p.ok = false;
      // a line's label steps aside when a plasma stands in front of it
      if (t.el.className === 'contour' && discs.some((d) => Math.hypot(d.x - p.x, d.y - (p.y - 10)) < d.r + 8)) p.ok = false;
      place(t.el, t.el.className === 'axis' ? Math.max(p.x, t.dx < -100 ? 136 : 0) : p.x, p.y, p.ok);
      t.el.style.translate = `${t.dx}% ${t.dy}%`;
    }
  }

  let visible = true, raf = 0, last = 0, slow = 0;
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(Math.max(now - last, 0) / 1000, 0.1);
    last = now;
    step(dt);
    // solids first into a depth map, so glows know what stands in front of them
    camera.layers.set(1);
    renderer.setRenderTarget(depthRT);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    layout(dt);
    // on a slow machine, trade sharpness for smoothness
    slow = dt > 0.03 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 45 && dpr > 1) {
      dpr = Math.max(1, dpr * 0.8);
      slow = 0;
      resize();
    }
  }
  function run() {
    cancelAnimationFrame(raf);
    if (visible && !document.hidden) {
      last = performance.now();
      slow = 0;
      raf = requestAnimationFrame(loop);
    }
  }
  new IntersectionObserver(([e]) => {
    visible = e!.isIntersecting;
    run();
  }).observe(root);
  document.addEventListener('visibilitychange', run);
  let firstSize = true;
  new ResizeObserver(() => {
    reframe(true);
    if (firstSize) run();
    firstSize = false;
  }).observe(root);

  function setSelected(id: string | null) {
    selected = items.find((i) => i.s.id === id) ?? null;
    cursor.hidden = true;
    restoreGuide();
  }
  return {
    /** How much of the map a panel hides, in px from the right and from the bottom. */
    setCover(c: { w: number; h: number }) {
      cover = c;
    },
    /** Fly to a plasma. */
    select(id: string) {
      probe.visible = false;
      setSelected(id);
      controls.enableRotate = !flatGoal;
      fly(goalView(), 1.5);
    },
    setProbe(v: { n: number; T: number; L: number }, move: boolean) {
      setSelected(null);
      probe.visible = true;
      probe.position.set(wx(Math.log10(v.n)), 0.004, wz(Math.log10(v.T)));
      own = { ...v };
      probeHeight = heightOf(axis.value(own, compute(own)));
      setGuide(probe.position.x, probe.position.z);
      if (move) fly(goalView(), 1);
    },
    /** Back to the whole map, or whatever part of it is in use. */
    clear() {
      setSelected(null);
      probe.visible = false;
      setGuide(null);
      fly(goalView(), 1.4);
    },
    setLens(k: LensKey) {
      lens = k;
      lensGoal.set(LENSES[k].a, LENSES[k].b, LENSES[k].c);
      makeLensTicks();
    },
    setHeight(k: HeightKey) {
      axis = HEIGHTS[k];
      setGoals();
      if (own) probeHeight = heightOf(axis.value(own, compute(own)));
      drawPath();
      fly(goalView(), 1.4);
    },
    /** Show only these plasmas, or all of them. */
    setShown(ids: Set<string> | null) {
      for (const it of items) it.shown = !ids || ids.has(it.s.id);
      fly(goalView(), 1.3);
    },
    /** Shine a wave of this frequency (Hz) through everything, or turn it off. */
    setWave(f: number | null) {
      if (f !== null) {
        const col = waveColour(f), nc = cutoffDensity(f);
        gateGoal = wx(Math.log10(nc));
        if (!waveOn) gate.position.x = gateGoal;
        floorU.uWCol.value.set(col);
        gate.material.color.set(col);
        cutTick.el.textContent = `cutoff: ${sci(nc)} per m³`;
        cutWidth = 0;
        for (const it of items) {
          const w = wave(f, compute(it.s), it.s.L);
          it.fate = { t: Math.sqrt(w.T), r: Math.sqrt(w.R) };
          it.beam.material.uniforms.uCol!.value.set(col);
          // a longer wave for a lower frequency: a hint, since the true lengths differ by a factor of 10¹³
          it.beam.material.uniforms.uK!.value = 6 + ((Math.log10(f) - 5) / 13.6) * 6;
        }
      }
      waveOn = f !== null;
    },
    setPath(p: Path | null) {
      path = p;
      pathU = 0;
      drawPath();
      fly(goalView(), 1.4);
    },
    setPathAt(u: number) {
      pathU = u;
    },
    setFlat(on: boolean) {
      flatGoal = on ? 1 : 0;
      controls.enableRotate = !on;
      controls.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      controls.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
      drawPath();
      fly(goalView(), 1.5);
    },
    /** Fit again after a panel or tray has changed size. */
    refit() {
      if (!selected) fly(goalView(), 0.7);
    },
    zoom(k: number) {
      const c = current();
      fly({ ...c, flat: flatGoal, r: THREE.MathUtils.clamp(c.r * k, controls.minDistance, controls.maxDistance) }, 0.35);
    },
    getCam(): Cam {
      const c = current();
      return [c.target.x, c.target.y, c.target.z, c.r, c.phi, c.theta];
    },
    /** Put the camera exactly where a shared link had it. */
    setCam([x, y, z, r, phi, theta]: Cam) {
      const to = goalView();
      fly({ ...to, target: new THREE.Vector3(x, y, z), r: THREE.MathUtils.clamp(r, controls.minDistance, controls.maxDistance), phi: THREE.MathUtils.clamp(phi, 1e-4, 86 * DEG), theta }, 1.3);
    },
    /** Names changed size, for example because a wave's fate was added to them. */
    measure() {
      for (const it of items) it.size = { w: it.label.offsetWidth, h: it.label.offsetHeight };
    },
  };
}
export type PlasmaMap = ReturnType<typeof createMap>;
