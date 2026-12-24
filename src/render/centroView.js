import * as THREE from 'three';
import { wallLoops } from './trackView.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, toon } from './geo.js';
import { boostPads } from './royalView.js';
import { ease, flatMesh, racingLine, solidMesh, still, waterMaterial } from './scenery.js';
import { makeWater, polyDist } from './centroWater.js';
import { greens } from './centroMap.js';
import { canvasTexture, cityBlocks, TexPaint } from './centroCity.js';
import { landmarks } from './centroLandmarks.js';
import { life, northSky } from './centroLife.js';

// Monza Centro: le vie vere, in scala 1:1. Qui ci sono terreno, fiume, strade, ponti e parapetti; i palazzi
// stanno in centroCity.js, i monumenti in centroLandmarks.js, la gente e tutto quello che si muove in centroLife.js.
export const CENTRO_THEME = {
  road: '#6f6b7c', roadB: '#696575', rubber: '#5d596b', line: '#fff8e6',
  red: '#d92f3f', white: '#fff8ee', gold: '#ffc62b', dark: '#2b2233', // Monza è biancorossa
  paving: ['#d9cbb8', '#d2c3af', '#dfd2c0'], quay: '#c9b79f', quayB: '#bba88f', quayLow: '#7d8f7c',
  grass: ['#8fc65a', '#85bb52', '#9bd064'],
  wall: '#f3e9da', wallTop: '#ddd0bf', wallBack: '#b7a797', granite: '#cfc6bd', iron: '#2f4a44',
  sky: { top: '#2c7fd6', mid: '#86c4ee', low: '#dcedf3' },
  light: { sky: '#fff9ee', ground: '#bfa08e', hemi: 1.75, sun: '#fff0cc', power: 2.2, pos: [-45, 70, 42] },
  fog: [230, 1000],
  far: 1500,
};
const C = CENTRO_THEME;
export const WATER_Y = -3.8;
const BED = -6;
const REGION = { x0: -240, z0: -480, x1: 480, z1: 576 };

/** Dove la strada è pavimentata in pietra: le vie pedonali del centro storico. */
export const stony = (s) => s > 1960 || s < 566 || (s > 1066 && s < 1490);
/** I quattro ponti sul Lambro: dove cominciano, dove finiscono e quanti archi hanno. */
export function bridges(track, water) {
  const out = [];
  for (const [s0, arches] of [[805, 2], [1033, 3], [1560, 2], [1770, 2]]) {
    const wet = [];
    for (let s = s0 - 32; s < s0 + 32; s += 1) for (const l of [-10, 0, 10]) { const p = track.at(s, l); if (water(p.x, p.z) < 0.5) wet.push(s); }
    out.push({ s0, arches, from: Math.min(...wet) - 1, to: Math.max(...wet) + 2 });
  }
  return out;
}

/** Quota del terreno: piatto, ma sale con la strada dove comincia un ponte. */
function groundHeight(track) {
  const up = track.pts.filter((p, i) => i % 2 === 0 && p.y > 0.03);
  return (x, z) => {
    let bd = 1e9, y = 0;
    for (const p of up) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; y = p.y; } }
    if (bd > 27 * 27) return -0.12;
    const wd = track.wallDist(x, z);
    return wd < 0.4 ? y - 0.7 : (y - 0.1) * (1 - ease((wd - 0.6) / 9)) - 0.12;
  };
}

