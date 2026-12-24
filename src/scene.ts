// The 3D map. Right = denser, back = hotter, up = more Debye lengths fit across the plasma.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { compute, fmtFreq, fmtLength, fmtTemp, LENSES, sci, sup, type LensKey } from './physics.ts';
import { ZOO, type Specimen } from './zoo.ts';
import { buildSpecimen, type Model } from './specimens.ts';
import { noiseTexture, type Shared } from './volume.ts';

export const RANGE = { n: [6, 33], T: [-1.5, 4.7] } as const; // log₁₀ of m⁻³ and eV
const SX = 0.98, SZ = 2.5, SY = 0.4, SIZE = 0.92;
const wx = (logn: number) => (logn - 19.5) * SX;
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
  x: number;
  z: number;
  height: number; // decades above the floor
  stem: THREE.LineSegments;
  stemMat: THREE.LineBasicMaterial;
  fade: number;
  label: HTMLElement;
  size: { w: number; h: number };
  lead: number; // px its name is raised above its usual place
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

export function createMap(root: HTMLElement, canvas: HTMLCanvasElement, events: MapEvents) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // colours are used exactly as written: no lighting model, no tone mapping
  THREE.ColorManagement.enabled = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0xffffff, 1);
  renderer.autoClear = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.5, 220);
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
  const floorU = { uLens: { value: new THREE.Vector3(L0.a, L0.b, L0.c) }, uStep: { value: 1 }, uFlat: { value: 0 } };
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
        uniform vec3 uLens; uniform float uStep; varying vec2 vW;
        float line(float v, float px) { float w = fwidth(v); float d = abs(fract(v - .5) - .5) / max(w, 1e-6); return smoothstep(px + .6, px - .4, d) * smoothstep(.45, .12, w); }
        void main() {
          float n = vW.x / ${f(SX)} + 19.5, T = -vW.y / ${f(SZ)} + 1.6;
          float a = max(line(n / 3., .5), line(T, .5)) * .11;
          float q = (uLens.x * n + uLens.y * T + uLens.z) / uStep;
          a = max(a, line(q, .55) * .42);
          // region where fewer than one electron fits in a Debye sphere, and where electrons turn quantum
          float nd = ${f(LENSES.number.a)} * n + ${f(LENSES.number.b)} * T + ${f(LENSES.number.c)};
          float ef = ${f(Math.log10(compute({ n: 1, T: 1, L: 1 }).fermi))} + .66667 * n;
          float h1 = line((vW.x + vW.y) * 2., .4), h2 = line((vW.x - vW.y) * 2., .4);
          float e1 = fwidth(nd), e2 = fwidth(ef - T);
          a = max(a, h1 * smoothstep(e1, 0., nd) * .17);
          a = max(a, h2 * smoothstep(0., e2, ef - T) * .17);
          a = max(a, smoothstep(1.4, .4, abs(nd) / e1) * .75);
          a = max(a, smoothstep(1.4, .4, abs(ef - T) / e2) * .75);
          gl_FragColor = vec4(vec3(.05), a);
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
  const items: Item[] = ZOO.map((s) => {
    const x = wx(Math.log10(s.n)), z = wz(Math.log10(s.T));
    const height = Math.log10(compute(s).sizeRatio);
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
        uniforms: { uCol: { value: new THREE.Color(s.tint[1]) } },
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 vU; void main() { vU = (uv - .5) * 3.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform vec3 uCol; varying vec2 vU; void main() { float r = length(vU); gl_FragColor = vec4(uCol, .34 * smoothstep(1.4, .1, r) + .1 * smoothstep(1.03, .97, r)); }`,
      }),
    );
    pool.position.set((n0 + n1) / 2, 0, (t0 + t1) / 2);
    pool.renderOrder = -2;
    scene.add(pool);

    const pts: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)];
    for (let k = 1; k < height; k++) {
      const y = k / height, t = k % 5 ? 0.05 : 0.11;
      pts.push(new THREE.Vector3(-t, y, 0), new THREE.Vector3(t, y, 0));
    }
    const stemMat = inkLine(0.8);
    const stem = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), stemMat);
    stem.position.set(x, 0, z);
    scene.add(stem);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#111', depthWrite: false, transparent: true }));
    dot.position.set(x, 0.002, z);
    dot.renderOrder = -1;
    scene.add(dot);

    const label = labels.querySelector<HTMLElement>(`[data-id="${s.id}"]`)!;
    return { s, model, root: g, x, z, height, stem, stemMat, fade: 1, label, size: { w: 0, h: 0 }, lead: 0 };
  });

  // ── your own plasma ─────────────────────────────────────────
  const probe = new THREE.Group();
  const probeStem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), inkLine(0.9));
  const probeBall = new THREE.Mesh(new THREE.SphereGeometry(0.17, 32, 20), new THREE.MeshBasicMaterial({ color: '#111' }));
  const probeRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.28, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#111', side: THREE.DoubleSide }));
  probe.add(probeStem, probeBall, probeRing);
  probe.visible = false;
  scene.add(probe);
  let probeHeight = 0;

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
  for (let k = 6; k <= 33; k += 3) fixed.push(tick(`10${sup(k)}`, 'tick', wx(k), ZF, -50, 12));
  for (let k = -1; k <= 4; k++) fixed.push(tick(fmtTemp(10 ** k), 'tick', X0, wz(k), -100, -50));
  fixed.push(tick('Electron density, per m³', 'axis', 0, ZF, -50, 150));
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
  controls.dampingFactor = 0.09;
  controls.zoomToCursor = true;
  controls.maxPolarAngle = 86 * DEG;
  controls.minDistance = 3.4;
  controls.rotateSpeed = 0.6;
  let W = 1, H = 1, dpr = Math.min(devicePixelRatio, 2);
  let flat = 0, flatGoal = 0, ox = 0, oy = 0;
  let selected: Item | null = null;
  let hovered: Item | null = null;
  let panel = { w: 0, h: 0 };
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
    const from = current();
    from.theta = to.theta + Math.atan2(Math.sin(from.theta - to.theta), Math.cos(from.theta - to.theta));
    // near the top-down view the compass angle is arbitrary, so do not spin through it
    if (from.phi < 0.02) from.theta = to.theta;
    tween = { from, to, t: 0, dur: still ? 0 : dur };
    if (still) apply(to);
  }
  const topOf = (it: Item, fl: number) => it.height * SY * (1 - fl) + 0.02;

  /** The whole map, fitted into the part of the screen that a side panel (right) or sheet (bottom) leaves free. */
  function homeView(fl = flatGoal, side = 0, sheet = 0): View {
    const tall = W / H < 0.85;
    const v: View = {
      target: new THREE.Vector3(0, fl ? 0 : 1.2, 0),
      r: 40,
      phi: fl ? 1e-4 : (tall ? 44 : 59) * DEG,
      theta: fl ? 0 : (tall ? 76 : 10) * DEG,
      flat: fl,
      ox: 0,
      oy: 0,
    };
    // back away until every corner and every plasma is in view
    const pts = [[X0, ZF], [X1, ZF], [X0, ZB], [X1, ZB]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    for (const it of items) pts.push(new THREE.Vector3(it.x, topOf(it, fl) + (fl ? 0 : 1.1), it.z - (fl ? 0.9 : 0)));
    const cam = camera.clone();
    cam.clearViewOffset();
    const top = 1 - (2 * (sheet ? 40 : fl ? 96 : W < 700 || tall ? 150 : 74)) / H;
    let lo = 10, hi = 170;
    let mid = { x: 0, y: 0 };
    for (let i = 0; i < 22; i++) {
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
      const padX = W < 700 ? (fl ? 0.21 : 0.17) : 0.12, wide = 2 - 2 * padX - (2 * side) / W, low = 1 - (2 * (sheet ? sheet + 24 : fl ? 112 : 92)) / H;
      if (x1 - x0 < wide && y1 - y0 < top + low) hi = r;
      else lo = r;
      mid = { x: (x0 + x1) / 2 + side / W, y: (y0 + y1) / 2 - (top - low) / 2 };
    }
    v.r = hi;
    v.ox = (mid.x * W) / 2;
    v.oy = (-mid.y * H) / 2;
    return v;
  }
  function focusView(it: Item): View {
    const wide = W > 760;
    const fl = flatGoal;
    const t = new THREE.Vector3(it.x, topOf(it, fl), it.z);
    const free = wide ? Math.min(W - panel.w, H * 1.15) : Math.min(W, (H - panel.h) * 1.1);
    const r = (6.8 * H) / Math.max(free, 120) / 1.05;
    const c = current();
    const theta = fl ? 0 : Math.max(-35 * DEG, Math.min(35 * DEG, c.theta));
    return { target: t, r: Math.max(r, 3.4), phi: fl ? 1e-4 : 74 * DEG, theta, flat: fl, ox: wide ? panel.w / 2 : 0, oy: wide ? 0 : panel.h / 2 };
  }
  function probeView(): View {
    const v = W > 760 ? homeView(flatGoal, panel.w) : homeView(flatGoal, 0, panel.h);
    // beside a panel the whole map needs more distance than usual; without this the controls pull the camera back in
    controls.maxDistance = Math.max(homeR, v.r) * 1.5;
    return v;
  }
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
    const hv = homeView();
    homeR = hv.r;
    controls.maxDistance = homeR * 1.5;
    const to = selected ? focusView(selected) : probe.visible ? probeView() : hv;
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
      if (it.fade < 0.05) continue;
      const d = ray.ray.distanceToPoint(it.root.position), along = tmp.copy(it.root.position).sub(ray.ray.origin).dot(ray.ray.direction);
      if (d < 0.9 && along < best) {
        best = along;
        item = it;
      }
    }
    let floorHit = null;
    if (!item && ray.ray.intersectPlane(plane, hit) && hit.x >= X0 && hit.x <= X1 && hit.z <= ZF && hit.z >= ZB)
      floorHit = { x: hit.x, z: hit.z, n: hit.x / SX + 19.5, T: -hit.z / SZ + 1.6 };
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
  canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 600 || e.button !== 0) return;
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
      if (fresh) passing = e.deltaY > 0 && atEnd && !e.ctrlKey && !selected;
      if (passing) e.stopImmediatePropagation();
      else cancel();
    },
    { capture: true, passive: true },
  );
  for (const it of items) {
    it.label.addEventListener('click', () => events.onSelect(it.s.id));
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
        THREE.MathUtils.clamp(controls.target.y, 0, 8),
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
    for (const it of items) {
      let goal = 1;
      if (dir && it !== selected) {
        // step aside if standing in the line of sight, otherwise become a pale ghost
        const rel = tmp.copy(it.root.position).sub(camera.position), along = rel.dot(dir);
        goal = along > 0 && along < reach + 1.5 && rel.addScaledVector(dir, -along).length() < 2.8 ? 0 : 0.14;
      }
      it.fade += (goal - it.fade) * ease;
      if (Math.abs(goal - it.fade) < 0.004) it.fade = goal;
      it.model.setFade(it.fade);
      const y = topOf(it, flat);
      it.root.position.set(it.x, y, it.z);
      it.root.quaternion.copy(q0).slerp(qFlat, flat);
      it.stem.scale.y = Math.max(y - 0.8 * SIZE * (1 - flat), 0.001);
      it.stem.visible = flat < 0.9;
      it.stemMat.opacity = 0.8 * Math.max(it.fade, 0.12) * (1 - flat);
      const px = (SIZE * H) / Math.tan(13 * DEG) / Math.max(camera.position.distanceTo(it.root.position), 1);
      it.model.own.uSteps.value = THREE.MathUtils.clamp(px / 6, 30, 64);
      for (const u of it.model.updates) u(shared.uTime.value);
    }
    if (probe.visible) {
      const y = Math.max(probeHeight * SY * (1 - flat), 0.02);
      probeBall.position.y = y;
      probeStem.scale.y = y;
    }
  }

  function layout() {
    // plasma names: nearest first, and a name gives way if it would cover another
    const taken: [number, number, number, number][] = [];
    const right = W > 760 && (selected || probe.visible) ? W - panel.w : W;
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
      // above; if that is taken, underneath; then to either side; then raised over the crowd, on a thin line
      const above = at(0, TOP[it.s.id] ?? 1.08);
      let p = above, lead = 0;
      if (!above.free) {
        const beside = SPOTS.map(([dx, dy]) => at(dx, dy)).find((s) => s.free && s.ok);
        if (beside) p = beside;
        else
          for (let up = 6; up <= 120 && !p.free; up += 6)
            if (free(above.x, above.y - up)) {
              p = { ...above, y: above.y - up, free: true };
              lead = up;
            }
      }
      const { x, y } = p;
      if (it.lead !== lead) it.label.style.setProperty('--lead', `${(it.lead = lead)}px`);
      const show = p.ok && (it === hovered || (it.fade > 0.6 && p.free && !selected));
      place(it.label, x, y, show);
      if (show) taken.push([x - 2, y - 1, x + w + 2, y + h + 1]);
    }
    const hush = selected ? 'hush' : '';
    if (ticks.dataset.state !== hush) ticks.dataset.state = hush;
    const discs = items.filter((it) => it.fade > 0.5).map((it) => {
      const q = project(it.root.position);
      return { x: q.x, y: q.y, r: ((SIZE * H) / 2 / Math.tan(13 * DEG) / camera.position.distanceTo(it.root.position)) * 1.05 };
    });
    for (const t of [...fixed, ...lensTicks]) {
      const p = project(t.at);
      // a line's label steps aside when a plasma stands in front of it
      if (t.el.className === 'contour' && discs.some((d) => Math.hypot(d.x - p.x, d.y - (p.y - 10)) < d.r + 8)) p.ok = false;
      place(t.el, t.el.className === 'axis' ? Math.max(p.x, t.dx < -100 ? 136 : 0) : p.x, p.y, p.ok);
      t.el.style.translate = `${t.dx}% ${t.dy}%`;
    }
  }

  let visible = true, raf = 0, last = 0, slow = 0;
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    step(dt);
    // solids first into a depth map, so glows know what stands in front of them
    camera.layers.set(1);
    renderer.setRenderTarget(depthRT);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    layout();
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
    /** Fly to a plasma. `p` is the size of the panel that will cover part of the map. */
    select(id: string, p: { w: number; h: number }) {
      panel = p;
      probe.visible = false;
      setSelected(id);
      controls.enableRotate = !flatGoal;
      if (selected) fly(focusView(selected), 1.5);
    },
    setProbe(v: { n: number; T: number; L: number }, p: { w: number; h: number }, move: boolean) {
      panel = p;
      setSelected(null);
      probe.visible = true;
      probe.position.set(wx(Math.log10(v.n)), 0.004, wz(Math.log10(v.T)));
      probeHeight = Math.log10(compute(v).sizeRatio);
      setGuide(probe.position.x, probe.position.z);
      if (move) fly(probeView(), 1);
    },
    clear() {
      setSelected(null);
      probe.visible = false;
      setGuide(null);
      fly(homeView(), 1.4);
    },
    setLens(k: LensKey) {
      lens = k;
      lensGoal.set(LENSES[k].a, LENSES[k].b, LENSES[k].c);
      makeLensTicks();
    },
    setFlat(on: boolean) {
      flatGoal = on ? 1 : 0;
      controls.enableRotate = !on;
      controls.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      controls.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
      const hv = homeView();
      homeR = hv.r;
      controls.maxDistance = homeR * 1.5;
      fly(selected ? focusView(selected) : probe.visible ? probeView() : hv, 1.5);
    },
    zoom(k: number) {
      const c = current();
      fly({ ...c, flat: flatGoal, r: THREE.MathUtils.clamp(c.r * k, controls.minDistance, controls.maxDistance) }, 0.35);
    },
  };
}
export type PlasmaMap = ReturnType<typeof createMap>;
