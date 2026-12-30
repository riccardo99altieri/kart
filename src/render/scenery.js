import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';

// Attrezzi comuni per le ambientazioni: cieli, nuvole, pubblico, bandiere, fumo, neve, acqua, stormi.
// Quello che si muove lo fa quasi sempre nella scheda grafica: basta far avanzare `time.value`.

export const TAU = Math.PI * 2;
export const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const ease = (t) => { const u = clamp01(t); return u * u * (3 - 2 * u); };

export const still = (m) => { m.frustumCulled = false; return m; };
const flatMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -rank, polygonOffsetUnits: -rank * 6,
});
export const flatMesh = (paint, rank) => still(new THREE.Mesh(paint.geometry(), flatMat(rank)));
export const solidMesh = (paint) => still(new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide })));
export const toonMesh = (parts, opts) => new THREE.Mesh(merge(parts), toon(opts));
/** Cose che fanno luce propria: non prendono ombre. */
export const glowMesh = (parts, opts = {}) => new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true, ...opts }));
export const additive = (opts) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...opts });

export const box = (w, h, d, color, x = 0, y = 0, z = 0, r = [0, 0, 0]) => part(new THREE.BoxGeometry(w, h, d), color, { p: [x, y, z], r });
export const cyl = (r0, r1, h, color, x = 0, y = 0, z = 0, seg = 10, r = [0, 0, 0]) => part(new THREE.CylinderGeometry(r0, r1, h, seg), color, { p: [x, y, z], r });
export const cone = (r, h, color, x = 0, y = 0, z = 0, seg = 8, rot = [0, 0, 0]) => part(new THREE.ConeGeometry(r, h, seg), color, { p: [x, y, z], r: rot });
export const ball = (r, color, x = 0, y = 0, z = 0, s = [1, 1, 1], seg = 8) => part(new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.7))), color, { p: [x, y, z], s });
export const ico = (r, color, x = 0, y = 0, z = 0, s = [1, 1, 1], d = 1) => part(new THREE.IcosahedronGeometry(r, d), color, { p: [x, y, z], s });

/** Sposta e gira dei pezzi già colorati. */
export function placed(parts, x, y, z, a = 0, k = 1) {
  const m = new THREE.Matrix4().makeRotationY(a).scale(new THREE.Vector3(k, k, k)).setPosition(x, y, z);
  return parts.map((g) => g.clone().applyMatrix4(m));
}
/** Trave squadrata tra due punti. */
export function beam(a, b, w, color) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len)));
  return part(new THREE.BoxGeometry(w, len, w), color, { p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r: [e.x, e.y, e.z] });
}

/** Punto fuori dal guardrail: `d` metri oltre il muro, dal lato `side`. `face` guarda verso la pista. */
export function outside(track, s, side, d) {
  const sh = track.shoulderAt(s);
  const p = track.at(s, side * (track.roadHalfAt(s) + sh[side < 0 ? 'l' : 'r'] + d));
  return { ...p, face: p.a + (side * Math.PI) / 2 };
}
/** Traiettoria ideale (larga prima, dentro alla curva): lo scostamento laterale in ogni punto. */
export function racingLine(track, max = 5, gain = 190) {
  const { pts, n } = track, W = 14;
  return pts.map((_, i) => {
    let a = 0;
    for (let k = -W; k <= W; k++) {
      const c = pts[track.open ? Math.min(n - 1, Math.max(0, i + k)) : (i + k + n) % n].k;
      if (Math.abs(c) < 0.3) a += c; // il punto dove il giro si richiude può avere una curvatura fasulla
    }
    return Math.max(-max, Math.min(max, (a / (2 * W + 1)) * gain));
  });
}

// --- cielo ------------------------------------------------------------------

const SKY = { fog: false, depthWrite: false, depthTest: false };

