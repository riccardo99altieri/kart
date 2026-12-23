import * as THREE from 'three';
import { FlatPaint, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import { mountainLife, SHAPES } from './mountainScene.js';
import { clamp01, ease, noise2, racingLine } from './scenery.js';

// Tema "montagna": la pista corre su cenge e creste di roccia sospese sopra un mare di
// nuvole. Tutto è ricavato dalla geometria del circuito: il terreno si adatta alle strade
// (mai sopra l'asfalto, sempre sotto a reggerlo), le zone di vuoto diventano strapiombi.

export const MOUNTAIN = {
  road: '#c99561', roadB: '#bf8a56', rut: '#a87549', shoulder: '#9c7650', shoulderB: '#926d49',
  tar: '#6b6486', tarB: '#645d7f', rubber: '#57506f', line: '#fff3d6', dark: '#241b3d',
  rock: '#ab9486', rockB: '#94807a', rockC: '#bca595', rockDark: '#6d5d6a',
  grass: '#7ac04f', grassB: '#6bb047', grassC: '#8fca58', snow: '#eef1fd', snowB: '#d9e1f7',
  rail: '#eef1f9', railDark: '#9aa2b8', post: '#ff5a4e',
  wood: '#a8683a', woodB: '#8c5530',
  sky: { top: '#2a66c8', low: '#ffe0cf' },
  light: { sky: '#fff0e6', ground: '#8a7ab8', hemi: 1.75, sun: '#ffe3b4', power: 2.3, pos: [-60, 44, -34] },
  fog: [320, 2100],
  far: 2600,
  tree: ['#6b4423', '#2f8a4e', '#43a15c'],
};

const CLOUD_Y = -58; // il mare di nuvole: sotto c'è solo vuoto
const DEEP = -260; // il fondo dello strapiombo, ben dentro le nuvole

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    if ((a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

/**
 * Quota del terreno in ogni punto. Le strade comandano: sotto ognuna il terreno resta
 * appena più basso (mai sopra), accanto può salire come parete di roccia (`up`) oppure
 * scendere a scarpata (`down`, quasi a picco nelle zone di vuoto). Lontano dalle strade
 * il monte segue le quote vicine e poi precipita nel mare di nuvole.
 */
function terrainField(track, maxY = 150) {
  const { pts, n, ds, wall, cannon } = track;
  const voids = track.def.voids ?? [];
  const roads = [];
  for (let i = 0; i < n; i++) {
    if (cannon && track.inCannon(i * ds)) continue; // dove si vola non c'è strada da reggere
    roads.push({ x: pts[i].x, z: pts[i].z, y: pts[i].y, w: wall + 1.6, main: true });
  }
  if (track.cut) {
    for (const p of track.cut.pts) roads.push({ x: p.x, z: p.z, y: p.y, w: track.cutHalf + 3, main: false });
  }
  // griglia di secchi: si guardano solo le strade vicine
  const B = 40;
  const bins = new Map();
  const key = (i, j) => i * 100003 + j;
  for (const r of roads) {
    const k = key(Math.floor(r.x / B), Math.floor(r.z / B));
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(r);
  }
  const near = (x, z, reach) => {
    const out = [];
    const m = Math.ceil(reach / B);
    const i0 = Math.floor(x / B), j0 = Math.floor(z / B);
    for (let i = i0 - m; i <= i0 + m; i++) for (let j = j0 - m; j <= j0 + m; j++) {
      const b = bins.get(key(i, j));
      if (b) out.push(...b);
    }
    return out;
  };
  const rough = noise2(7), fine = noise2(19);
  const inVoid = (x, z) => voids.some((p) => inPoly(x, z, p));
  return (x, z) => {
    const isVoid = inVoid(x, z);
    let U = Infinity, L = -Infinity, dmin = Infinity;
    let sw = 0, sy = 0;
    let list = near(x, z, 120);
    if (!list.length) list = roads; // lontano da tutto: si guarda tutto, con calma
    for (const r of list) {
      const d = Math.hypot(x - r.x, z - r.z) - r.w;
      U = Math.min(U, r.y - 0.5 + 1.25 * Math.max(0, d));
      if (!r.main) continue;
      if (d < dmin) dmin = d;
      L = Math.max(L, r.y - 1.2 - (isVoid ? 7 : 1.35) * Math.max(0, d));
      const w = 1 / (Math.max(0, d) ** 2 + 30);
      sw += w; sy += w * r.y;
    }
    if (!isFinite(dmin)) {
      for (const r of roads) if (r.main) dmin = Math.min(dmin, Math.hypot(x - r.x, z - r.z) - r.w);
    }
    let M = sw ? sy / sw : 0;
    // creste e valloni lontano dalle strade, poi giù a precipizio
    const wild = Math.min(1, Math.max(0, (dmin - 8) / 30));
    M += (rough(x / 46, z / 46) - 0.5) * Math.min(70, Math.max(38, maxY * 0.34)) * wild + (fine(x / 13, z / 13) - 0.5) * 9 * wild;
    M -= 1.05 * Math.max(0, dmin - 45);
    for (const q of SHAPES) { // pianori e rilievi disegnati per il paesaggio: le strade restano comunque padrone
      const d = Math.hypot(x - q.x, z - q.z) / q.r;
      if (d >= 1) continue;
      if (q.h) M += q.h * ease(1 - d); else { const k = ease((1 - d) * 2.2); M = M * (1 - k) + q.y * k; }
    }
    if (isVoid) M = DEEP;
    let H = Math.min(U, Math.max(L, M));
    if (!isFinite(H)) H = DEEP;
    return Math.max(DEEP, H);
  };
}

/** Coordinate della griglia: fitta vicino alla pista, sempre più rada verso l'orizzonte. */
function axis(a0, a1, fine, outer) {
  const head = [], mid = [], tail = [];
  for (let x = a0 - fine, s = fine; x > a0 - outer; s = Math.min(s * 1.18, 60), x -= s) head.unshift(x);
  for (let x = a0; x < a1; x += fine) mid.push(x);
  for (let x = mid[mid.length - 1] + fine, s = fine; x < a1 + outer; s = Math.min(s * 1.18, 60), x += s) tail.push(x);
  return [...head, ...mid, ...tail];
}

function terrainMesh(track, H, C, maxY = 150) {
  const { grid } = track;
  const xs = axis(grid.x0 - 20, grid.x0 + grid.w + 20, 4, 900);
  const zs = axis(grid.z0 - 20, grid.z0 + grid.h + 20, 4, 900);
  const W = xs.length, D = zs.length;
  const hs = new Float32Array(W * D);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) hs[j * W + i] = H(xs[i], zs[j]);
  const pos = [], col = [];
  const c = new THREE.Color();
  const tint = noise2(31);
  // strati di roccia per quota, prati sui pendii dolci, neve in alto
  const pick = (x, y, z, steep) => {
    if (y < CLOUD_Y - 30) return C.rockDark;
    const t = tint(x / 26, z / 26);
    if (y > maxY * 0.7 + t * (maxY * 0.16) && steep < 1.25) return t > 0.5 ? C.snow : C.snowB;
    if (y < maxY * 0.6 + t * (maxY * 0.16) && steep < (y < maxY * 0.5 ? 1.3 : 0.95)) return t > 0.62 ? C.grassC : t > 0.4 ? C.grass : C.grassB;
    const band = Math.floor((y + t * 9) / 8) % 3;
    return band === 0 ? C.rockB : band === 1 ? C.rock : C.rockC;
  };
  const slopeOf = (a, b, d) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    return Math.hypot(nx, nz) / Math.max(1e-6, Math.abs(ny));
  };
  const tri = (a, b, d) => {
    for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); }
  };
  for (let j = 0; j + 1 < D; j++) {
    for (let i = 0; i + 1 < W; i++) {
      const v = (a, b) => [xs[a], hs[b * W + a], zs[b]];
      const p00 = v(i, j), p10 = v(i + 1, j), p01 = v(i, j + 1), p11 = v(i + 1, j + 1);
      // tutto sotto le nuvole: non serve disegnarlo
      if (Math.max(p00[1], p10[1], p01[1], p11[1]) < CLOUD_Y - 4) continue;
      // un colore solo per cella: i due triangoli diversi farebbero una scacchiera
      c.set(pick((p00[0] + p11[0]) / 2, (p00[1] + p10[1] + p01[1] + p11[1]) / 4, (p00[2] + p11[2]) / 2, (slopeOf(p00, p01, p10) + slopeOf(p10, p01, p11)) / 2));
      tri(p00, p01, p10);
      tri(p10, p01, p11);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, toon());
  m.frustumCulled = false;
  // quota esatta della superficie disegnata: serve per appoggiarci sopra le cose
  const cellOf = (list, v) => { let a = 0, b = list.length - 2; while (a < b) { const k = (a + b + 1) >> 1; if (list[k] <= v) a = k; else b = k - 1; } return a; };
  const ground = (x, z) => {
    const i = cellOf(xs, x), j = cellOf(zs, z), u = clamp01((x - xs[i]) / (xs[i + 1] - xs[i])), v = clamp01((z - zs[j]) / (zs[j + 1] - zs[j]));
    const a = hs[j * W + i], b = hs[j * W + i + 1], c0 = hs[(j + 1) * W + i], d = hs[(j + 1) * W + i + 1];
    return u + v < 1 ? a + (b - a) * u + (c0 - a) * v : d + (c0 - d) * (1 - u) + (b - d) * (1 - v);
  };
  return { mesh: m, ground };
}

const layerMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -rank, polygonOffsetUnits: -rank * 6,
});

/** Strada: sterrato con banchine, asfalto dove dice l'editor, niente sopra al volo del cannone. */
function roads(track, C, flags) {
  const { pts, n, road, wall } = track;
  const base = new FlatPaint(), top = new FlatPaint(), marks = new FlatPaint(), sides = new FlatPaint();
  const v = (o, l, dy = 0) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
  const UP = 0.025; // i segni stanno un filo sopra: dove la strada si torce i due piani non combaciano
  const strip = (paint, p, q, l0, l1, color, dy = paint === marks ? UP : 0) => paint.quad(v(p, l0, dy), v(q, l0, dy), v(q, l1, dy), v(p, l1, dy), color);
  // a listelli: dove la strada gira in discesa un quadrilatero largo si piega e taglierebbe i segni
  const deck = (p, q, col) => { for (let k = -3; k < 3; k++) strip(top, p, q, (road * k) / 3, (road * (k + 1)) / 3, col); };
  const line = racingLine(track, 4.5), white = new THREE.Color(C.snow), jag = noise2(23);
  const frost = (col, k) => `#${new THREE.Color(col).lerp(white, k).getHexString()}`; // in quota la strada è spolverata di neve
  // orlo irregolare: dal muro verso la strada, prato in basso e neve in alto
  const verge = (i, sg) => 0.7 + 1.9 * jag((i % n) * 0.35, sg * 9);
  for (let i = 0; i < n; i++) {
    if (!flags.drawn[i]) continue;
    const p = pts[i], q = pts[(i + 1) % n];
    const band = (i >> 2) & 1;
    const bridge = flags.high[i], cold = clamp01((p.y - 100) / 34);
    const edge = bridge ? road + 1.6 : wall + 0.6;
    if (flags.tar[i]) {
      deck(p, q, band ? C.tar : C.tarB);
      for (const o of [-1.2, 1.2]) { const a = line[i] + o, b = line[(i + 1) % n] + o; marks.quad(v(p, a - 0.45, UP), v(q, b - 0.45, UP), v(q, b + 0.45, UP), v(p, a + 0.45, UP), C.rubber); }
      strip(marks, p, q, -road, -road + 0.35, C.line);
      strip(marks, p, q, road - 0.35, road, C.line);
      if (i % 5 < 2) strip(marks, p, q, -0.16, 0.16, C.line);
    } else {
      deck(p, q, frost(band ? C.road : C.roadB, cold * 0.5));
      // solchi delle ruote lungo la traiettoria: scuri sulla terra, ancora più netti nella neve
      const j = (i + 1) % n;
      for (const o of [-1.5, 1.5]) {
        const a = line[i] + o, b = line[j] + o;
        marks.quad(v(p, a - 0.55, UP), v(q, b - 0.55, UP), v(q, b + 0.55, UP), v(p, a + 0.55, UP), frost(C.rut, cold * 0.12));
      }
      if (cold < 0.3 && jag(i * 0.9, 3) > 0.62) for (const sg of [-1, 1]) { const l = sg * (6.2 + 2 * jag(i, sg)); strip(marks, p, q, l - 0.35, l + 0.35, C.roadB); } // sassolini
      if (Math.abs(p.k) > 0.018) {
        const kerb = (i & 1) ? C.post : C.line;
        strip(marks, p, q, -road, -road + 0.75, kerb);
        strip(marks, p, q, road - 0.75, road, kerb);
      }
    }
    for (const sg of [-1, 1]) {
      strip(base, p, q, sg * road, sg * edge, frost(band ? C.shoulder : C.shoulderB, cold * 0.75));
      if (bridge) continue;
      const a = edge - verge(i, sg), b = edge - verge(i + 1, sg);
      base.quad(v(p, sg * a, 0.01), v(q, sg * b, 0.01), v(q, sg * edge, 0.01), v(p, sg * edge, 0.01), cold > 0.15 ? (band ? C.snow : C.snowB) : band ? C.grass : C.grassB);
    }
    // fianchi della carreggiata: una lastra di roccia (o il bordo del ponte)
    for (const sg of [-1, 1]) {
      const a = v(p, sg * edge), b = v(q, sg * edge);
      const depth = bridge ? 1.6 : 3.2;
      sides.quad(a, b, [b[0], b[1] - depth, b[2]], [a[0], a[1] - depth, a[2]], bridge ? '#cfc7bd' : C.rockB);
    }
    if (bridge) {
      // sotto il ponte
      const a = v(p, -edge, -1.6), b = v(q, -edge, -1.6), c = v(q, edge, -1.6), d = v(p, edge, -1.6);
      sides.quad(a, b, c, d, '#b8afa6');
      // archi di pietra tra un pilone e l'altro
      const arch = (k) => 1.6 + 5.2 * (1 - Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2)));
      const d0 = arch((i % 6) / 6), d1 = arch((i % 6) / 6 + 1 / 6);
      for (const sg of [-1, 1]) sides.quad(v(p, sg * 6.4, -1.5), v(q, sg * 6.4, -1.5), v(q, sg * 6.4, -d1), v(p, sg * 6.4, -d0), i & 1 ? '#d8cdc0' : '#c9bdb0');
    }
  }
  // traguardo a scacchi
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 18; c++) {
      const p = track.at(r - 1.5), q = track.at(r - 0.5);
      strip(marks, p, q, -road + c, -road + c + 1, (r + c) & 1 ? C.dark : C.line, 0.04);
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

/** Guardrail d'acciaio lungo una linea [{x,y,z,a}] (y = quota della strada). */
function railAlong(paint, posts, line, C, { h = 1.05, color = C.rail, post = C.post } = {}) {
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    if (Math.hypot(b.x - a.x, b.z - a.z) > 6) continue; // salto: due tratti separati
    const y0 = h - 0.5, y1 = h;
    paint.quad([a.x, a.y + y0, a.z], [b.x, b.y + y0, b.z], [b.x, b.y + y1, b.z], [a.x, a.y + y1, a.z], color);
    paint.quad([a.x, a.y + y0 - 0.12, a.z], [b.x, b.y + y0 - 0.12, b.z], [b.x, b.y + y0, b.z], [a.x, a.y + y0, a.z], C.railDark);
    if (a.y > 104) paint.quad([a.x, a.y + y1, a.z], [b.x, b.y + y1, b.z], [b.x, b.y + y1 + 0.17, b.z], [a.x, a.y + y1 + 0.17, a.z], C.snow);
  }
  for (let i = 0; i < line.length; i += 2) {
    const p = line[i];
    posts.push(part(new THREE.BoxGeometry(0.22, h + 0.1, 0.22), post, { p: [p.x, p.y + (h + 0.1) / 2 - 0.05, p.z], r: [0, p.a, 0] }));
  }
}

