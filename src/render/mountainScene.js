import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import {
  alive, arrowBoards, ball, beam, bends, birds, box, clamp01, Cloth, clothMaterial, cone, cyl, drift, ease, facets, fallMaterial, grandstand, hang, hopToon,
  hotAirBalloons, ico, lineUp, noise2, outside, person, placed, ridged, risers, scatter, skyClouds, skyDiscs, skyDome, still, swayToon, TAU, toonMesh, waterMaterial,
} from './scenery.js';

// Picco di La Thuile, tutto quello che non è strada: l'alba sulle Alpi, il mare di nuvole, il borgo con le
// baite, la funivia, le cascate, il rifugio in vetta, le mucche e chi è salito fin qui a vedere la gara.

export const SUN = new THREE.Vector3(-0.8, 0.34, -0.45).normalize();
const SHIRTS = ['#ff5a4e', '#ffd21f', '#3fa9f5', '#ffffff', '#ff8a2a', '#8f6be0', '#4cc26a'];
const AOSTA = ['#2b1b3f', '#e8364a'];

/** Dove il terreno viene modellato, sempre lontano dalle strade: pianori (`y`) e rilievi (`h`). */
export const SHAPES = [
  { x: 38, z: -4, r: 34, y: 13 }, // il borgo
  { x: 42, z: 94, r: 36, y: 1.5 }, { x: 46, z: 92, r: 17, y: -2.5 }, // i prati bassi e il laghetto
  { x: 326, z: 14, r: 24, y: 151 }, // il rifugio
  { x: 24, z: -152, r: 58, h: 46 }, { x: -52, z: -150, r: 46, h: 34 }, { x: 96, z: -150, r: 44, h: 30 }, // la parete delle cascate
  { x: -268, z: 0, r: 56, h: 30 }, { x: -20, z: -4, r: 24, h: -14 },
];
const LAKE = { x: 46, z: 92, rx: 14, rz: 9.5, y: 0 };

/** Le Alpi tutto attorno, con la neve accesa dall'alba da un lato e viola dall'altro, su due file. */
function farPeaks(cx, cz, base) {
  const group = new THREE.Group(), K = (h) => new THREE.Color(h);
  const snowL = K('#fff0dd'), snowD = K('#a7b7e8'), rockL = K('#c39c8f'), rockD = K('#6d77ab'), haze = K('#ffdccb');
  for (const { r0, r1, h, N, seed, far } of [{ r0: 1500, r1: 2050, h: 640, N: 170, seed: 5, far: 0.42 }, { r0: 760, r1: 1240, h: 400, N: 200, seed: 11, far: 0.12 }]) {
    const R = ridged(seed, 520), fine = noise2(seed + 3);
    const geo = facets(N, [0, 0.16, 0.32, 0.48, 0.64, 0.8, 0.92, 1, 1.25], (a, u) => {
      const r = r0 + (r1 - r0) * u + (fine(a * 9, u * 5) - 0.5) * 60, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      // il "Bianco": una cima più alta delle altre, dritta davanti alla partenza
      const big = far > 0.3 ? 0 : 0.75 * Math.exp(-(((a - 1.96) / 0.12) ** 2));
      const top = h * (0.18 + 0.95 * R(x, z) ** 1.5 + big);
      const f = u <= 1 ? u ** 1.25 : 1 - (u - 1) * 2.4;
      return [x, base + top * f + (u ? (fine(x / 60, z / 60) - 0.5) * 46 * Math.min(1, u * 2) : 0), z];
    }, (x, y, z, n, c) => {
      const l = clamp01(n.dot(SUN) * 1.5 + 0.12), up = (y - base) / h, snow = up > 0.34 + (fine(x / 40, z / 40) - 0.5) * 0.3 - n.y * 0.22 && (n.y > 0.42 || up > 0.72);
      c.copy(snow ? snowD : rockD).lerp(snow ? snowL : rockL, l < 0.3 ? 0 : l < 0.62 ? 0.55 : 1);
      c.lerp(haze, clamp01(far + 0.6 * (1 - up * 2.2)));
    });
    group.add(still(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }))));
  }
  return group;
}

/** Il mare di nuvole: cumuli bassi che scorrono piano attorno al monte, qualcuno in quota lontano dalla strada. */
function cloudSea(track, cx, cz, base) {
  const group = new THREE.Group(), rng = makeRng(17), k = new THREE.Color();
  const disc = new THREE.RingGeometry(1, 2600, 40, 7).rotateX(-Math.PI / 2), D = disc.attributes.position, dc = [];
  for (let i = 0; i < D.count; i++) { k.set('#eef3ff').lerp(new THREE.Color('#ffe0cf'), clamp01((Math.hypot(D.getX(i), D.getZ(i)) - 200) / 1200)); dc.push(k.r, k.g, k.b); }
  disc.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3));
  const plane = still(new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ vertexColors: true })));
  plane.position.set(cx, base, cz);
  group.add(plane);
  const blob = merge([ico(1, '#fff', 0, 0, 0, [1.4, 0.7, 1.1]), ico(1, '#fff', 1.1, 0.15, 0.3, [0.9, 0.6, 0.8]), ico(1, '#fff', -1, 0.05, -0.2, [0.8, 0.5, 0.9])]);
  const P = blob.attributes.position, col = blob.attributes.color, top = new THREE.Color('#fffaf4'), bottom = new THREE.Color('#c3cff2'), warm = new THREE.Color('#ffdcc4');
  for (let i = 0; i < P.count; i++) { // in ombra sotto, bianche sopra, rosate verso il sole
    k.lerpColors(bottom, top, clamp01((P.getY(i) + 0.35) / 0.7)).lerp(warm, clamp01(-P.getX(i) * 0.3));
    col.setXYZ(i, k.r, k.g, k.b);
  }
  const low = [], high = [];
  for (let i = 0; i < 150; i++) {
    const a = rng() * TAU, r = 90 + rng() ** 0.8 * 1300, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (i % 5 || track.wallDist(cx + x, cz + z) < 110) low.push([x, 2 + rng() * 8, z, 16 + rng() * 34, rng() * 6.3]);
    else high.push([x, 100 + rng() * 130, z, 9 + rng() * 12, rng() * 6.3]);
  }
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true }), sea = scatter(blob, low, mat, 1e5), air = scatter(blob, high, mat, 1e5);
  for (const g of [sea, air]) { g.position.set(cx, base, cz); g.children.forEach(still); group.add(g); }
  return { group, update: (t) => { sea.rotation.y = t * 0.0035; air.position.y = base + Math.sin(t * 0.12) * 5; air.position.x = cx + Math.sin(t * 0.03) * 14; } };
}

