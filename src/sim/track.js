import { clamp, wrapAngle } from './util.js';

// Convenzioni: piano x/z, y in alto. Direzione = (sin a, cos a), destra = (-cos a, sin a).
// "lat" positivo = a destra della linea centrale. Curvatura positiva = curva a destra.

const CELL = 1; // passo della griglia delle distanze
const FAR = 30;

/** Trasforma una spezzata con raggi di raccordo in punti equidistanti (rettilinei + archi). */
export function filletPath(verts, closed, step = 2) {
  const n = verts.length;
  const prims = [];
  const corner = verts.map((v, i) => {
    if (!closed && (i === 0 || i === n - 1)) return { in: v, out: v };
    const p = verts[(i - 1 + n) % n];
    const q = verts[(i + 1) % n];
    const l1 = Math.hypot(v.x - p.x, v.z - p.z);
    const l2 = Math.hypot(q.x - v.x, q.z - v.z);
    const d1 = { x: (v.x - p.x) / l1, z: (v.z - p.z) / l1 };
    const d2 = { x: (q.x - v.x) / l2, z: (q.z - v.z) / l2 };
    const turn = wrapAngle(Math.atan2(d2.x, d2.z) - Math.atan2(d1.x, d1.z));
    const t = v.r * Math.tan(Math.abs(turn) / 2);
    return {
      in: { x: v.x - d1.x * t, z: v.z - d1.z * t },
      out: { x: v.x + d2.x * t, z: v.z + d2.z * t },
      a0: Math.atan2(d1.x, d1.z),
      turn,
      r: v.r,
    };
  });
  for (let i = 0; i < n; i++) {
    const c = corner[i];
    if (c.turn) prims.push({ len: Math.abs(c.turn) * c.r, arc: c });
    if (!closed && i === n - 1) break;
    const next = corner[(i + 1) % n];
    const len = Math.hypot(next.in.x - c.out.x, next.in.z - c.out.z);
    if (len > 1e-6) prims.push({ len, a: c.out, b: next.in });
  }
  const length = prims.reduce((s, p) => s + p.len, 0);
  const count = Math.round(length / step);
  const ds = length / count;
  const pts = [];
  let k = 0;
  let base = 0;
  for (let i = 0; i < (closed ? count : count + 1); i++) {
    const s = i * ds;
    while (k < prims.length - 1 && s > base + prims[k].len) base += prims[k++].len;
    const p = prims[k];
    const u = clamp(s - base, 0, p.len);
    if (p.arc) {
      const { a0, turn, r, in: o } = p.arc;
      const sg = Math.sign(turn);
      const a = a0 + (sg * u) / r;
      // centro dell'arco: di fianco al punto d'ingresso, dal lato della curva
      const cx = o.x + sg * r * Math.cos(a0);
      const cz = o.z - sg * r * Math.sin(a0);
      pts.push({ x: cx - sg * r * Math.cos(a), z: cz + sg * r * Math.sin(a), a, k: -sg / r });
    } else {
      const a = Math.atan2(p.b.x - p.a.x, p.b.z - p.a.z);
      const t = u / p.len;
      pts.push({ x: p.a.x + (p.b.x - p.a.x) * t, z: p.a.z + (p.b.z - p.a.z) * t, a, k: 0 });
    }
  }
  return { pts, length, ds };
}

