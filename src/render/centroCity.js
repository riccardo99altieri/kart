import * as THREE from 'three';
import { toon } from './geo.js';
import { houses } from './centroMap.js';

// Monza Centro: i palazzi. Le piante sono quelle vere (centroMap.js); le facciate usano una sola immagine a
// fasce, che si ripete in orizzontale: negozi, tre tipi di finestre e i coppi del tetto. Il colore lo dà il muro.

export function canvasTexture(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Triangoli con colore e texture, a mano. */
export class TexPaint {
  pos = []; nor = []; col = []; uv = [];
  K = new THREE.Color();
  tri(a, b, c, n, color, ua, ub, uc) {
    this.K.set(color);
    [[a, ua], [b, ub], [c, uc]].forEach(([p, u]) => { this.pos.push(...p); this.nor.push(...n); this.col.push(this.K.r, this.K.g, this.K.b); this.uv.push(...u); });
  }
  quad(a, b, c, d, n, color, ua, ub, uc, ud) { this.tri(a, b, c, n, color, ua, ub, uc); this.tri(a, c, d, n, color, ua, uc, ud); }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, v, s] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['uv', this.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s));
    return g;
  }
}

const ROWS = 5, BAY = 3.3, FLOOR = 3.3, SHOP = 4.3;
const row = (r) => [1 - (r + 0.985) / ROWS, 1 - (r + 0.015) / ROWS]; // v in basso e in alto
const WALLS = ['#f0c878', '#eab184', '#f4dfae', '#df9a74', '#f2e4c8', '#d8d3bd', '#f3c79a', '#e9a98c', '#f7ecd2', '#cfd6c4', '#e8bd6c', '#f0d2b8'];
const TILES = ['#cf6a45', '#c25f40', '#d97a50', '#b95a40'];

