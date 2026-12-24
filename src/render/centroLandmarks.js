import * as THREE from 'three';
import { FlatPaint, merge, part, toon } from './geo.js';
import { ball, beam, box, cone, cyl, hang, ico, placed, TAU } from './scenery.js';
import { canvasTexture } from './centroCity.js';

// Monza Centro: i monumenti, al loro posto vero (metri dalla cartina) e un po' cresciuti per farsi notare dal kart.
// Ogni pezzo nasce attorno all'origine, con la facciata verso +z, e poi si sposta con `placed`.

const BRICK = '#c8694a', BRICK2 = '#b85c40', BRICK3 = '#d87f5b', STONE = '#efe3cf', STONE2 = '#d9cab4', MARBLE = '#faf6ee', GREEN = '#5f8a78';
const ROOF = '#c9643f', DARK = '#3a2c3c', BRONZE = '#4f7f6d', GOLD = '#ffc62b', IRON = '#2f4a44', WOOD = '#8a5638';

// --- archi e muri bucati -----------------------------------------------------

/** Punti di un arco largo 2w che parte da `y0`: a sesto acuto ('gothic') o tondo. */
function archPts(w, y0, rise, kind = 'gothic', n = 8) {
  const L = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (kind === 'round') L.push([-w * Math.cos((t * Math.PI) / 2), y0 + rise * Math.sin((t * Math.PI) / 2)]);
    else { const a = t * 1.05, k = (1 - Math.cos(a)) / (1 - Math.cos(1.05)); L.push([-w + w * k, y0 + (rise * Math.sin(a)) / Math.sin(1.05)]); }
  }
  return [...L, ...L.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
}
/** Muro largo w e alto h coi suoi vani: `holes` = [{ x, y, w, spring, rise, kind }] (w = mezza larghezza, y = base). */
function wall(w, h, t, holes, color, top = null) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h);
  for (const [x, y] of top ?? []) s.lineTo(x, y);
  s.lineTo(-w / 2, h);
  for (const o of holes) {
    const p = new THREE.Path(), y = Math.max(o.y, 0.001);
    p.moveTo(o.x - o.w, y);
    for (const [x, q] of archPts(o.w, o.y + o.spring, o.rise, o.kind)) p.lineTo(o.x + x, q);
    p.lineTo(o.x + o.w, y);
    s.holes.push(p);
  }
  return part(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }), color, { p: [0, 0, -t / 2] });
}
/** Ghiera d'arco a conci alternati, in rilievo sul muro. */
function ring(o, k, z, cols, d = 0.25) {
  const out = [], a = archPts(o.w, o.y + o.spring, o.rise, o.kind, 7), b = archPts(o.w + k, o.y + o.spring, o.rise + k, o.kind, 7);
  const paint = new FlatPaint();
  for (let i = 0; i + 1 < a.length; i++) {
    const q = (p, zz) => [o.x + p[0], p[1], zz], c = cols[i % cols.length], sgn = Math.sign(z) || 1, f = z + sgn * d;
    paint.quad(q(a[i], f), q(a[i + 1], f), q(b[i + 1], f), q(b[i], f), c);
    paint.quad(q(b[i], f), q(b[i + 1], f), q(b[i + 1], z), q(b[i], z), c);
    paint.quad(q(a[i], z), q(a[i + 1], z), q(a[i + 1], f), q(a[i], f), c);
  }
  out.push(paint.geometry(true));
  return out;
}
/** Bifora o trifora: vetro scuro, colonnine e archetti. */
function mullion(o, z, lights, frame = MARBLE) {
  const s = Math.sign(z), out = [box(o.w * 2, o.spring + o.rise * 0.75, 0.1, DARK, o.x, o.y + (o.spring + o.rise * 0.75) / 2, z)];
  for (let i = 1; i < lights; i++) out.push(cyl(0.12, 0.12, o.spring, frame, o.x - o.w + (2 * o.w * i) / lights, o.y + o.spring / 2, z + s * 0.12, 6));
  const w = o.w / lights;
  for (let i = 0; i < lights; i++) out.push(...ring({ x: o.x - o.w + w * (2 * i + 1), y: o.y, w: w * 0.72, spring: o.spring, rise: w * 1.1, kind: 'round' }, w * 0.3, z, [frame], 0.14 * 1));
  out.push(box(o.w * 2 + 0.5, 0.25, 0.4, frame, o.x, o.y - 0.12, z + s * 0.1));
  return out;
}
/** Merli tutto attorno a una base w × d. Quelli ghibellini sono a coda di rondine. */
function merlons(w, d, y, color, { size = 0.9, high = 1.5, tail = true, cap = STONE } = {}) {
  const out = [], put = (x, z, a) => {
    const m = tail
      ? [box(size, high * 0.6, 0.55, color, 0, high * 0.3, 0), ...[-1, 1].map((s) => part(new THREE.CylinderGeometry(0, size * 0.36, high * 0.62, 4), color, { p: [s * size * 0.27, high * 0.86, 0], r: [0, Math.PI / 4, 0] })), box(size + 0.08, 0.1, 0.62, cap, 0, high * 0.58, 0)]
      : [box(size, high * 0.8, 0.55, color, 0, high * 0.4, 0), box(size + 0.12, 0.14, 0.68, cap, 0, high * 0.86, 0)];
    out.push(...placed(m, x, y, z, a));
  };
  const nx = Math.max(2, Math.round(w / (size * 1.9))), nz = Math.max(2, Math.round(d / (size * 1.9)));
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) put(-w / 2 + (w * i) / nx, (s * d) / 2, 0);
  for (let i = 1; i < nz; i++) for (const s of [-1, 1]) put((s * w) / 2, -d / 2 + (d * i) / nz, Math.PI / 2);
  return out;
}
/** Tetto a due falde lungo z. */
function gable(w, d, h, y, color = ROOF, over = 0.7, end = null) {
  const p = new FlatPaint(), W = w / 2 + over, D = d / 2 + over, N = Math.max(2, Math.round(d / 2.2));
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    const a = -D + (2 * D * i) / N, b = -D + (2 * D * (i + 1)) / N, e = -over * (h / (w / 2));
    p.quad([s * W, y + e, a], [s * W, y + e, b], [0, y + h, b], [0, y + h, a], i & 1 ? color : '#bb5838');
    p.quad([s * W, y + e - 0.35, a], [s * W, y + e - 0.35, b], [s * W, y + e, b], [s * W, y + e, a], STONE2);
  }
  if (end) for (const z of [-d / 2, d / 2]) p.quad([-w / 2, y, z], [w / 2, y, z], [0, y + h, z], [0, y + h, z], end);
  return [p.geometry(true)];
}
/** Quadrante d'orologio, rivolto a +z. */
function clock(r, x, y, z, a = 0) {
  const m = [cyl(r * 1.14, r * 1.14, 0.2, STONE2, 0, 0, 0, 20, [Math.PI / 2, 0, 0]), cyl(r, r, 0.3, MARBLE, 0, 0, 0, 20, [Math.PI / 2, 0, 0])];
  for (let i = 0; i < 12; i++) m.push(box(r * 0.07, r * 0.2, 0.36, DARK, Math.sin((i / 12) * TAU) * r * 0.8, Math.cos((i / 12) * TAU) * r * 0.8, 0, [0, 0, (-i / 12) * TAU]));
  m.push(box(r * 0.1, r * 0.55, 0.4, DARK, -r * 0.2, r * 0.16, 0, [0, 0, 0.9]), box(r * 0.07, r * 0.75, 0.4, DARK, r * 0.12, r * 0.34, 0, [0, 0, -0.35]));
  return placed(m, x, y, z, a);
}
/** Figura in piedi, per statue. */
const figure = (c) => [cone(0.5, 1.5, c, 0, 0.75, 0, 7), cyl(0.26, 0.34, 0.8, c, 0, 1.45, 0, 7), ball(0.24, c, 0, 2.05, 0), box(0.14, 0.75, 0.16, c, 0.36, 1.5, 0.1, [0.5, 0, 0.35]), box(0.14, 0.75, 0.16, c, -0.36, 1.45, 0, [0, 0, -0.25])];
const PINNACLE = (h, c = MARBLE) => [box(1, h * 0.4, 1, c, 0, h * 0.2, 0), box(1.25, 0.15, 1.25, STONE2, 0, h * 0.4, 0), cone(0.62, h * 0.6, c, 0, h * 0.7, 0, 4, [0, Math.PI / 4, 0]), ball(0.16, GOLD, 0, h * 1.02, 0)];