export function buildTrack(def) {
  const main = filletPath(def.path, true);
  const { pts, length, ds } = main;
  const n = pts.length;
  const road = def.roadHalf;
  const wall = def.roadHalf + def.shoulder;
  const cut = def.shortcut ? filletPath(def.shortcut.path, false) : null;
  const cutHalf = def.shortcut?.half ?? 0;

  // ---- griglie di distanza con segno (negativo = dentro) ----
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
  }
  x0 = Math.floor(x0 - FAR); z0 = Math.floor(z0 - FAR);
  const w = Math.ceil((x1 + FAR - x0) / CELL) + 1;
  const h = Math.ceil((z1 + FAR - z0) / CELL) + 1;
  const dMain = new Float32Array(w * h).fill(FAR);
  const dOther = new Float32Array(w * h).fill(FAR);

  const stamp = (grid, a, b, off) => {
    const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - FAR - x0) / CELL));
    const i1 = Math.min(w - 1, Math.ceil((Math.max(a.x, b.x) + FAR - x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - FAR - z0) / CELL));
    const j1 = Math.min(h - 1, Math.ceil((Math.max(a.z, b.z) + FAR - z0) / CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = segDist(x0 + i * CELL, z0 + j * CELL, a, b).d - off;
        const c = j * w + i;
        if (d < grid[c]) grid[c] = d;
      }
    }
  };
  for (let i = 0; i < n; i++) stamp(dMain, pts[i], pts[(i + 1) % n], 0);
  if (cut) for (let i = 0; i + 1 < cut.pts.length; i++) stamp(dOther, cut.pts[i], cut.pts[i + 1], cutHalf);
  for (const a of def.areas ?? []) stamp(dOther, a.a, a.b, a.half);
  const dWall = new Float32Array(w * h);
  for (let c = 0; c < dWall.length; c++) dWall[c] = Math.min(dMain[c] - wall, dOther[c]);

  const sample = (grid, x, z) => {
    const fx = clamp((x - x0) / CELL, 0, w - 1.001);
    const fz = clamp((z - z0) / CELL, 0, h - 1.001);
    const i = fx | 0, j = fz | 0;
    const u = fx - i, v = fz - j;
    const c = j * w + i;
    return (grid[c] * (1 - u) + grid[c + 1] * u) * (1 - v) + (grid[c + w] * (1 - u) + grid[c + w + 1] * u) * v;
  };

  const track = {
    def, pts, n, ds, length, road, wall, cut, cutHalf,
    barriers: def.barriers ?? [],
    grid: { x0, z0, w, h, cell: CELL, dWall },

    /** Distanza dal muro: negativa dentro la pista. */
    wallDist: (x, z) => sample(dWall, x, z),
    /** Normale del muro, verso l'interno. */
    wallNormal(x, z) {
      const e = 0.75;
      const gx = sample(dWall, x + e, z) - sample(dWall, x - e, z);
      const gz = sample(dWall, x, z + e) - sample(dWall, x, z - e);
      const l = Math.hypot(gx, gz) || 1;
      return { x: -gx / l, z: -gz / l };
    },
    isRoad: (x, z) => sample(dMain, x, z) <= road + 0.4,

    wrapS: (s) => ((s % length) + length) % length,

    /** Punto sulla linea centrale a distanza s, spostato di lat verso destra. */
    at(s, lat = 0) {
      const f = track.wrapS(s) / ds;
      const i = Math.floor(f) % n;
      const t = f - Math.floor(f);
      const p = pts[i], q = pts[(i + 1) % n];
      const a = p.a + wrapAngle(q.a - p.a) * t;
      return {
        x: p.x + (q.x - p.x) * t - Math.cos(a) * lat,
        z: p.z + (q.z - p.z) * t + Math.sin(a) * lat,
        a,
        k: p.k,
      };
    },

    /** Angolo totale di curva nei prossimi `dist` metri (positivo = destra). */
    turnAhead(s, dist) {
      let sum = 0;
      const i0 = Math.floor(track.wrapS(s) / ds);
      const m = Math.round(dist / ds);
      for (let i = 0; i < m; i++) sum += pts[(i0 + i) % n].k;
      return sum * ds;
    },

    /** Posizione lungo la pista. `hint` è l'indice precedente: la ricerca resta locale quando può. */
    locate(x, z, hint = -1) {
      let best = -1, bd = Infinity;
      const scan = (from, m) => {
        for (let q = 0; q < m; q++) {
          const i = (from + q + n) % n;
          const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
      };
      if (hint >= 0) scan(hint - 8, 17);
      if (hint < 0 || bd > (wall * 0.75) ** 2) scan(0, n);
      const p = pts[best];
      const along = (x - p.x) * Math.sin(p.a) + (z - p.z) * Math.cos(p.a);
      const lat = -(x - p.x) * Math.cos(p.a) + (z - p.z) * Math.sin(p.a);
      let s = track.wrapS(best * ds + along);
      // nella scorciatoia il progresso segue la scorciatoia, altrimenti salterebbe
      if (cut && Math.abs(lat) > road) {
        const c = track.locateCut(x, z);
        if (c.dist < cutHalf && sample(dMain, x, z) > road) {
          s = track.wrapS(track.cutFrom + (track.cutTo - track.cutFrom) * c.t);
          return { i: best, s, lat, cut: c.t };
        }
      }
      return { i: best, s, lat, cut: -1 };
    },

    locateCut(x, z) {
      let dist = Infinity, t = 0;
      const m = cut.pts.length - 1;
      for (let i = 0; i < m; i++) {
        const r = segDist(x, z, cut.pts[i], cut.pts[i + 1]);
        if (r.d < dist) { dist = r.d; t = (i + r.t) / m; }
      }
      return { dist, t };
    },

    cutAt(t) {
      const m = cut.pts.length - 1;
      const f = clamp(t, 0, 1) * m;
      const i = Math.min(m - 1, Math.floor(f));
      const p = cut.pts[i], q = cut.pts[i + 1], u = f - i;
      return { x: p.x + (q.x - p.x) * u, z: p.z + (q.z - p.z) * u, a: p.a };
    },
  };

  if (cut) {
    const a = cut.pts[0], b = cut.pts[cut.pts.length - 1];
    const near = (p) => {
      let best = 0, bd = Infinity;
      pts.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = i; } });
      return best * ds;
    };
    track.cutFrom = near(a);
    track.cutTo = near(b);
    if (track.cutTo < track.cutFrom) track.cutTo += length;
  }

  // blocchi strumento: file trasversali sulla strada e singoli nella scorciatoia
  track.boxes = [];
  for (const row of def.boxRows) {
    for (const lat of row.lats) {
      const p = track.at(row.s, lat);
      track.boxes.push({ x: p.x, z: p.z });
    }
  }
  for (const t of def.shortcut?.boxes ?? []) {
    const p = track.cutAt(t);
    track.boxes.push({ x: p.x, z: p.z });
  }
  return track;
}

export function segDist(x, z, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1) : 0;
  const px = a.x + dx * t, pz = a.z + dz * t;
  return { d: Math.hypot(x - px, z - pz), t, px, pz };
}
