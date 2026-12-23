import * as THREE from 'three';
import { wallLoops } from './trackView.js';
import { boostPads } from './royalView.js';
import { rampParts } from './rampView.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import { makeRng } from '../sim/util.js';

// Tema "luna": un luna park di notte. Tutto quello che brilla è un materiale senza luci (MeshBasic),
// il resto prende la luce fredda della luna. Le giostre girano davvero: `group.userData.update`.
export const LUNA_THEME = {
  sky: { top: '#090a2c', low: '#4a2470' },
  fog: [190, 760],
  far: 1100,
  light: { sky: '#c9bcff', ground: '#7a4a9c', hemi: 1.75, sun: '#ffe2b8', power: 1.7, pos: [-50, 80, -40] },
  lawn: '#1d5a56', lawnB: '#1a514e',
  plaza: '#54408c', plazaB: '#4c3a80',
  road: '#4b4569', roadB: '#453f62', shoulder: '#7657ad', shoulderB: '#6c4fa1',
  plank: '#b0703f', plankB: '#a16537', plankSide: '#8a5530', plankSideB: '#7e4d2b',
  tile: '#2c3a78', tileB: '#3b4c96',
  saw: '#dba85c', sawB: '#d09d52',
  line: '#fff3d6', kerbA: '#ff3d6e', kerbB: '#fff3d6', pink: '#ff4fa8', cyan: '#35e0ff', gold: '#ffd21f',
  railA: '#ff3d55', railB: '#fff3d6', railTop: '#3a2568', woodRailA: '#22b8a8', woodRailB: '#fff3d6',
  timber: '#f0e3c8', timberB: '#d9c8a6', dark: '#241b3d',
};
const C = LUNA_THEME;
const BULBS = ['#ffd75e', '#ff6fb5', '#5ee6ff', '#fff3d6', '#8dff9a'];
const RAIL_H = 1.25, RAIL_W = 0.6;

const layerMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -rank, polygonOffsetUnits: -rank * 6,
});
const still = (m) => { m.frustumCulled = false; return m; };
const flatMesh = (paint, rank) => still(new THREE.Mesh(paint.geometry(), layerMat(rank)));
const solidMesh = (paint) => still(new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide })));
const glowMesh = (parts) => still(new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true })));
const additive = (opts = {}) => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...opts });

/** Trave squadrata tra due punti. */
function beam(a, b, w, color) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len)));
  return part(new THREE.BoxGeometry(w, len, w), color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r: [e.x, e.y, e.z] });
}
const frameAt = (p, y = p.y) => new THREE.Matrix4().makeRotationY(p.a).setPosition(p.x, y, p.z);

/** Divide i posti in quattro zone, ognuna una mesh a sé: quelle fuori dallo sguardo non si disegnano. */
function byZone(spots) {
  const zones = new Map();
  for (const q of spots) {
    const key = `${q[0] < 0}${q[2] < 0}`;
    zones.set(key, [...(zones.get(key) ?? []), q]);
  }
  return [...zones.values()];
}

/** Il tratto delle montagne russe, su cui la strada è di assi di legno, e la piazza degli autoscontri. */
const onCoaster = (s) => s > 233 && s < 588;
const inArena = (s) => s > 806 && s < 932;

/** Lampadine colorate: tre gruppi che si accendono a turno, così le luci corrono. */
class Bulbs {
  list = [[], [], []];
  n = 0;
  add(x, y, z, size = 0.24, color = null) {
    this.list[this.n % 3].push([x, y, z, size, color ?? BULBS[this.n % BULBS.length]]);
    this.n++;
  }
  build(group) {
    const geo = new THREE.IcosahedronGeometry(1, 0), M = new THREE.Matrix4(), K = new THREE.Color();
    this.mats = this.list.map((spots) => {
      const mat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
      spots.forEach(([x, y, z, s, c], i) => {
        mesh.setMatrixAt(i, M.makeScale(s, s, s).setPosition(x, y, z));
        mesh.setColorAt(i, K.set(c));
      });
      group.add(still(mesh));
      return mat;
    });
  }
  update(t) {
    this.mats.forEach((m, i) => m.color.setScalar(0.42 + 0.75 * Math.max(0, Math.cos(t * 3.2 - (i * Math.PI * 2) / 3))));
  }
}

function nightSky() {
  const g = new THREE.Group();
  g.name = 'sky';
  const dome = new THREE.SphereGeometry(900, 32, 20);
  const stops = [[-0.1, '#4a2470'], [0.06, '#6b2f86'], [0.22, '#33206b'], [0.55, '#141347'], [1, '#090a2c']].map(([h, c]) => [h, new THREE.Color(c)]);
  const p = dome.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 900;
    let k = 0;
    while (k < stops.length - 2 && h > stops[k + 1][0]) k++;
    const [h0, c0] = stops[k], [h1, c1] = stops[k + 1];
    c.lerpColors(c0, c1, Math.max(0, Math.min(1, (h - h0) / (h1 - h0))));
    col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const flat = { fog: false, depthWrite: false, depthTest: false };
  const add = (geo, mat, order) => { const m = still(new THREE.Mesh(geo, mat)); m.renderOrder = order; g.add(m); return m; };
  add(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, ...flat }), -40);

  const rng = makeRng(77), pos = [], sc = [];
  for (let i = 0; i < 700; i++) {
    const a = rng() * 6.283, y = 0.08 + rng() * 0.92, r = Math.sqrt(1 - Math.min(0.99, y * y));
    pos.push(Math.cos(a) * r * 860, y * 860, Math.sin(a) * r * 860);
    c.set(['#ffffff', '#ffe9b0', '#b9d8ff', '#ffc4ee'][i % 4]).multiplyScalar(0.5 + rng() * 0.5);
    sc.push(c.r, c.g, c.b);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const stars = still(new THREE.Points(sg, new THREE.PointsMaterial({ size: 3.2, vertexColors: true, ...flat })));
  stars.renderOrder = -39;
  g.add(stars);

  // la luna enorme sta a nord: la si ha di fronte per tutta la salita delle montagne russe
  const moon = [
    [105, '#482c74', -38], [84, '#745093', -37], [66, '#fff0c4', -36],
  ];
  for (const [r, color, order] of moon) {
    const m = add(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...flat }), order);
    m.position.set(70, 215, -760);
    m.lookAt(0, 0, 0);
  }
  for (const [x, y, r] of [[-18, 20, 13], [22, -8, 17], [-8, -28, 9], [30, 30, 7], [-36, -8, 8]]) {
    const m = add(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color: '#f0d99e', side: THREE.DoubleSide, ...flat }), -35);
    m.position.set(70 + x, 215 + y, -759);
    m.lookAt(0, 0, 0);
  }
  return g;
}

