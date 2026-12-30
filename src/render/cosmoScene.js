import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { merge, part, toon } from './geo.js';
import {
  additive, alive, arrowBoards, ball, beam, bends, birds, box, clamp01, cone, cyl, drift, fireworks, glowMesh, hang, hopToon, ico, person, placed, scatter, skyAdd, still, TAU, toonMesh,
} from './scenery.js';
import { cosmos, fleet, planets, pulseMaterial } from './spaceScene.js';

// Nello Spazio, tutto quello che non è strada: l'aurora, le costellazioni che si disegnano da sole, il pianeta
// ad anelli in mezzo al circuito, il drago di stelle attorno alla cima, il treno delle stelle e gli isolotti.

const SUN = new THREE.Vector3(-0.55, 0.42, -0.72).normalize();
const CANDY = ['#7df9ff', '#ff8ad8', '#ffe14d', '#8dff9e', '#c79bff', '#ffa25c'];

/** Distanza dalla strada tenendo conto della quota: sopra e sotto ci si può stare. */
function clearOf(track) {
  // anche dove si vola: dal ciglio al nastro della scorciatoia, e dalla sua ultima rampa alla discesa
  const { pts: c } = track.cut, { from, to } = track.def.shortcut, air = (a, b, ya, yb) => Array.from({ length: 9 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 8, z: a.z + ((b.z - a.z) * i) / 8, y: ya + ((yb - ya) * i) / 8 }));
  const pts = [...track.pts, ...c, ...air(from, c[0], 36, c[0].y), ...air(c.at(-1), to, c.at(-1).y + 2, 18)], L = track.loop.centre;
  return (x, y, z, r) => Math.hypot(x - L.x, y - L.y, z - L.z) > 30 + r && pts.every((p) => Math.abs(p.y - y) > r + 12 || Math.hypot(p.x - x, p.z - z) > r + track.road + 3);
}

// Le cose del cielo non sono `transparent`: così si disegnano prima della strada, che le copre.

/** Tende di luce verde e rosa che ondeggiano all'orizzonte. */
function aurora(sky, time) {
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: time },
    vertexShader: `uniform float uT; varying vec2 q; void main() { q = uv; vec3 p = position; float w = sin(q.x * 14. + uT * .35) + .6 * sin(q.x * 31. - uT * .5);
      p.xz *= 1. + w * .045; p.y += w * 26.; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uT; varying vec2 q; void main() {
      float ray = .55 + .45 * sin(q.x * 190. + 6. * sin(q.x * 23. + uT * .4)) * sin(q.x * 73. - uT * .6);
      vec3 c = mix(vec3(.10, 1., .62), vec3(.55, .25, 1.), smoothstep(.12, .75, q.y));
      gl_FragColor = vec4(c, ray * smoothstep(0., .1, q.y) * pow(1. - q.y, 1.7) * smoothstep(0., .12, q.x) * smoothstep(0., .12, 1. - q.x) * .62);
      #include <colorspace_fragment>
      }`,
  });
  for (const [a, w, y, h, R] of [[0.2, 2.1, -30, 520, 1450], [2.6, 1.7, 40, 430, 1400], [4.4, 1.5, -10, 480, 1420]]) {
    const m = still(new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 90, 6, true, a, w), mat));
    m.position.y = y + h / 2;
    m.renderOrder = -37.5;
    sky.add(m);
  }
}

// disegni da unire coi puntini: [punti, tratti]
const FIGURES = [
  [[[-5, 0], [-4.4, 1.6], [-1.4, 1.8], [-0.4, 3.4], [1, 3.4], [1.2, 1.7], [4.6, 1.1], [5.4, 0], [3.2, -0.9], [-3.2, -0.9]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 0]]], // il kart
  [[[-4, -2], [-4.6, 2.6], [-2, 0.4], [0, 3.6], [2, 0.4], [4.6, 2.6], [4, -2]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0]]], // la corona ferrea
  [[[-5.4, 1.8], [-3.4, 0], [-5.4, -1.8], [0, 2.2], [3.6, 1], [4.8, 0], [3.6, -1], [0, -2.2], [2.8, 0.6]], [[0, 1], [1, 2], [2, 0], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 1]]], // il pesce
  [[[0, 4], [1, 1.2], [3.9, 1.2], [1.6, -0.6], [2.4, -3.4], [0, -1.7], [-2.4, -3.4], [-1.6, -0.6], [-3.9, 1.2], [-1, 1.2]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 0]]], // la stella
  [[[-3, -3], [-3.4, 1], [-3, 4], [-1.4, 2.4], [1.4, 2.4], [3, 4], [3.4, 1], [3, -3], [0, -0.4], [-1.4, 0.8], [1.4, 0.8]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [9, 8], [8, 10]]], // il gatto
];