/** Cupola sfumata: `stops` = [[altezza da -1 a 1, colore]], `sun` = { dir, color, pow, mix }. */
export function skyDome(stops, { R = 900, sun } = {}) {
  const g = new THREE.Group();
  g.name = 'sky';
  const geo = new THREE.SphereGeometry(R, 40, 28), p = geo.attributes.position, col = [];
  const S = stops.map(([h, c]) => [h, new THREE.Color(c)]), c = new THREE.Color(), warm = sun && new THREE.Color(sun.color), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let k = 0;
    while (k < S.length - 2 && v.y > S[k + 1][0]) k++;
    c.lerpColors(S[k][1], S[k + 1][1], clamp01((v.y - S[k][0]) / (S[k + 1][0] - S[k][0])));
    if (sun) c.lerp(warm, Math.max(0, v.dot(sun.dir)) ** (sun.pow ?? 9) * (sun.mix ?? 0.7));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  skyAdd(g, geo, { vertexColors: true, side: THREE.BackSide }, -40);
  return g;
}
/** Aggiunge qualcosa al cielo, disegnato prima di tutto il resto nell'ordine dato (da -39 in su). */
export function skyAdd(sky, geo, opts, order) {
  const m = still(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, ...SKY, ...opts })));
  m.renderOrder = order;
  sky.add(m);
  return m;
}
/** Sole o luna: dischi uno sull'altro [[raggio, colore, opacità]], in direzione `dir`. */
export function skyDiscs(sky, dir, discs, R = 800, order = -39) {
  discs.forEach(([r, color, opacity = 1], i) => {
    const m = skyAdd(sky, new THREE.CircleGeometry(r, 40), { color, opacity, blending: opacity < 1 ? THREE.CustomBlending : THREE.NormalBlending }, order + i * 0.1);
    m.position.copy(dir).multiplyScalar(R);
    m.lookAt(0, 0, 0);
  });
}
/** Nuvole di cartone, in ombra sotto e accese sopra, che girano piano attorno al cielo. */
export function skyClouds(sky, { n = 16, seed = 12, R = 760, y = [90, 260], size = 1, under = '#cfe3f7', top = '#ffffff', order = -36 } = {}) {
  const rng = makeRng(seed), puffs = [], a = new THREE.Color(under), b = new THREE.Color(top), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU + rng() * 0.35, h = y[0] + rng() * (y[1] - y[0]), w = (50 + rng() * 75) * size, N = 4 + Math.floor(rng() * 3), parts = [];
    for (let k = 0; k < N; k++) {
      const u = (k - (N - 1) / 2) / N, s = (1 - Math.abs(u) * 1.3) * (0.8 + rng() * 0.4);
      const m = new THREE.SphereGeometry(1, 10, 7).scale(w * 0.3 * s + 6, w * 0.24 * s + 4, w * 0.16).translate(u * w * 1.25, w * 0.16 * s, 0);
      const P = m.attributes.position, col = [];
      for (let q = 0; q < P.count; q++) {
        if (P.getY(q) < 0) P.setY(q, P.getY(q) * 0.25); // pancia piatta
        c.lerpColors(a, b, clamp01((P.getY(q) + w * 0.02) / (w * 0.24)));
        col.push(c.r, c.g, c.b);
      }
      m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      m.deleteAttribute('uv');
      parts.push(m.toNonIndexed());
    }
    puffs.push(...placed(parts, Math.sin(ang) * R, h, Math.cos(ang) * R, ang));
  }
  const m = skyAdd(sky, merge(puffs), { vertexColors: true }, order);
  return (t) => { m.rotation.y = t * 0.004; };
}

// --- materiali che si muovono da soli ---------------------------------------

/** Infila un pezzo di codice nel programma dei vertici di un materiale, con il tempo in `uT`. */
export function animate(mat, time, key, body, head = '') {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = time;
    sh.vertexShader = `uniform float uT;\n${head}\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float ph = instanceMatrix[3].x * .37 + instanceMatrix[3].z * .53;
      #else
        float ph = 0.;
      #endif
      ${body}`);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
/** Piante che ondeggiano col vento, di più in cima. */
export const swayToon = (time, k = 0.004, opts = {}) => animate(toon(opts), time, `sway${k}`, `
  float sw = position.y * abs(position.y) * ${k.toFixed(5)};
  transformed.x += sin(uT * 1.7 + ph) * sw; transformed.z += cos(uT * 1.3 + ph * 1.3) * sw * .6;`);
/** Pubblico che salta, ognuno coi suoi tempi. */
export const hopToon = (time, h = 0.45, speed = 5) => animate(toon(), time, `hop${h}|${speed}`, `
  transformed.y += max(0., sin(uT * ${speed.toFixed(2)} + ph * 3.)) * ${h.toFixed(2)} * step(.35, fract(ph * 1.7));
  transformed.x += sin(uT * 2.2 + ph) * position.y * .06;`);
/** Cose che galleggiano: su e giù con un lieve rollio. */
export const bobToon = (time, h = 0.2, speed = 1.4) => animate(toon(), time, `bob${h}|${speed}`, `
  transformed.y += sin(uT * ${speed.toFixed(2)} + ph) * ${h.toFixed(2)} + position.x * sin(uT * ${speed.toFixed(2)} * .8 + ph * 1.7) * .06;`);

// --- terreni ---------------------------------------------------------------

