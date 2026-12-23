import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import {
  alive, arrowBoards, ball, beam, bends, birds, bobToon, box, clamp01, Cloth, clothMaterial, cone, cyl, drift, ease, facets, fallMaterial, flatMesh, glowMesh, grandstand, hang, hopToon,
  hotAirBalloons, ico, jets, lineUp, noise2, outside, person, placed, ridged, risers, scatter, skyClouds, skyDiscs, skyDome, solidMesh, still, swayToon, TAU, toonMesh, waterMaterial,
} from './scenery.js';

// Circuito Reale, tutto quello che non è strada: la festa di primavera a corte. Il castello, i ciliegi in
// fiore, il labirinto, le fontane, i padiglioni del torneo, le rupi con le cascate e un drago che ci gira sopra.

export const SUN = new THREE.Vector3(-0.62, 0.42, -0.66).normalize();
const COURT = ['#ff6f9f', '#ffd21f', '#4f8ff0', '#ffffff', '#b07cf0', '#ff9a4a', '#5fd0a0'];
const ROYAL = [['#e0355a', '#ffd21f'], ['#3f6fe0', '#fff6ea'], ['#8f5fd8', '#ffd21f'], ['#ffffff', '#ff8ab8']];
const POND = { x: 160, z: -44, rx: 15, rz: 11 };

