import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';

// Tema "spazio": carreggiata d'oro fluttuante nel cosmo, senza barriere ai lati.
// Nello sfondo: cielo stellato, bande nebulosa, pianeti ad anelli, lune e asteroidi.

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
  sky: { top: '#050312', low: '#160b38' },
  fog: [900, 2900],
  far: 3200,
};

const layerMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -rank,
  polygonOffsetUnits: -rank * 6,
});

/** Cupola cosmica con gradiente nebulosa morbido e campo stellare multicolore. */
function spaceSky(C) {
  const skyGroup = new THREE.Group();
  skyGroup.name = 'sky';

  // cupola cielo con bande nebulosa morbide dipinte sui vertici (mai sopra la pista)
  const dome = new THREE.SphereGeometry(1800, 56, 36);
  const top = new THREE.Color(C.sky.top), low = new THREE.Color(C.sky.low);
  const nebA = new THREE.Color('#5a26b8');
  const nebB = new THREE.Color('#1878b8');
  const nebC = new THREE.Color('#a8287c');
  const col = [];
  const p = dome.attributes.position;
  const c = new THREE.Color();
  const dir = new THREE.Vector3();
  const n1 = new THREE.Vector3(0.45, 0.72, 0.52).normalize();
  const n2 = new THREE.Vector3(-0.62, 0.55, 0.56).normalize();
  const n3 = new THREE.Vector3(0.25, -0.35, -0.90).normalize();
  for (let i = 0; i < p.count; i++) {
    dir.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const h = dir.y;
    c.lerpColors(low, top, Math.min(1, Math.abs(h) * 1.25));
    const band1 = Math.exp(-((dir.dot(n1) * 3.8) ** 2)) * (0.45 + 0.55 * Math.max(0, Math.sin(dir.x * 5 + dir.z * 4)));
    const band2 = Math.exp(-((dir.dot(n2) * 4.2) ** 2)) * (0.45 + 0.55 * Math.max(0, Math.cos(dir.y * 6 - dir.x * 3)));
    const band3 = Math.exp(-((dir.dot(n3) * 4.5) ** 2));
    c.lerp(nebA, band1 * 0.42);
    c.lerp(nebB, band2 * 0.34);
    c.lerp(nebC, band3 * 0.25);
    col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const domeMesh = new THREE.Mesh(
    dome,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false }),
  );
  domeMesh.renderOrder = -30;
  domeMesh.frustumCulled = false;
  skyGroup.add(domeMesh);

  // campo stellare (~2200 stelle multicolore)
  const rng = makeRng(409);
  const starCount = 2200;
  const sPos = new Float32Array(starCount * 3);
  const sCol = new Float32Array(starCount * 3);
  const palette = ['#ffffff', '#fff2b8', '#9be2ff', '#fface8', '#ffd21f'].map((hex) => new THREE.Color(hex));
  for (let i = 0; i < starCount; i++) {
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const r = 1350 + rng() * 280;
    const root = Math.sqrt(Math.max(0, 1 - u * u));
    sPos[i * 3] = Math.cos(phi) * root * r;
    sPos[i * 3 + 1] = u * r;
    sPos[i * 3 + 2] = Math.sin(phi) * root * r;
    const sc = palette[Math.floor(rng() * palette.length)];
    const bright = 0.6 + rng() * 0.4;
    sCol[i * 3] = sc.r * bright;
    sCol[i * 3 + 1] = sc.g * bright;
    sCol[i * 3 + 2] = sc.b * bright;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ size: 5.5, sizeAttenuation: true, vertexColors: true, fog: false, depthWrite: false, depthTest: false }),
  );
  stars.renderOrder = -29;
  stars.frustumCulled = false;
  skyGroup.add(stars);

  return skyGroup;
}