/** Rumore a valori lisci, deterministico. */
export function noise2(seed) {
  const hash = (i, j) => {
    let h = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, z) => {
    const i = Math.floor(x), j = Math.floor(z);
    const u = sm(x - i), v = sm(z - j);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}
/** Creste: il rumore piegato in due fa spigoli vivi, come le montagne vere. */
export function ridged(seed, scale) {
  const f = noise2(seed);
  return (x, z) => {
    let a = 1, k = 1 / scale, s = 0, w = 0;
    for (let o = 0; o < 4; o++) { const n = 1 - Math.abs(2 * f(x * k + o * 17, z * k - o * 9) - 1); s += n * n * a; w += a; a *= 0.5; k *= 2.1; }
    return s / w;
  };
}


/** Superficie sfaccettata da una griglia polare: `rows` = raggi, `at(ang, u)` → [x, y, z], `paint(cx, cy, cz, n, colore)`. */
export function facets(N, U, at, paint) {
  const pos = [], col = [], c = new THREE.Color(), n = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  const P = U.map((u) => Array.from({ length: N }, (_, i) => at((i / N) * TAU, u, i)));
  const tri = (a, b, d) => {
    n.crossVectors(A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), B.set(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize();
    if (n.y < 0) n.negate();
    paint((a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3, n, c);
    for (const p of [a, b, d]) { pos.push(...p); col.push(c.r, c.g, c.b); }
  };
  for (let r = 0; r + 1 < U.length; r++) for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, a = P[r][i], b = P[r][j], d = P[r + 1][i], e = P[r + 1][j];
    if ((r + i) & 1) { tri(a, b, d); tri(b, e, d); } else { tri(a, b, e); tri(a, e, d); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}


// --- distribuzione ----------------------------------------------------------

/**
 * Tante copie della stessa forma: `spots` = [[x, y, z, scala, angolo, colore?]]. Le divide in zone da
 * `cell` metri, così la scheda grafica salta quelle fuori dallo sguardo. Con `far` le zone più lontane di
 * tanti metri dalla telecamera spariscono: per fiori ed erba che da laggiù non si vedrebbero comunque.
 * Con `from` è il contrario: si vedono solo da più lontano di così (la versione povera di un albero).
 */
export function scatter(geo, spots, mat = toon(), cell = 130, far = 0, from = 0) {
  const g = new THREE.Group(), zones = new Map(), M = new THREE.Matrix4(), K = new THREE.Color(), S = new THREE.Vector3();
  for (const q of spots) {
    const key = `${Math.floor(q[0] / cell)},${Math.floor(q[2] / cell)}`;
    if (!zones.has(key)) zones.set(key, []);
    zones.get(key).push(q);
  }
  for (const list of zones.values()) {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, s = 1, a = 0, color], i) => {
      m.setMatrixAt(i, M.makeRotationY(a).scale(S.set(s, s, s)).setPosition(x, y, z));
      if (color) m.setColorAt(i, K.set(color));
    });
    m.computeBoundingSphere();
    if (far || from) Object.assign(m.userData, { far: far || 1e6, from });
    g.add(m);
  }
  return g;
}

/** Una persona: il corpo prende il colore della maglia. `hat`: colore del cappello. */
export const person = (hat) => merge([
  part(new THREE.CylinderGeometry(0.26, 0.44, 1.05, 6, 1, true), '#ffffff', { p: [0, 0.5, 0] }),
  part(new THREE.IcosahedronGeometry(0.35, 0), '#ffd9b8', { p: [0, 1.25, 0] }),
  ...(hat ? [part(new THREE.CylinderGeometry(0.56, 0.56, 0.07, 7), hat, { p: [0, 1.45, 0] }), part(new THREE.CylinderGeometry(0.24, 0.32, 0.28, 6, 1), hat, { p: [0, 1.6, 0] })] : []),
]);
/** Riempie una lista di persone lungo il guardrail: `spots` è pronta per `scatter`. */
export function lineUp(track, from, to, side, { rng, colors, d = 2, gap = 1.6, density = 0.7, rows = 1, min = 1.2 }, out) {
  for (let s = from; s < to; s += gap) for (let r = 0; r < rows; r++) {
    if (rng() > density) continue;
    const p = outside(track, s + rng() * 0.6, side, d + r * 1.3 + rng() * 0.5);
    if (track.wallDist(p.x, p.z) < min) continue;
    out.push([p.x, p.y, p.z, 0.95 + rng() * 0.35, p.face + (rng() - 0.5) * 0.6, colors[Math.floor(rng() * colors.length)]]);
  }
}
/** Tribuna a gradoni lungo la pista, con i posti per il pubblico. `paint`: [gradone, gradone, tenda, tenda, palo]. */
export function grandstand(track, { from, to, side, rows = 5, d = 3.2, cover = true, paint, base = (p) => p.y - 0.3, drop = 3 }, { solid, crowd, rng, colors }) {
  for (let s = from; s < to; s += 8) {
    const m = Math.min(s + 4, to);
    for (let r = 0; r < rows; r++) {
      const p = outside(track, m, side, d + r * 1.7), y = base(p), top = 1.8 + r * 1.15;
      solid.push(...placed([box(1.72, top + drop, 8.1, paint[r & 1], 0, (top - drop) / 2, 0)], p.x, y, p.z, p.a));
      for (let k = 0; k < 6; k++) if (rng() < 0.84) {
        const q = outside(track, m - 3.4 + k * 1.35 + rng() * 0.4, side, d + r * 1.7);
        crowd.push([q.x, y + top, q.z, 0.9 + rng() * 0.3, q.face + rng() - 0.5, colors[Math.floor(rng() * colors.length)]]);
      }
    }
    if (!cover) continue;
    const t = outside(track, m, side, d - 0.6 + rows * 0.95), h = 1.8 + rows * 1.15 + 4.4, k = Math.round((s - from) / 8);
    solid.push(...placed([box(rows * 1.9 + 2, 0.4, 8.1, paint[2 + (k & 1)], 0, h, 0, [0, 0, side * -0.1]), box(0.5, h + 1, 0.5, paint[4], side * -(rows * 0.8), h / 2, 0)], t.x, base(t), t.z, t.a));
  }
}

// --- stoffe e cartelli ------------------------------------------------------

/** Stoffa che sventola: `wave` dice quanto si muove ogni punto. Un solo materiale per tutte le bandiere. */
export function clothMaterial(time) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.t = time;
    sh.vertexShader = `attribute float wave; uniform float t;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y += sin(t * 5. + position.x * .9 + position.z * .7) * wave * .35;
      transformed.x += sin(t * 4. + position.y * 1.3 + position.z * .4) * wave * .3;`);
  };
  return m;
}
export class Cloth extends FlatPaint {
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
  /** Stendardo appeso in alto, con la punta a coda: largo `w` lungo `a`, cade di `h`. `cols`: fasce orizzontali. */
  banner(x, y, z, a, w, h, cols) {
    const N = 5, ux = Math.sin(a) * w * 0.5, uz = Math.cos(a) * w * 0.5;
    for (let i = 0; i < N; i++) {
      const f0 = i / N, f1 = (i + 1) / N, c = cols[Math.floor((i * cols.length) / N)], last = i === N - 1;
      const L = (f, k) => [x + ux * k, y - h * f, z + uz * k];
      if (last) { this.cloth(L(f0, -1), L(f0, 0), L(f0, 0), L(f1 + 0.1, -1), c, f0, f0, f0, 1); this.cloth(L(f0, 0), L(f0, 1), L(f1 + 0.1, 1), L(f0, 0), c, f0, f0, 1, f0); }
      else this.cloth(L(f0, -1), L(f0, 1), L(f1, 1), L(f1, -1), c, f0 * 0.6, f0 * 0.6, f1 * 0.6, f1 * 0.6);
    }
  }
  /** Festone di bandierine triangolari tra due punti. */
  bunting(A, B, colors, n = 22, sag = 2.2, size = 1.1) {
    const P = (u) => [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - sag * (1 - (2 * u - 1) ** 2), A[2] + (B[2] - A[2]) * u];
    for (let k = 0; k < n; k++) {
      const a = P(k / n), b = P((k + 0.82) / n), m = P((k + 0.41) / n), c = P((k + 1) / n), t = [m[0], m[1] - size, m[2]];
      this.cloth(a, b, t, t, colors[k % colors.length], 0, 0, 0.5, 0.5);
      this.cloth(a, c, [c[0], c[1] - 0.07, c[2]], [a[0], a[1] - 0.07, a[2]], '#fff6ea', 0, 0, 0, 0);
    }
  }
  cloth(a, b, c, d, color, wa, wb, wc, wd) { this.quad(a, b, c, d, color); this.wave.push(wa, wb, wc, wa, wc, wd); }
  mesh(mat) { const g = this.geometry(); g.setAttribute('wave', new THREE.Float32BufferAttribute(this.wave, 1)); return still(new THREE.Mesh(g, mat)); }
}

