import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import {
  additive, alive, arrowBoards, ball, beam, bends, birds, bobToon, box, Cloth, clothMaterial, cone, cyl, drift, fallMaterial, flatMesh, glowMesh, hang, hopToon, ico, outside, placed,
  risers, scatter, still, swayToon, TAU, toonMesh, waterMaterial,
} from './scenery.js';

// Bagno, tutto quello che non è strada: una stanza vista ad altezza di giocattolo in una mattina di sole.
// Paperelle in tribuna sulle spugne, il gatto di casa che segue la gara con lo sguardo, la lavatrice che gira,
// il trenino, le bolle di sapone, i pesci dipinti sulle piastrelle e la luce che entra dalla finestra.

const F = -14; // il pavimento
const DUCKS = ['#ffd21f', '#ffd21f', '#ffd21f', '#ff9ac4', '#7fd4ff', '#ffffff', '#a8e86a'];
const PARTY = ['#ff5a7a', '#ffd21f', '#4fc3f7', '#ffffff', '#8fe07a', '#ff9a4a', '#b58cff'];

/** Pittura piatta su una parete: `W(u, y, d)` è il punto a `u` metri lungo il muro, alto `y`, staccato di `d`. */
const oval = (paint, W, u, y, rx, ry, col, d, n = 16) => {
  for (let i = 0; i < n; i += 2) { const P = (k) => W(u + Math.cos((k / n) * TAU) * rx, y + Math.sin((k / n) * TAU) * ry, d); paint.quad(W(u, y, d), P(i), P(i + 1), P(i + 2), col); }
};
const shape = (paint, W, pts, col, d) => { for (let i = 1; i + 1 < pts.length; i += 2) { const q = pts[Math.min(i + 2, pts.length - 1)]; paint.quad(W(...pts[0], d), W(...pts[i], d), W(...pts[i + 1], d), W(...q, d), col); } };
function fish(paint, W, u, y, k, dir, a, b) {
  const x = (v) => u + v * k * dir;
  shape(paint, W, [[x(-0.7), y], [x(-1.75), y + 0.75 * k], [x(-1.45), y], [x(-1.75), y - 0.75 * k]], b, 0.3);
  shape(paint, W, [[x(-0.5), y + 0.5 * k], [x(-0.35), y + 1.05 * k], [x(0.35), y + 0.6 * k]], b, 0.3);
  oval(paint, W, u, y, k, k * 0.68, a, 0.6);
  for (const q of [-0.42, 0.02]) shape(paint, W, [[x(q - 0.1), y + 0.5 * k], [x(q + 0.12), y + 0.5 * k], [x(q + 0.12), y - 0.5 * k], [x(q - 0.1), y - 0.5 * k]], b, 0.9);
  oval(paint, W, x(0.55), y + 0.14 * k, 0.2 * k, 0.2 * k, '#ffffff', 1.2, 10); oval(paint, W, x(0.6), y + 0.14 * k, 0.11 * k, 0.11 * k, '#241b3d', 1.5, 8);
}
function duckPaint(paint, W, u, y, k, dir) {
  const x = (v) => u + v * k * dir;
  shape(paint, W, [[x(1.05), y + 1.1 * k], [x(1.65), y + 0.95 * k], [x(1.05), y + 0.75 * k]], '#ff8a2a', 0.3);
  shape(paint, W, [[x(-0.6), y], [x(-1.5), y + 0.75 * k], [x(-0.3), y + 0.4 * k]], '#ffd21f', 0.3);
  oval(paint, W, u, y, k, 0.62 * k, '#ffd21f', 0.6); oval(paint, W, x(0.65), y + 0.95 * k, 0.55 * k, 0.55 * k, '#ffd21f', 0.6);
  oval(paint, W, x(-0.15), y + 0.05 * k, 0.5 * k, 0.32 * k, '#ffb01f', 0.9); oval(paint, W, x(0.8), y + 1.08 * k, 0.12 * k, 0.12 * k, '#241b3d', 0.9, 8);
}
function star(paint, W, u, y, k, col) { for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.3, P = (t, r) => [u + Math.sin(t) * r * k, y + Math.cos(t) * r * k]; paint.quad(W(u, y, 0.6), W(...P(a - 0.63, 0.45), 0.6), W(...P(a, 1), 0.6), W(...P(a + 0.63, 0.45), 0.6), col); } }

