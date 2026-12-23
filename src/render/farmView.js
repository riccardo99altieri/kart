import * as THREE from 'three';
import { wallLoops } from './trackView.js';
import { areaBand } from '../sim/track.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import {
  alive, arrowBoards, ball, beam, birds, bobToon, box, Cloth, clothMaterial, cone, cyl, drift, ease, flatMesh, grandstand, hang, hopToon,
  hotAirBalloons, ico, lineUp, outside, person, placed, racingLine, risers, scatter, skyClouds, skyDiscs, skyDome, solidMesh, still, swayToon, TAU, toonMesh, waterMaterial,
} from './scenery.js';

// Tema "prato" (Grand'8): la sagra di paese, un mattino d'estate. Attorno all'otto ci sono campi di
// girasoli, lavanda e tulipani, mulini che girano, il trenino a vapore, la fattoria e le balle di fieno.
export const FARM_THEME = {
  road: '#6f6680', roadB: '#686079', rubber: '#5b5370',
  line: '#fff6de', kerbA: '#ff4d4d', kerbB: '#fff6de',
  verge: '#93d14c', vergeB: '#86c543',
  dirt: '#d39550', dirtB: '#c78945',
  meadow: ['#74c04a', '#6bb644', '#7dc852'],
  stone: ['#d9c7a8', '#c9b592', '#e3d4b8'], stoneDark: '#8f7b63',
  wood: '#b5774a', woodB: '#a3683f', woodDark: '#6f4430', plankRed: '#e2574c', cream: '#fff6e4',
  hay: '#f0c552', hayB: '#dfae3c', gold: '#ffd21f', dark: '#2b1b3f', red: '#d9463e',
  sky: { top: '#2a86de', low: '#e6f3dc' },
  light: { sky: '#fff3da', ground: '#7d8a4c', hemi: 1.7, sun: '#ffe9b8', power: 2.4, pos: [-60, 62, -48] },
  fog: [190, 760],
  far: 1200,
};
const C = FARM_THEME;
const SHIRTS = ['#ff5a4e', '#ffd21f', '#3fa9f5', '#ffffff', '#ff8a2a', '#8f6be0', '#4cc26a'];
const SUN = new THREE.Vector3(-0.62, 0.42, -0.66).normalize();
const POND = { x: 6, z: -118, rx: 23, rz: 13 };
const RAILWAY = { x: -4, z: 8, rx: 158, rz: 252, y: 1.5 };

/** Colture: due colori a filari. Le celle di campagna ne prendono una ciascuna. */
const CROPS = [
  ['#f2c94c', '#e5b83c', 'grano'], ['#9a7be0', '#7fb84a', 'lavanda'], ['#5fae3f', '#4f9d37', 'girasoli'], ['#ff6f91', '#6bb644', 'tulipani'],
  ['#8fce55', '#80c14a', ''], ['#c08a55', '#ad7846', ''], ['#f0d469', '#e4c456', 'grano'], ['#6dbb48', '#61ae40', ''], ['#ffb13d', '#6bb644', 'tulipani'], ['#a9d95f', '#9ccd54', ''],
];

function makeLand(track) {
  const noise = (x, z) => Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.018 - 0.6) + 0.5 * Math.sin(x * 0.047 - z * 0.039);
  const { x0, z0, w, h } = track.grid, cx = x0 + w / 2, cz = z0 + h / 2;
  const rail = (x, z) => { const r = Math.hypot((x - RAILWAY.x) / RAILWAY.rx, (z - RAILWAY.z) / RAILWAY.rz); return Math.abs(r - 1) * 200; };
  const height = (x, z) => {
    const wd = track.wallDist(x, z), far = Math.hypot((x - cx) / 1.0, (z - cz) / 1.5);
    let y = ease((wd - 15) / 60) * (3.4 + 3 * noise(x, z)) + ease((far - 185) / 190) * (34 + 20 * noise(x * 0.6, z * 0.6));
    const k = 1 - ease((rail(x, z) - 5) / 16);
    y = y * (1 - k) + (RAILWAY.y - 0.5) * k;
    const p = Math.hypot((x - POND.x) / (POND.rx + 5), (z - POND.z) / (POND.rz + 5));
    return p < 1 ? -1.6 * ease((1 - p) * 3) : y;
  };
  const crop = (x, z) => {
    const u = x + 14 * Math.sin(z * 0.017), v = z + 12 * Math.sin(x * 0.02 + 1), i = Math.floor(u / 52), j = Math.floor(v / 44);
    const q = Math.abs((i * 7 + j * 13 + i * j * 3) % CROPS.length), edge = Math.min(((u % 52) + 52) % 52, ((v % 44) + 44) % 44);
    return { kind: CROPS[q], edge, along: (i + j) & 1 ? u : v };
  };
  return { height, crop, rail };
}

/** Prati vicino alla pista, poi campi coltivati a filari fin sulle colline. */
function ground(track, land) {
  const paint = new FlatPaint(), { x0, z0, w, h } = track.grid, T = 7, M = 420;
  const W = Math.ceil((w + 2 * M) / T), D = Math.ceil((h + 2 * M) / T), ax = x0 - M, az = z0 - M, ys = [];
  for (let j = 0; j <= D; j++) for (let i = 0; i <= W; i++) ys.push(land.height(ax + i * T, az + j * T));
  const rng = makeRng(4);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const x = ax + i * T, z = az + j * T, mx = x + T / 2, mz = z + T / 2, r = rng(), q = j * (W + 1) + i;
    const wd = track.wallDist(mx, mz);
    let col;
    if (wd < 13 || land.rail(mx, mz) < 5) col = C.meadow[Math.floor(r * 3)];
    else {
      const { kind, edge, along } = land.crop(mx, mz);
      col = edge < 5 ? C.meadow[Math.floor(r * 3)] : kind[Math.floor(along / 7) & 1];
    }
    paint.quad([x, ys[q], z], [x, ys[q + W + 1], z + T], [x + T, ys[q + W + 2], z + T], [x + T, ys[q + 1], z], col);
  }
  const m = flatMesh(paint, 0);
  // il pendio in ombra: il prato piatto resta com'è, le colline prendono volume
  m.geometry.computeVertexNormals();
  const N = m.geometry.attributes.normal, K = m.geometry.attributes.color;
  for (let i = 0; i < N.count; i++) {
    const s = Math.sign(N.getY(i)) || 1, l = 0.84 + 0.3 * (N.getX(i) * s * SUN.x + N.getY(i) * s * SUN.y + N.getZ(i) * s * SUN.z) + 0.04;
    K.setXYZ(i, K.getX(i) * l, K.getY(i) * l, K.getZ(i) * l);
  }
  return m;
}

