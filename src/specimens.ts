// The little models. Apparatus is white with black ink outlines; only the plasma has colour.
// Each model fits in a sphere of radius about 1 and stands upright facing +z.
import * as THREE from 'three';
import type { Specimen } from './zoo.ts';
import { cloud, reshape, specks, threads, type Own, type Shared } from './volume.ts';

const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
type Seg = [THREE.Vector3, THREE.Vector3, number, number?];
/** The same, but each piece knows how far along it is, from s0 to s1. */
const run = (pts: THREE.Vector3[], w: number, s0: number, s1: number): Seg[] => chain(pts, w).map(([a, b], i, all) => [a, b, w, s0 + ((s1 - s0) * (i + 1)) / all.length]);
const chain = (pts: THREE.Vector3[], w = 1): Seg[] => pts.slice(1).map((p, i) => [pts[i]!, p, w]);

/** Drawing tools for one specimen. Everything made here fades together. */
class Kit {
  group = new THREE.Group();
  own: Own;
  updates: ((t: number) => void)[] = [];
  signal?: (through: boolean) => void;
  private inks: THREE.LineBasicMaterial[] = [];
  private outline: THREE.ShaderMaterial;
  constructor(
    private shared: Shared,
    private s: Specimen,
  ) {
    this.own = { uFade: { value: 1 }, uSteps: { value: 24 }, uLight: { value: new THREE.Vector4() }, uReach: { value: 1 }, uLightCol: { value: new THREE.Color(s.tint[1]) } };
    this.outline = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...this.own },
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        uniform vec2 uRes; uniform float uPx;
        void main() {
          vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          vec2 n = (projectionMatrix * vec4(normalMatrix * normal, 0.)).xy * uRes;
          c.xy += n / (length(n) + 1e-5) * uPx * clamp(14. / c.w, .45, 1.25) * 2. / uRes * c.w;
          gl_Position = c;
        }`,
      fragmentShader: `uniform float uFade; void main() { gl_FragColor = vec4(vec3(mix(1., .07, uFade)), 1.); }`,
    });
  }
  setFade(f: number) {
    this.own.uFade.value = f;
    for (const m of this.inks) m.opacity = (m.userData.o as number) * f;
    this.group.visible = f > 0.02;
  }
  /** The plasma lights up the apparatus round it, from this point. `strength` may change with time. */
  light(at: THREE.Vector3, reach: number, strength: number | ((t: number) => number) = 0.6, colour?: string) {
    const w = V(0, 0);
    this.own.uReach.value = reach;
    if (colour) this.own.uLightCol.value.set(colour);
    this.updates.push((t) => {
      this.group.localToWorld(w.copy(at));
      this.own.uLight.value.set(w.x, w.y, w.z, typeof strength === 'number' ? strength : strength(t));
    });
  }
  specks(count: number, size: number, motion: string, colour = this.s.tint[1]) {
    return specks(this.shared, this.own, count, size, colour, motion);
  }
  add<T extends THREE.Object3D>(o: T, pos?: THREE.Vector3, rot?: [number, number, number]): T {
    if (pos) o.position.copy(pos);
    if (rot) o.rotation.set(...rot);
    this.group.add(o);
    return o;
  }
  /** Solid part. `open` surfaces are drawn on both sides and get no outline hull. */
  solid(geo: THREE.BufferGeometry, { color = '#ffffff', open = false, flat = false, edges = 0 } = {}): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.own, uCol: { value: new THREE.Color(color) } },
      side: open ? THREE.DoubleSide : THREE.FrontSide,
      defines: flat ? { FLAT: 1 } : {},
      vertexShader: `varying vec3 vN; varying vec3 vV; void main() { vec4 m = modelViewMatrix * vec4(position, 1.); vV = m.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * m; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCol, uLightCol; uniform vec4 uLight; uniform float uFade, uReach; varying vec3 vN; varying vec3 vV;
        void main() {
          #ifdef FLAT
          vec3 n = normalize(cross(dFdx(vV), dFdy(vV)));
          #else
          vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
          #endif
          float l = dot(n, normalize(vec3(-.45, .8, .55)));
          vec3 c = uCol * (.9 + .12 * l);
          c += .1 * pow(max(dot(n, normalize(vec3(-.35, .6, .8))), 0.), 24.); // a soft highlight
          vec3 to = (viewMatrix * vec4(uLight.xyz, 1.)).xyz - vV; float far_ = length(to) / uReach;
          float lit = uLight.w * exp(-far_ * far_) * (.3 + .7 * max(dot(n, normalize(to)), 0.));
          c *= mix(vec3(1.), uLightCol * .55 + .5, clamp(lit, 0., 1.)); // coloured light on white
          gl_FragColor = vec4(mix(vec3(1.), c, uFade), 1.);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.layers.enable(1); // also drawn into the depth map the glows read
    if (!open) mesh.add(new THREE.Mesh(geo, this.outline));
    if (edges) mesh.add(this.edges(geo, edges));
    return mesh;
  }
  /** Clear part: only its silhouette is inked. */
  glass(geo: THREE.BufferGeometry, ink = 0.75): THREE.Mesh {
    const m = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { ...this.own, uInk: { value: ink } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `varying vec3 vN; varying vec3 vV; void main() { vec4 m = modelViewMatrix * vec4(position, 1.); vV = m.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * m; }`,
        fragmentShader: `uniform float uFade, uInk; varying vec3 vN; varying vec3 vV; void main() { float f = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(.07), (smoothstep(.8, 1., f) * uInk + .012) * uFade); }`,
      }),
    );
    m.renderOrder = 3;
    return m;
  }
  ink(o = 1): THREE.LineBasicMaterial {
    const m = new THREE.LineBasicMaterial({ color: '#111111', transparent: true, opacity: o });
    m.userData.o = o;
    this.inks.push(m);
    return m;
  }
  edges(geo: THREE.BufferGeometry, angle = 30, o = 0.9) {
    return new THREE.LineSegments(new THREE.EdgesGeometry(geo, angle), this.ink(o));
  }
  line(pts: THREE.Vector3[], o = 0.9) {
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.ink(o));
  }
  ring(r: number, y: number, o = 0.9, axis: 'y' | 'z' | 'x' = 'y') {
    const pts = Array.from({ length: 73 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2;
      const c = Math.cos(a) * r, s = Math.sin(a) * r;
      return axis === 'y' ? V(c, y, s) : axis === 'z' ? V(c, s, y) : V(y, c, s);
    });
    return this.line(pts, o);
  }
  cloud(half: [number, number, number], gain: number, medium: string, tint: readonly string[] = this.s.tint) {
    return cloud(this.shared, this.own, tint, half, gain, medium);
  }
  threads(half: [number, number, number], segs: Seg[], r: number, halo: number, flicker?: string, tint: readonly string[] = this.s.tint) {
    return threads(this.shared, this.own, tint, half, segs, r, halo, flicker);
  }
  get uTime() {
    return this.shared.uTime;
  }
  get noise() {
    return this.shared.uNoise;
  }
}

const cyl = (r: number, h: number, r2 = r, n = 72) => new THREE.CylinderGeometry(r2, r, h, n);
const ball = (r: number) => new THREE.SphereGeometry(r, 48, 32);
const tube = (pts: THREE.Vector3[], r: number, n = 200, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), n, r, 16, closed);

