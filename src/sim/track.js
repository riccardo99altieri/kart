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
  // posizione lungo il percorso di ogni vertice: serve per le quote
  const vertS = new Array(n);
  {
    let acc = 0, q = 0;
    for (let i = 0; i < n; i++) {
      const c = corner[i];
      if (c.turn) { vertS[i] = acc + prims[q].len / 2; acc += prims[q++].len; }
      else vertS[i] = acc;
      if (!closed && i === n - 1) break;
      if (q < prims.length && !prims[q].arc) acc += prims[q++].len;
    }
  }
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
  const res = { pts, length, ds, vertS };
  applyHeights(verts, res, closed);
  return res;
}

/** Quote: i vertici con `y` sono nodi, in mezzo si sale e si scende con raccordo morbido. */
function applyHeights(verts, res, closed) {
  const { pts, length, ds, vertS } = res;
  res.flat = !verts.some((v) => v.y);
  for (const p of pts) p.y = 0;
  if (res.flat) return;
  const knots = verts.map((v, i) => ({ s: vertS[i], y: v.y ?? 0 })).sort((a, b) => a.s - b.s);
  const m = knots.length;
  const ease = (t) => t * t * (3 - 2 * t);
  const yAt = (s) => {
    let i = 0;
    while (i < m && knots[i].s <= s) i++;
    const b = closed ? knots[i % m] : knots[Math.min(i, m - 1)];
    const a = closed ? knots[(i - 1 + m) % m] : knots[Math.max(0, i - 1)];
    let s0 = a.s, s1 = b.s;
    if (closed) {
      if (i === 0) s0 -= length;
      else if (i >= m) s1 += length;
    }
    if (s1 - s0 < 1e-6) return b.y;
    return a.y + (b.y - a.y) * ease(clamp((s - s0) / (s1 - s0), 0, 1));
  };
  pts.forEach((p, i) => { p.y = yAt(i * ds); });
}

