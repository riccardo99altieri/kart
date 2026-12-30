import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import {
  additive, alive, ball, beam, bobToon, box, clamp01, cone, cyl, drift, ease, fireworks, glowMesh, hang, hopToon, ico, outside, placed, scatter, skyAdd, skyDiscs, still, TAU, toonMesh,
} from './scenery.js';

// Lungolargo, tutto quello che non è strada. Tre settori, ognuno col suo mondo: lo spazioporto con la
// stazione e i razzi, i campi di cristallo con le meduse e la balena, la città galattica. In fondo, il buco nero.

export const SECTORS = [
  { name: 'Spazioporto', color: '#2fd4ff', soft: '#a8f0ff' },
  { name: 'Campi di cristallo', color: '#ff5fd0', soft: '#ffc2f0' },
  { name: 'Città galattica', color: '#7dff9a', soft: '#dcffe0' },
];
export const sectorAt = (track, s) => Math.min(2, Math.max(0, Math.floor((s / track.length) * 3)));
const SUN = new THREE.Vector3(0.62, 0.34, 0.71).normalize();
const HOLE = new THREE.Vector3(3150, 330, -290);
const SUITS = ['#7dff9a', '#ff8ad8', '#8fd4ff', '#ffd966', '#c79bff', '#ff9a5c'];

/** Rumore 3D a più ottave, per nebulose e pianeti. */
export function fbm(seed, oct = 5) {
  const hash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const sm = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
  const n = (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = sm(x - i), v = sm(y - j), w = sm(z - k);
    return mix(mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w);
  };
  return (x, y, z) => { let a = 0.5, s = 0; for (let o = 0; o < oct; o++) { s += a * n(x, y, z); x = x * 2.03 + 7; y = y * 2.03 + 3; z = z * 2.03 + 11; a *= 0.5; } return s; };
}

// --- cielo ------------------------------------------------------------------

const NEBULA = { deep: '#07041f', low: '#26105c', violet: '#7b3cf0', teal: '#1fb0e0', pink: '#ff4aa8', gold: '#ffc271' };
/** Nebulose dipinte una volta sola su una texture, stelle che luccicano, una galassia a spirale e un sole. */
export function cosmos(time, { cols = NEBULA, seeds = [3, 8], sun = SUN, spiral = [1080, 640, -820] } = {}) {
  const sky = new THREE.Group();
  sky.name = 'sky';
  const W = 512, H = 256, data = new Uint8Array(W * H * 4), F = fbm(seeds[0]), G = fbm(seeds[1], 4), c = new THREE.Color();
  const [deep, low, violet, teal, pink, gold] = ['deep', 'low', 'violet', 'teal', 'pink', 'gold'].map((k) => new THREE.Color(cols[k]));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = (j / (H - 1)) * Math.PI, ph = (i / W) * TAU, y = -Math.cos(th), r = Math.sin(th), x = -Math.cos(ph) * r, z = Math.sin(ph) * r;
    const a = F(x * 2.1 + 4, y * 3.2 + 4, z * 2.1 + 4), b = G(x * 1.5 + 9, y * 2 + 9, z * 1.5 + 9), belt = Math.exp(-(((y - 0.22 - 0.25 * Math.sin(ph * 2 + 1)) / 0.42) ** 2));
    c.copy(low).lerp(deep, clamp01(Math.abs(y - 0.02) * 1.7));
    c.lerp(violet, 0.75 * ease((a - 0.36) * 4) * (0.35 + 0.65 * belt));
    c.lerp(b > 0.5 ? pink : teal, 0.8 * ease((Math.abs(b - 0.5) - 0.03) * 7) * ease((a - 0.4) * 4.4) * belt);
    c.lerp(gold, 0.75 * ease((a - 0.6) * 7) * belt);
    const dust = ease((G(x * 4 + 2, y * 5, z * 4 + 5) - 0.5) * 5) * belt;
    c.multiplyScalar(1 - 0.55 * dust);
    const o = (j * W + i) * 4;
    c.convertLinearToSRGB();
    data.set([c.r * 255, c.g * 255, c.b * 255, 255], o);
  }
  const map = new THREE.DataTexture(data, W, H);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  const dome = skyAdd(sky, new THREE.SphereGeometry(1800, 40, 24), { map, side: THREE.BackSide }, -40);
  dome.material.addEventListener('dispose', () => map.dispose());

  const points = (list, size, twinkle, order) => { // [x, y, z, colore, grandezza]
    const g = new THREE.BufferGeometry(), k = new THREE.Color();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((q) => q.slice(0, 3)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(list.flatMap((q) => { k.set(q[3]); return [k.r, k.g, k.b]; }), 3));
    g.setAttribute('aS', new THREE.Float32BufferAttribute(list.map((q) => q[4]), 1));
    const mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: time, uS: { value: size } },
      vertexShader: `attribute vec3 color; attribute float aS; uniform float uT, uS; varying vec3 vC;
        void main() { float r = fract(position.x * .137 + position.y * .071); vC = color * (1. - ${twinkle.toFixed(2)} * (.5 + .5 * sin(uT * (1. + 3. * r) + r * 50.)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = aS * uS; }`,
      fragmentShader: `varying vec3 vC; void main() { vec2 q = gl_PointCoord - .5; float d = length(q); if (d > .5) discard;
        gl_FragColor = vec4(vC, smoothstep(.5, .05, d)); #include <colorspace_fragment>
        }`.replace('#include', '\n#include'),
    });
    const m = still(new THREE.Points(g, mat));
    m.renderOrder = order;
    sky.add(m);
    return m;
  };
  const rng = makeRng(409), stars = [], pal = ['#ffffff', '#fff2b8', '#9be2ff', '#ffc4f2', '#ffd98a'];
  for (let i = 0; i < 1900; i++) {
    const y = rng() * 2 - 1, a = rng() * TAU, r = Math.sqrt(1 - y * y) * 1600, big = rng() < 0.05;
    stars.push([Math.cos(a) * r, y * 1600, Math.sin(a) * r, pal[Math.floor(rng() * 5)], big ? 6 + rng() * 5 : 1.6 + rng() * 2.4]);
  }
  points(stars, 1, 0.6, -39);
  const arms = [];
  for (let i = 0; i < 1500; i++) { // galassia a due bracci
    const u = rng() ** 0.7, a = u * 7.5 + (i & 1) * Math.PI + (rng() - 0.5) * (0.35 + 0.7 * (1 - u)), r = 14 + u * 250;
    arms.push([Math.cos(a) * r + (rng() - 0.5) * 20, (rng() - 0.5) * 16 * (1 - u), Math.sin(a) * r + (rng() - 0.5) * 20, u < 0.25 ? '#7a6238' : ['#3f6fb8', '#7a48b0', '#b0487f'][i % 3], 2 + rng() * 2.6 * (1 - u)]);
  }
  arms.push([0, 0, 0, '#ffe6b0', 34], [0, 0, 0, '#8a5a30', 90]);
  const gal = points(arms, 1, 0.2, -38.5);
  gal.position.set(...spiral);
  skyDiscs(sky, sun, [[210, '#7fb8ff', 0.16], [130, '#bfe0ff', 0.3], [74, '#e8f6ff', 0.6], [44, '#ffffff', 1]], 1500, -38);
  return { sky, update: (t) => { gal.rotation.set(0.9, t * 0.02, 0.5, 'ZXY'); } };
}

