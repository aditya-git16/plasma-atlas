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
}

/** Tileable smooth noise in four independent channels. */
export function noiseTexture(size = 48): THREE.Data3DTexture {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const out = new Uint8Array(size ** 3 * 4);
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(size ** 3);
    for (const [cells, amp] of [[4, 0.56], [8, 0.29], [16, 0.15]] as const) {
      const lattice = Float32Array.from({ length: cells ** 3 }, rnd);
      const idx = new Int32Array(size);
      const nxt = new Int32Array(size);
      const w = new Float32Array(size);
      for (let i = 0; i < size; i++) {
        const u = (i / size) * cells;
        idx[i] = Math.floor(u);
        nxt[i] = (idx[i]! + 1) % cells;
        const f = u - idx[i]!;
        w[i] = f * f * (3 - 2 * f);
      }
      let k = 0;
      for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++, k++) {
            const at = (a: number, b: number, c: number) => lattice[a + cells * (b + cells * c)]!;
            const x0 = idx[x]!, x1 = nxt[x]!, y0 = idx[y]!, y1 = nxt[y]!, z0 = idx[z]!, z1 = nxt[z]!;
            const wx = w[x]!, wy = w[y]!, wz = w[z]!;
            const a = (at(x0, y0, z0) * (1 - wx) + at(x1, y0, z0) * wx) * (1 - wy) + (at(x0, y1, z0) * (1 - wx) + at(x1, y1, z0) * wx) * wy;
            const b = (at(x0, y0, z1) * (1 - wx) + at(x1, y0, z1) * wx) * (1 - wy) + (at(x0, y1, z1) * (1 - wx) + at(x1, y1, z1) * wx) * wy;
            sum[k]! += amp * (a * (1 - wz) + b * wz);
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
      for (float i = 0.; i < 72.; i++) {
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
  segments: [THREE.Vector3, THREE.Vector3, number][],
  radius: number,
  halo: number,
  flicker = '1.',
): THREE.Mesh {
  const m = material(
    shared,
    own,
    tint,
    /* glsl */ `
    uniform vec3 uP[SEG], uQ[SEG]; uniform float uW[SEG]; uniform float uR, uHalo;
    void main() {
      vec3 rd = normalize(vP - vCam);
      float tmax = solidAt(rd), core = 0., glow = 0.;
      for (int i = 0; i < SEG; i++) {
        vec3 u = uQ[i] - uP[i], w = uP[i] - vCam;
        float b = dot(u, rd), c = dot(u, u), d = dot(u, w), e = dot(rd, w);
        float s = clamp((b * e - d) / max(c - b * b, 1e-5), 0., 1.);
        vec3 q = uP[i] + u * s;
        float t = dot(q - vCam, rd);
        if (t > tmax + uR * 2.) continue;
        float r = length(q - vCam - rd * t) / (uR * uW[i]);
        core = max(core, smoothstep(1.15, .5, r));
        glow = max(glow, exp(-max(r - .6, 0.) * uR / uHalo) * min(uW[i], 1.));
      }
      float on = ${flicker};
      float al = clamp(max(core, glow * uGain) * on, 0., 1.);
      vec3 col = mix(mix(uA, uB, smoothstep(.1, .7, glow)), uC, core * core * .9);
      gl_FragColor = vec4(col, 1.) * al * uFade;
    }`,
    {
      uHalf: { value: new THREE.Vector3(...half) },
      uGain: { value: 0.75 },
      uP: { value: segments.map((s) => s[0]) },
      uQ: { value: segments.map((s) => s[1]) },
      uW: { value: segments.map((s) => s[2]) },
      uR: { value: radius },
      uHalo: { value: halo },
    },
    { SEG: segments.length },
  );
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(half[0] * 2, half[1] * 2, half[2] * 2), m);
  mesh.renderOrder = 2;
  return mesh;
}