/** Scritta su un cartellone, disegnata con il font dei titoli. `stripes`: colori della fascia in basso. */
export function sign(text, w, h, { bg = '#fff6ea', fg = '#2b1b3f', stripes = null, edge = null } = {}) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  stripes?.forEach((k, i) => { g.fillStyle = k; g.fillRect((c.width * i) / stripes.length, c.height * 0.88, c.width / stripes.length + 1, c.height * 0.12); });
  if (edge) { g.strokeStyle = edge; g.lineWidth = c.height * 0.09; g.strokeRect(0, 0, c.width, c.height); }
  let size = c.height * 0.72;
  const font = () => { g.font = `400 ${size}px 'Parkir Liar', 'Lilita One', sans-serif`; };
  font();
  const tw = g.measureText(text).width;
  if (tw > c.width * 0.9) { size *= (c.width * 0.9) / tw; font(); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height * (stripes ? 0.46 : 0.53));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map });
  mat.addEventListener('dispose', () => map.dispose());
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}
/** Cartello rivolto a chi arriva (o a due facce), centrato in (x, y, z) con `a` = direzione di marcia. */
export function hang(group, text, w, h, x, y, z, a, opts = {}) {
  for (const back of opts.both ? [0, 1] : [0]) {
    const b = sign(text, w, h, opts), k = back ? 0.12 : -0.12;
    b.rotation.y = a + (back ? 0 : Math.PI);
    b.position.set(x + Math.sin(a) * k, y, z + Math.cos(a) * k);
    group.add(b);
  }
}
/** Le curve più strette, da dare ad `arrowBoards`: all'esterno, ad almeno `gap` metri l'una dall'altra. */
export function bends(track, { min = 0.75, look = 30, gap = 48, clear = 0.4 } = {}) {
  const all = [];
  for (let s = 0; s < track.length; s += 4) {
    const t = track.turnAhead(track.open ? Math.max(0, s - look * 0.35) : track.wrapS(s - look * 0.35), look);
    if (Math.abs(t) > min) all.push([Math.abs(t), s, -Math.sign(t), Math.sign(t)]);
  }
  const out = [];
  for (const [, s, side, turn] of all.sort((a, b) => b[0] - a[0])) {
    if (out.some(([q]) => Math.min(Math.abs(q - s), track.length - Math.abs(q - s)) < gap)) continue;
    if ([-5, 0, 5].some((k) => { const p = outside(track, s + k, side, 1.6); return track.wallDist(p.x, p.z) < clear; })) continue;
    out.push([s, side, turn]);
  }
  return out;
}
/** Pannelli a freccia all'esterno delle curve: [[s, lato, verso]], tre per curva, girati verso chi arriva. */
export function arrowBoards(track, list, { bg = '#e8364a', fg = '#fff6ea', d = 1.6, y = 2.6, post = '#6f4430' } = {}) {
  const paint = new FlatPaint();
  for (const [s, sd, turn] of list) for (let k = -1; k <= 1; k++) {
    const p = outside(track, s + k * 5, sd, d), o = track.at(s - 26, 0), b = Math.atan2(o.x - p.x, o.z - p.z), ux = Math.cos(b), uz = -Math.sin(b);
    const Q = (l, h) => [p.x + ux * l * turn, p.y + y + h, p.z + uz * l * turn], R = (l, h) => { const q = Q(l, h); return [q[0] + Math.sin(b) * 0.08, q[1], q[2] + Math.cos(b) * 0.08]; };
    paint.quad(Q(-1.9, -1.3), Q(1.9, -1.3), Q(1.9, 1.3), Q(-1.9, 1.3), bg);
    paint.quad(R(-1.1, 1), R(-0.1, 1), R(1, 0), R(0, 0), fg);
    paint.quad(R(0, 0), R(1, 0), R(-0.1, -1), R(-1.1, -1), fg);
    for (const l of [-1.4, 1.4]) paint.quad(Q(l - 0.12, -y - 0.6), Q(l + 0.12, -y - 0.6), Q(l + 0.12, -1.3), Q(l - 0.12, -1.3), post);
  }
  return flatMesh(paint, 1);
}