// --- Arengario ----------------------------------------------------------------

/** L'antico palazzo comunale: sotto è una loggia aperta, e la scorciatoia ci passa in mezzo per il lungo. */
function arengario() {
  const L = 41, W = 17, F = 9.8, H = 18.5, out = [];
  const low = Array.from({ length: 5 }, (_, i) => ({ x: -L / 2 + 5.1 + i * 7.7, y: 0, w: 2.9, spring: 4.4, rise: 3.7 }));
  const up = low.map((o) => ({ x: o.x, y: 11.6, w: 1.6, spring: 2.6, rise: 1.7, kind: 'round' }));
  for (const s of [-1, 1]) {
    // fianchi lunghi: cinque archi acuti su pilastri di pietra e cinque trifore
    const side = [wall(L, H, 1.3, [...low, ...up], BRICK)];
    for (const o of low) side.push(...ring(o, 0.75, 0.65, [BRICK2, STONE, BRICK3], 0.14));
    for (const o of up) side.push(...mullion({ ...o, w: 1.6 }, 0.4, 3), ...ring(o, 0.55, 0.65, [STONE, BRICK2], 0.14));
    for (let i = 0; i <= 5; i++) { const x = i === 0 ? -L / 2 + 1.1 : i === 5 ? L / 2 - 1.1 : low[i].x - 3.85, w = i % 5 ? 1.95 : 2.3; side.push(box(w, 4.3, 1.5, STONE2, x, 2.15, 0), box(w + 0.3, 0.4, 1.75, STONE, x, 4.4, 0)); }
    side.push(box(L, 0.35, 1.6, STONE, 0, F, 0), box(L + 0.6, 0.5, 1.9, STONE, 0, H, 0));
    for (let i = 0; i < 34; i++) side.push(box(0.55, 0.7, 0.3, i & 1 ? BRICK3 : STONE, -L / 2 + 0.6 + i * 1.206, H - 0.75, 0.75));
    out.push(...placed(side, s * (W / 2 - 0.65), 0, 0, (s * Math.PI) / 2));
  }
  // testate: un arco solo, largo quanto la strada
  const gate = { x: 0, y: 0, w: 6.7, spring: 4.2, rise: 5 }, win = [-4.6, 4.6].map((x) => ({ x, y: 11.6, w: 1.3, spring: 2.6, rise: 1.4, kind: 'round' })), door = { x: 0, y: 10.4, w: 1.1, spring: 2.7, rise: 1.2, kind: 'round' };
  for (const s of [-1, 1]) {
    const holes = s < 0 ? [gate, ...win, door] : [gate, ...win];
    const end = [wall(W, H, 1.3, holes, BRICK, [[0, H + 5.2]]), ...ring(gate, 0.9, 0.65, [BRICK2, STONE, BRICK3], 0.16), ...win.flatMap((o) => [...mullion(o, 0.4, 2), ...ring(o, 0.5, 0.65, [STONE, BRICK2], 0.14)])];
    end.push(cyl(0.95, 0.95, 0.3, DARK, 0, H + 1.6, 0.6, 16, [Math.PI / 2, 0, 0]), part(new THREE.TorusGeometry(1.05, 0.22, 6, 18), STONE, { p: [0, H + 1.6, 0.72] }));
    for (const x of [-1, 1]) end.push(box(1.9, 4.3, 1.5, STONE2, x * (W / 2 - 0.9), 2.15, 0));
    if (s < 0) {
      // la Parlera: il balcone di pietra da cui si leggevano gli editti
      end.push(box(2.2, 4, 0.2, DARK, 0, 12.4, 0.2), ...ring(door, 0.45, 0.65, [STONE], 0.16), box(5.2, 0.6, 2.6, STONE, 0, 9.9, 1.8), box(5, 1.5, 0.25, MARBLE, 0, 10.9, 3), ...[-1, 1].map((x) => box(0.25, 1.5, 2.3, MARBLE, x * 2.45, 10.9, 1.8)));
      for (const x of [-2.2, -0.75, 0.75, 2.2]) end.push(box(0.4, 1.2, 1.6, STONE2, x, 9.1, 1.3, [0.5, 0, 0]));
      for (let i = 0; i < 6; i++) end.push(box(0.3, 1, 0.1, STONE2, -2 + i * 0.8, 10.9, 3.15));
      end.push(...[-1, 1].map((x) => cyl(0.14, 0.14, 3, MARBLE, x * 2.3, 13.1, 2.9, 7)), part(new THREE.ConeGeometry(3.4, 1.6, 4), ROOF, { p: [0, 15.4, 1.9], r: [0, Math.PI / 4, 0], s: [1.05, 1, 0.62] }));
    }
    out.push(...placed(end, 0, 0, s * (L / 2 - 0.65), s < 0 ? Math.PI : 0));
  }
  // soffitto a travi della loggia e tetto
  out.push(box(W - 1.4, 0.4, L - 1.4, '#a5714a', 0, F + 0.1, 0));
  for (let i = 0; i < 12; i++) out.push(box(W - 1.6, 0.5, 0.45, WOOD, 0, F - 0.3, -L / 2 + 2.4 + i * 3.3));
  out.push(...gable(W, L, 5.2, H + 0.25));
  // la torre, in testa verso piazza Roma
  const T = 8.4, B = 17, top = 47, tw = [];
  tw.push(box(T, top - B, T, BRICK, 0, (top + B) / 2, 0));
  for (const y of [26, 34, 40.5]) tw.push(box(T + 0.35, 0.4, T + 0.35, STONE, 0, y, 0));
  for (let k = 0; k < 4; k++) {
    const f = [...[-1, 1].map((s) => box(1, top - B, 0.4, BRICK2, s * (T / 2 - 0.5), (top + B) / 2, T / 2)), box(0.7, 2, 0.3, DARK, 0, 30, T / 2), ...ring({ x: 0, y: 29, w: 0.4, spring: 2, rise: 0.5, kind: 'round' }, 0.3, T / 2, [STONE])];
    const o = { x: 0, y: 41.6, w: 1.7, spring: 2.6, rise: 1.7, kind: 'round' };
    f.push(...mullion(o, T / 2 + 0.1, 2), ...ring(o, 0.5, T / 2 + 0.05, [STONE, BRICK2], 0.25), ...clock(1.7, 0, 37.4, T / 2 + 0.1));
    for (let i = 0; i < 8; i++) f.push(box(0.5, 0.9, 0.55, i & 1 ? STONE : BRICK3, -3.7 + i * 1.06, top - 0.5, T / 2 + 0.2));
    tw.push(...placed(f, 0, 0, 0, (k * Math.PI) / 2));
  }
  tw.push(box(T + 1.1, 0.7, T + 1.1, STONE, 0, top + 0.3, 0), ...merlons(T + 0.6, T + 0.6, top + 0.6, BRICK, { size: 1.05, high: 2 }), cyl(2.3, 2.5, 2.6, BRICK3, 0, top + 1.9, 0, 8), cone(2.9, 7.2, '#a99f98', 0, top + 6.8, 0, 8), ball(0.4, GOLD, 0, top + 10.6, 0), box(0.12, 2, 0.12, IRON, 0, top + 11.8, 0), box(0.9, 0.12, 0.12, IRON, 0, top + 12, 0));
  out.push(...placed(tw, 0, 0, L / 2 - T / 2 - 0.2));
  return out;
}

