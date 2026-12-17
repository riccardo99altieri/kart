import * as THREE from 'three';
import { wallLoops } from './trackView.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';

// Tema "reale": giardino curatissimo del castello, grande curva parabolica e ponte
// sospeso sopra un crepaccio altissimo.
export const ROYAL_THEME = {
  lawn: '#49be55', lawnB: '#3fb14b',
  grass: '#70d24a', grassB: '#64c640',
  road: '#555169', roadB: '#4e4a61',
  line: '#fff2cc',
  kerbA: '#d62f47', kerbB: '#fff2cc',
  stone: '#ede5d5', stoneB: '#dcd2be', stoneDark: '#b8ac96',
  gold: '#ffd21f',
  crimson: '#c92a42',
  royalBlue: '#2764c8',
  hedge: '#237f43', hedgeTop: '#2e9953',
  cliffA: '#a58c6c', cliffB: '#8e775a', cliffDeep: '#5c4b39',
  mist: '#d9ecff',
  dark: '#241b3d',
  sky: { top: '#1875dc', low: '#c9efff' },
  fog: [260, 1450],
  far: 1850,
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

/** Cupola del cielo con sfumatura dal celeste all'azzurro intenso, più nuvole alte. */
function royalSky(C) {
  const skyGroup = new THREE.Group();
  skyGroup.name = 'sky';
  const dome = new THREE.SphereGeometry(950, 32, 20);
  const top = new THREE.Color(C.sky.top), low = new THREE.Color(C.sky.low);
  const col = [];
  const p = dome.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const h = Math.max(0, p.getY(i) / 950);
    c.lerpColors(low, top, Math.sqrt(h));
    col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const domeMesh = new THREE.Mesh(
    dome,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false }),
  );
  domeMesh.renderOrder = -30;
  skyGroup.add(domeMesh);

  const cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, depthWrite: false });
  const rng = makeRng(21);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.2;
    const d = 460 + rng() * 220;
    const y = 130 + rng() * 90;
    const puff = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(16 + rng() * 14, 1), cloudMat);
      m.position.set((k - 1) * 20, rng() * 7, rng() * 10);
      m.scale.set(1.5, 0.55, 1.0);
      puff.add(m);
    }
    puff.position.set(Math.cos(a) * d, y, Math.sin(a) * d);
    puff.lookAt(0, y, 0);
    puff.renderOrder = -29;
    skyGroup.add(puff);
  }
  return skyGroup;
}

/**
 * Altopiano del giardino reale e crepaccio altissimo a sud:
 * - prato rigato curatissimo a quota 0m sul pianoro nord;
 * - pareti rocciose a picco sul lato sud fino a CHASM_Y;
 * - nebbia nel fondo del crepaccio e falesie opposte all'orizzonte sud.
 */