// --- aria, acqua, animali ---------------------------------------------------

/**
 * Cose che salgono e ricominciano: fumo dei camini, vapore, bolle. `list` = [{ x, y, z, h, size, speed, drift, color, n }].
 * `grow` è la grandezza lungo la salita, con `f` da 0 a 1 (codice GLSL).
 */
export function risers(time, list, { grow = 'sin(pow(f, .6) * 3.1416)', wobble = 0.3, geo = new THREE.IcosahedronGeometry(1, 1), mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }), key = 'rise' } = {}) {
  const all = list.flatMap((q) => Array.from({ length: q.n ?? 6 }, (_, i) => ({ ...q, ph: (i + (q.off ?? 0)) / (q.n ?? 6) })));
  const g = geo.clone(), m = new THREE.InstancedMesh(g, mat, all.length), M = new THREE.Matrix4(), K = new THREE.Color();
  const a = new Float32Array(all.length * 4), b = new Float32Array(all.length * 3);
  all.forEach((q, i) => {
    m.setMatrixAt(i, M.makeTranslation(q.x, q.y, q.z));
    m.setColorAt(i, K.set(q.color ?? '#ffffff'));
    a.set([q.ph, q.h ?? 10, q.speed ?? 0.12, q.size ?? 1], i * 4);
    b.set(q.drift ?? [1.5, 0, 0.6], i * 3);
  });
  g.setAttribute('aRise', new THREE.InstancedBufferAttribute(a, 4));
  g.setAttribute('aDrift', new THREE.InstancedBufferAttribute(b, 3));
  animate(mat, time, `${key}${grow}${wobble}`, `
    float f = fract(uT * aRise.z + aRise.x);
    transformed = position * aRise.w * (${grow}) + aDrift * f + vec3(sin(uT * 1.6 + ph + aRise.x * 20.) * ${wobble.toFixed(2)} * aRise.w * f * 3., f * aRise.y, cos(uT * 1.2 + ph + aRise.x * 15.) * ${wobble.toFixed(2)} * aRise.w * f * 3.);`,
  'attribute vec4 aRise; attribute vec3 aDrift;');
  return still(m);
}

