import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';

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

// Isola di Monza: mare intorno, spiaggia sul bordo, montagne dentro.
const THEMES = {
  prato: BASE,
  isola: {
    ...BASE,
    ground: '#49c45a', groundB: '#41b852',
    grass: '#86da52', grassB: '#79cf45',
    sand: '#f2dca4', sandB: '#e8cf94',
    sea: '#1b7fd4', seaDeep: '#0f5fa8',
    earth: '#9a7a46', earthB: '#8a6b3d',
    rock: ['#9a9ab8', '#85859f'],
    cliff: '#a98a5c', cliffB: '#95794f',
    sky: { top: '#0f7ad8', low: '#bdf0ff' },
    coast: 34, // quanto si allarga l'isola oltre i muri
  },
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
  const cliffs = C.coast !== undefined ? new FlatPaint() : null;
  paintGround(track, C, ground, cliffs);
  layer(ground, 0);
  if (cliffs) {
    const m = new THREE.Mesh(cliffs.geometry(true), toon({ side: THREE.DoubleSide }));
    m.frustumCulled = false;
    group.add(m);
  }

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
          strip(into, p, q, lo, hi, i & 1 ? C.grass : C.grassB);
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
    for (let i = 0; i + 1 < c.length; i++) {
      const a = paved ? ((i >> 2) & 1 ? C.road : C.roadB) : ((i >> 1) & 1 ? C.dirt : C.dirtB);
      strip(dirt, c[i], c[i + 1], -track.cutHalf - 0.5, track.cutHalf + 0.5, a);
    }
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

  // --- muri, scarpate e gallerie ---
  const solid = [];
  group.add(walls(track, C));
  group.add(trench(track, C));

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
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    const a = Math.atan2(r.b.x - r.a.x, r.b.z - r.a.z);
    const mx = (r.a.x + r.b.x) / 2, mz = (r.a.z + r.b.z) / 2;
    const y = track.heightAt(track.locate(mx, mz).s);
    const wedge = new THREE.BufferGeometry();
    const hw = r.half, h = r.height ?? 1.5;
    const v = [];
    const tri = (...q) => v.push(...q.flat());
    const A = [-hw, 0, -len / 2], B = [hw, 0, -len / 2], D = [-hw, h, len / 2], E = [hw, h, len / 2];
    const A2 = [-hw, 0, len / 2], B2 = [hw, 0, len / 2];
    tri(A, D, B); tri(B, D, E); // piano inclinato
    tri(A2, B2, E); tri(A2, E, D); // testata
    tri(A, A2, D); tri(B, E, B2); // fianchi
    wedge.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    wedge.computeVertexNormals();
    solid.push(part(wedge, '#ffd21f', { p: [mx, y, mz], r: [0, a, 0] }));
    for (const sx of [-1, 1]) {
      solid.push(part(new THREE.ConeGeometry(0.55, 1.1, 4), C.wallTop, { p: [mx + Math.cos(a) * sx * (hw + 0.9), y + 0.55, mz - Math.sin(a) * sx * (hw + 0.9)] }));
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

/**
 * Terreno a scacchi. Nel tema isola è un altopiano in mezzo al mare: dove finisce la
 * terra si apre una scogliera a picco, e dove la galleria sbuca il prato si apre.
 * I riquadri si dividono in quattro vicino ai bordi, così il contorno non è a gradoni grossi.
 */
function paintGround(track, C, paint, cliffs) {
  const { grid } = track;
  const island = C.coast !== undefined;
  const T = 12;
  const x0 = grid.x0 - 240, x1 = grid.x0 + grid.w + 240;
  const z0 = grid.z0 - 240, z1 = grid.z0 + grid.h + 240;
  const holes = trenchMouths(track);
  const open = island ? seaTest(track, C) : null;
  const water = (x, z) => {
    if (holes.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < o.r * o.r)) return true;
    return open ? open(x, z) : false;
  };
  const edge = island || holes.length;

  const tile = (x, z, t) => {
    const mid = water(x + t / 2, z + t / 2);
    if (edge && t > 3) {
      // riquadro a cavallo del bordo: lo divido per avere un contorno più pulito
      const mixed = [[0, 0], [t, 0], [0, t], [t, t]].some(([a, b]) => water(x + a, z + b) !== mid);
      if (mixed) {
        for (let a = 0; a < t - 1e-6; a += t / 2) for (let b = 0; b < t - 1e-6; b += t / 2) tile(x + a, z + b, t / 2);
        return;
      }
    }
    if (mid) return;
    const odd = (Math.round((x - grid.x0) / T) + Math.round((z - grid.z0) / T)) & 1;
    paint.quad([x, 0, z], [x, 0, z + t], [x + t, 0, z + t], [x + t, 0, z], odd ? C.ground : C.groundB);
    if (!cliffs) return;
    // parete a picco sui lati che danno sull'acqua
    const drop = track.seaY - 0.6;
    const col = odd ? C.cliff : C.cliffB;
    if (water(x - t / 2, z + t / 2)) cliffs.quad([x, 0, z], [x, drop, z], [x, drop, z + t], [x, 0, z + t], col);
    if (water(x + t * 1.5, z + t / 2)) cliffs.quad([x + t, 0, z + t], [x + t, drop, z + t], [x + t, drop, z], [x + t, 0, z], col);
    if (water(x + t / 2, z - t / 2)) cliffs.quad([x + t, 0, z], [x + t, drop, z], [x, drop, z], [x, 0, z], col);
    if (water(x + t / 2, z + t * 1.5)) cliffs.quad([x, 0, z + t], [x, drop, z + t], [x + t, drop, z + t], [x + t, 0, z + t], col);
  };
  for (let x = x0; x < x1; x += T) for (let z = z0; z < z1; z += T) tile(x, z, T);
}

/** Dove la scorciatoia scende sotto terra il terreno si apre: cerchi da bucare. */
function trenchMouths(track) {
  if (!track.cut || track.cut.flat) return [];
  const out = [];
  const c = track.cut.pts;
  for (let i = 0; i < c.length; i++) {
    if (c[i].y > -0.8 || c[i].y < (track.def.shortcut.roof ?? -3.6)) continue;
    out.push({ x: c[i].x, z: c[i].z, r: track.cutHalf + 1.2 });
  }
  return out;
}

/** Muri lungo il contorno; dove la strada è in rilevato scendono con una scarpata. */
function walls(track, C) {
  const paint = new FlatPaint();
  const H = 1.5, W = 0.7;
  // dove la scorciatoia corre sottoterra il suo muro non si deve vedere in superficie
  const buried = track.cut && !track.cut.flat
    ? (x, z) => {
      const q = track.locateCut(x, z);
      return q.dist < track.cutHalf + 2 && track.cutAt(q.t).y < -1.5;
    }
    : () => false;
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
      // davanti all'acqua il muro non c'è: è di lì che si vola
      if (track.inSea(a[0], a[1]) || track.inSea(b[0], b[1])) continue;
      if (buried(a[0], a[1]) || buried(b[0], b[1])) continue;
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

/**
 * Sotto il ponte: il soffitto del sottopasso. Nella scorciatoia interrata: pareti e volta
 * della trincea, così la galleria si vede da dentro e il prato non la copre.
 */
function trench(track, C) {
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
  const cut = track.cut;
  if (cut && !cut.flat) {
    const half = track.cutHalf + 1.2;
    const roof = track.def.shortcut.roof ?? -3.6;
    const c = cut.pts;
    for (let i = 0; i + 1 < c.length; i++) {
      const p = c[i], q = c[i + 1];
      if (p.y > -0.4 && q.y > -0.4) continue;
      const v = (o, l, y) => [o.x - Math.cos(o.a) * l, y, o.z + Math.sin(o.a) * l];
      const col = (i >> 1) & 1 ? C.earth : C.earthB;
      for (const s of [-1, 1]) paint.quad(v(p, s * half, p.y), v(q, s * half, q.y), v(q, s * half, Math.min(0, q.y + 9)), v(p, s * half, Math.min(0, p.y + 9)), col);
      // volta: solo nel tratto profondo
      if (p.y < roof && q.y < roof) {
        paint.quad(v(p, -half, p.y + 5.5), v(q, -half, q.y + 5.5), v(q, half, q.y + 5.5), v(p, half, p.y + 5.5), C.wallTop);
      } else if ((p.y < roof) !== (q.y < roof)) {
        const o = p.y < roof ? p : q; // imboccatura: arco in facciata
        paint.quad(v(o, -half, o.y + 5.5), v(o, -half, 0.4), v(o, half, 0.4), v(o, half, o.y + 5.5), C.wallA);
      }
    }
  }
  const mesh = new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Alberi, massi e montagne fuori dai muri: servono a sentire la velocità. */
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
  const island = C.coast !== undefined;
  const inside = island ? insideTest(track) : null;
  const spots = { tree: [], rock: [] };
  for (let tries = 0; tries < 3200 && spots.tree.length < 190; tries++) {
    const x = grid.x0 - 30 + rng() * (grid.w + 60), z = grid.z0 - 30 + rng() * (grid.h + 60);
    const d = track.wallDist(x, z);
    if (d < 4.5) continue;
    // niente alberi in acqua né sulle montagne: fuori si fermano alla costa, dentro ai piedi dei monti
    if (island && (track.inSea(x, z, 8) || (inside(x, z) ? d > 20 : d > C.coast - 7))) continue;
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
  if (island) {
    g.add(sea(track, C));
    g.add(mountains(track, C, rng));
  }
  return g;
}

/**
 * Dov'è acqua nel tema isola: le zone di mare dichiarate dal circuito, e tutto quello che
 * sta fuori dall'anello oltre la costa. Dentro all'anello è terra: lì ci stanno le montagne.
 */
function seaTest(track, C) {
  const inside = insideTest(track);
  // la galleria sbuca in mezzo alla baia: il tratto coperto sta dentro un promontorio,
  // così la bocca è un arco nella roccia e non un buco in mezzo all'acqua
  const cape = [];
  const R = track.cutHalf + 12;
  const roof = track.def.shortcut?.roof ?? -3.6;
  if (track.cut && !track.cut.flat) for (const p of track.cut.pts) if (p.y <= roof) cape.push(p);
  return (x, z) => {
    if (cape.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < R * R)) return false;
    return track.inSea(x, z) || (track.wallDist(x, z) > C.coast && !inside(x, z));
  };
}

/** Il mare intorno all'isola, con una fascia di bassofondo più chiara. */
function sea(track, C) {
  const { grid } = track;
  const y = track.seaY + 0.6;
  const w = grid.w + 1600, h = grid.h + 1600;
  const paint = new FlatPaint();
  const x0 = grid.x0 - 800, z0 = grid.z0 - 800;
  paint.quad([x0, y, z0], [x0, y, z0 + h], [x0 + w, y, z0 + h], [x0 + w, y, z0], C.seaDeep);
  const mat = () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 6 });
  const m = new THREE.Mesh(paint.geometry(), mat());
  m.frustumCulled = false;
  const g = new THREE.Group();
  g.add(m);
  // bassofondo: una fascia più chiara attorno all'isola
  const foam = new FlatPaint();
  const open = seaTest(track, C);
  const T = 10;
  for (let x = grid.x0 - 200; x < grid.x0 + grid.w + 200; x += T) {
    for (let z = grid.z0 - 200; z < grid.z0 + grid.h + 200; z += T) {
      const cx = x + T / 2, cz = z + T / 2;
      if (!open(cx, cz) || track.wallDist(cx, cz) > C.coast + 34) continue;
      foam.quad([x, y + 0.25, z], [x, y + 0.25, z + T], [x + T, y + 0.25, z + T], [x + T, y + 0.25, z], C.sea);
    }
  }
  const f = new THREE.Mesh(foam.geometry(), mat());
  f.frustumCulled = false;
  g.add(f);
  return g;
}