const PLANETS = [
  { x: -620, y: 330, z: -1150, r: 215, cols: ['#ffbe3d', '#ff9d3a', '#ffd98a', '#f07f3c', '#ffe9b8'], air: '#ffcf6a', ring: ['#ffe6a8', '#d9a35c', '#fff3d0'], tilt: [0.32, 0.25], band: 7 },
  { x: 560, y: 260, z: 1180, r: 190, cols: ['#2fc0ff', '#48e0e8', '#1f86e0', '#a8f6ff'], air: '#6fe0ff', ring: ['#b873ff', '#7f4fe0', '#e6c4ff'], tilt: [-0.35, 0.3], band: 5 },
  { x: 1500, y: 380, z: -1150, r: 150, cols: ['#ff6fb8', '#ff97c8', '#d94a9a', '#ffc4de'], air: '#ff9ad0', band: 6 },
  { x: -2500, y: 260, z: 700, r: 130, cols: ['#a07cff', '#7d58e8', '#c9b0ff'], air: '#b89aff', ring: ['#2fd4ff', '#8ff0ff'], tilt: [0.5, 0.2], band: 5 },
  { x: 1900, y: 210, z: 980, r: 120, cols: ['#57d977', '#2f9fd9', '#8ff09a', '#2f86c8'], air: '#9affc0', band: 0 },
  { x: -1450, y: 150, z: -980, r: 74, cols: ['#b9b3cc', '#a59dbd', '#cfc9de'], air: '#d9d2f0', band: 0, craters: true },
  { x: 260, y: 180, z: -900, r: 58, cols: ['#d98f6a', '#c47a58', '#eab08c'], air: '#ffc4a0', band: 0, craters: true },
];
/** Pianeti a fasce, con crateri, anelli e un velo d'atmosfera: una mesh per i corpi, una per il velo. */
export function planets(list = PLANETS, sun = SUN) {
  const bodies = [], shells = [], c = new THREE.Color(), n = new THREE.Vector3(), q = new THREE.Color();
  list.forEach((P, i) => {
    const F = fbm(20 + i, 4), rng = makeRng(70 + i), pits = P.craters ? Array.from({ length: 16 }, () => [new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), 0.1 + rng() * 0.22]) : [];
    const tint = (g, body) => {
      const A = g.attributes.position, col = [];
      for (let k = 0; k < A.count; k++) {
        n.fromBufferAttribute(A, k).normalize();
        const f = F(n.x * 2 + 5, n.y * 2 + 5, n.z * 2 + 5), M = P.cols.length;
        const u = P.band ? (n.y * 0.5 + 0.5) * P.band + (f - 0.5) * 2.2 : clamp01((f - 0.3) * 2.8) * (M - 0.01);
        c.set(P.cols[((Math.floor(u) % M) + M) % M]);
        for (const [d, r] of pits) { const w = n.distanceTo(d); if (w < r) c.multiplyScalar(w > r * 0.8 ? 1.12 : 0.72); }
        const l = n.dot(sun);
        c.multiplyScalar(l > 0.35 ? 1 : l > -0.05 ? 0.72 : 0.36).lerp(q.set('#2a1466'), l > -0.05 ? 0 : 0.35);
        col.push(c.r, c.g, c.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.deleteAttribute('uv');
      return body(g);
    };
    bodies.push(tint(new THREE.IcosahedronGeometry(P.r, 14), (g) => g.translate(P.x, P.y, P.z)));
    if (P.ring) {
      const g = [];
      P.ring.forEach((k, j) => { const a = 1.38 + j * 0.3; g.push(part(new THREE.RingGeometry(P.r * a, P.r * (a + 0.24), 64), k, { r: [Math.PI / 2 - P.tilt[0], P.tilt[1], 0], p: [P.x, P.y, P.z] }), part(new THREE.RingGeometry(P.r * a, P.r * (a + 0.24), 64).scale(1, 1, -1), k, { r: [Math.PI / 2 - P.tilt[0], P.tilt[1], 0], p: [P.x, P.y, P.z] })); });
      bodies.push(...g);
    }
    shells.push(part(new THREE.SphereGeometry(P.r * 1.16, 32, 20), P.air, { p: [P.x, P.y, P.z] }));
  });
  const air = still(new THREE.Mesh(merge(shells), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: 'varying float f; varying vec3 vC; void main() { vC = color; vec4 p = modelViewMatrix * vec4(position, 1.); f = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float f; varying vec3 vC; void main() { gl_FragColor = vec4(vC, pow(f, 1.6) * .95);\n#include <colorspace_fragment>\n}',
  })));
  const group = new THREE.Group();
  group.add(still(new THREE.Mesh(merge(bodies), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }))), air);
  return group;
}

