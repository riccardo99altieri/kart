import * as THREE from 'three';
import { areaBand } from '../sim/track.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import { buildMountainView, MOUNTAIN } from './mountainView.js';
import { buildMonzaView, MONZA_THEME } from './monzaView.js';
import { rampParts } from './rampView.js';
import { BATH_THEME, buildBathroomView } from './bathroomView.js';
import { buildRoyalView, ROYAL_THEME } from './royalView.js';
import { buildSpaceView, SPACE } from './spaceView.js';
import { buildLunaView, LUNA_THEME } from './lunaView.js';

const BASE = {
  ground: '#39b54a', groundB: '#33a843',
  grass: '#7ed348', grassB: '#72c93d',
  road: '#6b6486', roadB: '#645d7f',
  line: '#fff3d6', kerbA: '#ff3d55', kerbB: '#fff3d6',
  dirt: '#c8813a', dirtB: '#bb7431',
  wallA: '#ff5a4e', wallB: '#fff3d6', wallTop: '#241b3d', wallBack: '#7460c4',
  earth: '#8a6a3c', earthB: '#7a5c33',
  sky: { top: '#1487e8', low: '#a6ecff' },
  tree: ['#7a4a1e', '#1f9d63', '#28b873'],
  rock: ['#a59bc7', '#8f84b5'],
};

const THEMES = {
  prato: BASE,
  montagna: MOUNTAIN, // Picco di La Thuile: costruito a parte, in mountainView.js
  spazio: SPACE,      // Circuito Lungolargo: costruito a parte, in spaceView.js
  reale: ROYAL_THEME, // Circuito Reale: costruito a parte, in royalView.js
  bagno: BATH_THEME,  // Bagno: costruito a parte, in bathroomView.js
  luna: LUNA_THEME,   // Notti al Luna Park: costruito a parte, in lunaView.js
  isola: MONZA_THEME, // Isola di Monza: costruita a parte, in monzaView.js
};

export const themeOf = (track) => THEMES[track.def.theme] ?? BASE;
export const SKY = BASE.sky;

/** Contorno della zona percorribile, ricavato dalla griglia delle distanze (marching squares). */
export function wallLoops(track) {
  const { x0, z0, w, h, cell, dWall } = track.grid;
  const at = (i, j) => dWall[j * w + i];
  const segs = new Map(); // bordo di partenza -> { punto, bordo di arrivo }
  const edge = (i, j, dir) => (j * w + i) * 2 + dir; // dir 0 = orizzontale, 1 = verticale
  const point = (i, j, dir) => {
    const a = at(i, j), b = dir ? at(i, j + 1) : at(i + 1, j);
    const t = a / (a - b);
    return dir ? [x0 + i * cell, z0 + (j + t) * cell] : [x0 + (i + t) * cell, z0 + j * cell];
  };
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = at(i, j) < 0, b = at(i + 1, j) < 0, c = at(i + 1, j + 1) < 0, d = at(i, j + 1) < 0;
      if (a === b && b === c && c === d) continue;
      const E = { t: [i, j, 0], r: [i + 1, j, 1], b: [i, j + 1, 0], l: [i, j, 1] };
      // percorro il perimetro della cella: l'interno resta sempre dallo stesso lato
      const cross = [];
      if (a !== b) cross.push(['t', a]);
      if (b !== c) cross.push(['r', b]);
      if (c !== d) cross.push(['b', c]);
      if (d !== a) cross.push(['l', d]);
      for (let q = 0; q < cross.length; q++) {
        const [name, out] = cross[q];
        if (!out) continue;
        const to = cross[(q + cross.length - 1) % cross.length][0];
        segs.set(edge(...E[name]), { p: point(...E[name]), to: edge(...E[to]) });
      }
    }
  }
  const loops = [];
  while (segs.size) {
    const start = segs.keys().next().value;
    const loop = [];
    let k = start;
    while (segs.has(k)) {
      const s = segs.get(k);
      segs.delete(k);
      loop.push(s.p);
      k = s.to;
    }
    if (loop.length > 8) loops.push(smooth(loop));
  }
  return loops;
}