/** Altri monti che spuntano dalle nuvole, coi loro boschi: il più vicino porta un castello. */
function islands(cx, cz, base, C, pines) {
  const group = new THREE.Group(), geos = [], stone = [], rng = makeRng(29), R = ridged(41, 120), F = noise2(8);
  const list = [[-520, -210, 120, 118], [-430, 250, 100, 92], [-60, 420, 130, 104], [330, 400, 110, 120], [620, 120, 130, 170], [430, -390, 120, 150], [-90, -470, 140, 128], [-330, -430, 90, 96]];
  for (const [X, Z, W, h] of list) {
    const x0 = cx + X, z0 = cz + Z, castle = X === -520;
    const H = (x, z) => {
      const d = Math.hypot(x - x0, z - z0) / W;
      let y = base - 24 + (h + 24) * (1 - ease(d)) ** 0.9 * (0.55 + 0.75 * R(x, z));
      if (castle) { const k = ease((0.42 - d) / 0.2); y = y * (1 - k) + (base + h * 0.72) * k; }
      return y;
    };
    geos.push(facets(30, [0.02, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 1], (a, u) => { const x = x0 + Math.sin(a) * W * u, z = z0 + Math.cos(a) * W * u; return [x, H(x, z), z]; },
      (x, y, z, n, c) => c.set(y > 74 + F(x / 14, z / 14) * 22 ? C.snow : n.y > 0.52 ? (F(x / 22, z / 22) > 0.5 ? C.grass : C.grassB) : [C.rock, C.rockB, C.rockC][Math.floor(y / 9 + 90) % 3])));
    for (let i = 0; i < 34; i++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * W * 0.72, x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, y = H(x, z), s = Math.hypot(H(x + 3, z) - y, H(x, z + 3) - y) / 3;
      if (s < 0.95 && y > base + 6 && y < 70 && !(castle && r < W * 0.36)) pines.push([x, y - 0.5, z, 1.2 + rng(), rng() * 6.3, rng() < 0.3 ? '#ffd873' : '#ffffff']);
    }
    if (castle) {
      const Y = base + h * 0.72, w = '#e6d3bd', w2 = '#d4bfa8', roof = '#8a4f55';
      const tower = (x, z, r, t) => [cyl(r, r * 1.12, t, w, x, t / 2 - 3, z, 10), cyl(r * 1.2, r * 1.2, 1.4, w2, x, t - 2.6, z, 10), cone(r * 1.35, r * 1.9, roof, x, t - 2 + r * 0.95, z, 10)];
      stone.push(...placed([box(34, 13, 26, w2, 0, 3, 0), ...[-15, -10, -5, 0, 5, 10, 15].flatMap((x) => [box(2.4, 1.6, 26.6, w, x, 10.2, 0)]), box(16, 24, 14, w, 0, 9, -2), box(17, 1.2, 15, w2, 0, 21, -2), part(new THREE.ConeGeometry(12, 8, 4), roof, { p: [0, 25.4, -2], r: [0, Math.PI / 4, 0] }),
        ...tower(-17, -13, 4, 22), ...tower(17, -13, 4, 26), ...tower(-17, 13, 4, 20), ...tower(17, 13, 4.6, 30), ...tower(5, -10, 3, 40), ...[-5, 0, 5].map((x) => box(1.4, 3, 0.4, '#ffd67a', x, 13, 5.2))], x0, Y, z0, 1.2, 1.25));
    }
  }
  const g = merge(geos);
  g.computeVertexNormals();
  group.add(still(new THREE.Mesh(g, toon({ side: THREE.DoubleSide }))), toonMesh(stone));
  return group;
}

/** Una baita: zoccolo di pietra, tronchi, balcone fiorito e tetto di lose. Il davanti guarda +z. */
function chalet(rng, { w = 7, snow = false } = {}) {
  const woods = [['#a8643a', '#8c5030'], ['#b9774a', '#965b38'], ['#8a5234', '#6f4029']][Math.floor(rng() * 3)], tile = snow ? '#f4f6ff' : ['#7f7787', '#8b8390'][Math.floor(rng() * 2)], shut = ['#3f9a6a', '#d9463e', '#3f7fc0'][Math.floor(rng() * 3)], d = w * 0.95, a = 0.52, L = (w / 2 + 1.5) / Math.cos(a);
  const roofY = 6.4 + Math.tan(a) * (w / 2) + 0.35, flower = () => ['#ff4d6d', '#ff8ab0', '#ffd21f'][Math.floor(rng() * 3)];
  return [
    box(w, 6.6, d, '#cbbfb2', 0, -0.6, 0), box(w + 0.3, 3.8, d + 0.3, woods[0], 0, 4.5, 0), ...[3.2, 4.1, 5, 5.9].map((y) => box(w + 0.42, 0.14, d + 0.42, woods[1], 0, y, 0)),
    part(new THREE.CylinderGeometry(0.02, w * 0.72, w * 0.42, 4, 1), woods[0], { p: [0, 6.4 + w * 0.2, 0], r: [0, Math.PI / 4, 0], s: [1, 1, 0.98] }),
    ...[-1, 1].map((s) => box(L, 0.4, d + 2.6, tile, s * (L / 2) * Math.cos(a) * 0.98, roofY - (L / 2) * Math.sin(a) + 0.35, 0, [0, 0, -s * a])),
    box(w + 1, 0.22, 1.5, woods[1], 0, 3, d / 2 + 0.7), box(w + 1, 0.16, 0.14, woods[1], 0, 4, d / 2 + 1.4), ...Array.from({ length: 7 }, (_, i) => box(0.12, 1, 0.12, woods[1], -w / 2 + (i * w) / 6, 3.5, d / 2 + 1.4)),
    ...[-2, -1, 0, 1, 2].map((i) => ico(0.42, flower(), (i * w) / 5.4, 4.15, d / 2 + 1.5, [1.2, 0.7, 0.8], 0)),
    ...[-1, 1].flatMap((s) => [box(1.2, 1.4, 0.3, '#ffdf96', s * w * 0.25, 5, d / 2 + 0.15), box(0.45, 1.5, 0.36, shut, s * w * 0.25 - 0.85, 5, d / 2 + 0.15), box(0.45, 1.5, 0.36, shut, s * w * 0.25 + 0.85, 5, d / 2 + 0.15), box(0.3, 1.2, 1.2, '#ffdf96', (s * w) / 2, 4.9, 0)]),
    box(1.4, 2.2, 0.3, woods[1], 0, 1.1, d / 2 + 0.05), box(1.1, 3, 1.1, '#b8aca0', w * 0.27, roofY, -d * 0.2), box(1.4, 0.3, 1.4, '#8f8580', w * 0.27, roofY + 1.6, -d * 0.2),
  ];
}
const chimney = (w, x, y, z, a, k) => { const px = w * 0.27, pz = -w * 0.19; return { x: x + (Math.cos(a) * px + Math.sin(a) * pz) * k, y: y + (8.6 + w * 0.3) * k, z: z + (-Math.sin(a) * px + Math.cos(a) * pz) * k, h: 11, size: 1.1, drift: [4, 0, 1.5], n: 6, speed: 0.1 }; };

