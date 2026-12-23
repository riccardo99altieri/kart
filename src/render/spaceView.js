import * as THREE from 'three';
import { FlatPaint, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import { racingLine } from './scenery.js';
import { goldMaterial, sectorAt, SECTORS, spaceLife } from './spaceScene.js';

// Tema "spazio": carreggiata d'oro fluttuante nel cosmo, senza barriere ai lati.
// Qui ci sono la strada, i pannelli turbo e le rampe; tutto il resto è in spaceScene.js.

export const SPACE = {
  gold: '#f2bf2c', goldB: '#e3ae1f',
  goldLight: '#ffd966', goldRim: '#ffe87a',
  goldEdge: '#996515',
  goldSide: '#b57f14', goldSideB: '#9e6c0e', goldBottom: '#7d520c',
  line: '#fff7d6',
  kerbA: '#ff6a2b', kerbB: '#fff3c4',
  cut: '#c9823c', cutB: '#b87330', cutSide: '#78481b', cutEdge: '#d948ff',
  dark: '#241b3d',
  cyan: '#27c6f5',
  inlay: '#ffd75c', burnt: '#cf9a18', plate: '#dba81c',
  sky: { top: '#07041f', low: '#26105c' },
  light: { sky: '#e6dcff', ground: '#7a4fd0', hemi: 1.9, sun: '#eaf4ff', power: 2.2, pos: [62, 60, 71] },
  fog: [700, 3000],
  far: 6000,
};

const layerMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -rank,
  polygonOffsetUnits: -rank * 6,
});

