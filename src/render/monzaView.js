import * as THREE from 'three';
import { insideTest, wallLoops } from './trackView.js';
import { segDist } from '../sim/track.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import { boostPads } from './royalView.js';

// Isola di Monza: un Gran Premio al tramonto su un'isola italiana. Il terreno è un unico rilievo ricavato
// dalla pista (`makeLand`): segue le quote della strada, poi diventa colline, spiaggia o scogliera.
export const MONZA_THEME = {
  road: '#625a78', roadB: '#5c5472', rubber: '#4e4764',
  line: '#fff3d6', kerb: ['#e8364a', '#fff3d6', '#1fa35a'],
  verge: '#9cc653', vergeB: '#90ba4a',
  grass: ['#93bd4c', '#87b146', '#a3c558'],
  sand: ['#f7dba6', '#efcf96'], rock: ['#dc8f60', '#c97a51', '#e6a273'], rockLow: '#a65d48',
  wall: '#fff1dc', wallTop: '#e2d3c4', wallBack: '#b99c98',
  stone: '#efdcc6', stoneB: '#dcc4ac', stoneDark: '#a98a80', concrete: ['#c9b9b4', '#b9a8a6'],
  wood: '#b5774a', woodB: '#a3683f', woodDark: '#6f4430',
  gold: '#ffc62b', red: '#e8364a', green: '#1fa35a', dark: '#2b1b3f', white: '#fff6ea',
  serpent: '#2f9d7a', serpentB: '#268a6b', serpentLight: '#8fdcae',
  sky: { top: '#4356c4', mid: '#f58f86', low: '#ffcf9e' },
  light: { sky: '#ffe3cc', ground: '#8a5f9c', hemi: 1.75, sun: '#ffd0a0', power: 2.3, pos: [-55, 60, -50] },
  fog: [190, 900],
  far: 1500,
};
const C = MONZA_THEME;

const SUN = new THREE.Vector3(-0.42, 0.1, -0.9).normalize(); // davanti a chi arriva alla prima variante
const BED = -15; // fondo del mare
const VAULT = 6;  // altezza della galleria
const PIER = { from: 1194, to: 1302 };
const LAGOON = { x: -44, z: 105, rx: 54, rz: 53 }; // il porto, sotto il pontile

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { const u = clamp01(t); return u * u * (3 - 2 * u); };
const band = (s, a, b, f) => ease((s - a + f) / f) * (1 - ease((s - b) / f));

const flatMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -rank, polygonOffsetUnits: -rank * 6,
});
const still = (m) => { m.frustumCulled = false; return m; };
const flatMesh = (paint, rank) => still(new THREE.Mesh(paint.geometry(), flatMat(rank)));
const solidMesh = (paint) => still(new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide })));
/** Sposta e gira dei pezzi già colorati. */
const placed = (parts, x, y, z, a = 0, k = 1) => {
  const m = new THREE.Matrix4().makeRotationY(a).scale(new THREE.Vector3(k, k, k)).setPosition(x, y, z);
  return parts.map((g) => g.clone().applyMatrix4(m));
};
const box = (w, h, d, color, x, y, z, r = [0, 0, 0]) => part(new THREE.BoxGeometry(w, h, d), color, { p: [x, y, z], r });

/** La galleria: dove comincia il portale, dove finisce il tetto e dove si torna a livello del terreno. */
function tunnelParts(track) {
  const { cut, def } = track;
  const c = cut.pts;
  const start = Math.round(def.shortcut.portalIn / cut.ds);
  return { c, half: track.cutHalf + 1, start, end: 0, top: 0, face: c[start], dir: { x: Math.sin(c[start].a), z: Math.cos(c[start].a) } };
}

/**
 * Il rilievo dell'isola. `at(x, z)` dà la quota `h` e quanto si è dentro la terraferma (`d`, negativo = mare).
 * Vicino alla strada segue la strada (e sotto l'asfalto sta un metro più giù), lontano ha colline sue.
 */
function makeLand(track, tun) {
  const { pts, ds } = track;
  const inside = insideTest(track);
  const STEP = 3;
  const near = [];
  for (let i = 0; i < pts.length; i += STEP) near.push({ ...pts[i], s: i * ds });
  const noise = (x, z) => Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027 - 0.6) + 0.5 * Math.sin(x * 0.071 - z * 0.053);
  const cover = tun.c.slice(tun.start, Math.round(tun.c.length * 0.62)); // il promontorio sopra la galleria
  const tail = tun.c.slice(Math.round(tun.c.length * 0.6));
  const lineDist = (x, z, line) => { let d = Infinity; for (let i = 0; i + 2 < line.length; i += 2) d = Math.min(d, segDist(x, z, line[i], line[i + 2]).d); return d; };
  // quanta terra c'è oltre il guardrail, sul lato del mare
  const coast = (s) => {
    let w = 27 + 7 * Math.sin(s * 0.021) + 4 * Math.sin(s * 0.057 + 1);
    w *= 1 - band(s, 140, 196, 12);
    w = Math.min(w, 60 - 51 * band(s, 190, 246, 14));
    w *= 1 - band(s, 382, 426, 14);
    return w * (1 - band(s, 1196, 1300, 14));
  };
  const at = (x, z) => {
    let bd = Infinity, p = near[0], sum = 0, sw = 0;
    for (const q of near) {
      const d2 = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d2 < bd) { bd = d2; p = q; }
      const w = 1 / (d2 * d2 + 40);
      sum += w * q.y; sw += w;
    }
    const s = track.wrapS(p.s + (x - p.x) * Math.sin(p.a) + (z - p.z) * Math.cos(p.a));
    const lat = -(x - p.x) * Math.cos(p.a) + (z - p.z) * Math.sin(p.a);
    const wd = track.wallDist(x, z);
    const isIn = wd > 0 && inside(x, z);
    const edge = pts[0].rw + 6;
    const roadY = track.heightAt(s, Math.max(-edge, Math.min(edge, lat)));
    // terraferma: positiva dentro, negativa in mare
    let d = isIn || lat > 0 ? 60 : coast(s) - wd;
    const lag = Math.hypot((x - LAGOON.x) / LAGOON.rx, (z - LAGOON.z) / LAGOON.rz);
    d = Math.min(d, (lag - 1) * 44);
    const dc = lineDist(x, z, cover);
    const along = (x - tun.face.x) * tun.dir.x + (z - tun.face.z) * tun.dir.z;
    if (along > 3) d = Math.max(d, 19 - dc);
    let top;
    if (wd < 0) top = roadY - 1;
    else {
      const far = sum / sw;
      const keep = 1 - ease((wd - 2) / 18);
      const dt = lineDist(x, z, tail);
      const calm = ease((dt - 9) / 16) * (isIn ? ease((-122 - z) / 40) : 1);
      const hill = isIn ? 6 + 6 * noise(x, z) + 13 * Math.exp(-((x - 128) ** 2 + (z + 292) ** 2) / 1500) : 1.5 + 2.5 * noise(x, z);
      top = (roadY - 0.3) * keep + far * (1 - keep) + ease((wd - 8) / (isIn ? 26 : 14)) * calm * hill;
    }
    const beach = !isIn && x > -30 && z > -30 && z < 60 ? 1 : 0;
    const t = clamp01(d / (beach ? 26 : 5.5));
    const h = BED + (top - BED) * (beach ? t ** 0.55 : ease(t) ** 0.7);
    return { h, d, s, lat, wd, top, inside: isIn, beach };
  };
  return { at };
}

/** Terreno: maglia da 4 metri, colorata secondo quota e pendenza. Aperta dove la galleria esce o entra. */
function terrain(track, land, tun) {
  const g = track.grid;
  const T = 4, M = 52;
  const x0 = g.x0 - M, z0 = g.z0 - M;
  const W = Math.ceil((g.w * g.cell + 2 * M) / T), H = Math.ceil((g.h * g.cell + 2 * M) / T);
  const v = [];
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) v.push(land.at(x0 + i * T, z0 + j * T));
  const paint = new FlatPaint();
  const { c, half, end, face, dir } = tun;
  const open = c.slice(end);
  const pe = c[end];
  const hole = (x, z) => {
    // bocca d'ingresso: qui c'è la testa del Biscione
    const a = (x - face.x) * dir.x + (z - face.z) * dir.z, b = -(x - face.x) * dir.z + (z - face.z) * dir.x;
    if (a > -9 && a < 8 && Math.abs(b) < half + 5) return true;
    if ((x - pe.x) * Math.sin(pe.a) + (z - pe.z) * Math.cos(pe.a) < -0.2) return false;
    for (let i = 0; i + 1 < open.length; i++) if (open[i].y < 6.2 && segDist(x, z, open[i], open[i + 1]).d < half + 0.9) return true;
    return false;
  };
  const rng = makeRng(5);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const q = [v[j * (W + 1) + i], v[(j + 1) * (W + 1) + i], v[(j + 1) * (W + 1) + i + 1], v[j * (W + 1) + i + 1]];
      const hi = Math.max(...q.map((o) => o.h)), lo = Math.min(...q.map((o) => o.h));
      if (hi < track.seaY - 0.5) continue;
      const x = x0 + i * T, z = z0 + j * T;
      if ([[0, 0], [T, 0], [0, T], [T, T], [T / 2, T / 2]].some(([a, b]) => hole(x + a, z + b))) continue;
      const slope = (hi - lo) / T, r = rng();
      const set = q.some((o) => o.beach && o.d < 24) ? C.sand : slope > 0.95 ? C.rock : C.grass;
      const col = slope > 0.95 && lo < -9 && r < 0.4 ? C.rockLow : set[Math.floor(r * set.length)];
      paint.quad([x, q[0].h, z], [x, q[1].h, z + T], [x + T, q[2].h, z + T], [x + T, q[3].h, z], col);
    }
  }
  return solidMesh(paint);
}