/** Prato scuro, piazzale lastricato vicino alla pista e colline nere all'orizzonte. */
function ground(track) {
  const g = new THREE.Group(), paint = new FlatPaint();
  const { x0, z0, w, h } = track.grid, T = 12;
  for (let x = x0 - 336; x < x0 + w + 336; x += T) {
    for (let z = z0 - 336; z < z0 + h + 336; z += T) {
      const odd = (Math.round((x - x0) / T) + Math.round((z - z0) / T)) & 1;
      const near = track.wallDist(x + T / 2, z + T / 2) < 24;
      paint.quad([x, 0, z], [x, 0, z + T], [x + T, 0, z + T], [x + T, 0, z], near ? (odd ? C.plaza : C.plazaB) : odd ? C.lawn : C.lawnB);
    }
  }
  g.add(flatMesh(paint, 0));
  const rng = makeRng(12), hills = [];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * 6.283, d = 470 + rng() * 70, r = 60 + rng() * 45, hgt = 34 + rng() * 44;
    hills.push(part(new THREE.ConeGeometry(r, hgt, 6), i & 1 ? '#2c1a55' : '#26164a', { p: [-30 + Math.cos(a) * d, hgt / 2 - 4, 10 + Math.sin(a) * d], r: [0, rng() * 6, 0] }));
  }
  g.add(glowMesh(hills));
  return g;
}

/** Carreggiata: asfalto coi bordi al neon, assi sulle montagne russe, lamiera a scacchi agli autoscontri, segatura nel tendone. */
function roads(track) {
  const { pts, n, ds } = track;
  const g = new THREE.Group();
  const side = new FlatPaint(), saw = new FlatPaint(), tar = new FlatPaint(), marks = new FlatPaint(), under = new FlatPaint();
  const V = (o, s, l, dy = 0) => [o.x - Math.cos(o.a) * l, track.heightAt(s, l) + dy, o.z + Math.sin(o.a) * l];

  for (let i = 0; i < n; i++) {
    const sp = i * ds, sq = (i + 1) * ds, p = pts[i], q = pts[(i + 1) % n];
    const strip = (paint, a0, b0, a1, b1, col, dy = 0) => paint.quad(V(p, sp, a0, dy), V(q, sq, b0, dy), V(q, sq, b1, dy), V(p, sp, a1, dy), col);
    const wood = onCoaster(sp), arena = inArena(sp), band = (i >> 2) & 1;
    const banked = track.bankAt(sp, p.rw).dy > 0.02 || track.bankAt(sq, q.rw).dy > 0.02;
    const outP = p.sl + 0.6, outQ = q.sl + 0.6;

    // banchine
    const sc = wood ? (i & 1 ? C.plankSide : C.plankSideB) : band ? C.shoulder : C.shoulderB;
    strip(side, -p.rw - outP, -q.rw - outQ, -p.rw, -q.rw, sc);
    for (let k = 0, m = banked ? 3 : 1; k < m; k++) strip(side, p.rw + (outP * k) / m, q.rw + (outQ * k) / m, p.rw + (outP * (k + 1)) / m, q.rw + (outQ * (k + 1)) / m, sc);

    // piano stradale
    const cells = arena ? 8 : banked ? 8 : 2;
    for (let k = 0; k < cells; k++) {
      const f0 = -1 + (2 * k) / cells, f1 = -1 + (2 * (k + 1)) / cells;
      const col = arena ? (((i >> 1) + k) & 1 ? C.tile : C.tileB) : wood ? (i & 1 ? C.plank : C.plankB) : band ? C.road : C.roadB;
      strip(tar, p.rw * f0, q.rw * f0, p.rw * f1, q.rw * f1, col);
    }

    // bordi al neon: rosa a sinistra e celeste a destra; in curva cordoli
    const bend = Math.abs(p.k) > 0.006, ew = bend ? 0.9 : 0.42;
    strip(marks, -p.rw, -q.rw, -p.rw + ew, -q.rw + ew, bend ? (i & 1 ? C.kerbA : C.kerbB) : wood ? C.line : C.pink, 0.02);
    strip(marks, p.rw - ew, q.rw - ew, p.rw, q.rw, bend ? (i & 1 ? C.kerbA : C.kerbB) : wood ? C.line : C.cyan, 0.02);
    if (wood) { // i binari del vagoncino
      for (const l of [-1.1, 1.1]) strip(marks, l - 0.13, l - 0.13, l + 0.13, l + 0.13, '#ffb03a', 0.02);
    } else if (i % 5 < 2 && !arena) strip(marks, -0.17, -0.17, 0.17, 0.17, C.line, 0.02);

    // sotto: il fianco del castello di legno, il sostegno della parabolica
    if (p.y > 0.05 || q.y > 0.05) {
      for (const sg of [-1, 1]) {
        const a = V(p, sp, sg * (p.rw + outP)), b = V(q, sq, sg * (q.rw + outQ));
        const low = p.y < 2.4; // vicino a terra è un terrapieno chiuso, più su un impalcato sospeso
        under.quad(a, b, [b[0], low ? 0 : b[1] - 0.8, b[2]], [a[0], low ? 0 : a[1] - 0.8, a[2]], i & 1 ? C.timber : C.timberB);
      }
      if (p.y >= 2.4) strip(under, -p.rw - outP, -q.rw - outQ, p.rw + outP, q.rw + outQ, C.plankSideB, -0.8);
    } else if (banked) {
      const a = V(p, sp, p.rw + p.sr + 0.6), b = V(q, sq, q.rw + q.sr + 0.6);
      if (a[1] > 0.1 || b[1] > 0.1) under.quad(a, b, [b[0], 0, b[2]], [a[0], 0, a[2]], (i >> 1) & 1 ? C.railA : C.railB);
    }
  }

  // la segatura della scorciatoia
  const cp = track.cut.pts, half = track.cutHalf + 0.6;
  const cv = (o, l) => [o.x - Math.cos(o.a) * l, 0, o.z + Math.sin(o.a) * l];
  for (let i = 0; i + 1 < cp.length; i++) saw.quad(cv(cp[i], -half), cv(cp[i + 1], -half), cv(cp[i + 1], half), cv(cp[i], half), (i >> 1) & 1 ? C.saw : C.sawB);

  // strisce di pericolo dove il parapetto manca
  for (const e of track.def.openEdges) {
    for (let s = e.from; s < e.to; s += 2) {
      const a = track.at(s), b = track.at(Math.min(s + 2, e.to)), l0 = e.side * (track.roadHalfAt(s) - 1.2), l1 = e.side * (track.roadHalfAt(s) + 1.7);
      marks.quad(V(a, s, l0, 0.04), V(b, s + 2, l0, 0.04), V(b, s + 2, l1, 0.04), V(a, s, l1, 0.04), (s - e.from) % 4 < 2 ? C.gold : C.dark);
    }
  }
  // chevron sui dossi: qui si fa l'acrobazia
  for (const z of track.tricks) {
    [z.from - 1, z.from + 2, z.from + 5].forEach((s, k) => {
      for (const sg of [-1, 1]) {
        const w = sg * 5.6, a = track.at(s), b = track.at(s + 2.4), a2 = track.at(s + 1.2), b2 = track.at(s + 3.6);
        marks.quad(V(a, s, w, 0.04), V(b, s + 2.4, 0, 0.04), V(b2, s + 3.6, 0, 0.04), V(a2, s + 1.2, w, 0.04), k & 1 ? '#ff7a1f' : C.gold);
      }
    });
  }
  // traguardo a scacchi
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 20; k++) {
      const a = track.at(r - 1.5), b = track.at(r - 0.5);
      marks.quad(V(a, 0, k - 10, 0.04), V(b, 0, k - 10, 0.04), V(b, 0, k - 9, 0.04), V(a, 0, k - 9, 0.04), (r + k) & 1 ? C.dark : C.line);
    }
  }
  g.add(flatMesh(side, 1), flatMesh(saw, 2), flatMesh(tar, 3), flatMesh(marks, 4), solidMesh(under));
  return g;
}