/** Terreno a maglie: fitte dove c'è acqua, verde o salita, larghe nel resto. Lungo il fiume, i muri di sponda. */
function terrain(track, water, height) {
  const paint = new FlatPaint(), rng = makeRng(4), parks = greens(), BIG = 24, T = 3;
  const boxes = parks.map((p) => [Math.min(...p.map((q) => q.x)), Math.max(...p.map((q) => q.x)), Math.min(...p.map((q) => q.z)), Math.max(...p.map((q) => q.z))]);
  const green = (x, z) => parks.some((p, i) => { const b = boxes[i]; return x > b[0] && x < b[1] && z > b[2] && z < b[3] && polyDist(x, z, p) < 0; });
  const pick = (set) => set[Math.floor(rng() * set.length)];
  for (let bz = REGION.z0; bz < REGION.z1; bz += BIG) for (let bx = REGION.x0; bx < REGION.x1; bx += BIG) {
    const cx = bx + BIG / 2, cz = bz + BIG / 2, w = water(cx, cz);
    const flat = w > 22 && [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].every(([a, b]) => height(bx + a * BIG, bz + b * BIG) < -0.1);
    const park = boxes.some((b) => bx + BIG > b[0] && bx < b[1] && bz + BIG > b[2] && bz < b[3]);
    if (flat && !park) {
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = bx + i * 12, z = bz + j * 12; paint.quad([x, -0.12, z], [x, -0.12, z + 12], [x + 12, -0.12, z + 12], [x + 12, -0.12, z], pick(C.paving)); }
      continue;
    }
    for (let z = bz; z < bz + BIG; z += T) for (let x = bx; x < bx + BIG; x += T) {
      const c = [[x, z], [x, z + T], [x + T, z + T], [x + T, z]].map(([a, b]) => ({ x: a, z: b, d: water(a, b) }));
      if (c.every((q) => q.d <= 0)) continue;
      const mid = water(x + T / 2, z + T / 2), col = green(x + T / 2, z + T / 2) ? pick(C.grass) : mid < 3 ? C.quay : pick(C.paving);
      const poly = [], cut = [];
      c.forEach((a, i) => {
        const b = c[(i + 1) % 4];
        if (a.d > 0) poly.push(a);
        if (a.d > 0 !== b.d > 0) { const t = a.d / (a.d - b.d), q = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; poly.push(q); cut.push(q); }
      });
      const V = poly.map((q) => [q.x, height(q.x, q.z), q.z]);
      for (let i = 1; i + 1 < V.length; i++) paint.quad(V[0], V[i], V[i + 1], V[i + 1], col);
      for (let i = 0; i + 1 < cut.length; i += 2) {
        const a = cut[i], b = cut[i + 1], ya = height(a.x, a.z), yb = height(b.x, b.z);
        const W = (q, y) => [q.x, y, q.z];
        paint.quad(W(a, ya), W(b, yb), W(b, -2.9), W(a, -2.9), (Math.floor(x / T) + Math.floor(z / T)) & 1 ? C.quay : C.quayB);
        paint.quad(W(a, -2.9), W(b, -2.9), W(b, BED), W(a, BED), C.quayLow);
      }
    }
  }
  const { x0, z0, x1, z1 } = REGION, F = 1700, far = (a, b, c, d) => paint.quad([a, -0.2, b], [a, -0.2, d], [c, -0.2, d], [c, -0.2, b], '#a9c48f');
  far(-F, -F, F, z0); far(-F, z1, F, F); far(-F, z0, x0, z1); far(x1, z0, F, z1);
  return solidMesh(paint);
}

const FLAT = [0, 1, 0];
const tapeMesh = (paint, tex, rank) => still(new THREE.Mesh(paint.geometry(), new THREE.MeshBasicMaterial({
  map: tex, vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -rank, polygonOffsetUnits: -rank * 6,
})));

/** Lastricato: cubetti di porfido e due guide di granito, come in via Italia. */
function stoneTexture() {
  return canvasTexture(1024, 512, (g, W, H) => {
    const rng = makeRng(31), tones = ['#b39d93', '#a8928a', '#bda89c', '#ad9a96', '#b8a08f', '#a38f8b'];
    g.fillStyle = '#94817b'; g.fillRect(0, 0, W, H);
    for (let r = 0; r < H / 16; r++) for (let c = -1; c < W / 22 + 1; c++) {
      const arc = Math.abs(((c * 22) % 176) - 88) / 88; // a ventaglio
      g.fillStyle = tones[Math.floor(rng() * tones.length)];
      g.fillRect(c * 22 + (r & 1) * 11 + 1, ((r * 16 + arc * 14) % H) + 1, 20, 14);
    }
    for (const x of [300, 660]) {
      g.fillStyle = '#8f8580'; g.fillRect(x - 3, 0, 70, H);
      for (let k = 0; k < 4; k++) { g.fillStyle = ['#d9d1c6', '#cfc6bb', '#dfd8cd', '#d3cabf'][k]; g.fillRect(x, k * 128 + 2, 64, 124); }
    }
    g.fillStyle = '#c4bab0'; for (let k = 0; k < 8; k++) g.fillRect(500, k * 64 + 2, 24, 60);
  }, true);
}
/** Acciottolato della scorciatoia: sassi di fiume e una guida di lastre in mezzo. */
function cobbleTexture() {
  return canvasTexture(512, 512, (g, W, H) => {
    const rng = makeRng(8), tones = ['#cdbfae', '#b9ab9d', '#ded3c3', '#a89c93', '#c7ab95', '#bdb7ad'];
    g.fillStyle = '#8f8276'; g.fillRect(0, 0, W, H);
    for (let j = 0; j < 22; j++) for (let i = 0; i < 20; i++) {
      const x = (i + 0.5 + (j & 1) * 0.5) * 25.6 + (rng() - 0.5) * 6, y = (j + 0.5) * 23.3 + (rng() - 0.5) * 5, r = 10 + rng() * 3;
      g.fillStyle = tones[Math.floor(rng() * tones.length)];
      for (const [a, b] of [[0, 0], [W, 0], [0, H], [-W, 0], [0, -H]]) { g.beginPath(); g.ellipse(x + a, y + b, r, r * 0.8, rng() * 3, 0, 7); g.fill(); }
    }
    for (let k = 0; k < 4; k++) { g.fillStyle = k & 1 ? '#e3dbcf' : '#d8cfc2'; g.fillRect(216, k * 128 + 2, 80, 124); }
  }, true);
}