function smooth(loop) {
  const n = loop.length;
  let cur = loop;
  for (let it = 0; it < 2; it++) {
    cur = cur.map((p, i) => {
      const a = cur[(i - 1 + n) % n], b = cur[(i + 1) % n];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return cur;
}

/**
 * Strati di terreno complanari. Senza dislivelli basta l'ordine di disegno; con ponti
 * e gallerie serve la profondità vera, e allora gli strati si scostano col polygonOffset.
 */
const layerMat = (depth, rank) => new THREE.MeshBasicMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  depthTest: depth,
  depthWrite: depth,
  polygonOffset: depth,
  polygonOffsetFactor: -rank,
  polygonOffsetUnits: -rank * 6,
});

export function buildTrackView(track) {
  if (track.def.theme === 'montagna') {
    const g = buildMountainView(track);
    g.add(sky(MOUNTAIN));
    return g;
  }
  if (track.def.theme === 'spazio') {
    return buildSpaceView(track);
  }
  if (track.def.theme === 'reale') {
    return buildRoyalView(track);
  }
  if (track.def.theme === 'isola') {
    return buildMonzaView(track);
  }
  if (track.def.theme === 'bagno') {
    return buildBathroomView(track);
  }
  if (track.def.theme === 'luna') return buildLunaView(track);
  const group = new THREE.Group();
  const C = themeOf(track);
  const { pts, n, road, wall } = track;
  const depth = !track.flat;

  const layer = (paint, rank) => {
    if (!paint.pos.length) return;
    const m = new THREE.Mesh(paint.geometry(), layerMat(depth, rank));
    m.renderOrder = -20 + rank;
    m.frustumCulled = false;
    group.add(m);
  };

  // --- terreno ---
  const ground = new FlatPaint();
  paintGround(track, C, ground);
  layer(ground, 0);
  // --- erba, sterrato, asfalto ---
  const strip = (paint, p, q, l0, l1, color, dy = 0) => {
    const v = (o, l) => [o.x - Math.cos(o.a) * l, (o.y ?? 0) + dy, o.z + Math.sin(o.a) * l];
    paint.quad(v(p, l0), v(q, l0), v(q, l1), v(p, l1), color);
  };
  const grass = new FlatPaint(), dirt = new FlatPaint(), tar = new FlatPaint(), mark = new FlatPaint();
  for (const a of track.def.areas ?? []) {
    if (a.poly) { paintPoly(grass, a.poly, C.grass); continue; }
    if (a.from !== undefined) {
      // fascia in coordinate di pista: erba che rallenta, oppure asfalto in più
      const lo = Math.min(a.lat0, a.lat1), hi = Math.max(a.lat0, a.lat1);
      const into = a.road ? tar : grass;
      const pad = a.road ? wall - road : 1;
      for (let t = a.from; t < a.to; t += 4) {
        const p = track.at(t), q = track.at(Math.min(t + 4, a.to));
        const i = Math.round(t / 4);
        if (a.road) {
          strip(grass, p, q, lo > 0 ? lo : -hi - pad, lo > 0 ? hi + pad : -lo, i & 1 ? C.grass : C.grassB);
          strip(into, p, q, lo, hi, i & 1 ? C.road : C.roadB);
        } else {
          const b0 = areaBand(a, t), b1 = areaBand(a, Math.min(t + 4, a.to));
          const v = (o, l) => [o.x - Math.cos(o.a) * l, o.y, o.z + Math.sin(o.a) * l];
          into.quad(v(p, b0.lo), v(q, b1.lo), v(q, b1.hi + 1), v(p, b0.hi + 1), i & 1 ? C.grass : C.grassB);
        }
      }
      continue;
    }
    const p = { ...a.a, y: 0, a: Math.atan2(a.b.x - a.a.x, a.b.z - a.a.z) };
    strip(grass, { ...p, z: p.z - a.half }, { ...a.b, y: 0, z: a.b.z + a.half, a: p.a }, -a.half - 1, a.half + 1, C.grass);
  }
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    strip(grass, p, q, -wall - 0.6, wall + 0.6, (i >> 2) & 1 ? C.grass : C.grassB);
    strip(tar, p, q, -road, road, (i >> 2) & 1 ? C.road : C.roadB);
    const bend = p.k !== 0;
    const edge = bend ? ((i >> 0) & 1 ? C.kerbA : C.kerbB) : C.line;
    const wide = bend ? 0.9 : 0.35;
    strip(mark, p, q, -road, -road + wide, edge);
    strip(mark, p, q, road - wide, road, edge);
    if (i % 5 < 2) strip(mark, p, q, -0.16, 0.16, C.line);
  }
  if (track.cut) {
    const c = track.cut.pts;
    const paved = track.def.shortcut.paved;
    const onMainRoad = (o) => {
      for (let j = 0; j < n; j++) if ((pts[j].x - o.x) ** 2 + (pts[j].z - o.z) ** 2 < (road + 0.4) ** 2) return true;
      return false;
    };
    const drawCutSeg = (p, q, i) => {
      if (paved) {
        const col = (i >> 2) & 1 ? C.road : C.roadB;
        const curbW = track.cutHalf + 0.5;
        strip(dirt, p, q, -track.cutHalf, track.cutHalf, col);
        strip(dirt, p, q, -curbW, -track.cutHalf, col);
        strip(dirt, p, q, track.cutHalf, curbW, col);
        // nessuna riga che attraversi l'asfalto della pista principale nel tratto di rientro
        if (!onMainRoad(p) && !onMainRoad(q)) {
          const bend = p.k !== 0;
          const edge = bend ? ((i >> 0) & 1 ? C.kerbA : C.kerbB) : C.line;
          const wide = bend ? 0.7 : 0.32;
          strip(mark, p, q, -track.cutHalf, -track.cutHalf + wide, edge);
          strip(mark, p, q, track.cutHalf - wide, track.cutHalf, edge);
          if (i % 5 < 2) strip(mark, p, q, -0.14, 0.14, C.line);
        }
      } else {
        const a = (i >> 1) & 1 ? C.dirt : C.dirtB;
        strip(dirt, p, q, -track.cutHalf - 0.5, track.cutHalf + 0.5, a);
      }
    };
    for (let i = 0; i + 1 < c.length; i++) drawCutSeg(c[i], c[i + 1], i);
  }
  // --- chevron acrobazia sulle salite ---
  for (const z of track.tricks ?? []) {
    const w = road * 0.68;
    const atV = (o) => [o.x, (o.y ?? 0) + 0.02, o.z];
    [z.from - 0.5, z.from + 2.0, z.from + 4.5].forEach((s, idx) => {
      const col = idx % 2 === 0 ? '#ffd21f' : '#ff7a1f';
      const tipF = atV(track.at(s + 1.35, 0));
      const tipB = atV(track.at(s + 0.5, 0));
      const winFL = atV(track.at(s, -w));
      const winBL = atV(track.at(s - 0.85, -w));
      const winFR = atV(track.at(s, w));
      const winBR = atV(track.at(s - 0.85, w));
      mark.quad(winFL, tipF, tipB, winBL, col);
      mark.quad(tipF, winFR, winBR, tipB, col);
    });
  }
  // traguardo a scacchi
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 16; c++) {
      const p = track.at(r * 1 - 1.5), q = track.at(r * 1 - 0.5);
      strip(mark, p, q, -road + c, -road + c + 1, (r + c) & 1 ? C.wallTop : C.line);
    }
  }
  layer(grass, 1);
  layer(dirt, 2);
  layer(tar, 3);
  layer(mark, 4);

  // --- muri, scarpate e ponti ---
  const solid = [];
  group.add(walls(track, C));
  group.add(bridges(track, C));

  // --- barriere: quelle del sottopasso e i parapetti del ponte stanno a quote diverse ---
  for (const b of track.barriers) {
    const len = Math.hypot(b.b.x - b.a.x, b.b.z - b.a.z);
    const a = Math.atan2(b.b.x - b.a.x, b.b.z - b.a.z);
    const base = b.y0 ?? 0;
    const count = Math.round(len / 2.4);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      solid.push(part(new THREE.BoxGeometry(b.r * 2, b.h, len / count - 0.06), i & 1 ? '#ffd21f' : C.wallTop, {
        p: [b.a.x + (b.b.x - b.a.x) * t, base + b.h / 2, b.a.z + (b.b.z - b.a.z) * t], r: [0, a, 0],
      }));
    }
  }

  // --- rampe laterali ---
  for (const r of track.ramps) {
    solid.push(...rampParts(track, r, { color: '#ffd21f', accent: '#ff7a1f', stripes: 1, stripe: r.half * 0.32 }));
    for (const sx of [-1, 1]) {
      const w = sx * (r.half + 0.9);
      solid.push(part(new THREE.ConeGeometry(0.55, 1.1, 4), C.wallTop, { p: [(r.a.x + r.b.x) / 2 + r.uz * w, (r.a.y + r.b.y) / 2 + 0.55, (r.a.z + r.b.z) / 2 - r.ux * w] }));
    }
  }

  // --- arco del traguardo ---
  const s0 = track.at(0);
  const frame = new THREE.Matrix4().makeRotationY(s0.a).setPosition(s0.x, s0.y, s0.z);
  const gate = [];
  for (const x of [-(wall + 0.5), wall + 0.5]) gate.push(part(new THREE.BoxGeometry(1.2, 9, 1.2), '#ff3d55', { p: [x, 4.5, 0] }));
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 26; c++) gate.push(part(new THREE.BoxGeometry(1, 1, 0.8), (r + c) & 1 ? C.wallTop : C.line, { p: [c - 12.5, 8 + r, 0] }));
  }
  solid.push(...gate.map((g) => g.applyMatrix4(frame)));

  // --- frecce all'imbocco della scorciatoia ---
  if (track.cut) {
    const c = track.cutAt(0.08);
    const lead = new THREE.Matrix4().makeRotationY(c.a).setPosition(c.x, c.y, c.z);
    for (const x of [-(track.cutHalf + 1.4), track.cutHalf + 1.4]) {
      const g = [
        part(new THREE.BoxGeometry(0.24, 3, 0.24), '#7a4a1e', { p: [x, 1.5, 0] }),
        part(new THREE.BoxGeometry(2.4, 1.5, 0.2), '#ffd21f', { p: [x, 3.3, 0] }),
        part(new THREE.ConeGeometry(0.5, 0.8, 3), C.wallTop, { p: [x, 3.3, -0.14], s: [1, 1, 0.2] }),
      ];
      solid.push(...g.map((q) => q.applyMatrix4(lead)));
    }
  }
  group.add(new THREE.Mesh(merge(solid), toon()));

  group.add(scenery(track, C));
  group.add(sky(C));
  return group;
}