/** Il mare: onde a macchie, riflesso del sole e bassofondo turchese attorno alla costa. */
function sea(track, land) {
  const g = track.grid;
  const T = 16, M = 120;
  const pos = [], shore = [];
  const x0 = g.x0 - M, x1 = g.x0 + g.w * g.cell + M, z0 = g.z0 - M, z1 = g.z0 + g.h * g.cell + M;
  const y = track.seaY + 0.7;
  const W = Math.ceil((x1 - x0) / T), H = Math.ceil((z1 - z0) / T);
  const d = [];
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) d.push(j && i && j < H && i < W ? clamp01(1 + land.at(x0 + i * T, z0 + j * T).d / 46) : 0);
  const quad = (a, b, cc, e) => { for (const k of [a, b, cc, a, cc, e]) { pos.push(k[0], y, k[1]); shore.push(k[2]); } };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const p = (a, b) => [x0 + (i + a) * T, z0 + (j + b) * T, d[(j + b) * (W + 1) + i + a]];
      quad(p(0, 0), p(0, 1), p(1, 1), p(1, 0));
    }
  }
  const F = 1900, X1 = x0 + W * T, Z1 = z0 + H * T;
  const far = (a, b, cc, e) => quad([a, b, 0], [a, e, 0], [cc, e, 0], [cc, b, 0]);
  far(-F, -F, F, z0); far(-F, Z1, F, F); far(-F, z0, x0, Z1); far(X1, z0, F, Z1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
  const col = (c) => ({ value: new THREE.Color(c) });
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, sun: { value: SUN }, deep: col('#2f6fb4'), shallow: col('#35c3bd'), glow: col('#ffd9a0'), foam: col('#fff1dc'), fogC: col(C.sky.low), fogR: { value: new THREE.Vector2(C.fog[0] * 1.3, 1500) } },
    vertexShader: `attribute float shore; varying vec3 w; varying float s;
      void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; s = shore; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform float t; uniform vec3 sun, deep, shallow, glow, foam, fogC; uniform vec2 fogR; varying vec3 w; varying float s;
      float wave(vec2 p) { return sin(p.x * .13 + t * .7 + sin(p.y * .09 - t * .4) * 1.7) * sin(p.y * .17 - t * .5 + sin(p.x * .07 + t * .3) * 2.1); }
      void main() {
        vec3 v = w - cameraPosition; float d = length(v.xz);
        float n = wave(w.xz), m = wave(w.zx * 2.3 + 9.);
        vec3 c = mix(deep, shallow, clamp(s * 1.15 + n * .06, 0., 1.));
        float keep = 1. - smoothstep(120., 420., d);
        c = mix(c, c * 1.16 + .02, step(.42, n) * keep);
        c = mix(c, foam, step(.955, s + m * .05) * .75);
        float road = pow(max(0., dot(normalize(v.xz), normalize(sun.xz))), 26.);
        c = mix(c, glow, road * (.35 + .6 * step(.1, n + m * .6)));
        c = mix(c, fogC, smoothstep(fogR.x, fogR.y, d) * .92);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = still(new THREE.Mesh(geo, mat));
  mesh.name = 'mare';
  return mesh;
}

function sunsetSky() {
  const g = new THREE.Group();
  g.name = 'sky';
  const geo = new THREE.SphereGeometry(1100, 32, 24);
  const top = new THREE.Color(C.sky.top), mid = new THREE.Color(C.sky.mid), low = new THREE.Color(C.sky.low), warm = new THREE.Color('#ffe9bd');
  const p = geo.attributes.position, col = [], c = new THREE.Color(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(p, i).normalize();
    const h = Math.max(0, n.y);
    if (h < 0.24) c.lerpColors(low, mid, h / 0.24); else c.lerpColors(mid, top, Math.min(1, (h - 0.24) / 0.42) ** 0.75);
    c.lerp(warm, Math.max(0, n.dot(SUN)) ** 9 * 0.8);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const sky = (geom, opts, order) => {
    const m = still(new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide, ...opts })));
    m.renderOrder = order;
    g.add(m);
    return m;
  };
  sky(geo, { vertexColors: true }, -40);
  for (const [r, color, opacity, o] of [[150, '#ffe6a8', 0.3, -39], [95, '#fff0c0', 0.55, -38], [62, '#fffbe6', 1, -37]]) {
    // mescolato a mano: da `transparent` il disco finirebbe disegnato sopra ai palazzi
    const m = sky(new THREE.CircleGeometry(r, 40), { color, opacity, blending: THREE.CustomBlending }, o);
    m.position.copy(SUN).multiplyScalar(1000);
    m.lookAt(0, 0, 0);
  }
  // nuvole basse e lunghe, accese di rosa
  const rng = makeRng(12), puffs = [];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2 + rng() * 0.3, y = 130 + rng() * 210, w = 60 + rng() * 80;
    for (let k = 0; k < 4; k++) {
      const u = (k - 1.5) * 0.42 * w, s = 1 - Math.abs(k - 1.5) * 0.24;
      const m = part(new THREE.SphereGeometry(1, 9, 5), k & 1 ? '#ffc2ab' : '#ffd9bd', { s: [w * 0.42 * s, 13 * s, 16] });
      m.translate(u, (k & 1) * 6, 0);
      puffs.push(...placed([m], Math.sin(a) * 940, y, Math.cos(a) * 940, a));
    }
  }
  sky(merge(puffs), { vertexColors: true, side: THREE.FrontSide }, -36);
  return g;
}

/** Strada, cordoli tricolori, banchine, gommatura sulla traiettoria, griglia e strisce di pericolo. */
function roads(track) {
  const { pts, n, ds } = track;
  const verge = new FlatPaint(), tar = new FlatPaint(), marks = new FlatPaint(), sides = new FlatPaint();
  const V = (p, s, l, dy = 0) => [p.x - Math.cos(p.a) * l, track.heightAt(s, l) + dy, p.z + Math.sin(p.a) * l];
  // traiettoria ideale: larga prima, dentro alla curva
  const line = pts.map((_, i) => {
    let a = 0;
    for (let k = -14; k <= 14; k++) a += pts[(i + k + n) % n].k;
    return Math.max(-5.5, Math.min(5.5, (a / 29) * 190));
  });
  for (let i = 0; i < n; i++) {
    const sp = i * ds, sq = sp + ds, sm = sp + ds / 2;
    if (track.inJumpGap(sm)) continue;
    const p = pts[i], q = pts[(i + 1) % n];
    const strip = (paint, l0p, l1p, l0q, l1q, col, dy = 0) => paint.quad(V(p, sp, l0p, dy), V(q, sq, l0q, dy), V(q, sq, l1q, dy), V(p, sp, l1p, dy), col);
    const banked = track.bankAt(sp, -p.rw).dy > 0.02 || track.bankAt(sq, -q.rw).dy > 0.02;
    const N = banked ? 8 : 2, alt = (i >> 2) & 1;
    const pier = sm > PIER.from && sm < PIER.to;
    for (let k = 0; k < N; k++) {
      const a = -1 + (2 * k) / N, b = -1 + (2 * (k + 1)) / N;
      strip(tar, p.rw * a, p.rw * b, q.rw * a, q.rw * b, pier ? (i & 1 ? C.wood : C.woodB) : alt ? C.road : C.roadB);
    }
    for (const sd of [-1, 1]) {
      const wp = sd < 0 ? p.sl : p.sr, wq = sd < 0 ? q.sl : q.sr;
      if (wp < 0.05 && wq < 0.05) continue;
      const M = banked ? 3 : 1;
      for (let k = 0; k < M; k++) {
        const f0 = k / M, f1 = (k + 1) / M;
        strip(verge, sd * (p.rw + (wp + 0.5) * f0), sd * (p.rw + (wp + 0.5) * f1), sd * (q.rw + (wq + 0.5) * f0), sd * (q.rw + (wq + 0.5) * f1), pier ? C.woodDark : alt ? C.verge : C.vergeB);
      }
    }
    if (!pier) for (const o of [-1.25, 1.25]) strip(marks, line[i] + o - 0.5, line[i] + o + 0.5, line[(i + 1) % n] + o - 0.5, line[(i + 1) % n] + o + 0.5, C.rubber, 0.02);
    const bend = p.k !== 0 || q.k !== 0;
    for (const sd of [-1, 1]) {
      const w = bend ? 1.2 : 0.4;
      strip(marks, sd * (p.rw - w), sd * p.rw, sd * (q.rw - w), sd * q.rw, bend ? C.kerb[(i >> 1) % 3] : C.line, 0.03);
    }
    // fianchi della strada dove sotto non c'è terreno: orlo aperto e pontile
    for (const sd of [-1, 1]) {
      const lp = sd * (p.rw + (sd < 0 ? p.sl : p.sr) + 0.5), lq = sd * (q.rw + (sd < 0 ? q.sl : q.sr) + 0.5);
      const deck = sm > PIER.from - 14 && sm < PIER.to + 14;
      if (!deck && track.hasWallAt(sm, sd)) continue;
      const a = V(p, sp, lp), b = V(q, sq, lq);
      const drop = (o, y) => [o[0], y, o[2]];
      if (deck) {
        sides.quad(a, b, [b[0], b[1] - 1.1, b[2]], [a[0], a[1] - 1.1, a[2]], i & 1 ? C.woodDark : C.wood);
      } else {
        // muro di blocchi con la fascia gialla e nera in cima: qui si cade
        sides.quad(a, b, [b[0], b[1] - 0.9, b[2]], [a[0], a[1] - 0.9, a[2]], (i >> 1) & 1 ? C.gold : C.dark);
        sides.quad([a[0], a[1] - 0.9, a[2]], [b[0], b[1] - 0.9, b[2]], drop(b, BED), drop(a, BED), (i >> 1) & 1 ? C.rock[0] : C.rock[1]);
        for (let u = 0; u < 1; u++) strip(marks, sd * (p.rw - 0.9), sd * p.rw, sd * (q.rw - 0.9), sd * q.rw, (i >> 1) & 1 ? C.gold : C.dark, 0.05);
      }
    }
  }
  const tile = (s0, s1, l0, l1, col, dy = 0.05) => {
    const a = (s, l) => { const p = track.at(s, l); return [p.x, p.y + dy, p.z]; };
    marks.quad(a(s0, l0), a(s1, l0), a(s1, l1), a(s0, l1), col);
  };
  for (let r = 0; r < 3; r++) for (let k = 0; k < 24; k++) tile(r - 1.5, r - 0.5, -12 + k, -11 + k, (r + k) & 1 ? C.dark : C.white);
  for (let i = 0; i < 8; i++) { // piazzole della griglia
    const s = -6 - i * 4.5 + 1.9, l = i % 2 ? 3.4 : -3.4;
    tile(s, s + 0.25, l - 1.5, l + 1.5, C.line); tile(s - 1.2, s, l - 1.5, l - 1.25, C.line); tile(s - 1.2, s, l + 1.25, l + 1.5, C.line);
  }
  for (const gap of track.jumpGaps) for (const s of [gap.from - 1.5, gap.to]) for (let k = 0; k < 16; k++) tile(s, s + 1.5, -10 + k * 1.25, -8.75 + k * 1.25, k & 1 ? C.dark : C.gold);
  // chevron dell'acrobazia sul dosso
  for (const z of track.tricks) {
    for (let k = 0; k < 3; k++) {
      const s = z.from + k * 2.6, w = 7, col = k & 1 ? '#ff7a1f' : C.gold;
      const a = (o, l) => { const p = track.at(s + o, l); return [p.x, p.y + 0.06, p.z]; };
      marks.quad(a(0, -w), a(1.6, 0), a(0.6, 0), a(-1, -w), col);
      marks.quad(a(1.6, 0), a(0, w), a(-1, w), a(0.6, 0), col);
    }
  }
  return [flatMesh(verge, 1), flatMesh(tar, 2), flatMesh(marks, 3), solidMesh(sides)];
}

/** Il prato dell'Ascari. */
function infieldGrass(track) {
  const paint = new FlatPaint();
  for (const a of track.def.areas) {
    const cx = a.poly.reduce((s, p) => s + p.x, 0) / a.poly.length, cz = a.poly.reduce((s, p) => s + p.z, 0) / a.poly.length;
    a.poly.forEach((p, i) => { const q = a.poly[(i + 1) % a.poly.length]; paint.quad([cx, -0.02, cz], [p.x, -0.02, p.z], [q.x, -0.02, q.z], [cx, -0.02, cz], i & 1 ? C.verge : C.vergeB); });
  }
  return flatMesh(paint, 1);
}

/** Vero dove il bordo della zona percorribile è un muro che si vede (serve al disegno e al test). */
export function wallShown(track, x, z) {
  const q = track.locate(x, z, -1, false);
  if (!track.hasWallAt(q.s, q.lat)) return false;
  const c = track.locateCut(x, z); // la bocca d'uscita del tunnel resta aperta
  return !(c.t > 0.6 && c.t < track.def.shortcut.surfaceFrom + 0.01 && c.dist < track.cutHalf - 0.4);
}

/** Guardrail: muretto chiaro con la fascia tricolore; sul pontile è una ringhiera di legno. */
function guardrails(track) {
  const paint = new FlatPaint(), posts = [];
  const H = 1.35, W = 0.6;
  for (const loop of wallLoops(track)) {
    const m = loop.filter((_, i) => i % 3 === 0).map(([x, z]) => {
      const q = track.locate(x, z, -1, false), k = track.wallNormal(x, z);
      return { x, z, y: track.heightAt(q.s, q.lat), s: q.s, ox: x - k.x * W, oz: z - k.z * W, ix: x + k.x * 0.03, iz: z + k.z * 0.03, on: wallShown(track, x, z) };
    });
    let run = 0;
    m.forEach((a, i) => {
      const b = m[(i + 1) % m.length];
      run += Math.hypot(b.x - a.x, b.z - a.z);
      if (!a.on || !b.on) return;
      const pier = a.s > PIER.from && a.s < PIER.to;
      const P = (o, u, y) => [o[`${u}x`] ?? o.x, o.y + y, o[`${u}z`] ?? o.z];
      if (pier) {
        for (const y of [0.55, 1.15]) paint.quad(P(a, '', y), P(b, '', y), P(b, '', y + 0.22), P(a, '', y + 0.22), C.white);
        posts.push(box(0.3, 1.6, 0.3, C.woodDark, a.x, a.y + 0.7, a.z));
        return;
      }
      paint.quad(P(a, '', -0.2), P(a, '', H), P(b, '', H), P(b, '', -0.2), C.wall);
      const col = C.kerb[Math.floor(run / 6) % 3];
      paint.quad(P(a, 'i', 0.55), P(a, 'i', 1.05), P(b, 'i', 1.05), P(b, 'i', 0.55), col);
      paint.quad(P(a, '', H), P(a, 'o', H), P(b, 'o', H), P(b, '', H), C.wallTop);
      paint.quad(P(a, 'o', H), P(a, 'o', -2.6), P(b, 'o', -2.6), P(b, 'o', H), C.wallBack);
    });
  }
  const out = [solidMesh(paint)];
  if (posts.length) out.push(new THREE.Mesh(merge(posts), toon()));
  return out;
}

const arch = (W, H) => [[-W, 0], [-W, H * 0.58], [-W * 0.72, H * 0.88], [-W * 0.34, H], [W * 0.34, H], [W * 0.72, H * 0.88], [W, H * 0.58], [W, 0]];

/** Il tunnel: piattaforma, corpo a scaglie con costoloni accesi, trincea d'uscita. La bocca è `serpentHead`. */
function tunnel(track, land, tun) {
  const { c, half, start, end } = tun;
  const paint = new FlatPaint(), glow = new FlatPaint(), floor = new FlatPaint(), marks = new FlatPaint();
  const v = (o, l, y) => [o.x - Math.cos(o.a) * l, y, o.z + Math.sin(o.a) * l];
  const shift = (o, d) => ({ ...o, x: o.x + Math.sin(o.a) * d, z: o.z + Math.cos(o.a) * d });
  const lip = track.cutHalf; // la piattaforma arriva dove arriva davvero il terreno solido
  const lead = Array.from({ length: 4 }, (_, k) => shift(c[0], -lip + (k * lip) / 4));
  const all = [...lead, ...c];
  const onRoad = (o) => { const q = track.locate(o.x, o.z, -1, false); return Math.abs(q.lat) < track.roadHalfAt(q.s) + 0.4; };
  for (let i = 0; i + 1 < all.length; i++) {
    const p = all[i], q = all[i + 1], alt = (i >> 2) & 1;
    // punta tonda della piattaforma
    const wp = i < 4 ? Math.sqrt(Math.max(0, lip * lip - (lip - (i * lip) / 4) ** 2)) + 0.6 : half, wq = i + 1 < 4 ? Math.sqrt(Math.max(0, lip * lip - (lip - ((i + 1) * lip) / 4) ** 2)) + 0.6 : half;
    floor.quad(v(p, -wp, p.y), v(q, -wq, q.y), v(q, wq, q.y), v(p, wp, p.y), i < start + 4 ? (i & 1 ? C.stone : C.stoneB) : alt ? C.road : C.roadB);
    if (i < start + 4) for (const s of [-1, 1]) paint.quad(v(p, s * wp, p.y), v(q, s * wq, q.y), v(q, s * (wq + 0.8), BED), v(p, s * (wp + 0.8), BED), i & 1 ? C.rock[0] : C.rock[1]);
    if (i >= start + 4 && !onRoad(p) && !onRoad(q)) {
      for (const s of [-1, 1]) marks.quad(v(p, s * (lip - 0.5), p.y + 0.02), v(q, s * (lip - 0.5), q.y + 0.02), v(q, s * lip, q.y + 0.02), v(p, s * lip, p.y + 0.02), C.kerb[(i >> 1) % 3]);
    }
  }
  for (let k = 0; k < 3; k++) { // frecce sulla piattaforma
    const a = shift(c[1], k * 3.2), b = shift(a, 1.8);
    for (const s of [-1, 1]) glow.quad(v(a, 0, a.y + 0.05), v(b, 0, a.y + 0.05), v(shift(a, 0.2), s * 3, a.y + 0.05), v(shift(a, -1.6), s * 3, a.y + 0.05), C.gold);
  }
  for (const u of track.def.shortcut.pads) { // pannelli turbo larghi quanto la galleria
    const m = track.cutAt(u);
    for (let k = 0; k < 4; k++) {
      const a = shift(m, k * 1.5 - 3), w = track.cutHalf - 1, y = m.y + 0.05, col = k & 1 ? C.gold : '#ff7a1f';
      for (const s of [-1, 1]) glow.quad(v(shift(a, 1.3), 0, y), v(shift(a, 2.1), 0, y), v(shift(a, 0.8), s * w, y), v(a, s * w, y), col);
    }
  }
  const prof = arch(half, VAULT), rib = arch(half - 0.4, VAULT - 0.35);
  for (let i = start; i < end; i++) {
    const p = c[i], q = c[i + 1];
    for (let k = 0; k < 7; k++) {
      const [l0, y0] = prof[k], [l1, y1] = prof[k + 1];
      paint.quad(v(p, l0, p.y + y0), v(q, l0, q.y + y0), v(q, l1, q.y + y1), v(p, l1, p.y + y1), k === 3 ? '#1f5f63' : (i + k) & 1 ? C.serpent : C.serpentB);
    }
    if ((i - start) % 6 !== 4 || end - i < 4) continue;
    const a = shift(p, -0.4), b = shift(p, 0.4);
    for (let k = 0; k < 7; k++) {
      const [l0, y0] = rib[k], [l1, y1] = rib[k + 1], [m0, z0] = prof[k], [m1, z1] = prof[k + 1];
      glow.quad(v(a, l0, p.y + y0), v(b, l0, p.y + y0), v(b, l1, p.y + y1), v(a, l1, p.y + y1), (i - start) % 12 === 4 ? '#ffd27a' : '#8dffcf');
      paint.quad(v(a, m0, p.y + z0), v(a, l0, p.y + y0), v(a, l1, p.y + y1), v(a, m1, p.y + z1), C.serpentLight);
      paint.quad(v(b, m0, p.y + z0), v(b, l0, p.y + y0), v(b, l1, p.y + y1), v(b, m1, p.y + z1), C.serpentLight);
    }
  }
  // uscita: arco di pietra, tetto e trincea fino al livello del prato
  const g = (o, l) => land.at(...((k) => [k[0], k[2]])(v(o, l, 0))).top + 0.05;
  const pe = c[end], pf = shift(pe, 0.6), out = arch(half + 1, VAULT + 0.9);
  const yTop = Math.max(pe.y + VAULT + 1.2, g(pe, 0));
  for (let k = 0; k < 7; k++) {
    const [l0, y0] = prof[k], [l1, y1] = prof[k + 1], [m0, z0] = out[k], [m1, z1] = out[k + 1];
    paint.quad(v(pf, l0, pe.y + y0), v(pf, m0, pe.y + z0), v(pf, m1, pe.y + z1), v(pf, l1, pe.y + y1), C.stone);
    paint.quad(v(pf, l0, pe.y + y0), v(pe, l0, pe.y + y0), v(pe, l1, pe.y + y1), v(pf, l1, pe.y + y1), C.stoneDark);
    if (k > 0 && k < 6) paint.quad(v(pf, m0, pe.y + z0), v(pf, m0, yTop), v(pf, m1, yTop), v(pf, m1, pe.y + z1), C.stoneB);
  }
  const back = shift(pe, -7);
  const cols = [-half - 7, -half - 1, 0, half + 1, half + 7];
  for (let k = 0; k < 4; k++) {
    const y = (o, l) => (o === pf && Math.abs(l) < half + 2 ? yTop : g(o, l));
    floor.quad(v(back, cols[k], g(back, cols[k])), v(pf, cols[k], y(pf, cols[k])), v(pf, cols[k + 1], y(pf, cols[k + 1])), v(back, cols[k + 1], g(back, cols[k + 1])), C.grass[k % 3]);
  }
  for (let i = end; i + 1 < c.length; i++) {
    const p = c[i], q = c[i + 1];
    for (const s of [-1, 1]) {
      const e = s * half, f = s * (half + 7);
      const gp = g(p, e), gq = g(q, e);
      const lp = track.wallDist(v(p, e, 0)[0], v(p, e, 0)[2]), lq = track.wallDist(v(q, e, 0)[0], v(q, e, 0)[2]);
      if (lp < -0.5 && lq < -0.5) continue; // qui è già strada
      paint.quad(v(p, e, p.y - 0.3), v(q, e, q.y - 0.3), v(q, e, Math.max(gq, q.y)), v(p, e, Math.max(gp, p.y)), i & 1 ? C.stoneB : C.stone);
      floor.quad(v(p, e, Math.max(gp, p.y)), v(q, e, Math.max(gq, q.y)), v(q, f, g(q, f)), v(p, f, g(p, f)), C.grass[i % 3]);
    }
  }
  const gm = still(new THREE.Mesh(glow.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })));
  return [flatMesh(floor, 1), flatMesh(marks, 3), solidMesh(paint), gm];
}

/** La bocca del tunnel: un Biscione di pietra che spalanca le fauci sul mare. */
function serpentHead(tun, land) {
  const { half, face } = tun;
  const W = half, H = VAULT, y = face.y;
  const g = [], glow = [];
  const roof = Math.max(3, land.at(face.x + tun.dir.x * 11, face.z + tun.dir.z * 11).h) - y; // quota del prato dietro, dal piano del tunnel
  // corpo di roccia attorno all'arco, incastrato nella scogliera
  const wide = W + 11;
  for (const s of [-1, 1]) {
    g.push(box(wide - W - 0.2, roof + 7, 10, C.rock[0], s * (W + (wide - W) / 2 + 0.2), roof / 2 - 3.5, 4.6));
    g.push(part(new THREE.IcosahedronGeometry(6, 0), C.rock[1], { p: [s * (W + 9), roof * 0.2, 1], s: [1, 1.5, 1] }));
    g.push(part(new THREE.IcosahedronGeometry(4.5, 0), C.rock[2], { p: [s * (W + 12), roof * 0.65, 4], s: [1, 1.2, 1.3] }));
  }
  g.push(box(2 * W + 2, Math.max(1, roof - H), 10, C.rock[0], 0, H + Math.max(1, roof - H) / 2, 4.6));
  // cornice a scaglie, denti e labbra: +z entra nel tunnel, quindi il davanti è -z
  const lip = arch(W + 1.1, H + 1);
  for (let k = 0; k < 7; k++) {
    const [ax, ay] = lip[k], [bx, by] = lip[k + 1];
    const len = Math.hypot(bx - ax, by - ay), a = Math.atan2(by - ay, bx - ax);
    g.push(part(new THREE.BoxGeometry(len + 1, 2.2, 4.2), k & 1 ? C.serpent : C.serpentB, { p: [(ax + bx) / 2, (ay + by) / 2, -1.6], r: [0, 0, a] }));
  }
  for (const [x, dy, k] of [[-4.6, 0.2, 1.5], [-2.7, 0.75, 0.9], [-1, 0.95, 0.7], [1, 0.95, 0.7], [2.7, 0.75, 0.9], [4.6, 0.2, 1.5]]) g.push(part(new THREE.ConeGeometry(0.55 * Math.sqrt(k), 1.9 * k, 6), C.white, { p: [x, H + dy - 0.95 * k, -3], r: [Math.PI, 0, 0] }));
  // muso, narici, occhi, corona
  g.push(part(new THREE.SphereGeometry(1, 16, 10), C.serpent, { p: [0, H + 3.6, -1.4], s: [8, 3.6, 6.5] }));
  g.push(part(new THREE.SphereGeometry(1, 14, 8), C.serpentLight, { p: [0, H + 2.4, -5.4], s: [5, 1.7, 3] }));
  for (const s of [-1, 1]) {
    g.push(part(new THREE.SphereGeometry(0.5, 8, 6), C.dark, { p: [s * 1.6, H + 3.1, -8], s: [1, 0.8, 0.6] }));
    g.push(part(new THREE.SphereGeometry(2.1, 14, 10), C.serpentB, { p: [s * 4.9, H + 6, -3.2] }));
    glow.push(part(new THREE.SphereGeometry(1.65, 14, 10), '#ffc62b', { p: [s * 5.1, H + 6.2, -4.1] }));
    glow.push(part(new THREE.SphereGeometry(1, 8, 8), C.dark, { p: [s * 5.2, H + 6.2, -5.5], s: [0.32, 1.15, 0.4] }));
    g.push(part(new THREE.BoxGeometry(4.6, 0.9, 2.4), C.serpentB, { p: [s * 4.9, H + 8, -3.8], r: [0, 0, s * 0.35] }));
    // spire del corpo che spuntano dalla scogliera
    g.push(part(new THREE.TorusGeometry(5.4, 2, 8, 16, Math.PI), s > 0 ? C.serpent : C.serpentB, { p: [s * (W + 8), -1.5, -3], r: [0, s * 0.5, 0] }));
  }
  g.push(part(new THREE.CylinderGeometry(3.4, 3, 1.4, 10), C.gold, { p: [0, H + 7.6, -0.6] }));
  for (let k = 0; k < 8; k++) g.push(part(new THREE.ConeGeometry(0.75, 2.4, 5), C.gold, { p: [Math.cos((k / 8) * 6.283) * 2.9, H + 9.2, -0.6 + Math.sin((k / 8) * 6.283) * 2.9] }));
  const a = face.a;
  return [
    still(new THREE.Mesh(merge(placed(g, face.x, y, face.z, a)), toon())),
    still(new THREE.Mesh(merge(placed(glow, face.x, y, face.z, a)), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))),
  ];
}

/** Scritta su un cartellone, disegnata con il font dei titoli. */
function sign(text, w, h, { bg = C.white, fg = C.dark, band: stripe = true } = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  if (stripe) [C.green, C.white, C.red].forEach((k, i) => { g.fillStyle = k; g.fillRect((c.width * i) / 3, c.height * 0.88, c.width / 3 + 1, c.height * 0.12); });
  let size = c.height * 0.72;
  const font = () => { g.font = `400 ${size}px 'Parkir Liar', 'Lilita One', sans-serif`; };
  font();
  const tw = g.measureText(text).width;
  if (tw > c.width * 0.9) { size *= (c.width * 0.9) / tw; font(); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height * (stripe ? 0.46 : 0.53));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map });
  mat.addEventListener('dispose', () => map.dispose());
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

/** Stoffa che sventola: `wave` dice quanto si muove ogni punto. Un solo materiale per tutte le bandiere. */
function clothMaterial(time) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.t = time;
    sh.vertexShader = `attribute float wave; uniform float t;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y += sin(t * 5. + position.x * .9 + position.z * .7) * wave * .35;
      transformed.x += sin(t * 4. + position.y * 1.3 + position.z * .4) * wave * .3;`);
  };
  return m;
}
class Cloth extends FlatPaint {
  wave = [];
  /** Bandiera: dall'asta in (x, y, z) lungo la direzione `a`. `cols`: strisce verticali. */
  flag(x, y, z, a, w, h, cols) {
    const N = 6;
    for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N;
      const P = (u, dy) => [x + Math.sin(a) * w * u, y + dy, z + Math.cos(a) * w * u];
      this.cloth(P(u0, 0), P(u1, 0), P(u1, h), P(u0, h), cols[Math.floor((i * cols.length) / N)], u0, u1, u1, u0);
    }
  }
  cloth(a, b, c, d, color, wa, wb, wc, wd) { this.quad(a, b, c, d, color); this.wave.push(wa, wb, wc, wa, wc, wd); }
  mesh(mat) { const g = this.geometry(); g.setAttribute('wave', new THREE.Float32BufferAttribute(this.wave, 1)); return still(new THREE.Mesh(g, mat)); }
}
const TRICOLOR = [C.green, C.white, C.red];

/** Tribune con i tifosi, box e podio, arco del traguardo, portali DRS, cartelli e festoni. */
function paddock(track, land, cloth, anim) {
  const solid = [], group = new THREE.Group(), fans = [];
  const rng = makeRng(31);
  const at = (s, lat) => { const p = track.at(s, lat); return p; };
  const wallLat = (s, side) => side * (track.roadHalfAt(s) + track.shoulderAt(s)[side < 0 ? 'l' : 'r']);
  const stand = (s0, s1, side, rows, cover) => {
    const crowd = [[], []];
    fans.push(...crowd);
    for (let s = s0; s < s1; s += 8) {
      const m = Math.min(s + 4, s1);
      for (let r = 0; r < rows; r++) {
        const p = at(m, wallLat(m, side) + side * (3.4 + r * 1.7));
        const y = p.y - 0.3;
        solid.push(box(1.7, 2 + r * 1.15 + 1.5, 8.05, r & 1 ? C.stone : C.stoneB, 0, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(p.a).setPosition(p.x, y + (2 + r * 1.15 - 1.5) / 2, p.z)));
        for (let k = 0; k < 6; k++) if (rng() < 0.86) {
          const q = at(m - 3.4 + k * 1.35 + rng() * 0.4, wallLat(m, side) + side * (3.4 + r * 1.7));
          crowd[rng() < 0.5 ? 0 : 1].push([q.x, y + 2 + r * 1.15, q.z, q.a, rng()]);
        }
      }
      if (cover) {
        const t = at(m, wallLat(m, side) + side * (3 + rows * 0.95)), h = 2 + rows * 1.15 + 4.6;
        const M = new THREE.Matrix4().makeRotationY(t.a).setPosition(t.x, t.y, t.z);
        solid.push(box(rows * 1.9 + 2, 0.4, 8.05, ((s - s0) / 8) & 1 ? C.red : C.white, 0, h, 0, [0, 0, side * -0.09]).applyMatrix4(M));
        const b = at(m, wallLat(m, side) + side * (4.2 + rows * 1.7));
        solid.push(box(0.5, h + 1, 0.5, C.stoneDark, b.x, b.y + h / 2, b.z));
        if (((s - s0) / 8) % 2 === 0) cloth.flag(t.x, t.y + h + 1, t.z, 0.6, 3.4, 2, rng() < 0.6 ? TRICOLOR : [C.red, C.red, C.gold]);
      }
    }
  };
  stand(-104, 112, 1, 7, true);           // tribuna centrale
  stand(452, 486, 1, 5, false);           // Roggia
  stand(1012, 1024, -1, 5, false);        // Ascari
  stand(1404, 1500, -1, 6, true);         // Parabolica

  // box sul lato mare, con il podio che si sporge sulla pista
  for (let s = -70; s < 58; s += 8) {
    const p = at(s, wallLat(s, -1) - 7), M = new THREE.Matrix4().makeRotationY(p.a).setPosition(p.x, p.y, p.z);
    const k = Math.round((s + 70) / 8);
    solid.push(...[
      box(9, 6, 8.05, C.stone, 0, 2.6, 0), box(9.8, 0.6, 8.05, C.white, 0, 5.8, 0), box(6, 3, 8.05, C.stoneB, 1.4, 7.4, 0),
      box(0.3, 3.4, 5.6, [C.red, C.green, '#2f8bff', C.gold][k % 4], -4.55, 1.7, 0), box(0.3, 1.5, 7, '#7fc4e8', -1.7, 7.5, 0),
    ].map((b) => b.applyMatrix4(M)));
  }
  const pod = at(16, wallLat(16, -1) - 1);
  const Mp = new THREE.Matrix4().makeRotationY(pod.a).setPosition(pod.x, pod.y, pod.z);
  solid.push(...[
    part(new THREE.CylinderGeometry(5.2, 4.4, 0.9, 24), C.white, { p: [-2, 8.6, 0] }), part(new THREE.TorusGeometry(5, 0.2, 6, 28), C.red, { p: [-2, 9.9, 0], r: [Math.PI / 2, 0, 0] }),
    part(new THREE.CylinderGeometry(1.1, 1.6, 9, 10), C.stoneB, { p: [1.2, 4, 0] }),
    box(1.8, 2, 1.8, C.gold, -1.4, 10, 0), box(1.8, 1.4, 1.8, '#d5d9e6', -1.4, 9.7, 1.8), box(1.8, 1, 1.8, '#d08a4a', -1.4, 9.5, -1.8),
    part(new THREE.CylinderGeometry(0.75, 0.35, 1.2, 10), C.gold, { p: [-1.4, 12, 0] }), part(new THREE.CylinderGeometry(0.2, 0.55, 0.8, 8), C.gold, { p: [-1.4, 11.2, 0] }),
  ].map((b) => b.applyMatrix4(Mp)));

  // arco del traguardo
  const gate = (s, w, h, name, opts, legs) => {
    const p = at(s, 0), M = new THREE.Matrix4().makeRotationY(p.a).setPosition(p.x, p.y, p.z);
    const parts = [];
    for (const x of [-w, w]) for (let k = 0; k < 3; k++) parts.push(box(1.4, h / 3, 1.4, legs[k], x, (h * (k + 0.5)) / 3, 0));
    parts.push(box(2 * w + 1.4, 3.4, 1, C.dark, 0, h + 0.6, 0));
    solid.push(...parts.map((b) => b.applyMatrix4(M)));
    const b = sign(name, 2 * w - 1, 2.8, opts);
    b.applyMatrix4(new THREE.Matrix4().makeRotationY(p.a + Math.PI).setPosition(p.x - Math.sin(p.a) * 0.56, p.y + h + 0.6, p.z - Math.cos(p.a) * 0.56));
    group.add(b);
  };
  gate(0, 17.2, 9.5, 'Gran Premio Isola di Monza', {}, [C.red, C.white, C.green]);
  for (const pad of [34, 1196]) gate(pad - 6, track.roadHalfAt(pad) + (pad > 1000 ? 2 : 5), 7, 'DRS', { bg: '#143c2b', fg: '#7dffb0', band: false }, [C.dark, C.dark, C.green]);

  // cartelli coi nomi delle curve, girati verso chi arriva
  const board = (s, lat, text, w = 9, h = 2.6, opts = {}) => {
    const p = at(s, lat), gy = Math.max(land.at(p.x, p.z).h, p.y - 1);
    const a = p.a;
    const M = new THREE.Matrix4().makeRotationY(a).setPosition(p.x, gy, p.z);
    solid.push(...[box(0.35, 4.6, 0.35, C.woodDark, -w * 0.36, 1.8, 0.2), box(0.35, 4.6, 0.35, C.woodDark, w * 0.36, 1.8, 0.2), box(w + 0.4, h + 0.4, 0.25, C.dark, 0, 3.6 + h / 2, 0.16)].map((b) => b.applyMatrix4(M)));
    const b = sign(text, w, h, opts);
    b.applyMatrix4(new THREE.Matrix4().makeRotationY(a + Math.PI).setPosition(p.x, gy + 3.6 + h / 2, p.z));
    group.add(b);
  };
  const side = (s, sd, d = 3) => wallLat(s, sd) + sd * d;
  board(272, side(272, -1, 2.5), 'Curva Grande', 10);
  board(470, side(470, -1), 'Roggia');
  board(610, side(610, -1), 'Lesmo');
  board(1000, side(1000, 1), 'Ascari');
  board(1140, side(1140, 1), 'Porto', 7);
  board(1346, side(1346, -1), 'Parabolica', 10);
  board(136, side(136, 1, 4), 'Vietato tuffarsi', 11, 2.8, { bg: C.gold, band: false });
  for (const [s, t] of [[104, '100'], [122, '50']]) board(s, side(s, -1, 2), t, 3.2, 2.2, { band: false });

  // pannelli a freccia all'esterno delle curve strette
  const arrows = new FlatPaint();
  for (const [s, sd, turn] of [[206, 1, -1], [500, 1, -1], [548, -1, 1], [636, -1, 1], [652, -1, 1], [744, -1, 1], [758, -1, 1], [1032, 1, -1], [1080, -1, 1], [1134, 1, -1]]) {
    for (let k = -1; k <= 1; k++) {
      const p = at(s + k * 5, side(s + k * 5, sd, 1.6)), b = Math.atan2(at(s - 26, 0).x - p.x, at(s - 26, 0).z - p.z);
      const ux = Math.cos(b), uz = -Math.sin(b); // destra di chi guarda il pannello
      const Q = (l, y) => [p.x - ux * l * turn, p.y + 2.6 + y, p.z - uz * l * turn], R = (l, y) => { const q = Q(l, y); return [q[0] + Math.sin(b) * 0.08, q[1], q[2] + Math.cos(b) * 0.08]; };
      arrows.quad(Q(-1.9, -1.3), Q(1.9, -1.3), Q(1.9, 1.3), Q(-1.9, 1.3), C.red);
      arrows.quad(R(-1.1, 1), R(-0.1, 1), R(1, 0), R(0, 0), C.white);
      arrows.quad(R(0, 0), R(1, 0), R(-0.1, -1), R(-1.1, -1), C.white);
    }
  }
  group.add(flatMesh(arrows, 1));

  // festoni di bandierine sul rettilineo
  for (const s of [-60, 62, 84]) {
    const L = track.at(s, -16), R = track.at(s, 16);
    for (const [q, sd] of [[L, -1], [R, 1]]) solid.push(box(0.3, 11, 0.3, C.stoneDark, q.x, q.y + 5, q.z + sd * 0));
    for (let k = 0; k < 24; k++) {
      const P = (u) => [L.x + (R.x - L.x) * u, L.y + 10.4 - 2.4 * (1 - (2 * u - 1) ** 2), L.z + (R.z - L.z) * u];
      const a = P(k / 24), b = P((k + 0.8) / 24), m = P((k + 0.4) / 24);
      cloth.cloth(a, b, [m[0], m[1] - 1.1, m[2]], [m[0], m[1] - 1.1, m[2]], TRICOLOR[k % 3], 0, 0, 0.5, 0.5);
    }
  }
  // bandieroni dei tifosi in Parabolica e alla prima variante
  for (const [s, sd, cols] of [[1440, -1, TRICOLOR], [1476, -1, [C.red, C.red]], [1520, -1, TRICOLOR], [118, 1, [C.red, C.red]], [600, -1, TRICOLOR], [1040, 1, TRICOLOR]]) {
    const p = at(s, side(s, sd, 4));
    solid.push(part(new THREE.CylinderGeometry(0.14, 0.2, 13, 6), C.stoneDark, { p: [p.x, p.y + 6, p.z] }));
    cloth.flag(p.x, p.y + 8, p.z, p.a + Math.PI, 7, 4.4, cols);
  }
  group.add(still(new THREE.Mesh(merge(solid), toon())));

  // i tifosi saltano a gruppi: due mesh per tribuna che vanno su e giù
  const body = merge([part(new THREE.CylinderGeometry(0.24, 0.42, 1, 5, 1, true), '#ffffff', { p: [0, 0.45, 0] }), part(new THREE.IcosahedronGeometry(0.33, 0), '#f2b98c', { p: [0, 1.15, 0] })]);
  const shirts = [C.red, C.red, C.red, C.gold, C.white, '#2f8bff', C.green].map((c) => new THREE.Color(c));
  const crowd = fans.map((list) => {
    const m = new THREE.InstancedMesh(body, toon(), list.length);
    list.forEach(([x, y, z, a, r], i) => {
      m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(a + r).setPosition(x, y, z));
      m.setColorAt(i, shirts[Math.floor(r * shirts.length)]);
    });
    group.add(m);
    return m;
  });
  anim.push((t) => crowd.forEach((m, i) => { m.position.y = Math.max(0, Math.sin(t * (5.2 + (i % 3) * 0.7) + i * 2.1)) * 0.5; }));
  return group;
}

/** La vecchia sopraelevata: un anello di cemento in rovina che scavalca il Serraglio. */
function oldBanking(track, land) {
  const paint = new FlatPaint(), pillars = [];
  const o = track.at(968, 0), R = 150, y = o.y + 8.6;
  // l'arco taglia la strada ad angolo retto
  const a0 = o.a + Math.PI / 2, cx = o.x + Math.sin(o.a) * R, cz = o.z + Math.cos(o.a) * R;
  const P = (u, r, h) => { const b = u / R; return [cx - Math.sin(o.a + b) * (R + r), h, cz - Math.cos(o.a + b) * (R + r)]; };
  void a0;
  const prof = [[-5, 0], [-1, 0.6], [2.5, 2.2], [5, 4.6]];
  const from = -58, to = 62;
  for (let u = from; u < to; u += 3) {
    const alt = Math.round((u - from) / 3) & 1;
    for (let k = 0; k < 3; k++) {
      const [r0, h0] = prof[k], [r1, h1] = prof[k + 1];
      paint.quad(P(u, r0, y + h0), P(u + 3, r0, y + h0), P(u + 3, r1, y + h1), P(u, r1, y + h1), C.concrete[alt]);
      paint.quad(P(u, r0, y + h0 - 0.9), P(u + 3, r0, y + h0 - 0.9), P(u + 3, r1, y + h1 - 0.9), P(u, r1, y + h1 - 0.9), C.stoneDark);
    }
    paint.quad(P(u, -5, y - 0.9), P(u + 3, -5, y - 0.9), P(u + 3, -5, y), P(u, -5, y), alt ? C.red : C.white);
    paint.quad(P(u, 5, y + 3.7), P(u + 3, 5, y + 3.7), P(u + 3, 5, y + 5.6), P(u, 5, y + 5.6), alt ? C.white : C.stone);
  }
  for (let u = from + 2; u < to; u += 9) {
    for (const [r, h] of [[-3.6, 0], [3.6, 2.8]]) {
      const q = P(u, r, 0);
      if (track.wallDist(q[0], q[2]) < 1.4) continue;
      const gy = land.at(q[0], q[2]).h - 1, hh = y + h - 0.6 - gy;
      pillars.push(box(1.5, hh, 1.5, C.concrete[1], q[0], gy + hh / 2, q[2], [0, o.a, 0]));
    }
  }
  return [solidMesh(paint), new THREE.Mesh(merge(pillars), toon())];
}

/** Il pontile su palafitte e il porto: moli, barche, yacht. */
function harbor(track, anim) {
  const solid = [];
  for (let s = PIER.from; s < PIER.to; s += 7) {
    if (track.inJumpGap(s)) continue;
    for (const l of [-9, 0, 9]) { const p = track.at(s, l); solid.push(part(new THREE.CylinderGeometry(0.55, 0.65, 16, 7), C.woodDark, { p: [p.x, -8.6, p.z] })); }
    const p = track.at(s, 0);
    solid.push(box(21, 0.7, 0.9, C.woodDark, p.x, p.y - 1.3, p.z, [0, p.a, 0]));
  }
  for (const s of [track.jumpGaps[0].from - 1, track.jumpGaps[0].to + 1]) for (const l of [-12, 12]) {
    const p = track.at(s, l);
    solid.push(box(1.6, 20, 1.6, C.white, p.x, 0, p.z), box(2, 1.2, 2, C.red, p.x, 10.4, p.z), part(new THREE.SphereGeometry(0.8, 10, 8), C.gold, { p: [p.x, 11.7, p.z] }));
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(merge(solid), toon()));
  const boat = (hull, trim, sail) => {
    const g = [
      part(new THREE.CylinderGeometry(2.1, 1.3, 9, 8, 1), hull, { r: [Math.PI / 2, 0, 0], s: [1, 0.62, 1] }), part(new THREE.ConeGeometry(1.3, 3.4, 8), hull, { p: [0, 0, -6.1], r: [-Math.PI / 2, 0, 0], s: [1, 0.62, 1] }),
      box(3.6, 0.3, 8.6, C.wood, 0, 0.95, 0),
    ];
    if (sail) g.push(part(new THREE.CylinderGeometry(0.12, 0.16, 12, 6), C.woodDark, { p: [0, 6.5, -0.6] }), part(new THREE.ConeGeometry(3.4, 9.6, 3), trim, { p: [0, 6.6, 1.3], s: [0.06, 1, 1] }));
    else g.push(box(2.6, 1.7, 4, C.white, 0, 1.9, 0.6), box(2.7, 0.7, 2.4, '#7fc4e8', 0, 2.1, -0.6), box(2.2, 0.9, 2.2, trim, 0, 3.1, 0.9));
    return merge(g);
  };
  const kinds = [boat(C.white, C.red, true), boat(C.white, '#2f8bff', false), boat(C.red, C.white, true), boat('#2f8bff', C.gold, false)];
  const spots = [[-76, 78, 1.2, 1], [-84, 98, 1.5, 3], [-78, 122, 1.9, 0], [-64, 134, 2.4, 1], [2, 74, 0.6, 2], [24, 104, 2.6, 0], [10, 138, 1.1, 1], [46, 70, 0.2, 0], [64, 150, 2, 2], [-230, -60, 0.4, 0], [-262, 60, 2.8, 2], [-214, 150, 1.4, 0], [-176, -262, 0.9, 2], [-196, -196, 2.2, 1], [60, -470, 1.8, 0], [320, -250, 0.7, 2], [170, 0, 1.6, 0], [130, 90, 2.9, 1]];
  const boats = spots.map(([x, z, a, k], i) => {
    const m = new THREE.Mesh(kinds[k], toon());
    m.position.set(x, track.seaY + 1, z);
    m.rotation.y = a;
    m.scale.setScalar(k & 1 ? 1.25 : 1.5);
    m.userData.i = i;
    group.add(m);
    return m;
  });
  // il traghetto che attraversa il varco del pontile proprio dove si salta
  const g0 = track.at(1246.5, 0), ferry = new THREE.Mesh(kinds[3], toon());
  ferry.scale.setScalar(1.35);
  group.add(ferry);
  anim.push((t) => {
    for (const b of boats) { b.position.y = track.seaY + 1 + Math.sin(t * 1.2 + b.userData.i) * 0.22; b.rotation.z = Math.sin(t * 0.9 + b.userData.i * 1.7) * 0.05; }
    const u = Math.sin(t * 0.22) * 34, dir = Math.cos(t * 0.22) >= 0 ? 1 : -1;
    ferry.position.set(g0.x - Math.cos(g0.a) * u, track.seaY + 1.1, g0.z + Math.sin(g0.a) * u);
    ferry.rotation.y = g0.a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  });
  return group;
}

/** Cose in cielo e all'orizzonte: Frecce Tricolori, dirigibile, mongolfiere, faro, isole. */
function skyline(track, land, anim) {
  const group = new THREE.Group();
  // le Frecce girano attorno all'isola lasciando tre scie: basta ruotare tutto attorno al centro
  const jets = new THREE.Group(), R = 330, plane = merge([
    part(new THREE.ConeGeometry(0.9, 8, 8), '#2456c9', { r: [Math.PI / 2, 0, 0] }), box(8, 0.25, 2.4, '#2456c9', 0, 0, -1), box(3.2, 0.25, 1.4, C.white, 0, 0, -3.4), box(0.25, 2, 1.8, C.red, 0, 1, -3.2),
  ]);
  const smoke = [], tint = [];
  [[0, 0, C.white], [-11, -9, C.green], [11, -9, C.red], [-22, -18, C.green], [22, -18, C.red]].forEach(([dr, back, color]) => {
    const r = R + dr, m = new THREE.Mesh(plane, toon());
    const at = (s) => [Math.sin(s / R) * r, 0, Math.cos(s / R) * r];
    m.position.set(...at(back));
    m.rotation.y = back / R + Math.PI / 2;
    jets.add(m);
    const c = new THREE.Color(color), N = 26, L = 330;
    for (let i = 0; i < N; i++) {
      const s0 = back - 5 - (L * i) / N, s1 = back - 5 - (L * (i + 1)) / N, w0 = 1.6 + i * 0.16, w1 = 1.76 + i * 0.16, a0 = 0.85 * (1 - i / N), a1 = 0.85 * (1 - (i + 1) / N);
      const p = at(s0), q = at(s1), e = (o, w) => [[o[0] * (1 - w / r), -w * 0.6, o[2] * (1 - w / r)], [o[0] * (1 + w / r), w * 0.6, o[2] * (1 + w / r)]];
      const [a, b] = e(p, w0), [d, f] = e(q, w1);
      for (const [v, al] of [[a, a0], [b, a0], [f, a1], [a, a0], [f, a1], [d, a1]]) { smoke.push(...v); tint.push(c.r, c.g, c.b, al); }
    }
  });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(smoke, 3));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(tint, 4));
  jets.add(still(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }))));
  jets.position.set(20, 95, -90);
  jets.rotation.z = 0.06;
  group.add(jets);

  const ship = new THREE.Group();
  ship.add(new THREE.Mesh(merge([
    part(new THREE.SphereGeometry(1, 20, 12), C.white, { s: [7, 7, 20] }), part(new THREE.SphereGeometry(1, 16, 8, 0, 6.3, 0, 0.7), C.red, { s: [7.1, 7.1, 20.2], r: [Math.PI / 2, 0, 0] }),
    box(2.6, 2, 7, C.dark, 0, -7.6, 0), box(0.4, 9, 5, C.green, 0, 3, -18), box(9, 0.4, 5, C.red, 0, 0, -18),
  ]), toon()));
  for (const s of [-1, 1]) { const b = sign('Isola di Monza', 20, 4.4, { band: false }); b.position.set(s * 7.15, 0.4, 0); b.rotation.y = (s * Math.PI) / 2; ship.add(b); }
  group.add(ship);

  const balloon = (a, b) => merge([
    ...Array.from({ length: 10 }, (_, i) => part(new THREE.SphereGeometry(6, 3, 10, (i / 10) * 6.2832, 0.6284), i & 1 ? a : b, { s: [1, 1.12, 1] })),
    part(new THREE.CylinderGeometry(2.9, 1.1, 3.4, 10, 1, true), a, { p: [0, -6.8, 0] }), box(1.8, 1.5, 1.8, C.wood, 0, -10.6, 0),
  ]);
  const kinds = [balloon(C.red, C.white), balloon(C.gold, C.red), balloon(C.green, C.white)];
  const balloons = [[-20, 46, 10], [70, 58, -160], [150, 50, -330], [-190, 40, -210], [95, 44, 60], [-100, 62, 330], [250, 60, -60]].map(([x, y, z], i) => {
    const m = new THREE.Mesh(kinds[i % 3], toon({ side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    group.add(m);
    return [m, y];
  });

  // faro a scacchi sul belvedere
  const f = track.at(446, -24), gy = land.at(f.x, f.z).h, tower = [];
  for (let k = 0; k < 6; k++) tower.push(part(new THREE.CylinderGeometry(2.5 - k * 0.2, 2.7 - k * 0.2, 3.6, 14), k & 1 ? C.red : C.white, { p: [f.x, gy + 1 + k * 3.6, f.z] }));
  tower.push(part(new THREE.CylinderGeometry(2.4, 2.4, 0.5, 14), C.dark, { p: [f.x, gy + 21, f.z] }), part(new THREE.ConeGeometry(2.1, 2.2, 14), C.red, { p: [f.x, gy + 25, f.z] }));
  group.add(new THREE.Mesh(merge(tower), toon()));
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.6, 10), new THREE.MeshBasicMaterial({ color: '#fff3b0', fog: false }));
  lamp.position.set(f.x, gy + 22.6, f.z);
  const beams = new THREE.Group();
  // il fascio svanisce verso il fondo: opacità per vertice
  const cone = new THREE.ConeGeometry(5, 60, 10, 1, true).translate(0, -30, 0).rotateZ(Math.PI / 2), cp = cone.attributes.position;
  cone.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: cp.count }, (_, i) => [1, 0.87, 0.45, 0.4 * (1 - Math.abs(cp.getX(i)) / 60)]).flat(), 4));
  for (const s of [0, Math.PI]) {
    const b = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    b.rotation.y = s;
    beams.add(b);
  }
  beams.position.copy(lamp.position);
  group.add(lamp, beams);

  // isolotti e faraglioni all'orizzonte
  const rng = makeRng(9), rocks = [];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * 6.283 + rng() * 0.3, d = 480 + rng() * 280, w = 26 + rng() * 60, h = 14 + rng() * 46;
    if (Math.sin(a) * SUN.x + Math.cos(a) * SUN.z > 0.93) continue; // il sole resta libero
    const x = 30 + Math.sin(a) * d, z = -80 + Math.cos(a) * d;
    rocks.push(part(new THREE.CylinderGeometry(w * 0.55, w, h, 7), i & 1 ? '#b9767a' : '#c98577', { p: [x, track.seaY + h / 2 - 2, z], r: [0, rng() * 6, 0] }));
    rocks.push(part(new THREE.CylinderGeometry(w * 0.42, w * 0.6, h * 0.16, 7), '#8fa565', { p: [x, track.seaY + h * 1.05 - 2, z], r: [0, rng() * 6, 0] }));
  }
  for (const [x, z, h] of [[-168, -232, 22], [-186, -214, 14], [-152, -262, 11], [-196, 6, 12]]) rocks.push(part(new THREE.ConeGeometry(h * 0.5, h * 1.5, 6), C.rock[h % 3 | 0], { p: [x, track.seaY + h * 0.5, z] }));
  group.add(still(new THREE.Mesh(merge(rocks), toon())));

  anim.push((t) => {
    jets.rotation.y = t * 0.16;
    ship.position.set(20 + Math.sin(t * 0.03 + 2) * 170, 74 + Math.sin(t * 0.4) * 1.5, -90 + Math.cos(t * 0.03 + 2) * 230);
    ship.rotation.y = t * 0.03 + 2 + Math.PI / 2;
    balloons.forEach(([m, y], i) => { m.position.y = y + Math.sin(t * 0.5 + i * 1.9) * 2; m.rotation.y = t * 0.08 + i; });
    beams.rotation.y = t * 0.9;
  });
  return group;
}

/** Pini marittimi, cipressi, palme, borgo e il trofeo gigante in mezzo alla Parabolica. */
function greenery(track, land) {
  const rng = makeRng(77), g = track.grid, group = new THREE.Group();
  const pine = merge([
    part(new THREE.CylinderGeometry(0.28, 0.5, 6.4, 6), '#8a5638', { p: [0, 3.2, 0] }),
    part(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 5), '#8a5638', { p: [0.9, 6, 0], r: [0, 0, -0.7] }),
    part(new THREE.IcosahedronGeometry(1, 1), '#2f8a5a', { p: [0, 7.6, 0], s: [3.9, 1.25, 3.7] }),
    part(new THREE.IcosahedronGeometry(1, 1), '#46a868', { p: [0.4, 8.4, 0.2], s: [2.7, 0.95, 2.5] }),
  ]);
  const cypress = merge([
    part(new THREE.CylinderGeometry(0.2, 0.3, 1.4, 5), '#7a4a34', { p: [0, 0.6, 0] }),
    part(new THREE.SphereGeometry(1, 7, 8), '#24735a', { p: [0, 5, 0], s: [1.05, 4.4, 1.05] }),
  ]);
  const leaf = (a, tilt) => part(new THREE.ConeGeometry(0.6, 4, 4), a % 2 ? '#3fae62' : '#2f9a58', { r: [Math.PI / 2, 0, 0], s: [1, 0.25, 1], p: [0, 0, 2] }).applyMatrix4(new THREE.Matrix4().makeRotationX(tilt)).applyMatrix4(new THREE.Matrix4().makeRotationY(a * 0.9)).translate(0.7, 7.2, 0);
  const palm = merge([part(new THREE.CylinderGeometry(0.22, 0.4, 7.4, 6), '#b07a4e', { p: [0.3, 3.6, 0], r: [0, 0, -0.1] }), ...Array.from({ length: 7 }, (_, i) => leaf(i, 0.45))]);
  const rock = merge([part(new THREE.IcosahedronGeometry(1.5, 0), C.rock[0], { p: [0, 0.6, 0], s: [1, 0.8, 1.1] }), part(new THREE.IcosahedronGeometry(0.8, 0), C.rock[1], { p: [1.4, 0.3, 0.5] })]);
  const spots = { pine: [], cypress: [], palm: [], rock: [] };
  const village = [[-86, -28], [-74, 2], [-96, 22]];
  const free = (x, z, q) => q.d > 7 && q.wd > 5 && !(q.inside && z > -110 && x < -50 && (q.s < 160 || q.s > 1500) && q.wd < 19)
    && track.locateCut(x, z).dist > (track.locateCut(x, z).t > 0.55 ? 13 : 3) && !(q.s > 925 && q.s < 1010 && q.wd < 26)
    && !((q.s > 1395 && q.s < 1512) || q.s > 1580 || q.s < 70 ? !q.inside && q.wd < 20 : false)
    && village.every(([a, b]) => Math.hypot(a - x, b - z) > 17) && Math.hypot(x + 96, z - 206) > 15;
  for (let i = 0; i < 5200 && spots.pine.length < 210; i++) {
    const x = g.x0 - 20 + rng() * (g.w * g.cell + 40), z = g.z0 - 20 + rng() * (g.h * g.cell + 40);
    const q = land.at(x, z);
    if (!free(x, z, q)) continue;
    const wood = z < -190 && x > 40; // il bosco di Lesmo
    if (!wood && rng() < 0.45) continue;
    const kind = q.beach || (z > 40 && rng() < 0.5) ? 'palm' : rng() < (wood ? 0.86 : 0.55) ? 'pine' : rng() < 0.7 ? 'cypress' : 'rock';
    spots[kind].push([x, q.h - 0.2, z, 0.8 + rng() * 0.7, rng() * 6.3]);
  }
  // a zone, così quelle alle spalle non si disegnano
  const zone = (p) => (p[2] < -270 ? 0 : p[2] < -150 ? 1 : p[2] < 40 ? 2 : 3);
  for (const [kind, geo] of Object.entries({ pine, cypress, palm, rock })) for (let k = 0; k < 4; k++) {
    const list = spots[kind].filter((p) => zone(p) === k);
    if (!list.length) continue;
    const m = new THREE.InstancedMesh(geo, toon(), list.length);
    list.forEach(([x, y, z, s, a], i) => m.setMatrixAt(i, new THREE.Matrix4().makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z)));
    group.add(m);
  }
  // il borgo tra i due rettilinei: case color pastello, un campanile
  const solid = [], tints = ['#ffb98a', '#ffd38a', '#ff9f8f', '#fff1dc', '#f7c1a0'];
  for (const [cx, cz] of village) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 6.283 + rng(), x = cx + Math.cos(a) * 9.5, z = cz + Math.sin(a) * 9.5, h = 5 + rng() * 5, w = 5 + rng() * 2;
      if (track.wallDist(x, z) < 8) continue;
      const y = land.at(x, z).h;
      solid.push(...placed([box(w, h + 1, w, tints[k % 5], 0, h / 2 - 0.5, 0), part(new THREE.ConeGeometry(w * 0.82, 2.4, 4), '#c9583f', { p: [0, h + 1.2, 0], r: [0, Math.PI / 4, 0] }),
        ...[-1, 1].flatMap((s) => [box(0.9, 1.3, w + 0.1, '#6b8fa8', s * w * 0.24, h * 0.62, 0), box(w + 0.1, 1.3, 0.9, '#6b8fa8', 0, h * 0.62, s * w * 0.24)])], x, y, z, a));
    }
  }
  const by = land.at(-74, 2).h;
  solid.push(box(4, 20, 4, C.stone, -74, by + 9, 2), box(4.8, 0.8, 4.8, C.white, -74, by + 19, 2), box(3.2, 3.4, 3.2, C.stoneB, -74, by + 21, 2), part(new THREE.ConeGeometry(3, 4.6, 4), '#c9583f', { p: [-74, by + 25, 2], r: [0, Math.PI / 4, 0] }));
  const ty = land.at(-96, 206).h;
  solid.push(...placed([
    part(new THREE.CylinderGeometry(5.4, 6.4, 2.6, 8), C.stone, { p: [0, 1, 0] }), part(new THREE.CylinderGeometry(0.9, 3.4, 5, 12), C.gold, { p: [0, 4.6, 0] }),
    part(new THREE.CylinderGeometry(5, 1.6, 8, 16), C.gold, { p: [0, 11, 0] }), part(new THREE.CylinderGeometry(5.3, 5.3, 0.8, 16), '#ffe07a', { p: [0, 15.2, 0] }),
    ...[-1, 1].map((s) => part(new THREE.TorusGeometry(2.8, 0.55, 8, 16, Math.PI), '#ffe07a', { p: [s * 4.2, 11.6, 0], r: [0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2] })),
  ], -96, ty, 206, 0.4));
  group.add(new THREE.Mesh(merge(solid), toon()));
  return group;
}

/** Rampe: il cordolo giallo dell'Ascari e il trampolino del porto. */
function ramps(track) {
  const solid = [];
  for (const r of track.ramps) solid.push(...rampParts(track, r, r.launch ? { color: '#ff8a1f', accent: C.gold, stripes: 9 } : { color: C.gold, accent: C.red, stripes: 3 }));
  return new THREE.Mesh(merge(solid), toon({ side: THREE.DoubleSide }));
}

export function buildMonzaView(track) {
  const group = new THREE.Group();
  const tun = tunnelParts(track);
  const land = makeLand(track, tun);
  // il tetto finisce dove sopra la volta non c'è più terreno
  tun.end = tun.c.findLastIndex((p) => p.y < land.at(p.x, p.z).top - VAULT - 0.8);
  const time = { value: 0 }, anim = [], cloth = new Cloth();
  const water = sea(track, land);
  group.add(
    terrain(track, land, tun), water, ...roads(track), infieldGrass(track), ...guardrails(track),
    ...tunnel(track, land, tun), ...serpentHead(tun, land), paddock(track, land, cloth, anim), ...oldBanking(track, land),
    harbor(track, anim), skyline(track, land, anim), greenery(track, land), ramps(track), boostPads(track), sunsetSky(),
  );
  group.add(cloth.mesh(clothMaterial(time)));
  const run = () => { water.material.uniforms.t.value = time.value; for (const f of anim) f(time.value); };
  time.value = 20;
  run();
  group.userData.update = (step) => { if (step) { time.value += step; run(); } };
  return group;
}