/** Strade: porfido nelle vie pedonali, asfalto con le strisce nelle altre; cordoli biancorossi in curva. */
function roads(track) {
  const { pts, n, ds } = track, verge = new FlatPaint(), tar = new FlatPaint(), marks = new FlatPaint(), stone = new TexPaint(), cob = new TexPaint();
  const V = (p, s, l, dy = 0) => [p.x - Math.cos(p.a) * l, track.heightAt(s, l) + dy, p.z + Math.sin(p.a) * l], line = racingLine(track, 5);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], sp = i * ds, sq = sp + ds, sm = sp + ds / 2, alt = (i >> 2) & 1, old = stony(sm);
    const strip = (paint, a0, a1, b0, b1, col, dy = 0) => paint.quad(V(p, sp, a0, dy), V(q, sq, b0, dy), V(q, sq, b1, dy), V(p, sp, a1, dy), col);
    if (old) {
      const v0 = sp / 8.5, v1 = sq / 8.5;
      stone.quad(V(p, sp, -p.rw), V(q, sq, -q.rw), V(q, sq, 0), V(p, sp, 0), FLAT, alt ? '#ffffff' : '#f6f2f0', [0, v0], [0, v1], [0.5, v1], [0.5, v0]);
      stone.quad(V(p, sp, 0), V(q, sq, 0), V(q, sq, q.rw), V(p, sp, p.rw), FLAT, alt ? '#ffffff' : '#f6f2f0', [0.5, v0], [0.5, v1], [1, v1], [1, v0]);
    } else {
      strip(tar, -p.rw, 0, -q.rw, 0, alt ? C.road : C.roadB); strip(tar, 0, p.rw, 0, q.rw, alt ? C.road : C.roadB);
      if (i % 5 < 3) strip(marks, -0.14, 0.14, -0.14, 0.14, C.line, 0.03);
      const u = line[i], w = line[(i + 1) % n];
      for (const o of [-1.25, 1.25]) strip(marks, u + o - 0.45, u + o + 0.45, w + o - 0.45, w + o + 0.45, C.rubber, 0.02);
    }
    for (const sd of [-1, 1]) {
      const wp = (sd < 0 ? p.sl : p.sr) + 0.5, wq = (sd < 0 ? q.sl : q.sr) + 0.5;
      strip(verge, sd * p.rw, sd * (p.rw + wp), sd * q.rw, sd * (q.rw + wq), (i >> 1) & 1 ? '#e6dccd' : '#ded3c3');
      const bend = Math.abs(p.k) > 0.004 || Math.abs(q.k) > 0.004, w = bend ? 1.1 : 0.35;
      strip(marks, sd * (p.rw - w), sd * p.rw, sd * (q.rw - w), sd * q.rw, bend ? ((i >> 1) & 1 ? C.red : C.white) : C.line, 0.03);
      if (!track.hasWallAt(sm, sd)) strip(marks, sd * (p.rw + wp - 1), sd * (p.rw + wp), sd * (q.rw + wq - 1), sd * (q.rw + wq), (i >> 1) & 1 ? C.gold : C.dark, 0.05);
    }
  }
  // la scorciatoia
  const c = track.cut.pts, h = track.cutHalf + 0.5, K = (p, l, dy = 0.004) => [p.x - Math.cos(p.a) * l, (p.y ?? 0) + dy, p.z + Math.sin(p.a) * l];
  for (let i = 0; i + 1 < c.length; i++) {
    const v0 = (i * track.cut.ds) / 11, v1 = ((i + 1) * track.cut.ds) / 11;
    cob.quad(K(c[i], -h), K(c[i + 1], -h), K(c[i + 1], h), K(c[i], h), FLAT, '#ffffff', [0, v0], [0, v1], [1, v1], [1, v0]);
  }
  for (const u of track.def.shortcut.pads) { // pannelli turbo larghi quanto la via
    const at = (o, l) => K(track.cutAt(u + o / track.cut.length), l, 0.07), H = track.cutHalf - 0.6;
    marks.quad(at(-3.4, -H), at(3.4, -H), at(3.4, H), at(-3.4, H), '#2b2150');
    for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) {
      const a = -3 + k * 1.6, L = (o, l) => { const q = at(o, l); return [q[0], q[1] + 0.03, q[2]]; };
      marks.quad(L(a, sd * H), L(a + 1.1, 0), L(a + 1.9, 0), L(a + 0.8, sd * H), k & 1 ? '#ffd21f' : '#ff7a1f');
    }
  }
  const tile = (s0, s1, l0, l1, col, dy = 0.05) => { const a = (s, l) => { const p = track.at(s, l); return [p.x, p.y + dy, p.z]; }; marks.quad(a(s0, l0), a(s1, l0), a(s1, l1), a(s0, l1), col); };
  for (let r = 0; r < 3; r++) for (let k = 0; k < 22; k++) tile(r - 1.5, r - 0.5, -11 + k, -10 + k, (r + k) & 1 ? C.dark : C.white);
  for (let i = 0; i < 8; i++) { const s = -4.1 - i * 4.5, l = i % 2 ? 3.4 : -3.4; tile(s, s + 0.25, l - 1.5, l + 1.5, C.line); tile(s - 1.2, s, l - 1.5, l - 1.25, C.line); tile(s - 1.2, s, l + 1.25, l + 1.5, C.line); }
  for (const s of [576, 712, 975, 1700, 1812, 1948]) for (let k = 0; k < 9; k++) tile(s, s + 3.4, -7.6 + k * 1.8, -6.7 + k * 1.8, C.line, 0.04); // strisce pedonali
  for (const z of track.tricks) for (let k = 0; k < 3; k++) {
    const s = z.from + k * 2.6, a = (o, l) => { const p = track.at(s + o, l); return [p.x, p.y + 0.06, p.z]; }, col = k & 1 ? '#ff7a1f' : C.gold;
    marks.quad(a(0, -7), a(1.6, 0), a(0.6, 0), a(-1, -7), col); marks.quad(a(1.6, 0), a(0, 7), a(-1, 7), a(0.6, 0), col);
  }
  return [flatMesh(verge, 2), tapeMesh(cob, cobbleTexture(), 1), flatMesh(tar, 3), tapeMesh(stone, stoneTexture(), 3), flatMesh(marks, 4)];
}

