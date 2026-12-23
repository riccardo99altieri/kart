import * as THREE from 'three';
import { wallLoops } from './trackView.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import { noise2, racingLine } from './scenery.js';
import { royalLife } from './royalScene.js';

// Tema "reale": giardino curatissimo del castello, grande curva parabolica e ponte
// sospeso sopra un crepaccio altissimo.
export const ROYAL_THEME = {
  lawn: '#7bd45e', lawnB: '#6bc752',
  grass: '#96e064', grassB: '#89d558',
  road: '#6c6482', roadB: '#655d7a', rubber: '#574f6b',
  paving: ['#a99bb4', '#a092ac', '#b2a5bb'], pavingRut: '#8f829d', // il ponte è lastricato
  line: '#fff6de',
  kerbA: '#e0355a', kerbB: '#fff6de',
  stone: '#fbeede', stoneB: '#eddcc8', stoneDark: '#cdb8a6',
  gold: '#ffd21f',
  crimson: '#e0355a',
  royalBlue: '#3f6fe0',
  hedge: '#2f9a58', hedgeTop: '#4fb870',
  strata: ['#c9a487', '#b58d78', '#d9b698', '#a37f78', '#c79a80'],
  mist: '#f4e8fb',
  dark: '#241b3d',
  sky: { top: '#2f72d8', low: '#f6e2f5' },
  light: { sky: '#fff2f8', ground: '#8f86b8', hemi: 1.75, sun: '#ffeec8', power: 2.3, pos: [-50, 58, -52] },
  fog: [280, 1500],
  far: 2200,
};

const CHASM_Y = -115;
const MIST_Y = -92;

const layerMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -rank,
  polygonOffsetUnits: -rank * 6,
});

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    if ((a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

/** C'è prato in (x, z)? Il pianoro si ferma lungo la falesia sud e prosegue a nord, est e ovest. */
function lawnTest(track) {
  const rim = track.def.landmarks.gardenRim;
  return (x, z) => z <= -135 || inPoly(x, z, rim) || (x < -180 && z < -30) || (x > 165 && z < -10);
}

/**
 * Altopiano del giardino reale e crepaccio altissimo a sud:
 * - prato rigato curatissimo a quota 0m sul pianoro nord;
 * - pareti rocciose a picco sul lato sud fino a CHASM_Y;
 * - nebbia nel fondo del crepaccio.
 */
function gardenAndChasm(track, C) {
  const g = new THREE.Group();
  const cliffTest = lawnTest(track);
  const lawn = new FlatPaint();
  const cliffs = new FlatPaint(), rough = noise2(14);
  const T = 14;
  const x0 = -560, x1 = 560, z0 = -540, z1 = 160;
  const tile = (x, z, t) => {
    const mid = cliffTest(x + t / 2, z + t / 2);
    if (t > 3.5) {
      const pts = [[0, 0], [t, 0], [0, t], [t, t], [t / 2, 0], [t / 2, t], [0, t / 2], [t, t / 2]];
      if (pts.some(([a, b]) => cliffTest(x + a, z + b) !== mid)) {
        for (let a = 0; a < t - 1e-6; a += t / 2) for (let b = 0; b < t - 1e-6; b += t / 2) tile(x + a, z + b, t / 2);
        return;
      }
    }
    if (!mid) return;
    // strisce curate da giardino reale
    const stripe = Math.round((x - x0) / T) & 1;
    lawn.quad([x, 0, z], [x, 0, z + t], [x + t, 0, z + t], [x + t, 0, z], stripe ? C.lawn : C.lawnB);

    // parete a strati, con gli scalini un po' irregolari
    const wallQuad = (ax, az, bx, bz) => {
      const lev = [0, -7, -20, -38, -62, CHASM_Y], y = (k, X, Z) => (k ? lev[k] + (rough(X / 7, Z / 7 + k * 5) - 0.5) * 8 : 0);
      for (let k = 0; k < 5; k++) cliffs.quad([ax, y(k, ax, az), az], [ax, y(k + 1, ax, az), az], [bx, y(k + 1, bx, bz), bz], [bx, y(k, bx, bz), bz], C.strata[k]);
    };
    if (!cliffTest(x - t / 2, z + t / 2)) wallQuad(x, z, x, z + t);
    if (!cliffTest(x + t * 1.5, z + t / 2)) wallQuad(x + t, z + t, x + t, z);
    if (!cliffTest(x + t / 2, z - t / 2)) wallQuad(x + t, z, x, z);
    if (!cliffTest(x + t / 2, z + t * 1.5)) wallQuad(x, z + t, x + t, z + t);
  };
  for (let x = x0; x < x1; x += T) for (let z = z0; z < z1; z += T) tile(x, z, T);

  const lm = new THREE.Mesh(lawn.geometry(), layerMat(0));
  lm.renderOrder = -20;
  lm.frustumCulled = false;
  g.add(lm);

  const cm = new THREE.Mesh(cliffs.geometry(true), toon({ side: THREE.DoubleSide }));
  cm.frustumCulled = false;
  g.add(cm);

  // mare di nebbia sul fondo del crepaccio
  const mist = new THREE.Mesh(
    new THREE.CircleGeometry(1400, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: C.mist }),
  );
  mist.position.set(-40, MIST_Y, 80);
  mist.frustumCulled = false;
  g.add(mist);

  return g;
}

/**
 * Carreggiata reale, curve paraboliche (suddivisione trasversale in 8 strisce),
 * banchine d'erba progressive, prato N1, ponte sospeso sul crepaccio e piloni del viadotto.
 */
function roadsAndBridge(track, C) {
  const { pts, n, ds } = track;
  const g = new THREE.Group();
  const grass = new FlatPaint(), tar = new FlatPaint(), marks = new FlatPaint(), sides = new FlatPaint();

  const V = (o, sVal, l) => [
    o.x - Math.cos(o.a) * l,
    track.heightAt(sVal, l),
    o.z + Math.sin(o.a) * l,
  ];
  const stripY = (paint, p, sp, q, sq, l0, l1, col, dy = 0) => {
    const a = V(p, sp, l0), b = V(q, sq, l0), c = V(q, sq, l1), d = V(p, sp, l1);
    a[1] += dy; b[1] += dy; c[1] += dy; d[1] += dy;
    paint.quad(a, b, c, d, col);
  };

  // N1: prato interno del tornante #14-#19
  const n1Poly = track.def.areas?.[0]?.poly;
  if (n1Poly) {
    const cx = n1Poly.reduce((s, p) => s + p.x, 0) / n1Poly.length;
    const cz = n1Poly.reduce((s, p) => s + p.z, 0) / n1Poly.length;
    for (let i = 0; i < n1Poly.length; i++) {
      const a = n1Poly[i], b = n1Poly[(i + 1) % n1Poly.length];
      grass.quad([cx, 0, cz], [a.x, 0, a.z], [b.x, 0, b.z], [cx, 0, cz], C.grass);
    }
  }

  const line = racingLine(track, 5);
  for (let i = 0; i < n; i++) {
    const sp = i * ds, sq = (i + 1) * ds;
    const sMid = (i + 0.5) * ds;
    const p = pts[i], q = pts[(i + 1) % n];
    const band = (i >> 2) & 1;

    if (track.inJumpGap(sMid)) continue;

    const rwP = p.rw, rwQ = q.rw;
    const bankHere = track.bankAt(sp, rwP).dy > 0.02 || track.bankAt(sq, rwQ).dy > 0.02;
    const bridge = p.voidEdge || q.voidEdge;

    // 1. banchine d'erba del giardino (solo fuori dal ponte sul crepaccio)
    if (!bridge) {
      const gCol = band ? C.grass : C.grassB;
      if (p.sl > 0.2 || q.sl > 0.2) {
        grass.quad(V(p, sp, -(rwP + p.sl + 0.6)), V(q, sq, -(rwQ + q.sl + 0.6)), V(q, sq, -rwQ), V(p, sp, -rwP), gCol);
      }
      if (p.sr > 0.2 || q.sr > 0.2) {
        const sub = bankHere ? 3 : 1;
        for (let k = 0; k < sub; k++) {
          const f0 = k / sub, f1 = (k + 1) / sub;
          grass.quad(
            V(p, sp, rwP + (p.sr + 0.6) * f0), V(q, sq, rwQ + (q.sr + 0.6) * f0),
            V(q, sq, rwQ + (q.sr + 0.6) * f1), V(p, sp, rwP + (p.sr + 0.6) * f1),
            gCol,
          );
        }
      }
    }

    // 2. carreggiata asfaltata (8 strisce laterali nelle curve paraboliche per curvatura dolce)
    const slices = bankHere || bridge ? 8 : 2;
    const rCol = band ? C.road : C.roadB;
    for (let k = 0; k < slices; k++) {
      const f0 = -1 + (2 * k) / slices;
      const f1 = -1 + (2 * (k + 1)) / slices;
      tar.quad(
        V(p, sp, rwP * f0), V(q, sq, rwQ * f0),
        V(q, sq, rwQ * f1), V(p, sp, rwP * f1),
        bridge ? C.paving[((i >> 1) * 2 + k * 5 + (((i >> 1) & 1) ? k >> 1 : k)) % 3] : rCol,
      );
    }

    // 3. cordoli e linea centrale tratteggiata (su marks per evitare z-fighting con tar)
    const bend = Math.abs(p.k) > 0.008;
    const edgeCol = bend ? ((i & 1) ? C.kerbA : C.kerbB) : C.line;
    const edgeW = bend ? 0.9 : 0.4;
    const mQuad = (l0p, l0q, l1q, l1p, col) => {
      const a = V(p, sp, l0p), b = V(q, sq, l0q), c = V(q, sq, l1q), d = V(p, sp, l1p);
      a[1] += 0.02; b[1] += 0.02; c[1] += 0.02; d[1] += 0.02;
      marks.quad(a, b, c, d, col);
    };
    // gomma lungo la traiettoria; sul lastricato del ponte sono i solchi delle carrozze
    if (i > 1 && i < n - 2) for (const o of [-1.2, 1.2]) mQuad(line[i] + o - 0.45, line[i + 1] + o - 0.45, line[i + 1] + o + 0.45, line[i] + o + 0.45, bridge ? C.pavingRut : C.rubber);
    mQuad(-rwP, -rwQ, -rwQ + edgeW, -rwP + edgeW, edgeCol);
    mQuad(rwP - edgeW, rwQ - edgeW, rwQ, rwP, edgeCol);
    if (i % 5 < 2) stripY(marks, p, sp, q, sq, -0.18, 0.18, C.line, 0.025);

    // 4. bordo in pietra e spessore sottile del ponte sul crepaccio (max 0.45 m per non coprire la vista nel sottopasso)
    if (bridge) {
      const trimW = 0.75;
      const depth = 0.45;
      for (const sg of [-1, 1]) {
        const lIn = sg * rwP, lInQ = sg * rwQ;
        const lOut = sg * (rwP + trimW), lOutQ = sg * (rwQ + trimW);
        const a = V(p, sp, lIn), b = V(q, sq, lInQ), c = V(q, sq, lOutQ), d = V(p, sp, lOut);
        if (sg > 0) sides.quad(a, b, c, d, C.stone);
        else sides.quad(d, c, b, a, C.stone);
        // bordo dorato esterno
        sides.quad(d, c, [c[0], c[1] - depth, c[2]], [d[0], d[1] - depth, d[2]], band ? C.stoneB : C.stoneDark);
      }
      // intradosso del ponte
      const uA = V(p, sp, -(rwP + trimW)), uB = V(q, sq, -(rwQ + trimW));
      const uC = V(q, sq, rwQ + trimW), uD = V(p, sp, rwP + trimW);
      uA[1] -= depth; uB[1] -= depth; uC[1] -= depth; uD[1] -= depth;
      sides.quad(uA, uD, uC, uB, C.stoneDark);

      // testate nette ai bordi dei due salti J3 (#30) e J2 (#10)
      if (track.inJumpGap(sp - ds * 0.5)) {
        const tL = V(p, sp, -(rwP + trimW)), tR = V(p, sp, rwP + trimW);
        sides.quad(tL, tR, [tR[0], tR[1] - 3.2, tR[2]], [tL[0], tL[1] - 3.2, tL[2]], C.stoneDark);
      }
      if (track.inJumpGap(sq + ds * 0.5)) {
        const tL = V(q, sq, -(rwQ + trimW)), tR = V(q, sq, rwQ + trimW);
        sides.quad(tL, tR, [tR[0], tR[1] - 3.2, tR[2]], [tL[0], tL[1] - 3.2, tL[2]], C.stoneDark);
      }
    } else if (bankHere) {
      // muro di sostegno in pietra sotto la sponda rialzata della curva parabolica
      const outP = rwP + p.sr + 0.6, outQ = rwQ + q.sr + 0.6;
      const topA = V(p, sp, outP), topB = V(q, sq, outQ);
      if (topA[1] > 0.25 || topB[1] > 0.25) {
        sides.quad(topA, topB, [topB[0], 0, topB[2]], [topA[0], 0, topA[2]], band ? C.stone : C.stoneB);
      }
    }
  }

  // linea di partenza / traguardo a scacchi (SF1)
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 20; c++) {
      const l0 = -10.5 + c * 1.05, l1 = l0 + 1.05;
      const p = track.at(r - 1.5), q = track.at(r - 0.5);
      stripY(marks, p, r - 1.5, q, r - 0.5, l0, l1, (r + c) & 1 ? C.dark : C.line, 0.03);
    }
  }

  // tappeto rosso bordato d'oro sulla griglia di partenza
  for (let k = 0; k < 20; k++) {
    const s0 = -44 + k * 2, s1 = s0 + 2, p = track.at(s0), q = track.at(s1);
    stripY(marks, p, s0, q, s1, -4, 4, k & 1 ? '#d92f54' : '#cf2a4e', 0.028);
    for (const sg of [-1, 1]) stripY(marks, p, s0, q, s1, sg * 4, sg * 4.45, C.gold, 0.028);
  }
  for (let k = 0; k < 8; k++) {
    const s = -5 - k * 4.6, l = k % 2 ? 3 : -3, A = (o, x) => V(track.at(s + o), s + o, x), up = (a) => [a[0], a[1] + 0.035, a[2]];
    marks.quad(up(A(0, l - 1.5)), up(A(0.28, l - 1.5)), up(A(0.28, l + 1.5)), up(A(0, l + 1.5)), C.line);
    for (const e of [-1.5, 1.22]) marks.quad(up(A(-1.4, l + e)), up(A(0, l + e)), up(A(0, l + e + 0.28)), up(A(-1.4, l + e + 0.28)), C.line);
  }

  // strisce di pericolo davanti ai due salti nel vuoto
  for (const gap of track.jumpGaps) {
    for (const sEdge of [gap.from - 2, gap.to]) {
      const p = track.at(sEdge), q = track.at(sEdge + 2);
      const rw = track.roadHalfAt(sEdge);
      for (let c = 0; c < 14; c++) {
        const l0 = -rw + (c * 2 * rw) / 14, l1 = l0 + (2 * rw) / 14;
        stripY(marks, p, sEdge, q, sEdge + 2, l0, l1, c & 1 ? C.dark : C.gold, 0.03);
      }
    }
  }

  for (const [paint, rank] of [[grass, 1], [tar, 2], [marks, 3]]) {
    if (!paint.pos.length) continue;
    const m = new THREE.Mesh(paint.geometry(), layerMat(rank));
    m.frustumCulled = false;
    g.add(m);
  }
  if (sides.pos.length) {
    const sm = new THREE.Mesh(sides.geometry(true), toon({ side: THREE.DoubleSide }));
    sm.frustumCulled = false;
    g.add(sm);
  }
  return g;
}