function facadeTexture() {
  return canvasTexture(1024, 1280, (g) => {
    const W = 256, H = 256;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1024, 1280);
    const at = (r, c, f) => { g.save(); g.translate(c * W, r * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); f(c); g.restore(); };
    const R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const glass = (x, y, w, h) => {
      R('#46697f', x, y, w, h); R('#7fa9bd', x, y, w, h * 0.42); R('#a9cbd6', x + w * 0.12, y + h * 0.06, w * 0.2, h * 0.3);
      R('#f7f2e6', x + w / 2 - 3, y, 6, h); R('#f7f2e6', x, y + h * 0.42, w, 5);
    };
    const shutter = (x, y, w, h, c, d) => { R(c, x, y, w, h); for (let k = y + 8; k < y + h - 6; k += 9) R(d, x + 5, k, w - 10, 4); };
    // 0: pian terreno, coi negozi
    for (let c = 0; c < 4; c++) at(0, c, () => {
      R('#e9e2d6', 0, 226, W, 30);
      if (c === 1) { // portone
        R('#d8cfc0', 58, 28, 140, 228); g.fillStyle = '#7a4a30'; g.beginPath(); g.moveTo(74, 256); g.lineTo(74, 104); g.arc(128, 104, 54, Math.PI, 0); g.lineTo(182, 256); g.fill();
        R('#5d3724', 125, 60, 6, 196); for (const y of [120, 180]) { R('#925c3d', 88, y, 28, 44); R('#925c3d', 140, y, 28, 44); }
      } else {
        const col = ['#8c2f39', '', '#2f5d50', '#2d4a78'][c];
        R(col, 14, 22, 228, 40); R('#ffffff', 60, 36, 136, 10);
        R('#33474f', 14, 66, 228, 168); R('#ffdf9e', 22, 74, 212, 100); R('#f6c877', 22, 150, 212, 76);
        for (let k = 0; k < 7; k++) R(['#d9534f', '#4b8f8c', '#f5f0e1', '#e8a33d', '#6b5b95', '#5a8f4e', '#c96f9b'][(k + c * 2) % 7], 30 + k * 28, 176 - (k % 3) * 14, 20, 46 + (k % 3) * 14);
        R('#33474f', 124, 66, 8, 168); R('#33474f', 14, 226, 228, 8);
      }
    });
    // 1: persiane verdi, qualche balcone
    for (let c = 0; c < 4; c++) at(1, c, () => {
      R('#e2dbd0', 0, 248, W, 8); R('#efe8dc', 82, 48, 92, 170);
      if (c === 2) { shutter(90, 56, 38, 156, '#4f8263', '#3c684e'); shutter(129, 56, 38, 156, '#4f8263', '#3c684e'); } else {
        glass(90, 56, 76, 156); shutter(44, 52, 42, 162, '#4f8263', '#3c684e'); shutter(170, 52, 42, 162, '#4f8263', '#3c684e');
      }
      R('#d5ccbd', 76, 214, 104, 10);
      if (c === 0) { R('#c9c0b2', 30, 220, 196, 12); for (let k = 34; k < 224; k += 13) R('#3b3b46', k, 158, 4, 64); R('#3b3b46', 30, 154, 196, 6); }
      if (c === 3) { R('#9c5638', 84, 200, 88, 16); for (let k = 0; k < 8; k++) { g.fillStyle = k & 1 ? '#e8455c' : '#5a9a4e'; g.beginPath(); g.arc(90 + k * 11, 196, 9, 0, 7); g.fill(); } }
    });
    // 2: palazzo signorile, cornici di pietra e timpani
    for (let c = 0; c < 4; c++) at(2, c, () => {
      R('#ded6ca', 0, 244, W, 12); R('#f8f3ea', 72, 38, 112, 186); R('#d9d0c1', 64, 30, 128, 12);
      if (c & 1) { g.fillStyle = '#f8f3ea'; g.beginPath(); g.moveTo(60, 32); g.lineTo(128, 6); g.lineTo(196, 32); g.fill(); }
      glass(88, 52, 80, 160); R('#d9d0c1', 66, 216, 124, 12);
      if (c === 2) shutter(88, 52, 80, 74, '#a39c92', '#8a8379');
    });
    // 3: moderno, finestre a nastro e balconi
    for (let c = 0; c < 4; c++) at(3, c, () => {
      R('#d9d9d6', 0, 214, W, 42); R('#bfc3c4', 0, 208, W, 8);
      glass(18, 56, 100, 128); glass(138, 56, 100, 128); if (c === 1) R('#e7a75a', 18, 56, 100, 40);
    });
    // 4: coppi del tetto
    for (let c = 0; c < 4; c++) at(4, c, () => {
      R('#f2f2f2', 0, 0, W, H);
      for (let x = 0; x < W; x += 32) { R('#cfcfcf', x, 0, 9, H); R('#ffffff', x + 14, 0, 8, H); }
      for (let y = 0; y < H; y += 43) R('#b9b9b9', 0, y, W, 5);
    });
  });
}