/** Fianchi della strada: archi dei ponti, e il muro giallo e nero dove il parapetto manca. */
function flanks(track, water) {
  const paint = new FlatPaint(), list = bridges(track, water);
  const edge = (s, sd) => { const sh = track.shoulderAt(s); return track.at(s, sd * (track.roadHalfAt(s) + (sd < 0 ? sh.l : sh.r) + 0.55)); };
  const P = (p, y) => [p.x, y, p.z];
  for (const b of list) {
    const N = Math.round((b.to - b.from) * 1.5), arch = (s) => {
      const t = (((s - b.from) / (b.to - b.from)) * b.arches) % 1, q = Math.min(1, Math.abs(2 * t - 1) / 0.86);
      const top = track.at(s, 0).y - 1.25, spring = -3.4;
      return Math.abs(2 * t - 1) > 0.86 ? BED : spring + (top - spring) * Math.sqrt(1 - q * q);
    };
    for (let i = 0; i < N; i++) {
      const s0 = b.from + ((b.to - b.from) * i) / N, s1 = b.from + ((b.to - b.from) * (i + 1)) / N, m = (s0 + s1) / 2, y = arch(m);
      for (const sd of [-1, 1]) {
        const p = edge(s0, sd), q = edge(s1, sd);
        paint.quad(P(p, p.y), P(q, q.y), P(q, y), P(p, y), i % 3 ? C.granite : '#c2b8ae');
        paint.quad(P(p, y + 0.55), P(q, y + 0.55), P(edge(s1, sd * 1.012), y), P(edge(s0, sd * 1.012), y), '#e6ded3');
      }
      const l0 = edge(s0, -1), l1 = edge(s1, -1), r0 = edge(s0, 1), r1 = edge(s1, 1);
      paint.quad(P(l0, y), P(l1, arch(m)), P(r1, arch(m)), P(r0, y), '#8f857e');
      if (i) { const yb = arch(s0 - 0.01 - (s1 - s0) / 2); paint.quad(P(l0, y), P(r0, y), P(r0, yb), P(l0, yb), '#a0968d'); }
    }
  }
  for (const e of track.def.openEdges) for (let s = e.from; s < e.to; s += 1) {
    const p = edge(s, e.side), q = edge(s + 1, e.side), k = Math.floor(s / 2) & 1, over = list.some((b) => s > b.from && s < b.to - 1);
    paint.quad(P(p, p.y), P(q, q.y), P(q, q.y - 0.8), P(p, p.y - 0.8), k ? C.gold : C.dark);
    if (!over) paint.quad(P(p, p.y - 0.8), P(q, q.y - 0.8), P(q, BED), P(p, BED), k ? C.quay : C.quayB);
  }
  return solidMesh(paint);
}