// --- Duomo --------------------------------------------------------------------

const DW = 38;
/** La facciata: fasce di marmo bianco e verde, il rosone nel quadrato a formelle, bifore e portali. */
function duomoTexture() {
  return canvasTexture(1024, 1024, (g, S) => {
    const k = S / DW, X = (x) => (x + DW / 2) * k, Y = (y) => S - y * k, R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(X(x), Y(y + h), w * k, h * k); };
    const disc = (c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(X(x), Y(y), r * k, 0, 7); g.fill(); };
    const arch = (c, x, y, w, h, gothic) => { g.fillStyle = c; g.beginPath(); g.moveTo(X(x - w), Y(y)); g.lineTo(X(x - w), Y(y + h)); if (gothic) { g.quadraticCurveTo(X(x - w), Y(y + h + w * 1.1), X(x), Y(y + h + w * 1.6)); g.quadraticCurveTo(X(x + w), Y(y + h + w * 1.1), X(x + w), Y(y + h)); } else g.arc(X(x), Y(y + h), w * k, Math.PI, 0); g.lineTo(X(x + w), Y(y)); g.fill(); };
    R('#fbf7ee', -19, 0, 38, 38);
    for (let y = 0; y < 38; y += 1.3) R('#86a497', -19, y, 38, 0.55);
    R('#e6dccb', -19, 0, 38, 1.2);
    // logge ad archetti sotto gli spioventi
    for (const [a, b, y] of [[-18, -12.4, 14.6], [-10.6, -5.8, 19.8], [-4, 4, 27.6], [5.8, 10.6, 19.8], [12.4, 18, 14.6]]) {
      R('#fbf7ee', a - 0.2, y - 0.3, b - a + 0.4, 2.2);
      for (let x = a + 0.4; x < b - 0.1; x += 0.8) arch('#4d6d62', x, y, 0.27, 1.1);
    }
    // rosone
    R('#fbf7ee', -4.4, 13.6, 8.8, 11.4); R('#5f8a78', -4.1, 14, 8.2, 10.6); R('#fbf7ee', -3.8, 14.3, 7.6, 10);
    for (let i = 0; i < 8; i++) for (const y of [14.95, 23.65]) { disc('#5f8a78', -3.3 + i * 0.943, y, 0.4); disc('#e7b04a', -3.3 + i * 0.943, y, 0.2); }
    for (let i = 0; i < 7; i++) for (const x of [-3.3, 3.3]) { disc('#5f8a78', x, 16.05 + i * 1.08, 0.4); disc('#e7b04a', x, 16.05 + i * 1.08, 0.2); }
    disc('#5f8a78', 0, 19.3, 2.95); disc('#fbf7ee', 0, 19.3, 2.75); disc('#31506f', 0, 19.3, 2.4);
    const glass = ['#d9534f', '#e7b04a', '#4b8fb5', '#5aa36f'];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; disc(glass[i % 4], Math.cos(a) * 1.75, 19.3 + Math.sin(a) * 1.75, 0.32); g.strokeStyle = '#fbf7ee'; g.lineWidth = 0.14 * k; g.beginPath(); g.moveTo(X(0), Y(19.3)); g.lineTo(X(Math.cos(a + 0.196) * 2.45), Y(19.3 + Math.sin(a + 0.196) * 2.45)); g.stroke(); }
    disc('#fbf7ee', 0, 19.3, 0.75); disc('#e7b04a', 0, 19.3, 0.45);
    // bifore e tondi delle campate laterali
    for (const [x, y, h] of [[-15.3, 6.4, 4], [-8.3, 9.8, 5], [8.3, 9.8, 5], [15.3, 6.4, 4]]) {
      arch('#5f8a78', x, y - 0.3, 1.75, h, true); arch('#fbf7ee', x, y - 0.1, 1.5, h, true);
      for (const d of [-0.68, 0.68]) arch('#33506a', x + d, y, 0.52, h - 0.4, true);
      disc('#33506a', x, y + h + 0.75, 0.42);
    }
    for (const x of [-15.3, 15.3]) { disc('#5f8a78', x, 13, 0.9); disc('#33506a', x, 13, 0.62); }
    for (const x of [-8.3, 8.3]) { disc('#5f8a78', x, 18, 1); disc('#33506a', x, 18, 0.7); }
    // portali
    for (const x of [-8.3, 8.3]) { arch('#5f8a78', x, 0, 1.9, 5, true); arch('#e7b04a', x, 0, 1.6, 4.9, true); R('#6b4330', x - 1.3, 0, 2.6, 5); }
    arch('#5f8a78', 0, 0, 3.3, 6.2); arch('#e7b04a', 0, 0, 2.9, 6.2); arch('#3f73a8', 0, 6.2, 2.4, 0); R('#6b4330', -2.1, 0, 4.2, 6); R('#4c2d20', -0.08, 0, 0.16, 6);
    for (const x of [-1.5, 0.5]) for (const y of [0.7, 2.5, 4.3]) R('#8a5a40', x, y, 1, 1.3);
    disc('#f6d9b5', 0, 7, 0.5); disc('#d9534f', -1, 6.7, 0.4); disc('#5aa36f', 1, 6.7, 0.4);
    arch('#31506f', 0, 25.4, 0.55, 1.2);
  });
}
const SALIENTI = [[-19, 15.6], [-11.8, 19.4], [-11.8, 21], [-5, 25], [-5, 28.4], [0, 33.4], [5, 28.4], [5, 25], [11.8, 21], [11.8, 19.4], [19, 15.6]];