/** Il buco nero oltre il traguardo, col disco di gas che gira. */
function blackHole(time) {
  const g = new THREE.Group(), R = 150;
  g.position.copy(HOLE);
  const disc = (r0, r1, op) => {
    const m = still(new THREE.Mesh(new THREE.RingGeometry(r0, r1, 72, 4), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: time, a: { value: r0 }, b: { value: r1 }, uO: { value: op } },
      vertexShader: 'varying vec2 q; void main() { q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float uT, a, b, uO; varying vec2 q;
        void main() { float r = length(q), u = (r - a) / (b - a), t = atan(q.y, q.x) + uT * .5 * (1.6 - u);
        float n = .6 + .25 * sin(t * 3. + u * 22.) + .2 * sin(t * 7. - u * 31.);
        vec3 c = mix(vec3(1., .93, .75), mix(vec3(1., .45, .12), vec3(.62, .14, .85), smoothstep(.35, 1., u)), smoothstep(0., .35, u));
        gl_FragColor = vec4(c, n * uO * smoothstep(0., .05, u) * pow(1. - u, 1.3));
        #include <colorspace_fragment>
        }`,
    })));
    g.add(m);
    return m;
  };
  const halo = disc(R * 1.02, R * 1.9, 1), flat = disc(R * 1.25, R * 4.2, 1.1);
  halo.rotation.y = -Math.PI / 2;
  flat.rotation.set(Math.PI / 2 - 0.2, 0.16, 0);
  g.add(still(new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshBasicMaterial({ color: '#04020c', fog: false }))));
  return g;
}

// --- materiali --------------------------------------------------------------

/** Luci che corrono: la geometria ha `aS` (metri lungo la pista, o giri di un anello). */
export function pulseMaterial(time, { len = 60, speed = 1.2, low = 0.35, high = 1.5, opts = {} } = {}) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = time;
    sh.vertexShader = `attribute float aS; uniform float uT; varying float vP;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n vP = aS / ${len.toFixed(2)} - uT * ${speed.toFixed(2)};`);
    sh.fragmentShader = `varying float vP;\n${sh.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= ${low.toFixed(2)} + ${(high - low).toFixed(2)} * pow(1. - abs(fract(vP) * 2. - 1.), 3.);`);
  };
  m.customProgramCacheKey = () => `pulse${len}|${speed}|${low}|${high}`;
  return m;
}
/** Oro lucidato: di striscio riflette la nebulosa, e ogni tanto ci corre sopra un riflesso. */
export function goldMaterial(time, opts) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = time;
    sh.vertexShader = `varying vec3 vW;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = `uniform float uT; varying vec3 vW;\n${sh.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 V = normalize(vW - cameraPosition);
      float fr = pow(1. - clamp(-V.y, 0., 1.), 5.);
      vec3 env = mix(vec3(.30, .08, .62), vec3(.95, .22, .42), .5 + .5 * sin(V.x * 5. + V.z * 4.)) + vec3(.1, .25, .3) * (.5 + .5 * sin(V.z * 7. - 1.));
      diffuseColor.rgb = mix(diffuseColor.rgb, env, fr * .5);
      float g = sin((vW.x + vW.z * .6) * .045 - uT * .9);
      diffuseColor.rgb += vec3(1., .82, .45) * smoothstep(.93, 1., g) * .22;`);
  };
  m.customProgramCacheKey = () => 'gold';
  return m;
}
const withS = (g, f) => { const P = g.attributes.position, a = new Float32Array(P.count); for (let i = 0; i < P.count; i++) a[i] = f(P.getX(i), P.getY(i), P.getZ(i)); g.setAttribute('aS', new THREE.BufferAttribute(a, 1)); return g; };

// --- cose che volano --------------------------------------------------------

/** Una flotta di copie mosse a mano: `at(i, t, O)` riempie posizione, rotazione e scala. */
export function fleet(geo, mat, N, at, colors) {
  const m = still(new THREE.InstancedMesh(geo, mat, N)), M = new THREE.Matrix4(), O = { p: new THREE.Vector3(), r: new THREE.Euler(0, 0, 0, 'YXZ'), s: new THREE.Vector3(1, 1, 1) }, Q = new THREE.Quaternion(), K = new THREE.Color();
  if (colors) for (let i = 0; i < N; i++) m.setColorAt(i, K.set(colors[i % colors.length]));
  return { group: m, update(t) { for (let i = 0; i < N; i++) { at(i, t, O); m.setMatrixAt(i, M.compose(O.p, Q.setFromEuler(O.r), O.s)); } m.instanceMatrix.needsUpdate = true; } };
}

/** La stazione spaziale: ruota abitata, mozzo, pannelli solari. */
function station(x, y, z, k) {
  const g = new THREE.Group(), w = '#e9ecf8', d = '#8c93b8', wheel = [part(new THREE.TorusGeometry(46, 6, 8, 40), w), part(new THREE.TorusGeometry(46, 6.4, 6, 40).scale(1, 1, 0.35), '#ffb13d'), part(new THREE.TorusGeometry(20, 1.6, 6, 28), d)], glow = [];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; wheel.push(beam([Math.cos(a) * 8, Math.sin(a) * 8, 0], [Math.cos(a) * 42, Math.sin(a) * 42, 0], 3, i & 1 ? w : d)); }
  for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU; for (const s of [-1, 1]) glow.push(box(2.4, 2, 0.6, i % 5 ? '#9beaff' : '#ffe08a', Math.cos(a) * 46, Math.sin(a) * 46, s * 5.9, [0, 0, a])); }
  const spin = new THREE.Group();
  spin.add(toonMesh(wheel), glowMesh(glow));
  const hub = [cyl(8, 8, 46, w, 0, 0, 0, 14, [Math.PI / 2, 0, 0]), cyl(9, 9, 5, '#ff5a4e', 0, 0, 14, 14, [Math.PI / 2, 0, 0]), cone(8, 12, d, 0, 0, 29, 14, [Math.PI / 2, 0, 0]), cyl(5, 9, 8, d, 0, 0, -26, 14, [Math.PI / 2, 0, 0])];
  for (const s of [-1, 1]) { hub.push(box(2, 2, 60, d, s * 14, 0, -30)); for (const q of [-1, 1]) for (let i = 0; i < 4; i++) hub.push(box(24, 0.6, 9, i & 1 ? '#2f6fe0' : '#2558c0', s * 28, q * 0.2, -14 - i * 11)); }
  g.add(spin, toonMesh(hub));
  g.position.set(x, y, z);
  g.rotation.set(0.25, 0.9, 0.1);
  g.scale.setScalar(k);
  return { group: g, update: (t) => { spin.rotation.z = t * 0.1; } };
}