/** Costellazioni: i tratti si accendono uno dopo l'altro, poi sfumano e ricominciano. */
function constellations(sky, time) {
  const pos = [], u = [], dots = [], R = 1380;
  FIGURES.forEach(([P, E], k) => {
    const a = [0.75, 2.05, 3.35, 4.5, 5.65][k], el = [0.36, 0.42, 0.33, 0.45, 0.38][k], K = 34;
    const m = new THREE.Object3D();
    m.position.set(Math.sin(a) * Math.cos(el) * R, Math.sin(el) * R, Math.cos(a) * Math.cos(el) * R);
    m.lookAt(0, 0, 0);
    m.updateMatrix();
    const at = (x, y) => new THREE.Vector3(x * K, y * K, 0).applyMatrix4(m.matrix);
    E.forEach(([i, j], e) => {
      const [x0, y0] = P[i], [x1, y1] = P[j], l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * 0.06, ny = ((x1 - x0) / l) * 0.06;
      const q = [at(x0 - nx, y0 - ny), at(x1 - nx, y1 - ny), at(x1 + nx, y1 + ny), at(x0 + nx, y0 + ny)], f = [e, e + 1, e + 1, e].map((v) => v / E.length);
      for (const o of [0, 1, 2, 0, 2, 3]) { pos.push(q[o].x, q[o].y, q[o].z); u.push(f[o], k * 0.37); }
    });
    for (const [x, y] of P) { const g = new THREE.CircleGeometry(0.24 * K, 10); g.translate(x * K, y * K, 0); g.applyMatrix4(m.matrix); dots.push(part(g, '#ffffff')); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(u, 2));
  const m = still(new THREE.Mesh(g, new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: time },
    vertexShader: 'attribute vec2 aU; varying vec2 q; void main() { q = aU; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT; varying vec2 q; void main() { float f = fract(uT / 16. + q.y) * 1.6; gl_FragColor = vec4(vec3(.65, .92, 1.), step(q.x, f * 2.) * (1. - smoothstep(1.25, 1.55, f)) * .85);
      #include <colorspace_fragment>
      }`,
  })));
  m.renderOrder = -37;
  sky.add(m);
  skyAdd(sky, merge(dots), { vertexColors: true }, -36.9);
}

/** Una stella a cinque punte, cicciotta. */
const starGeo = (r, d, color, k = 0.5) => {
  const S = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.PI / 2, q = i & 1 ? r * k : r; S[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  return part(new THREE.ExtrudeGeometry(S, { depth: d, bevelEnabled: true, bevelThickness: r * 0.12, bevelSize: r * 0.12, bevelSegments: 2 }), color, { p: [0, 0, -d / 2] });
};

/** La stella madre: sta sopra la cima, sorride e gira la testa verso chi sale. */
function motherStar(x, y, z, a) {
  const g = new THREE.Group(), face = [], d = 5.2;
  for (const s of [-1, 1]) face.push(ball(1.5, '#2a1450', s * 4, 1.6, d, [1, 1.9, 0.5], 12), ball(0.55, '#ffffff', s * 4 + 0.5, 3, d + 0.7, [1, 1, 0.5]), ball(1.6, '#ff8a5c', s * 7.2, -1.6, d - 0.9, [1.2, 0.8, 0.4]));
  for (let i = 0; i < 9; i++) { const u = (i / 8 - 0.5) * 2; face.push(ball(0.55, '#2a1450', u * 3, -3 + u * u * 1.5, d + 0.1, [1, 1, 0.5], 7)); }
  g.add(glowMesh([starGeo(19, 5, '#ffd93b', 0.56), ...face]));
  const halo = glowMesh([starGeo(27, 0.5, '#5c3d05', 0.62), starGeo(23, 0.6, '#6e4a08', 0.6)], { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  halo.position.z = -5;
  g.add(halo);
  return { group: g, update(t) {
    g.position.set(x, y + Math.sin(t * 0.8) * 2.5, z);
    g.rotation.set(-0.1, a + Math.sin(t * 0.4) * 0.35, Math.sin(t * 0.9) * 0.1, 'YXZ');
    halo.rotation.z = t * 0.25;
    halo.scale.setScalar(1 + Math.sin(t * 2.2) * 0.06);
  } };
}

/** Un corpo a pezzi che segue una strada nel cielo: `way(u)` in metri, `gap` tra un pezzo e l'altro. */
function convoy(geo, mat, N, way, speed, gap, scale, colors) {
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  return fleet(geo, mat, N, (i, t, O) => {
    const u = t * speed - i * gap;
    way(u - 1.5, A); way(u + 1.5, B);
    O.p.addVectors(A, B).multiplyScalar(0.5);
    B.sub(A);
    O.r.set(-Math.atan2(B.y, Math.hypot(B.x, B.z)), Math.atan2(B.x, B.z), 0);
    O.s.setScalar(scale(i, t));
  }, colors);
}

function dragon(cx, cy, cz, R) {
  const way = (u, out) => { const a = u / R; return out.set(cx + Math.sin(a) * R, cy + Math.sin(a * 3) * 9 + Math.sin(u * 0.09) * 3, cz + Math.cos(a) * R); };
  const N = 46, body = merge([ico(3.2, '#ffffff', 0, 0, 0, [1, 1, 1.15], 1), cone(1.1, 3.6, '#ffe14d', 0, 3.6, -0.6, 5, [-0.5, 0, 0]), ico(2.3, '#fff3c4', 0, -1.3, 0, [1, 0.8, 1.2], 1)]);
  const col = Array.from({ length: N }, (_, i) => new THREE.Color().setHSL((0.48 + i * 0.011) % 1, 0.85, 0.62));
  const tail = convoy(body, toon(), N, way, 24, 3.9, (i) => (i < 30 ? 1 : 1 - ((i - 30) / 16) * 0.72), col);
  const h = [ico(4.6, '#2fd9c4', 0, 0, 0, [1, 0.85, 1.1], 2), box(5, 2.6, 5.4, '#2fd9c4', 0, -0.6, 5), box(4.6, 0.9, 5, '#fff3c4', 0, -2.2, 4.8), box(5.2, 0.5, 5.6, '#ff6fa8', 0, -1.8, 4.8)];
  for (const s of [-1, 1]) h.push(ball(1.35, '#ffffff', s * 2.5, 2.6, 2.7), ball(0.75, '#1a1040', s * 2.8, 2.8, 3.7), ball(0.6, '#1fa896', s * 1.4, 1, 7.6), cone(0.8, 6.4, '#ffe14d', s * 2.2, 5.6, -2.2, 6, [-0.7, 0, s * -0.3]), beam([s * 2.4, -0.4, 7], [s * 8, 1.6, 3], 0.32, '#ffe14d'), beam([s * 8, 1.6, 3], [s * 9.5, 0, -3], 0.26, '#ffe14d'), ...[0, 1, 2].map((i) => cone(1.5, 6 - i, CANDY[i + 1], s * (3.4 + i * 0.4), 1.8 - i * 2.2, -4 - i * 0.4, 5, [-1.35, 0, s * -0.4])));
  const head = convoy(merge(h), toon(), 1, (u, o) => way(u + 5, o), 24, 0, () => 1.15);
  const pearl = fleet(new THREE.IcosahedronGeometry(2.4, 2), new THREE.MeshBasicMaterial({ color: '#fff1a8' }), 1, (i, t, O) => { way(t * 24 + 23, O.p); O.p.y += 1 + Math.sin(t * 3) * 1.5; O.s.setScalar(1 + Math.sin(t * 7) * 0.08); });
  return [tail, head, pearl];
}

/** Il treno delle stelle: locomotiva a vapore, carrozze coi finestrini accesi, sbuffi e binari di luce. */
function starTrain(time, way, len) {
  const w = [0.62, 0.78], wheels = (n, z0, dz, r) => Array.from({ length: n }, (_, i) => [-1, 1].map((s) => cyl(r, r, 0.5, '#ffd21f', s * 1.9, r - 2.6, z0 + i * dz, 12, [0, 0, Math.PI / 2]))).flat();
  const loco = merge([cyl(1.9, 1.9, 8.4, '#22307a', 0, 0.9, 1.6, 14, [Math.PI / 2, 0, 0]), cyl(2.05, 2.05, 0.5, '#ffd21f', 0, 0.9, 5.4, 14, [Math.PI / 2, 0, 0]), cyl(2.05, 2.05, 0.5, '#ffd21f', 0, 0.9, 1.4, 14, [Math.PI / 2, 0, 0]), box(4, 5, 4, '#d9365e', 0, 1.6, -4), box(4.8, 0.5, 5, '#ffd21f', 0, 4.3, -4), cyl(0.9, 0.6, 2.4, '#22307a', 0, 3.7, 4, 10), cyl(1.2, 0.9, 0.6, '#ffd21f', 0, 5, 4, 10), ball(0.8, '#ffd21f', 0, 3, 0.8), ball(1, '#fff9c8', 0, 0.9, 6.2), box(4.2, 0.7, 12.4, '#141c52', 0, -1.3, 0), cone(2.2, 2.6, '#d9365e', 0, -1.6, 6.6, 4, [Math.PI / 2, Math.PI / 4, 0]), ...wheels(4, -4.4, 2.8, 1.25), ...[-1, 1].map((s) => box(0.1, 1.7, 2, '#ffeb99', s * 2.03, 2.4, -4))]);
  const car = merge([box(4, 3.8, 11.4, '#ffffff', 0, 0.9, 0), box(4.5, 0.6, 11.9, '#22307a', 0, 3, 0), box(4.1, 0.5, 11.5, '#ffd21f', 0, -0.3, 0), box(4.1, 0.7, 11.8, '#141c52', 0, -1.3, 0), ...wheels(2, -3.6, 7.2, 0.95), ...[-1, 1].flatMap((s) => [-4.2, -2.1, 0, 2.1, 4.2].map((z) => box(0.12, 1.5, 1.35, '#ffeb99', s * 2.03, 1.4, z)))]);
  const V = 30, A = convoy(loco, toon(), 1, way, V, 0, () => 1.5), B = convoy(car, toon(), 7, (u, o) => way(u - 20, o), V, 19, () => 1.5, ['#ff7d9c', '#ffb44d', '#ffe66b', '#8dee96', '#74d8ff', '#a79bff', '#ff9be6']);
  const N = 26, smoke = fleet(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false }), N, (i, t, O) => {
    const f = (i / N + t * 0.35) % 1; way(t * V + 6 - f * 74, O.p); O.p.y += 9 + f * 15; O.s.setScalar(1.6 + f * 5.5 * (1 - f * f));
  }, ['#ffffff', '#cfe8ff', '#ffd9f2', '#fff3b8']);
  // binari
  const pos = [], aS = [], col = [], P = new THREE.Vector3(), Q = new THREE.Vector3(), c = new THREE.Color(), n = 220;
  for (let i = 0; i < n; i++) {
    const u0 = (len * i) / n, u1 = (len * (i + 1)) / n;
    way(u0, P); way(u1, Q);
    const l = Math.hypot(Q.x - P.x, Q.z - P.z) || 1, rx = (Q.z - P.z) / l, rz = -(Q.x - P.x) / l;
    for (const s of [-3, 3]) {
      const q = [[P, s - w[0], u0], [Q, s - w[0], u1], [Q, s + w[0], u1], [P, s + w[0], u0]].map(([o, k, u]) => [o.x + rx * k, o.y - 4.2, o.z + rz * k, u]);
      for (const o of [0, 1, 2, 0, 2, 3]) { pos.push(q[o][0], q[o][1], q[o][2]); aS.push(q[o][3]); c.setHSL((i / 24) % 1, 0.9, 0.7); col.push(c.r, c.g, c.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
  const rails = still(new THREE.Mesh(g, pulseMaterial(time, { len: 60, speed: 0.6, low: 0.4, high: 1.3 })));
  return [A, B, smoke, { group: rails }];
}

/** Il pianeta in mezzo al circuito, con gli anelli di sassi e polvere che girano, e due lune. */
function ringedPlanet(x, y, z, r, time) {
  const g = new THREE.Group(), tilt = new THREE.Euler(0.2, 0, 0.12);
  g.add(planets([{ x: 0, y: 0, z: 0, r, cols: ['#ff9ed2', '#ffc7a1', '#ff7fb4', '#ffe3b8', '#d86bd0', '#ffb3c8'], air: '#ff9be0', band: 7 }], SUN));
  const ring = still(new THREE.Mesh(new THREE.RingGeometry(r * 1.35, r * 2.2, 120, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: time },
    vertexShader: 'varying vec3 q; void main() { q = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT; varying vec3 q; void main() {
      float d = length(q) / ${r.toFixed(1)}, u = (d - 1.35) / .85, a = atan(q.z, q.x), b = floor(u * 9.), k = fract(sin(b * 12.9) * 4375.5);
      vec3 c = mix(mix(vec3(.35, .92, 1.), vec3(1., .85, .55), k), vec3(1.), .25);
      float grain = .82 + .18 * sin(a * 60. + b * 9. + uT * (1.2 - u));
      gl_FragColor = vec4(c * grain, (.42 + .5 * k) * smoothstep(0., .03, u) * (1. - smoothstep(.96, 1., u)) * step(.09, abs(fract(u * 9.) - .5) * 2. + step(.5, k)));
      #include <colorspace_fragment>
      }`,
  })));
  ring.rotation.copy(tilt);
  g.add(ring);
  const rock = new THREE.IcosahedronGeometry(1, 0), Q = new THREE.Matrix4().makeRotationFromEuler(tilt), rng = makeRng(91), R = Array.from({ length: 90 }, () => [r * (1.4 + rng() * 0.75), rng() * TAU, 0.7 + rng() * 1.9, (rng() - 0.5) * 3]);
  const rocks = fleet(rock, new THREE.MeshToonMaterial({ gradientMap: toon().gradientMap }), 90, (i, t, O) => { const [d, a, s, h] = R[i], b = a + t * (6 / d); O.p.set(Math.cos(b) * d, h, Math.sin(b) * d).applyMatrix4(Q); O.r.set(b * 3, b * 5, 0); O.s.setScalar(s); }, ['#c9b3ff', '#ffd9a8', '#9fe8ff']);
  const moon = fleet(merge([ico(5, '#e8e4ff', 0, 0, 0, [1, 1, 1], 3), ...[[1, 1, 3], [-2, 2, 3], [2, -2, 3], [-1, -2, -4], [3, 1, -3]].map(([a, b, c]) => { const v = new THREE.Vector3(a, b, c).setLength(4.75); return ico(1.1, '#b7afe0', v.x, v.y, v.z, [1, 1, 1], 1); })]), toon(), 2, (i, t, O) => { const a = t * (0.16 + i * 0.05) + i * 2.6, d = r * 1.2; O.p.set(Math.cos(a) * d, (i ? 1 : -1) * Math.sin(a * 1.3) * r * 0.55 + r * 0.35, Math.sin(a) * d); O.r.set(0, a * 2, 0); O.s.setScalar(i ? 0.8 : 1.15); });
  g.add(rocks.group, moon.group);
  g.position.set(x, y, z);
  return { group: g, update: (t) => { rocks.update(t); moon.update(t); } };
}