/** Mortaio interrato: la bocca a filo strada, con anelli di pericolo e torri di segnalazione. */
function cannonModel(track, C) {
  const c = track.cannon;
  const o = track.at(c.from + 1);
  const y = track.heightAt(c.from - 0.5);
  const frame = new THREE.Matrix4().makeRotationY(o.a).setPosition(o.x, y, o.z);
  const g = [];
  // la bocca: anelli concentrici gialli e neri, fondo scuro
  g.push(part(new THREE.CylinderGeometry(10.5, 11.5, 1.2, 40), '#4a4560', { p: [0, -0.62, 0] }));
  g.push(part(new THREE.TorusGeometry(9.2, 0.75, 8, 40), '#ffd21f', { p: [0, 0.1, 0], r: [Math.PI / 2, 0, 0] }));
  g.push(part(new THREE.TorusGeometry(7.6, 0.55, 8, 40), C.dark, { p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0] }));
  g.push(part(new THREE.CylinderGeometry(7, 7, 0.1, 40), '#17112b', { p: [0, 0.02, 0] }));
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    g.push(part(new THREE.BoxGeometry(1.1, 0.5, 0.9), k & 1 ? C.dark : '#ffd21f', { p: [Math.sin(a) * 10.2, 0.05, Math.cos(a) * 10.2], r: [0, a, 0] }));
  }
  // due alette rosse oltre la bocca, inclinate verso la vetta: lì si è già in volo
  for (const a of [-0.62, 0.62]) {
    g.push(part(new THREE.BoxGeometry(0.8, 3.2, 3.6), '#ff5a4e', { p: [Math.sin(a) * 11.8, 1.2, Math.cos(a) * 11.8], r: [0.35, a, 0] }));
  }
  // torri con le luci ai lati, a cavallo della strada, e un portale alto con la freccia
  // verso il cielo: abbastanza su da non coprire la vista a chi arriva
  for (const sx of [-1, 1]) {
    g.push(part(new THREE.CylinderGeometry(0.9, 1.2, 20, 8), '#5b5f73', { p: [sx * 14.5, 10, -12] }));
    g.push(part(new THREE.CylinderGeometry(1.5, 1.5, 1.4, 8), '#ffd21f', { p: [sx * 14.5, 20.4, -12] }));
    g.push(part(new THREE.SphereGeometry(0.9, 10, 8), '#ff3d55', { p: [sx * 14.5, 21.6, -12] }));
  }
  g.push(part(new THREE.BoxGeometry(30, 1.1, 1), C.dark, { p: [0, 19.6, -12] }));
  for (let k = -6; k <= 6; k++) g.push(part(new THREE.BoxGeometry(1.6, 0.9, 1.1), k & 1 ? C.dark : '#ffd21f', { p: [k * 2.1, 19.6, -12] }));
  g.push(part(new THREE.ConeGeometry(2.4, 3.6, 3), '#ffd21f', { p: [0, 23.4, -12], s: [1, 1, 0.3] }));
  g.push(part(new THREE.BoxGeometry(1.6, 2.4, 0.4), '#ffd21f', { p: [0, 21.2, -12] }));
  return merge(g.map((q) => q.applyMatrix4(frame)));
}