/** Le pareti: fregi dipinti sulle piastrelle, carta da parati a righe, la finestra col giardino. */
function walls(ROOM, time) {
  const g = new THREE.Group(), paint = new FlatPaint(), rng = makeRng(21), { x0, x1, z0, z1, top } = ROOM, mid = F + 110;
  const sides = [[(u, y, d) => [u, y, z0 + d], x0, x1], [(u, y, d) => [u, y, z1 - d], x0, x1], [(u, y, d) => [x0 + d, y, u], z0, z1], [(u, y, d) => [x1 - d, y, u], z0, z1]];
  // dove c'è già qualcosa appeso (finestra, porta, specchio, asciugamano) il muro resta com'è
  const taken = [[], [[-752, -528, 88, 214]], [[398, 482, F, F + 180], [-104, 24, F + 40, F + 126]], [[200, 380, F + 90, F + 212], [186, 394, F, F + 80]]];
  sides.forEach(([W, a, b], w) => {
    const free = (u, y, r) => !taken[w].some(([p, q, y0, y1]) => u + r > p && u - r < q && y + r > y0 && y - r < y1);
    const R = (u0, u1, y0, y1, c, d) => paint.quad(W(u0, y0, d), W(u1, y0, d), W(u1, y1, d), W(u0, y1, d), c);
    for (let u = a; u < b - 1; u += 20) { if (!free(u + 5, 160, 6)) continue; R(u, u + 10, mid, top - 5, '#ffe2bd', 0.35); R(u + 3.6, u + 6.4, mid, top - 5, '#ffd3a0', 0.6); }
    R(a, b, mid - 9, mid, '#2fa3b8', 0.5); R(a, b, mid, mid + 1.6, '#ffffff', 0.8); R(a, b, mid - 10.6, mid - 9, '#ffffff', 0.8); R(a, b, top - 7, top, '#ffffff', 0.8); R(a, b, F, F + 5, '#2fa3b8', 0.8);
    for (let u = a + 5, i = 0; u < b - 4; u += 10, i++) oval(paint, W, u, mid - 4.5, 2.4, 2.4, i & 1 ? '#ffd21f' : '#ffffff', 0.8, 8);
    // il mare dipinto: onde in basso, alghe, stelle e pesci
    for (let u = a, i = 0; u < b - 1; u += 10, i++) { const h = [6, 11][i & 1], h2 = [11, 6][i & 1]; paint.quad(W(u, F + 5, 0.35), W(u + 10, F + 5, 0.35), W(u + 10, F + 9 + h2, 0.35), W(u, F + 9 + h, 0.35), '#5cc4d8'); paint.quad(W(u, F + 5, 0.6), W(u + 10, F + 5, 0.6), W(u + 10, F + 3 + h, 0.6), W(u, F + 3 + h2, 0.6), '#3bb0c8'); }
    for (let u = a + 40; u < b - 40; u += 62 + rng() * 30) {
      const y = F + 34 + rng() * 46, k = 9 + rng() * 9, r = rng(), dir = rng() < 0.5 ? 1 : -1;
      if (!free(u, y, k * 1.5)) continue;
      if (r < 0.68) fish(paint, W, u, y, k, dir, ...[['#ff8a4a', '#ffffff'], ['#ffd21f', '#ff8a4a'], ['#ff7fae', '#ffffff'], ['#5a8ff0', '#ffd21f'], ['#8f6fe0', '#ff9ac4']][Math.floor(rng() * 5)]);
      else if (r < 0.84) duckPaint(paint, W, u, y - 6, k * 0.9, dir); else star(paint, W, u, y - 8, k * 0.8, rng() < 0.5 ? '#ff7f5a' : '#ffd21f');
      for (let i = 0; i < 4; i++) oval(paint, W, u + (rng() - 0.5) * 40, y + 8 + rng() * 16, 1 + rng() * 1.6, 1 + rng() * 1.6, '#ffffff', 0.3, 8);
    }
    for (let u = a + 14; u < b - 10; u += 30 + rng() * 60) for (let k = 0; k < 3; k++) { const h = 16 + rng() * 22, x = u + k * 4; shape(paint, W, [[x - 1.6, F + 5], [x - 3, F + 5 + h * 0.5], [x + (k - 1) * 3, F + 5 + h], [x + 3, F + 5 + h * 0.5], [x + 1.6, F + 5]], k & 1 ? '#3fae7a' : '#57c78a', 0.9); }
  });
  g.add(flatMesh(paint, 1.4));

  // la finestra: cielo, sole, colline e una casetta, a strati sottili dietro il telaio
  const win = { x: -640, y: 150, w: 190, h: 100 }, view = new FlatPaint(), W = (u, y, d) => [win.x + u, win.y + y, z1 - 0.9 - d], hw = win.w / 2, hh = win.h / 2;
  for (let i = 0; i < 10; i++) { const c = `#${new THREE.Color('#d8f3ff').lerp(new THREE.Color('#5cb6f5'), i / 9).getHexString()}`; view.quad(W(-hw, -hh + i * 10, 0), W(hw, -hh + i * 10, 0), W(hw, -hh + (i + 1) * 10, 0), W(-hw, -hh + (i + 1) * 10, 0), c); }
  oval(view, W, 48, 22, 19, 19, '#ffeeb0', 0.1, 24); oval(view, W, 48, 22, 13, 13, '#fffbe6', 0.2, 24);
  const hill = (y, amp, f, ph, c, d) => { for (let i = 0; i < 24; i++) { const u0 = -hw + (i * win.w) / 24, u1 = u0 + win.w / 24, H = (u) => y + Math.sin(u * f + ph) * amp; view.quad(W(u0, -hh, d), W(u1, -hh, d), W(u1, H(u1), d), W(u0, H(u0), d), c); } };
  hill(-12, 9, 0.045, 0.5, '#8fc7e8', 0.3); hill(-22, 8, 0.04, 2.4, '#86d47a', 0.4); hill(-34, 6, 0.05, 4, '#62bf5c', 0.5);
  for (const [u, y, k] of [[-70, -26, 1], [-56, -30, 0.8], [10, -33, 0.9], [74, -30, 1.1], [60, -36, 0.7]]) { view.quad(W(u - k, y - 6, 0.6), W(u + k, y - 6, 0.6), W(u + k, y + 4, 0.6), W(u - k, y + 4, 0.6), '#8a5a3c'); oval(view, W, u, y + 9 * k, 8 * k, 9 * k, '#3f9f56', 0.7); oval(view, W, u - 2, y + 12 * k, 4 * k, 5 * k, '#6cc76a', 0.8); }
  view.quad(W(-34, -28, 0.7), W(-16, -28, 0.7), W(-16, -14, 0.7), W(-34, -14, 0.7), '#fff3df'); shape(view, W, [[-37, -14], [-25, -4], [-13, -14]], '#e0557f', 0.8); view.quad(W(-28, -28, 0.8), W(-23, -28, 0.8), W(-23, -19, 0.8), W(-28, -19, 0.8), '#8a5a3c');
  g.add(flatMesh(view, 1));
  const puff = new FlatPaint();
  for (const [u, y, k] of [[0, 0, 1], [70, 10, 0.7]]) for (const [a, b, r] of [[0, 0, 8], [9, -2, 6], [-9, -2, 6]]) oval(puff, (p, q) => [p, q, 0], u + a * k, y + b * k, r * k, r * k * 0.7, '#ffffff', 0);
  const clouds = new THREE.Mesh(puff.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  clouds.position.set(win.x, win.y + 26, z1 - 1.75);
  g.add(clouds);
  // tende e raggi di sole
  const drape = new FlatPaint();
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const X = (k) => win.x + s * (hw + 26 - k * 3.4), Z = (k) => z1 - 4 - (k & 1) * 3.4; drape.quad([X(i), 82, Z(i)], [X(i + 1), 82, Z(i + 1)], [X(i + 1), 211, Z(i + 1)], [X(i), 211, Z(i)], i % 4 < 2 ? '#ff7f9a' : '#ffa9bb'); }
  g.add(still(new THREE.Mesh(drape.geometry(true), swayToon(time, 0.0006))));
  const rays = [], slope = [0.12, -1, -1.5];
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
    const p = new FlatPaint(), y = 110 + k * 26, L = y - F, c = new THREE.Color();
    for (let i = 0; i < 9; i++) { const P = (u, f) => [win.x + u + slope[0] * L * f, y - L * f, z1 - 4 + slope[2] * L * f]; const f0 = i / 9, f1 = (i + 1) / 9; p.quad(P(s < 0 ? -hw : 3, f0), P(s < 0 ? -3 : hw, f0), P(s < 0 ? -3 : hw, f1), P(s < 0 ? -hw : 3, f1), `#${c.set('#ffdf9a').multiplyScalar(0.05 * (1 - f0) ** 1.3).getHexString()}`); }
    rays.push(p.geometry());
  }
  g.add(still(new THREE.Mesh(merge(rays), additive({ vertexColors: true, fog: false }))));
  const pool = new FlatPaint();
  for (const [a, b] of [[-hw, -3], [3, hw]]) for (const [y0, y1] of [[101, 147], [153, 199]]) { const P = (u, y) => { const L = y - F; return [win.x + u + slope[0] * L, F + 0.12, z1 - 4 + slope[2] * L]; }; pool.quad(P(a, y0), P(b, y0), P(b, y1), P(a, y1), '#3a2d14'); }
  g.add(still(new THREE.Mesh(pool.geometry(), additive({ vertexColors: true, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20 }))));
  return { group: g, update(t) { clouds.position.x = win.x - 60 + ((t * 0.7) % 60); } };
}

