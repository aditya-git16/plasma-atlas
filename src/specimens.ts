// The little models. Apparatus is white with black ink outlines; only the plasma has colour.
// Each model fits in a sphere of radius about 1 and stands upright facing +z.
import * as THREE from 'three';
import type { Specimen } from './zoo.ts';
import { cloud, threads, type Own, type Shared } from './volume.ts';

const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
type Seg = [THREE.Vector3, THREE.Vector3, number];
const chain = (pts: THREE.Vector3[], w = 1): Seg[] => pts.slice(1).map((p, i) => [pts[i]!, p, w]);

/** Drawing tools for one specimen. Everything made here fades together. */
class Kit {
  group = new THREE.Group();
  own: Own = { uFade: { value: 1 }, uSteps: { value: 24 } };
  updates: ((t: number) => void)[] = [];
  private inks: THREE.LineBasicMaterial[] = [];
  private outline: THREE.ShaderMaterial;
  constructor(
    private shared: Shared,
    private s: Specimen,
  ) {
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
        uniform vec3 uCol; uniform float uFade; varying vec3 vN; varying vec3 vV;
        void main() {
          #ifdef FLAT
          vec3 n = normalize(cross(dFdx(vV), dFdy(vV)));
          #else
          vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
          #endif
          float l = dot(n, normalize(vec3(-.45, .8, .55)));
          gl_FragColor = vec4(mix(vec3(1.), uCol * (.93 + .1 * l) , uFade), 1.);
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
            vec4 m = modelViewMatrix * vec4(cos(an) * r, position.z * r * .22, sin(an) * r, 1.);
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
        vec3 q = p * .42 + vec3(.1, .37, uTime * .004);
        vec3 w = nz(q * .8).rgb - .5;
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
      float ray = nz(vec3(p.x * .55 + uTime * .006 + ${ph.toFixed(1)}, .3, uTime * .012)).g;
      float fine = nz(vec3(p.x * 2.1, .7, uTime * .02 + ${ph.toFixed(1)})).r;
      float v = smoothstep(0., .07, y + (ray - .5) * .1) * exp(-max(y, 0.) * mix(4.6, 1.5, ray));
      float q = exp(-s * s * 240.) * v * (.25 + 1.1 * ray) * (.45 + 1.1 * fine) * ${amp.toFixed(2)} * smoothstep(1.12, .7, abs(p.x));
      d += q; hs += q * y; }`;
    k.add(
      k.cloud([1.15, 0.88, 0.62], 13, `float hs = 0.; ${curtain(0.05, 0, 1)} ${curtain(-0.28, 2.1, 0.55)} float y = hs / max(d, 1e-4); col = mix(mix(uC, uB, smoothstep(.0, .16, y)), uA, smoothstep(.34, .72, y)); d *= smoothstep(.88, .6, p.y);`),
      V(0, 0.02),
    );
  },

  corona(k) {
    k.add(k.solid(ball(0.4), { color: '#111111' }));
    k.add(
      k.cloud([1.25, 1.25, 1.25], 4.6, /* glsl */ `
        float r = length(p); vec3 n = p / r;
        if (r > .395 && r < 1.25 && tSolid > 1e5) { // the Moon hides whatever is in front of or behind it
          float a = nz(n * .33 + vec3(.2, .5, uTime * .004)).r, b = nz(n * 1.5 + vec3(0., 0., .1 - uTime * .003)).g;
          float belt = pow(1. - abs(n.y * .92 + n.x * .28), 1.5);
          float str = smoothstep(.35, .85, a * .6 + belt * .5) ;
          d = exp(-(r - .4) * mix(9., 2.6, str)) * (.15 + 1.9 * smoothstep(.3, .8, b)) * mix(.7, 1.15, str) * smoothstep(1.24, .7, r);
          col = mix(uB, uA, smoothstep(.4, .85, r)); col = mix(col, uC, smoothstep(.5, .4, r) * .6);
        }`),
    );
  },

  flame(k) {
    k.add(k.solid(cyl(0.2, 0.62), { edges: 40 }), V(0, -0.62));
    k.add(k.solid(cyl(0.018, 0.13, 0.014, 12), { color: '#222222' }), V(0, -0.25));
    k.add(
      k.cloud([0.42, 0.72, 0.42], 9, /* glsl */ `
        float y = (p.y + .5) / 1.05;
        vec2 sway = (nz(vec3(.1, p.y * .3 - uTime * .22, .3)).rg - .5) * .22 * smoothstep(.15, 1., y);
        float r = length(p.xz - sway);
        float R = .235 * pow(clamp(y, 0., 1.), .42) * pow(clamp(1. - y, 0., 1.), .75) * 1.5 + 1e-3;
        float x = r / R, in_ = step(0., y) * step(y, 1.);
        d = smoothstep(1., .55, x) * in_ * mix(.55, 1.3, smoothstep(.1, .45, y)) + exp(-max(r - R, 0.) * 16.) * .045 * in_ * smoothstep(.0, .3, y) * smoothstep(1., .8, y);
        col = mix(uB, uA, smoothstep(1., .5, x)); col = mix(col, uC, smoothstep(.62, .1, x) * smoothstep(.12, .4, y));
        float blue = smoothstep(.3, .04, y); col = mix(col, vec3(.22, .42, 1.), blue * .9); d *= mix(1., .75, blue);`),
      V(0, 0.18),
    );
  },

  neon(k) {
    // "Ne", bent from two pieces of tube
    const N = [V(-0.86, -0.5), V(-0.86, 0.1), V(-0.84, 0.5), V(-0.76, 0.52), V(-0.5, 0.02), V(-0.26, -0.47), V(-0.18, -0.46), V(-0.16, -0.05), V(-0.16, 0.52)];
    const e = [V(0.12, -0.16), V(0.45, -0.13), V(0.72, -0.08), V(0.7, 0.12), V(0.46, 0.22), V(0.2, 0.08), V(0.13, -0.2), V(0.26, -0.45), V(0.52, -0.5), V(0.78, -0.36)];
    const segs: Seg[] = [];
    for (const [pts, n] of [[N, 17], [e, 19]] as const) {
      const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      segs.push(...chain(c.getSpacedPoints(n)));
      k.add(k.glass(new THREE.TubeGeometry(c, 140, 0.066, 18), 0.8));
      for (const [at, s] of [[0, -1], [1, 1]] as const) {
        const p = c.getPoint(at), t = c.getTangent(at).multiplyScalar(s);
        const cap = k.add(k.solid(cyl(0.072, 0.12, 0.072, 32), { color: '#2a2a2a' }), p.clone().addScaledVector(t, 0.05));
        cap.quaternion.setFromUnitVectors(V(0, 1), t);
      }
    }
    k.add(k.threads([1.45, 1.05, 0.5], segs, 0.05, 0.13, `.97 + .03 * sin(uTime * 38.)`));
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
        float n = nz(p * .35 + vec3(uTime * .02, 0., uTime * .013)).r;
        d = side * top * bot * (.42 + .9 * hot + .35 * (n - .5));
        col = ramp(.3 + .62 * hot + .3 * (n - .5));`),
      V(0, -0.1),
    );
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
        float n = nz(vec3(p.xy * .4, p.z * .3 - uTime * .22)).r;
        float ang = atan(p.y, p.x), spoke = .82 + .18 * sin(ang * 3. - uTime * 2.2);
        d = (ring * mix(1.35 * spoke, .75, smoothstep(.0, .25, out_)) + axis * .6) * exp(-out_ * 1.75) * smoothstep(0., .14, z) * (.75 + .5 * n) * smoothstep(1.65, 1.1, z) * smoothstep(.95, .6, r);
        col = ramp(.95 * ring * exp(-out_ * 3.5) + axis * .4 * exp(-out_) + .12);`);
    plume.position.z = 0.59;
    g.add(plume);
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
        float foot = exp(-pow((y + .7) / .035, 2.)) * exp(-r * 6.5);
        d = col_ * (.42 + .3 * n + 1.1 * (b1 + b2)) + foot * .9 + exp(-r * 13.) * .05 * smoothstep(.3, 0., y);
        d *= smoothstep(-.735, -.72, y);
        col = ramp(.25 + .75 * col_ * (.3 + b1 + b2));`),
      V(0, -0.07),
    );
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
        float x = r / R, n = nz(vec3(p.xz * .5, uTime * .15)).r;
        d = exp(-x * x * 2.) * mix(2.4, .7, s) * smoothstep(.32, .29, p.y) + exp(-max(r - R * .8, 0.) * 7.) * .09 * smoothstep(.45, .1, p.y) * smoothstep(.8, .5, r);
        d *= .9 + .25 * n;
        col = ramp(1.35 * exp(-x * x * .9));`),
      V(0, -0.17),
    );
  },

  lightning(k) {
    for (const [x, y, z, r] of [[-0.5, 0.78, 0, 0.24], [-0.18, 0.88, 0.06, 0.32], [0.2, 0.86, -0.04, 0.3], [0.52, 0.76, 0.03, 0.22], [0.04, 0.74, 0.16, 0.24], [-0.32, 0.7, 0.14, 0.2]] as const)
      k.add(k.solid(ball(r)), V(x, y, z)).scale.y = 0.72;
    k.add(k.solid(cyl(0.95, 0.07), { edges: 40 }), V(0, -0.9));
    const main = [V(0.02, 0.66), V(-0.1, 0.48, 0.03), V(0.05, 0.34, -0.02), V(-0.03, 0.18, 0.04), V(0.13, 0.02), V(0.04, -0.14, -0.04), V(0.17, -0.32), V(0.08, -0.48, 0.05), V(0.17, -0.66), V(0.12, -0.86)];
    const segs = [
      ...chain(main),
      ...chain([main[2]!, V(0.24, 0.24, 0.05), V(0.3, 0.08, 0.08), V(0.46, -0.04, 0.05)], 0.5),
      ...chain([main[4]!, V(-0.14, -0.1, 0.08), V(-0.2, -0.27, 0.06), V(-0.38, -0.4, 0.1)], 0.55),
      ...chain([main[6]!, V(0.35, -0.44, -0.05), V(0.4, -0.6, -0.08)], 0.4),
      ...chain([main[1]!, V(-0.3, 0.32, -0.05), V(-0.36, 0.14, -0.06)], 0.4),
    ];
    // three quick strokes, then a pause, like the flicker of a real flash
    k.add(k.threads([1.15, 1.2, 0.8], segs, 0.034, 0.115, `.8 + .4 * max(max(exp(-mod(uTime, 4.6) * 7.), exp(-mod(uTime - .16, 4.6) * 9.) * .8), exp(-mod(uTime - .38, 4.6) * 6.) * .9)`));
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
    const beam = k.threads([0.85, 0.2, 0.2], chain([V(-0.72, 0), V(0.75, 0)]), 0.011, 0.02, '.85', ['#ff6b5e', '#e5261b', '#e5261b']);
    beam.position.x = -0.78;
    g.add(beam);
    k.add(k.solid(cyl(0.09, 0.2, 0.05, 32), { edges: 40 }).rotateX(Math.PI), V(0, 1.02));
    const P = 1.6;
    const drops = Array.from({ length: 4 }, () => k.add(k.solid(new THREE.SphereGeometry(0.032, 20, 14))));
    k.updates.push((t) => {
      const f = (t % P) / P;
      drops.forEach((d, i) => {
        d.position.set(0, (i + 1 - f) * 0.23, 0);
      });
    });
    k.add(
      k.cloud([0.62, 0.62, 0.62], 9, /* glsl */ `
        float k0 = mod(uTime, ${P.toFixed(1)}) / ${P.toFixed(1)}, on = .55 + .6 * exp(-k0 * 5.);
        vec3 q = p; q.x += .05; float r = length(q * vec3(.9, 1., 1.));
        float n = nz(p * .7 + vec3(uTime * .08, 0., 0.)).r;
        float S = .1 + .07 * (1. - exp(-k0 * 6.));
        d = (exp(-pow(r / S, 2.)) * 2.2 + exp(-r * 8.5) * .55 * (.5 + n)) * on * smoothstep(.62, .4, r);
        col = ramp(exp(-pow(r / S, 2.) * .8) * 1.1 + .1);`),
    );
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
        float fil = nz(vec3(cos(an * 1.) * .3 + th * .12, sin(an) * .3 - th * .1, uTime * .05)).g;
        float edge = exp(-pow((r - .9) / .1, 2.)) * (.12 + 1.5 * smoothstep(.3, .75, fil));
        float div = exp(-(pow((rr - .53) / .06, 2.) + pow((p.y + .43) / .05, 2.))) * 1.1;
        float core = smoothstep(.95, 0., r);
        d = edge + div + core * .16;
        col = mix(uA, uB, edge); col = mix(col, uC, core * core); col = mix(col, uB, clamp(div, 0., 1.));`),
    );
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
      k.cloud([0.8, 0.8, 0.8], 7, /* glsl */ `
        float r = length(p), n = nz(p * .5 + vec3(0., uTime * .015, 0.)).r;
        d = exp(-pow(r / .2, 2.)) * 1.8 + exp(-r * 5.2) * .75 * (.7 + .6 * n); d *= smoothstep(.8, .5, r);
        col = ramp(1.15 * exp(-pow(r / .21, 2.)) + .3 * exp(-r * 3.));`),
    );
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
    g.add(k.threads([1.35, 0.62, 0.62], segs, 0.011, 0.02, '.75', ['#9cc4ff', '#3f86ff', '#3f86ff']));
    g.add(k.glass(ball(0.19), 0.9));
    g.add(
      k.cloud([0.6, 0.6, 0.6], 9, /* glsl */ `
        float r = length(p), k0 = mod(uTime, 5.) / 5., on = .7 + .7 * exp(-k0 * 9.);
        float n = nz(p * 1.4 + vec3(uTime * .05)).r;
        d = (exp(-pow(r / .085, 2.)) * 3. + exp(-r * 9.5) * .8 * (.6 + .8 * n)) * on * smoothstep(.6, .35, r);
        col = ramp(1.2 * exp(-pow(r / .09, 2.)) + .3 * exp(-r * 6.));`),
    );
  },

  icm(k) {
    // a cluster of galaxies in a much larger ball of hot gas
    k.add(
      k.cloud([1.2, 1.05, 1.1], 2.7, /* glsl */ `
        float r = length(p * vec3(.88, 1.05, .95));
        vec3 q = p * .4 + vec3(uTime * .004, .2, uTime * .003);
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
        float n = nz(vec3(p.x * .5 + uTime * .012, h * .6, p.z * .5 - uTime * .008)).r, m = nz(vec3(p.xz * 1.4, uTime * .02)).g;
        float layer = exp(-pow((h - .62 - (n - .5) * .16) / mix(.13, .2, step(.62, h)), 2.));
        d = (layer * (.35 + 1.1 * n) * (.7 + .5 * m) + .12 * exp(-pow((h - .32) / .05, 2.))) * edge;
        col = ramp(layer * .85 + (n - .5) * .5);`),
      V(0, 0.12),
    );
    const hop: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40, a = -0.27 + 0.54 * u, h = 0.2 + 0.5 * (1 - Math.abs(2 * u - 1) ** 1.35);
      hop.push(V(Math.sin(a) * (R + h), Math.cos(a) * (R + h) + cy, 0.3));
    }
    k.add(k.line(hop, 0.35));
    const curve = new THREE.CatmullRomCurve3(hop);
    const pulses = [0, 1, 2].map(() => k.add(k.solid(new THREE.SphereGeometry(0.026, 16, 12), { color: '#1549a1' })));
    k.updates.push((t) => pulses.forEach((b, i) => curve.getPointAt((t * 0.28 + i / 3) % 1, b.position)));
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
        float n = nz(vec3(q.xz * .9, q.y * .35 - uTime * .7)).r, m = nz(vec3(q.xz * 2.2, q.y * .8 - uTime * 1.6)).g;
        float layer = smoothstep(bow - .015, bow + .05, q.y) * exp(-max(q.y - bow, 0.) * 5.5);
        float hot = exp(-r * r * 5.) * smoothstep(bow, bow + .06, q.y) * smoothstep(.12, -.1, q.y);
        float R = .36 + .1 * q.y, wake = smoothstep(.25, .8, q.y) * exp(-pow(r / max(R * (.55 + .5 * m), .05), 2.)) * (.35 + .9 * n);
        d = (layer * (.55 + .7 * n) + hot * 1.7 + wake * .55) * smoothstep(1.5, .8, q.y) * smoothstep(.97, .7, r);
        col = ramp(1.25 * hot + .35 * layer * n + .1); col = mix(col, uA, wake * .5);`),
    );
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
        float r = length(p.xz), ph = uTime * 2.6, n = nz(p * .4 + vec3(uTime * .02, 0., uTime * .015)).r;
        // the dark sheaths breathe in turn, half a cycle apart, as the voltage swings (slowed down enormously)
        float up = .43 - .11 - .085 * (1. + sin(ph)), down = -.43 + .11 + .085 * (1. - sin(ph));
        float in_ = smoothstep(up + .035, up - .05, p.y) * smoothstep(down - .035, down + .05, p.y);
        float rim = exp(-pow((p.y - up + .06) / .05, 2.)) * max(cos(ph), 0.) + exp(-pow((p.y - down - .06) / .05, 2.)) * max(-cos(ph), 0.);
        d = (in_ * (.42 + .3 * n) + rim * .75) * smoothstep(.95, .72, r);
        col = ramp(.25 + .35 * n + .6 * rim);`),
    );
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
          float w = mix(.09, .3, pow(y, 7.));
          heat += life * exp(-pow(r / w, 2.)) * mix(1.5, .85, pow(y, 7.));
        }
        d = heat * smoothstep(.5, .46, abs(p.z)) * smoothstep(.84, .8, abs(p.x)) + .035;
        col = ramp(heat * .95);`),
    );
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
        float w = texture(uNoise, flow * .6).r - .5, t = texture(uNoise, flow * 1.9 + w * .4).g - .5;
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
        float r = length(p), n = nz(p * .8 + vec3(0., uTime * .02, uTime * .01)).r, m = nz(p * 1.9 - vec3(uTime * .015, 0., 0.)).g;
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
}
export function buildSpecimen(s: Specimen, shared: Shared): Model {
  const k = new Kit(shared, s);
  BUILD[s.id]!(k);
  return { group: k.group, own: k.own, setFade: (f) => k.setFade(f), updates: k.updates };
}