/** Balustrata reale e siepe curata lungo il perimetro del giardino (mai sul ponte o nei salti). */
function gardenBalustrades(track, C) {
  const paint = new FlatPaint();
  const posts = [];
  const H = 1.35, W = 0.65, HH = 1.05, HW = 0.7;
  for (const loop of wallLoops(track)) {
    const m = loop.length;
    const meta = loop.map(([x, z]) => {
      const loc = track.locate(x, z, -1, false);
      const y = track.heightAt(loc.s, loc.lat);
      const k = track.wallNormal(x, z);
      return {
        x, z, y, s: loc.s,
        ix: x + k.x * 0.02, iz: z + k.z * 0.02,
        ox: x - k.x * W, oz: z - k.z * W,
        hx: x - k.x * (W + HW), hz: z - k.z * (W + HW),
        skip: !track.hasWallAt(loc.s),
      };
    });
    let run = 0;
    for (let i = 0; i < m; i++) {
      const a = meta[i], b = meta[(i + 1) % m];
      if (a.skip || b.skip) continue;
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      run += segLen;
      const col = Math.floor(run / 5) & 1 ? C.stone : C.stoneB;
      // muro basso della balustrata
      paint.quad([a.x, a.y, a.z], [a.x, a.y + H, a.z], [b.x, b.y + H, b.z], [b.x, b.y, b.z], col);
      paint.quad([a.x, a.y + H, a.z], [a.ox, a.y + H, a.oz], [b.ox, b.y + H, b.oz], [b.x, b.y + H, b.z], C.stoneDark);
      paint.quad([a.ox, a.y + H, a.oz], [a.ox, a.y, a.oz], [b.ox, b.y, b.oz], [b.ox, b.y + H, b.oz], col);
      // fascia rossa decorativa staccata dalla faccia interna per evitare z-fighting
      paint.quad([a.ix, a.y + H - 0.28, a.iz], [a.ix, a.y + H - 0.08, a.iz], [b.ix, b.y + H - 0.08, b.iz], [b.ix, b.y + H - 0.28, b.iz], C.crimson);
      // siepe di bosso potata subito dietro la balustrata
      paint.quad([a.ox, a.y + HH, a.oz], [a.hx, a.y + HH, a.hz], [b.hx, b.y + HH, b.hz], [b.ox, b.y + HH, b.oz], C.hedgeTop);
      paint.quad([a.hx, a.y + HH, a.hz], [a.hx, a.y, a.hz], [b.hx, b.y, b.hz], [b.hx, b.y + HH, b.hz], C.hedge);
      if (i % 4 === 0) {
        posts.push(part(new THREE.BoxGeometry(0.85, H + 0.35, 0.85), C.stone, { p: [(a.x + a.ox) / 2, a.y + (H + 0.35) / 2, (a.z + a.oz) / 2] }));
        posts.push(part(new THREE.SphereGeometry(0.32, 8, 6), C.gold, { p: [(a.x + a.ox) / 2, a.y + H + 0.55, (a.z + a.oz) / 2] }));
      }
    }
  }
  const grp = new THREE.Group();
  if (paint.pos.length) {
    const rm = new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide }));
    rm.frustumCulled = false;
    grp.add(rm);
  }
  if (posts.length) grp.add(new THREE.Mesh(merge(posts), toon()));
  return grp;
}