/** Una cascata che segue il terreno lungo `path`, larga `w`, fino a sparire nelle nuvole. */
function cascade(ground, path, w, time, floor, mist) {
  const P = [];
  for (let k = 0; k + 1 < path.length; k++) {
    const [x0, z0] = path[k], [x1, z1] = path[k + 1], len = Math.hypot(x1 - x0, z1 - z0), N = Math.ceil(len / 1.5), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    for (let i = k ? 1 : 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N, z = z0 + ((z1 - z0) * i) / N;
      let y = -1e9;
      for (const s of [-1, 0, 1]) y = Math.max(y, ground(x - uz * s * w * 0.4, z + ux * s * w * 0.4)); // sopra la roccia per tutta la larghezza
      P.push([x + ux * 1.4, Math.min(y + 0.5, P.length ? P[P.length - 1][1] - 0.05 : 1e9), z + uz * 1.4, -uz, ux]);
      if (y < floor) { k = path.length; break; }
    }
  }
  let run = 0;
  const S = P.map((p, i) => (run += i ? Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1], p[2] - P[i - 1][2]) : 0)), pos = [], uv = [], idx = [];
  P.forEach((p, i) => {
    const k = (w / 2) * (0.8 + 0.35 * Math.min(1, S[i] / 40));
    for (const s of [-1, 1]) { pos.push(p[0] + p[3] * k * s, p[1], p[2] + p[4] * k * s); uv.push((s + 1) / 2, 1 - S[i] / run); }
    if (i) { const q = i * 2; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); }
    if (i > 1 && i % 5 === 0 && P[i][1] < P[0][1] - 6 && P[i][1] > floor + 5) mist.push({ x: p[0], y: p[1], z: p[2], h: 5, size: w * 0.5, n: 2, speed: 0.3, off: i * 0.13, drift: [1, 0, 1], color: '#f4fbff' });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return new THREE.Mesh(g, fallMaterial(time, { a: '#a9dcf5', len: run, fade: 0.06, speed: 1.3 }));
}