function gardenAndChasm(track, C) {
  const g = new THREE.Group();
  const rim = track.def.landmarks.gardenRim;
  // rettangolo del pianoro nord: si ferma lungo la falesia sud e prosegue a nord/est/ovest
  const cliffTest = (x, z) => {
    if (z <= -135) return true; // a nord del pianoro è tutta campagna regale
    if (inPoly(x, z, rim)) return true;
    // estensione naturale a nord-est e nord-ovest oltre i confini del poligono
    if (x < -180 && z < -30) return true;
    if (x > 165 && z < -10) return true;
    return false;
  };

  // escludi il varco di atterraggio subito dopo J2 se serve? No: #11 (47.5, 59.5) è DENTRO rim!
  const lawn = new FlatPaint();
  const cliffs = new FlatPaint();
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

    const drop = CHASM_Y;
    const col = stripe ? C.cliffA : C.cliffB;
    const midY = -36;
    const wallQuad = (ax, az, bx, bz) => {
      cliffs.quad([ax, 0, az], [ax, midY, az], [bx, midY, bz], [bx, 0, bz], col);
      cliffs.quad([ax, midY, az], [ax, drop, az], [bx, drop, bz], [bx, midY, bz], C.cliffDeep);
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

  // falesie lontane sull'altra sponda del crepaccio a sud, per dare profondità al baratro
  const farCliffs = [];
  const rng = makeRng(808);
  for (let i = 0; i < 14; i++) {
    const x = -540 + i * 86 + (rng() - 0.5) * 26;
    const z = 340 + rng() * 140;
    const h = 95 + rng() * 55;
    const w = 55 + rng() * 45;
    farCliffs.push(part(new THREE.BoxGeometry(w, h, 48 + rng() * 30), i & 1 ? C.cliffA : C.cliffB, {
      p: [x, CHASM_Y + h / 2, z], r: [0, (rng() - 0.5) * 0.45, 0],
    }));
    farCliffs.push(part(new THREE.BoxGeometry(w * 0.94, 4, 42), C.lawnB, {
      p: [x, CHASM_Y + h + 1.5, z], r: [0, (rng() - 0.5) * 0.45, 0],
    }));
  }
  const fcm = new THREE.Mesh(merge(farCliffs), toon());
  fcm.frustumCulled = false;
  g.add(fcm);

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
    const slices = bankHere ? 8 : 2;
    const rCol = band ? C.road : C.roadB;
    for (let k = 0; k < slices; k++) {
      const f0 = -1 + (2 * k) / slices;
      const f1 = -1 + (2 * (k + 1)) / slices;
      tar.quad(
        V(p, sp, rwP * f0), V(q, sq, rwQ * f0),
        V(q, sq, rwQ * f1), V(p, sp, rwP * f1),
        rCol,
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
    mQuad(-rwP, -rwQ, -rwQ + edgeW, -rwP + edgeW, edgeCol);
    mQuad(rwP - edgeW, rwQ - edgeW, rwQ, rwP, edgeCol);
    if (i % 5 < 2) stripY(marks, p, sp, q, sq, -0.18, 0.18, C.line, 0.02);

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
function boostPads(track) {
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

/** Rampe J1..J4, piloni del viadotto sul crepaccio, arco del traguardo, castello N2 e spalti N3. */
function structures(track, C) {
  const solid = [];
  const { pts, n, ds } = track;

  // --- 1. rampe di lancio J1..J4 ---
  for (const r of track.ramps) {
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    const mx = (r.a.x + r.b.x) / 2, mz = (r.a.z + r.b.z) / 2;
    const ya = r.a.y ?? 0, yb = r.b.y ?? 0;
    const yaw = Math.atan2(r.b.x - r.a.x, r.b.z - r.a.z);
    const pitch = Math.atan2(yb - ya, len);
    const hw = r.half, h = r.height ?? 1.6;
    const v = [];
    const tri = (...q) => v.push(...q.flat());
    const A = [-hw, 0, -len / 2], B = [hw, 0, -len / 2], D = [-hw, h, len / 2], E = [hw, h, len / 2];
    const A2 = [-hw, 0, len / 2], B2 = [hw, 0, len / 2];
    tri(A, D, B); tri(B, D, E);
    tri(A2, B2, E); tri(A2, E, D);
    tri(A, A2, D); tri(B, E, B2);
    const wedge = new THREE.BufferGeometry();
    wedge.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    wedge.computeVertexNormals();
    const frame = new THREE.Matrix4().compose(
      new THREE.Vector3(mx, (ya + yb) / 2, mz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    );
    solid.push(part(wedge, r.launch ? '#ff8a1f' : '#ffd21f').applyMatrix4(frame));
    const stripes = Math.max(3, Math.round(hw / 2.2));
    for (let k = -stripes; k <= stripes; k++) {
      const lx = (k / (stripes + 0.5)) * hw;
      solid.push(part(new THREE.BoxGeometry(0.65, 0.08, len * 0.72), r.launch ? '#ffd21f' : '#ff5a1f', {
        p: [lx, h * 0.54, 0.12],
        r: [-Math.atan2(h, len), 0, 0],
      }).applyMatrix4(frame));
    }
    if (r.launch) {
      for (const sx of [-1, 1]) {
        solid.push(part(new THREE.CylinderGeometry(0.55, 0.75, 5.5, 8), C.stone, { p: [sx * (hw + 1.1), 2.75, len * 0.3] }).applyMatrix4(frame));
        solid.push(part(new THREE.ConeGeometry(0.95, 1.8, 8), C.crimson, { p: [sx * (hw + 1.1), 6.2, len * 0.3] }).applyMatrix4(frame));
        solid.push(part(new THREE.SphereGeometry(0.35, 8, 6), C.gold, { p: [sx * (hw + 1.1), 7.25, len * 0.3] }).applyMatrix4(frame));
      }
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

  // --- 4. arco reale del traguardo (SF1) ---
  const s0 = track.at(0);
  const sFrame = new THREE.Matrix4().makeRotationY(s0.a).setPosition(s0.x, s0.y, s0.z);
  const px = 11.4;
  const gate = [];
  for (const x of [-px, px]) {
    gate.push(part(new THREE.BoxGeometry(2.0, 9.6, 2.0), C.stone, { p: [x, 4.8, 0] }));
    gate.push(part(new THREE.ConeGeometry(1.75, 3.0, 6), C.crimson, { p: [x, 11.1, 0] }));
    gate.push(part(new THREE.SphereGeometry(0.45, 8, 6), C.gold, { p: [x, 12.8, 0] }));
  }
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 22; c++) {
      gate.push(part(new THREE.BoxGeometry(1, 1, 0.85), (r + c) & 1 ? C.dark : C.line, { p: [c - 10.5, 8.2 + r, 0] }));
    }
  }
  gate.push(part(new THREE.BoxGeometry(24.5, 0.75, 1.25), C.gold, { p: [0, 9.9, 0] }));
  gate.push(part(new THREE.OctahedronGeometry(1.4, 0), C.gold, { p: [0, 11.4, 0] }));
  solid.push(...gate.map((q) => q.applyMatrix4(sFrame)));

  // --- 5. Castello Reale a N2 (0, 0, -4) ---
  const cPos = track.def.landmarks.castle;
  const cFrame = new THREE.Matrix4().makeRotationY(0.32).setPosition(cPos.x, 0, cPos.z);
  const castle = [
    // basamento e terrazza in pietra chiara
    part(new THREE.CylinderGeometry(23, 25, 0.9, 12), C.stoneB, { p: [0, 0.45, 0] }),
    // corpo centrale
    part(new THREE.BoxGeometry(20, 15, 18), C.stone, { p: [0, 8.2, 0] }),
    part(new THREE.BoxGeometry(21.2, 1.1, 19.2), C.stoneDark, { p: [0, 15.8, 0] }),
    // tetto centrale reale
    part(new THREE.ConeGeometry(13.5, 11, 4), C.royalBlue, { p: [0, 21.8, 0], r: [0, Math.PI / 4, 0] }),
    // guglia centrale altissima con bandiera oro
    part(new THREE.CylinderGeometry(3.4, 3.8, 13, 10), C.stone, { p: [0, 27, 0] }),
    part(new THREE.ConeGeometry(4.4, 9.5, 10), C.crimson, { p: [0, 38, 0] }),
    part(new THREE.CylinderGeometry(0.18, 0.18, 4, 6), C.gold, { p: [0, 44.5, 0] }),
    part(new THREE.BoxGeometry(2.8, 1.4, 0.18), C.gold, { p: [1.4, 45.4, 0] }),
    // portale d'ingresso
    part(new THREE.BoxGeometry(6.2, 7.6, 2.2), C.dark, { p: [0, 4.6, -9.2] }),
    part(new THREE.BoxGeometry(7.6, 1.2, 2.8), C.gold, { p: [0, 8.6, -9.4] }),
  ];
  // quattro torri angolari con tetti conici blu
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      castle.push(part(new THREE.CylinderGeometry(3.2, 3.7, 19.5, 10), C.stone, { p: [sx * 11, 10.2, sz * 10] }));
      castle.push(part(new THREE.CylinderGeometry(3.6, 3.6, 1.1, 10), C.stoneDark, { p: [sx * 11, 20.1, sz * 10] }));
      castle.push(part(new THREE.ConeGeometry(4.2, 7.8, 10), C.royalBlue, { p: [sx * 11, 24.4, sz * 10] }));
      castle.push(part(new THREE.SphereGeometry(0.6, 8, 6), C.gold, { p: [sx * 11, 28.5, sz * 10] }));
    }
  }
  // fontana reale sul piazzale antistante il castello
  castle.push(
    part(new THREE.CylinderGeometry(5.5, 6.2, 1.0, 16), C.stone, { p: [0, 1.2, -16] }),
    part(new THREE.CylinderGeometry(4.8, 4.8, 0.4, 16), '#38b6ff', { p: [0, 1.65, -16] }),
    part(new THREE.CylinderGeometry(1.1, 1.5, 3.6, 10), C.stoneB, { p: [0, 3.1, -16] }),
    part(new THREE.CylinderGeometry(2.6, 1.4, 0.7, 12), C.stone, { p: [0, 4.9, -16] }),
  );
  solid.push(...castle.map((q) => q.applyMatrix4(cFrame)));

  // --- 6. Spalti reali per il pubblico a N3 (-21, 0, -91) ---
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
  // spettatori colorati sui gradoni
  const fanCols = ['#ff4d6d', '#27c6f5', '#ffd21f', '#9a6bff', '#ffffff', '#ff8a1f'];
  const sRng = makeRng(99);
  for (let row = 0; row < 3; row++) {
    const ry = 2.0 + row * 1.8;
    const rz = 3.2 - row * 1.7;
    for (let x = -16.5; x <= 16.5; x += 2.3) {
      if (sRng() < 0.18) continue;
      const col = fanCols[Math.floor(sRng() * fanCols.length)];
      stands.push(part(new THREE.CylinderGeometry(0.4, 0.5, 1.05, 6), col, { p: [x + (sRng() - 0.5) * 0.4, ry, rz] }));
      stands.push(part(new THREE.SphereGeometry(0.35, 6, 5), '#ffe0c4', { p: [x, ry + 0.75, rz] }));
    }
  }
  solid.push(...stands.map((q) => q.applyMatrix4(stFrame)));

  const mesh = new THREE.Mesh(merge(solid), toon());
  mesh.frustumCulled = false;
  return mesh;
}

/** Siepi scolpite, cipressi reali e aiuole fiorite sul pianoro del giardino. */
function gardenScenery(track, C) {
  const g = new THREE.Group();
  const rng = makeRng(505);
  const rim = track.def.landmarks.gardenRim;
  const castle = track.def.landmarks.castle;
  const stands = track.def.landmarks.stands;

  const cypress = merge([
    part(new THREE.CylinderGeometry(0.3, 0.45, 1.6, 6), '#6b4423', { p: [0, 0.8, 0] }),
    part(new THREE.ConeGeometry(1.45, 7.6, 7), '#1e7843', { p: [0, 5.2, 0] }),
    part(new THREE.ConeGeometry(1.05, 5.0, 7), '#279153', { p: [0, 7.2, 0] }),
  ]);
  const topiary = merge([
    part(new THREE.CylinderGeometry(0.9, 0.7, 0.7, 8), C.stone, { p: [0, 0.35, 0] }),
    part(new THREE.SphereGeometry(1.35, 9, 7), C.hedge, { p: [0, 1.85, 0] }),
    part(new THREE.SphereGeometry(0.85, 8, 6), C.hedgeTop, { p: [0, 3.2, 0] }),
  ]);
  const flowerbed = merge([
    part(new THREE.CylinderGeometry(2.3, 2.5, 0.45, 8), C.stoneB, { p: [0, 0.22, 0] }),
    part(new THREE.CylinderGeometry(1.9, 1.9, 0.3, 8), C.hedge, { p: [0, 0.48, 0] }),
    part(new THREE.SphereGeometry(0.45, 6, 5), '#ff4d7d', { p: [0.8, 0.75, 0.4] }),
    part(new THREE.SphereGeometry(0.45, 6, 5), '#ffd21f', { p: [-0.7, 0.75, 0.6] }),
    part(new THREE.SphereGeometry(0.45, 6, 5), '#ff7ae2', { p: [0.1, 0.75, -0.8] }),
  ]);

  const spots = { cypress: [], topiary: [], flower: [] };
  for (let tries = 0; tries < 3200 && spots.cypress.length + spots.topiary.length + spots.flower.length < 220; tries++) {
    const x = -230 + rng() * 410;
    const z = -220 + rng() * 310;
    if (!inPoly(x, z, rim) && z > -135) continue;
    // tieni margine dal bordo falesia
    if (z > -135 && (!inPoly(x + 8, z, rim) || !inPoly(x - 8, z, rim) || !inPoly(x, z + 8, rim) || !inPoly(x, z - 8, rim))) continue;
    if (track.wallDist(x, z) < 5.5) continue;
    if (Math.hypot(x - castle.x, z - castle.z) < 34) continue;
    if (Math.hypot(x - stands.x, z - stands.z) < 28) continue;
    const r = rng();
    const kind = r < 0.48 ? 'cypress' : r < 0.8 ? 'topiary' : 'flower';
    spots[kind].push([x, z, 0.85 + rng() * 0.6, rng() * 6.28]);
  }

  const mat = toon({ flatShading: true });
  for (const [key, geo] of [['cypress', cypress], ['topiary', topiary], ['flower', flowerbed]]) {
    if (!spots[key].length) continue;
    const mesh = new THREE.InstancedMesh(geo, mat, spots[key].length);
    const M = new THREE.Matrix4();
    spots[key].forEach(([x, z, s, a], i) => mesh.setMatrixAt(i, M.makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z)));
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  return g;
}

export function buildRoyalView(track) {
  const C = ROYAL_THEME;
  const group = new THREE.Group();
  group.add(royalSky(C));
  group.add(gardenAndChasm(track, C));
  group.add(roadsAndBridge(track, C));
  group.add(gardenBalustrades(track, C));
  group.add(boostPads(track));
  group.add(structures(track, C));
  group.add(gardenScenery(track, C));
  return group;
}