/** La balena spaziale: nuota piano, il dorso coperto di stelle. */
function whale(time) {
  const N = 22, S = 14, pos = [], col = [], idx = [], c = new THREE.Color(), back = new THREE.Color('#3a4fd0'), belly = new THREE.Color('#c9d6ff'), dark = new THREE.Color('#2a2f96');
  for (let i = 0; i <= N; i++) {
    const u = i / N, z = 46 - u * 92, r = 13.5 * Math.sin(Math.PI * Math.min(1, u * 1.15 + 0.02) ** 0.62) * (1 - 0.35 * u) + 1.4, flat = u > 0.86 ? 1 - (u - 0.86) * 3 : 1;
    for (let j = 0; j < S; j++) {
      const a = (j / S) * TAU, x = Math.sin(a) * r * (u > 0.86 ? 1.05 : 1), y = Math.cos(a) * r * 0.82 * flat - (Math.cos(a) < -0.2 && u < 0.4 ? 1.5 : 0);
      pos.push(x, y, z);
      c.copy(Math.cos(a) < -0.25 ? belly : (j + i) % 5 === 0 ? dark : back);
      if (Math.cos(a) < -0.25 && j & 1) c.multiplyScalar(0.86); // pieghe della gola
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const a = i * S + j, b = i * S + ((j + 1) % S); idx.push(a, a + S, b, b, a + S, b + S); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const body = g.toNonIndexed();
  body.computeVertexNormals();
  const solid = [body], fin = (s) => part(new THREE.SphereGeometry(1, 8, 6), '#2f3fb8', { p: [s * 19, -5, 14], r: [0.1, s * 0.5, s * -0.45], s: [12, 0.9, 4.6] });
  solid.push(fin(-1), fin(1), ...[-1, 1].map((s) => part(new THREE.SphereGeometry(1, 8, 6), '#2f3fb8', { p: [s * 9.5, 0.4, -50], r: [0, s * 0.6, s * 0.12], s: [12, 0.9, 5] })), ...[-1, 1].flatMap((s) => [ball(1.5, '#ffffff', s * 11.2, -1.2, 31), ball(0.95, '#1a1040', s * 12.2, -1.1, 31.6)]));
  const rng = makeRng(5), glow = [];
  for (let i = 0; i < 46; i++) { const u = 0.1 + rng() * 0.7, a = (rng() - 0.5) * 2.4, r = 13.5 * Math.sin(Math.PI * (u * 1.15 + 0.02) ** 0.62) * (1 - 0.35 * u) + 1.6; glow.push(ico(0.35 + rng() * 0.45, ['#8ff6ff', '#fff3b0', '#ffb0f0'][i % 3], Math.sin(a) * r, Math.cos(a) * r * 0.82, 46 - u * 92, [1, 1, 1], 0)); }
  const swim = (mat, key) => { mat.onBeforeCompile = (sh) => { sh.uniforms.uT = time; sh.vertexShader = `uniform float uT;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n float w = clamp((30. - position.z) / 80., 0., 1.); transformed.y += sin(uT * 1.1 + position.z * .035) * w * w * 9. + sin(uT * 1.1 - 1.2) * max(0., abs(position.x) - 12.) * .35 * step(0., position.z);'); }; mat.customProgramCacheKey = () => key; return mat; };
  const group = new THREE.Group();
  group.add(still(new THREE.Mesh(merge(solid.map((q) => { q.deleteAttribute('uv'); return q; })), swim(toon({ side: THREE.DoubleSide }), 'whaleA'))), still(new THREE.Mesh(merge(glow), swim(new THREE.MeshBasicMaterial({ vertexColors: true }), 'whaleB'))));
  return { group, update(t) { // un giro largo che scavalca la pista nel secondo settore
    const a = t * 0.05 + 0.6;
    group.position.set(-70 + Math.sin(a) * 300, 105 + Math.sin(a * 2) * 26, -20 + Math.cos(a) * 250);
    group.rotation.set(Math.cos(a * 2) * -0.12, Math.atan2(Math.cos(a) * 300, -Math.sin(a) * 250), 0.18, 'YXZ');
  } };
}

/** La torre dei palazzi: facce scure con file di finestre accese. */
function tower(rng, tint) {
  const parts = [], paint = new FlatPaint(), w = 9, h = 60;
  parts.push(box(w, h, w, '#3a2f86', 0, h / 2, 0), box(w + 1.6, 2, w + 1.6, tint, 0, h * 0.62, 0), box(w + 1.2, 1.4, w + 1.2, tint, 0, h, 0), box(w * 0.6, 12, w * 0.6, '#4a3da0', 0, h + 6, 0), cyl(0.3, 0.5, 14, '#d9d2ff', 0, h + 18, 0, 5), ico(1.1, tint, 0, h + 25.6, 0, [1, 1, 1], 0));
  for (let y = 4; y < h - 3; y += 4) for (let i = 0; i < 4; i++) for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (rng() < 0.42) continue;
    const o = -w / 2 + 1 + i * (w - 1.6) / 4, col = ['#ffe08a', '#ffe08a', '#8ff0ff', '#ff9ad8'][Math.floor(rng() * 4)], e = w / 2 + 0.06, q = (l, dy) => (ax ? [ax * e, y + dy, l] : [l, y + dy, az * e]);
    paint.quad(q(o, 0), q(o + 1.3, 0), q(o + 1.3, 2.2), q(o, 2.2), col);
  }
  const g = paint.geometry();
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(paint.pos.length), 3));
  return { solid: merge(parts), lights: g };
}

/** Riempie il cosmo attorno alla pista. */
export function spaceLife(track, C) {
  const group = new THREE.Group(), time = { value: 0 }, rng = makeRng(719), solid = [], glow = [], { road, length: L, pts } = track;
  const { sky, update: turn } = cosmos(time);
  group.add(sky, planets(), blackHole(time));
  const ok = (x, z, r) => track.wallDist(x, z) > r && (!track.cut || track.locateCut(x, z).dist > track.cutHalf + r * 0.8);

  // --- luci che corrono lungo i bordi e archi al neon sopra la strada ---
  const edge = new FlatPaint(), eS = [], v = (o, l, dy) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
  const n = pts.length;
  for (let i = 0; i + 1 < n; i++) {
    const s = (i - track.startIdx) * track.ds;
    if (track.inJumpGap(s + track.ds / 2)) continue;
    const p = pts[i], q = pts[i + 1], k = SECTORS[sectorAt(track, s)];
    for (const sg of [-1, 1]) {
      edge.quad(v(p, sg * (road + 0.15), 0.06), v(q, sg * (road + 0.15), 0.06), v(q, sg * (road + 0.95), 0.06), v(p, sg * (road + 0.95), 0.06), k.color);
      edge.quad(v(p, sg * (road + 1.14), -0.5), v(q, sg * (road + 1.14), -0.5), v(q, sg * (road + 1.14), -1.2), v(p, sg * (road + 1.14), -1.2), k.soft);
      for (let r = 0; r < 2; r++) eS.push(s, s + track.ds, s + track.ds, s, s + track.ds, s);
    }
  }
  const eg = edge.geometry();
  eg.setAttribute('aS', new THREE.Float32BufferAttribute(eS, 1));
  group.add(still(new THREE.Mesh(eg, pulseMaterial(time, { len: 70, speed: 0.9, low: 0.55, high: 1.7 }))));
  const hoops = [], thirds = [L / 3, (2 * L) / 3];
  for (let s = 90; s < L - 60; s += 172) {
    if (thirds.some((q) => Math.abs(q - s) < 60) || (s > 2920 && s < 3040) || (s > 2260 && s < 2330)) continue;
    const o = track.at(s), R = road + 3.4, k = SECTORS[sectorAt(track, s)], M = new THREE.Matrix4().makeRotationY(o.a).setPosition(o.x, o.y - 1, o.z);
    for (const [r, t, col] of [[R, 0.5, k.color], [R + 1.5, 0.22, '#ffffff']]) hoops.push(withS(part(new THREE.TorusGeometry(r, t, 5, 36, Math.PI), col, { s: [1, 0.72, 1] }), (x, y) => Math.abs(Math.atan2(y, x) - Math.PI / 2)).applyMatrix4(M));
    for (const sg of [-1, 1]) solid.push(...[box(3.4, 5, 3.4, '#4a3da0', sg * (R + 0.7), -1.4, 0), box(3.8, 0.8, 3.8, '#ffd21f', sg * (R + 0.7), 1.2, 0), cone(2, 4, '#3a2f86', sg * (R + 0.7), -5.8, 0, 6, [Math.PI, 0, 0])].map((g) => g.applyMatrix4(M)));
  }
  group.add(still(new THREE.Mesh(merge(hoops), pulseMaterial(time, { len: 0.9, speed: -0.8, low: 0.5, high: 1.6 }))));

  // --- portali: partenza, settori, traguardo ---
  const at = (s) => { const o = track.at(s); return { o, M: new THREE.Matrix4().makeRotationY(o.a).setPosition(o.x, o.y, o.z) }; };
  const checker = (h, a, b) => Array.from({ length: 40 }, (_, k) => [0, 1].map((r) => box(1.05, 1.05, 0.9, (r + k) & 1 ? a : b, -20.5 + k * 1.05, h + r * 1.05, 0))).flat();
  for (const [s, text, col] of [[0, 'Lungolargo', '#2fd4ff'], [L, 'Traguardo', '#ff5a8a']]) {
    const { o, M } = at(s), X = road + 3;
    solid.push(...[
      ...[-X, X].flatMap((x) => [cyl(1.5, 2.2, 17, '#f2bf2c', x, 5.5, 0, 8), cyl(2.6, 2.6, 1.4, '#ffe87a', x, 13.6, 0, 8), cyl(2.9, 1.2, 5, '#b57f14', x, -4.6, 0, 8), part(new THREE.OctahedronGeometry(2.4, 0), col, { p: [x, 17.6, 0], s: [1, 1.5, 1] }), part(new THREE.TorusGeometry(3.4, 0.35, 6, 18), '#ffffff', { p: [x, 17.6, 0], r: [1.2, 0.3, 0] })]),
      ...checker(10.6, C.dark, '#ffffff'), box(X * 2, 0.7, 1.3, '#ffd21f', 0, 9.8, 0), box(X * 2, 0.7, 1.3, '#ffd21f', 0, 13, 0), box(27, 4.6, 0.8, '#1a1040', 0, 16, 0), box(28, 0.4, 1, col, 0, 18.4, 0), box(28, 0.4, 1, col, 0, 13.6, 0),
    ].map((g) => g.applyMatrix4(M)));
    hang(group, text, 25, 4, o.x - Math.sin(o.a) * 0.4, o.y + 16, o.z - Math.cos(o.a) * 0.4, o.a, { bg: '#1a1040', fg: '#ffe87a' });
  }
  const gates = [], veil = [];
  thirds.forEach((s, i) => { // un anello enorme da attraversare, con il velo d'energia
    const { o, M } = at(s), k = SECTORS[i + 1], R = road + 7;
    for (const [r, t, c] of [[R, 1.1, k.color], [R + 2.4, 0.5, '#ffd21f'], [R - 1.6, 0.3, '#ffffff']]) gates.push(withS(part(new THREE.TorusGeometry(r, t, 6, 64), c, { p: [0, 7, 0] }), (x, y) => (Math.atan2(y - 7, x) / TAU) * 4).applyMatrix4(M));
    veil.push(part(new THREE.CircleGeometry(R - 1.6, 48), k.color, { p: [0, 7, 0] }).applyMatrix4(M));
    for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU; solid.push(part(new THREE.OctahedronGeometry(2.2, 0), '#ffd21f', { p: [Math.cos(a) * (R + 2.4), 7 + Math.sin(a) * (R + 2.4), 0], s: [1, 1.4, 1] }).applyMatrix4(M)); }
    hang(group, `Settore ${i + 2} · ${k.name}`, 26, 3.4, o.x - Math.sin(o.a) * 2, o.y + 22, o.z - Math.cos(o.a) * 2, o.a, { bg: '#1a1040', fg: k.soft, edge: k.color });
  });
  group.add(still(new THREE.Mesh(merge(gates), pulseMaterial(time, { len: 1, speed: 0.6, low: 0.6, high: 1.6 }))), still(new THREE.Mesh(merge(veil), additive({ vertexColors: true, opacity: 0.16 }))));

  // --- tribune sospese con il pubblico alieno ---
  const crowd = [], tall = [];
  const stand = (s, sd, len, rows, d = 10) => {
    for (let q = s; q < s + len; q += 8) {
      const p = outside(track, q, sd, d);
      if (!ok(p.x, p.z, 7)) continue;
      const f = p.face;
      solid.push(...placed([box(8.1, 1.4, rows * 2 + 2, '#4a3da0', 0, -0.4, -rows), cone(3, 5, '#2f2570', 0, -3.4, -rows, 6, [Math.PI, 0, 0]), ...Array.from({ length: rows }, (_, r) => box(8.1, 1.1 + r * 1.2, 2, r & 1 ? '#6a55c8' : '#5a47b4', 0, 0.3 + (r * 1.2) / 2, -r * 2))], p.x, p.y + 0.6, p.z, f));
      glow.push(...placed([box(8.1, 0.35, 0.3, SECTORS[sectorAt(track, q)].color, 0, 0.8, 1.2), box(8.1, 0.3, 0.3, '#ffd21f', 0, -0.9, 1.1)], p.x, p.y + 0.6, p.z, f));
      for (let r = 0; r < rows; r++) for (let k = 0; k < 5; k++) if (rng() < 0.66) {
        const lx = -3.3 + k * 1.6 + rng() * 0.5, lz = -r * 2;
        (rng() < 0.6 ? crowd : tall).push([p.x + Math.cos(f) * lx + Math.sin(f) * lz, p.y + 1.45 + r * 1.2, p.z - Math.sin(f) * lx + Math.cos(f) * lz, 1.1 + rng() * 0.45, f + (rng() - 0.5) * 0.6, SUITS[Math.floor(rng() * 6)]]);
      }
    }
  };
  for (const [s, sd, len, rows] of [[-30, -1, 72, 4], [-30, 1, 72, 4], [290, 1, 40, 3], [590, -1, 40, 3], [820, 1, 40, 3], [1100, -1, 40, 3], [1440, 1, 40, 3], [1800, -1, 40, 3], [2060, 1, 40, 3], [2460, 1, 40, 3], [2760, -1, 48, 4], [2900, 1, 48, 4], [3010, -1, 56, 4], [3280, 1, 48, 4], [3500, -1, 48, 4], [3680, 1, 48, 4], [3900, -1, 100, 5], [3900, 1, 100, 5]]) stand(s, sd, len, rows);
  const eyes = (y, r) => [-0.15, 0.15].flatMap((x) => [part(new THREE.OctahedronGeometry(0.17, 0), '#ffffff', { p: [x, y, r] }), box(0.1, 0.12, 0.06, '#1a1040', x, y, r + 0.12)]);
  const alien = merge([cyl(0.24, 0.42, 1, '#ffffff', 0, 0.5, 0, 6), ball(0.44, '#ffffff', 0, 1.35, 0, [1.1, 0.85, 1], 6), ...eyes(1.42, 0.36), ...[-0.2, 0.2].flatMap((x) => [cone(0.05, 0.5, '#ffffff', x, 1.88, 0, 3), part(new THREE.OctahedronGeometry(0.12, 0), '#ffd21f', { p: [x, 2.1, 0] })])]);
  const lanky = merge([cyl(0.18, 0.36, 1.5, '#ffffff', 0, 0.75, 0, 7), ball(0.36, '#ffffff', 0, 1.8, 0, [0.9, 1.2, 0.9], 6), ico(0.2, '#ffffff', 0, 1.9, 0.26, [1, 1, 1], 0), box(0.16, 0.18, 0.08, '#1a1040', 0, 1.9, 0.44)]);
  group.add(scatter(alien, crowd, hopToon(time, 0.6, 5), 420, 200), scatter(lanky, tall, hopToon(time, 0.5, 4.2), 420, 200));

  // --- settore 1: stazione, astronauti, satelliti, basi sugli asteroidi ---
  const nauts = [], sats = [], rocks = [], crystals = [], jelly = [];
  const spot = (s0, s1, d0, d1, dy, clear) => { for (let k = 0; k < 30; k++) { const p = outside(track, s0 + rng() * (s1 - s0), rng() < 0.5 ? -1 : 1, d0 + rng() ** 1.6 * (d1 - d0)); if (ok(p.x, p.z, clear)) return [p.x, p.y + dy[0] + rng() * (dy[1] - dy[0]), p.z, p]; } return null; };
  for (let i = 0; i < 26; i++) { const q = spot(20, L * 0.36, 9, 34, [1, 13], 7); if (q) nauts.push([q[0], q[1], q[2], 1.5 + rng(), q[3].face + (rng() - 0.5), ['#ffffff', '#ffd9b0', '#cfe6ff'][i % 3]]); }
  for (let i = 0; i < 12; i++) { const q = spot(20, L * 0.36, 34, 130, [10, 60], 28); if (q) sats.push([q[0], q[1], q[2], 1.6 + rng() * 1.4, rng() * 6]); }
  for (let i = 0; i < 190; i++) { const q = spot(-40, L + 200, 34, 330, [-70, 70], 26); if (q) rocks.push([q[0], q[1], q[2], 0.8 + rng() * 2.6, rng() * 6.3, ['#a48fd8', '#8f7ac8', '#c79ad0', '#d9a35c'][Math.floor(rng() * 4)]]); }
  for (let i = 0; i < 150; i++) { const q = spot(L * 0.31, L * 0.68, 12, 130, [-26, -6], 9); if (q) crystals.push([q[0], q[1], q[2], 0.7 + rng() * 1.7, rng() * 6.3, ['#ff6fd8', '#8f7bff', '#5fe0ff', '#ffb0f0', '#b46bff'][Math.floor(rng() * 5)]]); }
  for (let i = 0; i < 26; i++) { const q = spot(L * 0.33, L * 0.67, 10, 90, [8, 44], 9); if (q) jelly.push([q[0], q[1], q[2], 1.2 + rng() * 2.2, rng() * 6.3, ['#ff8ae0', '#8fd8ff', '#c9a0ff', '#8fffd8'][i % 4]]); }
  const naut = merge([box(1, 1.2, 0.7, '#ffffff', 0, 0, 0), box(0.9, 1, 0.5, '#8c93b8', 0, 0.1, -0.55), ball(0.62, '#ffffff', 0, 1.05, 0, [1, 1, 1], 9), ball(0.5, '#ffb13d', 0, 1.08, 0.2, [0.95, 0.75, 1], 8), box(0.36, 1, 0.4, '#ffffff', -0.75, 0.7, 0, [0, 0, 0.7]), box(0.36, 0.9, 0.4, '#ffffff', 0.72, -0.1, 0.2, [0.4, 0, -0.5]), box(0.4, 1, 0.45, '#ffffff', -0.28, -1, 0.1, [0.3, 0, 0]), box(0.4, 1, 0.45, '#ffffff', 0.28, -1, -0.1, [-0.35, 0, 0]), box(0.42, 0.3, 0.6, '#ff5a4e', -0.28, -1.5, 0.3), box(0.42, 0.3, 0.6, '#ff5a4e', 0.28, -1.5, -0.2), box(0.5, 0.3, 0.1, '#2fd4ff', 0, 0.15, 0.4)]);
  const sat = merge([box(2, 2, 3, '#ffd966', 0, 0, 0), box(1.6, 0.2, 0.2, '#8c93b8', 0, 0, 0), ...[-1, 1].flatMap((s) => [box(5, 0.15, 2.2, '#2f6fe0', s * 4.2, 0, 0), box(0.2, 0.25, 2.3, '#ffffff', s * 3, 0, 0), box(0.2, 0.25, 2.3, '#ffffff', s * 5.2, 0, 0)]), cone(1.6, 0.9, '#ffffff', 0, 0, 2.2, 10, [-Math.PI / 2, 0, 0]), ico(0.25, '#ff5a4e', 0, 0, 3, [1, 1, 1], 0)]);
  const rock = merge([ico(3.2, '#ffffff', 0, 0, 0, [1.25, 0.85, 1], 1), ico(1.7, '#d9d0f0', 2.6, 0.8, 0.9, [1, 1, 1], 0), ico(0.8, '#8a78b8', -1.4, 1.9, 1.2, [1.2, 0.5, 1.2], 0), ico(0.6, '#8a78b8', 1, 2, -1.3, [1.3, 0.5, 1.2], 0)]);
  // cristalli: scuri alla base e accesi in punta, su uno zoccolo di roccia
  const shard = (h, r, x, z, rx, rz) => { const g = part(new THREE.CylinderGeometry(r * 0.72, r, h, 5, 1), '#ffffff', { p: [0, h / 2, 0] }), t = part(new THREE.ConeGeometry(r * 0.72, r * 1.7, 5), '#ffffff', { p: [0, h + r * 0.85, 0] }), M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, 0, z); return [g, t].map((q) => q.applyMatrix4(M)); };
  const cg = merge([...shard(13, 2.1, 0, 0, 0.05, -0.06), ...shard(8, 1.5, 2.2, 0.6, 0.1, -0.45), ...shard(7, 1.3, -2, 0.8, 0.15, 0.5), ...shard(6, 1.2, 0.3, 2.2, 0.55, 0), ...shard(5, 1, -0.4, -2, -0.6, 0.1)]), CP = cg.attributes.position, CN = cg.attributes.normal, CC = cg.attributes.color;
  for (let i = 0; i < CP.count; i++) { const k = (0.32 + 0.85 * clamp01(CP.getY(i) / 14)) * (0.8 + 0.3 * CN.getX(i) + 0.15 * CN.getZ(i)); CC.setXYZ(i, k, k, k); }
  const bell = merge([part(new THREE.SphereGeometry(2, 12, 6, 0, TAU, 0, Math.PI * 0.55), '#ffffff'), part(new THREE.TorusGeometry(1.95, 0.16, 5, 14), '#fff6d0', { r: [Math.PI / 2, 0, 0], p: [0, -0.3, 0] }), ...Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * TAU; return part(new THREE.CylinderGeometry(0.12, 0.03, 4 + (i % 3), 4, 3), '#e6d9ff', { p: [Math.cos(a) * 1.2, -2.5 - (i % 3) / 2, Math.sin(a) * 1.2] }); })]);
  const jm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  jm.onBeforeCompile = (sh) => { sh.uniforms.uT = time; sh.vertexShader = `uniform float uT;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
    float ph = instanceMatrix[3].x * .37, b = sin(uT * 2. + ph); transformed.xz *= 1. + b * .13 * step(-.4, position.y); transformed.y += b * -.35;
    float tl = max(0., -position.y - .4); transformed.x += sin(uT * 2.2 + position.y * .9 + ph) * tl * .16; transformed.y += sin(uT * .7 + ph) * 1.4;`); };
  jm.customProgramCacheKey = () => 'jelly';
  group.add(scatter(naut, nauts, bobToon(time, 0.7, 0.9), 700, 300), scatter(sat, sats, bobToon(time, 1.2, 0.4), 1e5), scatter(rock, rocks, bobToon(time, 1.5, 0.35), 1100), scatter(cg, crystals, new THREE.MeshBasicMaterial({ vertexColors: true }), 700), scatter(ico(4.4, '#5a4a94', 0, -1.4, 0, [1.3, 0.8, 1.2], 0), crystals.map((q) => q.slice(0, 5)), toon(), 700), scatter(bell, jelly, jm, 1e5));

  // --- settore 3: isole-città con i palazzi accesi e il traffico in volo ---
  const isles = [], towers = [[], []], P = [0, 1].map((i) => tower(makeRng(40 + i), i ? '#ff8ad8' : '#7dffb0'));
  for (const [s, sd, d, R, dy] of [[2720, 1, 74, 46, -40], [2830, -1, 86, 54, -52], [2990, 1, 100, 60, -46], [3090, -1, 72, 44, -44], [3230, 1, 80, 50, -52], [3340, -1, 96, 62, -60], [3480, 1, 78, 46, -46], [3590, -1, 88, 54, -50], [3720, 1, 104, 64, -58], [3830, -1, 80, 48, -48], [3960, 1, 92, 56, -52], [4090, -1, 90, 56, -50]]) {
    const p = outside(track, s, sd, d), y = p.y + dy;
    if (!ok(p.x, p.z, R + 8)) continue;
    isles.push([p.x, y, p.z, R / 40, rng() * 6]);
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + rng(), r = Math.sqrt((i + 0.4) / 9) * R * 0.78; towers[i & 1].push([p.x + Math.cos(a) * r, y + 1, p.z + Math.sin(a) * r, 0.65 + rng() * 0.75 * (1.25 - r / R), rng() * 6]); }
  }
  const isle = merge([cyl(40, 36, 4, '#5a47b4', 0, -1, 0, 22), cyl(41, 41, 1.2, '#ffd21f', 0, 1, 0, 22), cyl(36, 6, 34, '#3a2f86', 0, -20, 0, 14), cyl(6, 1, 14, '#7dff9a', 0, -44, 0, 8), part(new THREE.TorusGeometry(26, 1, 5, 22), '#7dff9a', { p: [0, -14, 0], r: [Math.PI / 2, 0, 0] })]);
  group.add(scatter(isle, isles, toon(), 1e5));
  P.forEach((q, i) => group.add(scatter(q.solid, towers[i], toon(), 1e5), scatter(q.lights, towers[i], new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), 1e5)));

  // cartelli luminosi sospesi
  for (const [s, sd, text, k] of [[180, 1, 'Buon viaggio!', 0], [700, -1, 'Orbita bassa', 0], [1560, 1, 'Non toccare i cristalli', 1], [2180, -1, 'Balene in transito', 1], [2560, 1, 'Quasi in città', 1], [3180, -1, 'Hotel Via Lattea', 2], [3640, 1, 'Pizza Cosmica', 2], [3800, -1, 'Ultima fermata', 2]]) {
    const p = outside(track, s, sd, 15), o = track.at(s - 60), a = Math.atan2(p.x - o.x, p.z - o.z);
    if (!ok(p.x, p.z, 12)) continue;
    solid.push(...placed([box(19.4, 5.4, 0.8, '#1a1040', 0, 0, 0.5), cone(1.6, 4, '#ffd21f', 0, -5, 0.5, 6, [Math.PI, 0, 0]), box(0.6, 3, 0.6, '#ffd21f', 0, -3, 0.5)], p.x, p.y + 10, p.z, a));
    hang(group, text, 18.6, 4.6, p.x, p.y + 10, p.z, a, { bg: '#1a1040', fg: SECTORS[k].soft, edge: SECTORS[k].color });
  }
  group.add(toonMesh(solid), glowMesh(glow));

  // --- razzi, dischi volanti, comete, auto volanti ---
  const flame = part(new THREE.ConeGeometry(1.5, 9, 8), '#ffb13d', { p: [0, 0, -13.4], r: [-Math.PI / 2, 0, 0] });
  const rocket = merge([part(new THREE.CylinderGeometry(1.9, 2.4, 11, 10), '#ffffff', { r: [Math.PI / 2, 0, 0] }), cone(1.95, 5, '#ff5a4e', 0, 0, 8, 10, [Math.PI / 2, 0, 0]), part(new THREE.CylinderGeometry(2.45, 2.45, 1.6, 10), '#2fd4ff', { r: [Math.PI / 2, 0, 0], p: [0, 0, -2] }), cyl(1.6, 2.4, 2.2, '#5a5470', 0, 0, -6.6, 10, [-Math.PI / 2, 0, 0]), ...[0, 1, 2].map((i) => { const a = (i / 3) * TAU; return box(0.5, 3.6, 4, '#ff5a4e', Math.sin(a) * 3.2, Math.cos(a) * 3.2, -5.4, [0, 0, -a]); }), ball(0.95, '#8ff0ff', 0, 1.7, 3), flame, part(new THREE.ConeGeometry(0.8, 5, 8), '#fff6c0', { p: [0, 0, -11.6], r: [-Math.PI / 2, 0, 0] })]);
  const T = [[-1300, 70, -20, 260, 120, 0.16], [-820, 60, -300, 300, 90, -0.13], [-1500, 95, 120, 220, 200, 0.14], [900, 80, 250, 330, 160, 0.12]], V = new THREE.Vector3(), W = new THREE.Vector3();
  const way = (i, t, out) => { const [x, y, z, a, b, w] = T[i], u = t * w + i * 2; return out.set(x + Math.sin(u) * a, y + Math.sin(u * 2 + i) * 34, z + Math.cos(u) * b); };
  const rockets = fleet(rocket, toon(), T.length, (i, t, O) => { way(i, t, V); way(i, t + 0.1, W).sub(V); O.p.copy(V); O.r.set(-Math.atan2(W.y, Math.hypot(W.x, W.z)), Math.atan2(W.x, W.z), t * 0.6); O.s.setScalar(1.5); });
  const TR = 16, trail = fleet(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }), T.length * TR, (i, t, O) => { const k = ((i % TR) / TR + t * 0.5) % 1; way(Math.floor(i / TR), t - 0.45 - k * 3.4, O.p); O.r.set(0, 0, 0); O.s.setScalar(2.6 * (0.5 + k) * (1 - k ** 3)); }, ['#ffd98a', '#ffffff', '#ffb0d8', '#d0e8ff']);
  const saucer = merge([part(new THREE.SphereGeometry(5, 16, 6), '#c9cfe8', { s: [1, 0.24, 1] }), part(new THREE.SphereGeometry(2.3, 12, 6, 0, TAU, 0, Math.PI / 2), '#8ff6ff', { p: [0, 0.7, 0] }), cyl(5.1, 5.1, 0.35, '#8c93b8', 0, 0, 0, 16), ...Array.from({ length: 10 }, (_, i) => ico(0.42, i & 1 ? '#ffd21f' : '#ff5fd0', Math.cos((i / 10) * TAU) * 4.4, -0.55, Math.sin((i / 10) * TAU) * 4.4, [1, 1, 1], 0)), ball(0.75, '#7dff9a', 0, 1.7, 0, [1, 1, 1], 7)]);
  const U = [[430, 1, 30], [1000, -1, 34], [1900, 1, 32], [2640, -1, 30], [3150, 1, 28], [3420, -1, 34], [3860, 1, 30]].map(([s, sd, d]) => outside(track, s, sd, d));
  const hover = (i, t, O) => { const p = U[i]; O.p.set(p.x + Math.sin(t * 0.7 + i * 2) * 13, p.y + 17 + Math.sin(t * 1.3 + i) * 3, p.z + Math.cos(t * 0.5 + i) * 11); };
  const ufos = fleet(saucer, toon(), U.length, (i, t, O) => { hover(i, t, O); O.r.set(Math.sin(t + i) * 0.16, t * 1.2, Math.cos(t * 0.8 + i) * 0.16); });
  const beams = fleet(part(new THREE.ConeGeometry(7, 26, 16, 1, true), '#ffffff', { p: [0, -13.6, 0] }), additive({ vertexColors: true, opacity: 0.17 }), U.length, (i, t, O) => { hover(i, t, O); O.r.set(0, 0, 0); }, ['#7dff9a', '#8ff6ff', '#ff9ad8']);
  const tail = part(new THREE.ConeGeometry(5, 150, 8, 1, true), '#ffffff', { p: [0, 0, -78], r: [-Math.PI / 2, 0, 0] }), TP = tail.attributes.position, TC = tail.attributes.color;
  for (let i = 0; i < TP.count; i++) { const k = clamp01(1 + TP.getZ(i) / 150); TC.setXYZ(i, k * 0.4, k * 0.8, k); }
  const comets = fleet(merge([ico(5, '#ffffff', 0, 0, 0), tail].map((g) => { g.deleteAttribute('uv'); return g; })), additive({ vertexColors: true, fog: false }), 5, (i, t, O) => {
    const f = (t * 0.045 + i * 0.21) % 1, x = -1700 + i * 760, z = i & 1 ? -1 : 1;
    O.p.set(x + (f - 0.3) * 1500, 420 - f * 260 + i * 14, z * (900 - f * 700)); O.r.set(0.12, Math.atan2(1500, -z * 700), 0); O.s.setScalar(Math.min(1, Math.sin(f * Math.PI) * 3) * 1.3 + 0.001);
  });
  const lanes = [[48, 20], [58, 28], [-50, 24], [-62, 16]], cars = fleet(merge([box(2.2, 0.9, 4.6, '#ffffff', 0, 0, 0), box(1.7, 0.8, 2.2, '#1a1040', 0, 0.8, -0.2), box(1.8, 0.35, 0.2, '#fff6c0', 0, 0, 2.35), box(2, 0.35, 0.2, '#ff3d55', 0, 0, -2.35), box(2.6, 0.2, 3.6, '#2fd4ff', 0, -0.6, 0)]), toon(), 64, (i, t, O) => {
    const [lat, h] = lanes[i % 4], dir = i & 1 ? -1 : 1, span = L * 0.36, u = (((i * 71.3 + dir * t * (34 + (i % 5) * 4)) % span) + span) % span, p = track.at(L * 0.65 + u, lat);
    O.p.set(p.x, p.y + h + Math.sin(t + i) * 0.8, p.z); O.r.set(0, p.a + (dir < 0 ? Math.PI : 0), 0); O.s.setScalar(1.5);
  }, ['#ff5a4e', '#ffd21f', '#2fd4ff', '#ff8ad8', '#ffffff', '#7dff9a']);
  const end = track.at(L);
  group.add(drift(time, { n: 230, size: 0.13, area: [110, 60, 110], colors: ['#ffffff', '#ffe9a8', '#a8ecff', '#ffc0f0'], fall: 0.4, wind: [0.6, 0.4], opacity: 0.95 }));
  const st = [-1330, 105, 215];
  alive(group, time, [turn, station(...st, 1.5), station(1050, 170, -330, 1.2), whale(time), rockets, trail, ufos, beams, comets, cars,
    fireworks({ x: end.x, z: end.z, r: [260, 460], y: [90, 210], colors: ['#ff5fd0', '#2fd4ff', '#ffd21f', '#7dff9a', '#ffffff'], bursts: 5, size: 5, power: 60 }), fireworks({ x: track.at(0).x + 60, z: track.at(0).z, r: [300, 480], y: [80, 200], colors: ['#ffd21f', '#2fd4ff', '#ff8ad8'], bursts: 3, size: 5, power: 58, seed: 7 })]);
  group.userData.time = time;
  return group;
}