/** Terreno a scacchi. */
function paintGround(track, C, paint) {
  const { grid } = track;
  const T = 12;
  const x0 = grid.x0 - 240, x1 = grid.x0 + grid.w + 240;
  const z0 = grid.z0 - 240, z1 = grid.z0 + grid.h + 240;
  for (let x = x0, i = 0; x < x1; x += T, i++) {
    for (let z = z0, j = 0; z < z1; z += T, j++) {
      paint.quad([x, 0, z], [x, 0, z + T], [x + T, 0, z + T], [x + T, 0, z], (i + j) & 1 ? C.ground : C.groundB);
    }
  }
}

/** Muri lungo il contorno; dove la strada è in rilevato scendono con una scarpata. */
function walls(track, C) {
  const paint = new FlatPaint();
  const H = 1.5, W = 0.7;
  for (const loop of wallLoops(track)) {
    const m = loop.length;
    const ys = loop.map((p) => track.lowAt(p[0], p[1]));
    const nrm = loop.map((p) => { const k = track.wallNormal(p[0], p[1]); return [p[0] - k.x * W, p[1] - k.z * W]; });
    let run = 0;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const a = loop[i], b = loop[j], c = nrm[j], d = nrm[i];
      const ya = ys[i], yb = ys[j];
      run += Math.hypot(b[0] - a[0], b[1] - a[1]);
      const col = Math.floor(run / 5) & 1 ? C.wallA : C.wallB;
      paint.quad([a[0], ya, a[1]], [a[0], ya + H, a[1]], [b[0], yb + H, b[1]], [b[0], yb, b[1]], col);
      paint.quad([a[0], ya + H, a[1]], [d[0], ya + H, d[1]], [c[0], yb + H, c[1]], [b[0], yb + H, b[1]], C.wallBack);
      paint.quad([d[0], ya + H, d[1]], [d[0], ya, d[1]], [c[0], yb, c[1]], [c[0], yb + H, c[1]], C.wallBack);
      // scarpata del rilevato
      if (ya > 0.3 || yb > 0.3) {
        const e = Math.floor(run / 6) & 1 ? C.earth : C.earthB;
        paint.quad([a[0], 0, a[1]], [a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], 0, b[1]], e);
      }
    }
  }
  const mesh = new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Sotto il ponte: il soffitto del sottopasso. */