/** Montagne dentro al circuito: punto di riferimento e sfondo dell'isola. */
function mountains(track, C, rng) {
  const inside = insideTest(track);
  const { grid } = track;
  const parts = [];
  for (let tries = 0; tries < 900 && parts.length < 26; tries++) {
    const x = grid.x0 + rng() * grid.w, z = grid.z0 + rng() * grid.h;
    if (!inside(x, z) || track.wallDist(x, z) < 24) continue;
    if (parts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 46 ** 2)) continue;
    const r = 26 + rng() * 26;
    parts.push({ x, z, r, h: r * (1.0 + rng() * 0.7) });
  }
  const geo = [];
  for (const p of parts) {
    geo.push(part(new THREE.ConeGeometry(p.r, p.h, 7, 1), C.rock[0], { p: [p.x, p.h / 2 - 2, p.z], r: [0, rng() * 6.3, 0] }));
    geo.push(part(new THREE.ConeGeometry(p.r * 0.34, p.h * 0.3, 7, 1), '#fdfbff', { p: [p.x, p.h - 2 - p.h * 0.15, p.z], r: [0, rng() * 6.3, 0] }));
  }
  const g = new THREE.Group();
  if (geo.length) g.add(new THREE.Mesh(merge(geo), toon({ flatShading: true })));
  return g;
}

/**
 * Dentro o fuori dall'anello della pista (poligono della linea centrale). Le sponde sono
 * raccolte in fasce di z: il raggio ne incontra poche, e la prova costa quasi niente.
 */
function insideTest(track) {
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