/** Asfalto gommato, cordoli, banchine, sterrato della scorciatoia e segnaletica. */
function roads(track) {
  const { pts, n, road, wall } = track;
  const grass = new FlatPaint(), dirt = new FlatPaint(), tar = new FlatPaint(), mark = new FlatPaint();
  const v = (o, l, dy = 0) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
  const strip = (paint, p, q, l0, l1, color, m0 = l0, m1 = l1) => paint.quad(v(p, l0), v(q, m0), v(q, m1), v(p, l1), color);
  for (const a of track.def.areas ?? []) {
    if (a.poly) {
      const cx = a.poly.reduce((s, p) => s + p.x, 0) / a.poly.length, cz = a.poly.reduce((s, p) => s + p.z, 0) / a.poly.length;
      a.poly.forEach((p, i) => { const q = a.poly[(i + 1) % a.poly.length]; grass.quad([cx, 0, cz], [p.x, 0, p.z], [q.x, 0, q.z], [cx, 0, cz], i & 1 ? C.verge : C.vergeB); });
    } else if (a.from !== undefined && !a.road) {
      for (let t = a.from; t < a.to; t += 4) {
        const t1 = Math.min(t + 4, a.to), p = track.at(t), q = track.at(t1), b0 = areaBand(a, t), b1 = areaBand(a, t1);
        strip(grass, p, q, b0.lo, b0.hi + 1, Math.round(t / 4) & 1 ? C.verge : C.vergeB, b1.lo, b1.hi + 1);
      }
    }
  }
  const line = racingLine(track, 4);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], alt = (i >> 2) & 1, j = (i + 1) % n;
    strip(grass, p, q, -wall - 0.6, wall + 0.6, alt ? C.verge : C.vergeB);
    strip(tar, p, q, -road, road, alt ? C.road : C.roadB);
    if (i > 1 && i < n - 2) for (const o of [-1.2, 1.2]) strip(mark, p, q, line[i] + o - 0.45, line[i] + o + 0.45, C.rubber, line[j] + o - 0.45, line[j] + o + 0.45);
    const bend = p.k !== 0, edge = bend ? (i & 1 ? C.kerbA : C.kerbB) : C.line, wide = bend ? 1.05 : 0.38;
    strip(mark, p, q, -road, -road + wide, edge);
    strip(mark, p, q, road - wide, road, edge);
    if (i % 5 < 2) strip(mark, p, q, -0.15, 0.15, C.line);
  }
  const c = track.cut.pts, half = track.cutHalf;
  for (let i = 0; i + 1 < c.length; i++) {
    strip(dirt, c[i], c[i + 1], -half - 0.5, half + 0.5, (i >> 1) & 1 ? C.dirt : C.dirtB);
    for (const l of [-1.5, 1.5]) strip(dirt, c[i], c[i + 1], l - 0.4, l + 0.4, '#b27638'); // solchi del trattore
  }
  for (const z of track.tricks) {
    const w = road * 0.68, A = (s, l) => { const p = track.at(s, l); return [p.x, p.y + 0.02, p.z]; };
    [z.from - 0.5, z.from + 2, z.from + 4.5].forEach((s, k) => {
      const col = k % 2 ? '#ff7a1f' : C.gold;
      for (const sg of [-1, 1]) mark.quad(A(s, sg * w), A(s + 1.35, 0), A(s + 0.5, 0), A(s - 0.85, sg * w), col);
    });
  }
  for (let r = 0; r < 3; r++) for (let k = 0; k < 16; k++) strip(mark, track.at(r - 1.5), track.at(r - 0.5), -road + k, -road + k + 1, (r + k) & 1 ? C.dark : C.line);
  for (let k = 0; k < 8; k++) { // piazzole di partenza
    const s = -5 - k * 4, l = k % 2 ? 3 : -3, A = (o, q) => { const p = track.at(s + o, q); return [p.x, p.y + 0.02, p.z]; };
    mark.quad(A(0, l - 1.4), A(0.25, l - 1.4), A(0.25, l + 1.4), A(0, l + 1.4), C.line);
    for (const e of [-1.4, 1.15]) mark.quad(A(-1.3, l + e), A(0, l + e), A(0, l + e + 0.25), A(-1.3, l + e + 0.25), C.line);
  }
  return [flatMesh(grass, 1), flatMesh(dirt, 2), flatMesh(tar, 3), flatMesh(mark, 4)];
}

/** Il muro è una staccionata di assi; all'esterno delle curve strette diventa una fila di balle di fieno. */
function fences(track) {
  const paint = new FlatPaint(), bales = [], posts = [], H = 1.35, W = 0.3;
  const rng = makeRng(9);
  for (const loop of wallLoops(track)) {
    const pts = loop.filter((_, i) => i % 2 === 0).map(([x, z]) => {
      const k = track.wallNormal(x, z), q = track.locate(x, z, -1, false), cut = track.locateCut(x, z).dist < track.cutHalf + 2;
      const turn = track.turnAhead(track.wrapS(q.s - 14), 28);
      return { x, z, y: track.lowAt(x, z), ox: x - k.x * W, oz: z - k.z * W, nx: k.x, nz: k.z, hay: !cut && Math.abs(turn) > 0.55 && turn * q.lat < 0 };
    });
    let run = 0, next = 0, left = 0;
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], len = Math.hypot(b.x - a.x, b.z - a.z);
      run += len;
      const P = (o, u, y) => [u ? o.ox : o.x, o.y + y, u ? o.oz : o.z];
      if (a.hay && b.hay) {
        // una balla ogni due metri, col muso a filo del muro
        left -= len;
        if (left <= 0) { left += 2.1; bales.push([a.x - a.nx * 0.62, a.y, a.z - a.nz * 0.62, 1, Math.atan2(a.nx, a.nz) + (rng() - 0.5) * 0.12, rng() < 0.5 ? '#ffffff' : '#f3e3c8']); }
      } else {
        left = 0;
        const col = Math.floor(run / 5) & 1 ? C.plankRed : C.cream;
        for (const [y0, y1] of [[0.12, 0.62], [0.76, 1.28]]) {
          paint.quad(P(a, 0, y0), P(a, 0, y1), P(b, 0, y1), P(b, 0, y0), col);
          paint.quad(P(a, 0, y1), P(a, 1, y1), P(b, 1, y1), P(b, 0, y1), C.cream);
          paint.quad(P(a, 1, y1), P(a, 1, y0), P(b, 1, y0), P(b, 1, y1), C.woodB);
        }
        if (run > next) { next = run + 2.5; posts.push([a.ox - a.nx * 0.12, a.y, a.oz - a.nz * 0.12, 1, Math.atan2(a.nx, a.nz)]); }
      }
      // rilevato: muro di pietre a corsi sfalsati
      if (a.y > 0.3 || b.y > 0.3) {
        const top = Math.max(a.y, b.y), rows = Math.ceil(top / 1.1);
        for (let r = 0; r < rows; r++) {
          const y = (o, k) => Math.min(o.y, (top * k) / rows);
          paint.quad([a.x, y(a, r), a.z], [a.x, y(a, r + 1), a.z], [b.x, y(b, r + 1), b.z], [b.x, y(b, r), b.z], C.stone[(Math.floor(run / 3 + (r & 1) * 0.5) + r * 2) % 3]);
        }
      }
    });
  }
  const bale = merge([box(2.05, 0.72, 1.2, C.hay, 0, 0.36, 0), box(1.98, 0.68, 1.14, C.hayB, 0, 1.06, 0), box(0.1, 1.42, 1.24, C.woodDark, -0.55, 0.7, 0), box(0.1, 1.42, 1.24, C.woodDark, 0.55, 0.7, 0)]);
  const post = merge([box(0.28, 1.5, 0.28, C.wood, 0, 0.75, 0), part(new THREE.ConeGeometry(0.24, 0.24, 4), C.woodDark, { p: [0, 1.62, 0], r: [0, Math.PI / 4, 0] })]);
  return [solidMesh(paint), scatter(bale, bales, toon(), 150, 220), scatter(post, posts, toon(), 150, 120)];
}