/** In vetta: la piattaforma d'atterraggio con il bersaglio. */
function landingModel(track, C) {
  const c = track.cannon;
  const g = [];
  const paint = new FlatPaint();
  const p0 = track.at(c.to + 9);
  // bersaglio dipinto a cerchi
  const rings = [[8.5, '#ffd21f'], [6.6, '#ff5a4e'], [4.6, '#fff3d6'], [2.6, '#ff5a4e'], [1, '#fff3d6']];
  for (const [r, col] of rings) {
    for (let k = 0; k < 28; k++) {
      const a0 = (k / 28) * Math.PI * 2, a1 = ((k + 1) / 28) * Math.PI * 2;
      const P = (a) => {
        const x = p0.x + Math.sin(a) * r, z = p0.z + Math.cos(a) * r;
        return [x, track.heightAt(track.locate(x, z).s) + 0.06, z];
      };
      paint.quad([p0.x, p0.y + 0.06, p0.z], P(a0), P(a1), [p0.x, p0.y + 0.06, p0.z], col);
    }
  }
  // spigolo verso il vuoto: strisce di pericolo e due bandierine
  const e = track.at(c.to);
  const frame = new THREE.Matrix4().makeRotationY(e.a).setPosition(e.x, e.y, e.z);
  for (let k = -6; k <= 6; k++) g.push(part(new THREE.BoxGeometry(1.5, 0.35, 0.9), k & 1 ? C.dark : '#ffd21f', { p: [k * 1.5, 0.05, 0.2] }));
  for (const sx of [-1, 1]) {
    g.push(part(new THREE.CylinderGeometry(0.12, 0.12, 5, 6), '#fff3d6', { p: [sx * 11.5, 2.5, 0.5] }));
    g.push(part(new THREE.BoxGeometry(0.1, 1.3, 2), '#ff5a4e', { p: [sx * 11.5, 4.3, 1.5] }));
  }
  const m = new THREE.Mesh(paint.geometry(), layerMat(4));
  m.frustumCulled = false;
  return { mesh: m, geo: merge(g.map((q) => q.applyMatrix4(frame))) };
}