/**
 * Neve, petali, polline, polvere di stelle: puntini in una scatola che segue la telecamera, quindi ce n'è
 * sempre attorno al kart con pochissimi punti. `fall`: metri al secondo; `petal`: forma allungata che gira.
 */
export function drift(time, { n = 500, size = 0.18, area = [70, 34, 70], colors = ['#ffffff'], fall = 1.5, wind = [0.8, 0.3], opacity = 0.9, petal = false, minY = -1e4, maxY = 1e4, seed = 3 } = {}) {
  const rng = makeRng(seed), pos = [], col = [], K = new THREE.Color();
  for (let i = 0; i < n; i++) { pos.push(rng(), rng(), rng()); K.set(colors[i % colors.length]); col.push(K.r, K.g, K.b); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: time, uL: { value: new THREE.Vector3(...area) }, uV: { value: new THREE.Vector3(wind[0], -fall, wind[1]) }, uS: { value: size }, uH: { value: 500 }, uO: { value: opacity }, uY: { value: new THREE.Vector2(minY, maxY) } },
    vertexShader: `attribute vec3 color; uniform float uT, uS, uH; uniform vec3 uL, uV; uniform vec2 uY; varying vec3 vC; varying float vA, vR;
      void main() {
        float r = fract(position.x * 91.7 + position.y * 37.3);
        vec3 p = position * uL + uV * uT * (.7 + .6 * r) + vec3(sin(uT * .9 + r * 40.), 0., cos(uT * .7 + r * 30.)) * .8;
        p = mod(p - cameraPosition, uL) - uL * .5;
        float d = length(p);
        vec4 v = viewMatrix * vec4(p + cameraPosition, 1.);
        gl_Position = projectionMatrix * v;
        gl_PointSize = clamp(uS * (.6 + .8 * r) * projectionMatrix[1][1] * uH / max(.5, -v.z), 1., uH * .06);
        float y = p.y + cameraPosition.y;
        vA = smoothstep(1.5, 5., d) * (1. - smoothstep(.36 * uL.x, .5 * uL.x, d)) * smoothstep(uY.x, uY.x + 12., y) * (1. - smoothstep(uY.y - 12., uY.y, y));
        vC = color; vR = r * 6.28 + uT * (1. + r * 2.);
      }`,
    fragmentShader: `uniform float uO; varying vec3 vC; varying float vA, vR;
      void main() {
        vec2 q = gl_PointCoord - .5;
        ${petal ? 'float c = cos(vR), s = sin(vR); q = mat2(c, -s, s, c) * q; q.y *= 1.5 + abs(sin(vR * .7)) * 1.6;' : ''}
        if (dot(q, q) > .25) discard;
        gl_FragColor = vec4(vC, vA * uO);
        #include <colorspace_fragment>
      }`,
  });
  const m = still(new THREE.Points(geo, mat)), sz = new THREE.Vector2();
  m.onBeforeRender = (r) => { mat.uniforms.uH.value = r.getDrawingBufferSize(sz).y / 2; };
  m.renderOrder = 5;
  return m;
}

const fogged = (time, extra) => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT: time, ...extra });
const hue = (c) => ({ value: new THREE.Color(c) });