/** Il gatto di casa, seduto in mezzo alla stanza: la testa segue chi guarda, la coda ondeggia, ogni tanto ammicca. */
function cat(x, z, k, a) {
  const g = new THREE.Group(), O = '#ff9d4a', D = '#e87a2a', W = '#fff3e2', mat = toon();
  g.add(toonMesh([ico(14, O, 0, 13, -2, [1, 0.95, 1.15], 2), ico(10.5, O, 0, 26, 4, [0.95, 1.25, 0.9], 2), ico(8, W, 0, 24, 8.4, [0.75, 1.25, 0.7], 2),
    ...[-1, 1].flatMap((s) => [cyl(2.7, 3.2, 20, O, s * 5, 10, 11, 10), ico(3.8, W, s * 5, 2, 13.2, [1, 0.65, 1.35]), ico(8, O, s * 10.5, 7, 2, [0.75, 0.95, 1.3]), ico(3.6, W, s * 11.5, 1.8, 11, [1, 0.6, 1.4]), box(2.5, 1.4, 8, D, s * 11.6, 22, -1, [0.2, 0, s * -0.5]), box(2.5, 1.4, 8, D, s * 12.6, 17, -3, [0.2, 0, s * -0.4])]),
    part(new THREE.TorusGeometry(7.4, 1.1, 8, 20), '#e0355a', { p: [0, 35, 5.4], r: [1.45, 0, 0] }), ball(2.2, '#ffd21f', 0, 32.6, 13)]));
  const head = new THREE.Group();
  head.add(toonMesh([ico(10.5, O, 0, 0, 0, [1.14, 0.95, 0.95], 2), ico(4, W, -2.3, -3.6, 8.2, [1, 0.8, 0.8]), ico(4, W, 2.3, -3.6, 8.2, [1, 0.8, 0.8]), part(new THREE.OctahedronGeometry(1.3, 0), '#ff7f9a', { p: [0, -1.2, 11.2], s: [1.2, 0.8, 0.7] }),
    ...[-1, 1].flatMap((s) => [cone(4.4, 9, O, s * 7.4, 9.6, -0.6, 4, [0, Math.PI / 4, s * -0.32]), cone(2.6, 6, '#ffb0a8', s * 7.2, 9, 0.9, 4, [0, Math.PI / 4, s * -0.32]), ...[-0.25, 0, 0.25].map((r) => box(9, 0.22, 0.22, '#ffffff', s * 10, -3.4 + r * 5, 8, [0, s * -0.3, s * r]))]),
    ...[-3, 0, 3].map((q) => box(1.4, 5, 1.6, D, q, 7.6, 6.2, [-0.7, 0, 0]))]));
  const eyes = toonMesh([-1, 1].flatMap((s) => [ico(2.7, '#c8f07a', s * 4.6, 1.8, 7.9, [1, 1.1, 0.5]), ico(1.7, '#201638', s * 4.6, 1.8, 8.8, [0.7, 1.2, 0.4]), ico(0.6, '#ffffff', s * 4.2, 2.9, 9.5, [1, 1, 0.4], 0)]));
  head.add(eyes); head.position.set(0, 44, 7);
  const tail = Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(ico(3.4 - i * 0.13, i > 6 ? W : i & 1 ? D : O, 0, 0, 0, [1, 1, 1.25]), mat); g.add(m); return m; });
  g.add(head);
  g.position.set(x, F, z); g.rotation.y = a; g.scale.setScalar(k);
  let yaw = 0, pitch = 0;
  return { group: g, update(t) {
    tail.forEach((m, i) => { const u = i / 8, b = 2.6 + u * 1.7 + Math.sin(t * 1.3 - u * 2) * 0.35 * u, r = 15 + i * 1.5; m.position.set(Math.sin(b) * r, 3 + u * u * 9 + Math.sin(t * 1.9 - u * 3) * 2.2 * u, -2 + Math.cos(b) * r); });
    eyes.scale.y = (t % 4.3) < 0.14 ? 0.08 : 1; eyes.position.y = eyes.scale.y < 1 ? 1.6 : 0;
    head.rotation.set(pitch + Math.sin(t * 0.9) * 0.03, yaw, Math.sin(t * 0.7) * 0.05);
  }, look(e) {
    const dx = e.x - x, dz = e.z - z, w = Math.atan2(Math.sin(Math.atan2(dx, dz) - a), Math.cos(Math.atan2(dx, dz) - a));
    yaw += (Math.max(-1.35, Math.min(1.35, w)) - yaw) * 0.05; pitch += (Math.min(0.75, Math.atan2(F + 44 * k - e.y, Math.hypot(dx, dz)) * 0.8) - pitch) * 0.05;
  } };
}