/** Riempie lo spazio attorno alla pista. */
export function cosmoLife(track, time) {
  const group = new THREE.Group(), rng = makeRng(2207), solid = [], glow = [], { length: L, road } = track, ok = clearOf(track), LP = track.loop;
  const { sky, update: turn } = cosmos(time, { cols: { deep: '#030820', low: '#0b2a58', violet: '#2b55e8', teal: '#12d8b8', pink: '#ff5fae', gold: '#ffd88a' }, seeds: [31, 47], sun: SUN, spiral: [900, 760, 760] });
  aurora(sky, time);
  constellations(sky, time);
  group.add(sky, planets([
    { x: 1250, y: 330, z: 420, r: 190, cols: ['#36d6c0', '#59f0c8', '#1fa9b8', '#b6ffe0'], air: '#7dffdc', ring: ['#ffe39a', '#ff9ad0', '#fff3d0'], tilt: [0.4, 0.3], band: 6 },
    { x: -900, y: 260, z: 900, r: 150, cols: ['#ffb84d', '#ff8f4a', '#ffd98a', '#f0703c'], air: '#ffcf7a', band: 6 },
    { x: 300, y: 240, z: -1300, r: 160, cols: ['#8f7bff', '#6a5ae8', '#c4b5ff', '#5a48d0'], air: '#b3a4ff', ring: ['#7df9ff', '#c9fbff'], tilt: [-0.3, 0.35], band: 5 },
    { x: -1150, y: 190, z: -500, r: 88, cols: ['#c9c4dc', '#b0a9c8', '#e0dcee'], air: '#e4dcff', band: 0, craters: true },
    { x: 900, y: 120, z: -900, r: 60, cols: ['#58dd7c', '#34a6e0', '#94f29c', '#3390d4'], air: '#a4ffc8', band: 0 },
  ], SUN));

  // --- boe luminose lungo i cigli: di notte, senza sponde, dicono dove finisce la strada ---
  const buoys = [[], []], buoy = (c) => merge([ico(0.62, c, 0, 0, 0, [1, 1, 1], 1), part(new THREE.TorusGeometry(1.05, 0.13, 5, 16), '#ffffff', { r: [Math.PI / 2, 0, 0] }), cone(0.3, 1.1, '#ffffff', 0, -1.1, 0, 6, [Math.PI, 0, 0])]);
  for (let s = 12; s < L - 6; s += 18) {
    if (Math.abs(track.loop.signed(s)) < LP.ease + 4 || track.barriers.some((b) => b.kind === 'rail' && Math.abs(b.s - s) < 5)) continue;
    for (const g of [0, 1]) { const p = track.at(s, (g ? 1 : -1) * (road + 2.4)); if (!track.pts.some((q) => Math.abs(q.y - p.y) < 5 && Math.hypot(q.x - p.x, q.z - p.z) < road + 0.8)) buoys[g].push([p.x, track.heightAt(s) + 1.1, p.z, 1, p.a]); }
  }
  const lamp = new THREE.MeshBasicMaterial({ vertexColors: true });
  group.add(scatter(buoy('#ff6fc0'), buoys[0], lamp, 200), scatter(buoy('#58f3ff'), buoys[1], lamp, 200));
  group.add(arrowBoards(track, bends(track, { min: 0.7, gap: 60, clear: -50 }).filter(([s, sd]) => { const p = track.at(s, sd * road), { to } = track.def.shortcut; return Math.hypot(p.x - to.x, p.z - to.z) > 30; }), { bg: '#24147a', fg: '#ffe14d', d: 4.4, y: 2.4, post: '#6f5cff' }));

  // --- portale di partenza ---
  const st = track.at(0), H = 13, arch = [];
  for (const s of [-1, 1]) arch.push(cyl(1.1, 1.5, H + 3, '#f4f6ff', s * (road + 2.6), H / 2 - 1.5, 0, 12), cyl(1.9, 1.9, 0.8, '#ffd21f', s * (road + 2.6), 0.4, 0, 12), cyl(1.6, 1.6, 0.7, '#ff6fc0', s * (road + 2.6), H * 0.55, 0, 12), cone(1.5, 4, '#6f5cff', s * (road + 2.6), -4.6, 0, 12, [Math.PI, 0, 0]));
  arch.push(box(road * 2 + 7, 3.8, 1.4, '#24147a', 0, H, 0), box(road * 2 + 8, 0.6, 1.8, '#ffd21f', 0, H + 2.1, 0), box(road * 2 + 8, 0.6, 1.8, '#ffd21f', 0, H - 2.1, 0));
  solid.push(...placed(arch, st.x, st.y, st.z, st.a));
  const stars = [[-1, 6], [1, 6], [0, 8]].flatMap(([k, y]) => placed([starGeo(k ? 2.2 : 3.4, 0.8, '#ffe14d')], k * (road + 2.6), H + y - 3, 0));
  glow.push(...placed(stars, st.x, st.y, st.z, st.a));
  hang(group, 'Nello Spazio', road * 2 + 4, 3, st.x - Math.sin(st.a) * 0.7, st.y + H, st.z - Math.cos(st.a) * 0.7, st.a, { bg: '#24147a', fg: '#fff3b0' });

  // --- giro della morte: due aureole di luce attorno all'anello e una corona di stelle ---
  const C = LP.centre, hoop = [], hoopS = [], hc = [], K = new THREE.Color(), fx = Math.sin(LP.a), fz = Math.cos(LP.a), rx = -fz, rz = fx, side = LP.half + LP.shift / 2 + 1.5;
  const onHoop = (a, R, l) => [C.x + fx * Math.sin(a) * R + rx * l, C.y - Math.cos(a) * R, C.z + fz * Math.sin(a) * R + rz * l];
  for (const l of [-side, side]) for (let i = 0; i < 90; i++) {
    const a = 0.5 + ((TAU - 1) * i) / 90, b = 0.5 + ((TAU - 1) * (i + 1)) / 90, q = [onHoop(a, 22.5, l), onHoop(b, 22.5, l), onHoop(b, 23.7, l), onHoop(a, 23.7, l)];
    K.setHSL((i / 90) * 2 % 1, 1, 0.65);
    for (const o of [0, 1, 2, 0, 2, 3]) { hoop.push(...q[o]); hoopS.push((o === 1 || o === 2 ? i + 1 : i) / 90); hc.push(K.r, K.g, K.b); }
    if (i % 9 === 4) glow.push(...placed([starGeo(2.1, 0.6, CANDY[(i / 9) & 3])], ...onHoop(a, 27, l), LP.a + Math.PI / 2));
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(hoop, 3));
  hg.setAttribute('color', new THREE.Float32BufferAttribute(hc, 3));
  hg.setAttribute('aS', new THREE.Float32BufferAttribute(hoopS, 1));
  group.add(still(new THREE.Mesh(hg, pulseMaterial(time, { len: 0.34, speed: 0.9, low: 0.5, high: 1.6 }))));

  // --- isolotti: sassi con un prato di cristalli, qualche astronauta che fa il tifo ---
  const crowd = [], crystals = [], rock = (r) => [cyl(r, r * 0.86, 2.2, '#8dee96', 0, -1.1, 0, 14), cyl(r * 0.9, r * 0.34, r * 1.1, '#6a55c8', 0, -2.2 - r * 0.55, 0, 9), cone(r * 0.35, r * 0.7, '#4f3fa8', 0, -2.2 - r * 1.42, 0, 8, [Math.PI, 0, 0])];
  const tryIsle = (s, sd, d, dy, r, fans) => {
    const p = track.at(track.wrapS(s), sd * (road + d + r)), y = track.heightAt(track.wrapS(s)) + dy;
    if (!ok(p.x, y, p.z, r)) return false;
    solid.push(...placed(rock(r), p.x, y, p.z, rng() * 6));
    for (let i = 0; i < fans; i++) { const a = rng() * TAU, q = Math.sqrt(rng()) * r * 0.8; crowd.push([p.x + Math.cos(a) * q, y, p.z + Math.sin(a) * q, 1.15 + rng() * 0.4, p.a - (sd * Math.PI) / 2 + rng() - 0.5, CANDY[Math.floor(rng() * 6)]]); }
    for (let i = 0; i < 4 + r * 0.5; i++) { const a = rng() * TAU, q = r * (0.72 + rng() * 0.2); crystals.push([p.x + Math.cos(a) * q, y, p.z + Math.sin(a) * q, 0.7 + rng() * 1.1, rng() * 6, CANDY[Math.floor(rng() * 6)]]); }
    return p;
  };
  for (let s = 20; s < L; s += 46) for (const sd of [-1, 1]) { const r = 5 + rng() * 5; tryIsle(s + rng() * 14, sd, 6 + rng() * 14, -3 + rng() * 5, r, Math.round(r * 1.1)); }
  for (let s = 40; s < L; s += 90) for (const sd of [-1, 1]) tryIsle(s, sd, 45 + rng() * 60, -20 + rng() * 50, 9 + rng() * 12, 0);
  const crystal = merge([cone(0.6, 3.4, '#ffffff', 0, 1.7, 0, 5), cone(0.42, 2.2, '#dfe9ff', 0.6, 1, 0.2, 5, [0, 0, -0.4]), cone(0.36, 1.8, '#dfe9ff', -0.5, 0.8, -0.2, 5, [0, 0, 0.45])]);
  group.add(scatter(crystal, crystals, toon(), 200), scatter(person('#ffffff'), crowd, hopToon(time, 1.1, 4), 200, 260));

  // --- asteroidi che rotolano piano, in una cintura attorno a tutto ---
  const belt = [];
  while (belt.length < 150) { const a = rng() * TAU, k = 0.95 + rng() * 0.75, x = 80 + Math.sin(a) * 390 * k, z = -40 + Math.cos(a) * 270 * k, y = -50 + rng() * 170, r = 2 + rng() ** 3 * 13; if (ok(x, y, z, r + 6)) belt.push([x, y, z, r, rng() * 6]); }
  const rg = new THREE.IcosahedronGeometry(1, 1), rp = rg.attributes.position, bump = (x, y, z) => 0.82 + 0.3 * Math.abs(Math.sin(x * 3.1 + y * 5.3) * Math.cos(z * 4.1 + x * 2));
  for (let i = 0; i < rp.count; i++) { const k = bump(rp.getX(i), rp.getY(i), rp.getZ(i)); rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k, rp.getZ(i) * k); }
  rg.computeVertexNormals();
  const asteroids = fleet(rg, new THREE.MeshToonMaterial({ gradientMap: toon().gradientMap }), belt.length, (i, t, O) => { const [x, y, z, r, a] = belt[i]; O.p.set(x, y + Math.sin(t * 0.3 + a) * 3, z); O.r.set(t * 0.12 + a, t * 0.17 + a * 2, 0); O.s.setScalar(r); }, ['#8a78d8', '#6f8be0', '#b08ad0', '#5f6fc4']);

  group.add(toonMesh(solid), glowMesh(glow));

  // --- stelle cadenti ---
  const tail = part(new THREE.ConeGeometry(2.6, 90, 7, 1, true), '#ffffff', { p: [0, 0, -46], r: [-Math.PI / 2, 0, 0] }), TP = tail.attributes.position, TC = tail.attributes.color;
  for (let i = 0; i < TP.count; i++) { const k = clamp01(1 + TP.getZ(i) / 90); TC.setXYZ(i, k, k * 0.85, k * 0.5); }
  const falling = fleet(merge([ico(2.8, '#fff6d0', 0, 0, 0, [1, 1, 1], 1), tail]), additive({ vertexColors: true, fog: false }), 9, (i, t, O) => {
    const f = (t * 0.11 + i * 0.37) % 1, a = i * 2.4 + Math.floor(t * 0.11 + i * 0.37) * 1.7, x = 80 + Math.sin(a) * 420, z = -30 + Math.cos(a) * 380;
    O.p.set(x + (f - 0.5) * 520, 300 - f * 260, z + (f - 0.5) * 300); O.r.set(Math.atan2(260, Math.hypot(520, 300)), Math.atan2(520, 300), 0, 'YXZ'); O.s.setScalar(Math.min(1, Math.sin(f * Math.PI) * 3) + 0.001);
  });

  const top = track.pts.reduce((a, b) => (b.y > a.y ? b : a)), low = track.at(track.locate(35, 100, -1, false, 60).s);
  const rail = { cx: 85, cz: -45, a: 355, b: 250 }, turnLen = 1920;
  const way = (u, o) => { const t = (u / turnLen) * TAU; return o.set(rail.cx + Math.sin(t) * rail.a, 96 + Math.sin(t * 2 + 1) * 16, rail.cz + Math.cos(t) * rail.b); };
  const [tailD, headD, pearl] = dragon(12, 66, 92, 112);
  alive(group, time, [turn, ringedPlanet(112, -42, -92, 40, time), motherStar(top.x - 26, top.y + 34, top.z + 34, Math.atan2(low.x - top.x, low.z - top.z)), tailD, headD, pearl, ...starTrain(time, way, turnLen), asteroids, falling,
    birds(time, { n: 14, x: 330, y: 62, z: -40, R: 95, size: 7, color: '#59e8ff', tip: '#ff7fd0', speed: 0.14, seed: 8, flap: 2.4 }),
    birds(time, { n: 12, x: -190, y: 30, z: 0, R: 80, size: 6, color: '#c79bff', tip: '#ffe14d', speed: -0.13, seed: 4, flap: 2.2 }),
    { group: drift(time, { n: 260, size: 0.13, area: [110, 60, 110], colors: ['#ffffff', '#a8fff0', '#ffd0f2', '#fff0a8'], fall: 0.3, wind: [0.5, 0.5], opacity: 0.95, seed: 21 }) },
    fireworks({ x: C.x, z: C.z, r: [200, 330], y: [60, 170], colors: CANDY, bursts: 4, size: 3.4, power: 40, seed: 12 }), fireworks({ x: st.x, z: st.z, r: [160, 300], y: [60, 150], colors: CANDY, bursts: 3, size: 4, power: 46, seed: 5 })]);
  return group;
}