/** Carreggiata d'oro: bande, corsie, cordoli, spessore 3D, gap di salto e traguardo. */
function goldRoad(track, C) {
  const { pts, n, ds, road, startIdx } = track;
  const base = new FlatPaint(), top = new FlatPaint(), marks = new FlatPaint(), sides = new FlatPaint();
  const v = (o, l, dy = 0) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
  const strip = (paint, p, q, l0, l1, color, dy = 0) => paint.quad(v(p, l0, dy), v(q, l0, dy), v(q, l1, dy), v(p, l1, dy), color);

  const depth = 2.2;
  const edgeW = 1.1;
  const segCount = track.open ? n - 1 : n;

  for (let i = 0; i < segCount; i++) {
    const sMid = (i + 0.5 - startIdx) * ds;
    if (track.inJumpGap(sMid)) continue;

    const p = pts[i], q = pts[(i + 1) % n];
    const band = (i >> 1) & 1;

    // piattaforma oro principale + fascia esterna smussata
    strip(top, p, q, -road, road, band ? C.gold : C.goldB);
    strip(base, p, q, -road - edgeW, -road, C.goldEdge);
    strip(base, p, q, road, road + edgeW, C.goldEdge);

    // corsie luminose e tratteggio centrale
    strip(marks, p, q, -road * 0.48 - 0.14, -road * 0.48 + 0.14, C.goldLight);
    strip(marks, p, q, road * 0.48 - 0.14, road * 0.48 + 0.14, C.goldLight);
    if (i % 4 < 2) strip(marks, p, q, -0.25, 0.25, C.line);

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
      strip(marks, track.at(ss - 1), track.at(ss + 1), -road, road, C.cyan, 0.02);
    }
  }

  const g = new THREE.Group();
  for (const [paint, rank] of [[base, 1], [top, 2], [marks, 3]]) {
    const m = new THREE.Mesh(paint.geometry(), layerMat(rank));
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

/** Arco monumentale dorato nello spazio (partenza, sezioni, traguardo). */
function makeGate(track, sPos, road, style) {
  const s0 = track.at(sPos);
  const frame = new THREE.Matrix4().makeRotationY(s0.a).setPosition(s0.x, s0.y, s0.z);
  const parts = [];
  const pillarX = road + 1.1;
  const h = style === 'section' ? 10 : 12;
  const pillarCol = style === 'finish' ? '#ff3d55' : style === 'section' ? '#27c6f5' : '#ffd21f';
  for (const x of [-pillarX, pillarX]) {
    parts.push(part(new THREE.BoxGeometry(1.7, h, 1.7), pillarCol, { p: [x, h / 2, 0] }));
    parts.push(part(new THREE.OctahedronGeometry(1.5, 0), '#fff3c4', { p: [x, h + 1.4, 0] }));
  }
  const cols = Math.round(road * 2);
  if (style === 'section') {
    parts.push(part(new THREE.BoxGeometry(cols + 2.2, 1.1, 1.1), '#27c6f5', { p: [0, h - 0.5, 0] }));
    parts.push(part(new THREE.BoxGeometry(cols + 2.2, 0.5, 1.3), '#ffd21f', { p: [0, h + 0.3, 0] }));
  } else {
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < cols; c++) {
        const col = style === 'finish'
          ? ((r + c) & 1 ? '#241b3d' : '#ffffff')
          : ((r + c) & 1 ? '#241b3d' : '#ffd21f');
        parts.push(part(new THREE.BoxGeometry(1, 1.1, 0.9), col, { p: [c - cols / 2 + 0.5, h - 1.1 + r * 1.1, 0] }));
      }
    }
    parts.push(part(new THREE.BoxGeometry(cols + 3, 0.65, 1.2), '#ffd21f', { p: [0, h + 0.5, 0] }));
  }
  return parts.map((q) => q.applyMatrix4(frame));
}