/** Acqua da cartone animato: macchie chiare che si muovono. `scale`: grandezza delle onde. */
export function waterMaterial(time, { base = '#3fa9dc', light = '#8fe0f2', foam = '#ffffff', scale = 1, opacity = 1, speed = 1 } = {}) {
  return new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, transparent: opacity < 1, depthWrite: opacity >= 1,
    uniforms: fogged(time, { cA: hue(base), cB: hue(light), cC: hue(foam), uK: { value: 1 / scale }, uO: { value: opacity }, uV: { value: speed } }),
    vertexShader: `varying vec2 w;
      #include <fog_pars_vertex>
      void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xz; vec4 mvPosition = viewMatrix * p; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uT, uK, uO, uV; uniform vec3 cA, cB, cC; varying vec2 w;
      #include <fog_pars_fragment>
      float wave(vec2 p, float t) { return sin(p.x * 1.3 + t * .7 + sin(p.y * .9 - t * .4) * 1.7) * sin(p.y * 1.7 - t * .5 + sin(p.x * .7 + t * .3) * 2.1); }
      void main() {
        float t = uT * uV, n = wave(w * uK, t), m = wave(w.yx * uK * 2.3 + 9., t * 1.3);
        vec3 c = mix(cA, cB, .5 * smoothstep(-.2, .9, n) + .35 * step(.45, n));
        c = mix(c, cC, step(.86, n * .6 + m * .55) * .85);
        gl_FragColor = vec4(c, uO);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
/** Cascata: strisce che scendono. La geometria ha `uv`, con v = 1 in cima. `len`: metri di caduta. */
export function fallMaterial(time, { a = '#bfe9fb', b = '#ffffff', len = 40, fade = 0.25, speed = 1 } = {}) {
  return new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: fogged(time, { cA: hue(a), cB: hue(b), uN: { value: len }, uF: { value: fade }, uV: { value: speed } }),
    vertexShader: `varying vec2 q;
      #include <fog_pars_vertex>
      void main() { q = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uT, uN, uF, uV; uniform vec3 cA, cB; varying vec2 q;
      #include <fog_pars_fragment>
      void main() {
        float x = q.x * 9., y = q.y * uN * .16 + uT * 1.9 * uV;
        float n = sin(x * 2.1 + sin(y * 1.1) * .6) + sin(x * 4.7 + 2.) * .6 + sin(y * 2.3 + floor(x * 1.6) * 2.4) * .8;
        vec3 c = mix(cA, cB, step(.35, n));
        float e = smoothstep(0., .07 + .05 * sin(y * 1.7), q.x) * smoothstep(0., .07 + .05 * cos(y * 1.3), 1. - q.x);
        gl_FragColor = vec4(c, .92 * step(.5, e) * smoothstep(0., uF, q.y));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** Zampilli: gocce che partono da un punto e ricadono. `list` = [{ x, y, z, h, r, n, size, color }]: altezza e apertura del getto. */
export function jets(time, list, { mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }) } = {}) {
  const rng = makeRng(15), all = list.flatMap((q) => Array.from({ length: q.n ?? 30 }, (_, i) => ({ ...q, ph: i / (q.n ?? 30), a: i * 2.4, k: q.ring ? 1 : 0.35 + rng() * 0.65 })));
  const g = new THREE.IcosahedronGeometry(1, 0), m = new THREE.InstancedMesh(g, mat, all.length), M = new THREE.Matrix4(), K = new THREE.Color(), v = new Float32Array(all.length * 4);
  all.forEach((q, i) => {
    m.setMatrixAt(i, M.makeTranslation(q.x, q.y, q.z));
    m.setColorAt(i, K.set(q.color ?? (i % 3 ? '#e8faff' : '#a8e4fb')));
    v.set([Math.cos(q.a) * q.r * q.k, q.h * (q.ring ? 1 : 1.15 - q.k * 0.3), Math.sin(q.a) * q.r * q.k, q.ph], i * 4);
  });
  g.setAttribute('aJet', new THREE.InstancedBufferAttribute(v, 4));
  animate(mat, time, `jets${list[0].size ?? 0.2}`, `
    float f = fract(uT * .62 + aJet.w);
    transformed = position * ${(list[0].size ?? 0.2).toFixed(2)} * (.6 + .6 * f) + vec3(aJet.x * f, aJet.y * 4. * f * (1. - f), aJet.z * f);`, 'attribute vec4 aJet;');
  return still(m);
}

/** Stormo che gira in cerchio battendo le ali. */
export function birds(time, { n = 12, x = 0, y = 40, z = 0, R = 60, size = 1.4, color = '#ffffff', tip = '#5a5470', speed = 0.12, seed = 5, flap = 9 } = {}) {
  const g = new THREE.BufferGeometry(), c = new THREE.Color(color), k = new THREE.Color(tip), rng = makeRng(seed);
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.35, 1, 0.1, -0.15, 0, 0, 0.35, -1, 0.1, -0.15, 0, 0, -0.35, 0, 0.05, 0.6, 0.12, 0, -0.5, -0.12, 0, -0.5], 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute([c, c, k, c, k, c, c, c, c].flatMap((q) => [q.r, q.g, q.b]), 3));
  const mat = animate(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), time, `birds${flap}`, `transformed.y += abs(position.x) * sin(uT * ${flap.toFixed(1)} + ph * 4.) * .7;`);
  const m = new THREE.InstancedMesh(g, mat, n), M = new THREE.Matrix4(), S = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = -(i % 2 ? 1 : 0.6) * (i * 0.05 + rng() * 0.12), r = R + (rng() - 0.5) * R * 0.3, s = size * (0.8 + rng() * 0.5);
    m.setMatrixAt(i, M.makeRotationY(a + Math.PI / 2).scale(S.set(s, s, s)).setPosition(Math.sin(a) * r, (rng() - 0.5) * 8, Math.cos(a) * r));
  }
  still(m).position.set(x, y, z);
  return { group: m, update: (t) => { m.rotation.y = t * speed; m.position.y = y + Math.sin(t * 0.3 + seed) * 3; } };
}