function duomo(moving) {
  const out = [], s = new THREE.Shape();
  s.moveTo(-19, 0); for (const [x, y] of SALIENTI) s.lineTo(x, y); s.lineTo(19, 0);
  out.push(part(new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false }), STONE, { p: [0, 0, -1.62] }));
  const front = new THREE.ShapeGeometry(s), uv = front.attributes.uv, P = front.attributes.position;
  for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) + DW / 2) / DW, P.getY(i) / DW);
  // spioventi con la cornice, lesene con le edicole e le statue
  SALIENTI.slice(1).forEach((b, i) => { const a = SALIENTI[i]; if (a[0] !== b[0]) out.push(beam([a[0], a[1] + 0.3, -0.4], [b[0], b[1] + 0.3, -0.4], 0.95, MARBLE)); });
  for (const [x, h] of [[-18.6, 15.6], [-11.8, 20.6], [-4.9, 28], [4.9, 28], [11.8, 20.6], [18.6, 15.6]]) {
    for (let y = 0; y < h; y += 1.6) out.push(box(1.1, 1.6, 0.9, Math.round(y / 1.6) & 1 ? GREEN : MARBLE, x, y + 0.8, 0.3));
    out.push(box(1.7, 0.5, 1.5, MARBLE, x, h + 0.3, 0.2), ...placed(figure(STONE), x, h + 0.5, 0.3, 0, 1.15), ...[-0.65, 0.65].map((d) => cyl(0.1, 0.1, 2.9, MARBLE, x + d, h + 2, 0.7, 5)), ...placed(PINNACLE(3.4), x, h + 3.4, 0.2, 0, 1.25));
  }
  out.push(...placed(figure(GOLD), 0, 33.6, -0.4, 0, 1.3));
  out.push(part(new THREE.TorusGeometry(2.85, 0.28, 8, 32), MARBLE, { p: [0, 19.3, 0.1] }));
  // il protiro: due colonne sui leoni e la volta a botte
  for (const x of [-3.1, 3.1]) out.push(box(1.6, 0.9, 2.2, STONE2, x, 0.45, 3.2), box(1, 1, 2, MARBLE, x, 1.4, 3.2), ball(0.65, MARBLE, x, 1.9, 4.2), cyl(0.36, 0.4, 5, MARBLE, x, 4.4, 3.2, 10), box(1.2, 0.5, 1.2, STONE, x, 7, 3.2));
  const vault = { x: 0, y: 0, w: 2.7, spring: 7.2, rise: 2.7, kind: 'round' };
  out.push(...placed([wall(8, 4.2, 4, [{ ...vault, y: -0.001, spring: 0, rise: 2.7 }], MARBLE, [[0, 6.6]])], 0, 7.2, 2), ...ring({ ...vault }, 0.5, 4, [GREEN, MARBLE], 0.15), ...gable(8, 4, 2.4, 11.5, '#cfc6bb', 0.5));
  out.push(box(41, 0.3, 5.5, STONE, 0, 0.1, 2), box(39.5, 0.3, 4.2, MARBLE, 0, 0.35, 1.4));
  // navate, cappelle, tiburio e abside
  const D = 74;
  out.push(box(12, 25, D, BRICK, 0, 12.5, -D / 2 - 1.5), ...placed(gable(12, D, 4.4, 25, ROOF, 0.7, BRICK), 0, 0, -D / 2 - 1.5), box(25, 16, D - 4, BRICK2, 0, 8, -D / 2 - 1.5));
  for (const x of [-1, 1]) {
    out.push(...placed([part(new THREE.BoxGeometry(7.6, 0.5, D - 3), ROOF)], x * 9.4, 17.7, -D / 2 - 1.5), box(6.6, 12.5, D - 10, BRICK, x * 15.6, 6.25, -D / 2 + 1), box(7.4, 0.5, D - 9, ROOF, x * 15.6, 12.9, -D / 2 + 1));
    for (let i = 0; i < 9; i++) {
      const z = -8 - i * 7;
      out.push(box(0.7, 13.6, 1.3, BRICK3, x * 19, 6.8, z), box(1, 0.4, 1.7, STONE, x * 19, 13.7, z), box(0.2, 5, 1.6, '#33506a', x * 18.95, 6.4, z - 3.5), box(0.3, 0.4, 2.3, STONE, x * 18.95, 9.2, z - 3.5), box(0.3, 0.3, 2.3, STONE, x * 18.95, 3.7, z - 3.5), box(0.2, 3.4, 1.5, '#33506a', x * 6.05, 21, z - 3.5), box(0.3, 0.35, 2.1, STONE, x * 6.05, 22.9, z - 3.5));
    }
  }
  out.push(cyl(8.6, 8.6, 13, BRICK, 0, 27, -56, 8), cyl(9.2, 9.2, 0.7, STONE, 0, 33.6, -56, 8), cone(9.4, 5.6, ROOF, 0, 36.8, -56, 8), cyl(1.3, 1.3, 3, BRICK3, 0, 40.6, -56, 8), cone(1.7, 2, ROOF, 0, 43, -56, 8), ball(0.4, GOLD, 0, 44.4, -56));
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; out.push(...placed([box(1.8, 3.6, 0.3, '#33506a', 0, 0, 0), box(2.5, 0.4, 0.5, STONE, 0, 2.1, 0)], Math.sin(a) * 8, 28.4, -56 + Math.cos(a) * 8, a)); }
  // un po' più piccolo, più indietro e più a sud del vero: da chi curva in piazza si deve vedere fino al rosone
  const X = 59, Z = 34, K = 0.78, parts = placed(out, X, 0, Z, -Math.PI / 2, K);
  front.scale(K, K, K).rotateY(-Math.PI / 2).translate(X - 0.04, 0, Z);
  const face = new THREE.Mesh(front, toon({ vertexColors: false, map: duomoTexture(), side: THREE.DoubleSide }));

  // il campanile, a sinistra della facciata: mattoni, orologio, cella barocca e cupolino
  const c = [], T = 9, H = 44;
  c.push(box(T, H, T, BRICK, 0, H / 2, 0), box(T + 1, 3, T + 1, STONE2, 0, 1.5, 0));
  for (const y of [11, 20, 29, 37]) c.push(box(T + 0.5, 0.55, T + 0.5, STONE, 0, y, 0));
  c.push(box(T + 1.4, 1, T + 1.4, STONE, 0, H + 0.2, 0));
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.push(box(2, 11, 2, MARBLE, x * 3.3, H + 5.6, z * 3.3), ...placed(PINNACLE(3, STONE), x * 3.7, H + 12.6, z * 3.7));
  c.push(box(T + 1.2, 1.4, T + 1.2, STONE, 0, H + 11.8, 0), cyl(3.4, 3.6, 3.6, MARBLE, 0, H + 14.2, 0, 8), part(new THREE.SphereGeometry(3.7, 12, 7, 0, TAU, 0, Math.PI / 2), '#6f9c8d', { p: [0, H + 16, 0] }), cyl(1, 1.1, 2, MARBLE, 0, H + 20.4, 0, 8), cone(1.3, 2, '#6f9c8d', 0, H + 22.4, 0, 8), ball(0.45, GOLD, 0, H + 23.8, 0), box(0.14, 2.2, 0.14, GOLD, 0, H + 25, 0), box(1.1, 0.14, 0.14, GOLD, 0, H + 25.3, 0));
  for (let k = 0; k < 4; k++) {
    const f = [...[-1, 1].map((q) => box(1.2, H, 0.5, BRICK3, q * (T / 2 - 0.6), H / 2, T / 2)), ...clock(2.5, 0, 33, T / 2 + 0.2)];
    for (const y of [14.4, 23.4]) f.push(box(1.1, 3.6, 0.3, DARK, 0, y, T / 2), box(1.8, 0.4, 0.5, STONE, 0, y + 2, T / 2 + 0.1));
    for (let i = 0; i < 9; i++) f.push(box(0.5, 0.9, 0.4, i & 1 ? STONE : BRICK2, -4 + i, H - 0.9, T / 2 + 0.2));
    f.push(...placed([wall(4.8, 4, 1.4, [{ x: 0, y: -0.001, w: 2.1, spring: 0, rise: 2.1, kind: 'round' }], MARBLE)], 0, H + 7.2, 3.6));
    c.push(...placed(f, 0, 0, 0, (k * Math.PI) / 2));
  }
  const Q = 0.86;
  parts.push(...placed(c, 63, 0, Z - 20.5, 0, Q));
  // la campana suona da sola
  const bell = new THREE.Mesh(merge([part(new THREE.CylinderGeometry(0.7, 1.7, 2.6, 12, 1, true), '#b98a3c', { p: [0, -2, 0] }), ball(0.75, '#b98a3c', 0, -0.8, 0), box(5, 0.4, 0.4, WOOD, 0, 0, 0), ball(0.35, DARK, 0, -3.3, 0)]), toon({ side: THREE.DoubleSide }));
  bell.position.set(63, (H + 8.6) * Q, Z - 20.5);
  bell.scale.setScalar(Q);
  moving.push({ group: bell, update: (t) => { bell.rotation.x = Math.sin(t * 2.6) * 0.75; } });
  // colonna con la statua, in mezzo alla piazza
  parts.push(...placed([box(3, 0.6, 3, STONE2, 0, 0.3, 0), box(2, 1.8, 2, STONE, 0, 1.5, 0), cyl(0.5, 0.62, 7.5, MARBLE, 0, 6.1, 0, 12), box(1.5, 0.6, 1.5, STONE, 0, 10.1, 0), ...placed(figure('#d9cab4'), 0, 10.4, 0, 0, 1.2), part(new THREE.TorusGeometry(0.42, 0.07, 5, 12), GOLD, { p: [0, 13.3, 0] })], 47, 0, 6, -Math.PI / 2));
  return { parts, face };
}