export function buildSpaceView(track) {
  const C = SPACE;
  const group = new THREE.Group();
  const rng = makeRng(719);
  const { pts, road } = track;

  group.add(spaceSky(C));
  group.add(goldRoad(track, C));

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
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    const mx = (r.a.x + r.b.x) / 2, mz = (r.a.z + r.b.z) / 2;
    const ya = r.a.y ?? 0, yb = r.b.y ?? 0;
    const yaw = Math.atan2(r.b.x - r.a.x, r.b.z - r.a.z);
    const pitch = Math.atan2(yb - ya, len);
    const hw = r.half, h = r.height ?? 1.8;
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
      solid.push(part(new THREE.BoxGeometry(0.65, 0.08, len * 0.72), r.launch ? '#27c6f5' : '#ff5a1f', {
        p: [lx, h * 0.54, 0.12],
        r: [-Math.atan2(h, len), 0, 0],
      }).applyMatrix4(frame));
    }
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

  // --- archi partenza, sezioni e traguardo ---
  solid.push(...makeGate(track, 0, road, 'start'));
  if ((track.def.sections ?? 0) > 1) {
    for (let s = 1; s < track.def.sections; s++) {
      solid.push(...makeGate(track, (track.length * s) / track.def.sections, road, 'section'));
    }
  }
  if (track.open) solid.push(...makeGate(track, track.length, road, 'finish'));

  group.add(new THREE.Mesh(merge(solid), toon()));

  // --- pianeti ad anelli e lune lontane (fog: false per brillare nitidi nello spazio) ---
  const planetGroup = new THREE.Group();
  const makePlanet = ({ x, y, z, r, bodyCol, ringCol, ringTilt }) => {
    const pm2 = new THREE.Mesh(
      new THREE.SphereGeometry(r, 24, 18),
      new THREE.MeshToonMaterial({ color: bodyCol, fog: false }),
    );
    pm2.position.set(x, y, z);
    pm2.frustumCulled = false;
    planetGroup.add(pm2);
    if (ringCol) {
      const rm = new THREE.Mesh(
        new THREE.RingGeometry(r * 1.35, r * 2.15, 40),
        new THREE.MeshBasicMaterial({ color: ringCol, side: THREE.DoubleSide, transparent: true, opacity: 0.78, fog: false }),
      );
      rm.position.set(x, y, z);
      rm.rotation.set(ringTilt[0], ringTilt[1], ringTilt[2]);
      rm.frustumCulled = false;
      planetGroup.add(rm);
    }
  };
  makePlanet({ x: -560, y: 310, z: -980, r: 165, bodyCol: '#ffbe2e', ringCol: '#ffe89c', ringTilt: [1.18, 0.25, -0.2] });
  makePlanet({ x: 420, y: 210, z: 960, r: 145, bodyCol: '#32c5ff', ringCol: '#b873ff', ringTilt: [1.28, -0.35, 0.3] });
  makePlanet({ x: 2450, y: 240, z: -260, r: 120, bodyCol: '#ff5fb0', ringCol: null });
  makePlanet({ x: -2350, y: 190, z: 540, r: 95, bodyCol: '#9a6bff', ringCol: '#27c6f5', ringTilt: [1.1, 0.4, 0.1] });
  makePlanet({ x: 1180, y: 390, z: -840, r: 72, bodyCol: '#ffd966', ringCol: null });
  group.add(planetGroup);

  // --- campi di asteroidi dorati e cosmici attorno alla pista ---
  const rockGeo = merge([
    part(new THREE.IcosahedronGeometry(3.2, 0), '#7a66a8', { p: [0, 0, 0], s: [1.2, 0.85, 1.0] }),
    part(new THREE.IcosahedronGeometry(1.8, 0), '#d4a135', { p: [2.1, 0.7, 0.9] }),
  ]);
  const spots = [];
  for (let tries = 0; tries < 2200 && spots.length < 180; tries++) {
    const idx = Math.floor(rng() * pts.length);
    const p = pts[idx];
    const side = rng() < 0.5 ? -1 : 1;
    const dist = 62 + rng() * 240;
    const x = p.x - Math.cos(p.a) * side * dist + (rng() - 0.5) * 40;
    const z = p.z + Math.sin(p.a) * side * dist + (rng() - 0.5) * 40;
    if (track.wallDist(x, z) < 42) continue;
    if (track.cut && track.locateCut(x, z).dist < 38) continue;
    const y = p.y + (rng() - 0.45) * 95;
    spots.push([x, y, z, 0.7 + rng() * 2.4, rng() * 6.28, rng() * 6.28]);
  }
  const astMesh = new THREE.InstancedMesh(rockGeo, toon({ flatShading: true }), Math.max(1, spots.length));
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const V = new THREE.Vector3();
  const S = new THREE.Vector3();
  spots.forEach(([x, y, z, s, rx, ry], i) => {
    M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0)), S.setScalar(s));
    astMesh.setMatrixAt(i, M);
  });
  astMesh.count = spots.length;
  astMesh.frustumCulled = false;
  group.add(astMesh);

  return group;
}
