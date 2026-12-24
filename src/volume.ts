// Glowing gas, drawn by marching a ray through a small box and adding up light. On a white page light cannot be
// added to the background, so each glow is a tinted, partly transparent medium with a pale core.
// The shapes are illustrations: they are drawn by hand, not computed from plasma equations.
import * as THREE from 'three';

export interface Shared {
  uTime: { value: number };
  uNoise: { value: THREE.Data3DTexture };
  uDepth: { value: THREE.Texture | null };
  uRes: { value: THREE.Vector2 };
  uNear: { value: number };
  uFar: { value: number };
  uPx: { value: number };
}
/** Uniforms that belong to one specimen: how faded it is, and how finely it is drawn. */
export interface Own {
  uFade: { value: number };
  uSteps: { value: number };
  /** the light the plasma throws on the apparatus: where (in the world), how strong, and how far it reaches */
  uLight: { value: THREE.Vector4 };
  uReach: { value: number };
  uLightCol: { value: THREE.Color };
}

/** Tileable smooth noise in four independent channels. */
export function noiseTexture(size = 64): THREE.Data3DTexture {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const out = new Uint8Array(size ** 3 * 4);
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(size ** 3);
    for (const [cells, amp] of [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]] as const) {
      const lattice = Float32Array.from({ length: cells ** 3 }, rnd);
      const idx = new Int32Array(size);
      const nxt = new Int32Array(size);
      const w = new Float32Array(size);
      for (let i = 0; i < size; i++) {
        const u = (i / size) * cells;
        idx[i] = Math.floor(u);
        nxt[i] = (idx[i]! + 1) % cells;
        const f = u - idx[i]!;
        w[i] = f * f * f * (f * (f * 6 - 15) + 10);
      }
      // smooth along one direction at a time, which is far quicker than mixing eight corners at every point
      const n = size, c = cells, X = new Float32Array(n * c * c), Y = new Float32Array(n * n * c);
      for (let j = 0, k = 0; j < c * c; j++) for (let x = 0; x < n; x++, k++) X[k] = lattice[idx[x]! + c * j]! * (1 - w[x]!) + lattice[nxt[x]! + c * j]! * w[x]!;
      for (let z = 0, k = 0; z < c; z++)
        for (let y = 0; y < n; y++) {
          const p = n * (idx[y]! + c * z), q = n * (nxt[y]! + c * z), f = w[y]!;
          for (let x = 0; x < n; x++, k++) Y[k] = X[p + x]! * (1 - f) + X[q + x]! * f;
        }
      for (let z = 0, k = 0; z < n; z++) {
        const p = n * n * idx[z]!, q = n * n * nxt[z]!, f = w[z]!;
        for (let i = 0; i < n * n; i++, k++) sum[k]! += amp * (Y[p + i]! * (1 - f) + Y[q + i]! * f);
      }
    }
    for (let i = 0; i < sum.length; i++) out[i * 4 + ch] = Math.round(255 * Math.min(1, Math.max(0, (sum[i]! - 0.5) * 1.5 + 0.5)));
  }
  const t = new THREE.Data3DTexture(out, size, size, size);
  t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
  varying vec3 vP; varying vec3 vCam;
  void main() {
    vP = position;
    vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

const HEAD = /* glsl */ `
  precision highp float; precision highp sampler3D;
  uniform sampler3D uNoise; uniform sampler2D uDepth;
  uniform vec2 uRes; uniform float uTime, uFade, uSteps, uNear, uFar, uGain;
  uniform vec3 uA, uB, uC, uHalf;
  uniform mat4 modelViewMatrix;
  varying vec3 vP; varying vec3 vCam;
  vec4 nz(vec3 p) { return texture(uNoise, p); }
  // bends space with slow noise, so that patterns curl and fold instead of sliding past
  vec3 wob(vec3 p, float a, float t) { return p + (nz(p * .55 + vec3(0., t, t * .6)).rgb - .5) * a; }
  vec3 ramp(float h) { h = clamp(h, 0., 1.); return h < .5 ? mix(uA, uB, h * 2.) : mix(uB, uC, h * 2. - 1.); }
  // how far along the ray the nearest solid surface is
  float solidAt(vec3 rd) {
    float z = texture2D(uDepth, gl_FragCoord.xy / uRes).x;
    if (z >= 1.) return 1e6;
    float vz = (uNear * uFar) / ((uFar - uNear) * z - uFar);
    return vz / (modelViewMatrix * vec4(rd, 0.)).z;
  }`;

function material(shared: Shared, own: Own, tint: readonly string[], fragment: string, extra: Record<string, THREE.IUniform>, defines = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      ...own,
      uA: { value: new THREE.Color(tint[0]) },
      uB: { value: new THREE.Color(tint[1]) },
      uC: { value: new THREE.Color(tint[2]) },
      ...extra,
    },
    defines,
    vertexShader: VERT,
    fragmentShader: HEAD + fragment,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });
}

/**
 * A glowing cloud. `medium` is GLSL for `void medium(vec3 p, inout float d, inout vec3 col)`:
 * how dense the glow is at a point, and its colour.
 */