// --- Santa Maria in Strada ------------------------------------------------------

function santaMaria(x, z) {
  const W = 16, top = [[W / 2, 17], [0, 23], [-W / 2, 17]], s = new THREE.Shape();
  s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); for (const [a, b] of top) s.lineTo(a, b);
  const tex = canvasTexture(640, 1024, (g, S, HH) => {
    const k = S / W, X = (q) => (q + W / 2) * k, Y = (y) => HH - y * k, R = (c, a, y, w, h) => { g.fillStyle = c; g.fillRect(X(a), Y(y + h), w * k, h * k); };
    const disc = (c, a, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(X(a), Y(y), r * k, 0, 7); g.fill(); };
    const arch = (c, a, y, w, h) => { g.fillStyle = c; g.beginPath(); g.moveTo(X(a - w), Y(y)); g.lineTo(X(a - w), Y(y + h)); g.quadraticCurveTo(X(a - w), Y(y + h + w * 1.1), X(a), Y(y + h + w * 1.6)); g.quadraticCurveTo(X(a + w), Y(y + h + w * 1.1), X(a + w), Y(y + h)); g.lineTo(X(a + w), Y(y)); g.fill(); };
    R('#c8694a', -8, 0, 16, 26);
    for (let y = 0; y < 26; y += 0.5) R('#bb5f42', -8, y, 16, 0.1);
    R('#a9533a', -8, 0, 16, 1);
    // portale
    arch('#a9533a', 0, 0, 2.5, 4.2); arch('#e58f63', 0, 0, 2.2, 4.1); arch('#f0dcb8', 0, 0, 1.75, 4); arch('#4b7fa8', 0, 4, 1.45, 0); R('#6b4330', -1.4, 0, 2.8, 4); disc('#f6d9b5', 0, 4.8, 0.45);
    for (const a of [-5.4, 5.4]) { arch('#e58f63', a, 2, 1.15, 3); arch('#33506a', a, 2.2, 0.8, 2.7); }
    // la fila di nicchie, il rosone tra le due bifore, la loggetta
    R('#e58f63', -8, 8.2, 16, 0.35);
    for (let i = 0; i < 9; i++) { arch('#f0b285', -6.6 + i * 1.65, 8.9, 0.68, 1.5); arch('#8d4331', -6.6 + i * 1.65, 8.9, 0.48, 1.4); }
    R('#e58f63', -8, 11.9, 16, 0.35);
    disc('#e58f63', 0, 14.8, 2.05); disc('#a9533a', 0, 14.8, 1.8); disc('#f0b285', 0, 14.8, 1.6); disc('#33506a', 0, 14.8, 1.3);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; g.strokeStyle = '#f0b285'; g.lineWidth = 0.13 * k; g.beginPath(); g.moveTo(X(0), Y(14.8)); g.lineTo(X(Math.cos(a) * 1.35), Y(14.8 + Math.sin(a) * 1.35)); g.stroke(); }
    disc('#f0b285', 0, 14.8, 0.35);
    for (const a of [-5, 5]) { arch('#e58f63', a, 13, 1.35, 1.9); for (const d of [-0.5, 0.5]) arch('#33506a', a + d, 13.2, 0.38, 1.6); disc('#33506a', a, 15.6, 0.24); }
    R('#e58f63', -8, 17.3, 16, 0.3);
    for (let i = 0; i < 7; i++) { const a = -3.3 + i * 1.1, h = 1.3 - Math.abs(a) * 0.12; arch('#f0b285', a, 18, 0.42, h); arch('#8d4331', a, 18, 0.28, h); }
  });
  const face = new THREE.ShapeGeometry(s), uv = face.attributes.uv, P = face.attributes.position;
  for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) + W / 2) / W, P.getY(i) / 25.6);
  const out = [part(new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: false }), BRICK2, { p: [0, 0, -1.22] })];
  out.push(beam([-W / 2 - 0.3, 17, -0.4], [0, 23.2, -0.4], 0.8, '#e58f63'), beam([W / 2 + 0.3, 17, -0.4], [0, 23.2, -0.4], 0.8, '#e58f63'));
  for (const [q, h] of [[-7.6, 17], [-3.3, 20], [3.3, 20], [7.6, 17]]) out.push(box(0.8, h, 0.6, BRICK3, q, h / 2, 0.2), ...placed(PINNACLE(3.6, '#e58f63'), q, h, 0));
  out.push(...placed(PINNACLE(4, '#e58f63'), 0, 23, 0), box(18, 0.3, 2.4, STONE2, 0, 0.1, 0.6));
  out.push(box(13, 15, 22, BRICK, 0, 7.5, -12), ...placed(gable(13, 22, 5, 15, ROOF, 0.7, BRICK), 0, 0, -12));
  // campanile a destra, con la cuspide
  const c = [box(4.6, 27, 4.6, BRICK, 0, 13.5, 0), box(5.1, 0.4, 5.1, STONE, 0, 19.5, 0), box(5.2, 0.5, 5.2, STONE, 0, 27, 0), cone(3.3, 9, '#b7a79c', 0, 31.7, 0, 8), ball(0.3, GOLD, 0, 36.3, 0)];
  for (let i = 0; i < 4; i++) c.push(...placed([...mullion({ x: 0, y: 21, w: 1.2, spring: 2.4, rise: 1.2, kind: 'round' }, 2.35, 2), box(0.6, 27, 0.3, BRICK3, -1.95, 13.5, 2.35), box(0.6, 27, 0.3, BRICK3, 1.95, 13.5, 2.35)], 0, 0, 0, (i * Math.PI) / 2));
  out.push(...placed(c, 10.4, 0, -6));
  face.rotateY(-Math.PI / 2).translate(x - 0.03, 0, z);
  return { parts: placed(out, x, 0, z, -Math.PI / 2), face: new THREE.Mesh(face, toon({ vertexColors: false, map: tex, side: THREE.DoubleSide })) };
}