/** Distanza con segno da un poligono: negativa dentro. */
function polyDist(x, z, poly) {
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    d = Math.min(d, segDist(x, z, a, b).d);
    if ((a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside ? -d : d;
}

/**
 * Le griglie si fermano a FAR dalla pista: oltre, la distanza resta ferma al valore di
 * saturazione. Due passate di chamfer la fanno proseguire, così chi guarda lontano
 * (la costa dell'isola, le montagne) sa davvero quanto è distante.
 */
function spread(grid, w, h, cap) {
  const BIG = 1e9, D = CELL, E = CELL * 1.4142;
  for (let c = 0; c < grid.length; c++) if (grid[c] >= cap - 1e-6) grid[c] = BIG;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const c = j * w + i;
      let d = grid[c];
      if (i > 0 && grid[c - 1] + D < d) d = grid[c - 1] + D;
      if (j > 0 && grid[c - w] + D < d) d = grid[c - w] + D;
      if (i > 0 && j > 0 && grid[c - w - 1] + E < d) d = grid[c - w - 1] + E;
      if (i < w - 1 && j > 0 && grid[c - w + 1] + E < d) d = grid[c - w + 1] + E;
      grid[c] = d;
    }
  }
  for (let j = h - 1; j >= 0; j--) {
    for (let i = w - 1; i >= 0; i--) {
      const c = j * w + i;
      let d = grid[c];
      if (i < w - 1 && grid[c + 1] + D < d) d = grid[c + 1] + D;
      if (j < h - 1 && grid[c + w] + D < d) d = grid[c + w] + D;
      if (i < w - 1 && j < h - 1 && grid[c + w + 1] + E < d) d = grid[c + w + 1] + E;
      if (i > 0 && j < h - 1 && grid[c + w - 1] + E < d) d = grid[c + w - 1] + E;
      grid[c] = d;
    }
  }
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
  for (const p of cut ? [...pts, ...cut.pts] : pts) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
  }
  x0 = Math.floor(x0 - FAR); z0 = Math.floor(z0 - FAR);
  const w = Math.ceil((x1 + FAR - x0) / CELL) + 1;
  const h = Math.ceil((z1 + FAR - z0) / CELL) + 1;
  const dMain = new Float32Array(w * h).fill(FAR);
  const dOther = new Float32Array(w * h).fill(FAR); // erba e sterrato: si passa, ma rallenta
  const dTar = new Float32Array(w * h).fill(FAR); // asfalto in più: allargamenti e gallerie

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
  const stampPoly = (grid, poly, off) => {
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
    for (const p of poly) {
      a0 = Math.min(a0, p.x); a1 = Math.max(a1, p.x);
      b0 = Math.min(b0, p.z); b1 = Math.max(b1, p.z);
    }
    const i0 = Math.max(0, Math.floor((a0 - off - FAR - x0) / CELL));
    const i1 = Math.min(w - 1, Math.ceil((a1 + off + FAR - x0) / CELL));
    const j0 = Math.max(0, Math.floor((b0 - off - FAR - z0) / CELL));
    const j1 = Math.min(h - 1, Math.ceil((b1 + off + FAR - z0) / CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = polyDist(x0 + i * CELL, z0 + j * CELL, poly) - off;
        const c = j * w + i;
        if (d < grid[c]) grid[c] = d;
      }
    }
  };
  for (let i = 0; i < n; i++) stamp(dMain, pts[i], pts[(i + 1) % n], 0);
  if (cut) {
    for (let i = 0; i + 1 < cut.pts.length; i++) {
      stamp(dOther, cut.pts[i], cut.pts[i + 1], cutHalf);
      // una scorciatoia `paved` è asfaltata come la pista; le altre sono sterrato e rallentano
      if (def.shortcut.paved) stamp(dTar, cut.pts[i], cut.pts[i + 1], cutHalf);
    }
  }
  // punto sulla linea centrale prima che la pista esista: serve per le fasce
  const raw = (s, lat) => {
    const f = (((s % length) + length) % length) / ds;
    const i = Math.floor(f) % n;
    const t = f - Math.floor(f);
    const p = pts[i], q = pts[(i + 1) % n];
    const a = p.a + wrapAngle(q.a - p.a) * t;
    return { x: p.x + (q.x - p.x) * t - Math.cos(a) * lat, z: p.z + (q.z - p.z) * t + Math.sin(a) * lat };
  };
  for (const a of def.areas ?? []) {
    // un'area `road` è asfalto in più, e si porta dietro la sua banchina
    const into = a.road ? [[dTar, 0], [dOther, def.shoulder]] : [[dOther, 0]];
    for (const [grid, pad] of into) {
      if (a.poly) { stampPoly(grid, a.poly, (a.half ?? 0) + pad); continue; }
      if (a.from !== undefined) {
        // fascia in coordinate di pista: da s `from` a s `to`, tra lat0 e lat1
        const mid = (a.lat0 + a.lat1) / 2, half = Math.abs(a.lat1 - a.lat0) / 2 + pad;
        let prev = raw(a.from, mid);
        for (let t = a.from + 3; t <= a.to + 2.9; t += 3) {
          const q = raw(Math.min(t, a.to), mid);
          stamp(grid, prev, q, half);
          prev = q;
        }
        continue;
      }
      stamp(grid, a.a, a.b, a.half + pad);
    }
  }
  // zone d'acqua: lì il muro non c'è, si vola oltre il bordo e chi casca viene ripescato
  const gaps = [];
  for (const g of def.gaps ?? []) {
    const mid = (g.lat0 + g.lat1) / 2, half = Math.abs(g.lat1 - g.lat0) / 2;
    let prev = raw(g.from, mid);
    for (let t = g.from + 3; t <= g.to + 2.9; t += 3) {
      const q = raw(Math.min(t, g.to), mid);
      gaps.push({ a: prev, b: q, half });
      prev = q;
    }
  }

  const dWall = new Float32Array(w * h);
  const dAsphalt = new Float32Array(w * h);
  for (let c = 0; c < dWall.length; c++) {
    dAsphalt[c] = Math.min(dMain[c] - road, dTar[c]);
    dWall[c] = Math.min(dMain[c] - wall, dOther[c]);
  }
  spread(dWall, w, h, FAR - wall);

  // fuori dalla griglia il valore del bordo continua a crescere: ci si allontana comunque
  const sample = (grid, x, z) => {
    const fx = clamp((x - x0) / CELL, 0, w - 1.001);
    const fz = clamp((z - z0) / CELL, 0, h - 1.001);
    const i = fx | 0, j = fz | 0;
    const u = fx - i, v = fz - j;
    const c = j * w + i;
    const d = (grid[c] * (1 - u) + grid[c + 1] * u) * (1 - v) + (grid[c + w] * (1 - u) + grid[c + w + 1] * u) * v;
    return d + Math.hypot(x - (x0 + fx * CELL), z - (z0 + fz * CELL));
  };

  const track = {
    def, pts, n, ds, length, road, wall, cut, cutHalf,
    barriers: def.barriers ?? [],
    ramps: def.ramps ?? [],
    tricks: def.tricks ?? [],
    gaps,
    seaY: def.seaY ?? -9,
    flat: main.flat && (!cut || cut.flat),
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
    isRoad: (x, z) => sample(dAsphalt, x, z) <= 0.4,

    /** Vero dove c'è acqua invece che terreno (serve a disegnare mare e scogliera). */
    inSea(x, z, pad = 0) {
      for (const g of gaps) if (segDist(x, z, g.a, g.b).d < g.half + pad) return true;
      return false;
    },
    /** Come sopra, ma la bocca della galleria non è acqua: lì si atterra. */
    inGap(x, z) {
      if (!gaps.length) return false;
      if (!track.inSea(x, z)) return false;
      return !(cut && track.locateCut(x, z).dist < cutHalf);
    },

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
        y: p.y + (q.y - p.y) * t,
        a,
        k: p.k,
      };
    },

    /** Quota della strada a distanza s dal traguardo. */
    heightAt(s) {
      if (main.flat) return 0;
      const f = track.wrapS(s) / ds;
      const i = Math.floor(f) % n;
      const t = f - Math.floor(f);
      return pts[i].y + (pts[(i + 1) % n].y - pts[i].y) * t;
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
      return { x: p.x + (q.x - p.x) * u, z: p.z + (q.z - p.z) * u, y: p.y + (q.y - p.y) * u, a: p.a };
    },

    /**
     * Quota del terreno sotto un kart. Tra più tratti sovrapposti (ponte e sottopasso)
     * sceglie quello che il kart sta davvero percorrendo, dato il suo s.
     */
    groundAt(x, z, s) {
      if (track.flat) return 0;
      if (s !== undefined) {
        const inCut = cut && track.locateCut(x, z).dist < cutHalf + 2;
        if (inCut) return track.cutAt(track.locateCut(x, z).t).y;
        return track.heightAt(s);
      }
      return track.heightAt(track.locate(x, z).s);
    },

    /** Quota minima tra i tratti che passano vicino: per muri e scenografia. */
    lowAt(x, z, reach = wall + 3) {
      if (track.flat) return 0;
      let near = Infinity, nearY = 0, low = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.hypot(pts[i].x - x, pts[i].z - z);
        if (d < near) { near = d; nearY = pts[i].y; }
        if (d < reach && pts[i].y < low) low = pts[i].y;
      }
      return low === Infinity ? nearY : low;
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
      track.boxes.push({ x: p.x, y: p.y, z: p.z });
    }
  }
  for (const t of def.shortcut?.boxes ?? []) {
    const p = track.cutAt(t);
    track.boxes.push({ x: p.x, y: p.y, z: p.z });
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
