import * as THREE from 'three';
import { insideTest, wallLoops } from './trackView.js';
import { segDist } from '../sim/track.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, loft, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import { boostPads } from './royalView.js';
import {
  alive, arrowBoards, ball, beam, bends, birds, box, Cloth, clothMaterial, cone, cyl, drift, ease, flatMesh, glowMesh, grandstand, hang, hopToon,
  hotAirBalloons, ico, lineUp, noise2, outside, person, placed, racingLine, ridged, risers, scatter, skyAdd, skyClouds, skyDiscs, skyDome,
  solidMesh, still, swayToon, TAU, toonMesh, waterMaterial,
} from './scenery.js';

// Laguna Secca: una laguna veneta rimasta senz'acqua sotto un sole a picco. Il fondo è fango crepato e sale, con
// le barene dove passavano i canali; la strada corre sugli argini e le barche sono rimaste dov'erano.
export const LAGUNA_THEME = {
  road: '#6f6478', roadB: '#695e72', rubber: '#584e64',
  line: '#fff6e2', kerb: ['#12a59d', '#fff6e2', '#ff6f4e'],
  verge: '#e7c793', vergeB: '#dcba85',
  mud: ['#c48f63', '#d5a677'], salt: '#f8ead2', marsh: ['#c9aa4e', '#a99b4c'], bank: ['#cf9a63', '#bf8653'], hill: ['#dcb553', '#c7a748'], rock: '#ad6d4c',
  wood: '#a87349', woodB: '#946140', woodDark: '#5f3d2c', pale: '#cda377',
  red: '#e8433f', white: '#fff6e2', teal: '#12a59d', tealDark: '#0c6f74', gold: '#ffc531', coral: '#ff6f4e', dark: '#2b2140', rust: '#a5472f',
  stone: '#f3e3cb', stoneB: '#dfc8ab', stoneDark: '#a98a78',
  sky: { top: '#1689bd', mid: '#7fd0d2', low: '#ffe3b5' },
  light: { sky: '#fff0d6', ground: '#b57f5c', hemi: 1.8, sun: '#fff0c4', power: 2.35, pos: [-60, 74, 40] },
  fog: [230, 1150],
  far: 1500,
};
const C = LAGUNA_THEME;
const SUN = new THREE.Vector3(-0.62, 0.42, 0.66).normalize();
const BED = -6;      // il fondo, come nella simulazione
const RAIL_H = 1.35, RAIL_W = 0.5;
const PEOPLE = [C.red, C.coral, C.gold, C.white, C.teal, '#3f8be8', '#ff9ec0'];

// i canali restati profondi: qui il fondo si vede dall'orlo della strada, e si cade
const CANALS = [[172, -46, 170, -72, 11], [170, -72, 216, -118, 22], [216, -118, 320, -160, 46], [24, -98, -14, -93, 15], [-14, -93, -70, -78, 13]];
const ISLES = [{ x: 92, z: 74, r: 34, h: 7 }, { x: -86, z: 176, r: 17, h: 5 }];
const PANS = { x: -76, z: 92, a: 0.06 };          // le saline
const POOL = { x: 44, z: 128, r: 17 };            // l'ultima pozza
const WHALE = { x: 74, z: 158, a: 0.5 };
const LIGHT = { x: 158, z: 14 };

const mix = (a, b, t) => a + (b - a) * t;

/** Il rilievo: argini attorno alla strada, barene sul fondo, l'isola del Cavatappi e i canali scavati. */
function makeLand(track) {
  const { pts, ds, def, cut } = track;
  const g = track.grid, rim = (x, z) => ease((Math.min(x - g.x0, g.x0 + g.w * g.cell - x, z - g.z0, g.z0 + g.h * g.cell - z) + 98) / 60);
  const inside = insideTest(track), marsh = noise2(41), dune = noise2(8);
  const openness = (s, side) => {
    let o = 0;
    for (const e of def.openEdges) if (e.side === side) o = Math.max(o, ease((s - e.from) / 6) * (1 - ease((s - e.to + 6) / 6)));
    return o;
  };
  const near = [];
  for (let i = 0; i < pts.length; i += 3) {
    const p = pts[i], s = i * ds, sh = track.shoulderAt(s);
    near.push({ x: p.x, z: p.z, y: p.y, a: p.a, s, sin: Math.sin(p.a), cos: Math.cos(p.a), w: [p.rw + sh.l, p.rw + sh.r], o: [openness(s, -1), openness(s, 1)], fall: 11 + (p.y - BED) * 1.45 });
  }
  const at = (x, z) => {
    let bd = Infinity, p = near[0], top = BED;
    for (const q of near) {
      const dx = x - q.x, dz = z - q.z, d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; p = q; }
      if (d2 > 9000) continue;
      const k = dz * q.sin - dx * q.cos > 0 ? 1 : 0, d = Math.sqrt(d2) - q.w[k];
      let f = 1 - ease((d - 4) / q.fall);
      f *= 1 - q.o[k]; // dove il bordo è aperto non c'è argine: sotto si vede il canale
      top = Math.max(top, BED + (q.y - 0.3 - BED) * f);
    }
    const dx = x - p.x, dz = z - p.z, k = dz * p.sin - dx * p.cos > 0 ? 1 : 0;
    const s = track.wrapS(p.s + dx * p.sin + dz * p.cos), lat = dz * p.sin - dx * p.cos;
    const dm = Math.sqrt(bd) - p.w[k], wd = track.wallDist(x, z), c = track.locateCut(x, z);
    const roadY = track.heightAt(s, Math.max(-p.w[0], Math.min(p.w[1], lat)));
    // la pista di fango che dalla prua sale sul rettilineo
    if (c.t > 0.55) top = Math.max(top, BED + (track.cutAt(c.t).y - 0.3 - BED) * (1 - ease((c.dist - 9) / 15)));
    for (const i of ISLES) top = Math.max(top, BED + i.h * (1 - ease((Math.hypot(x - i.x, z - i.z) - i.r * 0.62) / (i.r * 0.38))));
    const low = 1 - ease((top - BED) / 1.4);
    const calm = Math.min(ease((Math.hypot(x - PANS.x, z - PANS.z) - 46) / 12), ease((Math.hypot(x - POOL.x, z - POOL.z) - POOL.r) / 14));
    let deep = 0;
    for (const [ax, az, bx, bz, r] of CANALS) deep = Math.max(deep, 1 - ease((segDist(x, z, { x: ax, z: az }, { x: bx, z: bz }).d - r) / 8));
    // barene: isolotti piatti divisi da canaletti tortuosi
    const flat = ease((marsh(x / 21, z / 21) * 0.75 + marsh(x / 9 + 40, z / 9) * 0.25 - 0.5) / 0.1) * calm * (1 - deep) * low * rim(x, z);
    top = Math.max(top, BED + flat * 1.5) + (dune(x / 13, z / 13) - 0.5) * (0.5 + 2.4 * ease((dm - 6) / 12) * (1 - low)) * (1 - deep);
    top = mix(top, BED, deep);
    let h = mix(top, roadY - 0.3, (1 - ease((dm - 2.5) / 9)) * (1 - p.o[k]));
    h = mix(h, BED, p.o[k] * (1 - ease((dm - 8) / 12))); // ai piedi della sponda aperta il canale è sempre sgombro
    if (wd < 0.2 && dm < 0.3) h = p.o[k] > 0.3 && dm > -9 ? BED : roadY - 1;
    else if (c.t > 0.56 && c.dist < 7.4) h = track.cutAt(c.t).y - 1;
    // l'argine del rettilineo non deve franare sulla pista di fango, che gli passa accanto più in basso
    if (c.t > 0.5 && wd > 0 && c.dist < 16) h = Math.min(h, mix(track.cutAt(c.t).y - 0.3, h, ease((c.dist - 9) / 7)));
    if (c.t < 0.57 && c.dist < 11) h = Math.min(h, BED + 0.4);
    return { h, s, lat, wd, dm, flat, low, deep, cut: c, brink: p.o[k] > 0 && dm < 60, inside: inside(x, z) };
  };
  return { at, h: (x, z) => at(x, z).h };
}