/** Pannello turbo: frecce gialle e arancio sulla strada, inclinate con lei. */
function padPaint(paint, at, len, half, s0, lat, step = 1.5) {
  for (let s = 0; s < len - 0.3; s += step) {
    const tip = at(s0 + s + 1.1, lat), bl = at(s0 + s, lat - half), br = at(s0 + s, lat + half);
    const bl2 = at(s0 + s + 0.55, lat - half), br2 = at(s0 + s + 0.55, lat + half);
    const tip2 = at(s0 + s + 1.65, lat);
    const col = Math.round(s / step) & 1 ? '#ffd21f' : '#ff7a1f';
    paint.quad(bl, tip, tip2, bl2, col);
    paint.quad(tip, br, br2, tip2, col);
  }
}

export function buildMountainView(track) {
  const C = MOUNTAIN;
  const group = new THREE.Group();
  const { pts, n, ds, road, wall, cannon } = track;
  const maxY = Math.max(100, ...pts.map((p) => p.y));
  const H = terrainField(track, maxY);
  const { mesh, ground } = terrainMesh(track, H, C, maxY);
  group.add(mesh);

  // --- quali tratti si disegnano e come ---
  const drawn = new Uint8Array(n), high = new Uint8Array(n), low = new Uint8Array(n), tar = new Uint8Array(n);
  const inRun = (s, r) => { const d = track.wrapS(s - r.from); return d <= r.to - r.from; };
  const asphalt = (track.def.asphalt ?? []).map((a) => {
    const near = (q) => { let b = 0, bd = Infinity; pts.forEach((p, i) => { const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < bd) { bd = d; b = i; } }); return b * ds; };
    return { from: near(a.from), to: near(a.to) };
  });
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    // la strada c'è fino alla bocca del cannone e riprende all'atterraggio
    // (un tratto con anche un solo capo sopra il volo sparisce: sarebbe un muro verticale)
    const over = (t) => track.wrapS(t - cannon.from) < cannon.len;
    drawn[i] = cannon ? (over(s) || over(s + ds) ? 0 : 1) : 1;
    for (const r of track.overpass ?? []) if (inRun(s, r)) (r.high ? high : low)[i] = 1;
    for (const a of asphalt) if (track.wrapS(s - a.from) <= track.wrapS(a.to - a.from)) tar[i] = 1;
  }
  group.add(roads(track, C, { drawn, high, tar }));

  const solid = [];
  const railPaint = new FlatPaint();
  const fragilePaint = new FlatPaint();
  const fragileParts = [];

  // --- guardrail: dove la griglia dice che c'è un muro, più i parapetti del ponte ---
  const fragileRange = track.drop ? [track.drop.from, track.drop.to, track.drop.side] : null;
  for (const side of [-1, 1]) {
    let line = [];
    let fline = [];
    const flush = () => { if (line.length > 1) railAlong(railPaint, solid, line, C); line = []; };
    const fflush = () => { if (fline.length > 1) railAlong(fragilePaint, fragileParts, fline, C, { color: C.wood, post: C.woodB, h: 1.15 }); fline = []; };
    for (let i = 0; i <= n; i++) {
      const k = i % n;
      const s = k * ds;
      if (!drawn[k]) { flush(); fflush(); continue; }
      const bridge = high[k];
      const lat = side * (bridge ? road + 1.1 : wall);
      const p = track.at(s, lat);
      const pt = { x: p.x, y: p.y, z: p.z, a: p.a };
      const fragile = bridge && fragileRange && side === fragileRange[2] && s >= fragileRange[0] - 0.5 && s <= fragileRange[1] + 0.5;
      if (fragile) {
        if (!fline.length && line.length) { line.push(pt); flush(); }
        fline.push(pt);
        continue;
      }
      if (fline.length) { fline.push(pt); fflush(); }
      // muro vero lì? (la scorciatoia e l'incrocio aprono dei varchi)
      const wallHere = bridge || low[k] || track.wallDist(p.x, p.z) > -1.2;
      if (!wallHere) { flush(); continue; }
      line.push(pt);
    }
    flush();
    fflush();
  }

  // --- rampa turbo sospesa (SC2) ---
  if (track.cut) {
    const sc = track.def.shortcut;
    const c = track.cut.pts;
    const half = track.cutHalf;
    const deck = new FlatPaint(), deckSide = new FlatPaint();
    const v = (o, l, dy = 0) => [o.x - Math.cos(o.a) * l, o.y + dy, o.z + Math.sin(o.a) * l];
    const m = c.length - 1;
    const atCut = (s, lat) => { const t = s / track.cut.length; const o = track.cutAt(t); return v(o, lat, 0.04); };
    for (let i = 0; i < m; i++) {
      const p = c[i], q = c[i + 1];
      const band = (i >> 1) & 1;
      deck.quad(v(p, -half - 0.4), v(q, -half - 0.4), v(q, half + 0.4), v(p, half + 0.4), band ? '#4b3a86' : '#433379');
      // bordi luminosi
      deck.quad(v(p, -half - 0.4, 0.02), v(q, -half - 0.4, 0.02), v(q, -half + 0.1, 0.02), v(p, -half + 0.1, 0.02), '#27c6f5');
      deck.quad(v(p, half - 0.1, 0.02), v(q, half - 0.1, 0.02), v(q, half + 0.4, 0.02), v(p, half + 0.4, 0.02), '#27c6f5');
      const t = i / m;
      if (t >= (sc.bandFrom ?? 0) - 0.02) {
        // nastro sospeso: spessore e pancia visibili
        for (const sg of [-1, 1]) {
          const a = v(p, sg * (half + 0.4)), b = v(q, sg * (half + 0.4));
          deckSide.quad(a, b, [b[0], b[1] - 1.4, b[2]], [a[0], a[1] - 1.4, a[2]], '#2f2560');
        }
        deckSide.quad(v(p, -half - 0.4, -1.4), v(q, -half - 0.4, -1.4), v(q, half + 0.4, -1.4), v(p, half + 0.4, -1.4), '#241b3d');
      }
    }
    if (sc.boost) padPaint(deck, atCut, track.cut.length - 6, half - 0.9, 2, 0, 3);
    const dm = new THREE.Mesh(deck.geometry(), layerMat(3));
    dm.frustumCulled = false;
    group.add(dm);
    const sm = new THREE.Mesh(deckSide.geometry(true), toon({ side: THREE.DoubleSide }));
    sm.frustumCulled = false;
    group.add(sm);
    // piloni che scendono nelle nuvole
    for (let t = (sc.bandFrom ?? 0) + 0.04; t < 0.97; t += 0.075) {
      const o = track.cutAt(t);
      const ground = Math.max(CLOUD_Y - 10, H(o.x, o.z));
      const top = o.y - 1.4;
      if (top - ground < 3) continue;
      const hgt = top - ground;
      solid.push(part(new THREE.BoxGeometry(1.3, hgt, 1.3), '#5b5f73', { p: [o.x, ground + hgt / 2, o.z], r: [0, o.a, 0] }));
      solid.push(part(new THREE.BoxGeometry(half * 2 + 1, 0.9, 1.1), '#2f2560', { p: [o.x, top - 0.4, o.z], r: [0, o.a, 0] }));
    }
    // guardrail dove la rampa costeggia ancora la pista
    for (const side of [-1, 1]) {
      const line = [];
      for (let i = 0; i <= m; i++) {
        if (i / m > (sc.bandFrom ?? 0)) break;
        const o = c[i];
        const p = { x: o.x - Math.cos(o.a) * side * (half + 0.2), z: o.z + Math.sin(o.a) * side * (half + 0.2), y: o.y, a: o.a };
        if (track.wallDist(p.x, p.z) < -1.2) { if (line.length > 1) railAlong(railPaint, solid, line.splice(0), C); else line.length = 0; continue; }
        line.push(p);
      }
      if (line.length > 1) railAlong(railPaint, solid, line, C);
    }
  }

  // --- pannelli turbo sulla strada ---
  const pads = new FlatPaint();
  const atMain = (s, lat) => { const p = track.at(s, lat); return [p.x, p.y + 0.05, p.z]; };
  for (const p of track.pads) {
    const a = track.at(p.s - p.len / 2, p.lat - p.half - 0.3), b = track.at(p.s + p.len / 2, p.lat - p.half - 0.3);
    const c2 = track.at(p.s + p.len / 2, p.lat + p.half + 0.3), d = track.at(p.s - p.len / 2, p.lat + p.half + 0.3);
    pads.quad([a.x, a.y + 0.03, a.z], [b.x, b.y + 0.03, b.z], [c2.x, c2.y + 0.03, c2.z], [d.x, d.y + 0.03, d.z], '#2b2150');
    padPaint(pads, atMain, p.len, p.half, p.s - p.len / 2, p.lat);
  }
  const pm = new THREE.Mesh(pads.geometry(), layerMat(5));
  pm.frustumCulled = false;
  group.add(pm);

  // --- rampe di salto, inclinate come la strada ---
  for (const r of track.ramps) solid.push(...rampParts(track, r, { color: '#ffd21f', accent: '#ff7a1f', stripes: 3 }));

  // --- ostacoli: pile di barili ---
  for (const b of track.barriers) {
    if (b.kind !== 'barrels') continue;
    const y = b.y0 ?? 0;
    const spots = [[0, 0], [1.05, 0.55], [-0.9, 0.65], [0.2, -1.05]];
    spots.forEach(([dx, dz], k) => {
      const x = b.a.x + dx, z = b.a.z + dz;
      solid.push(part(new THREE.CylinderGeometry(0.62, 0.62, 1.5, 12), k & 1 ? '#ff7a1f' : '#ff3d55', { p: [x, y + 0.75, z] }));
      for (const hb of [0.35, 1.15]) solid.push(part(new THREE.CylinderGeometry(0.65, 0.65, 0.14, 12), C.dark, { p: [x, y + hb, z] }));
    });
    solid.push(part(new THREE.CylinderGeometry(0.62, 0.62, 1.5, 12), '#ffd21f', { p: [b.a.x + 0.1, y + 2.2, b.a.z + 0.1], r: [0, 0, 0] }));
  }

  // --- piloni sotto il ponte, dove il terreno resta lontano ---
  for (let i = 0; i < n; i += 6) {
    if (!drawn[i] || !high[i]) continue;
    const p = pts[i];
    for (const l of [-5.5, 5.5]) {
      const q = track.at(i * ds, l);
      const ground = Math.max(CLOUD_Y - 10, H(q.x, q.z));
      const top = q.y - 1.6;
      if (top - ground < 4) continue;
      // niente piloni in mezzo alla strada di sotto
      let blocked = false;
      for (let j = 0; j < n; j++) if (!high[j] && Math.abs(pts[j].y - ground) < 6 && (pts[j].x - q.x) ** 2 + (pts[j].z - q.z) ** 2 < (wall + 1.5) ** 2) { blocked = true; break; }
      if (blocked) continue;
      const hgt = top - ground;
      solid.push(part(new THREE.CylinderGeometry(1.1, 1.6, hgt, 8), '#c9c0b6', { p: [q.x, ground + hgt / 2, q.z] }));
    }
    void p;
  }

  // --- cannone e atterraggio ---
  if (cannon) {
    solid.push(cannonModel(track, C));
    const l = landingModel(track, C);
    group.add(l.mesh);
    solid.push(l.geo);
  }

  // --- tutto quello che è solido, in una mesh sola ---
  const rails = new THREE.Mesh(railPaint.geometry(true), toon({ side: THREE.DoubleSide }));
  rails.frustumCulled = false;
  group.add(rails);
  group.add(new THREE.Mesh(merge(solid), toon()));
  // il guardrail fragile del ponte: la gara lo nasconde quando è sfondato
  if (fragilePaint.pos.length) {
    const f = new THREE.Group();
    f.name = 'fragile';
    const fm = new THREE.Mesh(fragilePaint.geometry(true), toon({ side: THREE.DoubleSide }));
    fm.frustumCulled = false;
    f.add(fm);
    if (fragileParts.length) f.add(new THREE.Mesh(merge(fragileParts), toon()));
    group.add(f);
  }
  // cielo, montagne, borgo, funivia, pubblico...
  const voids = track.def.voids ?? [], E = 2.5;
  const life = mountainLife(track, {
    C, base: CLOUD_Y, ground,
    slope: (x, z) => Math.hypot(ground(x + E, z) - ground(x - E, z), ground(x, z + E) - ground(x, z - E)) / (2 * E),
    voidAt: (x, z) => voids.some((p) => inPoly(x, z, p)),
  });
  group.add(...life.children);
  group.userData.update = life.userData.update;
  return group;
}