/** Trenino di latta su un anello di binari, con il castello di cubi in mezzo. */
function train(x, z, R, solid) {
  const g = new THREE.Group(), cars = [], C = ['#e0355a', '#ffd21f', '#4fc3f7', '#8fe07a', '#b58cff'];
  for (const r of [R - 2.6, R + 2.6]) solid.push(part(new THREE.TorusGeometry(r, 0.4, 4, 64), '#aab6c4', { p: [x, F + 1.1, z], r: [Math.PI / 2, 0, 0] }));
  for (let i = 0; i < 56; i++) { const a = (i / 56) * TAU; solid.push(box(9, 0.8, 2, '#b9794a', x + Math.sin(a) * R, F + 0.5, z + Math.cos(a) * R, [0, a + Math.PI / 2, 0])); }
  const wheels = (n) => [-1, 1].flatMap((s) => Array.from({ length: n }, (_, i) => cyl(1.7, 1.7, 0.8, '#3b2f63', s * 3.4, 1.7, -4 + (i * 8) / (n - 1), 10, [0, 0, Math.PI / 2])));
  for (let i = 0; i < 5; i++) {
    const parts = i ? [box(7, 5.5, 11, C[i], 0, 5, 0), box(7.6, 0.8, 11.6, '#ffffff', 0, 8, 0), ...wheels(2), ...(i & 1 ? [ball(2.6, '#ffd21f', 0, 9.8, 0), ball(1.8, '#ffd21f', 0, 12.4, 1.6), cone(0.7, 1.6, '#ff8a2a', 0, 12.2, 3.8, 5, [Math.PI / 2, 0, 0])] : [ball(2.8, '#ff9ac4', -1.6, 9.4, -2), ball(2.8, '#ffffff', 1.4, 9.4, 1.8)])]
      : [cyl(3.4, 3.4, 9, C[0], 0, 6, 2.6, 14, [Math.PI / 2, 0, 0]), box(7.4, 10, 5.4, C[0], 0, 7.6, -4), box(8.6, 1, 7, '#ffd21f', 0, 13, -4), cyl(1.8, 1.1, 4.4, '#3b2f63', 0, 11, 5, 10), cyl(3.6, 3.6, 0.8, '#ffd21f', 0, 6, 7.2, 14, [Math.PI / 2, 0, 0]), ball(1.2, '#fff6c8', 0, 6, 7.8), box(5, 3.4, 5.6, '#bfe9ff', 0, 9.6, -4), ...wheels(3)];
    const m = toonMesh(parts); cars.push(m); g.add(m);
  }
  const cube = (cx, cy, cz, c, a = 0) => solid.push(...placed([box(12, 12, 12, c, 0, 0, 0), box(8, 8, 12.4, '#fff6ea', 0, 0, 0), box(12.4, 8, 8, '#fff6ea', 0, 0, 0), part(new THREE.OctahedronGeometry(3, 0), c, { p: [0, 0, 6.2], s: [1, 1, 0.2] })], x + cx, F + cy, z + cz, a));
  [[-14, 6, 0, 0], [14, 6, 0, 1], [0, 6, -14, 2], [-13, 18, 0, 3], [13, 18, 0, 4], [0, 24, 0, 1], [-1, 6, 14, 0]].forEach(([a, b, c, i], j) => cube(a, b, c, C[i], j * 0.3));
  for (const s of [-13, 13]) solid.push(cone(8, 12, '#e0355a', x + s, F + 30, z, 4, [0, 0.8, 0])); solid.push(cone(8, 13, '#4f7ff0', x, F + 36.5, z, 4, [0, 0.4, 0]));
  return { group: g, update(t) { cars.forEach((m, i) => { const a = t * 0.24 - (i * 13.5) / R; m.position.set(x + Math.sin(a) * R, F + 1.2, z + Math.cos(a) * R); m.rotation.y = a + Math.PI / 2; }); } };
}

/** La lavatrice: il cestello gira e i calzini si inseguono dietro l'oblò. */
function washer(x, z, solid, glow) {
  solid.push(box(86, 88, 74, '#f7fafc', x, F + 44, z), box(88, 4, 76, '#d9e4ec', x, F + 90, z), box(86, 14, 1, '#d9e4ec', x, F + 79, z - 37.4), box(24, 8, 1.4, '#8fd4f0', x + 26, F + 79, z - 37.8), cyl(4, 4, 3, '#ff7f9a', x - 30, F + 79, z - 38.5, 14, [Math.PI / 2, 0, 0]), part(new THREE.TorusGeometry(25, 3.6, 10, 36), '#b9c8d4', { p: [x, F + 38, z - 38] }), cyl(24, 24, 1, '#28406a', x, F + 38, z - 37.6, 28, [Math.PI / 2, 0, 0]));
  for (const q of [-14, -4]) glow.push(ball(1.4, q < -10 ? '#7fff9a' : '#ffd21f', x + q, F + 79, z - 38.4));
  const g = new THREE.Group(), rng = makeRng(8), parts = [];
  for (let i = 0; i < 11; i++) { const a = i * 0.57, r = 9 + rng() * 9; parts.push(ico(5 + rng() * 2, PARTY[i % 7], Math.cos(a) * r, Math.sin(a) * r, 0, [1.3, 0.8, 0.25], 1)); }
  for (let i = 0; i < 12; i++) parts.push(ico(1.6 + rng() * 2, '#e4f6ff', Math.cos(i * 2.4) * 19, Math.sin(i * 2.4) * 19, -0.4, [1, 1, 0.3], 1));
  g.add(toonMesh(parts)); g.position.set(x, F + 38, z - 38.6);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(22, 28).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.22, depthWrite: false }));
  glass.position.set(x, F + 38, z - 41);
  const all = new THREE.Group(); all.add(g, glass);
  return { group: all, update(t) { g.rotation.z = t * 1.7 + Math.sin(t * 1.7) * 0.5; } };
}