/** Fango crepato: una tessera ripetibile, con le zolle un po' diverse una dall'altra. */
function crackTexture() {
  const N = 512, G = 9, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N), rng = makeRng(17);
  const seeds = Array.from({ length: G * G }, () => [rng(), rng(), rng()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wx = x + Math.sin((y / N) * TAU * 5) * 3, wy = y + Math.sin((x / N) * TAU * 4) * 3;
    const u = (wx / N) * G, v = (wy / N) * G, iu = Math.floor(u), iv = Math.floor(v);
    let a = 9, b = 9, tone = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const q = seeds[((iv + j + G) % G) * G + ((iu + i + G) % G)];
      const d = Math.hypot(iu + i + 0.12 + q[0] * 0.76 - u, iv + j + 0.12 + q[1] * 0.76 - v);
      if (d < a) { b = a; a = d; tone = q[2]; } else if (d < b) b = d;
    }
    const e = b - a, crack = e < 0.075 ? 1 : 0, lip = e < 0.15 ? 1 : 0, o = (y * N + x) * 4;
    const k = 0.9 + tone * 0.1;
    img.data[o] = 255 * (crack ? 0.56 : lip ? 1 : k); img.data[o + 1] = 255 * (crack ? 0.44 : lip ? 1 : k); img.data[o + 2] = 255 * (crack ? 0.42 : lip ? 1 : k * 0.985); img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Terreno a maglia, tinto secondo quota e pendenza; le crepe si vedono solo sul fondo (`crack` da 0 a 1). */
function terrain(track, land) {
  const g = track.grid, T = 4, M = 104;
  const x0 = g.x0 - M, z0 = g.z0 - M, W = Math.ceil((g.w * g.cell + 2 * M) / T), H = Math.ceil((g.h * g.cell + 2 * M) / T);
  const v = [], K = Object.fromEntries(Object.entries({ m0: C.mud[0], m1: C.mud[1], salt: C.salt, g0: C.marsh[0], g1: C.marsh[1], b0: C.bank[0], b1: C.bank[1], h0: C.hill[0], h1: C.hill[1], rock: C.rock }).map(([k, c]) => [k, new THREE.Color(c)]));
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
    const edge = i === 0 || j === 0 || i === W || j === H;
    v.push(edge ? { h: BED, flat: 0, low: 1, deep: 0, dm: 200 } : land.at(x0 + i * T, z0 + j * T));
  }
  const n1 = noise2(3), n2 = noise2(22), pos = [], col = [], uv = [], crack = [], c = new THREE.Color(), U = 1 / 19;
  const shade = (q, x, z, slope) => {
    const a = n1(x / 34, z / 34), b = n2(x / 8, z / 8);
    c.lerpColors(K.m0, K.m1, b).lerp(K.salt, ease((a - 0.52) / 0.2) * 0.75);
    if (q.deep) c.lerp(K.m0, q.deep * 0.5);
    let k = 1;
    if (q.flat) { c.lerp(b > 0.5 ? K.g0 : K.g1, ease(q.flat * 1.3 - 0.2)); k = 1 - q.flat; }
    const up = ease((q.h - BED - 1.4) / 2);
    if (up > 0) {
      const top = ease((q.h - 7) / 7);
      c.lerp(top > b * 0.9 ? (a > 0.5 ? K.h0 : K.h1) : a > 0.5 ? K.b0 : K.b1, up).lerp(K.rock, up * ease((slope - 0.7) / 0.7));
      k *= 1 - up;
    }
    return k;
  };
  const put = (x, y, z, k) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); uv.push(x * U, z * U); crack.push(k); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const q = [v[j * (W + 1) + i], v[(j + 1) * (W + 1) + i], v[(j + 1) * (W + 1) + i + 1], v[j * (W + 1) + i + 1]];
    const x = x0 + i * T, z = z0 + j * T, hs = q.map((o) => o.h), slope = (Math.max(...hs) - Math.min(...hs)) / T;
    const P = [[x, z], [x, z + T], [x + T, z + T], [x + T, z]];
    const order = Math.abs(hs[0] - hs[2]) < Math.abs(hs[1] - hs[3]) ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3];
    for (const o of order) { const k = shade(q[o], P[o][0], P[o][1], slope); put(P[o][0], hs[o], P[o][1], k); }
  }
  // fuori dalla maglia il fondo continua piatto fino all'orizzonte
  const F = 1400, X1 = x0 + W * T, Z1 = z0 + H * T;
  c.lerpColors(K.m1, K.salt, 0.3);
  for (const [a, b, d, e] of [[-F, -F, F, z0], [-F, Z1, F, F], [-F, z0, x0, Z1], [X1, z0, F, Z1]]) for (const [x, z] of [[a, b], [a, e], [d, e], [a, b], [d, e], [d, b]]) put(x, BED, z, 1);
  const geo = new THREE.BufferGeometry();
  for (const [k, a, n] of [['position', pos, 3], ['color', col, 3], ['uv', uv, 2], ['crack', crack, 1]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  geo.computeVertexNormals();
  const map = crackTexture(), mat = toon({ side: THREE.DoubleSide, map });
  mat.addEventListener('dispose', () => map.dispose());
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = `attribute float crack; varying float vCrack;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCrack = crack;');
    sh.fragmentShader = `varying float vCrack;\n${sh.fragmentShader}`.replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(1.), texture2D(map, vMapUv).rgb, vCrack);');
  };
  mat.customProgramCacheKey = () => 'laguna-crepe';
  return still(new THREE.Mesh(geo, mat));
}

/** Strada, banchine di sabbia, cordoli, gommatura, griglia; dove manca la palizzata, il muro di sponda. */
function roads(track) {
  const { pts, n, ds } = track;
  const verge = new FlatPaint(), tar = new FlatPaint(), marks = new FlatPaint(), sides = new FlatPaint();
  const V = (p, s, l, dy = 0) => [p.x - Math.cos(p.a) * l, track.heightAt(s, l) + dy, p.z + Math.sin(p.a) * l];
  const line = racingLine(track, 5.5);
  for (let i = 0; i < n; i++) {
    const sp = i * ds, sq = sp + ds, sm = sp + ds / 2, j = (i + 1) % n, p = pts[i], q = pts[j], alt = (i >> 2) & 1;
    const strip = (paint, a, b, c, d, color, dy = 0) => paint.quad(V(p, sp, a, dy), V(q, sq, c, dy), V(q, sq, d, dy), V(p, sp, b, dy), color);
    const banked = track.bankAt(sp, p.rw).dy > 0.02 || track.bankAt(sq, q.rw).dy > 0.02, N = banked ? 8 : 2;
    const shp = track.shoulderAt(sp), shq = track.shoulderAt(sq);
    for (let k = 0; k < N; k++) { const a = -1 + (2 * k) / N, b = -1 + (2 * (k + 1)) / N; strip(tar, p.rw * a, p.rw * b, q.rw * a, q.rw * b, alt ? C.road : C.roadB); }
    for (const o of [-1.25, 1.25]) strip(marks, line[i] + o - 0.5, line[i] + o + 0.5, line[j] + o - 0.5, line[j] + o + 0.5, C.rubber, 0.02);
    const bend = p.k !== 0 || q.k !== 0;
    for (const sd of [-1, 1]) {
      const wp = sd < 0 ? shp.l : shp.r, wq = sd < 0 ? shq.l : shq.r, open = !track.hasWallAt(sm, sd), over = open ? 0 : 0.5, M = banked ? 3 : 1;
      for (let k = 0; k < M; k++) { const a = k / M, b = (k + 1) / M; strip(verge, sd * (p.rw + (wp + over) * a), sd * (p.rw + (wp + over) * b), sd * (q.rw + (wq + over) * a), sd * (q.rw + (wq + over) * b), alt ? C.verge : C.vergeB); }
      const w = bend ? 1.2 : 0.4;
      strip(marks, sd * (p.rw - w), sd * p.rw, sd * (q.rw - w), sd * q.rw, bend ? C.kerb[(i >> 1) % 3] : C.line, 0.03);
      if (!open) continue;
      // sponda di pietra d'Istria: fascia di pericolo in cima, poi blocchi e la riga scura dell'acqua che fu
      const a = V(p, sp, sd * (p.rw + wp)), b = V(q, sq, sd * (q.rw + wq)), y = (o, h) => [o[0], h, o[2]], zig = (i >> 1) & 1;
      sides.quad(a, b, y(b, b[1] - 0.9), y(a, a[1] - 0.9), zig ? C.gold : C.dark);
      let h0 = 0.9;
      for (const [h1, c0, c1] of [[4, C.stone, C.stoneB], [7, C.stoneB, C.stone]]) { sides.quad(y(a, a[1] - h0), y(b, b[1] - h0), y(b, b[1] - h1), y(a, a[1] - h1), zig ? c0 : c1); h0 = h1; }
      sides.quad(y(a, a[1] - h0), y(b, b[1] - h0), y(b, -2.5), y(a, -2.5), zig ? C.stone : C.stoneB);
      sides.quad(y(a, -2.5), y(b, -2.5), y(b, BED - 1), y(a, BED - 1), zig ? '#7f7a5a' : '#8b8562');
      strip(marks, sd * (p.rw + wp - 0.9), sd * (p.rw + wp), sd * (q.rw + wq - 0.9), sd * (q.rw + wq), zig ? C.gold : C.dark, 0.05);
    }
  }
  const P = (s, l, dy = 0.05) => { const p = track.at(s, l); return [p.x, p.y + dy, p.z]; };
  const tile = (s0, s1, l0, l1, color, dy = 0.05) => marks.quad(P(s0, l0, dy), P(s1, l0, dy), P(s1, l1, dy), P(s0, l1, dy), color);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 20; k++) tile(r - 1.5, r - 0.5, -10 + k, -9 + k, (r + k) & 1 ? C.dark : C.white);
  for (let i = 0; i < 8; i++) { // piazzole della griglia
    const s = -6 - i * 4.5 + 1.9, l = i % 2 ? 3.4 : -3.4;
    tile(s, s + 0.25, l - 1.5, l + 1.5, C.line); tile(s - 1.2, s, l - 1.5, l - 1.25, C.line); tile(s - 1.2, s, l + 1.25, l + 1.5, C.line);
  }
  for (const z of track.tricks) for (let k = 0; k < 3; k++) { // i dossi dell'acrobazia
    const s = z.from + k * 2.6, w = 7, color = k & 1 ? '#ff7a1f' : C.gold;
    marks.quad(P(s, -w, 0.06), P(s + 1.6, 0, 0.06), P(s + 0.6, 0, 0.06), P(s - 1, -w, 0.06), color);
    marks.quad(P(s + 1.6, 0, 0.06), P(s, w, 0.06), P(s - 1, w, 0.06), P(s + 0.6, 0, 0.06), color);
  }
  // frecce a terra verso le due scorciatoie: di qui si tira dritto
  const m = track.cutAt(0.02), r = track.ramps[0];
  const lead = (s, l, to, color) => {
    const o = track.at(s, l), a = Math.atan2(to.x - o.x, to.z - o.z), F = (f, c) => {
      const x = o.x + Math.sin(a) * f - Math.cos(a) * c, z = o.z + Math.cos(a) * f + Math.sin(a) * c, q = track.locate(x, z, -1, false);
      return [x, track.heightAt(q.s, q.lat) + 0.06, z];
    };
    marks.quad(F(-1.2, -2), F(1.2, 0), F(2.6, 0), F(0.2, -2), color);
    marks.quad(F(1.2, 0), F(-1.2, 2), F(0.2, 2), F(2.6, 0), color);
  };
  for (let k = 0; k < 4; k++) lead(1238 + k * 7, -4.5, m, k & 1 ? C.gold : C.teal);
  for (let k = 0; k < 3; k++) { // una dietro l'altra, sul prolungamento del pontile
    const d = 21 - k * 6.5, q = track.locate(r.a.x - r.ux * d, r.a.z - r.uz * d, -1, false);
    lead(q.s, q.lat, { x: r.b.x, z: r.b.z }, k & 1 ? C.teal : C.gold);
  }
  return [flatMesh(verge, 1), flatMesh(tar, 2), flatMesh(marks, 3), solidMesh(sides)];
}

/** I tratti dove il bordo è davvero un muro: palizzata sugli argini, murata dentro la nave (serve anche al test). */
export function railSegments(track) {
  const out = [], { ship } = track.def.shortcut;
  for (const loop of wallLoops(track)) {
    const m = loop.map(([x, z]) => {
      const q = track.locate(x, z, -1), n = track.wallNormal(x, z), inCut = q.cut >= 0;
      return { x, z, s: q.s, y: inCut ? track.cutAt(q.cut).y : track.heightAt(q.s, q.lat), ox: -n.x * RAIL_W, oz: -n.z * RAIL_W, ship: inCut && q.cut < ship.to, skip: !track.hasWallAt(q.s, q.lat) };
    });
    m.forEach((a, i) => { const b = m[(i + 1) % m.length]; if (!a.skip && !b.skip) out.push({ a, b }); });
  }
  return out;
}

/** Palizzata: tavole di due legni, corrimano, e ogni tanto una bricola con la testa bianca e rossa e il salvagente. */
function palisade(track, segs) {
  const paint = new FlatPaint(), posts = [], rings = [];
  let run = 0, next = 0, ringAt = 18;
  for (const { a, b } of segs) {
    if (a.ship || b.ship) continue;
    run += Math.hypot(b.x - a.x, b.z - a.z);
    const P = (p, dy, o = 0) => [p.x + p.ox * o, p.y + dy, p.z + p.oz * o], odd = Math.floor(run / 1.6) & 1;
    paint.quad(P(a, -0.2), P(b, -0.2), P(b, 0.95), P(a, 0.95), odd ? C.wood : C.woodB);
    paint.quad(P(a, 0.95), P(b, 0.95), P(b, RAIL_H), P(a, RAIL_H), Math.floor(run / 5) & 1 ? C.white : C.teal);
    paint.quad(P(a, RAIL_H), P(b, RAIL_H), P(b, RAIL_H, 1), P(a, RAIL_H, 1), C.pale);
    paint.quad(P(a, RAIL_H, 1), P(b, RAIL_H, 1), P(b, -2, 1), P(a, -2, 1), odd ? C.woodDark : C.woodB);
    if (run >= next) { next = run + 9; const q = P(a, -1, 0.6); posts.push([q[0], q[1], q[2], 1, run]); }
    if (run >= ringAt) { ringAt = run + 54; rings.push([a.x - a.ox * 0.15, a.y + 0.78, a.z - a.oz * 0.15, 1, Math.atan2(a.ox, a.oz)]); }
  }
  const post = merge([cyl(0.24, 0.3, 3, C.woodDark, 0, 1.5, 0, 7), cyl(0.26, 0.26, 0.34, C.red, 0, 2.85, 0, 7), cyl(0.2, 0.27, 0.4, C.white, 0, 3.2, 0, 7)]);
  const ring = merge(Array.from({ length: 8 }, (_, i) => part(new THREE.TorusGeometry(0.42, 0.13, 5, 4, TAU / 8), i & 1 ? C.white : C.coral, { r: [0, 0, (i * TAU) / 8] })));
  return [solidMesh(paint), scatter(post, posts), scatter(ring, rings)];
}

/** Il traghetto Miraggio, arenato di traverso: si entra dal portellone di poppa, si esce dalla prua aperta. */
function ferry(track, land, cloth, group) {
  const { cut, cutHalf } = track, { ship } = track.def.shortcut, len = cut.length;
  const o = track.cutAt(ship.from), L = (ship.to - ship.from) * len, W = cutHalf + 0.05, y0 = o.y, a = o.a;
  const g = [], glow = [], deck = new FlatPaint(), lines = new FlatPaint();
  // nel sistema della nave: z verso prua, x a sinistra, y dal ponte auto
  const at = (x, y, z) => [o.x + Math.sin(a) * z + Math.cos(a) * x, y0 + y, o.z + Math.cos(a) * z - Math.sin(a) * x];
  const quad = (paint, x0, z0, x1, z1, y, color) => paint.quad(at(x0, y, z0), at(x0, y, z1), at(x1, y, z1), at(x1, y, z0), color);
  const drop = BED - y0, HW = W + 0.95, TOP = 7.6, A = 11, B = L; // tetto da A a B: chi arriva in volo passa a cielo aperto
  // scafo: carena rossa, riga bianca, fianco color acqua
  g.push(loftPart([[-1, HW - 0.8, drop - 1, -3.4], [6, HW, drop - 1, -3.4], [L - 14, HW, drop - 1, -3.4], [L + 1, HW - 1.2, drop - 1, -3.4]], C.rust));
  g.push(loftPart([[-1.2, HW, -3.5, -2.9], [L + 1.2, HW, -3.5, -2.9]], C.white), loftPart([[-1.3, HW + 0.1, -2.95, -0.12], [L + 1.3, HW + 0.1, -2.95, -0.12]], C.teal));
  for (let k = 0; k < 9; k++) g.push(ball(0.5, k & 1 ? '#7f7a5a' : '#8b8562', HW * (k & 1 ? 1 : -1), drop + 1.4 + (k % 3) * 0.5, 6 + k * 8, [0.4, 1, 2.4])); // alghe seccate
  // murate: parapetto pieno, finestroni, fascia alta
  for (const s of [-1, 1]) {
    g.push(box(0.9, 2.1, L, C.white, s * (W + 0.45), 0.95, L / 2), box(1, 0.45, L, C.coral, s * (W + 0.45), 1.2, L / 2));
    g.push(box(0.9, 2.2, B - A, C.white, s * (W + 0.45), TOP - 1.1, (A + B) / 2), box(1, 0.35, B - A, C.teal, s * (W + 0.45), TOP - 1.6, (A + B) / 2));
    for (let z = A; z <= B; z += (B - A) / 11) g.push(box(0.8, TOP, 0.9, C.stoneB, s * (W + 0.45), TOP / 2, Math.min(B - 0.45, Math.max(A + 0.45, z))));
    for (let z = 1; z < A; z += 2.4) g.push(cyl(0.07, 0.07, 1.1, C.dark, s * (W + 0.45), 2.4, z, 5));
    g.push(box(0.12, 0.12, A, C.dark, s * (W + 0.45), 2.9, A / 2));
    glow.push(box(0.35, 0.22, B - A - 2, '#fff2b8', s * (W - 0.6), TOP - 0.32, (A + B) / 2));
  }
  // soffitto, ponte passeggeri, salone, plancia
  g.push(box(2 * HW + 0.6, 0.6, B - A, C.stone, 0, TOP + 0.3, (A + B) / 2), box(2 * HW + 0.8, 0.5, 0.5, C.gold, 0, TOP + 0.1, A), box(2 * HW + 0.8, 0.5, 0.5, C.gold, 0, TOP + 0.1, B));
  const cabin = (w, h, z0, z1, y, stripe) => {
    g.push(box(w, h, z1 - z0, C.white, 0, y + h / 2, (z0 + z1) / 2), box(w + 0.7, 0.35, z1 - z0 + 0.7, stripe, 0, y + h, (z0 + z1) / 2));
    for (let z = z0 + 1.6; z < z1 - 1; z += 2.6) g.push(box(w + 0.1, h * 0.38, 1.5, '#2f6f88', 0, y + h * 0.58, z));
    g.push(box(w - 1.2, h * 0.38, z1 - z0 + 0.1, '#2f6f88', 0, y + h * 0.58, (z0 + z1) / 2));
  };
  cabin(11.5, 3.2, 24, 70, TOP + 0.6, C.teal);
  cabin(9, 2.8, 44, 68, TOP + 3.8, C.coral);
  cabin(12.5, 2.6, 60, 66, TOP + 6.6, C.teal);
  // fumaiolo, albero, scialuppe, ringhiere
  g.push(cyl(1.7, 2.1, 6, C.coral, 0, TOP + 6.6, 34, 14), cyl(1.76, 1.85, 1.3, C.white, 0, TOP + 7.4, 34, 14), cyl(1.8, 1.8, 0.5, C.dark, 0, TOP + 9.6, 34, 14));
  g.push(cyl(0.16, 0.24, 9, C.dark, 0, TOP + 13, 62, 6), box(4, 0.16, 0.16, C.dark, 0, TOP + 15, 62), ball(0.4, C.red, 0, TOP + 17.6, 62));
  for (const s of [-1, 1]) {
    for (const z of [30, 40, 50]) g.push(ball(1, C.coral, s * (HW - 0.2), TOP + 2.2, z, [1, 0.8, 3.3], 10), box(1.5, 0.3, 5.6, C.white, s * (HW - 0.2), TOP + 2.5, z), box(0.2, 2, 0.2, C.dark, s * (HW - 0.6), TOP + 1.4, z - 2.4), box(0.2, 2, 0.2, C.dark, s * (HW - 0.6), TOP + 1.4, z + 2.4));
    g.push(box(0.1, 0.1, B - A, C.white, s * HW, TOP + 1.7, (A + B) / 2), box(0.1, 0.1, B - A, C.white, s * HW, TOP + 1.2, (A + B) / 2));
    for (let z = A; z < B; z += 3) g.push(box(0.1, 1.2, 0.1, C.white, s * HW, TOP + 1.1, z));
    cloth.bunting(at(s * 5, TOP + 6, 24), at(0, TOP + 15, 62), [C.red, C.gold, C.teal, C.white], 24, 1.4, 1);
  }
  for (let z = A + 4; z < B - 2; z += 6) g.push(box(2 * W, 0.4, 0.5, ((z - A - 4) / 6) & 1 ? C.teal : C.coral, 0, TOP - 0.2, z));
  for (const s of [-1, 1]) for (let z = A + 9; z < B - 3; z += 15.3) g.push(part(new THREE.TorusGeometry(0.6, 0.2, 6, 14), C.coral, { p: [s * (W - 0.05), TOP - 1.2, z], r: [0, Math.PI / 2, 0] }));
  // celata di prua, sollevata come una bocca aperta
  g.push(box(2 * HW, 0.9, 7, C.teal, 0, TOP + 3.1, B + 1.2, [-0.95, 0, 0]), box(2 * HW - 3, 0.3, 5.4, C.white, 0, TOP + 3.3, B + 1.75, [-0.95, 0, 0]));
  for (const s of [-1, 1]) g.push(...[beam([s * (HW - 0.6), TOP, B - 4], [s * (HW - 0.6), TOP + 4.6, B + 1.6], 0.35, C.gold)]);
  // ancora, catena e la scia nel fango
  g.push(...[-1, 1].flatMap((s) => [part(new THREE.TorusGeometry(1.1, 0.28, 6, 10, Math.PI), C.dark, { p: [s * (HW + 0.5), -1.6, L - 5], r: [Math.PI, Math.PI / 2, 0] }), box(0.3, 2.6, 0.3, C.dark, s * (HW + 0.5), -1.2, L - 5)]));
  // ponte auto e portellone tondo, che arriva dove arriva davvero il terreno solido
  const N = 14, back = -ship.from * len;
  for (let i = 0; i < N; i++) {
    const w = (u) => Math.sqrt(Math.max(0, 1 - u * u)) * cutHalf, u0 = 1 - i / N, u1 = 1 - (i + 1) / N, z = (u) => back - u * cutHalf;
    deck.quad(at(-w(u0), 0, z(u0)), at(-w(u1), 0, z(u1)), at(w(u1), 0, z(u1)), at(w(u0), 0, z(u0)), i & 1 ? C.gold : C.dark);
    for (const s of [-1, 1]) g.push(...skirt(at(s * w(u0), 0, z(u0)), at(s * w(u1), 0, z(u1)), 0.7, C.rust));
  }
  quad(deck, -W, back, W, 0, 0, '#7f8ba0');
  for (let z = 0; z < L; z += 4) quad(deck, -W - 0.5, z, W + 0.5, Math.min(L, z + 4), 0, (z / 4) & 1 ? '#7f8ba0' : '#8794a8');
  for (const x of [-W + 0.5, W - 0.5]) quad(lines, x - 0.2, 0, x + 0.2, L, 0.04, C.gold);
  for (let z = 6; z < L - 4; z += 9) { const p = (x, d) => at(x, 0.04, z + d); lines.quad(p(-1.6, 0), p(0, 2.4), p(0, 3.8), p(-1.6, 1.4), C.white); lines.quad(p(0, 2.4), p(1.6, 0), p(1.6, 1.4), p(0, 3.8), C.white); }
  // rampa di prua e pista di fango fino al rettilineo
  const v = (i, l, dy = 0) => { const p = cut.pts[i]; return [p.x - Math.cos(p.a) * l, p.y + dy, p.z + Math.sin(p.a) * l]; };
  const first = Math.round(ship.to * (cut.pts.length - 1));
  for (let i = first; i + 1 < cut.pts.length; i++) {
    const w = cutHalf + 0.5, steel = i < first + 4, alt = (i >> 1) & 1;
    if (steel) { deck.quad(v(i, -w), v(i + 1, -w), v(i + 1, w), v(i, w), i & 1 ? C.gold : C.dark); continue; }
    deck.quad(v(i, -w), v(i + 1, -w), v(i + 1, w), v(i, w), alt ? '#c08a5c' : '#b98355');
    const on = (k) => track.wallDist(cut.pts[k].x, cut.pts[k].z) > -8; // le carreggiate finiscono prima dell'asfalto
    if (on(i) && on(i + 1)) for (const x of [-2.6, -0.9, 1.4, 3]) lines.quad(v(i, x - 0.3, 0.03), v(i + 1, x - 0.3, 0.03), v(i + 1, x + 0.3, 0.03), v(i, x + 0.3, 0.03), '#9a6a45');
  }
  const mesh = (parts, mat) => still(new THREE.Mesh(merge(parts), mat));
  const local = (x, y, z) => at(x, y, z);
  group.add(mesh(placed(g.filter((q) => !q.world), o.x, y0, o.z, a), toon({ side: THREE.DoubleSide })), mesh(g.filter((q) => q.world), toon({ side: THREE.DoubleSide })));
  group.add(mesh(placed(glow, o.x, y0, o.z, a), new THREE.MeshBasicMaterial({ vertexColors: true })), flatMesh(deck, 1), flatMesh(lines, 3));
  const sign = (text, w, h, x, y, z, turn, opts) => { const q = local(x, y, z); hang(group, text, w, h, q[0], q[1], q[2], a + turn, opts); };
  sign('Miraggio', 11, 2.4, 0, TOP + 1.7, A - 0.2, 0, { bg: C.teal, fg: C.white, edge: C.gold });
  for (const s of [-1, 1]) sign('Miraggio', 15, 2, s * (HW + 0.16), -1.5, 16, -s * (Math.PI / 2), { bg: C.teal, fg: C.white });
  sign('Uscita', 5, 1.3, 0, TOP - 0.9, L - 8, 0, { bg: '#1c7a45', fg: C.white });
  // assi e puntelli che tengono dritta la nave
  const props = [];
  for (const s of [-1, 1]) for (let z = 8; z < L - 8; z += 11) { const p = at(s * (HW + 0.1), -1.4, z), q = at(s * (HW + 4.6), 0, z), gy = land.h(q[0], q[2]); if (gy < y0 - 3) props.push(beam([q[0], gy - 0.4, q[2]], p, 0.5, C.wood)); }
  if (props.length) group.add(toonMesh(props));
  return { smoke: at(0, TOP + 10, 34) };
}
const loftPart = (secs, color) => part(loft(secs.map(([z, w, a, b]) => ({ z, w, y0: a, y1: b })), 0.02), color);
/** Un pezzetto di bordo verticale già nel mondo. */
function skirt(a, b, h, color) {
  const p = new FlatPaint();
  p.quad(a, b, [b[0], b[1] - h, b[2]], [a[0], a[1] - h, a[2]], color);
  const g = p.geometry(true);
  g.world = true;
  return [g];
}

/** "Il Sorpasso": il pontile spezzato a metà del Cavatappi. */
function pier(track, group) {
  const r = track.ramps[0], a = Math.atan2(r.ux, r.uz), solid = rampParts(track, r, { color: C.wood, accent: C.gold, stripes: 3, stripe: 0.3 });
  const at = (f, x) => [r.b.x + r.ux * f + r.uz * x, r.b.z + r.uz * f - r.ux * x], y = r.b.y;
  // tavole penzolanti e pali che scendono nel canale, sotto il filo della rampa
  for (const x of [-3, -1, 1, 3]) { const q = at(0.8, x * 0.95); solid.push(cyl(0.28, 0.34, y - BED + 0.6, C.woodDark, q[0], (y + BED) / 2 - 0.3, q[1], 7)); }
  for (const [x, l, d] of [[-2.2, 2.2, 0.9], [0.2, 1.5, 1.2], [2.4, 2.6, 0.7]]) { const q = at(0.9, x); solid.push(box(1.2, 0.14, l, C.pale, q[0], y - 0.7, q[1], [d, a, 0])); }
  for (const s of [-1, 1]) { const q = at(-0.4, s * (r.half + 0.3)); solid.push(cyl(0.16, 0.2, y - BED + 2.6, C.red, q[0], (y + BED) / 2 + 1.3, q[1], 6), ball(0.32, C.white, q[0], y + 2.8, q[1])); }
  group.add(still(new THREE.Mesh(merge(solid), toon({ side: THREE.DoubleSide }))));
}

// --- modelli ----------------------------------------------------------------

/** Barca in secca, coricata su un fianco: `kind` = 'bragozzo' | 'sandolo' | 'motoscafo'. */
function boatModel(kind, hull, trim) {
  const g = [];
  if (kind === 'motoscafo') {
    g.push(part(loft([{ z: -4.6, w: 1.5, y0: 0.2, y1: 1.7 }, { z: 1, w: 1.6, y0: 0, y1: 1.7 }, { z: 4.4, w: 0.5, y0: 0.7, y1: 2.1 }], 0.25), hull), box(2.4, 1.3, 4, C.white, 0, 2.2, -1), box(2.5, 0.6, 3.4, '#2f6f88', 0, 2.4, -1), box(2.7, 0.2, 4.4, trim, 0, 2.95, -1), box(3.3, 0.22, 8, trim, 0, 1.55, -0.4));
  } else {
    const k = kind === 'sandolo' ? 0.7 : 1;
    g.push(part(loft([{ z: -4.4, w: 0.25, y0: 1.5, y1: 2.7 }, { z: -3, w: 1.3 * k, y0: 0.3, y1: 2 }, { z: 0, w: 1.9 * k, y0: 0, y1: 1.6 }, { z: 3, w: 1.4 * k, y0: 0.3, y1: 1.9 }, { z: 4.6, w: 0.25, y0: 1.6, y1: 2.9 }], 0.3), hull));
    g.push(part(loft([{ z: -4.3, w: 0.3, y0: 2.5, y1: 2.8 }, { z: -3, w: 1.42 * k, y0: 1.85, y1: 2.1 }, { z: 0, w: 2.02 * k, y0: 1.45, y1: 1.7 }, { z: 3, w: 1.5 * k, y0: 1.75, y1: 2 }, { z: 4.5, w: 0.3, y0: 2.7, y1: 3 }], 0.1), trim));
    g.push(part(loft([{ z: -3.7, w: 0.2, y0: 2, y1: 2.35 }, { z: -2.8, w: 1.1 * k, y0: 1.6, y1: 2.16 }, { z: 0, w: 1.7 * k, y0: 1.2, y1: 1.76 }, { z: 2.8, w: 1.2 * k, y0: 1.5, y1: 2.06 }, { z: 3.9, w: 0.2, y0: 2.2, y1: 2.6 }], 0.1), C.woodB));
    if (kind === 'bragozzo') g.push(cyl(0.12, 0.17, 8.4, C.woodDark, 0, 5.4, 0.6, 6), box(2.2, 1.1, 1.8, C.pale, 0, 2.2, -2));
    else g.push(box(2 * k, 0.12, 0.5, C.pale, 0, 1.75, -1.4), box(2 * k, 0.12, 0.5, C.pale, 0, 1.75, 1.2));
  }
  return g;
}
/** Vela al terzo, di traverso alla barca. */
const sail = (a, b) => [
  part(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 3, -1.8, 0, 3, 4, 0, 9.6, 3, 0, 3, -1.8, 0, 9.6, 3, 0, 7, -1.8], 3)).setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill([1, 0, 0]).flat(), 3)), a),
  part(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.05, 4.4, -1.8, 0.05, 4.4, 3.8, 0.05, 6, 3.5, 0.05, 4.4, -1.8, 0.05, 6, 3.5, 0.05, 5.4, -1.8], 3)).setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill([1, 0, 0]).flat(), 3)), b),
];
const tilted = (parts, r) => { const m = new THREE.Matrix4().makeRotationZ(r); return parts.map((g) => g.applyMatrix4(m)); };

const bricola = () => merge([[-0.42, 0.1], [0.42, 0.1], [0, -0.45]].flatMap(([x, z]) => [
  cyl(0.2, 0.26, 6, C.woodDark, x * 1.35, 2.6, z * 1.35, 6, [-z * 0.13, 0, x * 0.13]), cyl(0.21, 0.21, 0.5, C.white, x * 0.65, 5.5, z * 0.65, 6), cyl(0.215, 0.215, 0.35, C.red, x * 0.74, 4.95, z * 0.74, 6),
]));

/** Casetta di Burano: porta, finestre con gli scuri, tetto di coppi. */
function house(w, h, d, wall, shutter) {
  const g = [box(w, h + 1.5, d, wall, 0, h / 2 - 0.75, 0), box(w + 0.5, 0.35, d + 0.5, C.stone, 0, h, 0)];
  const roof = new FlatPaint(), R = h + w * 0.34, X = w / 2 + 0.4, Z = d / 2 + 0.4;
  roof.quad([-X, h + 0.1, -Z], [-X, h + 0.1, Z], [0, R, Z], [0, R, -Z], '#c9573a');
  roof.quad([X, h + 0.1, Z], [X, h + 0.1, -Z], [0, R, -Z], [0, R, Z], '#b84c33');
  for (const s of [-1, 1]) roof.quad([-X, h + 0.1, s * (Z - 0.4)], [X, h + 0.1, s * (Z - 0.4)], [0, R, s * (Z - 0.4)], [0, R, s * (Z - 0.4)], wall);
  g.push(roof.geometry(true), box(0.8, 1.9, 0.8, C.stone, w * 0.25, R, 0));
  const rows = Math.floor(h / 3);
  for (const s of [-1, 1]) for (let r = 0; r < rows; r++) for (const x of [-0.27, 0.27]) {
    const y = 1.5 + r * 2.9;
    if (r === 0 && x < 0) { g.push(box(1.3, 2.3, 0.12, C.woodDark, x * w, 1.1, s * (d / 2 + 0.03)), box(1.6, 0.25, 0.2, C.white, x * w, 2.35, s * (d / 2 + 0.03))); continue; }
    g.push(box(0.9, 1.3, 0.12, '#33506b', x * w, y, s * (d / 2 + 0.03)), box(1.3, 0.2, 0.2, C.white, x * w, y - 0.75, s * (d / 2 + 0.05)));
    for (const q of [-1, 1]) g.push(box(0.42, 1.4, 0.14, shutter, x * w + q * 0.68, y, s * (d / 2 + 0.05)));
  }
  return g;
}

/** Scheletro di balena lungo una trentina di metri. */
function whaleBones() {
  const g = [], c = C.salt, spine = (u) => 3.8 + Math.sin(u * Math.PI) * 1.6;
  for (let i = 0; i < 22; i++) {
    const u = i / 21, z = -8 + u * 26, r = 0.75 * (1 - u * 0.72);
    g.push(ico(r, i & 1 ? c : '#ecd9ba', 0, spine(u) * (1 - u * 0.62), z, [1, 0.9, 0.8], 0), box(0.24, r * 1.7, 0.6, c, 0, spine(u) * (1 - u * 0.62) + r, z, [0.4, 0, 0]));
  }
  for (let i = 0; i < 9; i++) { const u = i / 8, k = 0.72 + Math.sin((u + 0.12) * 2.7) * 0.42; for (const s of [-1, 1]) g.push(part(new THREE.TorusGeometry(3.7 * k, 0.24, 5, 10, 2.35), i & 1 ? c : '#ecd9ba', { p: [0, spine(u * 0.45) - 3.7 * k + 0.1, -6.4 + i * 1.75], r: [0, s > 0 ? 0.12 : Math.PI - 0.12, 0] }).translate(0, 0, 0)); }
  g.push(ico(2.6, c, 0, 2.6, -11.5, [1.15, 0.85, 1.4]), box(2.2, 0.7, 7, c, 0, 2.2, -16, [0.12, 0, 0]), box(0.5, 0.45, 9, '#ecd9ba', 1.8, 0.7, -14.5, [0.05, 0.16, 0]), box(0.5, 0.45, 9, '#ecd9ba', -1.8, 0.7, -14.5, [0.05, -0.16, 0]));
  for (const s of [-1, 1]) g.push(ball(0.75, C.dark, s * 2.3, 2.7, -12.6, [0.5, 1, 1]), box(3.4, 0.3, 1.1, c, s * 2, 1.2, 18.4, [0, s * 0.5, 0]));
  return g;
}
const flamingo = () => merge([
  ball(0.62, '#ff8fa8', 0, 2.1, 0, [0.8, 0.75, 1.3]), cone(0.4, 0.9, '#ff6f8f', 0, 2.2, -1, 6, [-1.7, 0, 0]), cyl(0.05, 0.05, 1.9, '#e85d6e', 0.16, 0.95, 0, 4), beam([-0.16, 1.7, 0], [-0.1, 1, 0.35], 0.09, '#e85d6e'), beam([-0.1, 1, 0.35], [-0.12, 0.9, -0.2], 0.09, '#e85d6e'),
  beam([0, 2.3, 0.65], [0, 3, 1.05], 0.2, '#ff9db3'), beam([0, 3, 1.05], [0, 3.8, 0.75], 0.18, '#ff9db3'), ball(0.25, '#ff9db3', 0, 3.9, 0.85, [0.9, 0.9, 1.2], 6), cone(0.12, 0.5, C.dark, 0, 3.72, 1.2, 5, [2.2, 0, 0]),
]);

/** Tutto quello che sta sulla laguna e sugli argini. */
function lagoon(track, land, cloth, time, group) {
  const rng = makeRng(63), solid = [], ups = [], g = track.grid;
  const H = land.h, kept = [[PANS.x, PANS.z, 40], [POOL.x, POOL.z, POOL.r + 3], [WHALE.x, WHALE.z, 21], [92, 74, 30], [-86, 176, 16], [LIGHT.x, LIGHT.z, 8]];
  const free = (q, x, z, pad = 5, r = 0) => q.wd > pad && q.cut.dist > 14 && !q.brink && !(q.deep > 0.05 && q.wd < 30) && kept.every(([a, b, d]) => Math.hypot(a - x, b - z) > d + r);

  // il borgo sull'isola: case colorate attorno alla piazza, campanile storto, ponticello
  const walls = ['#ff7f5c', '#ffd04a', '#4fc2b8', '#f58fb0', '#7fb8f0', '#b98ae0', '#fff0d2', '#8fce6a'], shut = [C.tealDark, C.white, '#c9573a', '#3a5f8f'];
  const top = BED + 7;
  for (let k = 0; k < 13; k++) {
    const a = (k / 13) * TAU + 0.2, r = k % 2 ? 16.5 : 14.5;
    solid.push(...placed(house(5.4 + rng(), 5.5 + Math.floor(rng() * 3) * 1.6, 5.6, walls[k % 8], shut[k % 4]), 92 + Math.sin(a) * r, top, 74 + Math.cos(a) * r, a));
  }
  const tower = tilted([box(4, 25, 4, '#d9835c', 0, 11, 0), box(4.5, 0.7, 4.5, C.stone, 0, 23.4, 0), box(3.4, 4, 3.4, C.stone, 0, 25.6, 0), box(1.6, 2.6, 3.6, '#5b4a5a', 0, 25.6, 0), box(3.6, 2.6, 1.6, '#5b4a5a', 0, 25.6, 0), box(4.4, 0.6, 4.4, C.stone, 0, 27.8, 0), cone(2.7, 6, '#3f9a86', 0, 31, 0, 4, [0, Math.PI / 4, 0]), ball(0.5, C.gold, 0, 34.2, 0)], 0.11);
  solid.push(...placed(tower, 92, top, 74, 0.5), ...placed([cyl(2, 2.3, 1.2, C.stone, 0, 0.6, 0, 8), cyl(1.6, 1.6, 0.2, C.dark, 0, 1.22, 0, 8)], 86, top, 80));
  for (const [i, a] of [[0, 0.7], [1, 2.4], [2, 4.6]]) { const x = 92 + Math.sin(a) * 9.5, z = 74 + Math.cos(a) * 9.5; cloth.bunting([92, top + 13, 74], [x, top + 5.2, z], [walls[i], C.white, C.gold], 14, 0.8, 0.8); }

  // l'isolotto del casone, nella parte bassa
  solid.push(...placed([box(9, 3.4, 6, C.white, 0, 1.4, 0), ...house(9, 3.4, 6, C.white, C.teal).slice(1), part(new THREE.CylinderGeometry(0.4, 5.2, 4.8, 4), '#b99350', { p: [0, 5.6, 0], r: [0, Math.PI / 4, 0], s: [1.35, 1, 0.95] })], -86, BED + 5, 176, 0.6));

  // saline: vasche che cambiano colore, mucchi di sale, mulini
  const pan = new FlatPaint(), heaps = [], tints = ['#ff9fb2', '#fff3e4', '#8fdcd2', '#ffc7a6', '#f9e2ff', '#ffb0a0'];
  const wp = (u, v) => [PANS.x + Math.cos(PANS.a) * u + Math.sin(PANS.a) * v, PANS.z - Math.sin(PANS.a) * u + Math.cos(PANS.a) * v];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
    const u = -26 + i * 13, v = -32 + j * 13, q = [[0.6, 0.6], [0.6, 12.4], [12.4, 12.4], [12.4, 0.6]].map(([a, b]) => { const p = wp(u + a, v + b); return [p[0], BED + 0.42, p[1]]; });
    pan.quad(...q, tints[(i * 3 + j * 5) % 6]);
    for (const [cu, cv, w, d] of [[u + 6.5, v, 13.6, 0.7], [u, v + 6.5, 0.7, 13.6]]) { const p = wp(cu, cv); solid.push(box(w, 1.1, d, C.pale, p[0], BED + 0.3, p[1], [0, PANS.a, 0])); }
    if ((i + j) % 2 === 0) for (let k = 0; k < 3; k++) { const p = wp(u + 3 + k * 3.3, v + 3 + rng() * 6); heaps.push([p[0], BED + 0.3, p[1], 0.7 + rng() * 0.7, rng() * 6]); }
  }
  group.add(flatMesh(pan, 1), scatter(merge([cone(1.9, 2.5, '#ffffff', 0, 1.1, 0, 9), cone(2.3, 0.7, C.salt, 0, 0.2, 0, 9)]), heaps));
  const blades = merge([0, 1, 2, 3].flatMap((k) => { const r = (k * TAU) / 4; return [box(0.3, 8, 0.2, C.woodDark, -Math.sin(r) * 4, Math.cos(r) * 4, 0, [0, 0, r]), box(1.7, 6, 0.08, k & 1 ? C.white : C.coral, -Math.sin(r) * 4.6 + Math.cos(r) * 0.9, Math.cos(r) * 4.6 + Math.sin(r) * 0.9, 0, [0, 0, r])]; }));
  const mills = [[-30, -36], [30, -8], [-32, 36], [28, 38]].map(([u, v], i) => {
    const [x, z] = wp(u, v), y = H(x, z), a = 0.9 + i * 0.5;
    solid.push(...placed([cyl(1.8, 2.9, 10, C.white, 0, 4.6, 0, 10), cyl(2.95, 3, 0.8, C.teal, 0, 0.4, 0, 10), cone(2.4, 2.6, '#c9573a', 0, 10.8, 0, 10), box(1.3, 2.2, 0.3, C.woodDark, 0, 1.5, 2.6), box(0.4, 0.4, 2.4, C.woodDark, 0, 9, 1.8)], x, y, z, a));
    const m = new THREE.Mesh(blades, toon({ side: THREE.DoubleSide }));
    m.position.set(x + Math.sin(a) * 3, y + 9, z + Math.cos(a) * 3);
    m.rotation.y = a;
    group.add(m);
    return m;
  });
  ups.push((t) => mills.forEach((m, i) => { m.rotation.z = t * (0.5 + i * 0.12); }));

  // l'ultima pozza, coi fenicotteri e un cartello di divieto rimasto lì
  const pool = new THREE.Shape();
  for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, r = POOL.r * (0.72 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 5)); pool[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const puddle = (k, y, mat) => { const m = still(new THREE.Mesh(new THREE.ShapeGeometry(pool, 4).rotateX(-Math.PI / 2).scale(k, 1, k), mat)); m.position.set(POOL.x, BED + y, POOL.z); group.add(m); };
  puddle(1.14, 0.45, new THREE.MeshBasicMaterial({ color: '#a9714d', side: THREE.DoubleSide }));
  puddle(1, 0.55, waterMaterial(time, { base: '#3fb8bd', light: '#9be6dc', foam: '#fff1e0', scale: 2.4, speed: 0.6 }));
  const birdsAt = [];
  for (let i = 0; i < 26; i++) { const a = rng() * TAU, r = POOL.r * (0.3 + rng() * 0.75); birdsAt.push([POOL.x + Math.cos(a) * r, BED + 0.45, POOL.z + Math.sin(a) * r, 0.9 + rng() * 0.5, rng() * 6.3]); }
  group.add(scatter(flamingo(), birdsAt, swayToon(time, 0.012)));

  solid.push(...placed(whaleBones(), WHALE.x, H(WHALE.x, WHALE.z) - 0.4, WHALE.z, WHALE.a, 1.15));

  // il faro in cima all'isola
  const ly = H(LIGHT.x, LIGHT.z) - 1;
  for (let k = 0; k < 6; k++) solid.push(cyl(2.7 - k * 0.22, 2.92 - k * 0.22, 3.4, k & 1 ? C.red : C.white, LIGHT.x, ly + 1.7 + k * 3.4, LIGHT.z, 14));
  solid.push(cyl(2.5, 2.5, 0.5, C.dark, LIGHT.x, ly + 20.6, LIGHT.z, 14), cone(2, 2.2, C.red, LIGHT.x, ly + 24.6, LIGHT.z, 14), ...placed(house(6, 3.6, 5, C.white, C.red), LIGHT.x - 6, ly + 0.6, LIGHT.z + 3, 0.6));
  group.add(glowMesh([cyl(1.3, 1.3, 2.8, '#fff3b0', LIGHT.x, ly + 22.2, LIGHT.z, 10)]));

  // trabocchi: capanne sulle palafitte lungo la salita, con la rete che va su e giù anche senz'acqua
  const nets = [];
  for (const [s, side] of [[688, 1], [742, 1], [806, 1], [868, 1], [334, -1], [500, 1], [1192, 1]]) {
    const p = outside(track, s, side, 13), gy = H(p.x, p.z), y = Math.max(p.y - 2, gy + 3.5), a = p.face + Math.PI, legs = [];
    for (const x of [-3.4, 0, 3.4]) for (const z of [-2.8, 2.8]) legs.push(beam([x * 1.25, gy - y - 1.5, z * 1.25], [x, 0, z], 0.32, C.woodDark));
    for (const z of [-3, 3]) legs.push(beam([-3.6, gy - y + 0.6, z], [3.6, -0.4, z], 0.18, C.wood), beam([3.6, gy - y + 0.6, z], [-3.6, -0.4, z], 0.18, C.wood));
    solid.push(...placed([...legs, box(8.6, 0.4, 7.4, C.wood, 0, 0.1, 0), box(5.2, 3, 4.4, s % 4 ? '#7fb8c0' : '#ff9a72', 0, 1.8, -0.8), box(1.2, 1.2, 4.5, '#33506b', 1.3, 2.1, -0.75), box(6.2, 0.3, 3.2, '#c9b08a', 0, 3.7, -2.2, [-0.42, 0, 0]), box(6.2, 0.3, 3.2, '#b99c74', 0, 3.7, 0.6, [0.42, 0, 0]),
      beam([-2.4, 0.2, 3], [-3, 6.5, 12], 0.22, C.wood), beam([2.4, 0.2, 3], [3, 6.5, 12], 0.22, C.wood), beam([0, 3.5, 0], [0, 9, 1], 0.24, C.woodDark), beam([0, 9, 1], [-3, 6.5, 12], 0.06, C.dark), beam([0, 9, 1], [3, 6.5, 12], 0.06, C.dark)], p.x, y, p.z, a));
    const net = new THREE.Mesh(netGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
    net.position.set(p.x + Math.sin(a) * 12, y + 3.6, p.z + Math.cos(a) * 12);
    net.rotation.y = a;
    group.add(net);
    nets.push([net, y + 3.6]);
  }
  ups.push((t) => nets.forEach(([m, y], i) => { m.position.y = y + Math.sin(t * 0.6 + i * 1.7) * 1.3; m.rotation.z = Math.sin(t * 0.9 + i) * 0.06; }));

  // barche dove l'acqua le ha lasciate
  const kinds = [
    [...boatModel('bragozzo', C.red, C.gold), ...sail('#ff9a3d', C.red)], [...boatModel('bragozzo', C.tealDark, C.white), ...sail(C.gold, C.tealDark)], [...boatModel('bragozzo', '#3a5f8f', C.coral), ...sail('#ffe9b8', '#d9483b')],
    boatModel('sandolo', C.teal, C.white), boatModel('sandolo', '#c9573a', C.pale), boatModel('sandolo', '#2b2140', C.gold), boatModel('motoscafo', C.white, C.teal), boatModel('motoscafo', '#c98a4e', C.white),
  ].map((k, i) => merge(tilted(k, (i & 1 ? -1 : 1) * (0.16 + (i % 3) * 0.08))));
  const boats = kinds.map(() => []), taken = [];
  for (let i = 0, n = 0; i < 1500 && n < 74; i++) {
    const x = g.x0 - 70 + rng() * (g.w * g.cell + 140), z = g.z0 - 70 + rng() * (g.h * g.cell + 140), q = land.at(x, z);
    if (q.h > BED + 1.2 || !free(q, x, z, 9, 6) || taken.some(([a, b]) => Math.hypot(a - x, b - z) < 17)) continue;
    taken.push([x, z]);
    boats[n++ % kinds.length].push([x, q.h - 0.35, z, 1.15 + rng() * 0.45, rng() * TAU]);
  }
  kinds.forEach((k, i) => group.add(scatter(k, boats[i], toon({ side: THREE.DoubleSide }))));

  // le file di bricole che segnavano i canali
  const poles = [];
  const row = (x0, z0, x1, z1, gap = 17) => { const L = Math.hypot(x1 - x0, z1 - z0); for (let d = 0; d <= L; d += gap) { const u = d / L, x = mix(x0, x1, u) + Math.sin(d * 0.05) * 6, z = mix(z0, z1, u), q = land.at(x, z); if (free(q, x, z, 7) && q.h < BED + 3) poles.push([x, q.h - 0.5, z, 1.1 + rng() * 0.2, rng() * 6]); } };
  row(20, -60, 120, 30); row(30, -50, 60, 100); row(110, 110, 160, 190); row(-110, 0, -40, 40); row(-100, 215, -50, 40); row(-230, -230, -230, 260); row(-250, -200, -120, -270); row(150, -130, 300, -190); row(235, -60, 250, 270); row(-190, 160, -70, 290); row(-70, -20, -20, -60); row(60, 285, 240, 270);
  group.add(scatter(bricola(), poles));

  // sul fango: conchiglie, stelle, ancore, boe, lische, anfore
  const shell = merge([-2, -1, 0, 1, 2].map((k) => part(new THREE.IcosahedronGeometry(0.5, 0), k & 1 ? '#ffb59c' : '#fff0dc', { p: [Math.sin(k * 0.42) * 0.7, 0.2, Math.cos(k * 0.42) * 0.7 - 0.4], s: [0.42, 0.42, 1.2], r: [0, k * 0.42, 0] })));
  const star = merge([0, 1, 2, 3, 4].map((k) => part(new THREE.ConeGeometry(0.34, 1.2, 4), '#ff7a4d', { p: [Math.sin((k * TAU) / 5) * 0.62, 0.14, Math.cos((k * TAU) / 5) * 0.62], r: [Math.PI / 2, 0, -(k * TAU) / 5], s: [1, 1, 0.5] })));
  const anchor = merge([cyl(0.16, 0.2, 3.6, '#4a4358', 0, 1.7, 0, 6), box(1.9, 0.22, 0.22, C.woodDark, 0, 3, 0), part(new THREE.TorusGeometry(0.34, 0.1, 5, 10), '#4a4358', { p: [0, 3.8, 0] }), part(new THREE.TorusGeometry(1.35, 0.2, 5, 10, Math.PI), '#4a4358', { p: [0, 1.4, 0], r: [0, 0, Math.PI] })]);
  const buoy = merge([ball(1, C.red, 0, 0.7, 0, [1, 0.9, 1], 10), cyl(1.02, 1.02, 0.3, C.white, 0, 0.7, 0, 10), cone(0.5, 1.6, C.red, 0, 2.1, 0, 8), ball(0.2, C.gold, 0, 3, 0)]);
  const fish = merge([box(0.12, 0.12, 2.6, C.salt, 0, 0.3, 0), ...[-0.7, -0.2, 0.3, 0.8].map((z, i) => box(1.2 - i * 0.2, 0.1, 0.14, C.salt, 0, 0.3, z)), cone(0.5, 0.9, C.salt, 0, 0.3, -1.6, 4, [-Math.PI / 2, 0, 0]), box(1, 0.1, 0.4, C.salt, 0, 0.3, 1.5)]);
  const jar = merge([cyl(0.35, 0.75, 1, '#c9683f', 0, 0.5, 0, 9), cyl(0.75, 0.3, 1.1, '#b85a36', 0, 1.5, 0, 9), cyl(0.36, 0.3, 0.4, '#c9683f', 0, 2.2, 0, 9)].map((q) => q.rotateX(1.3).translate(0, 0.5, 0)));
  const bits = [shell, star, anchor, buoy, fish, jar], share = [0.34, 0.6, 0.68, 0.78, 0.92, 1], spots = bits.map(() => []);
  for (let i = 0; i < 2600; i++) {
    const x = g.x0 - 40 + rng() * (g.w * g.cell + 80), z = g.z0 - 40 + rng() * (g.h * g.cell + 80), q = land.at(x, z);
    if (q.h > BED + 0.9 || !free(q, x, z, 3)) continue;
    const k = share.findIndex((c, r = rng()) => r < c), j = k < 0 ? 0 : k;
    spots[j].push([x, q.h, z, 0.9 + rng() * 0.8, rng() * TAU]);
  }
  bits.forEach((b, i) => group.add(scatter(b, spots[i], toon(), 90, i === 2 || i === 3 ? 260 : 150)));

  // vegetazione: canne secche sugli argini, salicornia rossa sulle barene, tamerici e lecci sull'isola
  const reed = merge(Array.from({ length: 5 }, (_, i) => { const a = i * 2.4, h = 1.6 + (i % 3) * 0.6; return [box(0.07, h, 0.07, i & 1 ? '#d9b65c' : '#b9974a', Math.sin(a) * 0.4, h / 2, Math.cos(a) * 0.4, [Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14]), part(new THREE.OctahedronGeometry(0.17, 0), '#8a5a35', { p: [Math.sin(a) * 0.5, h, Math.cos(a) * 0.5], s: [1, 2.1, 1] })]; }).flat());
  const samphire = merge([ico(0.7, '#d9574a', 0, 0.3, 0, [1.2, 0.6, 1], 0), ico(0.5, '#b9463f', 0.8, 0.2, 0.3, [1, 0.6, 1], 0), ico(0.45, '#e8864f', -0.6, 0.2, 0.5, [1, 0.6, 1], 0)]);
  const oak = merge([cyl(0.35, 0.6, 3.2, '#7a5038', 0, 1.6, 0, 6), ico(2.4, '#6f8a3c', 0, 4.4, 0, [1.25, 0.85, 1.15]), ico(1.6, '#8ca548', 1.2, 5.3, 0.5, [1.1, 0.8, 1]), ico(1.5, '#5f7a36', -1.4, 4.9, -0.6, [1, 0.8, 1])]);
  const tamarisk = merge([beam([0, 0, 0], [0.7, 2.2, 0.2], 0.25, '#8a5a40'), beam([0, 0, 0], [-0.6, 2, -0.3], 0.22, '#8a5a40'), ico(1.5, '#f2a0b0', 0.9, 3, 0.2, [1.1, 0.75, 1]), ico(1.3, '#e58ba0', -0.8, 2.7, -0.4, [1, 0.75, 1]), ico(0.9, '#ffc0c8', 0.1, 3.7, 0.1)]);
  const green = { reed: [], samphire: [], oak: [], tamarisk: [] };
  for (let i = 0; i < 9000; i++) {
    const x = g.x0 - 30 + rng() * (g.w * g.cell + 60), z = g.z0 - 30 + rng() * (g.h * g.cell + 60), q = land.at(x, z);
    if (!free(q, x, z, 2.2) || q.deep > 0.05) continue;
    const e = [x, q.h - 0.15, z, 0.8 + rng() * 0.7, rng() * TAU], up = q.h - BED;
    if (q.flat > 0.6) { if (rng() < 0.5) green.samphire.push(e); else if (rng() < 0.3) green.reed.push(e); }
    else if (up > 2 && up < 9 && rng() < 0.5) green.reed.push(e);
    if (up > 11 && q.wd > 7 && rng() < 0.2) green.oak.push(e);
    else if (up > 5 && q.wd > 6 && rng() < 0.08) green.tamarisk.push(e);
  }
  group.add(scatter(reed, green.reed, swayToon(time, 0.03), 90, 170), scatter(samphire, green.samphire, toon(), 90, 200), scatter(oak, green.oak, swayToon(time, 0.003)), scatter(tamarisk, green.tamarisk, swayToon(time, 0.006)));
  group.add(still(toonMesh(solid, { side: THREE.DoubleSide })));
  return ups;
}

function netGeometry() {
  const p = new FlatPaint(), N = 8, S = 9, y = (u, v) => -1.6 * (1 - u * u) * (1 - v * v);
  for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) for (const flip of [0, 1]) {
    const u = -1 + (2 * i) / N, a = -1 + (2 * j) / N, b = a + 2 / N, w = 0.05, P = (m, n, d) => (flip ? [(m * S) / 2 + d, y(m, n), (n * S) / 2] : [(n * S) / 2, y(m, n), (m * S) / 2 + d]);
    p.quad(P(u, a, -w), P(u, b, -w), P(u, b, w), P(u, a, w), i === 0 || i === N ? '#8a5a35' : '#fff1d2');
  }
  return p.geometry();
}

/** Traguardo, tribune, tifosi, cartelli, ponte. */
function paddock(track, land, cloth, time, group) {
  const rng = makeRng(27), solid = [], crowd = [], stand = { solid, crowd, rng, colors: PEOPLE };
  const paint = [C.stone, C.stoneB, C.coral, C.white, C.woodDark];
  grandstand(track, { from: -78, to: 34, side: 1, rows: 6, paint, drop: 14 }, stand);
  grandstand(track, { from: 572, to: 620, side: 1, rows: 5, paint: [C.stone, C.stoneB, C.teal, C.white, C.woodDark], drop: 14 }, stand);
  grandstand(track, { from: 1140, to: 1180, side: 1, rows: 5, paint: [C.stone, C.stoneB, C.gold, C.white, C.woodDark], drop: 14 }, stand);
  // sul fianco dell'isola si guarda il Cavatappi seduti sotto gli ombrelloni
  for (const [a, b, sd, rows] of [[60, 118, 1, 1], [240, 268, 1, 2], [950, 1030, 1, 2], [1000, 1078, -1, 2], [1206, 1238, -1, 2], [1372, 1420, 1, 2], [640, 672, 1, 1]]) lineUp(track, a, b, sd, { rng, colors: PEOPLE, rows, d: 2.2, density: 0.75 }, crowd);
  group.add(scatter(person('#f2d28a'), crowd, hopToon(time, 0.4, 5)));
  const shade = (a, b) => merge([cyl(0.08, 0.08, 3.4, C.white, 0, 1.6, 0, 5), ...Array.from({ length: 8 }, (_, i) => part(new THREE.ConeGeometry(2, 0.9, 2, 1, true, (i * TAU) / 8, TAU / 8), i & 1 ? a : b, { p: [0, 3.4, 0] })), box(0.9, 0.2, 2, a, 1.2, 0.4, 0.4), box(0.9, 0.2, 0.9, a, 1.2, 0.8, -0.9, [0.7, 0, 0])]);
  const kinds = [shade(C.coral, C.white), shade(C.teal, C.white), shade(C.gold, C.red)], at = [[], [], []];
  for (const [a, b, sd, gap] of [[952, 1030, 1, 7], [1002, 1070, -1, 7], [1206, 1238, -1, 7], [240, 268, 1, 8], [64, 118, 1, 9], [1376, 1420, 1, 8]]) for (let s = a, k = 0; s < b; s += gap, k++) { const p = outside(track, s, sd, 6.4 + (k & 1) * 1.6); if (track.wallDist(p.x, p.z) > 3.5) at[k % 3].push([p.x, land.h(p.x, p.z), p.z, 1.1, p.face]); }
  kinds.forEach((k, i) => group.add(scatter(k, at[i], toon({ side: THREE.DoubleSide }))));

  // portale del traguardo: due bricole giganti e il cartellone
  const p = track.at(0), W = track.roadHalfAt(0) + 5.2;
  for (const s of [-1, 1]) for (const [x, z] of [[-0.8, 0], [0.8, 0], [0, 1.1]]) solid.push(...placed([cyl(0.55, 0.7, 15, C.wood, s * W + x, 6.4, z, 8, [0, 0, x * 0.04]), cyl(0.58, 0.58, 1.4, C.white, s * W + x * 0.7, 13.6, z, 8), cyl(0.59, 0.59, 0.9, C.red, s * W + x * 0.75, 12.3, z, 8)], p.x, p.y, p.z, p.a));
  solid.push(...placed([box(2 * W, 4.2, 0.9, C.tealDark, 0, 11, 0), box(2 * W + 0.4, 0.5, 1.2, C.gold, 0, 13.2, 0), box(2 * W + 0.4, 0.5, 1.2, C.gold, 0, 8.8, 0)], p.x, p.y, p.z, p.a));
  hang(group, 'Laguna Secca', 2 * W - 5, 3.6, p.x - Math.sin(p.a) * 0.42, p.y + 11, p.z - Math.cos(p.a) * 0.42, p.a, { bg: C.tealDark, fg: C.white });
  hang(group, 'Laguna Secca', 2 * W - 5, 3.6, p.x + Math.sin(p.a) * 0.42, p.y + 11, p.z + Math.cos(p.a) * 0.42, p.a + Math.PI, { bg: C.tealDark, fg: C.white });
  for (const s of [-46, -22, 40, 66]) { const l = track.at(s, -15), r = track.at(s, 15); for (const q of [l, r]) solid.push(cyl(0.16, 0.22, 11, C.woodDark, q.x, q.y + 4.6, q.z, 6)); cloth.bunting([l.x, l.y + 10, l.z], [r.x, r.y + 10, r.z], [C.coral, C.white, C.teal, C.gold], 24, 2, 1.1); }

  // ponte veneziano sul rettilineo di ritorno
  const b = track.at(1496), R = 17.2, arc = new FlatPaint(), B = (l, y, z) => [b.x - Math.cos(b.a) * l + Math.sin(b.a) * z, b.y + y, b.z + Math.sin(b.a) * l + Math.cos(b.a) * z], N = 18;
  const under = (u) => 1.6 + 8 * Math.sqrt(Math.max(0, 1 - u * u * 0.98)), over = (u) => 3.4 + 7.6 * (1 - Math.abs(u) ** 1.6);
  for (let k = 0; k < N; k++) {
    const u0 = -1 + (2 * k) / N, u1 = -1 + (2 * (k + 1)) / N, l0 = u0 * R, l1 = u1 * R;
    for (const z of [-3, 3]) { arc.quad(B(l0, under(u0), z), B(l1, under(u1), z), B(l1, over(u1), z), B(l0, over(u0), z), k & 1 ? C.stone : C.white); arc.quad(B(l0, over(u0), z), B(l1, over(u1), z), B(l1, over(u1) + 1.1, z), B(l0, over(u0) + 1.1, z), k & 1 ? C.white : '#efd9bd'); }
    arc.quad(B(l0, under(u0), -3), B(l1, under(u1), -3), B(l1, under(u1), 3), B(l0, under(u0), 3), C.stoneDark);
    arc.quad(B(l0, over(u0), -3), B(l1, over(u1), -3), B(l1, over(u1), 3), B(l0, over(u0), 3), C.stoneB);
    if (k > 1 && k < N - 2) for (const z of [-1.4, 1]) { const q = B(l0, over(u0), z); solid.push(...placed([cyl(0.26, 0.42, 1, PEOPLE[(k * 3 + (z > 0 ? 1 : 0)) % 7], 0, 0.5, 0, 6), ico(0.34, '#ffd9b8', 0, 1.25, 0, [1, 1, 1], 0)], q[0], q[1], q[2])); }
  }
  for (const s of [-1, 1]) { const q = B(s * (R + 1.8), 0, 0); solid.push(box(7, 18, 4.6, C.stone, q[0], q[1] - 4.5, q[2], [0, b.a + Math.PI / 2, 0])); }
  group.add(solidMesh(arc));
  hang(group, 'Ponte dei Sospiri', 11, 1.7, ...B(0, 10.35, -3.05), b.a, { bg: C.white, fg: '#c9573a' });

  // cartelli: uno per curva, più quelli che nessuno ha tolto
  const board = (s, sd, text, w = 9, h = 2.4, opts = {}, d = 3) => {
    const q = outside(track, s, sd, d), gy = Math.max(land.h(q.x, q.z), q.y - 1.5);
    solid.push(...placed([box(0.4, 5.4, 0.4, C.woodDark, -w * 0.36, 1.6, 0.25), box(0.4, 5.4, 0.4, C.woodDark, w * 0.36, 1.6, 0.25), box(w + 0.5, h + 0.5, 0.25, C.woodDark, 0, 3.4 + h / 2, 0.16)], q.x, gy, q.z, q.a));
    hang(group, text, w, h, q.x, gy + 3.4 + h / 2, q.z, q.a, opts);
  };
  board(60, -1, 'Andretti', 8); board(214, 1, 'Occhio ai granchi', 11, 2.4, { bg: C.gold }); board(512, 1, 'Acqua alta: mai più', 12, 2.4, { bg: C.tealDark, fg: C.white });
  board(676, 1, 'Salita dei Trabocchi', 12); board(946, -1, 'Cavatappi', 10, 3, { bg: C.coral, fg: C.white }); board(978, 1, 'Il Sorpasso', 9, 2.4, { bg: C.gold });
  board(1186, 1, 'Rainey', 7); board(1226, 1, 'Imbarco traghetti', 11, 2.6, { bg: C.tealDark, fg: C.white }); board(1344, 1, 'Divieto di balneazione', 13, 2.4, { bg: C.red, fg: C.white });
  group.add(arrowBoards(track, bends(track, { gap: 60 }).filter(([s, side]) => [-8, 0, 8].every((d) => track.hasWallAt(track.wrapS(s + d), side))), { bg: C.coral, fg: C.white }));
  for (const [s, sd, cols] of [[70, -1, [C.teal, C.white]], [610, -1, [C.coral, C.gold]], [900, 1, [C.gold, C.red]], [1000, 1, [C.coral, C.white]], [1086, -1, [C.teal, C.gold]], [1390, 1, [C.red, C.gold]], [1452, 1, [C.teal, C.white]]]) { const q = outside(track, s, sd, 4); solid.push(cyl(0.14, 0.2, 13, C.woodDark, q.x, q.y + 5, q.z, 6)); cloth.flag(q.x, q.y + 7.6, q.z, q.a + Math.PI, 6.4, 3.8, cols); }
  group.add(still(toonMesh(solid)));
}

/** Orizzonte: città lontana, montagne nella foschia, la nave da crociera arenata e il miraggio dell'acqua. */
function horizon(time, group) {
  const rng = makeRng(90), g = [], c1 = '#e7a97f', c2 = '#d9956f', roof = '#c97f63';
  for (let i = 0; i < 74; i++) {
    const a = 0.3 + (i / 74) * 2.3 + rng() * 0.02, d = 560 + rng() * 70, x = Math.sin(a) * d, z = Math.cos(a) * d, w = 14 + rng() * 14, h = 12 + rng() * 14, kind = rng();
    g.push(...placed(kind < 0.12 ? [box(8, 70 + rng() * 26, 8, c2, 0, 38, 0), cone(6.4, 18, '#5fa595', 0, 90, 0, 4, [0, Math.PI / 4, 0])]
      : kind < 0.24 ? [box(26, 20, 18, c1, 0, 10, 0), cyl(9, 9, 12, c2, 0, 26, 0, 12), ball(10, '#8fb8ac', 0, 32, 0, [1, 1.1, 1], 12), cyl(1, 1, 8, C.gold, 0, 46, 0, 6)]
        : [box(w, h, 12, i & 1 ? c1 : c2, 0, h / 2, 0), cone(w * 0.75, 5, roof, 0, h + 2.4, 0, 4, [0, Math.PI / 4, 0])], x, BED, z, a));
  }
  // la nave da crociera: enorme, storta, piena di luci spente
  const ship = [loftPart([[-90, 12, 0, 20], [40, 14, 0, 20], [92, 2, 8, 24]], '#fff6ea'), loftPart([[-91, 12.2, 0, 5], [40, 14.2, 0, 5], [84, 4, 4, 7]], '#c9553f')];
  for (let k = 0; k < 6; k++) { const L = 142 - k * 13; ship.push(box(25 - k * 2, 5.4, L, k & 1 ? '#ffffff' : '#f4e4d0', 0, 23 + k * 5.6, -14 - k * 2), box(25.4 - k * 2, 1.9, L - 6, '#3f7f98', 0, 23.4 + k * 5.6, -14 - k * 2)); }
  ship.push(cyl(5, 6, 18, C.coral, 0, 62, -52, 14), cyl(5.1, 5.4, 4, C.white, 0, 64, -52, 14), cyl(5, 6, 18, C.coral, 0, 62, -28, 14), cyl(5.1, 5.4, 4, C.white, 0, 64, -28, 14));
  g.push(...placed(tilted(ship, 0.14), -372, BED - 5, 250, 0.75));
  const m = still(toonMesh(g));
  group.add(m);
  // il miraggio: una striscia d'acqua che trema sempre più in là
  const ring = still(new THREE.Mesh(new THREE.RingGeometry(420, 545, 72, 1).rotateX(-Math.PI / 2), waterMaterial(time, { base: '#8fd6d8', light: '#d6f4ea', foam: '#ffffff', scale: 11, opacity: 0.4, speed: 1.6 })));
  ring.position.y = BED + 0.6;
  group.add(ring);
}

function sky() {
  const s = skyDome([[-1, '#f3d3a2'], [-0.02, C.sky.low], [0.1, '#ffe9c4'], [0.24, '#b5e0d3'], [0.45, C.sky.mid], [0.75, '#3aaacb'], [1, C.sky.top]], { sun: { dir: SUN, color: '#fff6d2', pow: 7, mix: 0.75 } });
  const ridge = ridged(7, 0.42), n = noise2(5), pos = [], col = [], N = 150, lo = new THREE.Color('#ffdcae'), hi = new THREE.Color('#cfa9a4');
  for (let i = 0; i < N; i++) {
    const P = (k) => { const a = (k / N) * TAU, u = Math.sin(a) * 2.2, w = Math.cos(a) * 2.2; return [Math.sin(a) * 820, 16 + ridge(u + 9, w + 9) * 105 * (0.35 + 0.9 * n(u + 3, w + 3)), Math.cos(a) * 820]; };
    const a = P(i), b = P(i + 1);
    for (const [p, c] of [[[a[0], -20, a[2]], lo], [[b[0], -20, b[2]], lo], [b, hi], [[a[0], -20, a[2]], lo], [b, hi], [a, hi]]) { pos.push(...p); col.push(c.r, c.g, c.b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  skyAdd(s, geo, { vertexColors: true }, -34);
  skyDiscs(s, SUN, [[150, '#fff3c0', 0.28], [92, '#fff6cf', 0.5], [54, '#fffdf0']]);
  return { sky: s, clouds: skyClouds(s, { n: 9, seed: 4, y: [120, 300], size: 0.85, under: '#ffe0b8', top: '#fffaf0' }) };
}

/** Mulinelli di polvere che vanno a spasso sul fondo. */
function dustDevils(track, land) {
  const group = new THREE.Group(), geo = merge(Array.from({ length: 7 }, (_, i) => part(new THREE.CylinderGeometry(0.7 + i * 0.55, 0.5 + i * 0.5, 1.7, 9, 1, true), i & 1 ? '#f4d7a8' : '#e2b884', { p: [Math.sin(i * 1.3) * 0.5, 0.8 + i * 1.6, Math.cos(i * 1.3) * 0.5] })));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
  const all = [[60, 20, 24], [120, 140, 20], [-70, 40, 20], [-60, 212, 14], [-250, 60, 26], [270, 120, 30], [60, -190, 34], [250, -110, 26]].map(([x, z, r], i) => { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(1 + (i % 3) * 0.3); group.add(m); return { m, x, z, r, y: BED + 0.4 }; });
  return { group, update: (t) => all.forEach(({ m, x, z, r, y }, i) => { m.position.set(x + Math.sin(t * 0.16 + i * 2) * r, y, z + Math.cos(t * 0.13 + i) * r); m.rotation.y = -t * 6; }) };
}

export function buildLagunaView(track) {
  const group = new THREE.Group(), time = { value: 0 }, land = makeLand(track), cloth = new Cloth(), segs = railSegments(track);
  group.add(terrain(track, land), ...roads(track), ...palisade(track, segs), boostPads(track));
  const boat = ferry(track, land, cloth, group);
  pier(track, group);
  const ups = lagoon(track, land, cloth, time, group);
  paddock(track, land, cloth, time, group);
  horizon(time, group);
  const { sky: dome, clouds } = sky();
  group.add(dome, cloth.mesh(clothMaterial(time)), drift(time, { n: 240, size: 0.09, colors: ['#fff0c8', '#f3cf96', '#ffffff'], fall: 0.15, wind: [3.4, 1.4], opacity: 0.55 }));
  group.add(risers(time, [{ x: boat.smoke[0], y: boat.smoke[1], z: boat.smoke[2], h: 16, size: 1.8, speed: 0.1, drift: [7, 0, 4], color: '#fff3e0', n: 7 }], { key: 'laguna' }));
  alive(group, time, [
    ...ups, clouds, dustDevils(track, land),
    birds(time, { n: 14, x: -40, y: 34, z: 60, R: 90, seed: 4 }), birds(time, { n: 10, x: 150, y: 52, z: -30, R: 60, seed: 9 }), birds(time, { n: 9, x: 40, y: 22, z: 120, R: 46, color: '#ff9db3', tip: C.dark, speed: 0.17, seed: 2, flap: 6 }),
    hotAirBalloons([[20, 62, 40, C.coral, C.white, 1.3], [-120, 74, -170, C.teal, C.gold, 1.5], [120, 84, 330, C.gold, C.red, 1.6], [-280, 66, 180, '#ff9ec0', C.white, 1.4], [290, 80, 40, C.teal, C.white, 1.5]]),
  ]);
  return group;
}