/** Il ponte e il sottopasso: volta di pietra, lanterne accese, cassette di gerani. */
function bridge(track, cloth, group) {
  const { pts, n, wall } = track, paint = new FlatPaint(), solid = [], glow = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    if (p.y < 1.5 || q.y < 1.5 || track.lowAt(p.x, p.z) > p.y - 1.5) continue;
    const v = (o, l, dy) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
    paint.quad(v(p, -wall, -1.1), v(q, -wall, -1.1), v(q, wall, -1.1), v(p, wall, -1.1), i & 1 ? '#8a6a52' : '#7c5e49');
    for (const s of [-1, 1]) paint.quad(v(p, s * wall, -1.1), v(q, s * wall, -1.1), v(q, s * wall, 0), v(p, s * wall, 0), C.stone[i % 3]);
  }
  for (const b of track.barriers) {
    const dx = b.b.x - b.a.x, dz = b.b.z - b.a.z, len = Math.hypot(dx, dz), a = Math.atan2(dx, dz), base = b.y0 ?? 0, count = Math.round(len / 2.4), low = base < 1;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, x = b.a.x + dx * t, z = b.a.z + dz * t, L = len / count;
      const mouth = low && (i === 0 || i === count - 1);
      for (let r = 0, R = low ? 4 : 1; r < R; r++) solid.push(box(b.r * 2, b.h / R, L - 0.03, mouth ? (r & 1 ? C.dark : C.gold) : C.stone[(i + r * 2) % 3], x, base + (b.h * (r + 0.5)) / R, z, [0, a, 0]));
      if (low && i % 3 === 1) { // lanterna, sul lato della strada
        const m = track.at(track.locate(x, z, -1, false, 0).s), k = 1 / Math.hypot(m.x - x, m.z - z), ux = (m.x - x) * k, uz = (m.z - z) * k;
        solid.push(box(0.62, 0.16, 0.62, C.woodDark, x + ux * 1.0, 4.36, z + uz * 1.0), box(0.5, 0.12, 0.5, C.woodDark, x + ux * 1.0, 3.7, z + uz * 1.0), beam([x, 4.9, z], [x + ux, 4.4, z + uz], 0.12, C.woodDark));
        glow.push(box(0.36, 0.55, 0.36, '#ffd67a', x + ux * 1.0, 4, z + uz * 1.0));
      }
      if (!low) {
        solid.push(box(b.r * 2 + 0.25, 0.22, L, C.stone[2], x, base + b.h, z, [0, a, 0]));
        if (i % 2) solid.push(box(0.9, 0.4, 1.5, C.wood, x, base + b.h + 0.3, z, [0, a, 0]), ...[-0.5, 0, 0.5].map((k) => ico(0.36, ['#ff4d6d', '#ff8ab0', '#ffd21f'][(i + k * 2 + 3) % 3], x + Math.sin(a) * k, base + b.h + 0.7, z + Math.cos(a) * k, [1, 1, 1], 0)));
      }
    }
  }
  // portale di legno prima della galleria
  const s = 549, p = track.at(s), M = new THREE.Matrix4().makeRotationY(p.a).setPosition(p.x, p.y, p.z), hw = wall + 0.9;
  solid.push(...[
    ...[-hw, hw].flatMap((x) => [box(0.9, 8, 0.9, C.wood, x, 4, 0), box(1.5, 0.5, 1.5, C.woodDark, x, 8, 0), ico(0.75, '#ff8a2a', x, 0.6, -1.1, [1, 0.8, 1]), ico(0.55, '#ff9d3c', x + 0.9, 0.45, -0.8, [1, 0.8, 1])]),
    box(hw * 2 + 1, 0.6, 0.7, C.wood, 0, 7.4, 0), box(12.8, 3.2, 0.35, C.woodDark, 0, 7.4, -0.5),
    beam([-hw, 5, 0], [-hw + 3, 7.3, 0], 0.4, C.woodB), beam([hw, 5, 0], [hw - 3, 7.3, 0], 0.4, C.woodB),
  ].map((g) => g.applyMatrix4(M)));
  hang(group, "Grand'8", 12, 2.5, p.x - Math.sin(p.a) * 0.62, 7.4, p.z - Math.cos(p.a) * 0.62, p.a, { bg: C.red, fg: C.cream, edge: C.gold });
  group.add(solidMesh(paint), toonMesh(solid), new THREE.Mesh(merge(glow), new THREE.MeshBasicMaterial({ vertexColors: true })));
}

/** Mulino a vento: torre, calotta e pale che girano (una mesh per tutte le pale). */
function windmills(list, land) {
  const group = new THREE.Group(), tower = [], sails = [];
  const blade = [];
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Matrix4().makeRotationZ((k * Math.PI) / 2);
    blade.push(...[box(0.35, 11, 0.35, C.woodDark, 0, 5.5, 0), box(2.2, 8.4, 0.12, C.cream, 1.1, 6.6, 0), ...[3, 5, 7, 9].map((y) => box(2.3, 0.16, 0.2, C.wood, 1.1, y + 0.6, 0))].map((g) => g.applyMatrix4(m)));
  }
  blade.push(cyl(0.8, 0.8, 1.2, C.gold, 0, 0, 0, 10, [Math.PI / 2, 0, 0]));
  const geo = merge(blade), mat = toon();
  for (const [x, z, a, k, roof] of list) {
    const y = land.height(x, z) - 0.4;
    tower.push(...placed([
      cyl(3.1, 4.6, 15, C.cream, 0, 7.5, 0, 10), cyl(4.6, 5, 2.4, C.stone[1], 0, 1.2, 0, 10), cyl(4.2, 4.2, 0.4, C.woodDark, 0, 6.6, 0, 10), cone(3.9, 4.4, roof, 0, 17.1, 0, 10),
      box(1.8, 3, 0.4, C.woodDark, 0, 2.6, 4.7), ...[[0, 9.6, 4], [1.8, 11.8, 2.9], [-2, 5, 3.9]].map(([p, q, r]) => box(1, 1.3, 0.4, '#5d86a8', p, q, r)), cyl(0.4, 0.4, 2.4, C.woodDark, 0, 14.4, 4, 8, [Math.PI / 2, 0, 0]),
    ], x, y, z, a, k));
    const s = new THREE.Mesh(geo, mat), h = new THREE.Group();
    h.position.set(x + Math.sin(a) * 5 * k, y + 14.4 * k, z + Math.cos(a) * 5 * k);
    h.rotation.y = a;
    h.scale.setScalar(k);
    h.add(s);
    group.add(h);
    sails.push(s);
  }
  group.add(toonMesh(tower));
  return { group, update: (t) => sails.forEach((s, i) => { s.rotation.z = t * (0.5 + (i % 3) * 0.12) + i; }) };
}