/**
 * Dove sta il guardrail: un pezzo per ogni muro che ferma davvero i kart, e nessuno dove si cade.
 * `a` e `b` sono i capi alla quota della strada, con `ox`/`oz` lo spessore verso fuori.
 */
export function railSegments(track) {
  const out = [];
  for (const loop of wallLoops(track)) {
    const meta = loop.map(([x, z]) => {
      const loc = track.locate(x, z, -1), n = track.wallNormal(x, z);
      const inCut = loc.cut >= 0;
      return {
        x, z, s: loc.s, y: inCut ? 0 : track.heightAt(loc.s, loc.lat), ox: -n.x * RAIL_W, oz: -n.z * RAIL_W,
        skip: !inCut && !track.hasWallAt(loc.s, loc.lat), wood: !inCut && onCoaster(loc.s),
      };
    });
    for (let i = 0; i < meta.length; i++) {
      const a = meta[i], b = meta[(i + 1) % meta.length];
      if (!a.skip && !b.skip) out.push({ a, b });
    }
  }
  return out;
}

function rails(track, bulbs) {
  const paint = new FlatPaint();
  let run = 0, next = 0;
  for (const { a, b } of railSegments(track)) {
    run += Math.hypot(b.x - a.x, b.z - a.z);
    const odd = Math.floor(run / (a.wood ? 2.5 : 4)) & 1;
    const col = a.wood ? (odd ? C.woodRailA : C.woodRailB) : odd ? C.railA : C.railB;
    const P = (p, dy, o = 0) => [p.x + p.ox * o, p.y + dy, p.z + p.oz * o];
    const lo = -0.15;
    paint.quad(P(a, lo), P(b, lo), P(b, RAIL_H), P(a, RAIL_H), col);
    paint.quad(P(a, RAIL_H), P(b, RAIL_H), P(b, RAIL_H, 1), P(a, RAIL_H, 1), C.railTop);
    paint.quad(P(a, lo, 1), P(b, lo, 1), P(b, RAIL_H, 1), P(a, RAIL_H, 1), col);
    if (run >= next) {
      next = run + 4;
      const m = P(a, RAIL_H + 0.2, 0.5);
      bulbs.add(m[0], m[1], m[2]);
    }
  }
  return solidMesh(paint);
}

/** Il castello di legno sotto le montagne russe: cavalletti, traverse e croci. */
function trestle(track) {
  const parts = [];
  let prev = null;
  for (let s = 236; s < 588; s += 7) {
    const p = track.at(s);
    if (p.y < 2.4) { prev = null; continue; }
    const w = track.roadHalfAt(s) + 0.9, top = p.y - 0.8;
    const L = track.at(s, -w), R = track.at(s, w), foot = 1.8;
    const FL = track.at(s, -w - foot), FR = track.at(s, w + foot);
    const at = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    const l0 = [FL.x, 0, FL.z], l1 = [L.x, top, L.z], r0 = [FR.x, 0, FR.z], r1 = [R.x, top, R.z];
    parts.push(beam(l0, l1, 0.55, C.timber), beam(r0, r1, 0.55, C.timber), beam(l1, r1, 0.6, C.timberB));
    if (top > 4) {
      parts.push(beam(at(l0, l1, 0.5), at(r0, r1, 0.5), 0.4, C.timberB), beam(at(l0, l1, 0.5), r1, 0.32, C.timber), beam(at(r0, r1, 0.5), l1, 0.32, C.timber));
    }
    if (prev) {
      for (const [a0, a1, b0, b1] of [[prev.l0, prev.l1, l0, l1], [prev.r0, prev.r1, r0, r1]]) {
        parts.push(beam(at(a0, a1, 0.5), at(b0, b1, 0.5), 0.32, C.timberB), beam(a0, at(b0, b1, 0.96), 0.28, C.timber));
      }
    }
    prev = { l0, l1, r0, r1 };
  }
  return still(new THREE.Mesh(merge(parts), toon()));
}

const FONT = { L: ['1....', '1....', '1....', '1....', '1....', '1....', '11111'], U: ['1...1', '1...1', '1...1', '1...1', '1...1', '1...1', '.111.'], N: ['1...1', '11..1', '1.1.1', '1.1.1', '1..11', '1...1', '1...1'], A: ['.111.', '1...1', '1...1', '11111', '1...1', '1...1', '1...1'], P: ['1111.', '1...1', '1...1', '1111.', '1....', '1....', '1....'], R: ['1111.', '1...1', '1...1', '1111.', '1.1..', '1..1.', '1...1'], K: ['1...1', '1..1.', '1.1..', '11...', '1.1..', '1..1.', '1...1'], ' ': ['', '', '', '', '', '', ''] };