/** Catena di monti color lavanda tutto attorno, coi boschi ai piedi. */
function horizon(cx, cz) {
  const R = ridged(31, 420), F = noise2(6), K = (h) => new THREE.Color(h), wood = K('#79b48a'), woodD = K('#5f98a0'), rock = K('#b9a4dc'), rockD = K('#8f86cc'), snow = K('#fff4fb'), haze = K('#f3e2f6');
  const geo = facets(150, [0, 0.16, 0.34, 0.52, 0.7, 0.86, 1, 1.2], (a, u) => {
    const r = 640 + 480 * u + (F(a * 11, u * 5) - 0.5) * 60, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, base = -20 - 90 * ease(Math.cos(a) * 3 + 0.5);
    const f = u <= 1 ? u ** 1.3 : 1 - (u - 1) * 2;
    return [x, base + (60 + 330 * R(x, z) ** 1.5) * f + (u ? (F(x / 50, z / 50) - 0.5) * 34 : 0), z];
  }, (x, y, z, n, c) => {
    const lit = n.dot(SUN) > 0.36, h = y + (F(x / 40, z / 40) - 0.5) * 60;
    c.copy(h > 205 && n.y > 0.35 ? snow : h > 70 ? (lit ? rock : rockD) : lit ? wood : woodD);
    c.lerp(haze, clamp01(0.3 + 0.4 * (1 - y / 160)));
  });
  return still(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
}

/** Rupi dall'altra parte del crepaccio, con i prati in cima. Restituisce i punti dove piantare alberi. */
function mesas(track, floor, falls, trees) {
  const F = noise2(12), rng = makeRng(77), geos = [], strata = ['#c9a487', '#b58d78', '#d9b698', '#a37f78', '#c79a80'], tops = [];
  const list = [[-330, 120, 62, 18], [-330, 250, 74, 34], [-250, 340, 60, 22], [-140, 350, 70, 40], [-30, 330, 56, 16], [70, 300, 60, 30], [170, 240, 58, 14], [260, 160, 66, 26], [330, 60, 60, 12], [-420, 20, 70, 30], [160, 390, 90, 58], [-20, 450, 90, 66], [-240, 470, 100, 60], [350, 280, 80, 46], [-470, 330, 100, 58], [470, 150, 90, 40]];
  for (const [X, Z, W, top] of list) {
    let k = 1;
    while (k > 0.4 && Array.from({ length: 12 }, (_, i) => track.wallDist(X + Math.sin((i / 12) * TAU) * W * k * 1.25, Z + Math.cos((i / 12) * TAU) * W * k * 1.25)).some((d) => d < 16)) k -= 0.1;
    const w = W * k, edge = (a) => w * (0.82 + 0.34 * F(Math.sin(a) * 2.4 + X, Math.cos(a) * 2.4 + Z));
    // raggi: cima bombata, ciglio, poi giù a strapiombo a gradoni
    const U = [0.02, 0.5, 0.9, 1, 1.04, 1.1, 1.13, 1.22, 1.26, 1.4], Y = [6, 4.5, 1.2, 0, -14, -17, -46, -50, -84, floor - top - 6];
    geos.push(facets(26, U, (a, u) => { const i = U.indexOf(u), r = edge(a) * u * (i > 3 ? 0.97 + 0.08 * F(a * 9, i * 3) : 1); return [X + Math.sin(a) * r, top + Y[i] + (i < 3 ? F(a * 4, i) * 2 : 0), Z + Math.cos(a) * r]; },
      (x, y, z, n, c) => c.set(n.y > 0.72 && y > top - 6 ? (F(x / 16, z / 16) > 0.5 ? '#7fd05c' : '#6fc152') : strata[((Math.floor((y + F(x / 9, z / 9) * 7) / 11) % 5) + 5) % 5])));
    const m = Math.round(w / 7);
    for (let i = 0; i < m; i++) { const a = rng() * TAU, r = Math.sqrt(rng()) * w * 0.68; trees.push([X + Math.sin(a) * r, top + 3, Z + Math.cos(a) * r, 1 + rng() * 0.9, rng() * 6]); }
    const toRoad = Math.atan2(-70 - X, 130 - Z);
    if (rng() < 0.75) { const a = toRoad + (rng() - 0.5) * 0.7, r = edge(a) * 1.16; falls.push([X + Math.sin(a) * r, top + 1, Z + Math.cos(a) * r, a, 5 + rng() * 5]); }
    tops.push([X, top + 5, Z, toRoad, w]);
  }
  const g = merge(geos);
  g.computeVertexNormals();
  return { mesh: still(new THREE.Mesh(g, toon({ side: THREE.DoubleSide }))), tops };
}

/** Il castello delle fiabe: mura, torri, mastio altissimo e finestre accese. Il portone guarda −z. */
function castle(C) {
  const s = [], glow = [], flags = [], W = '#fff1de', W2 = '#ecd9c4', B = '#3f6fe0', P = '#e0557f', V = '#7f5fd0', G = C.gold;
  const tower = (x, y, z, r, h, roof, seg = 12) => {
    s.push(cyl(r, r * 1.08, h, W, x, y + h / 2, z, seg), cyl(r * 1.24, r * 1.02, r * 0.5, W2, x, y + h, z, seg), cyl(r * 1.26, r * 1.26, r * 0.34, W, x, y + h + r * 0.4, z, seg), cone(r * 1.42, r * 3.1, roof, x, y + h + r * 2.1, z, seg), cone(r * 1.5, r * 0.5, G, x, y + h + r * 0.75, z, seg), ball(r * 0.17, G, x, y + h + r * 3.75, z));
    for (let k = 0; k < Math.floor(h / 7); k++) for (const a of [k * 1.3, k * 1.3 + 2.1, k * 1.3 + 4.2]) glow.push(box(r * 0.34, r * 0.75, 0.3, '#ffd97a', x + Math.sin(a) * r * 1.03, y + 5 + k * 6.4, z + Math.cos(a) * r * 1.03, [0, a, 0]));
    flags.push([x, y + h + r * 3.7, z, r]);
  };
  const crenel = (x, y, z, w, d) => { const n = Math.round(w / 2.2), m = Math.round(d / 2.2); for (let i = 0; i <= n; i++) for (const q of [-1, 1]) s.push(box(1.1, 1.3, 1, W, x - w / 2 + (i * w) / n, y, z + (q * d) / 2)); for (let i = 1; i < m; i++) for (const q of [-1, 1]) s.push(box(1, 1.3, 1.1, W, x + (q * w) / 2, y, z - d / 2 + (i * d) / m)); };
  s.push(cyl(23, 25, 1.1, W2, 0, 0.45, 0, 24), cyl(22, 23, 1, W, 0, 1.3, 0, 24));
  for (const q of [-1, 1]) s.push(box(30, 9, 2, W, 0, 6, q * 13), box(2, 9, 26, W, q * 15, 6, 0), box(30.4, 0.8, 2.6, W2, 0, 10.2, q * 13), box(2.6, 0.8, 26.4, W2, q * 15, 10.2, 0));
  crenel(0, 11.2, 0, 30, 26);
  for (const x of [-15, 15]) for (const z of [-13, 13]) tower(x, 1, z, 3, 17, B);
  for (const x of [-4.6, 4.6]) tower(x, 1, -14.6, 2.1, 13, P);
  s.push(box(6, 9.4, 3, W, 0, 5.8, -14), box(4, 5.4, 3.4, C.dark, 0, 4, -14.1), part(new THREE.CylinderGeometry(2, 2, 3.4, 14), C.dark, { p: [0, 6.7, -14.1], r: [Math.PI / 2, 0, 0] }), box(6.6, 0.6, 3.6, G, 0, 10.8, -14), ...[-1.2, 0, 1.2].map((x) => box(0.2, 6, 0.2, G, x, 4.8, -15.9)));
  s.push(box(17, 20, 14, W, 0, 11, 1.5), box(17.8, 1, 14.8, W2, 0, 21, 1.5), box(12, 15, 10, W, 0, 28, 1.5), box(12.8, 1, 10.8, W2, 0, 35.6, 1.5), part(new THREE.ConeGeometry(8.4, 9, 4), B, { p: [0, 40.4, 1.5], r: [0, Math.PI / 4, 0], s: [1, 1, 0.86] }), cyl(2.8, 2.8, 0.5, G, 0, 28, -3.7, 20, [Math.PI / 2, 0, 0]), cyl(2.4, 2.4, 0.6, '#fff6ea', 0, 28, -3.75, 20, [Math.PI / 2, 0, 0]), box(0.25, 1.9, 0.2, C.dark, 0, 28.8, -4.1), box(1.4, 0.25, 0.2, C.dark, 0.6, 28, -4.1));
  crenel(0, 22, 1.5, 17, 14);
  for (const x of [-8.5, 8.5]) for (const z of [-5.5, 8.5]) tower(x, 12, z, 1.9, 15, x * z > 0 ? V : P, 10);
  tower(0, 30, 4, 3.4, 27, B, 14); tower(7.4, 20, 5.4, 2.3, 25, P, 12); tower(-7.2, 20, 0.6, 2.1, 20, V, 12); tower(4.6, 34, -2.4, 1.3, 10, P, 10); tower(-3.8, 34, 6.4, 1.4, 13, V, 10);
  for (const y of [8, 14.5]) for (const x of [-5.4, -1.8, 1.8, 5.4]) if (y > 9 || Math.abs(x) > 2) glow.push(box(1.3, 2.6, 0.3, '#ffd97a', x, y, -5.6), box(1.3, 2.6, 0.3, '#ffd97a', x, y, 8.6));
  for (const x of [-3.6, 3.6]) glow.push(box(1.1, 2.6, 0.3, '#ffd97a', x, 27.5, -3.6), box(1.1, 2.6, 0.3, '#ffd97a', x, 27.5, 6.6));
  for (const y of [8, 14.5]) for (const z of [-2, 1.5, 5]) for (const q of [-1, 1]) glow.push(box(0.3, 2.4, 1.2, '#ffd97a', q * 8.6, y, z));
  for (const x of [-10.6, 10.6]) s.push(box(3, 5.4, 0.3, x < 0 ? P : B, x, 6.6, -14.2), box(3, 0.4, 0.4, G, x, 9.4, -14.2), part(new THREE.OctahedronGeometry(0.9, 0), G, { p: [x, 7, -14.4], s: [1, 1.2, 0.3] }));
  return { s, glow, flags };
}

/** Un drago gentile: testa, corpo a perle che segue la testa e ali che battono. */
function dragon() {
  const g = new THREE.Group(), N = 15, skin = '#35c2a0', belly = '#ffe9a8';
  const head = new THREE.Mesh(merge([ico(2, skin, 0, 0, 0, [1, 0.9, 1.15]), ico(1.5, skin, 0, -0.35, 2, [0.95, 0.65, 1.3]), ico(1.2, belly, 0, -0.9, 1.9, [0.9, 0.4, 1.3]), ...[-1, 1].flatMap((s) => [ball(0.62, '#ffffff', s * 1.05, 0.9, 1), ball(0.36, '#1a1040', s * 1.25, 0.95, 1.4), cone(0.4, 2.4, C_GOLD, s * 0.9, 2, -0.9, 6, [-0.6, 0, s * -0.3]), ball(0.22, '#1f8a72', s * 0.5, 0.2, 3.7), cone(0.7, 2, '#ff8ab8', s * 2, 0.2, -0.8, 4, [0, 0, s * -1.2])])]), toon());
  const bead = still(new THREE.InstancedMesh(merge([ico(1.7, skin, 0, 0, 0, [1, 1, 1.25]), ico(1.45, belly, 0, -0.5, 0, [0.9, 0.9, 1.2]), cone(0.6, 1.5, C_GOLD, 0, 2, 0, 4)]), toon(), N));
  const wing = (s) => { const p = new FlatPaint(), P = [[0, 0, 1.4], [s * 5, 0.7, 2.6], [s * 10, 0.2, 0.2], [s * 7.4, 0, -2.2], [s * 4.6, 0, -1.6], [s * 2.2, 0, -3]]; for (let i = 1; i < 5; i++) p.quad(P[0], P[i], P[i + 1], P[0], i & 1 ? '#ff8ab8' : '#ffa5ca'); p.quad([0, 0.15, 1.7], [s * 5, 0.9, 2.9], [s * 5, 0.8, 2.4], [0, 0.1, 1], skin); p.quad([s * 5, 0.9, 2.9], [s * 10.2, 0.3, 0.2], [s * 9.6, 0.3, 0], [s * 5, 0.8, 2.4], skin); return new THREE.Mesh(p.geometry(true), toon({ side: THREE.DoubleSide })); };
  const wings = [wing(-1), wing(1)], back = new THREE.Group();
  back.add(...wings);
  g.add(head, bead, back);
  const M = new THREE.Matrix4(), V = new THREE.Vector3(), O = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
  const path = (u, out) => out.set(-40 + Math.sin(u) * 190, 46 + Math.sin(u * 3) * 13, 150 + Math.cos(u) * 120 + Math.sin(u * 2) * 26);
  const face = (u) => { path(u, V); path(u + 0.012, O).sub(V); E.set(-Math.atan2(O.y, Math.hypot(O.x, O.z)), Math.atan2(O.x, O.z), 0); return Q.setFromEuler(E); };
  return { group: g, update(t) {
    const u = t * 0.13, k = 1.9;
    head.quaternion.copy(face(u)); head.position.copy(V); head.scale.setScalar(k);
    for (let i = 0; i < N; i++) { const q = face(u - 0.022 - i * 0.0205), s = k * (i < 4 ? 0.62 + i * 0.13 : 1.02 - (i - 4) * 0.082); V.y += Math.sin(t * 3 - i * 0.6) * 0.5; bead.setMatrixAt(i, M.compose(V, q, S.setScalar(s))); if (i === 3) { back.position.copy(V); back.position.y += 1; back.quaternion.copy(q); back.scale.setScalar(k * 1.15); } }
    bead.instanceMatrix.needsUpdate = true;
    const f = Math.sin(t * 3.4) * 0.65 + 0.15;
    wings[0].rotation.z = -f; wings[1].rotation.z = f;
  } };
}
const C_GOLD = '#ffd21f';

/** Riempie i giardini. `inside(x, z)`: c'è prato lì? `floor`: quota della nebbia, `deep`: fondo del crepaccio. */
export function royalLife(track, C, { inside, floor, deep }) {
  const group = new THREE.Group(), time = { value: 0 }, cloth = new Cloth(), solid = [], glow = [], falls = [], rng = makeRng(505), L = track.length, { castle: K0, stands: N3 } = track.def.landmarks;
  const sky = skyDome([[-0.06, '#f8e4f4'], [0.03, '#f6dff4'], [0.12, '#d3dcfb'], [0.28, '#8fc6fa'], [0.6, '#4a94ec'], [1, C.sky.top]], { R: 1500, sun: { dir: SUN, color: '#fff0c8', pow: 12, mix: 0.8 } });
  skyDiscs(sky, SUN, [[150, '#fff4cf', 0.3], [100, '#fff8dc', 0.5], [62, '#fffdf2', 1]], 1350);
  const clouds = skyClouds(sky, { n: 18, R: 1250, y: [150, 560], size: 1.7, under: '#d9cdf2', top: '#ffffff' });
  const far = [], rocks = mesas(track, floor, falls, far);
  group.add(sky, horizon(-40, 60), rocks.mesh);

  // --- prati a perdita d'occhio: poggi, boschetti ---
  const hills = [];
  for (let i = 0; i < 26; i++) { const x = -540 + (i % 13) * 88 + rng() * 40, z = -270 - Math.floor(i / 13) * 130 - rng() * 70; hills.push(part(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2), i & 1 ? '#86d862' : '#76cb58', { p: [x, -2, z], s: [50 + rng() * 46, 14 + rng() * 22, 44 + rng() * 30] })); }
  group.add(toonMesh(hills));

  // --- castello con gli stendardi e le cascate che escono dalle fondamenta ---
  const cs = castle(C), KA = 0.32, KM = new THREE.Matrix4().makeRotationY(KA).setPosition(K0.x, 0, K0.z), V = new THREE.Vector3();
  solid.push(...cs.s.map((g) => g.applyMatrix4(KM))); glow.push(...cs.glow.map((g) => g.applyMatrix4(KM)));
  cs.flags.forEach(([x, y, z, r], i) => { V.set(x, y, z).applyMatrix4(KM); solid.push(cyl(0.09, 0.12, r * 1.6 + 1.4, C.gold, V.x, V.y + r * 0.6, V.z, 5)); cloth.flag(V.x, V.y + r * 0.7 + 0.6, V.z, 2.4, 1.6 + r * 0.9, 0.8 + r * 0.35, ROYAL[i % 4]); });
  const rim = (x) => { let z = 150; while (z > -140 && !inside(x, z)) z -= 1; return z; };
  for (const [x, w] of [[-14, 5], [10, 6], [-158, 7], [118, 8], [-226, 8], [148, 6]]) { const z = rim(x); if (track.wallDist(x, z + 4) > 6) falls.push([x, 0.2, z + 3.4, 0, w]); }
  const mist = [], ribbons = new Map();
  for (const [x, y, z, a, w] of falls) {
    const h = y - floor + 4, key = Math.round(h / 30);
    const g = new THREE.PlaneGeometry(w, h).applyMatrix4(new THREE.Matrix4().makeRotationY(a).setPosition(x, y - h / 2, z));
    if (!ribbons.has(key)) ribbons.set(key, []);
    ribbons.get(key).push(g);
    mist.push({ x, y: floor - 1, z, h: 14, size: w * 1.3, n: 5, speed: 0.16, off: rng(), drift: [2, 0, 3] });
  }
  for (const [k, list] of ribbons) group.add(still(new THREE.Mesh(merge(list), fallMaterial(time, { a: '#a5dcf6', len: k * 30, fade: 0.12, speed: 1.4 }))));
  const bow = [];
  ['#ff6f7f', '#ffb04f', '#ffe66f', '#7fe08a', '#6fb8ff', '#b58cff'].forEach((c, i) => bow.push(part(new THREE.RingGeometry(250 - i * 7, 257 - i * 7, 56, 1, 0, Math.PI), c, { p: [-90, floor, 330] })));
  group.add(still(new THREE.Mesh(merge(bow), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, fog: false, side: THREE.DoubleSide }))));

  // --- torri, archi e lanterne attorno al ponte (fuori dalla strada: dove manca il muro si cade) ---
  const { pts, n, ds } = track, alone = (i, r) => pts.every((q, j) => Math.min(Math.abs(i - j), n - Math.abs(i - j)) < 22 || (q.x - pts[i].x) ** 2 + (q.z - pts[i].z) ** 2 > r * r);
  const arches = new FlatPaint();
  for (let i = 0; i + 12 < n; i += 12) {
    const span = Array.from({ length: 13 }, (_, k) => i + k);
    if (!span.every((j) => pts[j].voidEdge && !track.inJumpGap(j * ds) && alone(j, 22))) continue;
    for (let k = 0; k < 12; k++) {
      const drop = (u) => 0.45 + 8.5 * (1 - Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2))), p = pts[i + k], q = pts[i + k + 1];
      const v = (o, l, d) => [o.x - Math.cos(o.a) * l, o.y - d, o.z + Math.sin(o.a) * l];
      for (const s of [-1, 1]) arches.quad(v(p, s * 9.4, 0.4), v(q, s * 9.4, 0.4), v(q, s * 9.4, drop((k + 1) / 12)), v(p, s * 9.4, drop(k / 12)), k & 1 ? '#fbeede' : '#eddcc8');
      arches.quad(v(p, -9.4, drop(k / 12)), v(q, -9.4, drop((k + 1) / 12)), v(q, 9.4, drop((k + 1) / 12)), v(p, 9.4, drop(k / 12)), '#c9b4a6');
    }
  }
  group.add(solidMesh(arches));
  for (let s = 616, i = 0; s < 1340; s += 27, i++) for (const sd of [-1, 1]) {
    const p = outside(track, s, sd, 4.2);
    if (track.wallDist(p.x, p.z) < 3.4) continue;
    const h = p.y + 5 - deep, big = i % 4 === 0;
    solid.push(cyl(big ? 1.5 : 0.8, big ? 2.4 : 1.4, h - 4, '#f6e6d4', p.x, deep + (h - 4) / 2, p.z, 8), cyl(big ? 2 : 1.1, big ? 1.6 : 0.8, 1, '#e4cfb8', p.x, p.y + 1.3, p.z, 8));
    if (big) { solid.push(cyl(1.3, 1.5, 5, '#fff1de', p.x, p.y + 4, p.z, 8), cone(2.1, 4.4, ROYAL[(i / 4) % 3 | 0][0], p.x, p.y + 8.6, p.z, 8), ball(0.35, C.gold, p.x, p.y + 11, p.z)); glow.push(...placed([box(0.8, 1.6, 3.1, '#ffd97a', 0, 0, 0), box(3.1, 1.6, 0.8, '#ffd97a', 0, 0, 0)], p.x, p.y + 4.4, p.z, p.a)); cloth.flag(p.x, p.y + 10.6, p.z, p.a + 2.6, 3.6, 1.9, ROYAL[(i / 4) % 3 | 0]); }
    else { glow.push(ico(0.62, '#ffe08a', p.x, p.y + 2.5, p.z, [1, 1.2, 1])); solid.push(cone(0.8, 0.7, C.gold, p.x, p.y + 3.5, p.z, 8)); }
  }

  // --- giardino: ciliegi, siepi scolpite, aiuole, cipressi ---
  const spots = { cherryFar: [], roundFar: [], cherry: [], cypress: [], chess: [], ball: [], bed: [], rose: [], round: [] }, busy = [[K0.x, K0.z, 28], [N3.x, N3.z, 26], [POND.x, POND.z, 24], [0, -152, 44], [-130, -52, 9], [44, -118, 12], [-62, -126, 12], [-86, -132, 11], [-38, -20, 10], [130, 14, 11], [150, -96, 11], [108, 44, 10]];
  const lawnOk = (x, z, r = 6) => inside(x, z) && inside(x + r, z) && inside(x - r, z) && inside(x, z + r) && inside(x, z - r);
  const free = (x, z, r) => track.wallDist(x, z) > r && busy.every(([a, b, k]) => Math.hypot(a - x, b - z) > k);
  for (let i = 0; i < 6000 && Object.values(spots).reduce((s, q) => s + q.length, 0) < 330; i++) {
    const x = -260 + rng() * 460, z = -250 + rng() * 340, wd = track.wallDist(x, z);
    if (!free(x, z, 5) || !lawnOk(x, z)) continue;
    const r = rng(), k = 0.85 + rng() * 0.6, q = [x, 0, z, k, rng() * TAU];
    if (r < (wd < 26 ? 0.5 : 0.34)) spots.cherry.push([...q, ['#ffffff', '#ffe6f0', '#ffd0e4', '#fff4fa'][Math.floor(rng() * 4)]]);
    else if (r < 0.64) spots.cypress.push(q); else if (r < 0.76) spots.ball.push(q); else if (r < 0.86) spots.chess.push([x, 0, z, 1 + rng() * 0.4, rng() * 6]); else spots.bed.push(q);
  }
  for (let i = 0; i < 170; i++) { const x = -540 + rng() * 1080, z = -230 - rng() * 290; spots[rng() < 0.55 ? 'roundFar' : 'cherryFar'].push([x, 0, z, 1.3 + rng() * 1.4, rng() * 6, '#ffffff']); }
  for (const q of far) spots[rng() < 0.5 ? 'cherryFar' : 'roundFar'].push([...q, '#ffffff']);
  // rose lungo la siepe, a tratti di colore
  for (let s = 0; s < L; s += 1.5) for (const sd of [-1, 1]) {
    const p = outside(track, s, sd, 2.1 + rng() * 1.6);
    if (p.y > 0.3 || track.wallDist(p.x, p.z) < 1.7 || !inside(p.x, p.z) || rng() < 0.25) continue;
    spots.rose.push([p.x, 0, p.z, 0.9 + rng() * 0.6, rng() * 6, ['#ff4d7d', '#ffffff', '#ffd21f', '#c98cff', '#ff9ac4'][(Math.floor(s / 22) + (sd > 0 ? 2 : 0)) % 5]]);
  }
  const leaf = (r, c, x, y, z, s) => ball(r, c, x, y, z, s, 7);
  const cherry = merge([cyl(0.3, 0.5, 2.8, '#7a4a48', 0, 1.4, 0, 6), beam([0, 2.2, 0], [1.6, 4, 0.4], 0.3, '#7a4a48'), beam([0, 2.2, 0], [-1.4, 3.9, -0.5], 0.3, '#7a4a48'), leaf(2.2, '#ff9cc4', 0, 5.6, 0, [1.1, 0.85, 1.1]), leaf(1.7, '#ffb4d4', 2, 4.7, 0.6, [1, 0.8, 1]), leaf(1.6, '#ff8cb8', -1.9, 4.6, -0.6, [1, 0.8, 1]), leaf(1.3, '#ffd0e4', 0.4, 6.8, -0.5, [1, 0.8, 1])]);
  const cypress = merge([cyl(0.3, 0.42, 1.4, '#7a4a48', 0, 0.7, 0, 6), leaf(1, '#2c8f5c', 0, 5.4, 0, [1.35, 4.8, 1.35]), leaf(0.8, '#3fa86c', 0.35, 6.2, 0.35, [1.2, 3.8, 1.2])]);
  // quelli lontani, sui prati e in cima alle rupi: stessa sagoma, un quinto dei triangoli
  const blob = (k, c, x, y, z, q) => ico(k, c, x, y, z, q, 0);
  const cherryFar = merge([cyl(0.35, 0.5, 3.4, '#7a4a48', 0, 1.7, 0, 4), blob(2.6, '#ff9cc4', 0, 5.5, 0, [1.1, 0.85, 1.1]), blob(1.9, '#ffb4d4', 1.8, 4.7, 0.6, [1, 0.8, 1]), blob(1.8, '#ff8cb8', -1.8, 4.6, -0.6, [1, 0.8, 1])]);
  const roundFar = merge([cyl(0.4, 0.55, 2.8, '#7a5a48', 0, 1.4, 0, 4), blob(2.7, '#54b85c', 0, 4.4, 0, [1, 0.95, 1]), blob(1.9, '#74cf68', 1, 5.8, 0.5, [1, 0.8, 1])]);
  const pot = cyl(1, 0.75, 0.9, '#fbeede', 0, 0.45, 0, 10), topi = merge([pot, ball(1.35, '#2f9a58', 0, 2, 0, [1, 1, 1], 9), ball(0.95, '#46b56a', 0, 3.7, 0, [1, 1, 1], 9), ball(0.55, '#63c97c', 0, 4.9, 0, [1, 1, 1], 8), ball(0.22, C.gold, 0, 5.6, 0)]);
  const chess = merge([cyl(1.5, 1.8, 0.8, '#2f9a58', 0, 0.4, 0, 12), cyl(0.75, 1.3, 2.6, '#3fa868', 0, 2, 0, 12), cyl(1.15, 1.15, 0.35, '#58bf78', 0, 3.4, 0, 12), cyl(1.1, 0.8, 1.2, '#3fa868', 0, 4.1, 0, 12), ...Array.from({ length: 6 }, (_, i) => box(0.5, 0.6, 0.4, '#58bf78', Math.sin((i / 6) * TAU) * 0.95, 5, Math.cos((i / 6) * TAU) * 0.95, [0, (i / 6) * TAU, 0]))]);
  const bed = merge([cyl(2.5, 2.7, 0.5, '#fbeede', 0, 0.25, 0, 14), cyl(2.2, 2.2, 0.3, '#3fa868', 0, 0.5, 0, 14), ...Array.from({ length: 15 }, (_, i) => { const r = i < 5 ? 0.75 : 1.7, a = i * 2.51; return ico(0.42, i < 5 ? '#ffd21f' : i & 1 ? '#ff4d7d' : '#ffffff', Math.cos(a) * r, 0.85, Math.sin(a) * r, [1, 0.8, 1], 0); })]);
  const rose = merge([ico(0.5, '#3fa050', 0, 0.35, 0, [1.1, 0.8, 1.1], 0), ...[[0, 0.75, 0], [0.35, 0.6, 0.2], [-0.3, 0.65, 0.25], [0.05, 0.62, -0.36]].map(([x, y, z]) => part(new THREE.OctahedronGeometry(0.24, 0), '#ffffff', { p: [x, y, z] }))]);
  const wind = swayToon(time, 0.005);
  for (const [k, geo, mat, cell, dist] of [['cherry', cherry, wind, 130, 90], ['cherryFar', cherryFar, wind, 420, 0], ['roundFar', roundFar, wind, 420, 0], ['cypress', cypress, wind, 300, 0], ['ball', topi, toon(), 200, 170], ['chess', chess, toon(), 200, 170], ['bed', bed, toon(), 130, 120], ['rose', rose, swayToon(time, 0.05), 90, 55]]) if (spots[k].length) group.add(scatter(geo, spots[k], mat, cell, dist));
  group.add(scatter(cherryFar, spots.cherry, wind, 130, 0, 90)); // gli stessi ciliegi, visti da lontano
  // petali caduti: chiazze rosa sotto i ciliegi
  const petals = new FlatPaint();
  for (const [x, , z, k] of spots.cherry) if (z > -200 && inside(x, z) && Math.abs(x) < 260) for (let i = 0; i < 12; i++) { const a = rng() * TAU, r = Math.sqrt(rng()) * 3.4 * k, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, s = 0.16 + rng() * 0.22; if (track.wallDist(X, Z) > 0.8) petals.quad([X - s, 0.05, Z], [X, 0.05, Z + s * 0.7], [X + s, 0.05, Z], [X, 0.05, Z - s * 0.7], i & 1 ? '#ffc4dc' : '#ffe2ee'); }
  group.add(flatMesh(petals, 1));

  // --- labirinto di siepi con il padiglione al centro ---
  { const W = 15, D = 9, S = 5, ox = -(W * S) / 2, oz = -152 - (D * S) / 2, seen = new Set(['7,4']), open = new Set(), stack = [[7, 4]], R = makeRng(9), hedge = [];
    while (stack.length) { const [x, y] = stack[stack.length - 1], next = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => x + a >= 0 && x + a < W && y + b >= 0 && y + b < D && !seen.has(`${x + a},${y + b}`)); if (!next.length) { stack.pop(); continue; } const [a, b] = next[Math.floor(R() * next.length)]; open.add(`${2 * x + a},${2 * y + b}`); seen.add(`${x + a},${y + b}`); stack.push([x + a, y + b]); }
    for (let x = 0; x < W; x++) for (let y = 0; y < D; y++) for (const [a, b] of [[1, 0], [0, 1], ...(x ? [] : [[-1, 0]]), ...(y ? [] : [[0, -1]])]) { if (open.has(`${2 * x + a},${2 * y + b}`) || (Math.abs(x - 7) < 1 && Math.abs(y - 4) < 1) || (x === 7 && y === D - 1 && b === 1)) continue; hedge.push([ox + (x + 0.5 + a / 2) * S, 0, oz + (y + 0.5 + b / 2) * S, 1, a ? 0 : Math.PI / 2]); }
    group.add(scatter(merge([box(1.1, 2.6, 6, '#2f9a58', 0, 1.3, 0), box(1.2, 0.3, 6.1, '#4fb870', 0, 2.7, 0)]), hedge, toon(), 1e5));
    solid.push(...placed([cyl(3.6, 4, 0.8, '#fbeede', 0, 0.4, 0, 8), ...Array.from({ length: 8 }, (_, i) => cyl(0.25, 0.25, 5, '#ffffff', Math.sin((i / 8) * TAU) * 3, 3, Math.cos((i / 8) * TAU) * 3, 6)), cyl(3.8, 3.8, 0.5, '#fbeede', 0, 5.6, 0, 8), ball(3.4, '#e0557f', 0, 5.8, 0, [1, 0.8, 1], 12), ball(0.5, C.gold, 0, 8.8, 0)], 2.5, 0, -152)); }

  // --- fontane, laghetto dei cigni ---
  const water = [], spray = [], basin = (x, z, k) => { solid.push(...placed([cyl(5.6, 6.1, 1, '#fbeede', 0, 0.5, 0, 20), cyl(6, 5.7, 0.3, '#ffffff', 0, 1.1, 0, 20), cyl(0.8, 1.2, 3.4, '#f1dfcc', 0, 1.7, 0, 10), cyl(2.6, 0.9, 0.8, '#fbeede', 0, 3.6, 0, 14), cyl(0.4, 0.6, 1.8, '#f1dfcc', 0, 4.8, 0, 8), cyl(1.3, 0.4, 0.5, '#fbeede', 0, 5.8, 0, 12), ball(0.4, C.gold, 0, 6.4, 0)], x, 0, z, 0, k)); water.push(new THREE.CylinderGeometry(5.3 * k, 5.3 * k, 0.1, 20).translate(x, 1.02 * k, z), new THREE.CylinderGeometry(2.4 * k, 2.4 * k, 0.1, 14).translate(x, 4 * k, z)); spray.push({ x, y: 6.3 * k, z, h: 3.4 * k, r: 1.6 * k, n: 26, size: 0.2 }, { x, y: 3.9 * k, z, h: 2.2 * k, r: 4.2 * k, n: 48, size: 0.2, ring: true }); };
  basin(-130, -52, 1); basin(44, -118, 1); basin(108, 44, 0.9);
  const pond = new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2).scale(POND.rx, 1, POND.rz).translate(POND.x, 0.12, POND.z).toNonIndexed();
  group.add(new THREE.Mesh(merge([...water.map((g) => g.toNonIndexed()), pond]), waterMaterial(time, { base: '#4db4ee', light: '#a8ecff', scale: 1.8 })), jets(time, spray));
  for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; solid.push(ico(0.9 + rng() * 0.5, i & 1 ? '#e9dccb' : '#d6c6b4', POND.x + Math.cos(a) * (POND.rx + 0.4), 0.1, POND.z + Math.sin(a) * (POND.rz + 0.4), [1.2, 0.6, 1], 0)); }
  const swan = merge([ico(0.9, '#ffffff', 0, 0.55, 0, [0.8, 0.65, 1.35]), ...[-1, 1].map((s) => ico(0.7, '#fff4fa', s * 0.5, 0.85, -0.25, [0.35, 0.6, 1.2])), beam([0, 0.8, 0.9], [0, 1.9, 1.35], 0.26, '#ffffff'), beam([0, 1.9, 1.35], [0, 2.35, 1.1], 0.24, '#ffffff'), ball(0.3, '#ffffff', 0, 2.4, 1.3), cone(0.13, 0.45, '#ff8a2a', 0, 2.34, 1.7, 5, [Math.PI / 2, 0, 0]), box(0.4, 0.1, 0.12, C.dark, 0, 2.48, 1.5)]);
  const swans = scatter(swan, [0, 1, 2, 3, 4].map((i) => { const a = i * 0.45, r = 6.5 + (i % 2) * 1.6; return [Math.sin(a) * r, 0, Math.cos(a) * r, i ? 0.8 : 1.2, a + Math.PI / 2]; }), bobToon(time, 0.06, 1.6), 1e5);
  swans.position.set(POND.x, 0.15, POND.z);
  group.add(swans);

  // --- padiglioni del torneo ---
  for (const [x, z, a, i] of [[-62, -126, 0.4, 0], [-86, -132, 0.2, 1], [-38, -20, 2.6, 2], [130, 14, 3.9, 0], [150, -96, -1.7, 1]]) {
    const [c1, c2] = ROYAL[i], parts = [];
    for (let k = 0; k < 12; k++) { const t0 = (k / 12) * TAU, col = k & 1 ? c1 : c2; parts.push(part(new THREE.CylinderGeometry(4.4, 5, 5, 1, 1, true, t0, TAU / 12), col, { p: [0, 2.5, 0] }), part(new THREE.CylinderGeometry(0.1, 5.3, 4.6, 1, 1, true, t0, TAU / 12), col, { p: [0, 7.2, 0] })); }
    parts.push(cyl(5.2, 5.2, 0.4, c1, 0, 5, 0, 12), box(2.6, 4, 0.5, C.dark, 0, 2, 4.7), ball(0.4, C.gold, 0, 9.6, 0), cyl(0.1, 0.1, 3, C.gold, 0, 11, 0, 5));
    for (const s of [-1, 1]) parts.push(cyl(0.12, 0.12, 5, '#a8683a', s * 6.6, 2.5, 5, 5), box(1.5, 1.8, 0.2, c1, s * 6.6, 3.6, 5.1), part(new THREE.OctahedronGeometry(0.5, 0), C.gold, { p: [s * 6.6, 3.6, 5.3], s: [1, 1.2, 0.4] }));
    solid.push(...placed(parts, x, 0, z, a));
    cloth.flag(x, 11, z, 2.2, 3, 1.5, ROYAL[i]);
  }

  // --- corte in festa: tribune, nobili, guardie, stendardi, archi di rose ---
  const crowd = [], dames = [], guards = [];
  { const M = new THREE.Matrix4().makeRotationY(N3.a).setPosition(N3.x, 0, N3.z); for (let r = 0; r < 4; r++) for (let x = -17.6; x < 17.8; x += 1.35) if (rng() < 0.86) { V.set(x + rng() * 0.4, [1.6, 3.4, 5.2, 7.4][r], [4.4, 1.6, -1.4, -4.4][r]).applyMatrix4(M); (rng() < 0.5 ? crowd : dames).push([V.x, V.y, V.z, 0.95 + rng() * 0.3, N3.a + (rng() - 0.5) * 0.5, COURT[Math.floor(rng() * 7)]]); } }
  const pal = ['#fbeede', '#eddcc8', '#e0355a', '#fff6ea', C.gold];
  grandstand(track, { from: 366, to: 424, side: 1, rows: 4, paint: pal, base: (p) => p.y - 0.3, drop: 7 }, { solid, crowd: dames, rng, colors: COURT });
  grandstand(track, { from: L - 42, to: L - 10, side: 1, rows: 4, paint: ['#fbeede', '#eddcc8', '#3f6fe0', '#fff6ea', C.gold], base: () => 0 }, { solid, crowd, rng, colors: COURT });
  const line = [];
  for (const [a, b, sd] of [[4, 44, 1], [60, 100, 1], [128, 168, 1], [150, 180, -1], [270, 304, 1], [478, 520, 1], [500, 548, -1], [1396, 1420, -1], [1400, 1424, 1]]) lineUp(track, a, b, sd, { rng, colors: COURT, rows: 2, d: 2.4, density: 0.75, min: 2 }, line);
  for (const q of line) if (q[1] < 0.4 && inside(q[0], q[2])) (rng() < 0.5 ? crowd : dames).push(q);
  for (let s = -40; s < 560; s += 13) for (const sd of [-1, 1]) { const p = outside(track, track.wrapS(s), sd, 1.7); if (p.y < 0.3 && track.wallDist(p.x, p.z) > 1.3 && inside(p.x, p.z)) guards.push([p.x, 0.25, p.z, 1.15, p.face]); }
  const dame = merge([cone(0.72, 1.35, '#ffffff', 0, 0.62, 0, 8), cyl(0.2, 0.26, 0.4, '#ffffff', 0, 1.15, 0, 6), ico(0.34, '#ffd9b8', 0, 1.62, 0, [1, 1, 1], 0), ico(0.36, '#a8683a', 0, 1.78, -0.1, [1, 0.8, 1], 0), cone(0.2, 0.55, C.gold, 0, 2.1, 0, 5)]);
  const guard = merge([cyl(0.3, 0.42, 1.1, '#e0355a', 0, 0.95, 0, 7), box(0.62, 0.5, 0.42, '#2b1b3f', 0, 0.25, 0), box(0.7, 0.14, 0.5, '#fff6ea', 0, 0.95, 0), ico(0.32, '#ffd9b8', 0, 1.72, 0, [1, 1, 1], 0), cyl(0.36, 0.34, 0.8, '#241b3d', 0, 2.2, 0, 8), cyl(0.05, 0.05, 3.4, '#a8683a', 0.6, 1.7, 0.1, 5), cone(0.14, 0.6, '#e8edf8', 0.6, 3.6, 0.1, 4), box(0.05, 0.7, 0.8, C.gold, 0.6, 2.9, -0.3)]);
  group.add(scatter(person(C.gold), crowd, hopToon(time, 0.4, 4.6), 120, 150), scatter(dame, dames, hopToon(time, 0.3, 4), 120, 150), scatter(guard, guards, toon(), 150, 100));
  for (let s = 12, i = 0; s < 575; s += 24, i++) for (const sd of [-1, 1]) {
    const p = outside(track, s, sd, 2.2);
    if (track.wallDist(p.x, p.z) < 1.6 || (p.y < 0.3 && !inside(p.x, p.z))) continue;
    const y = p.y, col = ROYAL[(i + (sd > 0 ? 1 : 0)) % 4], a = p.a + Math.PI / 2;
    solid.push(cyl(0.13, 0.17, 8.6 + y, C.gold, p.x, (8.6 + y) / 2, p.z, 6), ball(0.3, C.gold, p.x, y + 8.8, p.z), beam([p.x - Math.sin(a) * 1.2, y + 8.1, p.z - Math.cos(a) * 1.2], [p.x + Math.sin(a) * 1.2, y + 8.1, p.z + Math.cos(a) * 1.2], 0.14, C.gold));
    cloth.banner(p.x, y + 8, p.z, a, 2, 4, [col[0], col[0], col[1], col[0], col[0]]);
  }
  for (const s of [110, 250, 292, 536, 1392]) { // archi di rose sopra la strada
    const o = track.at(s), A = outside(track, s, -1, 1.2), B = outside(track, s, 1, 1.2);
    if (track.wallDist(A.x, A.z) < 0.6 || track.wallDist(B.x, B.z) < 0.6 || A.y > 0.4 || B.y > 0.4) continue;
    const P = (u) => [A.x + (B.x - A.x) * u, 4 + 8 * Math.sin(Math.PI * u) ** 0.6 * 0.9 - 4 * (u === 0 || u === 1 ? 1 : 0), A.z + (B.z - A.z) * u], N = 22;
    for (let k = 0; k < N; k++) { const q = P(k / N), r = P((k + 1) / N); solid.push(beam(q, r, 0.7, '#3fa868'), beam([q[0] + Math.sin(o.a) * 1.4, q[1], q[2] + Math.cos(o.a) * 1.4], [r[0] + Math.sin(o.a) * 1.4, r[1], r[2] + Math.cos(o.a) * 1.4], 0.7, '#4fb870')); for (let j = 0; j < 2; j++) solid.push(ico(0.5 + rng() * 0.25, ['#ff4d7d', '#ff9ac4', '#ffffff', '#ffd0e4'][Math.floor(rng() * 4)], q[0] + (rng() - 0.5) * 0.9 + Math.sin(o.a) * rng() * 1.4, q[1] + 0.3 * rng(), q[2] + (rng() - 0.5) * 0.9 + Math.cos(o.a) * rng() * 1.4, [1, 1, 1], 0)); }
  }

  // --- portale del traguardo: due torri, corona e insegna ---
  { const o = track.at(0), M = new THREE.Matrix4().makeRotationY(o.a).setPosition(o.x, o.y, o.z), X = 19.6, parts = [];
    for (const x of [-X, X]) parts.push(cyl(2.1, 2.5, 13, '#fff1de', x, 6.5, 0, 10), cyl(2.7, 2.2, 1.1, '#ecd9c4', x, 13, 0, 10), cone(3, 6, '#3f6fe0', x, 16.6, 0, 10), ball(0.45, C.gold, x, 19.8, 0), box(1.6, 5.4, 0.3, '#e0355a', x, 7.4, -2.5), part(new THREE.OctahedronGeometry(0.8, 0), C.gold, { p: [x, 7.8, -2.7], s: [1, 1.2, 0.3] }));
    parts.push(box(X * 2 - 3, 0.7, 1.4, C.gold, 0, 9.2, 0), box(X * 2 - 3, 0.7, 1.4, C.gold, 0, 12.2, 0), ...Array.from({ length: 34 }, (_, k) => [0, 1].map((r) => box(1.05, 1.1, 1, (r + k) & 1 ? C.dark : C.line, -17.3 + k * 1.05, 10.1 + r * 1.1, 0))).flat());
    parts.push(box(22, 4, 0.8, '#e0355a', 0, 14.7, 0), box(23, 0.5, 1.1, C.gold, 0, 12.8, 0), box(23, 0.5, 1.1, C.gold, 0, 16.8, 0), box(7, 1.2, 1.2, C.gold, 0, 17.6, 0), ...[-3, -1.5, 0, 1.5, 3].flatMap((x, i) => [cone(0.8, i & 1 ? 1.6 : 2.6, C.gold, x, 18.2 + (i & 1 ? 0.8 : 1.3), 0, 4), ball(0.32, i & 1 ? '#4f8ff0' : '#ff4d7d', x, 18.4 + (i & 1 ? 1.7 : 2.7), 0)]));
    solid.push(...parts.map((g) => g.applyMatrix4(M)));
    hang(group, 'Circuito Reale', 21, 3.4, o.x - Math.sin(o.a) * 0.32, 14.75, o.z - Math.cos(o.a) * 0.32, o.a, { bg: '#e0355a', fg: '#ffe9a8', both: true }); }
  // sulle rupi: una torre di guardia, un'abbazia, un mulino di pietra
  for (const [i, kind] of [[2, 0], [3, 1], [5, 0], [7, 1], [10, 0], [13, 1]]) {
    const [x, y, z, a] = rocks.tops[i];
    solid.push(...placed(kind ? [box(10, 8, 16, '#fff1de', 0, 3, 0), part(new THREE.CylinderGeometry(0.02, 7.4, 5, 4, 1), '#8f6fd8', { p: [0, 9.4, 0], r: [0, Math.PI / 4, 0], s: [1, 1, 1.6] }), box(5, 18, 5, '#fff1de', 0, 8, 9), part(new THREE.ConeGeometry(4.2, 9, 4), '#8f6fd8', { p: [0, 21.4, 9], r: [0, Math.PI / 4, 0] }), box(1.6, 3, 5.3, '#ffd97a', 0, 13, 9)] : [cyl(4, 5, 22, '#f6e6d4', 0, 9, 0, 10), cyl(5.2, 4.2, 1.6, '#e4cfb8', 0, 20.4, 0, 10), cone(5.8, 10, '#e0557f', 0, 26, 0, 10), ball(0.7, C.gold, 0, 31.2, 0), box(1.6, 2.6, 8.6, '#ffd97a', 0, 15, 0)], x, y - 4, z, a));
  }

  group.add(toonMesh(solid), glowMesh(glow), cloth.mesh(clothMaterial(time)), arrowBoards(track, bends(track, { min: 0.8 }).filter(([s]) => s < 575 || s > 1375), { bg: '#e0355a', fg: '#ffe9a8', d: 1.9 }));
  group.add(risers(time, mist, { mat: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }), key: 'mist' }));
  group.add(drift(time, { n: 300, size: 0.24, area: [80, 34, 80], colors: ['#ffb4d4', '#ffd6e6', '#ff9ac0', '#ffffff'], fall: 1.3, wind: [2, 1.1], petal: true }));
  alive(group, time, [clouds, dragon(), (t) => { swans.rotation.y = t * 0.07; },
    hotAirBalloons([[-230, 70, 40, '#e0355a', C.gold, 1.6], [120, 84, 150, '#3f6fe0', '#fff6ea', 1.7], [-90, 96, -250, '#8f5fd8', C.gold, 1.7], [220, 74, -200, '#ff8ab8', '#fff6ea', 1.6], [-20, 60, 260, C.gold, '#fff6ea', 1.5]]),
    birds(time, { n: 14, x: 0, y: 52, z: 0, R: 62, size: 1.3, tip: '#d9d0e8' }), birds(time, { n: 10, x: -130, y: 34, z: 150, R: 80, size: 1.5, tip: '#d9d0e8', seed: 3, speed: -0.13 }),
    birds(time, { n: 9, x: -130, y: 3.4, z: -52, R: 11, size: 0.45, flap: 14, speed: 0.35, color: '#ffd21f', tip: '#ff8ab8', seed: 2 }), birds(time, { n: 9, x: 60, y: 3.4, z: -110, R: 13, size: 0.45, flap: 14, speed: 0.3, color: '#8fc8ff', tip: '#ffffff', seed: 7 })]);
  return group;
}