/** Bolle di sapone: trasparenti in mezzo, iridescenti sul bordo, con il riflesso della finestra. */
function bubbles(time, list) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const m = risers(time, list, { grow: 'min(1., f * 9.) * step(f, .985)', wobble: 0.9, geo: new THREE.IcosahedronGeometry(1, 2), mat, key: 'soap' }), base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    base.call(mat, sh, r);
    sh.vertexShader = `varying vec3 sN, sV;\n${sh.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n sN = normalize(normalMatrix * position); sV = normalize(-mvPosition.xyz);');
    sh.fragmentShader = `varying vec3 sN, sV;\n${sh.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 N = normalize(sN); float rim = 1. - abs(dot(N, normalize(sV)));
      float hl = smoothstep(.93, .97, dot(N, normalize(vec3(-.45, .62, .65)))) + .5 * smoothstep(.95, .98, dot(N, normalize(vec3(.5, -.5, .7))));
      diffuseColor.rgb = mix(mix(vec3(.75, .93, 1.), .65 + .35 * cos(6.283 * (rim * 1.6 + N.y * .4 + vec3(0., .33, .67))), .55), vec3(1.), min(1., hl));
      diffuseColor.a = clamp(.07 + .75 * pow(rim, 2.2) + hl * .9, 0., 1.);`);
  };
  mat.customProgramCacheKey = () => 'soap-bubble';
  m.renderOrder = 6;
  return m;
}

const duck = () => merge([ball(1, '#ffffff', 0, 0.75, 0, [0.9, 0.75, 1.15], 6), cone(0.45, 0.9, '#ffffff', 0, 1.25, -1.05, 5, [-0.8, 0, 0]), ball(0.68, '#ffffff', 0, 1.85, 0.5, [1, 1, 1], 7), cone(0.3, 0.6, '#ff8a2a', 0, 1.75, 1.3, 5, [Math.PI / 2, 0, 0]), ...[-1, 1].flatMap((s) => [box(0.15, 0.2, 0.12, '#241b3d', s * 0.36, 2.02, 1.02), ico(0.5, '#ffffff', s * 0.8, 0.85, -0.15, [0.4, 0.6, 1.1], 0)])]);

export function bathLife(track, C, { time, ROOM }) {
  const group = new THREE.Group(), solid = [], glow = [], cloth = new Cloth(), rng = makeRng(99), b = track.basin, TOP = b.rim, OUT = b.half + 6, onTub = (u, v) => b.point(u, v), { x0, x1, z0, z1, top } = ROOM, L = track.length;

  // --- vasca: pannelli dipinti fuori, fascia dentro, paperelle sul bordo ---
  const tile = new FlatPaint();
  for (const sg of [-1, 1]) {
    const W = (u, y, d) => { const q = onTub(u, sg * (OUT + d)); return [q.x, y, q.z]; }, R = (u0, u1, y0, y1, c, d) => tile.quad(W(u0, y0, d), W(u1, y0, d), W(u1, y1, d), W(u0, y1, d), c);
    for (let u = -6, i = 0; u < b.len + 5; u += 9, i++) R(u, Math.min(u + 9, b.len + 6), F, TOP - 3, i & 1 ? '#7fd3d6' : '#8edde0', 0.15);
    R(-6, b.len + 6, TOP - 5, TOP - 3, '#ffd21f', 0.4); R(-6, b.len + 6, F, F + 4, '#2fa3b8', 0.4);
    for (let u = 0; u < b.len; u += 8) { const m = u + 4; shape(tile, W, [[u, TOP - 5], [m, TOP - 9.5], [u + 8, TOP - 5]], '#ffffff', 0.4); }
    for (let u = 18, i = 0; u < b.len - 8; u += 27, i++) (i % 3 === 2 ? duckPaint(tile, W, u, F + 14, 7, sg) : fish(tile, W, u, F + 16 + (i & 1) * 7, 7.5, i % 4 < 2 ? 1 : -1, ...[['#ff8a4a', '#ffffff'], ['#ff7fae', '#ffd21f'], ['#5a8ff0', '#ffffff'], ['#ffd21f', '#ff8a4a']][i % 4]));
    // dentro: righe colorate in alto e tacche del livello dell'acqua
    for (let u = 2; u < b.len - 4; u += 3) {
      const V = (p, y, d = 0.12) => { const q = onTub(p, sg * (b.halfAt(p) - d)); return [q.x, y, q.z]; }, low = Math.max(b.y(u, sg * b.halfAt(u)), b.y(u + 3, sg * b.halfAt(u + 3)));
      if (low > TOP - 8) continue;
      tile.quad(V(u, TOP - 5), V(u + 3, TOP - 5), V(u + 3, TOP - 2.4), V(u, TOP - 2.4), '#36b0c4');
      if (low < TOP - 12) tile.quad(V(u, TOP - 7.4), V(u + 3, TOP - 7.4), V(u + 3, TOP - 6.2), V(u, TOP - 6.2), Math.floor(u / 3) & 1 ? '#ff7f9a' : '#ffd21f');
    }
    for (let u = 26, i = 0; u < 280; u += 34, i++) { const V = (p, y, d) => { const q = onTub(p, sg * (b.halfAt(p) - d)); return [q.x, y, q.z]; }; if (b.y(u, sg * b.halfAt(u)) < TOP - 24) fish(tile, V, u, TOP - 17, 5.4, i & 1 ? 1 : -1, ...[['#ff8a4a', '#ffffff'], ['#5a8ff0', '#ffd21f'], ['#ff7fae', '#ffffff']][i % 3]); }
  }
  { const W = (v, y, d) => { const q = onTub(-6 - d, v); return [q.x, y, q.z]; }; // testata: due pesci che si guardano, di qua e di là dal telo
    for (const s of [-1, 1]) for (const [v, y, k] of [[46, 12, 8], [76, 6, 9.5], [98, 20, 6]]) fish(tile, W, s * v, y, k, -s, ...(k > 9 ? ['#5a8ff0', '#ffd21f'] : k > 7 ? ['#ff8a4a', '#ffffff'] : ['#ff7fae', '#ffffff'])); }
  group.add(flatMesh(tile, 3));
  const ducks = [], big = [];
  for (const sg of [-1, 1]) for (let u = 4; u < b.len - 6; u += 5.4 + rng() * 2.6) {
    if (sg > 0 && Math.abs(u - 150) < 19) continue;
    const q = onTub(u, sg * (OUT - 2.8)), c = onTub(u, 0);
    ducks.push([q.x, TOP, q.z, 1.25 + rng() * 0.6, Math.atan2(c.x - q.x, c.z - q.z) + (rng() - 0.5) * 0.6, DUCKS[Math.floor(rng() * 7)]]);
  }
  for (const [u, v, k] of [[372, 34, 6], [374, -30, 5], [336, -96, 4]]) { const q = onTub(u, v), c = onTub(120, 0); if (b.halfAt(Math.min(u, b.len)) < Math.abs(v) - k * 0.8 || u > b.len) big.push([q.x, TOP, q.z, k, Math.atan2(c.x - q.x, c.z - q.z), '#ffd21f']); }

  // --- tribune di spugna lungo la pista ---
  const kinds = ['#ffe066', '#ff9ac4', '#8fe0b0', '#7fc8ff'], flat = [];
  for (let s = 196, i = 0; s < L - 230; s += 21) for (const sd of [-1, 1]) {
    if (track.inBasin(s) || track.inBasin(s + 14) || (s > track.bowl.from - 20 && s < track.bowl.to + 20) || rng() < 0.42) continue;
    const ends = [0, 7, 14].map((d) => track.wrapS(s + d)), y = track.heightAt(ends[1], 0), P = ends.map((q) => outside(track, q, sd, 2)), Q = ends.map((q) => outside(track, q, sd, 11));
    if (y > 4 || ends.some((q) => !track.hasWallAt(q, sd * (track.road - 0.5)) || Math.abs(track.heightAt(q, 0) - y) > 1.2) || P.some((p) => track.wallDist(p.x, p.z) < 1.4) || Q.some((p) => track.wallDist(p.x, p.z) < 4)) continue;
    const m = outside(track, ends[1], sd, 0), col = kinds[i++ % 4];
    for (let r = 0; r < 3; r++) {
      const h = y - F + 0.2 + r * 1.9, c = outside(track, ends[1], sd, 3.2 + r * 3);
      solid.push(box(14, h, 2.9, r & 1 ? '#fff6ea' : col, c.x, F + h / 2, c.z, [0, m.face, 0]));
      for (let x = -5.8; x < 6; x += 2.3) if (rng() < 0.85) flat.push([c.x + Math.cos(m.face) * x, F + h, c.z - Math.sin(m.face) * x, 0.85 + rng() * 0.3, m.a - (sd * Math.PI) / 2 + (rng() - 0.5) * 0.4 + Math.PI * (Math.cos(m.a - (sd * Math.PI) / 2 - m.face) < 0 ? 1 : 0), DUCKS[Math.floor(rng() * 7)]]);
    }
  }
  const D = duck();
  group.add(scatter(D, ducks, hopToon(time, 0.6, 5), 130, 220), scatter(D, flat, hopToon(time, 0.7, 6), 110, 120), scatter(D, big, bobToon(time, 0.03, 1.2), 1e5));

  // --- rubinetto aperto, doccia, tenda ---
  const fall = (u, v, r, y0, y1) => { const q = onTub(u, v); group.add(still(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.25, y0 - y1, 12, 1, true).translate(q.x, (y0 + y1) / 2, q.z), fallMaterial(time, { a: '#8fdcf8', len: 14, fade: 0.02, speed: 1.6 })))); return q; };
  const pour = fall(150, b.half - 13, 1.2, TOP + 13, b.water), misty = [{ x: pour.x, y: b.water, z: pour.z, h: 5, size: 2.6, n: 9, speed: 0.7, drift: [3, 0, 2] }];
  { const p = onTub(382, 96), q = onTub(356, 74), c = '#dfe8ee'; solid.push(cyl(1.6, 1.6, 150, c, p.x, TOP + 75, p.z, 10), beam([p.x, TOP + 148, p.z], [q.x, TOP + 146, q.z], 2.4, c), cyl(12, 5, 5, c, q.x, TOP + 142, q.z, 20));
    const rain = Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, r = Math.sqrt(i / 16) * 10; return new THREE.CylinderGeometry(0.2, 0.3, 138, 4, 1, true).translate(q.x + Math.cos(a) * r, TOP + 71, q.z + Math.sin(a) * r); });
    group.add(still(new THREE.Mesh(merge(rain), fallMaterial(time, { a: '#bfeaff', len: 40, fade: 0.05, speed: 2.4 }))));
    misty.push({ x: q.x, y: TOP, z: q.z, h: 12, size: 7, n: 8, speed: 0.4, drift: [5, 0, 3] });
    const A = onTub(-10, OUT + 1), B = onTub(b.len + 4, OUT + 1), curtain = new FlatPaint(), U = (k, y) => { const u = -6 + k * 2.4, v = OUT + 1.6 + (k & 1) * 3.2, r = onTub(u, v); return [r.x, y, r.z]; };
    solid.push(beam([A.x, TOP + 128, A.z], [B.x, TOP + 128, B.z], 2, '#c7d2db'));
    for (let k = 0; k < 34; k++) for (let r = 0; r < 6; r++) curtain.quad(U(k, 22 + r * 22), U(k + 1, 22 + r * 22), U(k + 1, 44 + r * 22), U(k, 44 + r * 22), r % 2 ? '#ffffff' : (k >> 2) & 1 ? '#5fc6e0' : '#7ad6ea');
    group.add(still(new THREE.Mesh(curtain.geometry(true), swayToon(time, 0.0009)))); }

  // --- arredi giganti: gatto, trenino, lavatrice, orsacchiotto, robot aspirapolvere, mensole, orologio ---
  const kitty = cat(-478, 14, 1.25, -1.2), choo = train(-905, 395, 52, solid), wash = washer(-392, 521, solid, glow);
  { const T = '#c98a55', L2 = '#f3d3a8'; solid.push(...placed([ico(16, T, 0, 15, 0, [1, 1.05, 0.9], 2), ico(10, L2, 0, 15, 8, [1, 1.1, 0.7], 2), ico(12.5, T, 0, 38, 1, [1.05, 0.95, 0.95], 2), ico(5.6, L2, 0, 35, 11, [1, 0.8, 0.8]), ball(1.8, '#3b2440', 0, 37, 15.4), ...[-1, 1].flatMap((s) => [ico(5, T, s * 9.6, 48.5, 0, [1, 1, 0.6]), ico(3, L2, s * 9.6, 48.5, 2.2, [1, 1, 0.5]), ball(1.5, '#201638', s * 4.6, 41, 11.6), ico(6, T, s * 17, 21, 5, [0.8, 1.5, 0.8]), ico(7, T, s * 11, 4.5, 15, [0.9, 0.85, 1.5]), ico(4.2, L2, s * 11, 5.5, 24.6, [1, 1, 0.4])]), box(9, 5, 2, '#e0355a', -4.6, 26.5, 11.6, [0, 0, 0.35]), box(9, 5, 2, '#e0355a', 4.6, 26.5, 11.6, [0, 0, -0.35]), ball(2, '#ffd21f', 0, 26.5, 12.8)], -905, F, -165, 1.15, 1.2)); }
  const robot = new THREE.Group();
  robot.add(toonMesh([cyl(15, 16, 6, '#4a5478', 0, 4, 0, 26), cyl(13.4, 13.4, 1, '#66719c', 0, 7.4, 0, 26), cyl(4, 4, 2.4, '#ffd21f', 0, 8.6, -3, 16), box(9, 2, 0.6, '#1f2540', 0, 4.4, 15.6), ...[-1, 1].map((s) => ball(1.2, '#7fffd0', s * 2.4, 4.6, 15.7))]));
  const robo = { group: robot, update(t) { const a = t * 0.16; robot.position.set(-650 + Math.sin(a) * 90, F, -292 + Math.cos(a) * 26); robot.rotation.y = Math.atan2(Math.cos(a) * 90, -Math.sin(a) * 26); } };
  const shelf = (W, a, y, w, seed) => { // mensola: `W(u, y, d)` come per le pareti, `a` verso cui guarda
    const R = makeRng(seed), at = (u, d, parts, k = 1) => { const p = W(u, y + 1.5, d); solid.push(...placed(parts, p[0], p[1], p[2], a, k)); return p; }, m = W(w[0] + (w[1] - w[0]) / 2, y, 11);
    solid.push(box(w[1] - w[0], 3, 22, '#c9864f', m[0], m[1], m[2], [0, a, 0]));
    for (let u = w[0] + 9; u < w[1] - 6; u += 15 + R() * 6) {
      const r = R(), c = PARTY[Math.floor(R() * 7)];
      if (r < 0.36) at(u, 11, [cyl(4.6, 5, 17, c, 0, 8.5, 0, 12), cyl(5.1, 5.1, 6, '#fff6ea', 0, 8, 0, 12), cyl(1.6, 3.4, 3, c, 0, 18.5, 0, 10), box(1.8, 3, 7, '#ffffff', 0, 21.5, 1.6)], 0.9 + R() * 0.4);
      else if (r < 0.56) { const p = at(u, 11, [cyl(4, 4.4, 12, '#fff3dc', 0, 6, 0, 12), cyl(5.6, 5, 1.6, '#e0b04a', 0, 0.8, 0, 12), cyl(0.25, 0.25, 2, '#3b2440', 0, 13, 0, 4)]); glow.push(ico(1.9, '#ffb52e', p[0], p[1] + 15.4, p[2], [0.8, 1.7, 0.8]), ico(1, '#fff3b0', p[0], p[1] + 14.8, p[2], [0.8, 1.5, 0.8])); }
      else if (r < 0.76) at(u, 11, [0, 1, 2].map((k) => box(13 - k, 4.6, 13 - k, PARTY[(k + Math.floor(u)) % 7 < 0 ? 0 : Math.abs(k * 2 + Math.floor(u)) % 7], 0, 2.3 + k * 4.7, 0, [0, k * 0.12, 0])));
      else at(u, 11, [cyl(5.4, 4, 8, '#e07a5f', 0, 4, 0, 10), ...Array.from({ length: 7 }, (_, k) => { const t = (k / 7) * TAU; return beam([0, 7, 0], [Math.sin(t) * 9, 15 + (k & 1) * 6, Math.cos(t) * 6], 1.7, k & 1 ? '#3f9f5a' : '#5cc07a'); })]);
    } };
  const WW = (u, y, d) => [x0 + d, y, u], WS = (u, y, d) => [u, y, z0 + d], WE = (u, y, d) => [x1 - d, y, u], WN = (u, y, d) => [u, y, z1 - d];
  shelf(WW, Math.PI / 2, F + 126, [110, 330], 3); shelf(WS, 0, F + 122, [-900, -690], 5); shelf(WE, -Math.PI / 2, F + 122, [-90, 130], 7); shelf(WN, Math.PI, F + 126, [-940, -790], 9); shelf(WS, 0, F + 150, [-650, -540], 13);
  const clock = new THREE.Group(), hands = [[1.6, 15, 1], [1, 21, 12], [0.5, 23, 720]].map(([w, h, n]) => { const m = new THREE.Mesh(box(w, h, 0.6, n > 99 ? '#e0355a' : '#2b2150', 0, h / 2 - 2, 0), toon()); m.position.z = n > 99 ? 3.6 : 3; clock.add(m); return [m, n]; });
  clock.add(toonMesh([cyl(29, 29, 4, '#ff7f5a', 0, 0, 0, 32, [Math.PI / 2, 0, 0]), cyl(25.5, 25.5, 4.6, '#fffaf0', 0, 0, 0.2, 32, [Math.PI / 2, 0, 0]), ...Array.from({ length: 12 }, (_, i) => box(i % 3 ? 1 : 2, i % 3 ? 3 : 5, 0.6, '#2b2150', Math.sin((i / 12) * TAU) * 22, Math.cos((i / 12) * TAU) * 22, 2.6, [0, 0, (-i / 12) * TAU]))]));
  clock.position.set(-790, F + 176, z0 + 3);
  const tick = { group: clock, update(t) { for (const [m, n] of hands) m.rotation.z = -(n > 99 ? Math.floor(t) * (TAU / 60) : (t * n * TAU) / 1200 + 2); } };
  for (const [u, y, w, h, i] of [[70, 172, 44, 34, 0], [-160, 168, 36, 46, 1], [470, 150, 50, 40, 2]]) { const p = WE(u, y, 1.6); solid.push(box(3, h + 6, w + 6, '#c9864f', ...p), box(3.6, h, w, ['#bfe9ff', '#ffe0ec', '#e4f7d4'][i], ...p)); const q = new FlatPaint(), Z = (v, k, d) => WE(u + v, y + k, 3.6 + d * 0.3); if (i === 1) duckPaint(q, Z, 0, -5, 9, 1); else fish(q, Z, 0, 0, 11, i ? 1 : -1, i ? '#5a8ff0' : '#ff8a4a', '#ffffff'); group.add(flatMesh(q, 3)); }
  // specchio con le lampadine, boccia del pesce rosso
  for (let i = 0; i < 11; i++) for (const y of [92, 208]) glow.push(ball(2.8, '#ffe9a0', x1 - 5, F + y, 204 + i * 17.2)); for (let i = 1; i < 7; i++) for (const z of [204, 376]) glow.push(ball(2.8, '#ffe9a0', x1 - 5, F + 92 + i * 16.6, z));
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(15, 18, 12), new THREE.MeshBasicMaterial({ color: '#a8e4ff', transparent: true, opacity: 0.34, depthWrite: false }));
  bowl.position.set(-316, F + 90, 228); group.add(bowl);
  solid.push(cyl(8, 9, 2, '#ffe0a8', -316, F + 77.5, 228, 14), part(new THREE.TorusGeometry(10, 1, 6, 20), '#dff4ff', { p: [-316, F + 101.5, 228], r: [Math.PI / 2, 0, 0] }));
  const red = toonMesh([ico(3.6, '#ff6a2a', 0, 0, 0, [0.7, 0.9, 1.3]), cone(2.6, 4, '#ff9a4a', 0, 0, -5.6, 4, [Math.PI / 2, 0, 0]), ball(0.8, '#201638', 2, 0.8, 2.6), ball(0.8, '#201638', -2, 0.8, 2.6)]);
  const nemo = { group: red, update(t) { red.position.set(-316 + Math.sin(t) * 7.4, F + 90 + Math.sin(t * 1.7) * 3, 228 + Math.cos(t) * 7.4); red.rotation.y = t + Math.PI / 2; } };
  // paperone di gomma, spugne, saponette, tappi e dadi sparsi sul pavimento
  group.add(scatter(D, [[-596, F, -166, 17, 2.4, '#ffd21f'], [-955, F, 215, 9, 1.2, '#ff9ac4'], [-420, F, 300, 13, -2.2, '#ffd21f'], [-920, F, 60, 7, 1.7, '#7fd4ff']], toon(), 1e5));
  for (let i = 0, n = 0; i < 900 && n < 64; i++) {
    const x = x0 + 20 + rng() * 720, z = z0 + 20 + rng() * 880, q = b.local(x, z);
    if (track.wallDist(x, z) < 17 || (q.u > -22 && q.u < b.len + 22 && Math.abs(q.v) < OUT + 16) || [[-478, 14, 50], [-905, 395, 72], [-392, 521, 66], [-905, -165, 44], [-650, -292, 120], [-596, -166, 28], [-420, 300, 24], [-292, 290, 112], [-955, -305, 50], [-905, -245, 36], [-622, 4, 46], [-420, -290, 110], [-282, 525, 34], [-955, 215, 18], [-298, -320, 16], [-690, 85, 66]].some(([a, c, r]) => Math.hypot(a - x, c - z) < r)) continue;
    const c = PARTY[Math.floor(rng() * 7)], k = 0.8 + rng() * 0.7, r = rng(); n++;
    solid.push(...placed(r < 0.3 ? [box(12, 5, 8, c, 0, 2.5, 0), box(12.2, 1.6, 8.2, '#ffffff', 0, 5.4, 0), ...[0, 1, 2].map((j) => ico(1.6, '#ffffff', -3 + j * 3, 6.6, (j & 1) * 2 - 1, [1, 0.8, 1]))] : r < 0.5 ? [cyl(4, 4, 9, c, 0, 4.5, 0, 12), cyl(4.4, 4.4, 1.2, '#ffffff', 0, 9.4, 0, 12)] : r < 0.7 ? [box(7, 7, 7, '#fffaf0', 0, 3.5, 0), ...[[0, 0], [-2, -2], [2, 2]].map(([a, e]) => cyl(0.8, 0.8, 0.3, '#e0355a', a, 7.1, e, 8)), ...[-2, 2].map((a) => cyl(0.8, 0.8, 0.3, '#2b2150', a, 3.5 + a, 3.6, 8, [Math.PI / 2, 0, 0]))] : [ico(5, c, 0, 5, 0, [1, 1, 1], 2), part(new THREE.TorusGeometry(5, 0.7, 5, 20), '#ffffff', { p: [0, 5, 0], r: [Math.PI / 2 + 0.4, 0.3, 0] })], x, F, z, rng() * 6, k));
  }

  // --- festa: festoni da parete a parete, lucine, palloncini, insegna ---
  const string = (A, B, n, sag) => { cloth.bunting(A, B, PARTY, n, sag, 8); for (let k = 0; k <= n; k++) { const u = k / n; glow.push(ico(1.5, k & 1 ? '#fff0a8' : '#ffc0d8', A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - sag * (1 - (2 * u - 1) ** 2) + 1.5, A[2] + (B[2] - A[2]) * u, [1, 1, 1], 0)); } };
  string([x0, 190, 250], [-735, 200, z1 - 5], 26, 24); string([-545, 200, z1 - 5], [x1, 190, 250], 26, 24); string([x0, 192, -120], [-560, 196, z0], 30, 28); string([-560, 196, z0], [x1, 192, 40], 30, 28); string([x0, 194, 100], [x1, 194, 160], 44, 34);
  const o = track.at(0.5), ga = o.a, gate = (l, y) => [o.x - Math.cos(ga) * l, b.floor + y, o.z + Math.sin(ga) * l];
  hang(group, 'Bagno', 34, 9, ...gate(0, 41.5), ga, { bg: '#2fa3b8', fg: '#fff6ea', both: true });
  const balloons = [];
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const l = s * (30 + Math.cos(i * 0.9) * 5), y = 52 + (i % 3) * 5, p = gate(l, y), q = gate(s * 30, 40); balloons.push([p[0], p[1], p[2], 2.7, i, PARTY[(i + (s > 0 ? 3 : 0)) % 7]]); solid.push(beam(q, [p[0], p[1] - 2.5, p[2]], 0.16, '#ffffff')); }
  group.add(scatter(merge([ball(1, '#ffffff', 0, 0, 0, [1, 1.2, 1], 10), cone(0.2, 0.3, '#ffffff', 0, -1.25, 0, 5)]), balloons, bobToon(time, 0.05, 1.3), 1e5));
  for (const x of [-1, 1]) for (let i = 0; i < 7; i++) solid.push(ico(2.4 + rng() * 1.6, '#ffffff', ...gate(x * 30 + Math.cos(i * 0.9) * 7, 1.4), [1, 0.7, 1]));

  // --- aria: bolle, vapore, farfalle, pulviscolo dorato ---
  const soap = [], tub = (u, v) => onTub(u, v), where = [[60, 0], [130, -70], [200, 60], [270, -40], [330, 0], [20, 80], [160, 20]].map(([u, v]) => { const q = tub(u, v); return [q.x, b.water, q.z]; });
  for (let i = 0; i < 26; i++) { const s = 160 + ((L - 320) * i) / 26, p = outside(track, s, i & 1 ? 1 : -1, 6 + rng() * 14); where.push([p.x, F + 2, p.z]); }
  where.push([-392, F + 40, 470], [-420, 6, -235], [-350, F + 78, 300]);
  for (const [x, y, z] of where) for (let k = 0; k < 2; k++) soap.push({ x: x + (rng() - 0.5) * 24, y, z: z + (rng() - 0.5) * 24, h: 40 + rng() * 60, size: 1 + rng() * 2.6, n: 2, speed: 0.035 + rng() * 0.035, off: rng() * 2, drift: [(rng() - 0.5) * 40, 0, (rng() - 0.5) * 40] });
  for (const [u, v] of [[80, -60], [150, 50], [230, -20], [40, 40], [280, 60]]) { const q = tub(u, v); misty.push({ x: q.x, y: b.water, z: q.z, h: 46, size: 15, n: 3, speed: 0.06, off: rng(), drift: [14, 0, 10] }); }
  group.add(bubbles(time, soap), risers(time, misty, { mat: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.16, depthWrite: false }), key: 'steam' }));
  group.add(drift(time, { n: 260, size: 0.17, area: [80, 40, 80], colors: ['#fff0b8', '#ffffff', '#ffe08a'], fall: 0.18, wind: [0.5, 0.35], opacity: 0.75 }));

  const boards = bends(track, { min: 0.9 }).filter(([s, sd]) => !track.inBasin(s) && s > 190 && s < L - 210 && track.hasWallAt(s, sd * (track.road - 0.5)) && (() => { const p = outside(track, s, sd, 1.3); return track.wallDist(p.x, p.z) > 0.5; })());
  group.add(toonMesh(solid), glowMesh(glow), cloth.mesh(clothMaterial(time)), arrowBoards(track, boards, { bg: '#2f8fe0', fg: '#fff6ea', d: 1.1 }));
  alive(group, time, [walls(ROOM, time), kitty, choo, wash, robo, tick, nemo,
    birds(time, { n: 8, x: -470, y: 26, z: 60, R: 90, size: 1.5, flap: 13, speed: 0.22, color: '#ff9a4a', tip: '#ffd21f', seed: 4 }), birds(time, { n: 8, x: -760, y: 34, z: -120, R: 80, size: 1.5, flap: 13, speed: 0.2, color: '#5aa7ff', tip: '#ffffff', seed: 9 }), birds(time, { n: 7, x: -720, y: 70, z: 250, R: 110, size: 1.8, flap: 12, speed: 0.17, color: '#ff7fae', tip: '#ffd0e4', seed: 14 })]);
  const step = group.userData.update;
  group.userData.update = (dt, eye) => { if (eye) kitty.look(eye); step(dt, eye); };
  return group;
}