export function cloud(shared: Shared, own: Own, tint: readonly string[], half: [number, number, number], gain: number, medium: string): THREE.Mesh {
  const m = material(
    shared,
    own,
    tint,
    /* glsl */ `
    float tSolid;
    void medium(vec3 p, inout float d, inout vec3 col) { ${medium} }
    void main() {
      vec3 rd = normalize(vP - vCam);
      vec3 a = (-uHalf - vCam) / rd, b = (uHalf - vCam) / rd;
      vec3 lo = min(a, b), hi = max(a, b);
      float t0 = max(max(max(lo.x, lo.y), lo.z), 0.), t1 = min(min(hi.x, hi.y), hi.z);
      tSolid = solidAt(rd); t1 = min(t1, tSolid);
      if (t1 <= t0) discard;
      float n = floor(uSteps), dt = (t1 - t0) / n;
      float t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      vec3 sum = vec3(0.); float through = 1.;
      for (float i = 0.; i < 110.; i++) {
        if (i >= n || through < .01) break;
        float d = 0.; vec3 col = uB;
        medium(vCam + rd * t, d, col);
        float al = 1. - exp(-max(d, 0.) * uGain * dt);
        sum += through * al * col; through *= 1. - al; t += dt;
      }
      gl_FragColor = vec4(sum, 1. - through) * uFade;
    }`,
    { uHalf: { value: new THREE.Vector3(...half) }, uGain: { value: gain } },
  );
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(half[0] * 2, half[1] * 2, half[2] * 2), m);
  mesh.renderOrder = 2;
  return mesh;
}

/** Glowing threads (neon tube, lightning, laser beams): exact distance from the view ray to each segment. */
export function threads(
  shared: Shared,
  own: Own,
  tint: readonly string[],
  half: [number, number, number],
  /** from, to, thickness, and optionally how far along the thread it is (0 to 1), which `flicker` can use as `s` */
  segments: [THREE.Vector3, THREE.Vector3, number, number?][],
  radius: number,
  halo: number,
  /** brightness, as a GLSL expression or function body */
  flicker = '1.',
): THREE.Mesh {
  const m = material(
    shared,
    own,
    tint,
    /* glsl */ `
    uniform vec4 uP[SEG], uQ[SEG]; uniform float uR, uHalo;
    float flick(float s) { ${flicker.includes('return') ? flicker : `return ${flicker};`} }
    void main() {
      vec3 rd = normalize(vP - vCam);
      float tmax = solidAt(rd), core = 0., glow = 0.;
      for (int i = 0; i < SEG; i++) {
        float on = clamp(flick(uQ[i].w), 0., 1.6), wide = uP[i].w;
        if (on < .01) continue;
        vec3 u = uQ[i].xyz - uP[i].xyz, w = uP[i].xyz - vCam;
        float b = dot(u, rd), c = dot(u, u), d = dot(u, w), e = dot(rd, w);
        float k = clamp((b * e - d) / max(c - b * b, 1e-5), 0., 1.);
        vec3 q = uP[i].xyz + u * k;
        float t = dot(q - vCam, rd);
        if (t > tmax + uR * 2.) continue;
        float r = length(q - vCam - rd * t) / (uR * wide);
        core = max(core, smoothstep(1.15, .5, r) * min(on, 1.));
        glow = max(glow, exp(-max(r - .6, 0.) * uR / uHalo) * min(wide, 1.) * on);
      }
      float al = clamp(max(core, glow * uGain), 0., 1.);
      vec3 col = mix(mix(uA, uB, smoothstep(.1, .7, glow)), uC, core * core * .9);
      gl_FragColor = vec4(col, 1.) * al * uFade;
    }`,
    {
      uHalf: { value: new THREE.Vector3(...half) },
      uGain: { value: 0.75 },
      uP: { value: segments.map(([a, , w]) => new THREE.Vector4(a.x, a.y, a.z, w)) },
      uQ: { value: segments.map(([, b, , s = 0]) => new THREE.Vector4(b.x, b.y, b.z, s)) },
      uR: { value: radius },
      uHalo: { value: halo },
    },
    { SEG: segments.length },
  );
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(half[0] * 2, half[1] * 2, half[2] * 2), m);
  mesh.renderOrder = 2;
  return mesh;
}

/** Moves the threads to new places. The number of segments must stay the same. */
export function reshape(mesh: THREE.Mesh, segments: [THREE.Vector3, THREE.Vector3, number, number?][]) {
  const { uP, uQ } = (mesh.material as THREE.ShaderMaterial).uniforms;
  segments.forEach(([a, b, w, s = 0], i) => {
    (uP!.value as THREE.Vector4[])[i]!.set(a.x, a.y, a.z, w);
    (uQ!.value as THREE.Vector4[])[i]!.set(b.x, b.y, b.z, s);
  });
}

/**
 * Small moving specks: ions, electrons, sparks. `motion` is GLSL that sets `vec3 q` (place) and `float a` (strength)
 * from `vec3 h` (three random numbers of this speck) and `t` (time in seconds).
 */
export function specks(shared: Shared, own: Own, count: number, size: number, colour: string, motion: string): THREE.Points {
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, rnd), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  const pts = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uFade: own.uFade, uCol: { value: new THREE.Color(colour) }, uSize: { value: size } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime, uSize; varying float vA;
        void main() {
          vec3 h = position, q = vec3(0.); float t = uTime, a = 1.;
          ${motion}
          vA = a;
          vec4 m = modelViewMatrix * vec4(q, 1.);
          gl_Position = projectionMatrix * m;
          gl_PointSize = clamp(projectionMatrix[1][1] * uSize * 420. / -m.z, 1., 14.);
        }`,
      fragmentShader: `uniform vec3 uCol; uniform float uFade; varying float vA; void main() { float r = length(gl_PointCoord - .5); if (r > .5 || vA < .01) discard; gl_FragColor = vec4(uCol, uFade * clamp(vA, 0., 1.) * smoothstep(.5, .3, r)); }`,
    }),
  );
  pts.renderOrder = 3;
  return pts;
}