/** Il trenino a vapore gira attorno al circuito, col fumo che resta indietro. */
function steamTrain() {
  const group = new THREE.Group(), R = RAILWAY, N = 260, line = Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * TAU; return new THREE.Vector3(R.x + Math.sin(a) * R.rx, R.y, R.z + Math.cos(a) * R.rz); });
  const curve = new THREE.CatmullRomCurve3(line.slice(0, N), true), len = curve.getLength(), bed = new FlatPaint(), ties = [];
  for (let i = 0; i < N; i++) {
    const a = line[i], b = line[i + 1], ang = Math.atan2(b.x - a.x, b.z - a.z), nx = Math.cos(ang), nz = -Math.sin(ang);
    const q = (l0, l1, dy, col) => bed.quad([a.x + nx * l0, a.y + dy, a.z + nz * l0], [b.x + nx * l0, b.y + dy, b.z + nz * l0], [b.x + nx * l1, b.y + dy, b.z + nz * l1], [a.x + nx * l1, a.y + dy, a.z + nz * l1], col);
    q(-2.4, 2.4, -0.2, i & 1 ? '#a89a88' : '#9c8e7c');
    for (const l of [-1.1, 1.1]) q(l - 0.14, l + 0.14, 0.1, '#59607a');
    for (const f of [0, 0.5]) ties.push([a.x + (b.x - a.x) * f, a.y - 0.1, a.z + (b.z - a.z) * f, 1, ang]);
  }
  group.add(flatMesh(bed, 2), scatter(box(3.2, 0.18, 0.5, C.woodDark), ties, toon(), 160, 110));
  const wheels = (z) => [-1.3, 1.3].flatMap((x) => z.map((k) => cyl(0.62, 0.62, 0.3, '#3b3550', x, 0.62, k, 10, [0, 0, Math.PI / 2])));
  const engine = merge([
    cyl(1.15, 1.15, 5, C.red, 0, 2.1, 1.1, 12, [Math.PI / 2, 0, 0]), cyl(1.25, 1.25, 0.4, C.gold, 0, 2.1, 3.6, 12, [Math.PI / 2, 0, 0]), box(2.8, 0.5, 8, C.dark, 0, 1, 0), box(2.8, 3, 2.4, '#2f6fc0', 0, 2.7, -2.4), box(3.3, 0.3, 3, C.gold, 0, 4.35, -2.4),
    cyl(0.75, 0.35, 1.6, C.dark, 0, 3.8, 2.7, 10), cyl(0.5, 0.5, 0.7, C.gold, 0, 3.4, 0.9, 10), cone(1.3, 1.6, C.gold, 0, 0.8, 4.6, 4, [Math.PI / 2, Math.PI / 4, 0]), ball(0.35, '#fff3b0', 0, 2.6, 3.9), ...wheels([-2.6, -0.8, 1, 2.8]),
  ]);
  const wagon = (c, load) => merge([box(2.8, 0.4, 5.6, C.dark, 0, 1, 0), box(2.8, 1.4, 5.6, c, 0, 1.9, 0), box(3, 0.25, 5.8, C.cream, 0, 2.6, 0), ...load, ...wheels([-1.9, 1.9])]);
  const folk = (cols) => cols.map((c, i) => [cyl(0.3, 0.4, 0.9, c, (i & 1 ? 0.7 : -0.7), 3, -1.9 + i * 0.75, 6), ico(0.36, '#ffd9b8', (i & 1 ? 0.7 : -0.7), 3.7, -1.9 + i * 0.75, [1, 1, 1], 0)]).flat();
  const cars = [engine, wagon('#3fa66b', folk(SHIRTS.slice(0, 6))), wagon('#f0a03c', [ico(1.3, C.hay, 0, 2.9, -1.2), ico(1.4, C.hayB, 0.2, 3, 1)]), wagon('#8f6be0', folk(SHIRTS.slice(1, 7))), wagon(C.red, [...Array.from({ length: 9 }, (_, i) => ico(0.62, i & 1 ? '#ff8a2a' : '#ff9d3c', (i % 3) - 1, 2.8 + (i % 2) * 0.3, -1.9 + Math.floor(i / 3) * 1.8, [1, 0.8, 1], 0))])].map((g) => { const m = new THREE.Mesh(g, toon()); group.add(m); return m; });
  const PUFFS = 14, smoke = still(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' }), PUFFS));
  group.add(smoke);
  const O = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Matrix4();
  return {
    group,
    update(t) {
      const u = (t * 11) / len;
      cars.forEach((m, i) => {
        const w = (((u - (i * 6.9 + (i ? 1.2 : 0)) / len) % 1) + 1) % 1;
        curve.getPointAt(w, O); curve.getTangentAt(w, D);
        m.position.copy(O);
        m.rotation.y = Math.atan2(D.x, D.z);
      });
      for (let i = 0; i < PUFFS; i++) {
        const f = (i / PUFFS + t * 0.35) % 1, back = f * 32, w = ((((u - back / len + 2.6 / len) % 1) + 1) % 1), s = 0.5 + f * 2.6 * (1 - f * 0.55);
        curve.getPointAt(w, O);
        smoke.setMatrixAt(i, M.makeScale(s * (1 - f ** 6), s * (1 - f ** 6), s * (1 - f ** 6)).setPosition(O.x + f * 3, O.y + 5 + f * 9, O.z));
      }
      smoke.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Il laghetto con le anatre, in mezzo al giro di sopra. */
function pond(time) {
  const g = new THREE.Group(), geo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(POND.rx + 1.5, 1, POND.rz + 1.5);
  const m = new THREE.Mesh(geo, waterMaterial(time, { base: '#3f9fd6', light: '#86dcf0', scale: 3 }));
  m.position.set(POND.x, -0.55, POND.z);
  const rng = makeRng(3), stones = [], reeds = [], pads = [], ducks = [];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * TAU, k = 1.13 + rng() * 0.08, x = POND.x + Math.cos(a) * POND.rx * k, z = POND.z + Math.sin(a) * POND.rz * k;
    if (rng() < 0.6) stones.push([x, -0.2, z, 0.6 + rng() * 0.7, rng() * 6]);
    else reeds.push([x, -0.5, z, 0.8 + rng() * 0.6, rng() * 6]);
  }
  for (let i = 0; i < 9; i++) pads.push([POND.x + (rng() - 0.5) * 30, -0.5, POND.z + (rng() - 0.5) * 16, 0.8 + rng() * 0.7, rng() * 6]);
  for (let i = 0; i < 7; i++) ducks.push([POND.x - 10 + i * 2 + (i ? 1.4 : 0), -0.5, POND.z + 2 + Math.sin(i) * 1.4, i ? 0.6 : 1.15, Math.PI / -2, i ? '#ffe066' : '#ffffff']);
  const duck = merge([ico(0.75, '#ffffff', 0, 0.45, 0, [0.8, 0.7, 1.2]), ball(0.42, '#ffffff', 0, 1.25, 0.65), cone(0.2, 0.5, '#ff8a2a', 0, 1.2, 1.2, 6, [Math.PI / 2, 0, 0]), cone(0.3, 0.6, '#ffffff', 0, 0.75, -0.95, 5, [-0.9, 0, 0])]);
  g.add(m, scatter(ico(0.9, '#b5a893', 0, 0, 0, [1.2, 0.7, 1], 0), stones),
    scatter(merge([...[0, 0.35, -0.3].map((x, i) => cyl(0.05, 0.07, 2.6 + i * 0.4, '#5d9c3f', x, 1.2, x * 0.7, 4)), ...[0, 0.35, -0.3].map((x, i) => cyl(0.14, 0.14, 0.7, '#8a5638', x, 2.6 + i * 0.3, x * 0.7, 6))]), reeds, swayToon(time, 0.03)),
    scatter(merge([part(new THREE.CircleGeometry(0.9, 10, 0.4, 5.6).rotateX(-Math.PI / 2), '#4fae4c'), ico(0.28, '#ff9ac4', 0.2, 0.15, 0.1, [1, 0.8, 1], 0)]), pads, toon({ side: THREE.DoubleSide })), scatter(duck, ducks, bobToon(time, 0.1, 2)));
  return g;
}

/** La fattoria: stalla rossa, silo, casa col camino acceso, orto. */
function farmyard(x, z, a, land, smoke) {
  const y = land.height(x, z) - 0.3, parts = [], roof = new FlatPaint();
  const barn = [
    box(14, 8, 18, C.red, 0, 4, 0), box(14.3, 0.5, 18.3, C.cream, 0, 8, 0), box(5.4, 5.6, 0.4, C.cream, 0, 2.8, 9.1), box(4.8, 5.2, 0.5, '#a83229', 0, 2.6, 9.15), beam([-2.3, 0.2, 9.45], [2.3, 5, 9.45], 0.4, C.cream), beam([2.3, 0.2, 9.45], [-2.3, 5, 9.45], 0.4, C.cream), box(2.4, 2, 0.5, C.dark, 0, 9.6, 9),
    ...[-6, 0, 6].flatMap((k) => [-1, 1].map((s) => box(0.3, 1.8, 2, C.cream, s * 7.05, 4.6, k))),
    cyl(3, 3, 16, '#d5dae6', 12, 8, -3, 14), ball(3.05, '#9fb0c8', 12, 16, -3, [1, 0.8, 1], 14), ...[4, 8, 12].map((k) => cyl(3.1, 3.1, 0.4, '#9fb0c8', 12, k, -3, 14)),
    box(9, 6, 8, C.cream, -17, 3, 3), part(new THREE.ConeGeometry(7.6, 4.6, 4), '#c9583f', { p: [-17, 8.2, 3], r: [0, Math.PI / 4, 0] }), box(1.4, 3.6, 1.4, C.stone[1], -19.6, 9, 3), box(1.8, 3, 0.3, C.woodDark, -17, 1.5, 7.05),
    ...[-20, -14].map((k) => box(1.5, 1.5, 0.3, '#6fb4dc', k, 3.6, 7.05)), ...[-20, -14].map((k) => box(1.9, 0.5, 0.7, '#ff6f91', k, 2.6, 7.2)),
  ];
  // tetto spezzato della stalla
  const P = [[-7.6, 7.8], [-5, 11.6], [0, 13.6], [5, 11.6], [7.6, 7.8]], M = new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z), V = new THREE.Vector3(), w = (p, q, r) => V.set(p, q, r).applyMatrix4(M).toArray();
  for (let k = 0; k < 4; k++) for (let j = 0; j < 5; j++) roof.quad(w(P[k][0], P[k][1], -9.8 + j * 3.92), w(P[k][0], P[k][1], -5.88 + j * 3.92), w(P[k + 1][0], P[k + 1][1], -5.88 + j * 3.92), w(P[k + 1][0], P[k + 1][1], -9.8 + j * 3.92), (j + k) & 1 ? '#7d5a6e' : '#8b667b');
  for (const e of [-9, 9]) for (let k = 0; k < 4; k++) roof.quad(w(0, 8, e), w(P[k][0], P[k][1], e), w(P[k + 1][0], P[k + 1][1], e), w(0, 8, e), C.red);
  parts.push(...placed(barn, x, y, z, a));
  const c = w(-19.6, 10.8, 3);
  smoke.push({ x: c[0], y: c[1], z: c[2], h: 12, size: 1.5, drift: [4, 0, 2], n: 7, speed: 0.1 });
  return [toonMesh(parts), solidMesh(roof)];
}

/** Il borgo con la chiesa e la fiera: case pastello, campanile, bancarelle. */
function village(track, land, smoke) {
  const parts = [], rng = makeRng(21), tints = ['#ffd3a0', '#ffe3b8', '#ffb8a0', '#fff1dc', '#cfe6c0', '#bfe0ee'], roofs = ['#c9583f', '#d5694c', '#b84b3a'];
  const house = (x, z, a, w, h) => {
    if (track.wallDist(x, z) < w * 0.8 + 1.5) return;
    const y = land.height(x, z) - 0.4, t = tints[Math.floor(rng() * 6)], r = roofs[Math.floor(rng() * 3)];
    parts.push(...placed([box(w, h, w * 0.9, t, 0, h / 2, 0), part(new THREE.ConeGeometry(w * 0.86, w * 0.5, 4), r, { p: [0, h + w * 0.25, 0], r: [0, Math.PI / 4, 0] }), box(1.3, 2.4, 0.3, C.woodDark, 0, 1.2, w * 0.45), box(0.9, 2, 0.9, C.stone[1], w * 0.25, h + w * 0.4, 0),
      ...[-1, 1].flatMap((s) => [box(1.1, 1.3, w * 0.9 + 0.2, '#6b9cc0', s * w * 0.28, h * 0.66, 0), box(w + 0.2, 1.3, 1.1, '#6b9cc0', 0, h * 0.66, s * w * 0.22), box(1.5, 0.35, w * 0.9 + 0.6, ['#ff6f91', '#ffd21f'][s > 0 ? 0 : 1], s * w * 0.28, h * 0.66 - 0.85, 0)])], x, y, z, a));
    if (rng() < 0.4) smoke.push({ x: x + w * 0.2, y: y + h + w * 0.7, z, h: 9, size: 1, drift: [3, 0, 1.5], n: 5, speed: 0.12 });
  };
  for (const [x, z] of [[-66, -8], [-78, 6], [-92, -10], [-86, 26], [-104, 14], [-70, 38], [-106, 44], [-84, -34], [-108, -36], [-120, 2]]) house(x, z, rng() * 6, 6 + rng() * 2.4, 5 + rng() * 4);
  const cx = -90, cz = 6, y = land.height(cx, cz);
  parts.push(...placed([box(8, 8, 14, C.cream, 0, 4, 6), box(8.6, 0.5, 14.6, C.stone[1], 0, 8, 6), part(new THREE.CylinderGeometry(0.1, 5.9, 4.4, 4, 1), '#c9583f', { p: [0, 10.4, 6], r: [0, Math.PI / 4, 0], s: [1, 1, 1.7] }), box(4.6, 20, 4.6, C.cream, 0, 10, -3), box(5.4, 0.7, 5.4, C.stone[1], 0, 15, -3), box(5.4, 0.7, 5.4, C.stone[1], 0, 20, -3), part(new THREE.ConeGeometry(4, 8, 4), '#c9583f', { p: [0, 24.2, -3], r: [0, Math.PI / 4, 0] }), ball(0.6, C.gold, 0, 28.6, -3), cyl(1.5, 1.5, 4.8, C.dark, 0, 12.4, -3, 14, [Math.PI / 2, 0, 0]), cyl(1.3, 1.3, 5, C.cream, 0, 12.4, -3, 14, [Math.PI / 2, 0, 0]), box(0.2, 1.1, 5.1, C.dark, 0, 12.8, -3)], cx, y, cz, 1.1));
  return toonMesh(parts);
}

function props(track, land, time, cloth, group) {
  const rng = makeRng(77), { x0, z0, w, h } = track.grid;
  const spots = { oak: [], apple: [], poplar: [], bush: [], sun: [], lav: [], tulip: [], tuft: [], daisy: [], roll: [], cow: [], sheep: [], scare: [] };
  const busy = [[POND.x, POND.z, 31], [8, 126, 22], [-90, 6, 38], [66, -6, 24], [36, -138, 9], [-46, -118, 9]];
  const free = (x, z, r) => track.wallDist(x, z) > r && land.rail(x, z) > 5 + r && busy.every(([a, b, k]) => Math.hypot(a - x, b - z) > k + r * 0.4);
  for (let i = 0; i < 5200; i++) {
    const x = x0 - 90 + rng() * (w + 180), z = z0 - 90 + rng() * (h + 180), wd = track.wallDist(x, z);
    if (!free(x, z, 5.5)) continue;
    const { kind, edge } = land.crop(x, z), y = land.height(x, z) - 0.15, r = rng();
    if (wd > 13 && edge > 6 && kind[2]) continue; // qui ci sono le colture
    if (wd > 13 && edge > 6 && r < 0.75) { if (r < 0.03) spots.roll.push([x, y, z, 1, rng() * 6]); else if (r < 0.075) spots[r < 0.05 ? 'cow' : 'sheep'].push([x, y, z, 1, rng() * 6]); continue; }
    if (rng() < 0.62) continue;
    const s = 0.8 + rng() * 0.7;
    if (r < 0.42) spots.oak.push([x, y, z, s, rng() * 6, ['#ffffff', '#f2ffd0', '#fff0b8', '#e4ffe0'][Math.floor(rng() * 4)]]);
    else if (r < 0.62) spots.apple.push([x, y, z, s * 0.9, rng() * 6]);
    else if (r < 0.78) spots.poplar.push([x, y, z, s, rng() * 6]);
    else spots.bush.push([x, y, z, s, rng() * 6, ['#ffffff', '#ffe0ea', '#fff4b8'][Math.floor(rng() * 3)]]);
  }
  // colture a filari, solo dove dalla pista si vedono da vicino
  for (let x = x0 - 60; x < x0 + w + 60; x += 2.6) for (let z = z0 - 60; z < z0 + h + 60; z += 2.6) {
    const wd = track.wallDist(x, z);
    if (wd < 13.5 || wd > 62 || !free(x, z, 3)) continue;
    const { kind, edge } = land.crop(x, z);
    if (edge < 5.5 || !kind[2]) continue;
    const y = land.height(x, z) - 0.1, X = x + (rng() - 0.5) * 0.7, Z = z + (rng() - 0.5) * 0.7, k = 0.85 + rng() * 0.35;
    if (kind[2] === 'girasoli') { if (rng() < 0.8) spots.sun.push([X, y, Z, k, -2.35 + (rng() - 0.5) * 0.5]); }
    else if (kind[2] === 'lavanda') { if (rng() < 0.75) spots.lav.push([X, y, Z, k, rng() * 6]); }
    else if (kind[2] === 'tulipani') { if (rng() < 0.7) spots.tulip.push([X, y, Z, k, rng() * 6, ['#ff4d6d', '#ffb13d', '#ff8ab0', '#ffffff', '#c06be0'][Math.floor(z / 5.2 + 100) % 5]]); }
    else if (rng() < 0.42) spots.tuft.push([X, y, Z, k * 1.2, rng() * 6]);
  }
  // fiori di campo a ridosso del guardrail
  for (let s = 0; s < track.length; s += 1.5) for (const sd of [-1, 1]) {
    if (rng() < 0.35) continue;
    const p = outside(track, s, sd, 1.4 + rng() * 5);
    if (track.wallDist(p.x, p.z) < 1.1 || !busy.slice(1, 2).every(([a, b, k]) => Math.hypot(a - p.x, b - p.z) > k)) continue;
    spots.daisy.push([p.x, land.height(p.x, p.z), p.z, 0.8 + rng() * 0.7, rng() * 6, ['#ffffff', '#ffe066', '#ff9ac4', '#c9b0ff', '#ff7a5c'][Math.floor(rng() * 5)]]);
  }
  // animali curiosi, in fila dietro la staccionata a guardare la gara
  for (let s = 20; s < track.length; s += 37) {
    const sd = rng() < 0.5 ? -1 : 1, kind = rng() < 0.55 ? 'cow' : 'sheep';
    for (let k = 0; k < 3 + rng() * 3; k++) {
      const p = outside(track, s + k * 3, sd, 3.4 + rng());
      if (track.wallDist(p.x, p.z) < 2.6 || (p.y > 0.4) || !free(p.x, p.z, 2.6)) continue;
      spots[kind].push([p.x, land.height(p.x, p.z), p.z, 1, p.face + (rng() - 0.5) * 0.7]);
    }
  }
  for (const [x, z] of [[-128, 90], [126, -60], [118, 96], [-116, -96], [40, 226], [-60, -214]]) spots.scare.push([x, land.height(x, z), z, 1.3, rng() * 6]);

  const leaf = (r, c, x, y, z, s) => ball(r, c, x, y, z, s, 7);
  const oak = merge([cyl(0.35, 0.55, 2.8, '#8a5638', 0, 1.4, 0, 6), leaf(2.5, '#4fae4a', 0, 4.6, 0, [1, 0.9, 1]), leaf(1.9, '#66c254', 1.3, 5.6, 0.5, [1, 0.85, 1]), leaf(1.7, '#7fd161', -0.9, 6.2, -0.5, [1, 0.85, 1])]);
  const apple = merge([cyl(0.25, 0.4, 2, '#8a5638', 0, 1, 0, 6), leaf(2, '#58b54c', 0, 3.6, 0, [1.1, 0.9, 1.1]), ...Array.from({ length: 9 }, (_, i) => ico(0.24, '#ff4438', Math.cos(i * 2.4) * 2.05, 3.2 + Math.sin(i * 1.7) * 1.1, Math.sin(i * 2.4) * 2.05, [1, 1, 1], 0))]);
  const poplar = merge([cyl(0.22, 0.32, 1.6, '#7a4a34', 0, 0.8, 0, 5), leaf(1, '#3f9a52', 0, 5.4, 0, [1.25, 4.6, 1.25])]);
  const bush = merge([leaf(1.1, '#5cb64e', 0, 0.7, 0, [1.2, 0.8, 1]), leaf(0.8, '#72c95c', 0.9, 0.6, 0.4, [1, 0.8, 1]), ...Array.from({ length: 6 }, (_, i) => ico(0.18, '#ff8ab0', Math.cos(i) * 1, 1.1 + (i % 2) * 0.3, Math.sin(i) * 0.9, [1, 1, 1], 0))]);
  const sunflower = merge([box(0.12, 2.3, 0.12, '#4f9d37', 0, 1.1, 0), box(0.9, 0.06, 0.4, '#5fb347', 0.3, 1.1, 0, [0, 0, 0.4]), cyl(0.68, 0.68, 0.1, '#ffcf26', 0, 2.4, 0.12, 9, [Math.PI / 2 - 0.25, 0, 0]), cyl(0.33, 0.33, 0.16, '#7a4726', 0, 2.42, 0.17, 7, [Math.PI / 2 - 0.25, 0, 0])]);
  const lavender = merge([ico(0.62, '#7fae58', 0, 0.3, 0, [1.1, 0.6, 1.1], 0), ...Array.from({ length: 5 }, (_, i) => cone(0.2, 1.1, i & 1 ? '#a07cf0' : '#8a63dd', Math.cos(i * 1.26) * 0.42, 0.95, Math.sin(i * 1.26) * 0.42, 4))]);
  const tulip = merge([...[[0, 0], [0.5, 0.3], [-0.4, 0.4]].flatMap(([x, z]) => [box(0.07, 0.8, 0.07, '#4f9d37', x, 0.4, z), part(new THREE.CylinderGeometry(0.26, 0.16, 0.42, 5), '#ffffff', { p: [x, 0.95, z] })])]);
  const wheat = merge(Array.from({ length: 5 }, (_, i) => cone(0.16, 1.5, i & 1 ? '#f7d767' : '#e9bd45', Math.cos(i * 1.3) * 0.4, 0.75, Math.sin(i * 1.3) * 0.4, 4)));
  const daisy = merge([[0, 0], [0.5, 0.25], [-0.3, 0.5]].flatMap(([x, z], i) => [box(0.05, 0.42, 0.05, '#4f9d37', x, 0.2, z), part(new THREE.CylinderGeometry(0.19, 0.12, 0.1, 6), '#ffffff', { p: [x, 0.42 + i * 0.05, z] })]));
  const roll = merge([cyl(1.5, 1.5, 2.2, C.hay, 0, 1.45, 0, 14, [0, 0, Math.PI / 2]), cyl(1.1, 1.1, 2.26, C.hayB, 0, 1.45, 0, 14, [0, 0, Math.PI / 2]), cyl(0.5, 0.5, 2.32, C.hay, 0, 1.45, 0, 10, [0, 0, Math.PI / 2])]);
  const legs = (c, x, z, k) => [[-x, -z], [x, -z], [-x, z], [x, z]].map(([a, b]) => box(0.26, k, 0.26, c, a, k / 2, b));
  const cow = merge([box(1.3, 1.2, 2.4, '#fffaf0', 0, 1.55, 0), box(1.34, 0.7, 0.8, '#5a4038', 0, 1.85, 0.4), box(1.34, 0.6, 0.6, '#5a4038', 0, 1.4, -0.8), box(0.8, 0.8, 1, '#fffaf0', 0, 2.25, 1.55), box(0.84, 0.42, 0.42, '#ffb3a8', 0, 2.02, 2), box(0.3, 0.9, 0.3, '#5a4038', 0, 2.2, 1.6, [0, 0, Math.PI / 2 - 0.1]), cone(0.1, 0.35, C.cream, 0.3, 2.8, 1.4, 5), cone(0.1, 0.35, C.cream, -0.3, 2.8, 1.4, 5), ball(0.2, C.gold, 0, 1.55, 1.45), ...legs('#5a4038', 0.45, 0.85, 1)]);
  const sheep = merge([ico(0.85, '#fffaf0', 0, 1.15, 0, [0.95, 0.85, 1.25]), ico(0.4, '#fffaf0', 0, 1.75, 0.85, [1, 0.7, 1], 0), box(0.46, 0.55, 0.6, '#4a3f4d', 0, 1.5, 1.1), box(1, 0.16, 0.24, '#4a3f4d', 0, 1.62, 0.95), ...legs('#4a3f4d', 0.35, 0.5, 0.6)]);
  const scarecrow = merge([box(0.18, 3, 0.18, C.wood, 0, 1.5, 0), box(2.6, 0.16, 0.16, C.wood, 0, 2.2, 0), box(1.1, 1.3, 0.5, '#3f7fc0', 0, 1.9, 0), box(2.2, 0.42, 0.42, '#e2574c', 0, 2.25, 0), ball(0.42, C.hay, 0, 3, 0), cyl(0.75, 0.75, 0.08, C.hayB, 0, 3.3, 0, 9), cone(0.42, 0.6, C.hayB, 0, 3.6, 0, 8)]);
  const wind = swayToon(time, 0.006), breeze = swayToon(time, 0.05), nod = swayToon(time, 0.018);
  // le cose piccole spariscono da lontano, gli alberi restano
  for (const [k, geo, mat, cell, far] of [
    ['oak', oak, wind, 170, 0], ['apple', apple, wind, 170, 230], ['poplar', poplar, wind, 230, 0], ['bush', bush, toon(), 150, 130], ['roll', roll, toon(), 200, 200], ['scare', scarecrow, nod, 400, 0],
    ['sun', sunflower, breeze, 90, 90], ['lav', lavender, breeze, 90, 80], ['tulip', tulip, breeze, 90, 80], ['tuft', wheat, breeze, 90, 70], ['daisy', daisy, breeze, 70, 45], ['cow', cow, nod, 110, 120], ['sheep', sheep, nod, 110, 110],
  ]) if (spots[k].length) group.add(scatter(geo, spots[k], mat, cell, far));
}

/** Tribune, pubblico, festoni, portale del traguardo e bandiere. */
function festival(track, time, cloth, group) {
  const solid = [], crowd = [], hats = [], rng = makeRng(31), { wall } = track, L = track.length;
  const paint = [C.wood, C.woodB, C.plankRed, C.cream, C.woodDark];
  grandstand(track, { from: L - 40, to: L - 8, side: 1, rows: 6, paint, base: () => 0 }, { solid, crowd, rng, colors: SHIRTS });
  grandstand(track, { from: L - 38, to: L - 14, side: -1, rows: 4, cover: false, paint: [C.hay, C.hayB, C.hay, C.hayB, C.wood], base: () => 0 }, { solid, crowd: hats, rng, colors: SHIRTS });
  grandstand(track, { from: 268, to: 308, side: 1, rows: 5, paint, base: () => 0 }, { solid, crowd, rng, colors: SHIRTS });
  grandstand(track, { from: 772, to: 812, side: -1, rows: 5, paint: [C.wood, C.woodB, '#3f8fd0', C.cream, C.woodDark], base: () => 0 }, { solid, crowd: hats, rng, colors: SHIRTS });
  for (const [a, b, sd] of [[140, 158, 1], [196, 226, 1], [360, 392, 1], [446, 476, -1], [496, 520, 1], [626, 652, -1], [700, 732, -1], [846, 880, -1], [920, 942, 1]]) lineUp(track, a, b, sd, { rng, colors: SHIRTS, rows: 2, density: 0.75 }, rng() < 0.5 ? crowd : hats);
  group.add(scatter(person(), crowd, hopToon(time)), scatter(person('#f0c552'), hats, hopToon(time, 0.35, 4.4)));

  // il traguardo: due covoni con le bandiere e l'insegna
  const s0 = track.at(0), hw = wall + 1.6, M = new THREE.Matrix4().makeRotationY(s0.a).setPosition(s0.x, 0, s0.z);
  solid.push(...[
    ...[-hw, hw].flatMap((x) => [cyl(1.5, 1.5, 2, C.hay, x, 1, 0, 14), cyl(1.35, 1.35, 1.6, C.hayB, x, 2.8, 0, 14), box(0.8, 11, 0.8, C.wood, x, 6, 0), cone(1.2, 1.6, C.red, x, 12.2, 0, 6), ball(0.35, C.gold, x, 13.1, 0)]),
    box(hw * 2, 0.6, 0.9, C.wood, 0, 8.2, 0), box(hw * 2, 0.6, 0.9, C.wood, 0, 11, 0), beam([-hw, 6, 0], [-hw + 2.4, 8, 0], 0.4, C.woodB), beam([hw, 6, 0], [hw - 2.4, 8, 0], 0.4, C.woodB),
    ...Array.from({ length: 26 }, (_, k) => [0, 1].map((r) => box(1, 0.42, 1, (r + k) & 1 ? C.dark : C.cream, -12.5 + k, 8.3 + r * 0.42, -0.02))).flat(),
  ].map((g) => g.applyMatrix4(M)));
  hang(group, "Grand'8 di campagna", 20, 2, s0.x - Math.sin(s0.a) * 0.3, 9.95, s0.z - Math.cos(s0.a) * 0.3, s0.a, { bg: C.cream, fg: C.red, both: true });

  // festoni che attraversano la strada
  for (const s of [L - 44, 14, 146, 238, 344, 440, 478, 522, 640, 756, 868]) {
    const A = outside(track, s, -1, 0.9), B = outside(track, s, 1, 0.9);
    if (track.wallDist(A.x, A.z) < 0.3 || track.wallDist(B.x, B.z) < 0.3) continue;
    for (const q of [A, B]) solid.push(cyl(0.16, 0.24, 9 + q.y, C.wood, q.x, (9 + q.y) / 2, q.z, 6), ball(0.34, C.gold, q.x, q.y + 9.1, q.z));
    cloth.bunting([A.x, A.y + 8.8, A.z], [B.x, B.y + 8.8, B.z], SHIRTS, 24, 2);
  }
  for (const [s, sd, cols] of [[20, 1, [C.red, C.cream]], [26, -1, ['#3fa9f5', C.cream]], [118, 1, [C.gold, C.red]], [118, -1, [C.gold, C.red]], [300, 1, ['#4cc26a', C.cream, C.red]], [330, 1, [C.red, C.cream]], [560, 1, [C.gold, C.cream]], [604, 1, [C.red, C.gold]], [820, -1, ['#3fa9f5', C.cream]], [900, -1, [C.red, C.cream]]]) {
    const p = outside(track, s, sd, 2.4);
    if (track.wallDist(p.x, p.z) < 1.5) continue;
    solid.push(cyl(0.13, 0.18, 10 + p.y, C.woodDark, p.x, (10 + p.y) / 2, p.z, 6));
    cloth.flag(p.x, p.y + 7.4, p.z, p.a + Math.PI, 4.4, 2.6, cols);
  }

  // frecce di legno all'imbocco dello sterrato
  const c = track.cutAt(0.08), F = new THREE.Matrix4().makeRotationY(c.a).setPosition(c.x, c.y, c.z);
  for (const x of [-(track.cutHalf + 1.4), track.cutHalf + 1.4]) solid.push(...[box(0.3, 3.4, 0.3, C.woodDark, x, 1.7, 0), box(2.8, 1.6, 0.24, C.gold, x, 3.5, 0), cone(0.6, 1, C.red, x, 3.5, -0.2, 3, [0, 0, 0]), ico(0.6, '#ff8a2a', x, 0.5, -0.6, [1, 0.8, 1])].map((g) => g.applyMatrix4(F)));

  // il grande 8 di fieno in cima alla collina, dritto davanti alla partenza
  const g8 = placed([part(new THREE.TorusGeometry(8.6, 3, 10, 26), C.hay, { p: [0, 10, 0] }), part(new THREE.TorusGeometry(7, 2.8, 10, 26), C.hayB, { p: [0, 25, 0] }), ...[3, 17, 31].map((y) => box(1.2, 7, 6.4, C.red, 0, y, 0)), cyl(11, 13, 2.4, C.stone[0], 0, 0, 0, 14)], -104, 1, 208, s0.a, 1.15);
  solid.push(...g8);
  group.add(toonMesh(solid));
}

export function buildFarmView(track) {
  const group = new THREE.Group(), time = { value: 0 }, cloth = new Cloth(), land = makeLand(track), smoke = [];
  const sky = skyDome([[-0.05, '#e6f3dc'], [0.05, '#d3eef0'], [0.2, '#8fd0f2'], [0.5, '#4ba4ea'], [1, C.sky.top]], { R: 1000, sun: { dir: SUN, color: '#fff2c0', pow: 14, mix: 0.75 } });
  skyDiscs(sky, SUN, [[120, '#fff6cf', 0.35], [82, '#fff8dc', 0.6], [54, '#fffdf0', 1]], 900);
  const clouds = skyClouds(sky, { n: 18, R: 840, y: [70, 330], under: '#c9e2f5' });
  group.add(sky, ground(track, land), ...roads(track), ...fences(track), pond(time), ...farmyard(8, 124, 2.5, land, smoke), village(track, land, smoke));
  bridge(track, cloth, group);
  props(track, land, time, cloth, group);
  festival(track, time, cloth, group);
  const ramp = track.ramps.flatMap((r) => [
    ...rampParts(track, r, { color: C.gold, accent: C.kerbA, stripes: 3 }),
    ...[-1, 1].map((s) => cone(0.55, 1.1, C.plankRed, (r.a.x + r.b.x) / 2 + r.uz * s * (r.half + 0.9), (r.a.y + r.b.y) / 2 + 0.55, (r.a.z + r.b.z) / 2 - r.ux * s * (r.half + 0.9), 6)),
  ]);
  group.add(toonMesh(ramp), arrowBoards(track, [[206, 1, -1], [262, 1, -1], [382, 1, -1], [436, 1, -1], [688, -1, 1], [742, -1, 1], [862, -1, 1], [912, -1, 1]], { bg: C.red, fg: C.cream }));
  group.add(cloth.mesh(clothMaterial(time)), drift(time, { n: 160, size: 0.11, area: [60, 22, 60], colors: ['#fffbe0', '#ffffff'], fall: 0.25, wind: [1.4, 0.8], opacity: 0.85 }));
  const flutter = { n: 9, size: 0.45, flap: 14, speed: 0.35 };
  alive(group, time, [
    clouds, windmills([[36, -138, 2.6, 1, C.red], [-46, -118, 0.6, 0.8, '#3f7fc0'], [118, 36, -1.4, 1.25, '#c9583f'], [-142, 74, 1.5, 1.35, C.red], [128, -96, -1.2, 1.3, '#3f7fc0'], [-126, -152, 0.9, 1.3, '#c9583f'], [112, 190, -2.2, 1.4, C.red]], land), steamTrain(),
    hotAirBalloons([[-150, 62, 250, '#ff5a4e', '#fff6e4', 1.6], [40, 58, 330, C.gold, '#ff8a2a', 1.4], [150, 74, -150, '#4cc26a', '#fff6e4', 1.5], [-170, 66, -120, '#8f6be0', C.gold, 1.5], [90, 46, 60, '#3fa9f5', '#fff6e4', 1.1], [-40, 90, -330, '#ff5a4e', C.gold, 1.7]]),
    birds(time, { n: 14, x: 0, y: 44, z: 40, R: 90 }), birds(time, { n: 10, x: 10, y: 34, z: -120, R: 50, seed: 8, speed: -0.16 }),
    birds(time, { ...flutter, x: -30, y: 4, z: -96, R: 12, color: '#ffb13d', tip: '#ff6f3c' }), birds(time, { ...flutter, x: 62, y: 4, z: 40, R: 14, color: '#c9b0ff', tip: '#ffffff', seed: 2 }), birds(time, { ...flutter, x: 24, y: 4, z: 142, R: 10, color: '#ff9ac4', tip: '#fff', seed: 4 }),
  ]);
  group.add(risers(time, smoke, { mat: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false }) }));
  return group;
}