/** I palazzi divisi in zone, così la scheda grafica salta quelle fuori dallo sguardo. `near(x, z)`: metri dalla pista. */
export function cityBlocks(near) {
  const group = new THREE.Group(), zones = new Map(), awn = ['#d8434e', '#2f7f6d', '#e8a63a', '#3f62a8', '#fff3dc'];
  const tex = facadeTexture();
  tex.wrapS = THREE.RepeatWrapping;
  for (const h of houses()) {
    const { ring: p, k, levels } = h, n = p.length;
    const cx = p.reduce((s, q) => s + q.x, 0) / n, cz = p.reduce((s, q) => s + q.z, 0) / n, key = `${Math.floor(cx / 130)},${Math.floor(cz / 130)}`;
    if (!zones.has(key)) zones.set(key, new TexPaint());
    const t = zones.get(key), wall = WALLS[k % WALLS.length], tile = TILES[k % 4], style = levels > 5 ? 3 : k % 5 === 0 ? 3 : k % 2 ? 1 : 2;
    const H = SHOP + (levels - 1) * FLOOR, up = [0, 1, 0];
    p.forEach((b, i) => {
      const a = p[(i + 1) % n], dx = a.x - b.x, dz = a.z - b.z, L = Math.hypot(dx, dz); // da b ad a, verso antiorario
      if (L < 0.2) return;
      const N = [dz / L, 0, -dx / L], bays = Math.max(1, Math.round(L / BAY)), u1 = L < 1.8 ? 0.004 : bays / 4, u0 = ((k + i) % 4) / 4;
      const P = (q, y, o = 0) => [q.x + N[0] * o, y, q.z + N[2] * o];
      const band = (y0, y1, r, c, o = 0) => { const [v0, v1] = row(r); t.quad(P(a, y0, o), P(b, y0, o), P(b, y1, o), P(a, y1, o), N, c, [u0 + u1, v0], [u0, v0], [u0, v1], [u0 + u1, v1]); };
      band(-0.3, SHOP, 0, wall);
      for (let f = 1; f < levels; f++) band(SHOP + (f - 1) * FLOOR, SHOP + f * FLOOR, style, wall);
      // cornicione
      const w0 = [0.002, row(4)[1] - 0.004], W4 = [w0, w0, w0, w0];
      t.quad(P(a, H - 0.15, 0.6), P(b, H - 0.15, 0.6), P(b, H + 0.35, 0.6), P(a, H + 0.35, 0.6), N, '#f6efe2', ...W4);
      t.quad(P(a, H - 0.15), P(b, H - 0.15), P(b, H - 0.15, 0.6), P(a, H - 0.15, 0.6), [0, -1, 0], '#b8a999', ...W4);
      // falda del tetto
      const S = (q) => [cx + (q.x - cx) * 0.5, H + 2.5, cz + (q.z - cz) * 0.5], [v0, v1] = row(4);
      t.quad(P(a, H + 0.35, 0.6), P(b, H + 0.35, 0.6), S(b), S(a), [N[0] * 0.45, 0.89, N[2] * 0.45], tile, [L / 13, v0], [0, v0], [0, v1], [L / 13, v1]);
      // tende da sole dei negozi che danno sulla pista
      if (L > 5 && near((a.x + b.x) / 2 + N[0] * 2, (a.z + b.z) / 2 + N[2] * 2) < 7) for (let q = 0; q < bays; q++) {
        if ((q + k + i) % 4 === 1 || (q * 7 + k) % 5 === 0) continue;
        const e = (f, y, o) => [b.x + dx * f + N[0] * o, y, b.z + dz * f + N[2] * o], f0 = (q + 0.08) / bays, f1 = (q + 0.92) / bays, c = awn[(k + (q >> 1)) % 5];
        for (let j = 0; j < 4; j++) {
          const g0 = f0 + ((f1 - f0) * j) / 4, g1 = f0 + ((f1 - f0) * (j + 1)) / 4, cc = j & 1 ? '#fff6e6' : c;
          t.quad(e(g1, 2.75, 1.5), e(g0, 2.75, 1.5), e(g0, 3.5, 0.05), e(g1, 3.5, 0.05), [N[0] * 0.4, 0.9, N[2] * 0.4], cc, ...W4);
          t.quad(e(g1, 2.35, 1.5), e(g0, 2.35, 1.5), e(g0, 2.75, 1.5), e(g1, 2.75, 1.5), N, cc, ...W4);
        }
      }
    });
    const cap = p.map((q) => new THREE.Vector2(cx + (q.x - cx) * 0.5, cz + (q.z - cz) * 0.5)), [v0] = row(4);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(cap, [])) t.tri(...[a, c, b].map((i) => [cap[i].x, H + 2.5, cap[i].y]), up, tile, ...[a, c, b].map((i) => [cap[i].x / 13, v0 + 0.05]));
  }
  const mat = toon({ map: tex, side: THREE.DoubleSide });
  for (const t of zones.values()) { const m = new THREE.Mesh(t.geometry(), mat); m.geometry.computeBoundingSphere(); group.add(m); }
  return group;
}