/** Carreggiata d'oro: bande, corsie, cordoli, spessore 3D, gap di salto e traguardo. */
function goldRoad(track, C, time) {
  const { pts, n, ds, road, startIdx } = track;
  const base = new FlatPaint(), top = new FlatPaint(), marks = new FlatPaint(), sides = new FlatPaint();
  const v = (o, l, dy = 0) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
  const strip = (paint, p, q, l0, l1, color, dy = 0) => paint.quad(v(p, l0, dy), v(q, l0, dy), v(q, l1, dy), v(p, l1, dy), color);

  const depth = 2.2;
  const edgeW = 1.1;
  const segCount = track.open ? n - 1 : n;
  const line = racingLine(track, 8, 900);

  for (let i = 0; i < segCount; i++) {
    const sMid = (i + 0.5 - startIdx) * ds;
    if (track.inJumpGap(sMid)) continue;

    const p = pts[i], q = pts[(i + 1) % n];
    const band = (i >> 1) & 1;

    // piattaforma oro principale + fascia esterna smussata
    // lastre lucidate: corsia centrale e corsie esterne in due ori, giunti ogni tre lastre
    const third = i % 6, lane = road * 0.48, sec = SECTORS[sectorAt(track, sMid)];
    strip(top, p, q, -lane, lane, band ? C.gold : C.goldB);
    for (const sg of [-1, 1]) strip(top, p, q, sg * lane, sg * road, ((i / 3) | 0) & 1 ? C.goldB : C.plate);
    if (third === 0) for (const sg of [-1, 1]) for (const [a, b] of [[0.6, 1.2], [1.2, 1.5]]) { const A = (f, l) => v({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, z: p.z + (q.z - p.z) * f, a: p.a }, l, 0.004); marks.quad(A(a * 0.2, sg * lane), A(b * 0.2, sg * lane), A(b * 0.2, sg * (road - 1)), A(a * 0.2, sg * (road - 1)), a > 1 ? C.inlay : C.burnt); }
    // solco lucidato dalle ruote lungo la traiettoria
    const j = i + 1;
    for (const o of [-1.7, 1.7]) marks.quad(v(p, line[i] + o - 0.6, 0.004), v(q, line[j % n] + o - 0.6, 0.004), v(q, line[j % n] + o + 0.6, 0.004), v(p, line[i] + o + 0.6, 0.004), C.burnt);
    strip(base, p, q, -road - edgeW, -road, C.goldEdge);
    strip(base, p, q, road, road + edgeW, C.goldEdge);

    // corsie luminose e tratteggio centrale
    strip(marks, p, q, -road * 0.48 - 0.2, -road * 0.48 + 0.2, sec.soft, 0.008);
    strip(marks, p, q, road * 0.48 - 0.2, road * 0.48 + 0.2, sec.soft, 0.008);
    if (i % 4 < 2) strip(marks, p, q, -0.25, 0.25, C.line, 0.008);

    // bordi ben leggibili sul vuoto (cordolo in curva, bordo luminoso in rettilineo)
    const bend = Math.abs(p.k) > 0.006;
    const rimCol = bend ? ((i & 1) ? C.kerbA : C.kerbB) : C.goldRim;
    const rimW = bend ? 1.15 : 0.75;
    strip(marks, p, q, -road, -road + rimW, rimCol);
    strip(marks, p, q, road - rimW, road, rimCol);

    // spessore solido 3D della pista sospesa nello spazio
    const sideCol = band ? C.goldSide : C.goldSideB;
    for (const sg of [-1, 1]) {
      const a = v(p, sg * (road + edgeW)), b = v(q, sg * (road + edgeW));
      sides.quad(a, b, [b[0], b[1] - depth, b[2]], [a[0], a[1] - depth, a[2]], sideCol);
    }
    sides.quad(
      v(p, -road - edgeW, -depth), v(q, -road - edgeW, -depth),
      v(q, road + edgeW, -depth), v(p, road + edgeW, -depth),
      C.goldBottom,
    );

    // testata netta quando il tratto precede o segue un gap di salto (o gli estremi)
    const prevGap = i > 0 && track.inJumpGap((i - 0.5 - startIdx) * ds);
    const nextGap = i + 1 < segCount && track.inJumpGap((i + 1.5 - startIdx) * ds);
    if (prevGap || (track.open && i === 0)) {
      sides.quad(v(p, -road - edgeW, 0), v(p, road + edgeW, 0), v(p, road + edgeW, -depth), v(p, -road - edgeW, -depth), C.goldSide);
    }
    if (nextGap || (track.open && i === segCount - 1)) {
      sides.quad(v(q, -road - edgeW, 0), v(q, road + edgeW, 0), v(q, road + edgeW, -depth), v(q, -road - edgeW, -depth), C.goldSide);
    }
  }

  // strisce di segnalazione davanti e dopo il salto nel vuoto
  for (const g of track.jumpGaps ?? []) {
    for (const sEdge of [g.from - 2, g.to]) {
      for (let c = 0; c < 16; c++) {
        const l0 = -road + c * ((road * 2) / 16);
        const l1 = l0 + (road * 2) / 16;
        strip(marks, track.at(sEdge), track.at(sEdge + 2), l0, l1, c & 1 ? C.dark : '#ffd21f', 0.02);
      }
    }
  }

  // intarsi: frecce d'oro chiaro nella corsia centrale e stelle nei medaglioni
  const spot = (s, l, dy = 0.012) => { const p = track.at(s, l); return [p.x, p.y + dy, p.z]; };
  const busy = (s) => track.pads.some((p) => Math.abs(p.s - s) < 14) || track.ramps.some((r) => Math.abs((r.s ?? track.locate(r.a.x, r.a.z).s) - s) < 18) || track.inJumpGap(s) || track.inJumpGap(s + 12) || track.inJumpGap(s - 12) || Math.abs(s) < 14 || Math.abs(s - track.length) < 14;
  for (let s = 40, k = 0; s < track.length - 10; s += 32, k++) {
    if (busy(s)) continue;
    if (k % 6 === 3) {
      const R = 7.5, N = 30, ring = (r0, r1, col) => { for (let q = 0; q < N; q++) { const a = (q / N) * Math.PI * 2, b = ((q + 1) / N) * Math.PI * 2; marks.quad(spot(s + Math.cos(a) * r0, Math.sin(a) * r0), spot(s + Math.cos(b) * r0, Math.sin(b) * r0), spot(s + Math.cos(b) * r1, Math.sin(b) * r1), spot(s + Math.cos(a) * r1, Math.sin(a) * r1), col); } };
      ring(0, R, C.burnt); ring(R, R + 0.5, SECTORS[sectorAt(track, s)].soft);
      for (let q = 0; q < 10; q++) { const a = (q / 10) * Math.PI * 2, b = ((q + 1) / 10) * Math.PI * 2, ra = q & 1 ? 2.6 : 6.6, rb = q & 1 ? 6.6 : 2.6, c = spot(s, 0, 0.02); marks.quad(c, spot(s + Math.cos(a) * ra, Math.sin(a) * ra, 0.02), spot(s + Math.cos(b) * rb, Math.sin(b) * rb, 0.02), c, C.line); }
    } else for (const o of [0, 3.4]) for (const sg of [-1, 1]) marks.quad(spot(s + o, sg * 5.4), spot(s + o + 3.6, 0), spot(s + o + 5.2, 0), spot(s + o + 1.6, sg * 5.4), C.inlay);
  }

  // linea di partenza (s=0) e traguardo (s=length) a scacchi
  const checkerAt = (sPos) => {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 20; c++) {
        const l0 = -road + c * ((road * 2) / 20);
        const l1 = l0 + (road * 2) / 20;
        const p = track.at(sPos + r - 1.5), q = track.at(sPos + r - 0.5);
        strip(marks, p, q, l0, l1, (r + c) & 1 ? C.dark : '#ffffff', 0.02);
      }
    }
  };
  checkerAt(0);
  if (track.open) checkerAt(track.length);

  // strisce luminose di sezione a L/3 e 2L/3
  if ((track.def.sections ?? 0) > 1) {
    for (let s = 1; s < track.def.sections; s++) {
      const ss = (track.length * s) / track.def.sections;
      strip(marks, track.at(ss - 1), track.at(ss + 1), -road, road, SECTORS[s].color, 0.02);
    }
  }

  const g = new THREE.Group();
  for (const [paint, rank] of [[base, 1], [top, 2], [marks, 3]]) {
    const m = new THREE.Mesh(paint.geometry(), rank < 4 && paint !== base ? goldMaterial(time, { polygonOffset: true, polygonOffsetFactor: -rank, polygonOffsetUnits: -rank * 6 }) : layerMat(rank));
    m.frustumCulled = false;
    g.add(m);
  }
  const sm = new THREE.Mesh(sides.geometry(true), toon({ side: THREE.DoubleSide }));
  sm.frustumCulled = false;
  g.add(sm);
  return g;
}