/** Il portale del traguardo, con l'insegna LUNA PARK a lampadine. */
function gate(track, bulbs) {
  const s0 = track.at(0), F = frameAt(s0), parts = [], half = track.wall + 1.8;
  for (const sg of [-1, 1]) {
    for (let k = 0; k < 7; k++) parts.push(part(new THREE.CylinderGeometry(1.5, 1.5, 2, 12), k & 1 ? C.kerbB : C.kerbA, { p: [sg * half, 1 + k * 2, 0] }));
    parts.push(part(new THREE.ConeGeometry(2.5, 5, 12), '#7a4be0', { p: [sg * half, 16.5, 0] }), part(new THREE.SphereGeometry(0.7, 10, 8), C.gold, { p: [sg * half, 19.3, 0] }));
  }
  parts.push(part(new THREE.BoxGeometry(half * 2 - 2, 5.4, 1), C.dark, { p: [0, 11.3, 0] }));
  for (const y of [8.5, 14.1]) parts.push(part(new THREE.BoxGeometry(half * 2 - 2, 0.5, 1.4), C.gold, { p: [0, y, 0] }));
  const v = new THREE.Vector3();
  const put = (x, y, z, size, color) => { v.set(x, y, z).applyMatrix4(F); bulbs.add(v.x, v.y, v.z, size, color); };
  // chi arriva guarda verso +z del portale: la sua destra è -x
  const text = 'LUNA PARK', step = 0.47, w = (text.length * 6 - 1) * step, dots = [];
  [...text].forEach((ch, c) => FONT[ch].forEach((row, r) => [...row].forEach((on, k) => {
    if (on === '1') dots.push(part(new THREE.IcosahedronGeometry(0.21, 0), c < 4 ? '#ffe27a' : '#ff8ccf', { p: [w / 2 - (c * 6 + k) * step, 12.75 - r * step, -0.62] }));
  })));
  for (let x = -half + 1.6; x <= half - 1.6; x += 0.95) { put(x, 8.5, -0.8, 0.2); put(x, 14.1, -0.8, 0.2); }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(merge(parts), toon()), glowMesh(dots));
  g.applyMatrix4(F);
  return g;
}

/** Il tendone sopra la scorciatoia, con spalti, pubblico, fari e il cerchio di fuoco sulla rampa. */
function circus(track, bulbs, crowd) {
  const { x: cx, z: cz } = track.def.landmarks.tent, R = 36, WALL = 12, DOOR = 9.6, N = 40;
  const g = new THREE.Group(), cloth = new FlatPaint(), parts = [];
  const P = (a, r, y) => [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r];
  const rings = [[R + 1.6, WALL - 0.8], [R * 0.55, 19.5], [R * 0.12, 29]];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832, col = i & 1 ? '#ff3d55' : '#fff3d6';
    const door = Math.abs(Math.sin((a + b) / 2)) * R < DOOR; // aperto dove passa la pista, in testa e in coda
    cloth.quad(P(a, R, door ? 8.6 : 0), P(b, R, door ? 8.6 : 0), P(b, R, WALL), P(a, R, WALL), col);
    for (let k = 0; k < 2; k++) cloth.quad(P(a, ...rings[k]), P(b, ...rings[k]), P(b, ...rings[k + 1]), P(a, ...rings[k + 1]), col);
    cloth.quad(P(a, R + 1.6, WALL - 0.8), P(b, R + 1.6, WALL - 0.8), P(b, R + 1.7, WALL - 2.2), P(a, R + 1.7, WALL - 2.2), i & 1 ? C.gold : '#7a4be0');
    const e = P(a, R + 1.9, WALL - 0.7);
    bulbs.add(e[0], e[1], e[2], 0.32);
  }
  for (const [dx, dz] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
    parts.push(part(new THREE.CylinderGeometry(0.45, 0.45, 22, 8), C.gold, { p: [cx + dx, 11, cz + dz] }));
    for (let y = 2.5; y < 19; y += 2.2) bulbs.add(cx + dx + 0.6, y, cz + dz);
  }
  parts.push(part(new THREE.CylinderGeometry(0.3, 0.3, 9, 8), C.gold, { p: [cx, 32, cz] }), part(new THREE.BoxGeometry(5, 2.4, 0.2), C.pink, { p: [cx + 2.6, 35, cz] }));
  // spalti ai due lati
  const rng = makeRng(8);
  for (const sg of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const x = sg * (14 + k * 3.4), len = 2 * Math.sqrt((R - 2) ** 2 - (Math.abs(x) + 1.7) ** 2);
      parts.push(part(new THREE.BoxGeometry(3.4, 1.4 + k * 1.3, len), k & 1 ? '#6b46b8' : '#8a5fd6', { p: [cx + x, 0.7 + k * 0.65, cz] }));
      for (let z = -len / 2 + 1; z < len / 2 - 0.5; z += 1.7) if (rng() < 0.8) crowd.push([cx + x, 1.4 + k * 1.3, cz + z, sg > 0 ? -Math.PI / 2 : Math.PI / 2]);
    }
  }
  g.add(solidMesh(cloth), still(new THREE.Mesh(merge(parts), toon())));

  // cerchio di fuoco: subito dopo lo stacco della rampa
  const r = track.ramps[0], hoop = new THREE.Group();
  hoop.position.set(r.b.x + r.ux * 2.5, 4.9, r.b.z + r.uz * 2.5);
  hoop.rotation.y = r.dir;
  hoop.add(new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.28, 8, 36), new THREE.MeshBasicMaterial({ color: '#ffd21f' })));
  const NF = 34, flames = [['#ff5a1f', 1], ['#ffd23a', 0.6]].map(([color, k]) => {
    const m = still(new THREE.InstancedMesh(new THREE.ConeGeometry(0.42 * k, 1.9 * k, 5).translate(0, 0.8 * k, 0), additive({ color, opacity: 0.9 }), NF));
    hoop.add(m);
    return m;
  });
  g.add(hoop);
  const Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), M = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1);
  return {
    group: g,
    update(t) {
      flames.forEach((m, k) => {
        for (let i = 0; i < NF; i++) {
          const a = (i / NF) * 6.2832;
          Q.setFromAxisAngle(Z, a - Math.PI / 2);
          m.setMatrixAt(i, M.compose(V.set(Math.cos(a) * 4.95, Math.sin(a) * 4.95, 0), Q, S.set(1, 0.75 + 0.45 * Math.sin(t * 13 + i * 2.4 + k) * Math.sin(t * 7.3 + i), 1)));
        }
        m.instanceMatrix.needsUpdate = true;
      });
    },
  };
}