/** Mongolfiere a spicchi. `list` = [[x, y, z, coloreA, coloreB, scala]]. */
export function hotAirBalloons(list) {
  const group = new THREE.Group(), all = list.map(([x, y, z, a, b, k = 1], i) => {
    const m = new THREE.Mesh(merge([
      ...Array.from({ length: 10 }, (_, q) => part(new THREE.SphereGeometry(6, 3, 10, (q / 10) * TAU, TAU / 10), q & 1 ? a : b, { s: [1, 1.12, 1] })),
      part(new THREE.CylinderGeometry(2.9, 1.1, 3.4, 10, 1, true), a, { p: [0, -6.8, 0] }), box(1.8, 1.5, 1.8, '#b5774a', 0, -10.6, 0), box(2, 0.3, 2, '#6f4430', 0, -9.9, 0),
      ...[[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].map(([p, q]) => box(0.08, 2.2, 0.08, '#6f4430', p, -9, q)),
    ]), toon({ side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.scale.setScalar(k);
    group.add(m);
    return [m, x, y, z, i];
  });
  return { group, update: (t) => { for (const [m, x, y, z, i] of all) { m.position.set(x + Math.sin(t * 0.07 + i * 2) * 9, y + Math.sin(t * 0.5 + i * 1.9) * 2, z + Math.cos(t * 0.06 + i) * 9); m.rotation.y = t * 0.08 + i; } } };
}

/** Fuochi d'artificio: scoppi colorati in un anello attorno a (x, z). */
export function fireworks({ x = 0, z = 0, r = [260, 350], y = [95, 155], colors, bursts = 4, size = 3, power = 46, seed = 99 }) {
  const N = 80, pos = new Float32Array(bursts * N * 3), col = new Float32Array(bursts * N * 3), dirs = [], rng = makeRng(seed);
  for (let i = 0; i < bursts * N; i++) {
    const h = rng() * 2 - 1, a = rng() * TAU, q = Math.sqrt(1 - h * h), k = 0.75 + rng() * 0.25;
    dirs.push([Math.cos(a) * q * k, h * k, Math.sin(a) * q * k]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const group = still(new THREE.Points(geo, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
  const LIFE = 2.6, shots = Array.from({ length: bursts }, (_, i) => ({ t: LIFE - i * 0.8, c: new THREE.Color(), x: 0, y: -5000, z: 0 }));
  return {
    group,
    update(t, dt) {
      shots.forEach((s, b) => {
        s.t += dt;
        if (s.t > LIFE) {
          const a = rng() * TAU, d = r[0] + rng() * (r[1] - r[0]);
          Object.assign(s, { t: 0, x: x + Math.cos(a) * d, y: y[0] + rng() * (y[1] - y[0]), z: z + Math.sin(a) * d });
          s.c.set(colors[Math.floor(rng() * colors.length)]);
        }
        const R = power * (1 - Math.exp(-s.t * 2.4)), k = Math.max(0, 1 - s.t / LIFE) ** 1.3;
        for (let i = 0; i < N; i++) {
          const o = (b * N + i) * 3, q = dirs[b * N + i];
          pos[o] = s.x + q[0] * R; pos[o + 1] = s.y + q[1] * R - 7 * s.t * s.t; pos[o + 2] = s.z + q[2] * R;
          col[o] = s.c.r * k; col[o + 1] = s.c.g * k; col[o + 2] = s.c.b * k;
        }
      });
      geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
    },
  };
}

/** Mette insieme gli aggiornamenti: `parts` = [{ group?, update? } | funzione]. Restituisce `group.userData.update`. */
export function alive(group, time, parts, start = 20) {
  for (const p of parts) if (p.group) group.add(p.group);
  const run = parts.map((p) => (typeof p === 'function' ? p : p.update)).filter(Boolean);
  const step = (dt) => { time.value += dt; for (const f of run) f(time.value, dt); };
  time.value = start;
  step(0);
  const near = [];
  group.traverse((m) => { if (m.userData.far) near.push([m, m.boundingSphere.center, m.boundingSphere.radius + m.userData.far, m.userData.from && m.boundingSphere.radius + m.userData.from]); });
  group.userData.update = (dt, eye) => {
    if (dt) step(dt);
    if (eye) for (const [m, c, r, q] of near) { const d = (c.x - eye.x) ** 2 + (c.z - eye.z) ** 2; m.visible = d < r * r && d >= q * q; }
  };
}