/** Pannelli turbo: chevron giallo-arancio (standard) o ciano-magenta-oro (B13 potente). */
function padPaint(paint, at, len, half, s0, lat, strong = false) {
  const step = strong ? 1.8 : 1.5;
  for (let s = 0; s < len - 0.3; s += step) {
    const tip = at(s0 + s + 1.25, lat), bl = at(s0 + s, lat - half), br = at(s0 + s, lat + half);
    const bl2 = at(s0 + s + 0.6, lat - half), br2 = at(s0 + s + 0.6, lat + half);
    const tip2 = at(s0 + s + 1.85, lat);
    const col = strong
      ? (Math.round(s / step) & 1 ? '#27c6f5' : '#ff48d0')
      : (Math.round(s / step) & 1 ? '#ffd21f' : '#ff7a1f');
    paint.quad(bl, tip, tip2, bl2, col);
    paint.quad(tip, br, br2, tip2, col);
  }
}

export function buildSpaceView(track) {
  const C = SPACE;
  const group = new THREE.Group();
  const { road } = track;
  const life = spaceLife(track, C);
  group.add(goldRoad(track, C, life.userData.time));

  const solid = [];

  // --- scorciatoia SC1 (ponte fluttuante in polvere stellare rame-oro) ---
  if (track.cut) {
    const c = track.cut.pts;
    const half = track.cutHalf;
    const deck = new FlatPaint(), deckSide = new FlatPaint(), cutMarks = new FlatPaint();
    const v = (o, l, dy = 0) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
    const m = c.length - 1;
    for (let i = 0; i < m; i++) {
      const p = c[i], q = c[i + 1];
      const band = (i >> 1) & 1;
      deck.quad(v(p, -half), v(q, -half), v(q, half), v(p, half), band ? C.cut : C.cutB);
      // bordi luminosi viola-magenta per distinguere nettamente la scorciatoia
      cutMarks.quad(v(p, -half, 0.02), v(q, -half, 0.02), v(q, -half + 0.55, 0.02), v(p, -half + 0.55, 0.02), C.cutEdge);
      cutMarks.quad(v(p, half - 0.55, 0.02), v(q, half - 0.55, 0.02), v(q, half, 0.02), v(p, half, 0.02), C.cutEdge);
      for (const sg of [-1, 1]) {
        const a = v(p, sg * half), b = v(q, sg * half);
        deckSide.quad(a, b, [b[0], b[1] - 1.5, b[2]], [a[0], a[1] - 1.5, a[2]], C.cutSide);
      }
      deckSide.quad(v(p, -half, -1.5), v(q, -half, -1.5), v(q, half, -1.5), v(p, half, -1.5), '#4a2a10');
    }
    // testate chiuse della piattaforma SC1
    deckSide.quad(v(c[0], -half, 0), v(c[0], half, 0), v(c[0], half, -1.5), v(c[0], -half, -1.5), C.cutSide);
    deckSide.quad(v(c[m], -half, 0), v(c[m], half, 0), v(c[m], half, -1.5), v(c[m], -half, -1.5), C.cutSide);

    const dm = new THREE.Mesh(deck.geometry(), layerMat(2));
    dm.frustumCulled = false;
    group.add(dm);
    const dmm = new THREE.Mesh(cutMarks.geometry(), layerMat(4));
    dmm.frustumCulled = false;
    group.add(dmm);
    const sm = new THREE.Mesh(deckSide.geometry(true), toon({ side: THREE.DoubleSide }));
    sm.frustumCulled = false;
    group.add(sm);

    // arco d'atterraggio all'inizio di SC1 + frecce luminose sospese da J2
    const c0 = c[0];
    const cf = new THREE.Matrix4().makeRotationY(c0.a).setPosition(c0.x, c0.y, c0.z);
    for (const sx of [-1, 1]) {
      solid.push(part(new THREE.BoxGeometry(0.9, 6.5, 0.9), C.cutEdge, { p: [sx * (half + 0.5), 3.25, 0] }).applyMatrix4(cf));
      solid.push(part(new THREE.OctahedronGeometry(0.9, 0), '#ffd21f', { p: [sx * (half + 0.5), 7.2, 0] }).applyMatrix4(cf));
    }
    solid.push(part(new THREE.BoxGeometry(half * 2 + 1.8, 0.7, 0.7), C.cutEdge, { p: [0, 6.3, 0] }).applyMatrix4(cf));

    if (track.shortcutRamp) {
      const rb = track.shortcutRamp.b;
      for (const f of [0.35, 0.65]) {
        const ax = rb.x + (c0.x - rb.x) * f;
        const ay = rb.y + (c0.y - rb.y) * f + 2.6;
        const az = rb.z + (c0.z - rb.z) * f;
        const aa = Math.atan2(c0.x - rb.x, c0.z - rb.z);
        solid.push(part(new THREE.ConeGeometry(1.1, 2.2, 3), '#ffd21f', {
          p: [ax, ay, az], r: [Math.PI / 2, aa, 0], s: [1, 1, 0.4],
        }));
      }
    }
  }

  // --- pannelli boost ---
  const pads = new FlatPaint();
  const atMain = (s, lat) => { const p = track.at(s, lat); return [p.x, p.y + 0.05, p.z]; };
  for (const p of track.pads) {
    const a = track.at(p.s - p.len / 2, p.lat - p.half - 0.35);
    const b = track.at(p.s + p.len / 2, p.lat - p.half - 0.35);
    const c2 = track.at(p.s + p.len / 2, p.lat + p.half + 0.35);
    const d = track.at(p.s - p.len / 2, p.lat + p.half + 0.35);
    pads.quad([a.x, a.y + 0.03, a.z], [b.x, b.y + 0.03, b.z], [c2.x, c2.y + 0.03, c2.z], [d.x, d.y + 0.03, d.z], p.strong ? '#161142' : '#2b2150');
    padPaint(pads, atMain, p.len, p.half, p.s - p.len / 2, p.lat, p.strong);
  }
  const pm = new THREE.Mesh(pads.geometry(), layerMat(5));
  pm.frustumCulled = false;
  group.add(pm);

  // --- rampe di lancio J1, J2, J3 ---
  for (const r of track.ramps) {
    solid.push(...rampParts(track, r, { color: r.launch ? '#ff8a1f' : '#ffd21f', accent: r.launch ? '#27c6f5' : '#ff5a1f', stripes: 2 * Math.max(3, Math.round(r.half / 2.2)) + 1 }));
  }

  // --- piloni faro all'atterraggio oltre il gap ---
  for (const g of track.jumpGaps ?? []) {
    for (const sMark of [g.from, g.to]) {
      for (const sx of [-1, 1]) {
        const p = track.at(sMark, sx * (road + 0.9));
        solid.push(part(new THREE.CylinderGeometry(0.45, 0.65, 6.5, 8), '#241b3d', { p: [p.x, p.y + 3.25, p.z] }));
        solid.push(part(new THREE.OctahedronGeometry(1.1, 0), sMark === g.to ? '#27c6f5' : '#ffd21f', { p: [p.x, p.y + 7.4, p.z] }));
      }
    }
  }

  group.add(new THREE.Mesh(merge(solid), toon()));

  // cielo, pianeti, stazione, cristalli, città, pubblico...
  group.add(...life.children);
  group.userData.update = life.userData.update;
  return group;
}