/** Pannelli turbo: frecce gialle/arancio aderenti anche alla curva parabolica. */
export function boostPads(track) {
  const base = new FlatPaint();
  const chevrons = new FlatPaint();
  const at = (s, lat, dy = 0.08) => {
    const p = track.at(s, lat);
    return [p.x, p.y + dy, p.z];
  };
  for (const p of track.pads) {
    const l0 = p.lat - p.half - 0.3, l1 = p.lat + p.half + 0.3;
    const s0 = p.s - p.len / 2, s1 = p.s + p.len / 2;
    const nSeg = 4;
    for (let k = 0; k < nSeg; k++) {
      const sa = s0 + ((s1 - s0) * k) / nSeg;
      const sb = s0 + ((s1 - s0) * (k + 1)) / nSeg;
      base.quad(at(sa, l0, 0.05), at(sb, l0, 0.05), at(sb, p.lat, 0.05), at(sa, p.lat, 0.05), '#2b2150');
      base.quad(at(sa, p.lat, 0.05), at(sb, p.lat, 0.05), at(sb, l1, 0.05), at(sa, l1, 0.05), '#2b2150');
    }
    const step = 1.5;
    for (let s = 0; s < p.len - 0.3; s += step) {
      const qs = s0 + s;
      const tip = at(qs + 1.15, p.lat, 0.09), bl = at(qs, p.lat - p.half, 0.09), br = at(qs, p.lat + p.half, 0.09);
      const bl2 = at(qs + 0.55, p.lat - p.half, 0.09), br2 = at(qs + 0.55, p.lat + p.half, 0.09);
      const tip2 = at(qs + 1.7, p.lat, 0.09);
      const col = Math.round(s / step) & 1 ? '#ffd21f' : '#ff7a1f';
      chevrons.quad(bl, tip, tip2, bl2, col);
      chevrons.quad(tip, br, br2, tip2, col);
    }
  }
  const grp = new THREE.Group();
  const baseMesh = new THREE.Mesh(base.geometry(), layerMat(4));
  baseMesh.frustumCulled = false;
  const chevMesh = new THREE.Mesh(chevrons.geometry(), layerMat(5));
  chevMesh.frustumCulled = false;
  grp.add(baseMesh, chevMesh);
  return grp;
}