// --- torri, ponti, statue --------------------------------------------------------

/** Torre di Teodolinda, sul "Port scur": la via Lambro ci passa sotto. */
function teodolinda() {
  const gate = { x: 0, y: 0, w: 11.7, spring: 4.2, rise: 5.6, kind: 'round' }, out = [wall(30, 13.6, 8.6, [gate], BRICK)];
  for (const s of [-1, 1]) {
    out.push(...ring(gate, 1, s * 4.3, [STONE, BRICK2, BRICK3], 0.2), box(30.3, 0.4, 0.4, STONE, 0, 12, s * 4.4));
    for (const x of [-1, 1]) out.push(box(3.1, 4.2, 0.3, STONE2, x * 13.35, 2.1, s * 4.4), box(1.1, 2, 0.3, DARK, x * 13.2, 7.6, s * 4.35), box(1.6, 0.35, 0.5, STONE, x * 13.2, 8.8, s * 4.4));
  }
  out.push(...merlons(30, 8.4, 13.6, BRICK, { size: 1.1, high: 1.7 }));
  const T = 12, H = 33, t = [box(T, H - 12, 8.4, BRICK, 0, (H + 12) / 2, 0)];
  for (const y of [18.5, 26.5]) t.push(box(T + 0.4, 0.45, 8.8, STONE, 0, y, 0));
  for (const s of [-1, 1]) {
    const o = [-2.8, 2.8].map((x) => ({ x, y: 20.2, w: 1, spring: 2.6, rise: 1, kind: 'round' })), q = { x: 0, y: 28, w: 1.5, spring: 1.9, rise: 1.4, kind: 'round' };
    const f = [...o.flatMap((w) => [...mullion(w, 4.25, 2), ...ring(w, 0.4, 4.2, [STONE, BRICK2], 0.25)]), ...mullion(q, 4.25, 2), ...ring(q, 0.45, 4.2, [STONE, BRICK2], 0.25), box(1, H - 12, 0.4, BRICK3, -5.5, (H + 12) / 2, 4.2), box(1, H - 12, 0.4, BRICK3, 5.5, (H + 12) / 2, 4.2)];
    // lo stemma con la corona
    f.push(box(2.4, 2.8, 0.3, '#fff8ee', 0, 15.4, 4.35), box(1.2, 2.8, 0.36, '#d92f3f', -0.6, 15.4, 4.37), ...[-0.8, 0, 0.8].map((x) => cone(0.36, 0.8, GOLD, x, 17.3, 4.4, 4)), box(2.3, 0.3, 0.4, GOLD, 0, 16.9, 4.4));
    t.push(...placed(f, 0, 0, 0, s < 0 ? Math.PI : 0));
  }
  t.push(box(T + 1.2, 0.7, 9.6, STONE, 0, H, 0), ...merlons(T + 0.8, 9.2, H + 0.3, BRICK, { size: 1.1, high: 1.9 }));
  return [...out, ...t];
}
/** Torre di mattoni o di sasso, coi merli. */
function tower(w, h, color, { roof = false } = {}) {
  const out = [box(w, h, w, color, 0, h / 2, 0), box(w + 0.5, 1.6, w + 0.5, STONE2, 0, 0.8, 0), box(w + 0.8, 0.5, w + 0.8, STONE, 0, h, 0)];
  for (let k = 0; k < 4; k++) {
    const f = [-1, 1].map((s) => box(w * 0.14, h, 0.3, BRICK3, s * w * 0.43, h / 2, w / 2));
    for (let y = h * 0.35; y < h - 2; y += h * 0.32) f.push(...mullion({ x: 0, y, w: w * 0.13, spring: 1.7, rise: w * 0.13, kind: 'round' }, w / 2 + 0.05, 2), ...ring({ x: 0, y, w: w * 0.13, spring: 1.7, rise: w * 0.13, kind: 'round' }, 0.35, w / 2, [STONE, BRICK2], 0.2));
    out.push(...placed(f, 0, 0, 0, (k * Math.PI) / 2));
  }
  out.push(...(roof ? [part(new THREE.ConeGeometry(w * 0.85, w * 0.45, 4), ROOF, { p: [0, h + w * 0.22, 0], r: [0, Math.PI / 4, 0] })] : merlons(w + 0.3, w + 0.3, h + 0.2, color, { size: 1.15, high: 1.9 })));
  return out;
}
/** Uno dei quattro leoni di marmo del ponte: accucciato, col muso verso chi arriva. */
function lion() {
  const M = MARBLE, S = '#e6dece', out = [box(2.4, 2, 4.6, '#cfc6bd', 0, 1, 0), box(2.8, 0.35, 5, STONE, 0, 2.1, 0), box(2.7, 0.4, 4.9, STONE2, 0, 0.1, 0)], y = 2.3;
  out.push(ball(1, M, 0, y + 0.95, -0.5, [0.85, 0.85, 1.75], 12), ball(0.85, M, 0, y + 0.85, -1.7, [1.15, 1, 1], 10), ball(0.95, S, 0, y + 1.75, 1, [1.05, 1.1, 0.8], 10));
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU; out.push(ico(0.42, i & 1 ? S : M, Math.sin(a) * 0.85, y + 2 + Math.cos(a) * 0.85, 1.15, [1, 1, 0.9], 0)); }
  out.push(ball(0.72, M, 0, y + 2.05, 1.5, [0.95, 1, 0.9], 10), box(0.62, 0.5, 0.6, M, 0, y + 1.85, 2.15), ball(0.17, '#a99a8c', 0, y + 2.06, 2.45), box(0.5, 0.07, 0.1, '#a99a8c', 0, y + 1.72, 2.44));
  for (const s of [-1, 1]) out.push(ball(0.11, '#7b6d63', s * 0.32, y + 2.3, 2.05), ball(0.22, M, s * 0.6, y + 2.75, 1.25), box(0.46, 0.42, 2.1, M, s * 0.55, y + 0.22, 1.7), ball(0.33, M, s * 0.55, y + 0.26, 2.75, [1, 0.8, 1.2]), box(0.42, 0.42, 1.6, M, s * 1, y + 0.22, -1.2));
  out.push(beam([0.7, y + 0.5, -2.3], [1.15, y + 0.3, -1], 0.2, S), ball(0.28, S, 1.15, y + 0.35, -0.8));
  return out;
}
/** San Gerardo dei Tintori attraversa il Lambro in piena sul suo mantello. Intorno, i lumini della festa. */
function sanGerardo() {
  const g = new FlatPaint(), N = 14;
  for (let i = 0; i < N; i++) for (let j = 0; j < 6; j++) { // il mantello, gonfio come una zattera
    const P = (a, b) => { const u = (a / N) * TAU, r = b / 6; return [Math.sin(u) * r * 3.4, 0.25 + r * r * 0.7 + Math.sin(u * 5) * 0.14 * r, Math.cos(u) * r * 4.4]; };
    g.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), (i + j) & 1 ? '#8c3f4c' : '#a04a58');
  }
  const R = '#7a5a48';
  return [g.geometry(true), cone(1.15, 3.6, R, 0, 2.1, 0, 9), cyl(0.55, 0.8, 1.7, R, 0, 3.6, 0, 9), box(1.5, 0.25, 1, '#c9a36b', 0, 2.9, 0), ball(0.55, '#f3cba8', 0, 5, 0), ball(0.5, '#e9e4dc', 0, 4.65, 0.22, [0.9, 1, 0.7]), ball(0.58, '#d9d3ca', 0, 5.18, -0.12, [1, 0.8, 1]),
    beam([0.7, 4.1, 0.1], [1.5, 4.9, 0.9], 0.32, R), ball(0.22, '#f3cba8', 1.55, 5, 0.95), beam([1.55, 1, 1], [1.55, 6.4, 0.95], 0.13, WOOD), beam([-0.7, 4.1, 0.1], [-1, 3.2, 0.9], 0.32, R),
    ...[0, 1, 2, 3].map((k) => ball(0.13, '#d92f3f', -1 + (k % 2) * 0.24, 3.1 - (k >> 1) * 0.24, 1.1)), part(new THREE.TorusGeometry(0.75, 0.09, 6, 18), GOLD, { p: [0, 5.3, -0.45] })];
}
/** Monumento ai Caduti: gradoni di granito, il groppo di soldati di bronzo e la Vittoria alata in cima. */
function caduti() {
  const G = ['#cfc6bd', '#c3b9af'], out = [0, 1, 2].map((i) => box(15 - i * 2.6, 0.7, 13 - i * 2.4, G[i & 1], 0, 0.35 + i * 0.7, 0));
  out.push(box(6, 6, 5, '#d9d0c6', 0, 5, 0), box(6.6, 0.6, 5.6, G[1], 0, 8.1, 0), box(3.4, 7, 3, '#d9d0c6', 0, 11.6, -0.4), box(3.9, 0.5, 3.5, G[1], 0, 15.2, -0.4), box(3.4, 1.2, 0.2, BRONZE, 0, 6.4, 2.55));
  for (const [x, y, z, a, k] of [[-3.4, 2.1, 3, 0.4, 1.7], [-1.6, 2.1, 4, 0.1, 1.8], [0.4, 2.1, 4.2, -0.2, 1.9], [2.2, 2.1, 3.8, -0.4, 1.7], [3.8, 2.1, 2.6, -0.8, 1.6], [-2.2, 8.4, 1.7, 0.3, 1.6], [-0.6, 8.4, 2.2, 0, 1.8], [1.2, 8.4, 2, -0.3, 1.7], [2.4, 8.4, 1, -0.6, 1.5]]) out.push(...placed(figure(BRONZE), x, y, z, a, k));
  out.push(beam([-0.6, 9, 2.4], [1.4, 14.4, 2.2], 0.18, BRONZE), box(2, 1.3, 0.1, '#5f9480', 2.2, 13.9, 2.2));
  const V = [...figure(BRONZE), ...[-1, 1].flatMap((s) => [box(0.3, 2.6, 0.9, '#5f9480', s * 0.75, 2.4, -0.35, [0.3, 0, s * -0.55]), box(0.25, 1.8, 0.7, BRONZE, s * 1.25, 2.6, -0.5, [0.3, 0, s * -0.8])]), part(new THREE.TorusGeometry(0.35, 0.08, 6, 12), GOLD, { p: [0.75, 2.75, 0.4] })];
  return [...out, ...placed(V, 0, 15.4, -0.4, 0, 2.1)];
}
/** La Fontana delle Rane di piazza Roma. */
function frogFountain() {
  const out = [cyl(3.4, 3.6, 0.8, STONE, 0, 0.4, 0, 16), cyl(3, 3, 0.1, '#6cc6d8', 0, 0.8, 0, 16), cyl(0.5, 0.8, 1.6, STONE2, 0, 1.4, 0, 8), cyl(1.4, 0.5, 0.5, STONE, 0, 2.3, 0, 12), ...placed(figure(BRONZE), 0, 2.5, 0, 0, 0.9)];
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; out.push(...placed([ball(0.42, '#5aa84e', 0, 0.3, 0, [1, 0.75, 1.2]), ball(0.3, '#6fbf5c', 0, 0.55, 0.35), ...[-1, 1].flatMap((s) => [ball(0.13, '#f7f3a8', s * 0.17, 0.8, 0.42), ball(0.24, '#4c9242', s * 0.42, 0.2, -0.2, [0.8, 0.7, 1.4])])], Math.sin(a) * 3.1, 0.8, Math.cos(a) * 3.1, a + Math.PI, 1.3)); }
  return out;
}
/** La Corona Ferrea, sospesa sul traguardo: sei piastre d'oro con smalti, rosette e gemme. */
function ironCrown(r) {
  const out = [], GEM = ['#d92f3f', '#2f6fd0', '#2fa35a', '#7a48c8'];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU, w = r * 1.02, P = [box(w, 1.7, 0.24, '#ffce3a', 0, 0, 0), box(w, 0.16, 0.36, '#e09a1c', 0, 0.8, 0), box(w, 0.16, 0.36, '#e09a1c', 0, -0.8, 0), box(0.2, 1.8, 0.4, '#e09a1c', w / 2, 0, 0)];
    for (const [x, y] of [[-0.3, 0.38], [0.3, 0.38], [-0.3, -0.38], [0.3, -0.38]]) P.push(box(w * 0.34, 0.5, 0.3, '#2f8f7a', x * w * 0.78, y, 0), ball(0.13, '#fff8ee', x * w * 0.78, y, 0.2));
    P.push(ball(0.3, GEM[i % 4], 0, 0, 0.18, [1, 1, 0.7]), ball(0.17, GEM[(i + 1) % 4], 0, 0.55, 0.2), ball(0.17, GEM[(i + 2) % 4], 0, -0.55, 0.2));
    out.push(...placed(P, Math.sin(a) * r * 0.9, 0, Math.cos(a) * r * 0.9, a));
  }
  out.push(part(new THREE.TorusGeometry(r * 0.86, 0.1, 6, 30), '#8d8f98', { r: [Math.PI / 2, 0, 0] })); // il cerchio di ferro che le dà il nome
  return out;
}

