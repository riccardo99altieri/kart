import * as THREE from 'three';
import { segDist } from '../sim/track.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import { buildMountainView, MOUNTAIN } from './mountainView.js';
import { buildRoyalView, ROYAL_THEME } from './royalView.js';
import { buildSpaceView, SPACE } from './spaceView.js';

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
  montagna: MOUNTAIN, // Picco di La Thuile: costruito a parte, in mountainView.js
  spazio: SPACE,      // Circuito Lungolargo: costruito a parte, in spaceView.js
  reale: ROYAL_THEME, // Circuito Reale: costruito a parte, in royalView.js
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
  const cs = cutSections(track);
  const ground = new FlatPaint();
  const cliffs = C.coast !== undefined ? new FlatPaint() : null;
  paintGround(track, C, ground, cliffs, cs);
  // collare erboso lungo i bordi della trincea aperta: nasconde la quadrettatura del terreno
  if (cs) paintTrenchRim(cs, C, ground);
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
    const onMainRoad = (o) => {
      for (let j = 0; j < n; j++) if ((pts[j].x - o.x) ** 2 + (pts[j].z - o.z) ** 2 < (road + 0.4) ** 2) return true;
      return false;
    };
    const drawCutSeg = (p, q, i) => {
      if (paved) {
        const col = (i >> 2) & 1 ? C.road : C.roadB;
        const curbW = cs && i <= cs.cutEnd ? cs.half + 0.25 : track.cutHalf + 0.5;
        strip(dirt, p, q, -track.cutHalf, track.cutHalf, col);
        if (cs && i <= cs.cutEnd) {
          // marciapiede laterale continuo fino alla parete: nessuna fessura verso il mare
          const curCol = (i >> 1) & 1 ? '#d4cde0' : '#c3bbd1';
          strip(dirt, p, q, -curbW, -track.cutHalf, curCol);
          strip(dirt, p, q, track.cutHalf, curbW, curCol);
        } else {
          strip(dirt, p, q, -curbW, -track.cutHalf, col);
          strip(dirt, p, q, track.cutHalf, curbW, col);
        }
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
    // prolunga visivamente la piattaforma d'atterraggio davanti alla bocca del salto
    if (cs && cs.apronFront) drawCutSeg(cs.apronFront, c[0], 0);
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

  // --- muri, scarpate e gallerie ---
  const solid = [];
  group.add(walls(track, C));
  group.add(trench(track, C, cs));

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
    const accent = new THREE.BufferGeometry();
    const av = [];
    const sw = hw * 0.32;
    const al = len * 0.42;
    const ah0 = h * ((0.5 - 0.42)), ah1 = h * ((0.5 + 0.42));
    const S0 = [-sw, ah0 + 0.03, -al], S1 = [sw, ah0 + 0.03, -al], S2 = [-sw, ah1 + 0.03, al], S3 = [sw, ah1 + 0.03, al];
    av.push(...S0, ...S2, ...S1, ...S1, ...S2, ...S3);
    accent.setAttribute('position', new THREE.Float32BufferAttribute(av, 3));
    accent.computeVertexNormals();
    solid.push(part(accent, '#ff7a1f', { p: [mx, y, mz], r: [0, a, 0] }));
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
    if (track.def.shortcut.jump) {
      // cartelli gialli ai lati dell'apertura sulla scogliera, rivolti a chi arriva sul rettilineo
      for (const sJump of [131, 161]) {
        const o = track.at(sJump, wall + 1.2);
        const lead = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(o.x, o.y, o.z);
        const g = [
          part(new THREE.BoxGeometry(0.28, 3.2, 0.28), '#7a4a1e', { p: [0, 1.6, 0] }),
          part(new THREE.BoxGeometry(2.6, 1.6, 0.24), '#ffd21f', { p: [0, 3.5, 0] }),
          part(new THREE.ConeGeometry(0.55, 0.9, 3), C.wallTop, { p: [0, 3.5, -0.16], s: [1, 1, 0.2] }),
        ];
        solid.push(...g.map((q) => q.applyMatrix4(lead)));
      }
    } else {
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
  }
  group.add(new THREE.Mesh(merge(solid), toon()));

  group.add(scenery(track, C, cs));
  group.add(sky(C));
  return group;
}

/**
 * Suddivide la scorciatoia interrata in quattro tratti puliti:
 * piattaforma d'atterraggio (se c'è salto), galleria coperta, trincea aperta di risalita, rientro in piano.
 */
function cutSections(track) {
  const cut = track.cut;
  if (!cut || cut.flat) return null;
  const c = cut.pts;
  const half = track.cutHalf + 1.0;
  const roof = track.def.shortcut.roof ?? -6.5;
  const portalInS = track.def.shortcut.portalIn ?? 0;
  let tunnelStart = c.findIndex((p, i) => i * cut.ds >= portalInS && p.y <= roof);
  if (tunnelStart < 0) tunnelStart = c.findIndex((p) => p.y <= roof);
  let tunnelEnd = -1;
  for (let i = c.length - 1; i >= 0; i--) if (c[i].y <= roof) { tunnelEnd = i; break; }
  let cutEnd = c.length - 1;
  for (let i = Math.max(0, tunnelEnd); i < c.length; i++) if (c[i].y >= -0.05) { cutEnd = i; break; }
  const p0 = c[0];
  const apronFront = portalInS > 0
    ? { x: p0.x - Math.sin(p0.a) * 4.5, z: p0.z - Math.cos(p0.a) * 4.5, y: p0.y, a: p0.a, k: 0 }
    : null;
  const pIn = tunnelStart >= 0 ? c[tunnelStart] : null;
  const pOut = tunnelEnd >= 0 ? c[tunnelEnd] : null;
  return {
    c, half, roof, vaultH: 6.0,
    tunnelStart, tunnelEnd, cutEnd,
    apronFront, pIn, pOut,
    dIn: pIn ? { x: Math.sin(pIn.a), z: Math.cos(pIn.a) } : null,
    dOut: pOut ? { x: Math.sin(pOut.a), z: Math.cos(pOut.a) } : null,
  };
}

/** Collare erboso a raso prato attorno alla trincea aperta: elimina ogni giunzione a gradoni. */
function paintTrenchRim(cs, C, ground) {
  if (cs.tunnelEnd < 0 || cs.cutEnd <= cs.tunnelEnd) return;
  const { c, half } = cs;
  const from = Math.max(0, cs.tunnelEnd);
  const to = Math.min(c.length - 2, cs.cutEnd + 2);
  const v = (o, l) => [o.x - Math.cos(o.a) * l, 0, o.z + Math.sin(o.a) * l];
  for (let i = from; i <= to; i++) {
    const p = c[i], q = c[i + 1];
    const col = (i >> 2) & 1 ? C.ground : C.groundB;
    ground.quad(v(p, -half - 4.8), v(q, -half - 4.8), v(q, -half), v(p, -half), col);
    ground.quad(v(p, half), v(q, half), v(q, half + 4.8), v(p, half + 4.8), col);
  }
}

/**
 * Terreno a scacchi. Nel tema isola è un altopiano in mezzo al mare: dove finisce la
 * terra si apre una scogliera a picco, e dove la galleria risale all'aperto il prato si apre
 * senza generare pareti di scogliera dentro la trincea.
 */
function paintGround(track, C, paint, cliffs, cs) {
  const { grid } = track;
  const island = C.coast !== undefined;
  const T = 12;
  const x0 = grid.x0 - 240, x1 = grid.x0 + grid.w + 240;
  const z0 = grid.z0 - 240, z1 = grid.z0 + grid.h + 240;
  const isHole = trenchHoleTest(cs);
  const open = island ? seaTest(track, C, cs) : null;
  const isSea = (x, z) => (open ? open(x, z) : false);
  const voidAt = (x, z) => isHole(x, z) || isSea(x, z);
  const edge = island || !!cs;
  // evita pareti di scogliera che taglino la bocca o il corridoio della galleria
  const blocksCut = (x, z) => {
    if (!cs) return false;
    const { c, half, cutEnd } = cs;
    const r = half + 0.9;
    for (let i = 0; i < cutEnd; i++) {
      if (segDist(x, z, c[i], c[i + 1]).d < r) return true;
    }
    return false;
  };

  const tile = (x, z, t) => {
    const mid = voidAt(x + t / 2, z + t / 2);
    if (edge && t > 1.5) {
      // riquadro a cavallo del bordo: lo divido finemente per contorni puliti
      const pts = [[0, 0], [t, 0], [0, t], [t, t], [t / 2, 0], [t / 2, t], [0, t / 2], [t, t / 2]];
      const mixed = pts.some(([a, b]) => voidAt(x + a, z + b) !== mid);
      if (mixed) {
        for (let a = 0; a < t - 1e-6; a += t / 2) for (let b = 0; b < t - 1e-6; b += t / 2) tile(x + a, z + b, t / 2);
        return;
      }
    }
    if (mid) return;
    const odd = (Math.round((x - grid.x0) / T) + Math.round((z - grid.z0) / T)) & 1;
    paint.quad([x, 0, z], [x, 0, z + t], [x + t, 0, z + t], [x + t, 0, z], odd ? C.ground : C.groundB);
    if (!cliffs) return;
    // parete a picco solo sui lati che danno davvero sul mare, mai attorno al foro di uscita o davanti alla galleria
    const drop = track.seaY - 0.6;
    const col = odd ? C.cliff : C.cliffB;
    if (isSea(x - t / 2, z + t / 2) && !blocksCut(x, z + t / 2)) {
      cliffs.quad([x, 0, z], [x, drop, z], [x, drop, z + t], [x, 0, z + t], col);
    }
    if (isSea(x + t * 1.5, z + t / 2) && !blocksCut(x + t, z + t / 2)) {
      cliffs.quad([x + t, 0, z + t], [x + t, drop, z + t], [x + t, drop, z], [x + t, 0, z], col);
    }
    if (isSea(x + t / 2, z - t / 2) && !blocksCut(x + t / 2, z)) {
      cliffs.quad([x + t, 0, z], [x + t, drop, z], [x, drop, z], [x, 0, z], col);
    }
    if (isSea(x + t / 2, z + t * 1.5) && !blocksCut(x + t / 2, z + t)) {
      cliffs.quad([x, 0, z + t], [x, drop, z + t], [x + t, drop, z + t], [x + t, 0, z + t], col);
    }
  };
  for (let x = x0; x < x1; x += T) for (let z = z0; z < z1; z += T) tile(x, z, T);
}

/** Dove la rampa di uscita risale all'aperto il prato si apre esattamente lungo la trincea. */
function trenchHoleTest(cs) {
  if (!cs || cs.tunnelEnd < 0 || cs.cutEnd <= cs.tunnelEnd) return () => false;
  const { c, half, tunnelEnd, cutEnd, pOut, dOut } = cs;
  const segs = [];
  for (let i = Math.max(0, tunnelEnd); i < cutEnd; i++) {
    if (c[i].y >= -0.05 && c[i + 1].y >= -0.05) continue;
    segs.push([c[i], c[i + 1]]);
  }
  if (!segs.length) return () => false;
  const pad = half + 0.55;
  return (x, z) => {
    // non bucare il prato dietro il portale d'uscita: il tetto della galleria resta coperto d'erba
    if (pOut && (x - pOut.x) * dOut.x + (z - pOut.z) * dOut.z < 0.2) return false;
    for (const [a, b] of segs) if (segDist(x, z, a, b).d < pad) return true;
    return false;
  };
}

/** Muri lungo il contorno; dove la strada è in rilevato scendono con una scarpata. */
function walls(track, C) {
  const paint = new FlatPaint();
  const H = 1.5, W = 0.7;
  // dove la scorciatoia corre sottoterra o in trincea il muro di superficie non si deve vedere
  const buried = track.cut && !track.cut.flat
    ? (x, z) => {
      const q = track.locateCut(x, z);
      return q.dist < track.cutHalf + 2.5 && track.cutAt(q.t).y < -0.15;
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

/** Profilo ad arco a 7 segmenti per la volta della galleria: da sinistra a destra. */
const archProfile = (W, H) => [
  [-W, 0],
  [-W, H * 0.58],
  [-W * 0.72, H * 0.88],
  [-W * 0.34, H],
  [W * 0.34, H],
  [W * 0.72, H * 0.88],
  [W, H * 0.58],
  [W, 0],
];

/** Sposta un punto lungo la sua tangente. */
const shiftPt = (o, ds) => ({ ...o, x: o.x + Math.sin(o.a) * ds, z: o.z + Math.cos(o.a) * ds });

/** Portale in pietra con cornice ad arco e testata incastrata nella scogliera o nel prato. */
function addPortal(paint, glow, o, dirSign, W, H, C, entrance, seaY) {
  const v = (p, l, y) => [p.x - Math.cos(p.a) * l, y, p.z + Math.sin(p.a) * l];
  const oF = shiftPt(o, dirSign * 1.1);
  const oB = shiftPt(o, -dirSign * 1.3);
  const inner = archProfile(W, H);
  const outer = archProfile(W + 1.15, H + 0.95);
  const sideW = entrance ? W + 6.0 : W + 1.4;
  const yTop = Math.max(0.04, o.y + H + 0.95);
  const yWingBot = entrance ? seaY - 1.5 : o.y - 0.5;
  const frameCol = '#d8d2e6';
  const frameDark = '#b8b0c9';
  const headCol = entrance ? C.cliff : '#a28860';
  const copingCol = '#e6e0f0';

  for (let k = 0; k + 1 < inner.length; k++) {
    const [li0, yi0] = inner[k], [li1, yi1] = inner[k + 1];
    const [lo0, yo0] = outer[k], [lo1, yo1] = outer[k + 1];
    const col = k === 3 && entrance ? C.wallA : frameCol;
    // faccia anteriore della cornice ad arco
    paint.quad(v(oF, li0, o.y + yi0), v(oF, lo0, o.y + yo0), v(oF, lo1, o.y + yo1), v(oF, li1, o.y + yi1), col);
    // intradosso (spessore dell'arco)
    paint.quad(v(oF, li0, o.y + yi0), v(oB, li0, o.y + yi0), v(oB, li1, o.y + yi1), v(oF, li1, o.y + yi1), frameDark);
    // timpano sopra la cornice fino al bordo del prato/scogliera
    if (k >= 1 && k <= 5) {
      paint.quad(v(oF, lo0, o.y + yo0), v(oF, lo0, yTop), v(oF, lo1, yTop), v(oF, lo1, o.y + yo1), headCol);
    }
  }
  // ali laterali che si innestano nella scogliera o nelle pareti della trincea
  const wOut = W + 1.15;
  paint.quad(v(oF, -sideW, yWingBot), v(oF, -sideW, yTop), v(oF, -wOut, yTop), v(oF, -wOut, yWingBot), headCol);
  paint.quad(v(oF, wOut, yWingBot), v(oF, wOut, yTop), v(oF, sideW, yTop), v(oF, sideW, yWingBot), headCol);
  // chiusura superiore (cappello del portale) e cordolo di coronamento
  paint.quad(v(oF, -sideW, yTop), v(oB, -sideW, yTop), v(oB, sideW, yTop), v(oF, sideW, yTop), copingCol);
  paint.quad(v(oF, -sideW, yTop), v(oF, -sideW, yTop + 0.32), v(oF, sideW, yTop + 0.32), v(oF, sideW, yTop), frameDark);
  paint.quad(v(oF, -sideW, yTop + 0.32), v(oB, -sideW, yTop + 0.32), v(oB, sideW, yTop + 0.32), v(oF, sideW, yTop + 0.32), copingCol);
  paint.quad(v(oB, -sideW, yTop), v(oB, -sideW, yTop + 0.32), v(oB, sideW, yTop + 0.32), v(oB, sideW, yTop), frameDark);
  // fianchi esterni della testa del portale
  for (const s of [-1, 1]) {
    paint.quad(v(oF, s * sideW, yWingBot), v(oB, s * sideW, yWingBot), v(oB, s * sideW, yTop), v(oF, s * sideW, yTop), headCol);
  }
  // bande luminose gialle ai lati del portale d'ingresso: guidano l'occhio durante il salto
  if (entrance) {
    const oGlow = shiftPt(oF, dirSign * 0.08);
    for (const s of [-1, 1]) {
      glow.quad(
        v(oGlow, s * (W + 0.25), o.y + 0.6),
        v(oGlow, s * (W + 0.9), o.y + 0.6),
        v(oGlow, s * (W + 0.9), o.y + H * 0.56),
        v(oGlow, s * (W + 0.25), o.y + H * 0.56),
        '#ffd21f',
      );
    }
    glow.quad(
      v(oGlow, -2.0, o.y + H + 0.25),
      v(oGlow, 2.0, o.y + H + 0.25),
      v(oGlow, 2.0, o.y + H + 0.72),
      v(oGlow, -2.0, o.y + H + 0.72),
      '#ffd21f',
    );
  }
}

/**
 * Sotto il ponte: il soffitto del sottopasso. Nella scorciatoia interrata:
 * piattaforma d'atterraggio con basamento, galleria a volta con costoloni luminosi,
 * portali in pietra e trincea di uscita con muri di contenimento.
 */
function trench(track, C, cs) {
  const paint = new FlatPaint();
  const glow = new FlatPaint();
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
  if (cs) {
    const { c, half, vaultH, tunnelStart, tunnelEnd, cutEnd, apronFront } = cs;
    const v = (o, l, y) => [o.x - Math.cos(o.a) * l, y, o.z + Math.sin(o.a) * l];
    const seaBot = track.seaY - 1.5;

    // --- 1. piattaforma d'atterraggio davanti al portale: basamento in roccia + parapetti bassi ---
    if (tunnelStart > 0) {
      const apronPts = apronFront ? [apronFront, ...c.slice(0, tunnelStart + 1)] : c.slice(0, tunnelStart + 1);
      const first = apronPts[0];
      // testata anteriore del molo che affonda in mare
      paint.quad(v(first, -half - 1.0, seaBot), v(first, -half, first.y), v(first, half, first.y), v(first, half + 1.0, seaBot), C.cliff);
      for (let i = 0; i + 1 < apronPts.length; i++) {
        const p = apronPts[i], q = apronPts[i + 1];
        const rockCol = i & 1 ? C.cliff : C.cliffB;
        const railCol = i & 1 ? C.wallA : C.wallB;
        for (const s of [-1, 1]) {
          // basamento roccioso fino al fondo del mare
          paint.quad(v(p, s * (half + 1.0), seaBot), v(q, s * (half + 1.0), seaBot), v(q, s * half, q.y), v(p, s * half, p.y), rockCol);
          // basso parapetto guida sui fianchi della piattaforma
          paint.quad(v(p, s * half, p.y), v(q, s * half, q.y), v(q, s * half, q.y + 0.78), v(p, s * half, p.y + 0.78), railCol);
          paint.quad(v(p, s * half, p.y + 0.78), v(q, s * half, q.y + 0.78), v(q, s * (half + 0.55), q.y + 0.78), v(p, s * (half + 0.55), p.y + 0.78), '#dfd9eb');
          paint.quad(v(p, s * (half + 0.55), p.y), v(q, s * (half + 0.55), q.y), v(q, s * (half + 0.55), q.y + 0.78), v(p, s * (half + 0.55), p.y + 0.78), '#9a92ad');
        }
      }
    }

    // --- 2. galleria coperta a volta con costoloni e luci sul soffitto ---
    if (tunnelStart >= 0 && tunnelEnd > tunnelStart) {
      const prof = archProfile(half, vaultH);
      const ribProf = archProfile(half - 0.38, vaultH - 0.35);
      for (let i = tunnelStart; i < tunnelEnd; i++) {
        const p = c[i], q = c[i + 1];
        const alt = (i >> 1) & 1;
        for (let k = 0; k + 1 < prof.length; k++) {
          const [l0, y0] = prof[k], [l1, y1] = prof[k + 1];
          let col;
          if (k === 0 || k === 6) col = alt ? '#a38c69' : '#947e5e';
          else if (k === 3) col = alt ? '#2e2648' : '#282040';
          else col = alt ? '#453b66' : '#3b3259';
          paint.quad(v(p, l0, p.y + y0), v(q, l0, q.y + y0), v(q, l1, q.y + y1), v(p, l1, p.y + y1), col);
        }
        // zoccolo in cemento lungo la base delle pareti: sigilla l'attacco con la strada
        for (const s of [-1, 1]) {
          const curbCol = alt ? '#dad4e8' : '#cbc3dc';
          paint.quad(v(p, s * (half - 0.15), p.y - 0.2), v(q, s * (half - 0.15), q.y - 0.2), v(q, s * (half - 0.15), q.y + 0.65), v(p, s * (half - 0.15), p.y + 0.65), curbCol);
        }
        // costolone strutturale e barra luminosa ogni 7 segmenti (~14 m)
        if ((i - tunnelStart) >= 4 && (tunnelEnd - i) >= 4 && (i - tunnelStart) % 7 === 0) {
          const ra = shiftPt(p, -0.45), rb = shiftPt(p, 0.45);
          for (let k = 0; k + 1 < prof.length; k++) {
            const [l0, y0] = prof[k], [l1, y1] = prof[k + 1];
            const [rl0, ry0] = ribProf[k], [rl1, ry1] = ribProf[k + 1];
            paint.quad(v(ra, rl0, p.y + ry0), v(rb, rl0, p.y + ry0), v(rb, rl1, p.y + ry1), v(ra, rl1, p.y + ry1), '#5c5280');
            paint.quad(v(ra, l0, p.y + y0), v(ra, rl0, p.y + ry0), v(ra, rl1, p.y + ry1), v(ra, l1, p.y + y1), '#6f6594');
            paint.quad(v(rb, l0, p.y + y0), v(rb, rl0, p.y + ry0), v(rb, rl1, p.y + ry1), v(rb, l1, p.y + y1), '#6f6594');
          }
          // striscia luminosa calda in chiave di volta
          const ly = p.y + vaultH - 0.42;
          glow.quad(v(ra, -2.1, ly), v(rb, -2.1, ly), v(rb, 2.1, ly), v(ra, 2.1, ly), '#fff3bd');
        }
      }
      // portali d'ingresso e d'uscita
      addPortal(paint, glow, c[tunnelStart], -1, half, vaultH, C, true, track.seaY);
      addPortal(paint, glow, c[tunnelEnd], 1, half, vaultH, C, false, track.seaY);
    }

    // --- 3. trincea aperta di risalita: muri di contenimento che degradano dolcemente fino al prato ---
    if (tunnelEnd >= 0 && cutEnd > tunnelEnd) {
      for (let i = tunnelEnd; i < cutEnd; i++) {
        const p = c[i], q = c[i + 1];
        if (p.y >= -0.04 && q.y >= -0.04) continue;
        const alt = (i >> 1) & 1;
        const wallCol = alt ? '#ab916a' : '#9b825d';
        const capCol = '#dfd9eb';
        for (const s of [-1, 1]) {
          // parete di contenimento dal piano stradale fino a quota prato (y = 0)
          paint.quad(v(p, s * half, p.y - 0.25), v(q, s * half, q.y - 0.25), v(q, s * half, 0), v(p, s * half, 0), wallCol);
          // cordolo in pietra sul ciglio della trincea finché il muro ha spessore
          if (p.y < -0.35 && q.y < -0.35) {
            paint.quad(v(p, s * half, 0), v(q, s * half, 0), v(q, s * half, 0.22), v(p, s * half, 0.22), '#b8b0c9');
            paint.quad(v(p, s * half, 0.22), v(q, s * half, 0.22), v(q, s * (half + 0.7), 0.22), v(p, s * (half + 0.7), 0.22), capCol);
            paint.quad(v(p, s * (half + 0.7), 0), v(q, s * (half + 0.7), 0), v(q, s * (half + 0.7), 0.22), v(p, s * (half + 0.7), 0.22), '#b8b0c9');
          }
        }
      }
    }
  }
  const group = new THREE.Group();
  if (paint.pos.length) {
    const mesh = new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  if (glow.pos.length) {
    const gm = new THREE.Mesh(glow.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    gm.frustumCulled = false;
    group.add(gm);
  }
  return group;
}

/** Alberi, massi e montagne fuori dai muri: servono a sentire la velocità. */
function scenery(track, C, cs) {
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
  const open = island ? seaTest(track, C, cs) : null;
  const isHole = trenchHoleTest(cs);
  const mtn = island ? mountains(track, C, rng, inside) : null;
  const spots = { tree: [], rock: [] };
  for (let tries = 0; tries < 3600 && spots.tree.length < 190; tries++) {
    const x = grid.x0 - 30 + rng() * (grid.w + 60), z = grid.z0 - 30 + rng() * (grid.h + 60);
    const d = track.wallDist(x, z);
    if (d < 4.5) continue;
    if (isHole(x, z)) continue;
    // niente alberi in acqua, troppo vicini alla scogliera o dentro le montagne
    if (island) {
      if (open(x, z) || open(x + 5, z) || open(x - 5, z) || open(x, z + 5) || open(x, z - 5)) continue;
      if (inside(x, z) ? d > 20 : d > C.coast - 7) continue;
      if (mtn.peaks.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + 1.5) ** 2)) continue;
    }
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
    g.add(sea(track, C, cs));
    g.add(mtn.group);
  }
  return g;
}

/**
 * Dov'è acqua nel tema isola: le zone di mare dichiarate dal circuito, e tutto quello che
 * sta fuori dall'anello oltre la costa. Dentro all'anello è terra: lì ci stanno le montagne.
 */
function seaTest(track, C, cs) {
  const inside = insideTest(track);
  // la galleria corre dentro un promontorio costiero tagliato netto sul piano del portale d'ingresso
  const cape = [];
  const R = track.cutHalf + 18;
  if (cs && cs.tunnelStart >= 0 && cs.tunnelEnd >= cs.tunnelStart) {
    for (let i = cs.tunnelStart; i <= cs.tunnelEnd; i++) cape.push(cs.c[i]);
  }
  const pIn = cs?.pIn;
  const dIn = cs?.dIn;
  return (x, z) => {
    if (cape.length) {
      let inFront = false;
      if (pIn && (x - pIn.x) ** 2 + (z - pIn.z) ** 2 < (R + 8) ** 2) {
        const along = (x - pIn.x) * dIn.x + (z - pIn.z) * dIn.z;
        if (along < -0.2) inFront = true;
      }
      if (!inFront && cape.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < R * R)) return false;
    }
    return track.inSea(x, z) || (track.wallDist(x, z) > C.coast && !inside(x, z));
  };
}

/** Il mare intorno all'isola, con una fascia di bassofondo più chiara. */
function sea(track, C, cs) {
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
  const open = seaTest(track, C, cs);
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

/** Montagne dentro al circuito: il raggio è sempre limitato dalla distanza reale ai muri. */
function mountains(track, C, rng, inside) {
  const { grid } = track;
  const peaks = [];
  const margin = 6;
  const clear = (x, z, r) => {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (track.wallDist(px, pz) < margin || track.inSea(px, pz, 4)) return false;
    }
    return true;
  };
  for (let tries = 0; tries < 1400 && peaks.length < 24; tries++) {
    const x = grid.x0 + rng() * grid.w, z = grid.z0 + rng() * grid.h;
    const d = track.wallDist(x, z);
    if (!inside(x, z) || d < 18) continue;
    // la distanza chamfer può sovrastimare fino all'8%: teniamo margine e verifichiamo l'intera base
    let r = Math.min(d / 1.1 - margin, 14 + rng() * 22);
    if (r < 10) continue;
    while (r >= 10 && !clear(x, z, r)) r -= 2;
    if (r < 10) continue;
    if (peaks.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < Math.max(20, (p.r + r) * 0.65) ** 2)) continue;
    peaks.push({ x, z, r, h: r * (1.35 + rng() * 0.65) });
  }
  const geo = [];
  for (const p of peaks) {
    const rot = rng() * 6.3;
    geo.push(part(new THREE.ConeGeometry(p.r, p.h, 7, 1), C.rock[0], { p: [p.x, p.h / 2 - 1.5, p.z], r: [0, rot, 0] }));
    geo.push(part(new THREE.ConeGeometry(p.r * 0.34, p.h * 0.3, 7, 1), '#fdfbff', { p: [p.x, p.h - 1.5 - p.h * 0.15, p.z], r: [0, rot, 0] }));
  }
  const group = new THREE.Group();
  if (geo.length) group.add(new THREE.Mesh(merge(geo), toon({ flatShading: true })));
  return { group, peaks };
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