const BUILD: Record<string, (k: Kit) => void> = {
  'solar-wind'(k) {
    const g = k.add(new THREE.Group(), undefined, [0.42, 0, 0.12]);
    g.add(k.solid(ball(0.16)));
    g.add(k.cloud([0.6, 0.6, 0.6], 5, `float r = length(p); d = exp(-max(r - .16, 0.) * 13.) * smoothstep(.6, .4, r); col = mix(uC, vec3(1., .62, .2), smoothstep(.2, .4, r));`));
    g.add(k.ring(1.02, 0, 0.35));
    const earth = k.solid(ball(0.055));
    earth.position.set(Math.cos(0.5) * 1.02, 0, Math.sin(0.5) * 1.02);
    g.add(earth);
    // the Earth's field: squeezed on the side facing the Sun, drawn out into a tail behind
    const bubble = new THREE.Group();
    bubble.position.copy(earth.position);
    bubble.rotation.y = -0.5;
    for (const [size, tail] of [[0.12, 0.2], [0.17, 0.42]] as const)
      for (const up of [1, -1])
        for (const side of [-1, 1])
          bubble.add(k.line(Array.from({ length: 25 }, (_, i) => {
            const a = (i / 24) * Math.PI, q = Math.sin(a) ** 2;
            return V(side * q * (side < 0 ? size * 0.8 : tail), up * Math.sin(a) * Math.abs(Math.cos(a / 2)) * size * 0.95, 0);
          }), 0.55));
    g.add(bubble);
    const N = 1500;
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      a[i * 3] = (i * 0.61803) % 1;
      a[i * 3 + 1] = (Math.floor(i % 4) / 4) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.2;
      a[i * 3 + 2] = Math.sin(i * 78.233) * 0.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(a, 3));
    geo.boundingSphere = new THREE.Sphere(V(0, 0), 1.4);
    const pts = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uTime: k.uTime, uFade: k.own.uFade, uPx: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float uTime; varying float vR;
          void main() {
            float s = fract(position.x + uTime * .035); vR = s;
            float r = mix(.18, 1.22, s), an = position.y + r * 3.4 - uTime * .12;
            vec3 q = vec3(cos(an) * r, position.z * r * .22, sin(an) * r);
            vec3 e = q - vec3(cos(.5) * 1.02, 0., sin(.5) * 1.02), out_ = vec3(cos(.5), 0., sin(.5));
            float ahead = dot(e, out_); // stand off in front, close up slowly behind
            vec3 side = e - out_ * ahead; float w = .17 * smoothstep(-.17, .02, ahead) * smoothstep(.75, .1, ahead), d = length(side);
            q += side / max(d, 1e-3) * max(w - d, 0.);
            vec4 m = modelViewMatrix * vec4(q, 1.);
            gl_Position = projectionMatrix * m;
            gl_PointSize = clamp(projectionMatrix[1][1] * 11. / -m.z, 1.4, 7.);
          }`,
        fragmentShader: `uniform float uFade; varying float vR; void main() { float r = length(gl_PointCoord - .5); if (r > .5) discard; vec3 c = mix(vec3(.93, .62, .2), vec3(.32), smoothstep(0., .3, vR)); gl_FragColor = vec4(c, uFade * .75 * smoothstep(0., .06, vR) * smoothstep(1., .75, vR)); }`,
      }),
    );
    pts.renderOrder = 2;
    g.add(pts);
  },

  nebula(k) {
    k.add(
      k.cloud([1.25, 1, 1.1], 3.6, /* glsl */ `
        vec3 q = wob(p * .42 + vec3(.1, .37, 0.), .16, uTime * .012);
        vec3 w = nz(q * .8 + uTime * .003).rgb - .5;
        float a = nz(q + w * .5).r, b = nz(q * 2.3 + w * .7).g;
        float r = length(p * vec3(.82, 1.08, .95));
        float m = a * .75 + b * .35;
        float hole = smoothstep(.02, .42, length(p - vec3(.08, .1, .25)));
        d = pow(smoothstep(.5, 1.15, m + .68 - r * .78), 1.6) * 1.5 * smoothstep(1., .7, r) * mix(.25, 1., hole) * (.25 + 1.5 * smoothstep(.35, .75, b));
        d += smoothstep(.62, .3, r) * .06;
        float teal = smoothstep(.85, .2, r + (b - .5) * .8);
        col = mix(mix(uA, uB, smoothstep(.45, .8, a)), uC, teal);
        col = mix(col, vec3(1., .97, .95), smoothstep(.34, .0, length(p - vec3(.08, .1, .25))) * .8);`),
    );
    for (const [x, y, z, r] of [[0.05, 0.09, 0.28, 0.026], [0.12, 0.13, 0.25, 0.02], [0.1, 0.05, 0.3, 0.018], [0.15, 0.08, 0.22, 0.016], [-0.55, 0.42, 0.3, 0.014], [0.68, -0.32, 0.2, 0.014], [-0.4, -0.5, 0.4, 0.012], [0.5, 0.58, 0.1, 0.012]] as const)
      k.add(k.solid(new THREE.SphereGeometry(r * 0.8, 16, 12), { color: '#111111' }), V(x, y, z));
  },

  aurora(k) {
    k.add(k.solid(cyl(1.02, 0.07), { edges: 40 }), V(0, -0.78));
    for (const [x, z, h] of [[-0.75, 0.25, 0.2], [-0.6, 0.42, 0.27], [-0.44, 0.3, 0.17], [0.52, 0.5, 0.24], [0.68, 0.34, 0.18], [0.36, 0.62, 0.15], [-0.2, 0.7, 0.13]] as const)
      k.add(k.solid(new THREE.ConeGeometry(h * 0.32, h, 24)), V(x, -0.745 + h / 2, z));
    const curtain = (z: number, ph: number, amp: number) => /* glsl */ `{
      float zc = ${z.toFixed(2)} + .2 * sin(p.x * 2.7 + uTime * .22 + ${ph.toFixed(1)}) + .07 * sin(p.x * 6.1 - uTime * .17 + ${ph.toFixed(1)});
      float s = p.z - zc, y = (p.y + .42) / 1.25;
      float ray = nz(vec3(p.x * .55 + uTime * .014 + ${ph.toFixed(1)}, .3, uTime * .02)).g;
      ray *= .72 + .5 * smoothstep(.35, 1., sin(p.x * 2.2 - uTime * .85 + ${ph.toFixed(1)})); // brightness runs along the curtain
      float fine = nz(vec3(p.x * 2.6 + .1 * sin(uTime * .3), .7, uTime * .05 + ${ph.toFixed(1)})).r;
      float v = smoothstep(0., .07, y + (ray - .5) * .1) * exp(-max(y, 0.) * mix(4.6, 1.5, ray));
      float q = exp(-s * s * 240.) * v * (.25 + 1.1 * ray) * (.45 + 1.1 * fine) * ${amp.toFixed(2)} * smoothstep(1.12, .7, abs(p.x));
      d += q; hs += q * y; }`;
    k.add(
      k.cloud([1.15, 0.88, 0.62], 13, `float hs = 0.; ${curtain(0.05, 0, 1)} ${curtain(-0.28, 2.1, 0.55)} float y = hs / max(d, 1e-4); col = mix(mix(uC, uB, smoothstep(.0, .16, y)), uA, smoothstep(.34, .72, y)); d *= smoothstep(.88, .6, p.y);`),
      V(0, 0.02),
    );
    // electrons streaming down the field lines, and the field lines themselves
    for (const x of [-0.72, -0.24, 0.24, 0.72]) k.add(k.line([V(x * 1.12, 1.02, -0.1), V(x * 1.04, 0.3, -0.05), V(x, -0.42, 0)], 0.16));
    k.add(k.specks(150, 0.011, /* glsl */ `
      float f = fract(h.y + t * (.35 + .3 * h.x)); q.x = (h.x * 2. - 1.) * .95; q.y = mix(1., -.4, f);
      q.z = (h.z > .5 ? .05 : -.28) + .2 * sin(q.x * 2.7 + t * .22 + (h.z > .5 ? 0. : 2.1)) + .07 * sin(q.x * 6.1 - t * .17 + (h.z > .5 ? 0. : 2.1));
      a = .55 * smoothstep(0., .25, f) * smoothstep(1., .85, f);`, '#2f9e5a'));
    k.light(V(0, -0.1, 0), 1.0, (t) => 0.5 + 0.12 * Math.sin(t * 0.9));
  },

  corona(k) {
    k.add(k.solid(ball(0.4), { color: '#111111' }));
    k.add(
      k.cloud([1.25, 1.25, 1.25], 4.6, /* glsl */ `
        float r = length(p); vec3 n = p / r;
        if (r > .395 && r < 1.25 && tSolid > 1e5) { // the Moon hides whatever is in front of or behind it
          float a = nz(n * .33 + vec3(.2, .5, uTime * .004)).r;
          float b = nz(n * 1.5 + n.yzx * .12 * (r - uTime * .06)).g * .7 + nz(n * 2.6 - n * (uTime * .035 - r * .3)).r * .3;
          float belt = pow(1. - abs(n.y * .92 + n.x * .28), 1.5);
          float str = smoothstep(.35, .85, a * .6 + belt * .5) ;
          d = exp(-(r - .4) * mix(9., 2.6, str)) * (.15 + 1.9 * smoothstep(.3, .8, b)) * mix(.7, 1.15, str) * smoothstep(1.24, .7, r);
          col = mix(uB, uA, smoothstep(.4, .85, r)); col = mix(col, uC, smoothstep(.5, .4, r) * .6);
          float loop_ = smoothstep(.6, .78, nz(n * 1.15 + vec3(.3, uTime * .008, .7)).b) * smoothstep(.475 + .02 * sin(uTime * .7), .41, r);
          d += loop_ * 4.; col = mix(col, vec3(1., .32, .42), loop_);
        }`),
    );
  },

  flame(k) {
    k.add(k.solid(cyl(0.2, 0.62), { edges: 40 }), V(0, -0.62));
    k.add(k.solid(new THREE.SphereGeometry(0.19, 40, 16, 0, Math.PI * 2, 0, 0.5).scale(1, 0.35, 1), { color: '#fff6e4' }), V(0, -0.372)); // melted wax
    k.add(k.solid(cyl(0.018, 0.13, 0.014, 12), { color: '#222222' }), V(0, -0.25));
    k.add(k.solid(new THREE.SphereGeometry(0.017, 12, 10), { color: '#ff5a1f' }), V(0, -0.185));
    k.light(V(0, 0.05, 0), 0.62, (t) => 0.85 + 0.1 * Math.sin(t * 7.3) * Math.sin(t * 2.9));
    k.add(
      k.cloud([0.42, 0.72, 0.42], 9, /* glsl */ `
        float y = (p.y + .5) / 1.05;
        vec2 sway = ((nz(vec3(.1, p.y * .3 - uTime * .3, .3)).rg - .5) * .2 + (nz(vec3(.6, p.y * .9 - uTime * .75, .1)).rg - .5) * .07) * smoothstep(.12, 1., y);
        y /= 1. + .1 * sin(uTime * 1.7) * sin(uTime * .63) + .05 * sin(uTime * 8.1); // it stretches and shrinks
        float r = length(p.xz - sway);
        float R = .235 * pow(clamp(y, 0., 1.), .42) * pow(clamp(1. - y, 0., 1.), .75) * 1.5 * (1. + .09 * y * sin(p.y * 13. - uTime * 11.)) + 1e-3; // hot gas rises past in waves
        float x = r / R, in_ = step(0., y) * step(y, 1.);
        d = smoothstep(1., .55, x) * in_ * mix(.55, 1.3, smoothstep(.1, .45, y)) + exp(-max(r - R, 0.) * 16.) * .045 * in_ * smoothstep(.0, .3, y) * smoothstep(1., .8, y);
        col = mix(uB, uA, smoothstep(1., .5, x)); col = mix(col, uC, smoothstep(.62, .1, x) * smoothstep(.12, .4, y));
        d *= 1. - .55 * exp(-pow(length(vec2(r / .05, (y - .13) / .1)), 2.)); // dark round the wick, where wax vapour has not burnt yet
        float blue = smoothstep(.3, .04, y); col = mix(col, vec3(.22, .42, 1.), blue * .9); d *= mix(1., .75, blue);`),
      V(0, 0.18),
    );
  },

  neon(k) {
    // "Ne", bent from two pieces of tube
    const N = [V(-0.86, -0.5), V(-0.86, 0.1), V(-0.84, 0.5), V(-0.76, 0.52), V(-0.5, 0.02), V(-0.26, -0.47), V(-0.18, -0.46), V(-0.16, -0.05), V(-0.16, 0.52)];
    const e = [V(0.12, -0.16), V(0.45, -0.13), V(0.72, -0.08), V(0.7, 0.12), V(0.46, 0.22), V(0.2, 0.08), V(0.13, -0.2), V(0.26, -0.45), V(0.52, -0.5), V(0.78, -0.36)];
    const segs: Seg[] = [];
    for (const [pts, n] of [[N, 26], [e, 30]] as const) {
      const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      segs.push(...chain(c.getSpacedPoints(n)));
      k.add(k.glass(new THREE.TubeGeometry(c, 140, 0.066, 18), 0.8));
      for (const [at, s] of [[0, -1], [1, 1]] as const) {
        const p = c.getPoint(at), t = c.getTangent(at).multiplyScalar(s);
        const cap = k.add(k.solid(cyl(0.072, 0.12, 0.072, 32), { color: '#2a2a2a' }), p.clone().addScaledVector(t, 0.05));
        cap.quaternion.setFromUnitVectors(V(0, 1), t);
      }
    }
    k.add(k.threads([1.45, 1.05, 0.5], segs, 0.05, 0.13, `.97 + .03 * sin(uTime * 38.) - .3 * step(.992, sin(uTime * .9)) * step(0., sin(uTime * 61.))`));
    k.light(V(0, 0, 0), 1.0, 0.8);
  },

  icp(k) {
    k.add(k.solid(cyl(0.98, 0.14), { edges: 40 }), V(0, -0.72));
    k.add(k.solid(cyl(0.6, 0.12), { edges: 40 }), V(0, -0.59));
    k.add(k.solid(cyl(0.54, 0.025), { color: '#d9d9d9', edges: 40 }), V(0, -0.51)); // wafer
    k.add(k.glass(new THREE.CylinderGeometry(0.88, 0.88, 1.0, 72, 1, true), 0.85), V(0, -0.15));
    k.add(k.ring(0.88, 0.35));
    k.add(k.ring(0.94, 0.375));
    k.add(k.ring(0.94, 0.425));
    const coil = Array.from({ length: 90 }, (_, i) => {
      const a = (i / 89) * Math.PI * 2 * 3, r = 0.14 + (i / 89) * 0.6;
      return V(Math.cos(a) * r, 0.52, Math.sin(a) * r);
    });
    k.add(k.solid(tube([V(0.14, 0.86), V(0.14, 0.62), ...coil], 0.036, 420)));
    for (const end of [V(0.14, 0.86), coil[89]!]) k.add(k.solid(new THREE.SphereGeometry(0.036, 16, 12)), end);
    k.add(
      k.cloud([0.87, 0.46, 0.87], 3.6, /* glsl */ `
        float r = length(p.xz), y = p.y;
        float side = smoothstep(.86, .56, r), top = smoothstep(.45, .32, y);
        float bot = mix(smoothstep(-.46, -.3, y), smoothstep(-.33, -.17, y), smoothstep(.68, .56, r)); // dark sheath over the wafer
        float hot = exp(-(pow((r - .46) / .2, 2.) + pow((y - .2) / .17, 2.)));
        float an = atan(p.z, p.x), n = nz(wob(p * .5, .4, uTime * .05) + vec3(0., uTime * .03, 0.)).r;
        hot *= .9 + .16 * sin(uTime * 3.1) + .25 * (nz(vec3(cos(an - uTime * .35), sin(an - uTime * .35), y) * .4).g - .5);
        d = side * top * bot * (.42 + .9 * hot + .6 * (n - .5));
        col = ramp(.3 + .62 * hot + .3 * (n - .5));`),
      V(0, -0.1),
    );
    // ions cross the dark sheath and hit the wafer straight on
    k.add(k.specks(260, 0.011, /* glsl */ `
      float f = fract(h.y + t * (.5 + .25 * h.z)), r = .52 * sqrt(h.x), b = h.z * 6.283;
      q = vec3(cos(b) * r, mix(-.2, -.5, f * f), sin(b) * r); a = .9 * smoothstep(0., .25, f);`, '#8a2fc0'));
    k.light(V(0, 0.05, 0), 0.95, (t) => 0.7 + 0.08 * Math.sin(t * 3.1));
  },

  hall(k) {
    const g = k.add(new THREE.Group(), V(-0.28, 0, -0.2), [0, 0.92, 0]);
    const P = (r: number, z: number) => new THREE.Vector2(r, z);
    const body = new THREE.LatheGeometry([P(0.001, -0.3), P(0.8, -0.3), P(0.8, 0.22), P(0.58, 0.22), P(0.58, -0.16), P(0.32, -0.16), P(0.32, 0.22), P(0.001, 0.22)], 96);
    const m = k.solid(body, { flat: true, edges: 40 });
    m.rotation.x = Math.PI / 2;
    g.add(m);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const c = k.solid(cyl(0.13, 0.44, 0.13, 40), { edges: 40 });
      c.rotation.x = Math.PI / 2;
      c.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, -0.04);
      g.add(c);
    }
    const cathode = k.solid(cyl(0.06, 0.34, 0.04, 32), { edges: 40 });
    cathode.position.set(0, 0.98, 0.24);
    cathode.rotation.x = 0.95;
    g.add(cathode);
    const plume = k.cloud([0.95, 0.95, 0.9], 5.2, /* glsl */ `
        float z = p.z + .75, r = length(p.xy); // z = 0 is the anode at the back of the channel
        float out_ = max(z - .3, 0.);
        float R = .45 - .3 * (1. - exp(-out_ * 2.2)), w = .085 + .2 * out_;
        float ring = exp(-pow((r - R) / w, 2.));
        float axis = exp(-pow(r / (.07 + .16 * out_), 2.)) * smoothstep(.12, .5, out_);
        float ang = atan(p.y, p.x), spin = ang - uTime * 1.5; // electrons drift round the ring
        float n = nz(vec3(p.xy / (1. + out_ * 1.6) * .9, p.z * .22 - uTime * .55)).r; // streaks thrown out with the ions
        float spoke = .62 + .55 * smoothstep(.3, .75, nz(vec3(cos(spin) * .62, sin(spin) * .62, uTime * .06)).g);
        spoke *= .92 + .1 * sin(uTime * 2.3); // the whole engine breathes
        d = (ring * mix(1.35 * spoke, .75, smoothstep(.0, .25, out_)) + axis * .6) * exp(-out_ * 1.75) * smoothstep(0., .14, z) * (.5 + 1. * n) * smoothstep(1.65, 1.1, z) * smoothstep(.95, .6, r);
        col = ramp(.95 * ring * exp(-out_ * 3.5) + axis * .4 * exp(-out_) + .12);`);
    plume.position.z = 0.59;
    g.add(plume);
    g.add(k.specks(420, 0.01, /* glsl */ `
      float f = fract(h.y + t * (.55 + .2 * h.z)), b = h.x * 6.283, z = f * f * 1.35;
      float r = .45 + (h.z - .5) * .16 + (h.z - .72) * .75 * z; q = vec3(cos(b) * r, sin(b) * r, .02 + z);
      a = .8 * smoothstep(0., .08, f) * smoothstep(1., .55, f);`, '#1f6fd0'));
    // electrons from the cathode bend over to the plume and keep it neutral
    const bridge = new THREE.CatmullRomCurve3([V(0, 0.84, 0.34), V(0, 0.7, 0.5), V(0, 0.52, 0.62), V(0, 0.36, 0.86)]);
    const wisp = k.threads([0.3, 0.6, 0.6], chain(bridge.getPoints(9)).map(([a, b, w], i): Seg => [a.sub(V(0, 0.6, 0.6)), b.clone().sub(V(0, 0.6, 0.6)), w * 0.8, i / 9]), 0.012, 0.05, `.3 + .3 * sin(s * 9. - uTime * 6.)`);
    wisp.position.set(0, 0.6, 0.6);
    g.add(wisp);
    k.light(V(-0.02, 0, 0.12), 0.75, (t) => 0.75 + 0.08 * Math.sin(t * 2.3));
  },

  appj(k) {
    k.add(k.glass(new THREE.CylinderGeometry(0.15, 0.15, 0.9, 48, 1, true), 0.9), V(0, 0.5));
    k.add(k.ring(0.15, 0.05));
    k.add(k.solid(cyl(0.24, 0.26), { edges: 40 }), V(0, 0.93));
    for (const y of [0.52, 0.25]) k.add(k.solid(cyl(0.185, 0.09), { color: '#2a2a2a' }), V(0, y));
    k.add(k.line([V(0.18, 0.52), V(0.5, 0.52), V(0.5, 0.72)], 0.8));
    k.add(k.solid(cyl(0.72, 0.07), { edges: 40 }), V(0, -0.82));
    k.add(
      k.cloud([0.62, 0.86, 0.62], 10, /* glsl */ `
        float r = length(p.xz), y = p.y; // nozzle lip at y = .13, surface at y = -.71
        float s = clamp((.13 - y) / .84, 0., 1.);
        float R = mix(.105, .055, s) * step(-.72, y);
        float n = nz(vec3(p.x * .5, y * .35 + uTime * .35, p.z * .5)).r;
        float k1 = fract(uTime * .45), k2 = fract(uTime * .45 + .5);
        float b1 = exp(-pow((y - mix(.45, -.72, k1)) / .1, 2.)), b2 = exp(-pow((y - mix(.45, -.72, k2)) / .1, 2.));
        float col_ = exp(-pow(r / (R + .012), 2.)) * smoothstep(.72, .5, y);
        float foot = exp(-pow((y + .7) / .035, 2.)) * exp(-r * 6.5), ring = 0.;
        for (int i = 0; i < 2; i++) { float g = fract((i == 0 ? k1 : k2) + .04); ring += exp(-pow((r - g * 1.5) / .05, 2.)) * smoothstep(.34, .0, g) * step(g, .34); }
        foot += ring * 1.3 * exp(-pow((y + .7) / .03, 2.)) * (.6 + .8 * nz(vec3(p.xz * 1.6, uTime * .2)).g); // it runs outwards where it lands
        d = col_ * (.42 + .3 * n + 1.1 * (b1 + b2)) + foot * .9 + exp(-r * 13.) * .05 * smoothstep(.3, 0., y);
        d *= smoothstep(-.735, -.72, y);
        col = ramp(.25 + .75 * col_ * (.3 + b1 + b2));`),
      V(0, -0.07),
    );
    k.light(V(0, -0.45, 0), 0.65, (t) => 0.6 + 0.2 * Math.cos(t * 0.45 * 4 * Math.PI));
  },

  arc(k) {
    k.add(k.solid(cyl(0.085, 0.5), { edges: 60 }), V(0, 0.62));
    k.add(k.solid(new THREE.ConeGeometry(0.085, 0.22, 48).rotateX(Math.PI)), V(0, 0.26));
    k.add(k.glass(new THREE.CylinderGeometry(0.27, 0.2, 0.52, 48, 1, true), 0.95), V(0, 0.62));
    k.add(k.ring(0.2, 0.36));
    k.add(k.ring(0.27, 0.88));
    k.add(k.solid(new THREE.BoxGeometry(1.7, 0.13, 0.95), { edges: 30 }), V(0, -0.7));
    k.add(
      k.cloud([0.8, 0.46, 0.8], 7, /* glsl */ `
        float s = clamp((.3 - p.y) / .72, 0., 1.), r = length(p.xz);
        float R = .05 + .34 * pow(s, 1.25);
        float x = r / R, n = nz(vec3(p.xz * 1.1 / (.3 + s), p.y * .3 + uTime * .6)).r;
        d = exp(-x * x * 2.) * mix(2.4, .7, s) * smoothstep(.32, .29, p.y) + exp(-max(r - R * .8, 0.) * 7.) * .09 * smoothstep(.45, .1, p.y) * smoothstep(.8, .5, r);
        d *= (.62 + .75 * n) * (.95 + .05 * sin(uTime * 23.));
        col = ramp(1.35 * exp(-x * x * .9));`),
      V(0, -0.17),
    );
    // the pool of melted metal, and the drops that jump out of it
    k.add(k.solid(new THREE.SphereGeometry(0.27, 48, 16, 0, Math.PI * 2, 0, 0.7).scale(1, 0.16, 1), { color: '#ffb45e' }), V(0, -0.664));
    k.add(k.specks(90, 0.016, /* glsl */ `
      float rate = .45 + .4 * h.z, f = fract(h.y + t * rate), life = f / rate, b = h.x * 6.283 + floor(h.y + t * rate) * 2.4;
      float v = .45 + .75 * h.z; q = vec3(cos(b) * v * life * .7, -.6 + v * 1.5 * life - 1.5 * life * life, sin(b) * v * life * .7);
      a = step(-.63, q.y) * smoothstep(1., .5, f) * step(.55, fract(h.x * 7.));`, '#f07a18'));
    k.light(V(0, -0.2, 0), 0.8, (t) => 0.9 + 0.08 * Math.sin(t * 23));
  },

  lightning(k) {
    for (const [x, y, z, r] of [[-0.5, 0.78, 0, 0.24], [-0.18, 0.88, 0.06, 0.32], [0.2, 0.86, -0.04, 0.3], [0.52, 0.76, 0.03, 0.22], [0.04, 0.74, 0.16, 0.24], [-0.32, 0.7, 0.14, 0.2]] as const)
      k.add(k.solid(ball(r)), V(x, y, z)).scale.y = 0.72;
    k.add(k.solid(cyl(0.95, 0.07), { edges: 40 }), V(0, -0.9));
    // the path is new every time: these bends are shaken by a random amount
    const path = (turn: number): Seg[] => {
      let seed = 1 + ((turn * 7919 + 101) % 100003);
      const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646 - 0.5;
      for (let i = 0; i < 4; i++) rnd();
      const sh = (x: number, y: number, z = 0, a = 0.17) => V(x + rnd() * a, y + rnd() * a * 0.3, z + rnd() * a);
      const lean = rnd() * 0.5;
      const main = Array.from({ length: 13 }, (_, i) => {
        const u = i / 12;
        return i ? sh(0.02 + lean * u, 0.66 - 1.52 * u, 0, i === 12 ? 0 : 0.2) : V(0.02, 0.66);
      });
      const branch = (at: number, way: number, n: number, w: number) => {
        const from = main[at]!, pts = [from];
        for (let i = 1; i <= n; i++) pts.push(sh(from.x + way * i * 0.11, from.y - i * 0.13, from.z + rnd() * 0.1, 0.11));
        return run(pts, w, at / 12, at / 12 + n * 0.09);
      };
      return [...run(main, 1, 0, 1), ...branch(2, 1, 5, 0.5), ...branch(4, -1, 5, 0.55), ...branch(7, 1, 3, 0.42), ...branch(1, -1, 4, 0.4), ...branch(8, -1, 2, 0.36)];
    };
    // A dim leader steps down from the cloud. When it touches the ground a bright stroke runs back up the same
    // path, two weaker strokes follow, and the channel glows as it cools. Really this takes half a second or less.
    const P = 4.4;
    const bolt = k.add(
      k.threads([1.15, 1.2, 0.8], path(0), 0.03, 0.11, /* glsl */ `
        float T = mod(uTime, ${P.toFixed(1)}), front = floor(T / 1.1 * 16.) / 16.;
        if (T < 1.1) return step(s, front) * (.26 + .8 * exp(-(front - s) * 14.) * (1. - fract(T / 1.1 * 16.)));
        float up = step(1. - min(s, 1.), (T - 1.1) / .09);
        float main_ = exp(-(T - 1.1) * 4.5) * 1.6;
        float again = step(1.55, T) * exp(-max(T - 1.55, 0.) * 7.) * 1.1 + step(1.95, T) * exp(-max(T - 1.95, 0.) * 6.) * .9;
        return up * (main_ + again + .62 * smoothstep(4.35, 2.9, T));`),
    );
    let turn = 0;
    k.updates.push((t) => {
      const now = Math.floor(t / P);
      if (now !== turn) reshape(bolt, path((turn = now)));
    });
    k.light(V(0, 0.1, 0), 1.25, (t) => {
      const T = t % P;
      if (T < 1.1) return 0.06;
      return Math.min(1, 1.1 * Math.exp(-(T - 1.1) * 4.5) + (T > 1.55 ? 0.8 * Math.exp(-(T - 1.55) * 7) : 0) + (T > 1.95 ? 0.7 * Math.exp(-(T - 1.95) * 6) : 0) + 0.15);
    });
  },

  euv(k) {
    const g = k.add(new THREE.Group(), undefined, [0, -0.62, 0]); // turned so we look into the mirror
    const arc = Array.from({ length: 24 }, (_, i) => {
      const a = 0.17 + (i / 23) * 0.8;
      return new THREE.Vector2(Math.sin(a) * 1.05, -Math.cos(a) * 1.05);
    });
    const mirror = k.solid(new THREE.LatheGeometry(arc, 72), { open: true });
    mirror.rotation.z = -Math.PI / 2;
    g.add(mirror);
    for (const a of [0.17, 0.97]) g.add(k.ring(Math.sin(a) * 1.05, -Math.cos(a) * 1.05, 0.95, 'x'));
    // A drop falls into place, a weak pulse flattens it to a disc, and the main pulse turns the disc to plasma.
    // The real machine does this 50,000 times a second.
    const P = 2.6;
    const beam = k.threads([0.85, 0.2, 0.2], chain([V(-0.72, 0), V(0.75, 0)]), 0.011, 0.03, /* glsl */ `
      float f = mod(uTime, ${P.toFixed(1)}) / ${P.toFixed(1)};
      return .14 + .55 * exp(-f * 45.) + step(.36, f) * 1.4 * exp(-max(f - .36, 0.) * 22.);`, ['#ff6b5e', '#e5261b', '#e5261b']);
    beam.position.x = -0.78;
    g.add(beam);
    k.add(k.solid(cyl(0.09, 0.2, 0.05, 32), { edges: 40 }).rotateX(Math.PI), V(0, 1.02));
    const drops = Array.from({ length: 4 }, () => k.add(k.solid(new THREE.SphereGeometry(0.032, 20, 14))));
    const disc = k.add(k.solid(new THREE.SphereGeometry(1, 40, 24), { color: '#e9e9ee' }));
    disc.rotation.y = -0.62;
    k.updates.push((t) => {
      const f = (t % P) / P;
      drops.forEach((d, i) => d.position.set(0, (i + 1 - f) * 0.23, 0));
      disc.visible = f < 0.4;
      const grow = 1 - Math.exp(-f * 9), gone = 1 - Math.max(0, (f - 0.36) / 0.04);
      disc.scale.set(0.032 - 0.024 * grow, 0.032 + 0.085 * grow, 0.032 + 0.085 * grow).multiplyScalar(Math.max(gone, 0.01));
    });
    k.light(V(0, 0, 0), 0.95, (t) => {
      const f = (t % P) / P - 0.36;
      return f < 0 ? 0.12 : 0.12 + 0.88 * Math.exp(-f * 6);
    });
    k.add(
      k.cloud([0.62, 0.62, 0.62], 9, /* glsl */ `
        float f = mod(uTime, ${P.toFixed(1)}) / ${P.toFixed(1)}, age = f - .36, lit = step(0., age);
        float on = .2 + lit * 1.5 * exp(-max(age, 0.) * 5.5), g = lit * (1. - exp(-max(age, 0.) * 7.));
        vec3 q = p; q.xz = mat2(.81, .58, -.58, .81) * q.xz; // along the beam
        q.x += .16 * g; float r = length(q * vec3(.85, 1., 1.)); // it blows back towards the laser
        float n = nz(p * .8 / (.5 + g) + vec3(uTime * .05, 0., 0.)).r;
        float S = .075 + .1 * g;
        float front = exp(-pow((r - .1 - .42 * g) / (.03 + .05 * g), 2.)) * (1. - g) * lit * (.4 + 1.2 * n);
        d = (exp(-pow(r / S, 2.)) * 2.4 + exp(-r * mix(16., 7.5, g)) * .6 * (.3 + 1.4 * n) + front * .8) * on * smoothstep(.62, .45, r);
        col = ramp(exp(-pow(r / S, 2.) * .8) * 1.15 * min(on * 2.2, 1.) + .1 + .3 * front);`),
    );
    // tin ions flying off after each flash
    k.add(k.specks(130, 0.01, /* glsl */ `
      float age = mod(t, ${P.toFixed(1)}) - ${(P * 0.36).toFixed(3)}, c = h.y * 2. - 1., s = sqrt(1. - c * c), b = h.x * 6.283;
      q = vec3(cos(b) * s, c, sin(b) * s) * (.06 + max(age, 0.) * (.35 + .6 * h.z)); a = step(0., age) * smoothstep(.9, .1, age) * .8;`));
  },

  tokamak(k) {
    k.add(k.solid(cyl(0.15, 1.25), { edges: 40 }));
    const D = Array.from({ length: 40 }, (_, i) => {
      const a = (i / 40) * Math.PI * 2;
      return V(0.62 + 0.4 * Math.cos(a + 0.42 * Math.sin(a)), 0.62 * Math.sin(a));
    });
    const coil = tube(D, 0.03, 120, true);
    for (let i = 0; i < 12; i++) k.add(k.solid(coil), undefined, [0, (i / 12) * Math.PI * 2 + 0.13, 0]);
    for (const [r, y] of [[1.12, 0.3], [1.12, -0.3], [0.78, 0.74], [0.78, -0.74]] as const)
      k.add(k.solid(new THREE.TorusGeometry(r, 0.024, 12, 120).rotateX(Math.PI / 2)), V(0, y));
    k.add(
      k.cloud([0.98, 0.56, 0.98], 5, /* glsl */ `
        float rr = length(p.xz), an = atan(p.z, p.x);
        vec2 q = vec2(rr - .62, p.y / 1.62); q.x += q.y * q.y * .9;
        float r = length(q) / .265, th = atan(q.y, q.x);
        // A field line goes round the long way three times for each time round the short way. Ripples in the plasma
        // stretch along the lines, so they are drawn as functions of the angle that stays fixed along one.
        float line_ = 3. * th - an + uTime * .55;
        float fil = nz(vec3(cos(line_) * .55, sin(line_) * .55, r * .5 + uTime * .035)).g, fine = nz(vec3(cos(line_) * 1.35, sin(line_) * 1.35, r * .9 - uTime * .06)).r;
        fil = fil * .65 + fine * .35;
        float out_ = .65 + .5 * cos(th); // stronger on the outer side
        float edge = exp(-pow((r - .9 - .07 * (fil - .5)) / .09, 2.)) * (.1 + 1.9 * smoothstep(.42, .72, fil) * out_);
        float div = exp(-(pow((rr - .53) / .06, 2.) + pow((p.y + .43) / .05, 2.))) * (.8 + .7 * nz(vec3(cos(an - uTime * .4), sin(an - uTime * .4), uTime * .1) * .6).g);
        float core = smoothstep(.95, 0., r) * (.8 + .4 * nz(wob(p * .7, .5, uTime * .04)).r);
        d = edge + div + core * .16;
        col = mix(uA, uB, clamp(edge, 0., 1.)); col = mix(col, uC, clamp(core * core, 0., 1.)); col = mix(col, uB, clamp(div, 0., 1.));`),
    );
    // ions following the twisted field lines
    k.add(k.specks(260, 0.012, /* glsl */ `
      float go = t * (.7 + .5 * h.z) * (h.x > .5 ? 1. : -1.), an = h.x * 12.566 + go, th = h.y * 6.283 + go / 3., r = .265 * (.25 + .6 * h.z);
      float y = r * sin(th), R = .62 + r * cos(th) - .9 * y * y; q = vec3(cos(an) * R, 1.62 * y, sin(an) * R); a = .75;`));
    k.light(V(0, 0, 0), 1.25, (t) => 0.75 + 0.06 * Math.sin(t * 1.3));
  },

  'sun-core'(k) {
    const R = 0.98;
    // a ball with a quarter cut out; the cut runs from angle A to B, measured from +x towards +z
    const A = 0.22 * Math.PI, B = 0.72 * Math.PI;
    // three.js spheres start at -x and turn towards +z, so angle a is phi = pi - a
    k.add(k.solid(new THREE.SphereGeometry(R, 72, 48, Math.PI - A, Math.PI * 1.5), { open: true }));
    for (const a of [A, B]) {
      const face = k.add(k.solid(new THREE.CircleGeometry(R, 64, -Math.PI / 2, Math.PI), { open: true, flat: true }), undefined, [0, -a, 0]);
      for (const [r, o] of [[0.25, 0.6], [0.713, 0.6], [1, 1]] as const)
        for (const side of [0.003, -0.003]) {
          const pts = Array.from({ length: 41 }, (_, i) => {
            const t = -Math.PI / 2 + (i / 40) * Math.PI;
            return V(Math.cos(t) * R * r, Math.sin(t) * R * r, side);
          });
          face.add(k.line(pts, o));
        }
    }
    k.add(k.glass(ball(R * 1.02), 1));
    k.add(
      k.cloud([0.98, 0.98, 0.98], 7, /* glsl */ `
        float r = length(p), n = nz(wob(p * .6, .5, uTime * .03) - p / max(r, .05) * uTime * .02).r;
        d = exp(-pow(r / .2, 2.)) * 1.8 + exp(-r * 5.2) * .75 * (.7 + .6 * n); d *= smoothstep(.8, .5, r) * (.96 + .06 * sin(uTime * 1.1));
        // the outer layer boils: hot columns rise between cooler sinking ones
        float boil = smoothstep(.7, .74, r) * smoothstep(.98, .94, r) * smoothstep(.5, .72, nz(wob(p * 1.1, .6, uTime * .08)).g);
        // painted close to the two cut faces only, so that the layer below stays clear
        float face = min(abs(p.x * ${Math.sin(A).toFixed(4)} - p.z * ${Math.cos(A).toFixed(4)}), abs(p.x * ${Math.sin(B).toFixed(4)} - p.z * ${Math.cos(B).toFixed(4)}));
        boil *= smoothstep(.07, .02, face);
        d += boil * 1.1; col = mix(ramp(1.15 * exp(-pow(r / .21, 2.)) + .3 * exp(-r * 3.)), uB, boil * .6);`),
    );
    // energy works its way out from the core
    k.add(k.specks(220, 0.011, /* glsl */ `
      float f = fract(h.y + t * (.07 + .05 * h.z)), c = h.z * 2. - 1., s = sqrt(1. - c * c), b = h.x * 6.283, r = mix(.08, .72, f);
      q = vec3(cos(b) * s, c, sin(b) * s) * r + .02 * sin(vec3(t * 3.1, t * 2.7, t * 3.7) + h * 40.); a = .8 * smoothstep(0., .1, f) * smoothstep(1., .5, f);`));
    k.light(V(0, 0, 0), 0.62, (t) => 0.75 + 0.05 * Math.sin(t * 1.1));
  },

  icf(k) {
    const g = k.add(new THREE.Group(), undefined, [0, 0.42, 0]);
    const P = (r: number, y: number) => new THREE.Vector2(r, y);
    const prof = [P(0.25, -0.68), P(0.5, -0.68), P(0.5, 0.68), P(0.25, 0.68)];
    const start = 0.62 * Math.PI, len = 1.22 * Math.PI;
    const can = new THREE.LatheGeometry(prof, 80, start, len);
    const m = k.solid(can, { open: true, flat: true, edges: 40 });
    const h = new THREE.Group();
    h.rotation.z = Math.PI / 2;
    h.add(m);
    g.add(h);
    const segs: Seg[] = [];
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        segs.push([V(s * 1.32, Math.cos(a) * 0.5, Math.sin(a) * 0.5), V(s * (i % 2 ? 0.42 : 0.28), -Math.cos(a) * 0.44, -Math.sin(a) * 0.44), 1]);
      }
    g.add(k.threads([1.35, 0.62, 0.62], segs, 0.011, 0.024, `float T = mod(uTime, 6.); return .1 + .95 * smoothstep(0., .5, T) * smoothstep(1.55, 1.3, T);`, ['#9cc4ff', '#3f86ff', '#3f86ff']));
    // The beams heat the can, its X-rays blow the capsule's skin off, and the rest is driven inwards. It stops in the
    // middle, flashes, and bursts. The real thing takes about ten billionths of a second.
    const shell = k.glass(ball(0.19), 0.95);
    g.add(shell);
    k.updates.push((t) => {
      const T = t % 6, u = Math.min(Math.max((T - 0.45) / 1.15, 0), 1);
      shell.scale.setScalar(T < 5 ? 1 - 0.76 * u ** 2.4 : 1);
      (shell.material as THREE.ShaderMaterial).uniforms.uInk!.value = T < 1.6 ? 0.95 : 0.95 * Math.min(Math.max(T - 5, 0), 1);
      shell.visible = T < 1.6 || T > 5;
    });
    k.light(V(0, 0, 0), 0.8, (t) => {
      const T = t % 6;
      return T < 1.6 ? 0.1 + 0.6 * Math.min(T / 0.6, 1) : 0.1 + 0.9 * Math.exp(-(T - 1.6) * 1.6);
    });
    g.add(
      k.cloud([0.6, 0.48, 0.48], 9, /* glsl */ `
        float T = mod(uTime, 6.), u = clamp((T - .45) / 1.15, 0., 1.), R = .19 * (1. - .76 * pow(u, 2.4)), age = max(T - 1.6, 0.), lit = step(1.6, T);
        float r = length(p), n = nz(p * 1.5 / (.6 + age * .5) + vec3(uTime * .04)).r;
        // the skin blowing off while the rest falls in
        float skin = (1. - lit) * smoothstep(.1, .6, T) * exp(-max(r - R, 0.) * 16.) * smoothstep(R - .03, R + .01, r) * (.4 + 1.1 * n) * .75;
        float S = .06 + .05 * (1. - exp(-age * 3.)), hot = lit * exp(-pow(r / S, 2.)) * (.45 + 3. * exp(-age * 1.6)) * smoothstep(5.2, 4., T);
        hot += (1. - lit) * pow(u, 5.) * exp(-pow(r / .05, 2.)) * 2.;
        float w = .07 + .44 * (1. - exp(-age * 1.9)), burst = lit * exp(-pow((r - w) / (.02 + .05 * age), 2.)) * exp(-age * 1.8) * (.3 + 1.5 * n);
        float haze = lit * exp(-r * 7.) * (.25 + .8 * exp(-age * 1.3)) * (.4 + 1.1 * n) * smoothstep(5.2, 4., T);
        d = (skin + hot + burst * 1.2 + haze * .8) * smoothstep(.48, .4, r);
        col = ramp(.25 + hot * .8 + burst * .3 - skin * .1);`),
    );
  },

  icm(k) {
    // a cluster of galaxies in a much larger ball of hot gas
    k.add(
      k.cloud([1.2, 1.05, 1.1], 2.7, /* glsl */ `
        float r = length(p * vec3(.88, 1.05, .95));
        float turn = uTime * .05 * exp(-r * 1.6), cs = cos(turn), sn = sin(turn); // the gas sloshes slowly round the middle
        vec3 q = wob(vec3(cs * p.x - sn * p.z, p.y, sn * p.x + cs * p.z) * .4, .3, uTime * .02) + vec3(0., .2, 0.);
        float a = nz(q + (nz(q * .7).rgb - .5) * .5).r, b = nz(q * 2.1).g;
        d = pow(1. + pow(r / .34, 2.), -1.15) * (.5 + 1.1 * a) * smoothstep(1.06, .55, r) * 1.5;
        d += .25 * smoothstep(.09, .0, abs(r - .74 - (a - .5) * .4)) * smoothstep(.45, .75, b);
        col = ramp(1.1 * exp(-r * 3.2) + .55 * b);`),
    );
    const g = k.add(new THREE.Group());
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 46; i++) {
      const r = 0.95 * rnd() ** 0.8, a = rnd() * 6.283, c = rnd() * 2 - 1, q = Math.sqrt(1 - c * c);
      const size = i < 2 ? 0.06 - i * 0.014 : 0.012 + 0.02 * rnd() ** 2;
      const m = k.solid(new THREE.SphereGeometry(size, 16, 12), { color: i < 2 ? '#3a3340' : '#222222' });
      m.position.set(i < 2 ? 0.05 - i * 0.2 : r * q * Math.cos(a), i < 2 ? i * 0.06 : r * c * 0.85, i < 2 ? 0.1 : r * q * Math.sin(a));
      m.scale.set(1, 0.32 + 0.5 * rnd(), 1);
      m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      g.add(m);
    }
    k.updates.push((t) => (g.rotation.y = t * 0.02));
  },

  ionosphere(k) {
    // a piece of the Earth's curve, its glowing layer, and a radio signal that bounces between the two
    const R = 2.6, cy = -R - 0.42;
    const land = k.solid(new THREE.SphereGeometry(R, 96, 48, 0, Math.PI * 2, 0, 0.375), { edges: 0 });
    k.add(land, V(0, cy));
    k.add(k.ring(Math.sin(0.375) * R, cy + Math.cos(0.375) * R, 0.9));
    const mast = (a: number) => {
      const x = Math.sin(a) * R, y = Math.cos(a) * R + cy;
      k.add(k.line([V(x, y, 0.3), V(x * 1.035, y + 0.2, 0.3)]));
      k.add(k.line([V(x - 0.05, y, 0.3), V(x * 1.035, y + 0.2, 0.3), V(x + 0.05, y, 0.3)]));
    };
    mast(-0.27);
    mast(0.27);
    k.add(
      k.cloud([1.1, 0.5, 1.0], 6, /* glsl */ `
        vec3 q = p - vec3(0., ${(cy - 0.12).toFixed(3)}, 0.); float h = length(q) - ${R.toFixed(2)};
        float edge = smoothstep(1.02, .75, length(p.xz));
        vec3 s = wob(vec3(p.x * .5 + uTime * .02, h * .6, p.z * .5 - uTime * .012), .3, uTime * .03);
        float n = nz(s).r, m = nz(s * 2.8 + vec3(0., uTime * .02, 0.)).g;
        float wave_ = .035 * sin(p.x * 5. + p.z * 2. - uTime * .8); // slow waves travel through the layer
        float layer = exp(-pow((h - .62 - wave_ - (n - .5) * .16) / mix(.13, .2, step(.62, h)), 2.));
        d = (layer * (.35 + 1.1 * n) * (.7 + .5 * m) + .12 * exp(-pow((h - .32) / .05, 2.))) * edge;
        col = ramp(layer * .85 + (n - .5) * .5);`),
      V(0, 0.12),
    );
    const hop: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40, a = -0.27 + 0.54 * u, h = 0.2 + 0.5 * (1 - Math.abs(2 * u - 1) ** 1.35);
      hop.push(V(Math.sin(a) * (R + h), Math.cos(a) * (R + h) + cy, 0.3));
    }
    // a slow signal comes back down to the other mast; a fast one leaves for space
    const from = hop[0]!, out = [0, 1, 2].map((i) => V(from.x + i * 0.5, from.y + i * 0.66, 0.3));
    const lines = [k.add(k.line(hop, 0.7)), k.add(k.line(out, 0.7))], curves = [new THREE.CatmullRomCurve3(hop), new THREE.CatmullRomCurve3(out)];
    let curve = curves[0]!;
    k.signal = (through) => {
      curve = curves[Number(through)]!;
      lines.forEach((l, i) => (l.visible = i === Number(through)));
    };
    k.signal(false);
    // each pulse is a short train of waves, brightest in front
    const pulses = Array.from({ length: 18 }, (_, i) => k.add(k.solid(new THREE.SphereGeometry(0.026 * (1 - (i % 6) * 0.13), 16, 12), { color: '#1549a1' })));
    k.updates.push((t) => pulses.forEach((b, i) => curve.getPointAt((t * 0.22 + Math.floor(i / 6) / 3 + 1 - (i % 6) * 0.018) % 1, b.position)));
    k.light(V(0, 0.3, 0), 0.9, 0.35);
  },

  reentry(k) {
    // a blunt capsule flying down and to the left, heat shield first
    const g = k.add(new THREE.Group(), V(-0.12, -0.1), [0, 0, -0.62]);
    const P = (r: number, y: number) => new THREE.Vector2(r, y);
    const shield = Array.from({ length: 16 }, (_, i) => P(0.46 * Math.sin((i / 15) * 1.0) / Math.sin(1.0), -0.2 - 0.2 * Math.cos((i / 15) * 1.0) + 0.108));
    g.add(k.solid(new THREE.LatheGeometry([...shield, P(0.47, -0.17), P(0.17, 0.4), P(0.15, 0.45), P(0.001, 0.46)], 72), { edges: 25 }));
    for (let i = 0; i < 5; i++) {
      const a = 0.5 + i * 0.52;
      const w = k.solid(new THREE.CircleGeometry(0.04, 20), { color: '#222222', open: true });
      w.position.set(Math.cos(a) * 0.335, 0.1, Math.sin(a) * 0.335);
      w.lookAt(w.position.clone().multiplyScalar(3).setY(1.2));
      g.add(w);
    }
    g.add(
      k.cloud([0.98, 1.12, 0.98], 8, /* glsl */ `
        vec3 q = p + vec3(0., .42, 0.); // the nose is near q.y = 0
        float r = length(q.xz);
        float bow = -.33 + .62 * (sqrt(1. + pow(r / .5, 2.)) - 1.) * 1.15; // the shock stands off in front
        float body = -.12 + .5 * r * r;
        vec3 f = vec3(q.xz * .9, q.y * .35 - uTime * .7); f.xy += (nz(vec3(q.xz * .5, q.y * .5 - uTime * .45)).rg - .5) * .5 * smoothstep(.1, .8, q.y); // the wake tumbles
        float n = nz(f).r, m = nz(vec3(q.xz * 2.2, q.y * .8 - uTime * 1.6)).g;
        float layer = smoothstep(bow - .015, bow + .05, q.y) * exp(-max(q.y - bow, 0.) * 5.5);
        float hot = exp(-r * r * 5.) * smoothstep(bow, bow + .06, q.y) * smoothstep(.12, -.1, q.y);
        float R = .36 + .1 * q.y, wake = smoothstep(.25, .8, q.y) * exp(-pow(r / max(R * (.55 + .5 * m), .05), 2.)) * (.35 + .9 * n);
        d = (layer * (.55 + .7 * n) + hot * 1.7 + wake * .55) * smoothstep(1.5, .8, q.y) * smoothstep(.97, .7, r);
        col = ramp(1.25 * hot + .35 * layer * n + .1); col = mix(col, uA, wake * .5);`),
    );
    // glowing flecks worn off the shield
    g.add(k.specks(150, 0.013, /* glsl */ `
      float f = fract(h.y + t * (.7 + .6 * h.z)), b = h.x * 6.283, y = mix(-.36, 1.0, f), r = mix(.12 + .3 * h.z, .46 - .16 * h.z, smoothstep(0., .22, f)) + .05 * sin(t * 5. + h.x * 50.) * f;
      q = vec3(cos(b) * r, y, sin(b) * r); a = smoothstep(0., .05, f) * smoothstep(1., .3, f) * .9;`, '#f0601a'));
    k.light(V(-0.37, -0.45), 0.72, (t) => 0.95 + 0.05 * Math.sin(t * 13));
  },

  ccp(k) {
    for (const s of [-1, 1]) {
      k.add(k.solid(cyl(0.92, 0.13), { edges: 40 }), V(0, s * 0.5));
      k.add(k.solid(cyl(0.12, 0.3), { edges: 40 }), V(0, s * 0.7));
      k.add(k.ring(0.8, s * 0.434, 0.5));
    }
    k.add(k.line([V(0.12, 0.82), V(0.75, 0.82), V(0.75, 0.68)], 0.8));
    // the supply: a circle with one period of a sine in it
    k.add(k.ring(0.13, 0, 0.9, 'z'), V(0.75, 0.82, 0.02));
    k.add(k.line(Array.from({ length: 21 }, (_, i) => V(0.67 + i * 0.008, 0.82 + 0.05 * Math.sin((i / 20) * 6.283), 0.02))));
    k.add(k.line([V(0.12, -0.82), V(0.55, -0.82), V(0.55, -0.92), V(0.47, -0.92), V(0.63, -0.92)], 0.8));
    k.add(k.glass(new THREE.CylinderGeometry(0.98, 0.98, 0.88, 72, 1, true), 0.6));
    k.add(
      k.cloud([0.96, 0.44, 0.96], 5, /* glsl */ `
        float r = length(p.xz), ph = uTime * 2.6, n = nz(wob(p * .5, .4, uTime * .05)).r;
        // the dark sheaths breathe in turn, half a cycle apart, as the voltage swings (slowed down enormously)
        float up = .43 - .11 - .085 * (1. + sin(ph)), down = -.43 + .11 + .085 * (1. - sin(ph));
        float in_ = smoothstep(up + .035, up - .05, p.y) * smoothstep(down - .035, down + .05, p.y);
        float rim = exp(-pow((p.y - up + .06) / .05, 2.)) * max(cos(ph), 0.) + exp(-pow((p.y - down - .06) / .05, 2.)) * max(-cos(ph), 0.);
        d = (in_ * (.42 + .3 * n) + rim * .75) * smoothstep(.95, .72, r);
        col = ramp(.25 + .35 * n + .6 * rim);`),
    );
    // ions cross the sheaths steadily and hit both plates
    k.add(k.specks(300, 0.011, /* glsl */ `
      float f = fract(h.y + t * (.45 + .2 * h.z)), r = .8 * sqrt(h.x), b = h.z * 6.283, w = fract(h.x * 91.) > .5 ? 1. : -1.;
      q = vec3(cos(b) * r, w * mix(.2, .43, f * f), sin(b) * r); a = .85 * smoothstep(0., .3, f);`, '#7a3ac8'));
    k.light(V(0, 0, 0), 0.95, (t) => 0.6 + 0.06 * Math.sin(t * 5.2));
  },

  dbd(k) {
    // two plates with glass between them; short sparks at ever-changing places, spreading where they land
    k.add(k.solid(new THREE.BoxGeometry(1.8, 0.1, 1.1), { edges: 30 }), V(0, 0.56));
    k.add(k.solid(new THREE.BoxGeometry(1.8, 0.1, 1.1), { edges: 30 }), V(0, -0.56));
    for (const y of [0.45, -0.45]) {
      const slab = new THREE.BoxGeometry(1.7, 0.1, 1.02);
      k.add(k.glass(slab, 0.3), V(0, y));
      k.add(k.edges(slab, 30, 0.6), V(0, y));
    }
    k.add(k.line([V(0, 0.61), V(0, 0.85), V(0.5, 0.85)], 0.8));
    k.add(k.line([V(0, -0.61), V(0, -0.85), V(0.5, -0.85)], 0.8));
    k.add(
      k.cloud([0.84, 0.4, 0.5], 15, /* glsl */ `
        vec2 g = p.xz * 5.2 + vec2(0., .5), id = floor(g); float heat = 0.;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = id + vec2(float(i), float(j));
          float s = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
          float beat = uTime * (.55 + .5 * s) + s * 9., turn = floor(beat), f = fract(beat);
          vec2 o = fract(sin(vec2(dot(c + turn * 1.7, vec2(269.5, 183.3)), dot(c + turn * 2.3, vec2(113.5, 271.9)))) * 43758.5453);
          vec2 at = c + .2 + .6 * o; at.x += (nz(vec3(c * .13, p.y * .5 + turn * .37)).r - .5) * .5;
          float r = length(g - at), y = abs(p.y) / .4;
          float life = smoothstep(0., .04, f) * exp(-f * 4.5) * step(.25, fract(s * 7. + turn * .37));
          float w = mix(.075, .3 * (.6 + .4 * smoothstep(0., .3, f)), pow(y, 7.)); // the foot spreads over the glass
          w *= 1. + .5 * pow(y, 7.) * cos(6. * atan(g.y - at.y, g.x - at.x) + s * 20.);
          heat += life * exp(-pow(r / w, 2.)) * mix(1.5, .85, pow(y, 7.));
        }
        d = heat * smoothstep(.5, .46, abs(p.z)) * smoothstep(.84, .8, abs(p.x)) + .035;
        col = ramp(heat * .95);`),
    );
    k.light(V(0, 0, 0), 0.8, (t) => 0.42 + 0.12 * Math.sin(t * 9.1) * Math.sin(t * 5.3));
  },

  jupiter(k) {
    // the planet with a wedge cut out: clouds, molecular hydrogen, metallic hydrogen, and a fuzzy core
    const R = 0.98, A = 0.2 * Math.PI, B = 0.7 * Math.PI;
    const skin = new THREE.SphereGeometry(R, 96, 64, Math.PI - A, Math.PI * 1.5);
    const m = k.solid(skin, { open: true });
    (m.material as THREE.ShaderMaterial).fragmentShader = /* glsl */ `
      precision highp sampler3D;
      uniform vec3 uCol; uniform float uFade, uTime; uniform sampler3D uNoise; varying vec3 vN; varying vec3 vV; varying vec3 vO;
      void main() {
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.), o = normalize(vO);
        float a = atan(o.z, o.x), y = o.y;
        float jet = sin(y * 17.) * .05;
        vec3 flow = vec3(cos(a + uTime * jet) * .5, y * 1.6, sin(a + uTime * jet) * .5);
        float w = texture(uNoise, flow * .6 + uTime * .002).r - .5;
        vec3 curl = texture(uNoise, flow * 1.1 + vec3(0., uTime * .004, 0.)).rgb - .5; // eddies along the edges of the bands
        float t = texture(uNoise, flow * 1.9 + curl * .45 + w * .3).g - .5;
        float band = sin(y * 21. + w * 2.6 + t * 1.7);
        vec3 c = mix(vec3(.95, .89, .8), vec3(.77, .54, .37), smoothstep(-.15, .75, band) * (.65 + .6 * t));
        c = mix(c, vec3(.86, .84, .82), smoothstep(.68, .95, abs(y)));
        vec2 spot = vec2(a - 2.35 + .04 * sin(uTime * .1), (y + .37) * 2.1); // the Great Red Spot
        c = mix(c, vec3(.78, .34, .22), smoothstep(.27, .17, length(spot)));
        float l = dot(n, normalize(vec3(-.45, .8, .55)));
        c *= gl_FrontFacing ? .84 + .2 * l : 1.05;
        gl_FragColor = vec4(mix(vec3(1.), gl_FrontFacing ? c : vec3(.97), uFade), 1.);
      }`;
    const mat = m.material as THREE.ShaderMaterial;
    mat.uniforms.uTime = k.uTime;
    mat.uniforms.uNoise = k.noise;
    mat.vertexShader = mat.vertexShader.replace('varying vec3 vV;', 'varying vec3 vV; varying vec3 vO;').replace('void main() {', 'void main() { vO = position;');
    k.add(m);
    for (const a of [A, B]) {
      const face = k.add(new THREE.Group(), undefined, [0, -a, 0]);
      for (const [r, c, z] of [[1, '#f1ebe2', 0], [0.82, '#e2a672', 0.002], [0.24, '#9a8f88', 0.004]] as const)
        for (const s of [1, -1]) face.add(k.solid(new THREE.CircleGeometry(R * r, 64, -Math.PI / 2, Math.PI).translate(0, 0, z * s), { open: true, flat: true, color: c }));
      for (const [r, o] of [[0.24, 0.5], [0.82, 0.7], [1, 1]] as const)
        for (const side of [0.006, -0.006]) face.add(k.line(Array.from({ length: 41 }, (_, i) => V(Math.cos(-Math.PI / 2 + (i / 40) * Math.PI) * R * r, Math.sin(-Math.PI / 2 + (i / 40) * Math.PI) * R * r, side)), o));
    }
    k.add(k.glass(ball(R * 1.012), 1));
    k.add(
      k.cloud([0.8, 0.8, 0.8], 2.6, /* glsl */ `
        float r = length(p), n = nz(wob(p * .8, .6, uTime * .05)).r, m = nz(wob(p * 1.9, .5, uTime * .07)).g;
        d = smoothstep(.8, .72, r) * smoothstep(.16, .3, r) * (.12 + .8 * smoothstep(.45, .8, n * .6 + m * .5));
        col = ramp(.9 - r * .8 + (m - .5) * .8);`),
    );
  },
};

export interface Model {
  group: THREE.Group;
  own: Own;
  setFade: (f: number) => void;
  updates: ((t: number) => void)[];
  /** For a model that draws the wave itself: whether it gets through. */
  signal?: (through: boolean) => void;
}
export function buildSpecimen(s: Specimen, shared: Shared): Model {
  const k = new Kit(shared, s);
  BUILD[s.id]!(k);
  return { group: k.group, own: k.own, setFade: (f) => k.setFade(f), updates: k.updates, signal: k.signal };
}