/** Tutti i monumenti. `moving`: i pezzi che si muovono, da passare ad `alive`. */
export function landmarks({ track, height }) {
  const group = new THREE.Group(), moving = [], toonD = toon({ side: THREE.DoubleSide });
  const add = (list) => { const m = new THREE.Mesh(merge(list.map((g) => (g.index ? g.toNonIndexed() : g))), toonD); group.add(m); return m; };
  // l'Arengario segue la direzione vera della scorciatoia, che gli passa sotto
  const u0 = track.cutAt(0.68), u1 = track.cutAt(0.84), ax = Math.atan2(u1.x - u0.x, u1.z - u0.z);
  add(placed(arengario(), (u0.x + u1.x) / 2, -0.12, (u0.z + u1.z) / 2, ax));
  const D = duomo(moving);
  add(D.parts); group.add(D.face);
  const sm = track.at(50, 11 + 2.6), S = santaMaria(sm.x, sm.z);
  add(S.parts); group.add(S.face);
  const td = track.at(1094, 0);
  add(placed(teodolinda(), td.x, -0.12, td.z, td.a));
  add(placed(tower(8.6, 19, '#b98a72', { roof: true }), 110, -0.12, 1));
  add(placed(tower(8, 14.5, BRICK), 58.5, height(58.5, 380), 380));
  // ponte dei Leoni: quattro leoni sui plinti, agli angoli, col muso verso chi arriva
  const lions = [];
  for (const s of [1012, 1054]) for (const sd of [-1, 1]) { const p = track.at(s, sd * 13.4); lions.push(...placed(lion(), p.x, Math.max(-0.1, track.at(s, 0).y - 0.6), p.z, s < 1030 ? p.a + Math.PI : p.a, 1.25)); }
  add(lions);
  add(placed(caduti(), -106, -0.12, 25, Math.PI / 2, 1.05));
  add(placed(frogFountain(), 14, -0.12, -90));
  // Municipio: il portico in mezzo alla facciata, il balcone con le bandiere e l'orologio
  const mu = [];
  const M = Array.from({ length: 5 }, (_, i) => ({ x: -8.8 + i * 4.4, y: 0, w: 1.6, spring: 3.6, rise: 1.6, kind: 'round' }));
  mu.push(wall(24, 15.5, 2.2, M, STONE, [[4, 15.5], [4, 19.5], [-4, 19.5], [-4, 15.5]]), ...M.flatMap((o) => ring(o, 0.45, 1.1, [MARBLE, STONE2], 0.18)), box(24.4, 0.5, 2.8, MARBLE, 0, 6.3, 0.2), box(24.4, 0.6, 2.9, MARBLE, 0, 15.5, 0.2), box(9, 0.6, 2.9, MARBLE, 0, 19.6, 0.2), ...clock(1.4, 0, 17.4, 1.2));
  for (let i = 0; i < 5; i++) mu.push(box(2.4, 4.4, 0.3, '#c9bca8', M[i].x, 10.5, 1.1), box(1.8, 3.9, 0.4, '#46697f', M[i].x, 10.4, 1.15), box(3, 0.4, 0.8, MARBLE, M[i].x, 13, 1.3), cyl(0.3, 0.34, 8, MARBLE, M[i].x - 2.2, 10.9, 1.3, 8));
  mu.push(box(8, 0.4, 1.8, MARBLE, 0, 7.1, 2), box(8, 1, 0.2, MARBLE, 0, 7.8, 2.8));
  add(placed(mu, -86, -0.12, -34.4, 0.03));
  // mulino Colombo, sulla roggia
  add(placed([box(9, 9, 14, '#f0d2a8', 0, 4.5, 0), ...gable(9, 14, 3.4, 9, ROOF, 0.7, '#f0d2a8'), box(0.3, 1.8, 1.4, WOOD, 4.5, 5.6, 3.6), box(0.3, 1.8, 1.4, WOOD, 4.5, 5.6, -3.6), box(0.3, 1.2, 1.2, DARK, 4.55, 1.2, 0)], 289, -0.12, -224, 0));
  const wheel = [part(new THREE.TorusGeometry(3.6, 0.2, 6, 24), WOOD, { p: [0, 0, 0.8] }), part(new THREE.TorusGeometry(3.6, 0.2, 6, 24), WOOD, { p: [0, 0, -0.8] }), cyl(0.3, 0.3, 2.4, '#6f4430', 0, 0, 0, 8, [Math.PI / 2, 0, 0])];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; wheel.push(...placed([box(0.16, 3.5, 0.2, WOOD, 0, 1.8, 0.8), box(0.16, 3.5, 0.2, WOOD, 0, 1.8, -0.8), box(0.9, 0.12, 1.7, '#a3683f', 0, 3.6, 0)].map((g) => g.rotateZ(a)), 0, 0, 0)); }
  const wm = new THREE.Mesh(merge(wheel), toon());
  wm.position.set(295.2, -1, -224); wm.rotation.y = Math.PI / 2;
  moving.push({ group: wm, update: (t) => { wm.rotation.z = -t * 0.8; } });
  // San Gerardo sul fiume
  const sg = add(sanGerardo()), lum = [];
  for (let i = 0; i < 22; i++) { const a = i * 2.4, r = 5 + (i % 5) * 1.1; lum.push(cyl(0.22, 0.26, 0.4, '#fff3cf', Math.sin(a) * r * 0.62, 0.2, Math.cos(a) * r * 1.5, 6), cone(0.12, 0.35, '#ff9a2e', Math.sin(a) * r * 0.62, 0.55, Math.cos(a) * r * 1.5, 5)); }
  const lm = new THREE.Mesh(merge(lum), new THREE.MeshBasicMaterial({ vertexColors: true }));
  sg.scale.setScalar(1.35);
  moving.push({ group: lm, update: (t) => { const y = -3.8 + Math.sin(t * 1.3) * 0.12; sg.position.set(298, y, -149); sg.rotation.set(Math.sin(t * 0.9) * 0.05, 0.6 + Math.sin(t * 0.4) * 0.12, Math.cos(t * 1.1) * 0.05); lm.position.set(298, y + 0.05, -149); lm.rotation.y = 0.45; } });
  // traguardo: portale di marmo con la Corona Ferrea
  const st = track.at(0, 0), gx = [];
  for (const s of [-1, 1]) gx.push(box(1.5, 0.8, 1.5, STONE2, s * 12.6, 0.4, 0), cyl(0.5, 0.6, 9, MARBLE, s * 12.6, 5.2, 0, 12), box(1.6, 0.7, 1.6, STONE, s * 12.6, 10, 0), ball(0.7, GOLD, s * 12.6, 11, 0));
  gx.push(box(27, 0.5, 0.7, IRON, 0, 10.2, 0), box(27, 0.3, 0.6, GOLD, 0, 8, 0));
  add(placed(gx, st.x, 0, st.z, st.a));
  hang(group, 'MONZA CENTRO', 17, 2, st.x, 9.1, st.z, st.a, { both: true, bg: '#d92f3f', fg: '#fff8ee', edge: '#ffc62b' });
  const crown = new THREE.Mesh(merge(ironCrown(3.1)), toon());
  crown.position.set(st.x, 12.6, st.z);
  moving.push({ group: crown, update: (t) => { crown.rotation.y = t * 0.45; crown.position.y = 12.7 + Math.sin(t * 1.4) * 0.2; } });
  return { group, moving };
}