/** La funivia dal laghetto al rifugio: piloni, funi e cabine che salgono e scendono. */
function cableCar(ground, solid) {
  const group = new THREE.Group(), stops = [[18, 112, 9], [172, 88, 30], [252, 72, 34], [330, 46, 10]].map(([x, z, h]) => [x, ground(x, z) + h, z, h]);
  const red = '#e8364a', steel = '#7d86a6';
  stops.forEach(([x, y, z, h], i) => {
    const q = stops[Math.min(i + 1, 3)], p = stops[Math.max(i - 1, 0)], a = Math.atan2(q[0] - p[0], q[2] - p[2]);
    if (i % 3) solid.push(...placed([beam([-3.4, -h - 4, -3], [-0.7, 0, 0], 0.7, red), beam([3.4, -h - 4, -3], [0.7, 0, 0], 0.7, red), beam([-3.4, -h - 4, 3], [-0.7, 0, 0], 0.7, red), beam([3.4, -h - 4, 3], [0.7, 0, 0], 0.7, red), ...[0.3, 0.55, 0.8].map((k) => box(6.4 * (1 - k) + 1, 0.4, 5.6 * (1 - k) + 0.6, steel, 0, -h * k, 0)), box(7.6, 0.7, 1.2, steel, 0, 0, 0)], x, y, z, a));
    else solid.push(...placed([box(12, h + 3, 13, '#cbbfb2', 0, -h / 2 - 2.6, 0), box(12.4, 4.4, 13.4, '#a8643a', 0, -0.8, 0), box(14.5, 0.5, 16, i ? '#f4f6ff' : '#7f7787', 0, 3.4, 0, [0, 0, 0.12]), box(9, 3, 13.8, '#2b2540', 0, -0.9, 0), box(12.8, 0.7, 13.8, red, 0, -3.2, 0), box(2, 2.6, 13.5, '#5d5470', 0, -h + 1.1, 0)], x, y, z, a));
  });
  const line = [];
  for (let k = 0; k < 3; k++) for (let i = 0; i < 16; i++) { // un po' di pancia tra un pilone e l'altro
    const u = i / 16, A = stops[k], B = stops[k + 1], span = Math.hypot(B[0] - A[0], B[2] - A[2]);
    line.push(new THREE.Vector3(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - span * 0.05 * (1 - (2 * u - 1) ** 2), A[2] + (B[2] - A[2]) * u));
  }
  line.push(new THREE.Vector3(...stops[3]));
  const D = [];
  line.forEach((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]; D.push(new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize()); });
  const rope = [];
  for (const s of [-1, 1]) for (let i = 0; i + 1 < line.length; i++) rope.push(line[i].x - D[i].z * 3 * s, line[i].y, line[i].z + D[i].x * 3 * s, line[i + 1].x - D[i + 1].z * 3 * s, line[i + 1].y, line[i + 1].z + D[i + 1].x * 3 * s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rope, 3));
  group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#4a4560' })));
  const cab = merge([box(0.24, 3.2, 0.24, steel, 0, -1.6, 0), box(0.8, 0.5, 1.8, steel, 0, -0.1, 0), box(2.8, 2.7, 3.6, '#ffffff', 0, -4.5, 0), box(2.9, 1.1, 3.7, '#5d86b8', 0, -4.1, 0), box(3.1, 0.35, 3.9, '#fff6ea', 0, -3.05, 0), box(3, 0.4, 3.8, '#2b2540', 0, -5.9, 0)]);
  const N = 12, cabs = still(new THREE.InstancedMesh(cab, toon(), N)), M = new THREE.Matrix4(), K = new THREE.Color();
  for (let i = 0; i < N; i++) cabs.setColorAt(i, K.set(['#ff5a4e', '#ffd21f', '#4cc26a', '#6fb8ff'][i % 4]));
  group.add(cabs);
  return {
    group,
    update(t) {
      for (let i = 0; i < N; i++) {
        const f = (i / N + t * 0.012) % 1, up = f < 0.5, u = (up ? f * 2 : 2 - f * 2) * (line.length - 1), k = Math.min(line.length - 2, Math.floor(u)), v = u - k, s = up ? 1 : -1, d = D[k];
        cabs.setMatrixAt(i, M.makeRotationY(Math.atan2(d.x, d.z)).setPosition(line[k].x + (line[k + 1].x - line[k].x) * v - d.z * 3 * s, line[k].y + (line[k + 1].y - line[k].y) * v, line[k].z + (line[k + 1].z - line[k].z) * v + d.x * 3 * s));
      }
      cabs.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Parapendii colorati che girano sopra la valle. */
function paragliders() {
  const N = 6, wing = [];
  for (let i = 0; i < 9; i++) { const a = -1.1 + (i / 8) * 2.2; wing.push(box(1.35, 0.28, 2.6, i & 1 ? '#ffffff' : '#fff0c0', Math.sin(a) * 5.4, 5.2 + Math.cos(a) * 2.6, 0, [0, 0, -a * 0.75])); if (i % 2 === 0) wing.push(beam([Math.sin(a) * 5.2, 5.2 + Math.cos(a) * 2.5, 0], [0, 0.8, 0], 0.05, '#4a4560')); }
  const m = still(new THREE.InstancedMesh(merge([...wing, ico(0.45, '#ffd9b8', 0, 0.9, 0), box(0.8, 1, 0.8, '#ffffff', 0, 0.1, 0), box(0.6, 0.4, 1.4, '#3b3550', 0, -0.4, 0.5)]), toon(), N)), M = new THREE.Matrix4(), K = new THREE.Color(), E = new THREE.Euler();
  for (let i = 0; i < N; i++) m.setColorAt(i, K.set(SHIRTS[(i * 2) % 7]));
  const at = [[130, 118, 130, 60], [60, 96, 10, 46], [-160, 84, -10, 60], [-20, 112, -170, 70], [230, 178, -140, 60], [-60, 90, 140, 70]];
  return { group: m, update(t) {
    at.forEach(([x, y, z, R], i) => { const s = i & 1 ? -1 : 1, a = t * 0.09 * s + i * 2.1; m.setMatrixAt(i, M.makeRotationFromEuler(E.set(0, s > 0 ? a + Math.PI / 2 : a - Math.PI / 2, 0.3 * s, 'YXZ')).setPosition(x + Math.sin(a) * R, y + Math.sin(t * 0.3 + i) * 5, z + Math.cos(a) * R)); });
    m.instanceMatrix.needsUpdate = true;
  } };
}

/**
 * Riempie il monte di vita. `ground(x, z)`: quota del terreno disegnato; `slope(x, z)`: quanto è ripido.
 */
export function mountainLife(track, { C, base, ground, slope, voidAt }) {
  const group = new THREE.Group(), time = { value: 0 }, cloth = new Cloth(), solid = [], smoke = [], mist = [], rng = makeRng(63), L = track.length, { grid, wall } = track;
  const cx = grid.x0 + grid.w / 2, cz = grid.z0 + grid.h / 2;
  const sky = skyDome([[-0.1, '#ffe0cf'], [0.02, '#ffdccb'], [0.1, '#ffd2c8'], [0.2, '#d5d6f2'], [0.36, '#86bcf0'], [0.65, '#3f86dc'], [1, C.sky.top]], { R: 1900, sun: { dir: SUN, color: '#fff0c4', pow: 10, mix: 0.8 } });
  skyDiscs(sky, SUN, [[230, '#fff0c8', 0.3], [150, '#fff4d8', 0.55], [92, '#fffdf2', 1]], 1700);
  const clouds = skyClouds(sky, { n: 14, R: 1500, y: [420, 900], size: 1.7, under: '#c9cdf0', top: '#fff6ee' });
  group.add(sky, farPeaks(cx, cz, base - 30));

  // --- boschi, massi, fiori, animali ---
  const spots = { pine: [], white: [], rock: [], flower: [], cow: [], ibex: [], man: [] }, busy = [[38, -4, 30], [LAKE.x, LAKE.z, 20], [18, 112, 14], [172, 88, 8], [252, 72, 8], [326, 26, 30], [330, 46, 12]];
  const cutOk = (x, z, r) => !track.cut || track.locateCut(x, z).dist > track.cutHalf + r;
  const free = (x, z, r) => track.wallDist(x, z) > r && !voidAt(x, z) && cutOk(x, z, r + 2) && busy.every(([a, b, k]) => Math.hypot(a - x, b - z) > k);
  for (let i = 0; i < 9000 && spots.pine.length + spots.white.length < 520; i++) {
    const x = grid.x0 - 90 + rng() * (grid.w + 180), z = grid.z0 - 90 + rng() * (grid.h + 180);
    if (!free(x, z, 5)) continue;
    const y = ground(x, z), s = 0.75 + rng() * 0.95;
    if (y < base + 5 || slope(x, z) > 0.95) continue;
    if (rng() < 0.12) { spots.rock.push([x, y - 0.3, z, s, rng() * 6.3]); continue; }
    if (y > 128) { if (rng() < 0.25) spots.rock.push([x, y - 0.3, z, s, rng() * 6.3]); continue; }
    if (y > 92) spots.white.push([x, y - 0.4, z, s * 0.9, rng() * 6.3]);
    else spots.pine.push([x, y - 0.4, z, s, rng() * 6.3, ['#ffffff', '#ffffff', '#e4ffd8', '#ffd873', '#ffc25c'][Math.floor(rng() * 5)]]); // qualche larice già dorato
  }
  group.add(islands(cx, cz, base, C, spots.pine));
  for (let s = 0; s < L; s += 1.6) for (const sd of [-1, 1]) for (let k = 0; k < 2; k++) {
    const p = outside(track, s, sd, 1.2 + rng() * 7);
    if (rng() < 0.35 || p.y > 100 || !free(p.x, p.z, 1.1) || slope(p.x, p.z) > 0.9) continue;
    const y = ground(p.x, p.z);
    if (Math.abs(y - p.y) < 6) spots.flower.push([p.x, y - 0.05, p.z, 0.75 + rng() * 0.6, rng() * 6.3, ['#ffffff', '#5b7cff', '#ff7ab0', '#ffe066', '#b48cff'][Math.floor(rng() * 5)]]);
  }
  for (let s = 6; s < L; s += 19) for (const sd of [-1, 1]) {
    if (rng() < 0.45) continue;
    for (let k = 0; k < 4; k++) {
      const p = outside(track, s + k * 3.2, sd, 4.5 + rng() * 5);
      if (!free(p.x, p.z, 3) || slope(p.x, p.z) > 0.7) continue;
      const y = ground(p.x, p.z), a = p.face + (rng() - 0.5);
      if (y > 118) { if (k < 2) spots[rng() < 0.4 ? 'man' : 'ibex'].push([p.x, y - 0.1, p.z, 1.1, a]); } else if (y > 84) { if (k < 2) spots.ibex.push([p.x, y - 0.1, p.z, 1, a]); } else if (Math.abs(y - p.y) < 7) spots.cow.push([p.x, y - 0.1, p.z, 1.05, a]);
    }
  }
  for (let i = 0; i < 12; i++) { const x = 4 + rng() * 22, z = 72 + rng() * 40; if (free(x, z, 4)) spots.cow.push([x, ground(x, z) - 0.1, z, 1.05, rng() * 6]); }

  const T = C.tree, tiers = (a, b) => [cyl(0.3, 0.42, 1.6, T[0], 0, 0.8, 0, 5), cone(2.1, 3.4, a, 0, 2.8, 0, 7), cone(1.6, 2.9, b, 0, 4.4, 0, 7), cone(1, 2.2, a, 0, 5.9, 0, 7)];
  const pine = merge(tiers(T[1], T[2])), white = merge([...tiers('#2f7466', '#38806c'), cone(1.45, 1.9, C.snow, 0, 3.62, 0, 7, [0, 0.2, 0]), cone(1.1, 1.7, C.snow, 0, 5.08, 0, 7, [0, 0.2, 0]), cone(0.72, 1.6, C.snow, 0, 6.3, 0, 7, [0, 0.2, 0])]);
  const rock = merge([ico(1.6, C.rock, 0, 0.6, 0, [1, 0.8, 1.2], 0), ico(0.9, C.rockB, 1.5, 0.3, 0.5, [1, 1, 1], 0)]);
  const flower = merge([[0, 0], [0.5, 0.25], [-0.3, 0.5]].flatMap(([x, z], i) => [box(0.05, 0.4, 0.05, '#4f9d37', x, 0.2, z), part(new THREE.CylinderGeometry(0.14, 0.07, 0.12, 6), '#ffffff', { p: [x, 0.42 + i * 0.05, z] })]));
  const legs = (c, x, z, k) => [[-x, -z], [x, -z], [-x, z], [x, z]].map(([a, b]) => box(0.26, k, 0.26, c, a, k / 2, b));
  const cow = merge([box(1.3, 1.2, 2.4, '#b5673c', 0, 1.55, 0), box(1.34, 0.7, 0.8, '#fff6ea', 0, 1.75, 0.5), box(0.8, 0.8, 1, '#b5673c', 0, 2.25, 1.55), box(0.5, 0.84, 0.3, '#fff6ea', 0, 2.24, 1.95), box(0.84, 0.36, 0.42, '#ffb3a8', 0, 2, 2), cone(0.1, 0.45, '#fff3d6', 0.36, 2.8, 1.4, 5), cone(0.1, 0.45, '#fff3d6', -0.36, 2.8, 1.4, 5), box(0.95, 0.2, 0.3, '#e8364a', 0, 1.9, 1.3), cyl(0.16, 0.3, 0.42, '#ffd21f', 0, 1.5, 1.5, 7), ...legs('#8a4c2c', 0.45, 0.85, 1)]);
  const ibex = merge([box(0.9, 0.95, 1.9, '#8f7460', 0, 1.5, 0), box(0.5, 0.9, 0.5, '#8f7460', 0, 2, 0.95, [0.4, 0, 0]), box(0.46, 0.5, 0.9, '#a58a74', 0, 2.5, 1.35), box(0.2, 0.5, 0.2, '#5e4a3e', 0, 2.05, 1.5), ...[-0.2, 0.2].flatMap((x) => [box(0.14, 0.9, 0.16, '#5e4a3e', x, 3.05, 1, [-0.35, 0, 0]), box(0.13, 0.8, 0.14, '#5e4a3e', x, 3.45, 0.55, [-1.1, 0, 0])]), ...legs('#6a5446', 0.3, 0.7, 1.05)]);
  const man = merge([ball(1, '#ffffff', 0, 0.8, 0, [1, 0.9, 1], 9), ball(0.72, '#ffffff', 0, 2.05, 0, [1, 1, 1], 9), ball(0.5, '#ffffff', 0, 3, 0, [1, 1, 1], 9), cone(0.12, 0.7, '#ff8a2a', 0, 3, 0.75, 6, [Math.PI / 2, 0, 0]), box(0.12, 0.12, 0.1, '#2b1b3f', 0.18, 3.18, 0.44), box(0.12, 0.12, 0.1, '#2b1b3f', -0.18, 3.18, 0.44), cyl(0.56, 0.56, 0.22, '#e8364a', 0, 2.62, 0, 9), box(0.24, 0.9, 0.12, '#e8364a', 0.3, 2.2, 0.62), cyl(0.36, 0.4, 0.6, '#2b1b3f', 0, 3.6, 0, 9), cyl(0.62, 0.62, 0.08, '#2b1b3f', 0, 3.34, 0, 9), beam([0.6, 2.1, 0], [1.6, 2.9, 0.2], 0.1, '#6b4423'), beam([-0.6, 2.1, 0], [-1.6, 2.5, 0.2], 0.1, '#6b4423')]);
  const nod = swayToon(time, 0.016), wind = swayToon(time, 0.003);
  for (const [k, geo, mat, cell, far] of [['pine', pine, wind, 260, 0], ['white', white, wind, 260, 0], ['rock', rock, toon(), 300, 260], ['flower', flower, swayToon(time, 0.06), 90, 50], ['cow', cow, nod, 170, 170], ['ibex', ibex, nod, 260, 170], ['man', man, toon(), 300, 200]]) if (spots[k].length) group.add(scatter(geo, spots[k], mat, cell, far));

  // --- il borgo: chiesa col campanile a punta e baite attorno alla piazza ---
  const home = (x, z, a, k = 1, o = {}) => { const w = 6.4 + rng() * 1.6, y = ground(x, z) + 0.2; solid.push(...placed(chalet(rng, { w, ...o }), x, y, z, a, k)); if (rng() < 0.7) smoke.push(chimney(w, x, y, z, a, k)); };
  for (const [x, z, a] of [[22, 12, 0.3], [34, 16, 0.1], [48, 15, -0.2], [60, 8, -0.5], [18, -2, 0.9], [57, -7, -0.9], [28, -14, 0.4], [44, -17, 0], [12, 14, 0.6], [70, 18, -0.4]]) if (track.wallDist(x, z) > 6) home(x, z, a);
  { // la chiesa guarda la partenza
    const x = 39, z = -2, y = ground(x, z), w = '#fff1dc', st = '#cbbfb2', roof = '#7f7787';
    solid.push(...placed([box(7.6, 9, 12, w, 0, 3.4, -5), part(new THREE.CylinderGeometry(0.02, 5.6, 4, 4, 1), roof, { p: [0, 9.8, -5], r: [0, Math.PI / 4, 0], s: [1.08, 1, 1.7] }), box(8, 2, 12.4, st, 0, 0, -5), box(1.9, 3.2, 0.4, '#8c5030', 0, 2, 1.1), cyl(0.9, 0.9, 0.4, '#5d86b8', 0, 6, 1.05, 12, [Math.PI / 2, 0, 0]),
      box(4.4, 20, 4.4, w, 6.6, 8.6, -3), box(5, 0.6, 5, st, 6.6, 13, -3), box(5, 0.6, 5, st, 6.6, 18.6, -3), ...[0, Math.PI / 2].map((r) => box(1.5, 2.6, 4.7, '#4a4560', 6.6, 16, -3, [0, r, 0])), part(new THREE.ConeGeometry(3.7, 10, 4), roof, { p: [6.6, 23.8, -3], r: [0, Math.PI / 4, 0] }), box(0.25, 2.2, 0.25, '#ffd21f', 6.6, 29.6, -3), box(1.2, 0.25, 0.25, '#ffd21f', 6.6, 29.9, -3)], x, y, z, 0.2));
  }
  for (const [x, z, a] of [[66, 84, -1.9], [28, 80, 2.6], [68, 100, -1.6], [2, 92, 1.8], [-6, 104, 1.6]]) if (free(x, z, 6)) home(x, z, a);
  // baite sparse sui prati, dove il pendio lo permette
  for (const [s, sd, d] of [[660, 1, 13], [700, -1, 14], [745, 1, 13], [575, -1, 14], [610, 1, 14], [1235, -1, 13], [1265, 1, 14], [1050, 1, 14], [905, -1, 13], [1130, 1, 14]]) {
    const p = outside(track, s, sd, d);
    if (free(p.x, p.z, 8) && slope(p.x, p.z) < 0.85) home(p.x, p.z, p.face, 1, { snow: p.y > 95 });
  }
  // --- il laghetto ---
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2).scale(LAKE.rx + 4, 1, LAKE.rz + 5), waterMaterial(time, { base: '#2f9fc8', light: '#8ae6e6', scale: 2.4 }));
  lake.position.set(LAKE.x, LAKE.y, LAKE.z);
  group.add(lake);
  solid.push(...placed([box(3, 0.3, 9, '#a8683a', 0, 0.6, 0), ...[-3.5, 3.5].flatMap((z) => [-1.2, 1.2].map((x) => cyl(0.18, 0.18, 2.4, '#8c5530', x, 0, z, 6)))], LAKE.x - 15, LAKE.y, LAKE.z, Math.PI / 2 - 0.2));
  const boat = new THREE.Mesh(merge([ball(1.2, '#e8364a', 0, 0.2, 0, [0.7, 0.5, 1.7]), box(1.3, 0.12, 0.5, '#fff6ea', 0, 0.7, 0), cyl(0.3, 0.42, 0.9, '#3fa9f5', 0, 1.2, 0, 6), ico(0.34, '#ffd9b8', 0, 1.9, 0, [1, 1, 1], 0), cyl(0.55, 0.55, 0.08, '#f0c552', 0, 2.1, 0, 8)]), toon());
  group.add(boat);

  // --- cascate ---
  const falls = [[[[236, -8], [206, -4], [182, 6], [170, 26]], 5], [[[24, -136], [24, -104]], 6.5], [[[-34, -134], [-32, -104]], 4.5], [[[84, -136], [82, -106]], 4], [[[-250, -34], [-228, -28], [-212, -20]], 5.5]];
  for (const [path, w] of falls) group.add(cascade(ground, path, w, time, base - 5, mist));

  // --- rifugio in vetta ---
  { const x = 324, z = 12, y = ground(x, z), a = -Math.PI / 2; home(x, z, a, 1.45, { snow: true });
    hang(group, 'Rifugio', 7.5, 1.7, x - 8.6, y + 3.2, z, Math.PI / 2, { bg: '#8c5030', fg: '#fff3d6', edge: '#fff3d6' });
    solid.push(...placed([cyl(0.14, 0.2, 13, '#cfd6ea', 0, 6, 0, 6), ball(0.4, '#ffd21f', 0, 12.6, 0)], x - 6, ground(x - 6, z + 13), z + 13, 0));
    cloth.flag(x - 6, ground(x - 6, z + 13) + 9.4, z + 13, Math.PI, 5, 3, AOSTA);
    const poles = [[314, -6], [330, -6], [316, 30], [338, 24]].map(([X, Z]) => { const Y = ground(X, Z); solid.push(cyl(0.12, 0.16, 8, '#8c5530', X, Y + 3, Z, 5)); return [X, Y + 6.8, Z]; }), roof = [x, y + 13.5, z];
    for (const p of poles) cloth.bunting(roof, p, ['#3fa9f5', '#ffffff', '#ff5a4e', '#4cc26a', '#ffd21f'], 16, 1.2, 0.9); // bandierine di preghiera
    const X = 312, Z = 64, Y = ground(X, Z); // croce di vetta
    solid.push(...placed([box(0.6, 10, 0.6, '#8c5530', 0, 4.6, 0), box(5, 0.6, 0.6, '#8c5530', 0, 7, 0), ico(2.4, C.rockC, 0, 0, 0, [1.3, 0.6, 1.2], 0)], X, Y, Z, -1));
  }

  // --- pubblico, tribuna, festoni e portale ---
  const crowd = [], hats = [], wood = ['#a8683a', '#8c5530', '#e8364a', '#fff3d6', '#6b4423'];
  grandstand(track, { from: L - 46, to: L - 10, side: 1, rows: 5, paint: wood, base: (p) => Math.max(p.y, ground(p.x, p.z)) - 0.3, drop: 9 }, { solid, crowd, rng, colors: SHIRTS });
  const line = [];
  for (const [a, b, sd] of [[2, 34, 1], [8, 44, -1], [62, 96, -1], [322, 352, -1], [372, 404, 1], [448, 480, -1], [520, 548, 1], [566, 604, -1], [624, 664, 1], [690, 730, -1], [742, 776, 1], [900, 926, 1], [986, 1040, 1], [1064, 1100, 1], [1204, 1236, -1], [1240, 1262, 1]]) lineUp(track, a, b, sd, { rng, colors: SHIRTS, rows: 2, density: 0.78, d: 1.6 }, line);
  for (const q of line) { const y = ground(q[0], q[2]); if (Math.abs(y - q[1]) < 1.7) { q[1] = y - 0.05; (rng() < 0.5 ? crowd : hats).push(q); } }
  group.add(scatter(person(), crowd, hopToon(time), 160, 200), scatter(person('#e8364a'), hats, hopToon(time, 0.35, 4.4), 160, 200));
  for (const s of [L - 30, 24, 344, 460, 640, 716, 930, 1226]) {
    const A = outside(track, s, -1, 0.7), B = outside(track, s, 1, 0.7);
    if (track.wallDist(A.x, A.z) < 0.2 || track.wallDist(B.x, B.z) < 0.2) continue;
    for (const q of [A, B]) solid.push(cyl(0.16, 0.24, 14, '#8c5530', q.x, q.y + 2, q.z, 6), ball(0.34, '#ffd21f', q.x, q.y + 9.1, q.z));
    cloth.bunting([A.x, A.y + 8.8, A.z], [B.x, B.y + 8.8, B.z], s < 400 && s > 300 ? ['#3fa9f5', '#ffffff', '#ff5a4e', '#4cc26a', '#ffd21f'] : ['#2b1b3f', '#e8364a', '#ffffff'], 22, 1.8);
  }
  for (const [s, sd] of [[44, 1], [96, -1], [310, 1], [420, -1], [560, 1], [690, 1], [780, -1], [960, 1], [1050, 1], [1250, -1]]) {
    const p = outside(track, s, sd, 1.6);
    if (track.wallDist(p.x, p.z) < 1) continue;
    solid.push(cyl(0.13, 0.18, 16, '#e9edf6', p.x, p.y + 2, p.z, 6), ball(0.26, '#ffd21f', p.x, p.y + 10.1, p.z));
    cloth.flag(p.x, p.y + 7, p.z, p.a + Math.PI, 4.4, 2.8, AOSTA);
  }
  // paline da neve lungo la discesa in quota
  for (let s = 296; s < 560; s += 11) for (const sd of [-1, 1]) {
    const p = outside(track, s, sd, 0.5);
    if (track.wallDist(p.x, p.z) < 0.1 || p.y < 100) continue;
    for (let k = 0; k < 5; k++) solid.push(cyl(0.09, 0.09, 0.7, k & 1 ? '#ffd21f' : '#e8364a', p.x, p.y + k * 0.7, p.z, 5));
  }
  { // il portale: due pilastri di pietra, trave di legno e tetto da baita
    const o = track.at(0), M = new THREE.Matrix4().makeRotationY(o.a).setPosition(o.x, o.y, o.z), hw = wall + 1.9, a = 0.2, half = hw + 2.4, RL = half / Math.cos(a);
    solid.push(...[
      ...[-hw, hw].flatMap((x) => [box(2.6, 10, 2.6, '#cbbfb2', x, 0.6, 0), box(3, 0.6, 3, '#9b8b80', x, 5.6, 0), box(1.5, 6, 1.5, C.wood, x, 8, 0), beam([x, 6.4, 0], [x - Math.sign(x) * 3.6, 10, 0], 0.6, C.woodB), box(3, 0.7, 1, C.wood, x, 1.4, -1.9), ...[-1, 0, 1].map((k) => ico(0.55, ['#ff4d6d', '#ffd21f', '#ff8ab0'][k + 1], x + k, 1.95, -1.9, [1, 0.8, 1], 0))]),
      box(hw * 2 + 3, 0.9, 1.3, C.wood, 0, 10.4, 0), box(hw * 2, 0.5, 1, C.woodB, 0, 13.6, 0),
      ...[-1, 1].map((s) => box(RL, 0.5, 5, '#7f7787', s * (half / 2), 14.4 + (half / 2) * Math.tan(a), 0, [0, 0, -s * a])), ...[-1, 1].map((s) => box(RL, 0.3, 5.3, C.snow, s * (half / 2), 14.75 + (half / 2) * Math.tan(a), 0, [0, 0, -s * a])),
      ...Array.from({ length: 28 }, (_, k) => [0, 1].map((r) => box(1, 0.5, 0.3, (r + k) & 1 ? C.dark : C.line, -13.5 + k, 10.2 + r * 0.5, -0.7))).flat(),
    ].map((g) => g.applyMatrix4(M)));
    hang(group, 'Picco di La Thuile', 19, 2.3, o.x - Math.sin(o.a) * 0.2, o.y + 12.3, o.z - Math.cos(o.a) * 0.2, o.a, { bg: '#8c5030', fg: '#fff3d6', edge: '#fff3d6', both: true });
  }
  // cataste di legna e cartelli gialli dei sentieri
  for (const [s, sd] of [[52, -1], [590, 1], [675, -1], [752, 1], [1042, 1], [1218, -1], [1280, 1]]) {
    const p = outside(track, s, sd, 2.6);
    if (!free(p.x, p.z, 1.8) || Math.abs(ground(p.x, p.z) - p.y) > 3) continue;
    const y = ground(p.x, p.z);
    solid.push(...placed(Array.from({ length: 9 }, (_, i) => { const r = i < 4 ? 0 : i < 7 ? 1 : 2; return cyl(0.42, 0.42, 3.4, i & 1 ? '#b5774a' : '#9a5f39', 0, 0.4 + r * 0.72, (i < 4 ? i : i < 7 ? i - 3.5 : i - 6) * 0.84 - 1.26, 7, [0, 0, Math.PI / 2]); }), p.x, y, p.z, p.face + Math.PI / 2));
    const q = outside(track, s + 6, sd, 1.4), Y = ground(q.x, q.z);
    if (track.wallDist(q.x, q.z) > 0.8) solid.push(...placed([cyl(0.12, 0.14, 3.6, '#8c5530', 0, 1.6, 0, 5), box(2, 0.42, 0.12, '#ffd21f', 0.5, 3, 0, [0, 0.3, 0]), box(1.8, 0.42, 0.12, '#ffd21f', -0.4, 2.45, 0, [0, -0.4, 0]), box(0.3, 0.42, 0.14, '#e8364a', 1.35, 3, -0.2, [0, 0.3, 0])], q.x, Y, q.z, q.face));
  }

  const cable = cableCar(ground, solid);
  group.add(toonMesh(solid), cloth.mesh(clothMaterial(time)), arrowBoards(track, bends(track), { bg: '#e8364a', fg: '#fff6ea' }));
  group.add(risers(time, smoke, { mat: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }) }));
  group.add(risers(time, mist, { mat: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false }), key: 'mist' }));
  if (track.cannon) { // sbuffi dalla bocca del cannone
    const o = track.at(track.cannon.from + 1), y = track.heightAt(track.cannon.from - 0.5);
    group.add(risers(time, [0, 1, 2, 3, 4].map((i) => ({ x: o.x + Math.sin(i * 1.26) * 8.6, y: y - 0.4, z: o.z + Math.cos(i * 1.26) * 8.6, h: 7, size: 1.3, n: 3, speed: 0.4, off: i * 0.2, drift: [0.6, 0, 0.6] })), { mat: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), key: 'puff' }));
  }
  group.add(drift(time, { n: 620, size: 0.2, area: [80, 40, 80], colors: ['#ffffff', '#eaf2ff'], fall: 2.2, wind: [2.6, 1], minY: 92, seed: 6 }));
  group.add(drift(time, { n: 110, size: 0.1, area: [60, 22, 60], colors: ['#fff6cf', '#ffffff'], fall: 0.2, wind: [1.2, 0.6], maxY: 84 }));
  alive(group, time, [
    clouds, cloudSea(track, cx, cz, base), cable, paragliders(),
    (t) => { const a = t * 0.11; boat.position.set(LAKE.x + Math.sin(a) * 9, LAKE.y + Math.sin(t * 1.3) * 0.08, LAKE.z + Math.cos(a) * 5); boat.rotation.y = a + Math.PI / 2; },
    hotAirBalloons([[-60, 112, 190, '#ff5a4e', '#fff6e4', 1.7], [150, 158, 210, '#ffd21f', '#ff8a2a', 1.6], [-300, 96, -130, '#4cc26a', '#fff6e4', 1.8], [120, 176, -230, '#8f6be0', '#ffd21f', 1.7], [420, 190, -60, '#3fa9f5', '#fff6e4', 1.7], [-250, 66, 160, '#ff8ab0', '#fff6e4', 1.4]]),
    birds(time, { n: 3, x: 40, y: 76, z: 6, R: 46, size: 2.8, color: '#5a4038', tip: '#2b1b3f', flap: 2.2, speed: 0.2 }), birds(time, { n: 3, x: 280, y: 172, z: 0, R: 60, size: 2.8, color: '#5a4038', tip: '#2b1b3f', flap: 2.2, speed: -0.18, seed: 9 }),
    birds(time, { n: 12, x: -120, y: 74, z: 0, R: 70, size: 1.2, color: '#3b3550', tip: '#ffd21f', speed: 0.16, seed: 4 }),
  ]);
  return group;
}