/** Il parapetto si vede dove il muro c'è davvero. */
export function wallShown(track, x, z) {
  const q = track.locate(x, z, -1, false);
  return track.hasWallAt(q.s, q.lat);
}
/** Parapetti di granito con la fascia biancorossa; lungo l'acqua, ringhiera di ferro su un muretto. */
function guardrails(track, water) {
  const paint = new FlatPaint(), H = 1.3, W = 0.6;
  for (const loop of wallLoops(track)) {
    const m = loop.filter((_, i) => i % 3 === 0).map(([x, z]) => {
      const q = track.locate(x, z, -1, false), k = track.wallNormal(x, z);
      return { x, z, y: track.heightAt(q.s, q.lat), ox: x - k.x * W, oz: z - k.z * W, ix: x + k.x * 0.03, iz: z + k.z * 0.03, on: wallShown(track, x, z), wet: water(x - k.x * 2, z - k.z * 2) < 0.4 };
    });
    let run = 0;
    m.forEach((a, i) => {
      const b = m[(i + 1) % m.length], last = run;
      run += Math.hypot(b.x - a.x, b.z - a.z);
      if (!a.on || !b.on) return;
      const P = (o, u, y) => [o[`${u}x`] ?? o.x, o.y + y, o[`${u}z`] ?? o.z], q = (u, y0, y1, c) => paint.quad(P(a, u, y0), P(a, u, y1), P(b, u, y1), P(b, u, y0), c);
      const col = Math.floor(run / 5) & 1 ? C.red : C.white, top = a.wet ? 0.75 : H;
      q('', -0.2, top, C.wall);
      q('i', top - 0.62, top - 0.18, col);
      paint.quad(P(a, '', top), P(a, 'o', top), P(b, 'o', top), P(b, '', top), C.wallTop);
      paint.quad(P(a, 'o', top), P(a, 'o', -2.4), P(b, 'o', -2.4), P(b, 'o', top), C.wallBack);
      if (!a.wet) return;
      q('', 1.32, 1.44, C.iron); q('o', 1.32, 1.44, C.iron); q('', 0.98, 1.05, C.iron);
      if (Math.floor(run / 1.4) !== Math.floor(last / 1.4)) { const d = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = ((b.x - a.x) / d) * 0.1, uz = ((b.z - a.z) / d) * 0.1; paint.quad([a.x - ux, a.y + top, a.z - uz], [a.x + ux, a.y + top, a.z + uz], [a.x + ux, a.y + 1.62, a.z + uz], [a.x - ux, a.y + 1.62, a.z - uz], C.iron); }
    });
  }
  return solidMesh(paint);
}

function river(time) {
  const g = new THREE.PlaneGeometry(420, 1300).rotateX(-Math.PI / 2).translate(190, WATER_Y, 40);
  const m = still(new THREE.Mesh(g, waterMaterial(time, { base: '#3f9aa8', light: '#7cc9bd', foam: '#f2fffb', scale: 2.6, speed: 1.2 })));
  m.name = 'lambro';
  return m;
}

export function buildCentroView(track) {
  const group = new THREE.Group(), time = { value: 0 }, water = makeWater(track), height = groundHeight(track);
  const near = (x, z) => Math.min(track.wallDist(x, z), track.locateCut(x, z).dist - track.cutHalf);
  const ctx = { track, water, height, near, time, C };
  group.add(terrain(track, water, height), river(time), ...roads(track), flanks(track, water), guardrails(track, water), cityBlocks(near), boostPads(track), northSky(C));
  const marks = landmarks(ctx);
  group.add(marks.group);
  life(group, ctx, marks.moving);
  return group;
}