function bridges(track, C) {
  const paint = new FlatPaint();
  const { pts, n, wall } = track;
  if (!track.flat) {
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      if (p.y < 1.5 || q.y < 1.5) continue;
      if (track.lowAt(p.x, p.z) > p.y - 1.5) continue; // appoggiato a terra: non è un ponte
      const v = (o, l, dy) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
      paint.quad(v(p, -wall, -1.1), v(q, -wall, -1.1), v(q, wall, -1.1), v(p, wall, -1.1), C.wallTop);
      for (const s of [-1, 1]) paint.quad(v(p, s * wall, -1.1), v(q, s * wall, -1.1), v(q, s * wall, 0), v(p, s * wall, 0), C.earth);
    }
  }
  const group = new THREE.Group();
  if (paint.pos.length) {
    const mesh = new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

/** Alberi e massi fuori dai muri: servono a sentire la velocità. */
function scenery(track, C) {
  const { grid } = track;
  const rng = makeRng(77);
  const tree = merge([
    part(new THREE.CylinderGeometry(0.3, 0.42, 1.8, 6), C.tree[0], { p: [0, 0.9, 0] }),
    part(new THREE.ConeGeometry(2, 3, 7), C.tree[1], { p: [0, 3, 0] }),
    part(new THREE.ConeGeometry(1.5, 2.6, 7), C.tree[2], { p: [0, 4.7, 0] }),
  ]);
  const rock = merge([
    part(new THREE.IcosahedronGeometry(1.4, 0), C.rock[0], { p: [0, 0.7, 0], s: [1, 0.8, 1.1] }),
    part(new THREE.IcosahedronGeometry(0.8, 0), C.rock[1], { p: [1.3, 0.3, 0.5] }),
  ]);
  const spots = { tree: [], rock: [] };
  for (let tries = 0; tries < 3600 && spots.tree.length < 190; tries++) {
    const x = grid.x0 - 30 + rng() * (grid.w + 60), z = grid.z0 - 30 + rng() * (grid.h + 60);
    const d = track.wallDist(x, z);
    if (d < 4.5) continue;
    spots[rng() < 0.82 ? 'tree' : 'rock'].push([x, z, 0.8 + rng() * 0.9, rng() * 6.3]);
  }
  const g = new THREE.Group();
  const mat = toon({ flatShading: true });
  for (const [key, geo] of [['tree', tree], ['rock', rock]]) {
    const mesh = new THREE.InstancedMesh(geo, mat, spots[key].length);
    const m = new THREE.Matrix4();
    spots[key].forEach(([x, z, s, a], i) => mesh.setMatrixAt(i, m.makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z)));
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  return g;
}

/**
 * Dentro o fuori dall'anello della pista (poligono della linea centrale). Le sponde sono
 * raccolte in fasce di z: il raggio ne incontra poche, e la prova costa quasi niente.
 */
export function insideTest(track) {
  const poly = track.pts;
  const n = poly.length;
  const BIN = 8;
  let z0 = Infinity, z1 = -Infinity;
  for (const p of poly) { z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const rows = Math.ceil((z1 - z0) / BIN) + 1;
  const bins = Array.from({ length: rows }, () => []);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[j], b = poly[i];
    if (a.z === b.z) continue;
    const lo = Math.floor((Math.min(a.z, b.z) - z0) / BIN);
    const hi = Math.floor((Math.max(a.z, b.z) - z0) / BIN);
    for (let r = lo; r <= hi; r++) bins[r].push(j);
  }
  return (x, z) => {
    if (z < z0 || z > z1) return false;
    let inside = false;
    for (const j of bins[Math.floor((z - z0) / BIN)]) {
      const a = poly[j], b = poly[(j + 1) % n];
      if ((a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
    }
    return inside;
  };
}

/** Area erbosa disegnata da un poligono (ventaglio dal centro). */
function paintPoly(paint, poly, color) {
  const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
  const cz = poly.reduce((s, p) => s + p.z, 0) / poly.length;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    paint.quad([cx, 0, cz], [a.x, 0, a.z], [b.x, 0, b.z], [cx, 0, cz], color);
  }
}

function sky(C) {
  const geo = new THREE.SphereGeometry(480, 20, 12);
  const top = new THREE.Color(C.sky.top), low = new THREE.Color(C.sky.low);
  const c = new THREE.Color();
  const p = geo.attributes.position;
  const col = [];
  for (let i = 0; i < p.count; i++) {
    c.lerpColors(low, top, Math.min(1, Math.max(0, p.getY(i) / 260)));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false }));
  m.renderOrder = -30;
  m.frustumCulled = false;
  m.name = 'sky';
  return m;
}