/** Rampe J1..J4, piloni del viadotto sul crepaccio, spalti N3. */
function structures(track, C) {
  const solid = [];
  const { pts, n, ds } = track;

  // --- 1. rampe di lancio J1..J4 ---
  for (const r of track.ramps) {
    solid.push(...rampParts(track, r, { color: r.launch ? '#ff8a1f' : '#ffd21f', accent: r.launch ? '#ffd21f' : '#ff5a1f', stripes: 2 * Math.max(3, Math.round(r.half / 2.2)) + 1 }));
    if (!r.launch) continue;
    for (const sx of [-1, 1]) {
      const along = r.len * 0.8, w = sx * (r.half + 1.1);
      const x = r.a.x + r.ux * along + r.uz * w, z = r.a.z + r.uz * along - r.ux * w, y = r.a.y + (r.b.y - r.a.y) * 0.8;
      solid.push(part(new THREE.CylinderGeometry(0.55, 0.75, 5.5, 8), C.stone, { p: [x, y + 2.75, z] }));
      solid.push(part(new THREE.ConeGeometry(0.95, 1.8, 8), C.crimson, { p: [x, y + 6.2, z] }));
      solid.push(part(new THREE.SphereGeometry(0.35, 8, 6), C.gold, { p: [x, y + 7.25, z] }));
    }
  }

  // --- 2. piloni del viadotto sul crepaccio (lontano da qualsiasi strada sottostante) ---
  for (let i = 0; i < n; i += 12) {
    const p = pts[i];
    if (!p.voidEdge || track.inJumpGap(i * ds)) continue;
    let clear = true;
    for (let j = 0; j < n; j++) {
      if (Math.min(Math.abs(i - j), n - Math.abs(i - j)) < 16) continue;
      if ((pts[j].x - p.x) ** 2 + (pts[j].z - p.z) ** 2 < 17 * 17) { clear = false; break; }
    }
    if (!clear) continue;
    const hgt = p.y - 0.45 - CHASM_Y;
    for (const sx of [-1, 1]) {
      const q = track.at(i * ds, sx * (p.rw * 0.58));
      solid.push(part(new THREE.CylinderGeometry(1.15, 1.65, hgt, 8), C.stoneB, { p: [q.x, CHASM_Y + hgt / 2, q.z] }));
    }
    solid.push(part(new THREE.BoxGeometry(p.rw * 1.4, 1.4, 2.1), C.stoneDark, { p: [p.x, p.y - 1.1, p.z], r: [0, p.a, 0] }));
  }

  // --- 3. piloni alle testate dei due salti sul crepaccio ---
  for (const gap of track.jumpGaps) {
    const pLand = track.at(gap.to);
    const rw = track.roadHalfAt(gap.to);
    for (const sx of [-1, 1]) {
      const q = track.at(gap.to, sx * (rw + 1.0));
      solid.push(part(new THREE.CylinderGeometry(0.55, 0.75, 5.2, 8), C.stone, { p: [q.x, pLand.y + 2.6, q.z] }));
      solid.push(part(new THREE.ConeGeometry(0.95, 1.7, 8), C.royalBlue, { p: [q.x, pLand.y + 6.0, q.z] }));
      solid.push(part(new THREE.SphereGeometry(0.35, 8, 6), C.gold, { p: [q.x, pLand.y + 7.0, q.z] }));
    }
  }

  // --- 4. Spalti reali per il pubblico a N3 (-21, 0, -91) ---
  const st = track.def.landmarks.stands;
  const stFrame = new THREE.Matrix4().makeRotationY(st.a).setPosition(st.x, 0, st.z);
  const stands = [
    // struttura a 4 gradoni verso il rettilineo
    part(new THREE.BoxGeometry(38, 1.6, 12), C.stoneB, { p: [0, 0.8, 0] }),
    part(new THREE.BoxGeometry(38, 1.8, 9), C.stone, { p: [0, 2.5, -1.5] }),
    part(new THREE.BoxGeometry(38, 1.8, 6), C.stoneB, { p: [0, 4.3, -3.0] }),
    part(new THREE.BoxGeometry(38, 2.2, 3), C.stone, { p: [0, 6.3, -4.5] }),
  ];
  // pilastri dorati e tendoni a strisce cremisi e crema
  for (const x of [-17, -6, 6, 17]) {
    stands.push(part(new THREE.CylinderGeometry(0.45, 0.55, 10.5, 8), C.gold, { p: [x, 5.25, -5.2] }));
    stands.push(part(new THREE.CylinderGeometry(0.45, 0.55, 9.2, 8), C.gold, { p: [x, 4.6, 5.2] }));
  }
  for (let b = 0; b < 12; b++) {
    stands.push(part(new THREE.BoxGeometry(3.18, 0.5, 12.6), b & 1 ? C.crimson : C.line, {
      p: [-17.4 + b * 3.16, 10.1, 0], r: [0.14, 0, 0],
    }));
  }
  for (const x of [-16, 0, 16]) {
    stands.push(part(new THREE.CylinderGeometry(0.14, 0.14, 3.2, 6), C.gold, { p: [x, 11.9, -4.5] }));
    stands.push(part(new THREE.ConeGeometry(0.8, 1.4, 4), C.royalBlue, { p: [x, 13.7, -4.5] }));
  }
  solid.push(...stands.map((q) => q.applyMatrix4(stFrame)));

  const mesh = new THREE.Mesh(merge(solid), toon());
  mesh.frustumCulled = false;
  return mesh;
}

export function buildRoyalView(track) {
  const C = ROYAL_THEME;
  const group = new THREE.Group();
  group.add(gardenAndChasm(track, C));
  group.add(roadsAndBridge(track, C));
  group.add(gardenBalustrades(track, C));
  group.add(boostPads(track));
  group.add(structures(track, C));
  // cielo, castello, giardini, corte in festa...
  const life = royalLife(track, C, { inside: lawnTest(track), floor: MIST_Y, deep: CHASM_Y });
  group.add(...life.children);
  group.userData.update = life.userData.update;
  return group;
}