/** Ruota panoramica: gira piano, con le cabine sempre dritte. */
function ferrisWheel(track) {
  const { x, z } = track.def.landmarks.wheel, R = 29, HUB = 34, N = 12;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = 0.55;
  const legs = [];
  for (const sz of [-4.5, 4.5]) for (const sx of [-13, 13]) legs.push(beam([sx, 0, sz * 1.5], [0, HUB, sz], 1.1, C.timber));
  legs.push(part(new THREE.CylinderGeometry(1.6, 1.6, 11, 12), C.gold, { p: [0, HUB, 0], r: [Math.PI / 2, 0, 0] }), part(new THREE.BoxGeometry(34, 1.2, 18), '#7a4be0', { p: [0, 0.6, 0] }));
  g.add(new THREE.Mesh(merge(legs), toon()));
  const spin = new THREE.Group(), wheel = [];
  spin.position.y = HUB;
  for (const sz of [-3, 3]) {
    wheel.push(part(new THREE.TorusGeometry(R, 0.36, 5, 48), C.pink, { p: [0, 0, sz] }), part(new THREE.TorusGeometry(R * 0.62, 0.24, 5, 40), C.cyan, { p: [0, 0, sz] }));
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 6.2832;
      wheel.push(beam([0, 0, sz], [Math.cos(a) * R, Math.sin(a) * R, sz], 0.3, i & 1 ? '#ffb7dc' : '#a9efff'));
      for (let k = 1; k < 6; k++) wheel.push(part(new THREE.IcosahedronGeometry(0.42, 0), BULBS[(i + k) % 5], { p: [Math.cos(a) * R * (k / 5), Math.sin(a) * R * (k / 5), sz * 1.12] }));
    }
  }
  spin.add(new THREE.Mesh(merge(wheel), new THREE.MeshBasicMaterial({ vertexColors: true })));
  g.add(spin);
  const cabin = merge([
    part(new THREE.CylinderGeometry(2, 1.6, 2.1, 10), '#ffffff', { p: [0, -3, 0] }),
    part(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 5), '#fff3d6', { p: [0, -1.2, 0] }),
    part(new THREE.ConeGeometry(2.4, 1.3, 10), '#fff3d6', { p: [0, -0.2, 0] }),
  ]);
  const cabins = still(new THREE.InstancedMesh(cabin, toon(), N)), K = new THREE.Color(), M = new THREE.Matrix4();
  for (let i = 0; i < N; i++) cabins.setColorAt(i, K.set(BULBS[i % 5]));
  g.add(cabins);
  return {
    group: g,
    update(t) {
      const a0 = t * 0.16;
      spin.rotation.z = a0;
      for (let i = 0; i < N; i++) {
        const a = a0 + (i / N) * 6.2832;
        cabins.setMatrixAt(i, M.makeRotationZ(Math.sin(t * 1.3 + i) * 0.06).setPosition(Math.cos(a) * R, HUB + Math.sin(a) * R, 0));
      }
      cabins.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Giostra coi cavalli. */
function carousel(track, bulbs) {
  const { x, z } = track.def.landmarks.carousel, N = 10, R = 8.4;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const fixed = [
    part(new THREE.CylinderGeometry(12, 12.6, 1, 24), '#ff8ccf', { p: [0, 0.5, 0] }),
    part(new THREE.CylinderGeometry(2.6, 2.6, 8.5, 12), C.gold, { p: [0, 5, 0] }),
    part(new THREE.SphereGeometry(1, 10, 8), C.gold, { p: [0, 16.6, 0] }),
  ];
  const roof = new FlatPaint();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * 6.2832, b = ((i + 1) / 20) * 6.2832, P = (q, r, y) => [Math.sin(q) * r, y, Math.cos(q) * r];
    roof.quad(P(a, 13, 9.2), P(b, 13, 9.2), P(b, 0.4, 16), P(a, 0.4, 16), i & 1 ? '#22b8a8' : '#fff3d6');
    roof.quad(P(a, 13, 9.2), P(b, 13, 9.2), P(b, 13, 7.9), P(a, 13, 7.9), i & 1 ? C.gold : C.pink);
    bulbs.add(x + Math.sin(a) * 13.2, 9.3, z + Math.cos(a) * 13.2, 0.3);
  }
  g.add(new THREE.Mesh(merge(fixed), toon()), solidMesh(roof));
  const horse = merge([
    part(new THREE.CylinderGeometry(0.1, 0.1, 7.6, 6), C.gold, { p: [0, 1.6, 0] }),
    part(new THREE.BoxGeometry(0.9, 1, 2.3), '#ffffff', { p: [0, 0, 0] }),
    part(new THREE.BoxGeometry(0.6, 1.5, 0.7), '#ffffff', { p: [0, 0.95, 1.15], r: [0.4, 0, 0] }),
    part(new THREE.BoxGeometry(0.55, 0.6, 1.2), '#ffffff', { p: [0, 1.65, 1.7], r: [0.3, 0, 0] }),
    part(new THREE.BoxGeometry(1.02, 0.4, 0.9), C.kerbA, { p: [0, 0.5, -0.1] }),
    ...[[-0.3, 0.8], [0.3, 0.8], [-0.3, -0.9], [0.3, -0.9]].map(([a, b]) => part(new THREE.BoxGeometry(0.24, 1.3, 0.28), '#f3e6ff', { p: [a, -1, b] })),
  ]);
  const horses = still(new THREE.InstancedMesh(horse, toon(), N)), K = new THREE.Color(), M = new THREE.Matrix4();
  for (let i = 0; i < N; i++) horses.setColorAt(i, K.set(['#ffffff', '#ffc7e3', '#c9f3ff', '#fff0b0', '#dcc8ff'][i % 5]));
  g.add(horses);
  return {
    group: g,
    update(t) {
      for (let i = 0; i < N; i++) {
        const a = t * 0.6 + (i / N) * 6.2832;
        horses.setMatrixAt(i, M.makeRotationY(a + Math.PI / 2).setPosition(Math.sin(a) * R, 3.4 + Math.sin(t * 2.4 + i * 2) * 0.7, Math.cos(a) * R));
      }
      horses.instanceMatrix.needsUpdate = true;
    },
  };
}

/** L'ottovolante d'acciaio che scavalca la pista in tre punti, con il trenino che corre. */
function skyCoaster(track) {
  const curve = new THREE.CatmullRomCurve3([
    [-92, 15, 92], [-94, 16, 130], [-70, 21, 166], [-10, 25, 172], [36, 15, 160], [48, 14, 130], [38, 18, 98], [12, 27, 80],
    [2, 13, 26], [-12, 13, -20], [-22, 14, -52], [-46, 23, -86], [-82, 17, -84], [-92, 14, -50], [-88, 23, -8], [-98, 12, 44],
  ].map((p) => new THREE.Vector3(...p)), true, 'centripetal');
  curve.arcLengthDivisions = 600;
  const g = new THREE.Group(), len = curve.getLength(), parts = [], ties = [], UP = new THREE.Vector3(0, 1, 0);
  const N = 300, line = Array.from({ length: N }, (_, i) => {
    const p = curve.getPointAt(i / N), d = curve.getTangentAt(i / N);
    return { p, d, r: new THREE.Vector3().crossVectors(d, UP).normalize() };
  });
  const rail = new FlatPaint();
  for (let i = 0; i < N; i++) {
    const a = line[i], b = line[(i + 1) % N];
    for (const sg of [-1, 1]) {
      const v = (o, l, dy) => [o.p.x + o.r.x * l, o.p.y + dy, o.p.z + o.r.z * l];
      const l0 = sg * 1.1 - 0.17, l1 = sg * 1.1 + 0.17;
      rail.quad(v(a, l0, 0), v(b, l0, 0), v(b, l1, 0), v(a, l1, 0), C.cyan);
      rail.quad(v(a, l1, 0), v(b, l1, 0), v(b, l1, -0.35), v(a, l1, -0.35), '#1fa3d8');
      rail.quad(v(a, l0, 0), v(b, l0, 0), v(b, l0, -0.35), v(a, l0, -0.35), '#1fa3d8');
    }
    if (i % 2 === 0) ties.push(beam([a.p.x - a.r.x * 1.2, a.p.y - 0.4, a.p.z - a.r.z * 1.2], [a.p.x + a.r.x * 1.2, a.p.y - 0.4, a.p.z + a.r.z * 1.2], 0.26, '#3d6fd6'));
    if (i % 9 === 0 && track.wallDist(a.p.x, a.p.z) > 2.5) parts.push(part(new THREE.CylinderGeometry(0.45, 0.6, a.p.y - 0.5, 8), '#5a7be8', { p: [a.p.x, (a.p.y - 0.5) / 2, a.p.z] }));
  }
  g.add(still(new THREE.Mesh(rail.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))), still(new THREE.Mesh(merge([...ties, ...parts]), toon())));
  const car = merge([
    part(new THREE.BoxGeometry(2.5, 1.2, 3.4), '#ff3d55', { p: [0, 0.8, 0] }),
    part(new THREE.BoxGeometry(2.6, 0.3, 3.5), C.gold, { p: [0, 1.45, 0] }),
    ...[[-0.6, 0.7], [0.6, 0.7], [-0.6, -0.8], [0.6, -0.8]].flatMap(([a, b], i) => [
      part(new THREE.SphereGeometry(0.42, 8, 6), '#ffd9b8', { p: [a, 2.3, b] }), part(new THREE.CylinderGeometry(0.36, 0.45, 0.8, 7), BULBS[i], { p: [a, 1.7, b] }),
    ]),
  ]);
  const CARS = 6, train = still(new THREE.InstancedMesh(car, toon(), CARS)), M = new THREE.Matrix4(), O = new THREE.Vector3(), D = new THREE.Vector3();
  g.add(train);
  let u = 0;
  return {
    group: g,
    update(t, dt) {
      // in discesa accelera, in salita arranca: come un ottovolante vero
      const y = curve.getPointAt(u, O).y;
      u = (u + ((13 + (27 - y) * 1.25) * dt) / len) % 1;
      for (let i = 0; i < CARS; i++) {
        const w = (((u - (i * 3.8) / len) % 1) + 1) % 1;
        curve.getPointAt(w, O);
        curve.getTangentAt(w, D);
        train.setMatrixAt(i, M.lookAt(D, new THREE.Vector3(), UP).setPosition(O));
      }
      train.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Casa degli orrori: la si ha di fronte uscendo dalla esse. */
function hauntedHouse() {
  const parts = [], glow = [];
  const box = (w, h, d, c, p, r) => parts.push(part(new THREE.BoxGeometry(w, h, d), c, { p, r }));
  box(30, 15, 14, '#5a3d8c', [0, 7.5, 0]);
  box(31.5, 1.2, 15.5, '#3a2568', [0, 15.4, 0]);
  for (const sg of [-1, 1]) {
    box(8, 23, 9, '#6b49a3', [sg * 13, 11.5, 1], [0, 0, sg * -0.035]);
    parts.push(part(new THREE.ConeGeometry(7.4, 11, 4), '#2b9c8c', { p: [sg * 12.7, 28, 1], r: [0, Math.PI / 4, sg * -0.09] }));
    glow.push(part(new THREE.CircleGeometry(2.1, 20), '#c8ff4a', { p: [sg * 6, 11, 7.1], s: [1.25, 1, 1] }), part(new THREE.CircleGeometry(0.8, 14), C.dark, { p: [sg * 5.6, 10.8, 7.16] }));
    glow.push(part(new THREE.PlaneGeometry(2.6, 3.4), '#ff9a3a', { p: [sg * 13, 16, 5.75] }), part(new THREE.PlaneGeometry(2.6, 3.4), '#ff9a3a', { p: [sg * 13, 8, 5.75] }));
  }
  parts.push(part(new THREE.ConeGeometry(11, 10, 4), '#2b9c8c', { p: [0, 21, 0], r: [0, Math.PI / 4, 0.05] }));
  glow.push(part(new THREE.PlaneGeometry(10, 6.4), '#8a1746', { p: [0, 3.2, 7.1] }));
  for (let i = 0; i < 5; i++) glow.push(part(new THREE.ConeGeometry(0.95, 2.2, 3), '#fff3d6', { p: [-4 + i * 2, 5.4, 7.3], r: [Math.PI, 0, 0] }));
  const g = new THREE.Group();
  const lamp = new THREE.Mesh(merge(glow), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  g.add(new THREE.Mesh(merge(parts), toon()), lamp);
  g.position.set(8, 0, -98);
  g.rotation.y = 0.35;
  return { group: g, update: (t) => lamp.material.color.setScalar(Math.sin(t * 2.1) * Math.sin(t * 9.7) > 0.72 ? 0.35 : 1) };
}

/** Bancarelle, pubblico, alberi con le lucine, palloncini, fili di lampadine e archi al neon degli autoscontri. */
function fair(track, bulbs, crowd) {
  const g = new THREE.Group(), rng = makeRng(31), lm = track.def.landmarks;
  const free = (x, z, r) => track.wallDist(x, z) > r
    && Math.hypot(x - lm.tent.x, z - lm.tent.z) > lm.tent.r + r && Math.hypot(x - lm.wheel.x, z - lm.wheel.z) > 22 + r
    && Math.hypot(x - lm.carousel.x, z - lm.carousel.z) > 13 + r && Math.hypot(x - 8, z + 98) > 19 + r;
  const taken = [];
  const clear = (x, z, r) => free(x, z, r) && taken.every((q) => Math.hypot(q[0] - x, q[1] - z) > r + q[2]);
  const place = (geo, all) => {
    const mat = toon(), M = new THREE.Matrix4();
    for (const spots of byZone(all)) {
      const m = new THREE.InstancedMesh(geo, mat, spots.length);
      spots.forEach(([x, y, z, a, s = 1], i) => m.setMatrixAt(i, M.makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z)));
      m.computeBoundingSphere();
      g.add(m);
    }
  };

  const stall = (a, b, prize) => merge([
    part(new THREE.BoxGeometry(7, 1.3, 3.6), a, { p: [0, 0.65, 0.4] }),
    part(new THREE.BoxGeometry(7, 4.6, 0.3), '#3a2568', { p: [0, 2.3, -1.9] }),
    ...[-3.3, 3.3].flatMap((x) => [part(new THREE.CylinderGeometry(0.12, 0.12, 4.6, 6), C.line, { p: [x, 2.3, 2] })]),
    ...Array.from({ length: 7 }, (_, i) => part(new THREE.BoxGeometry(1.05, 0.22, 5), i & 1 ? b : a, { p: [-3.15 + i * 1.05, 4.95, 0.2], r: [0.2, 0, 0] })),
    ...Array.from({ length: 6 }, (_, i) => part(new THREE.SphereGeometry(0.42, 6, 4), prize[i % prize.length], { p: [-2.6 + i * 1.04, 3.1 + (i & 1) * 0.5, -1.5] })),
    ...Array.from({ length: 4 }, (_, i) => part(new THREE.SphereGeometry(0.36, 6, 4), prize[(i + 1) % prize.length], { p: [-2.1 + i * 1.4, 1.65, 0.6] })),
  ]);
  const kinds = [stall('#ff3d55', '#fff3d6', ['#ffd21f', '#35e0ff', '#ff8ccf']), stall('#22b8a8', '#fff3d6', ['#ff8ccf', '#fff3d6', '#ff7a1f']), stall('#7a4be0', C.gold, ['#8dff9a', '#ff3d55', '#fff3d6'])];
  const stalls = [[], [], []];
  for (let s = 6, i = 0; s < track.length; s += 15) {
    if (s > 232 && s < 592) continue; // accanto al castello di legno non c'è pubblico
    for (const sg of [-1, 1]) {
      const h = track.roadHalfAt(s) + track.shoulderAt(s).r, p = track.at(s, sg * (h + 6.2));
      if (!clear(p.x, p.z, 4.6)) continue;
      const face = p.a + (sg > 0 ? Math.PI / 2 : -Math.PI / 2); // verso la pista
      stalls[i++ % 3].push([p.x, 0, p.z, face]);
      taken.push([p.x, p.z, 4.4]);
      for (const d of [-6.6, 6.6]) {
        const q = track.at(s + d, sg * (h + 2.6));
        if (rng() < 0.75 && track.wallDist(q.x, q.z) > 1.4) crowd.push([q.x, 0, q.z, face], [q.x + rng() - 0.5, 0, q.z + 1.3, face]);
      }
    }
  }
  kinds.forEach((k, i) => place(k, stalls[i]));

  const tree = merge([
    part(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6), '#6b4430', { p: [0, 1.2, 0] }),
    part(new THREE.IcosahedronGeometry(2.6, 1), '#2a8a78', { p: [0, 4.4, 0] }), part(new THREE.IcosahedronGeometry(1.8, 1), '#35a08a', { p: [0.6, 6.4, 0.3] }),
    ...Array.from({ length: 14 }, (_, i) => part(new THREE.OctahedronGeometry(0.24, 0), BULBS[i % 5], { p: [Math.cos(i * 2.4) * 2.6 * Math.cos(i * 0.5 - 3), 4.4 + Math.sin(i * 0.5 - 3) * 2.6, Math.sin(i * 2.4) * 2.6 * Math.cos(i * 0.5 - 3)] })),
  ]);
  const balloons = merge([
    ...[[0, 5.6, 0], [0.9, 5, 0.3], [-0.8, 5.1, 0.4], [0.2, 4.7, -0.9], [-0.3, 6.5, 0.2]].flatMap(([x, y, z], i) => [
      part(new THREE.SphereGeometry(0.62, 8, 6), ['#ff3d55', '#ffd21f', '#35e0ff', '#ff8ccf', '#8dff9a'][i], { p: [x, y, z], s: [1, 1.2, 1] }), beam([0, 1.2, 0], [x, y - 0.6, z], 0.05, C.line),
    ]),
    part(new THREE.BoxGeometry(1.2, 1.2, 1.2), '#ff8ccf', { p: [0, 0.6, 0] }),
  ]);
  const trees = [], bunches = [], { x0, z0, w, h } = track.grid;
  for (let k = 0; k < 2600 && trees.length < 130; k++) {
    const x = x0 - 60 + rng() * (w + 120), z = z0 - 60 + rng() * (h + 120);
    if (!clear(x, z, 5)) continue;
    taken.push([x, z, 4]);
    if (rng() < 0.17 && track.wallDist(x, z) < 26) bunches.push([x, 0, z, rng() * 6, 1.2]);
    else trees.push([x, 0, z, rng() * 6, 0.9 + rng() * 0.8]);
  }
  place(tree, trees);
  place(balloons, bunches);

  // fili di lampadine da un lato all'altro
  const poles = [], pools = [];
  for (const s of [22, 52, 110, 142, 626, 662, 726, 762, 1290, 1330, 1366]) {
    const p = track.at(s), hw = track.roadHalfAt(s) + track.shoulderAt(s).r + 1.1, tops = [];
    for (const sg of [-1, 1]) {
      const q = track.at(s, sg * hw);
      if (track.wallDist(q.x, q.z) < 0.3) continue; // qui si apre la scorciatoia: il palo starebbe in mezzo
      poles.push(part(new THREE.CylinderGeometry(0.18, 0.24, 9, 6), C.gold, { p: [q.x, 4.5, q.z] }));
      tops.push(q);
    }
    if (tops.length < 2) continue;
    for (let k = 0; k <= 14; k++) {
      const f = k / 14, q = track.at(s, -hw + 2 * hw * f), y = 9 - Math.sin(f * Math.PI) * 1.9;
      bulbs.add(q.x, y, q.z, 0.3);
      if (k < 14) { const q2 = track.at(s, -hw + 2 * hw * ((k + 1) / 14)); poles.push(beam([q.x, y + 0.2, q.z], [q2.x, 9 - Math.sin(((k + 1) / 14) * Math.PI) * 1.9 + 0.2, q2.z], 0.06, C.dark)); }
    }
    pools.push([p.x, p.z, '#352a1a']);
  }
  g.add(still(new THREE.Mesh(merge(poles), toon())));

  // archi al neon sopra gli autoscontri
  const neon = [];
  [812, 848, 884, 922].forEach((s, i) => {
    const hw = track.roadHalfAt(s) + track.shoulderAt(s).r + 1.1, col = i & 1 ? C.cyan : C.pink;
    const P = (l, y) => { const q = track.at(s, l); return [q.x, y, q.z]; };
    const pts = [[-hw, 0], [-hw, 7.5], [-hw + 3, 10], [hw - 3, 10], [hw, 7.5], [hw, 0]];
    for (let k = 0; k + 1 < pts.length; k++) neon.push(beam(P(...pts[k]), P(...pts[k + 1]), 0.5, col));
    const c = track.at(s);
    pools.push([c.x, c.z, i & 1 ? '#124652' : '#521a3a']);
  });
  g.add(glowMesh(neon));

  // pozze di luce sull'asfalto: cerchi che sfumano al nero, sommati al colore sotto
  const pos = [], col = [], K = new THREE.Color();
  for (const [x, z, c] of pools) {
    K.set(c);
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * 6.2832, b = ((k + 1) / 20) * 6.2832, R = 13;
      pos.push(x, 0.05, z, x + Math.cos(b) * R, 0.05, z + Math.sin(b) * R, x + Math.cos(a) * R, 0.05, z + Math.sin(a) * R);
      col.push(K.r, K.g, K.b, 0, 0, 0, 0, 0, 0);
    }
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.add(still(new THREE.Mesh(pg, additive({ vertexColors: true, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -36 }))));
  return g;
}

/** Il pubblico: due gruppi che saltellano a tempi alterni. */
function audience(crowd) {
  const g = new THREE.Group(), rng = makeRng(5), M = new THREE.Matrix4(), K = new THREE.Color();
  const body = merge([
    part(new THREE.CylinderGeometry(0.32, 0.46, 1.15, 6, 1, true), '#ffffff', { p: [0, 0.6, 0] }),
    part(new THREE.SphereGeometry(0.38, 6, 4), '#ffe0c4', { p: [0, 1.5, 0] }),
  ]);
  const mat = toon();
  const rows = [crowd.filter((_, i) => i % 2), crowd.filter((_, i) => !(i % 2))].map((half) => byZone(half).map((list) => {
    const m = new THREE.InstancedMesh(body, mat, list.length);
    list.forEach(([x, y, z, a], i) => {
      const s = 0.95 + rng() * 0.35;
      m.setMatrixAt(i, M.makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z));
      m.setColorAt(i, K.set(BULBS[Math.floor(rng() * 5)]));
    });
    m.computeBoundingSphere();
    g.add(m);
    return m;
  }));
  return { group: g, update: (t) => rows.forEach((zones, i) => zones.forEach((m) => { m.position.y = Math.abs(Math.sin(t * 4.2 + i * 1.57)) * 0.35; })) };
}

/** Fuochi d'artificio sullo sfondo e fari che spazzano il cielo dal tendone. */
function fireworks(track) {
  const B = 4, N = 80, pos = new Float32Array(B * N * 3), col = new Float32Array(B * N * 3), dirs = [], rng = makeRng(99);
  for (let i = 0; i < B * N; i++) {
    const y = rng() * 2 - 1, a = rng() * 6.2832, r = Math.sqrt(1 - y * y), k = 0.75 + rng() * 0.25;
    dirs.push([Math.cos(a) * r * k, y * k, Math.sin(a) * r * k]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const g = new THREE.Group();
  g.add(still(new THREE.Points(geo, new THREE.PointsMaterial({ size: 3, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))));
  const LIFE = 2.6, shots = Array.from({ length: B }, (_, i) => ({ t: i * 0.8, c: new THREE.Color(), x: 0, y: -500, z: 0 }));
  const { x, z } = track.def.landmarks.tent, lights = [];
  for (const [c, k] of [['#7a5cff', 1], ['#ff5cb8', -1]]) {
    const m = still(new THREE.Mesh(new THREE.CylinderGeometry(15, 0.8, 190, 14, 1, true).translate(0, 95, 0), additive({ color: c, opacity: 0.1, fog: false })));
    m.position.set(x + k * 40, 0, z + 34);
    g.add(m);
    lights.push([m, k]);
  }
  return {
    group: g,
    update(t, dt) {
      shots.forEach((s, b) => {
        s.t += dt;
        if (s.t > LIFE) {
          const a = rng() * 6.2832, d = 260 + rng() * 90;
          Object.assign(s, { t: 0, x: -30 + Math.cos(a) * d, y: 95 + rng() * 60, z: 20 + Math.sin(a) * d });
          s.c.set(BULBS[Math.floor(rng() * 5)]);
        }
        const R = 46 * (1 - Math.exp(-s.t * 2.4)), k = Math.max(0, 1 - s.t / LIFE) ** 1.3;
        for (let i = 0; i < N; i++) {
          const o = (b * N + i) * 3, q = dirs[b * N + i];
          pos[o] = s.x + q[0] * R; pos[o + 1] = s.y + q[1] * R - 7 * s.t * s.t; pos[o + 2] = s.z + q[2] * R;
          col[o] = s.c.r * k; col[o + 1] = s.c.g * k; col[o + 2] = s.c.b * k;
        }
      });
      geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
      for (const [m, k] of lights) m.rotation.set(Math.sin(t * 0.35 * k + k) * 0.45, 0, Math.cos(t * 0.28 + k * 2) * 0.45);
    },
  };
}

export function buildLunaView(track) {
  const group = new THREE.Group(), bulbs = new Bulbs(), crowd = [];
  group.add(nightSky(), ground(track), roads(track), rails(track, bulbs), trestle(track), gate(track, bulbs), boostPads(track));
  group.add(still(new THREE.Mesh(merge(track.ramps.flatMap((r) => rampParts(track, r, { color: C.kerbA, accent: C.gold, stripes: 5 }))), toon())));
  const rides = [circus(track, bulbs, crowd), ferrisWheel(track), carousel(track, bulbs), skyCoaster(track), hauntedHouse(), fireworks(track)];
  group.add(fair(track, bulbs, crowd));
  rides.push(audience(crowd));
  for (const r of rides) group.add(r.group);
  bulbs.build(group);
  let t = 0;
  const update = (dt) => {
    t += dt;
    bulbs.update(t);
    for (const r of rides) r.update(t, dt);
  };
  update(0);
  group.userData.update = update;
  return group;
}
