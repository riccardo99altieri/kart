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

/** Un punto della Catmull-Rom centripeta (Barry-Goldman) tra p1 e p2, in pianta 2D. */
function centripetal2D(p0, p1, p2, p3, u) {
  const d = (a, b) => Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5);
  const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const L = (a, b, ta, tb) => [((tb - t) * a[0] + (t - ta) * b[0]) / (tb - ta), ((tb - t) * a[1] + (t - ta) * b[1]) / (tb - ta)];
  const a1 = L(p0, p1, 0, t1), a2 = L(p1, p2, t1, t2), a3 = L(p2, p3, t2, t3);
  return L(L(a1, a2, 0, t2), L(a2, a3, t1, t3), t1, t2);
}

/**
 * Linea centrale chiusa che passa morbida per i nodi: Catmull-Rom centripeta in 2D
 * disaccoppiata dalla quota, che segue un'interpolazione cubica monotona (niente rimbalzi
 * né distorsioni dovute a salti come il cannone). `start` sposta il traguardo (s = 0).
 */
export function splinePath(verts, step = 2, start = null, cannon = null) {
  const n = verts.length;
  const P = (i) => { const v = verts[((i % n) + n) % n]; return [v.x, v.z]; };
  const SUB = 96;
  const dense = [];
  const vertIdx = [];
  for (let i = 0; i < n; i++) {
    vertIdx.push(dense.length);
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let k = 0; k < SUB; k++) dense.push(centripetal2D(p0, p1, p2, p3, k / SUB));
  }
  const m = dense.length;
  const acc = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = dense[i], b = dense[(i + 1) % m];
    acc[i + 1] = acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = acc[m];
  const wrapS = (s) => ((s % length) + length) % length;
  let j = 0;
  const pointAt = (s) => {
    s = wrapS(s);
    if (acc[j] > s) j = 0;
    while (acc[j + 1] < s) j++;
    const a = dense[j], b = dense[(j + 1) % m];
    const t = (s - acc[j]) / (acc[j + 1] - acc[j] || 1);
    return { x: a[0] + (b[0] - a[0]) * t, y: 0, z: a[1] + (b[1] - a[1]) * t };
  };
  let s0 = 0;
  if (start) {
    let bd = Infinity;
    for (let i = 0; i < m; i++) {
      const d = (dense[i][0] - start.x) ** 2 + (dense[i][1] - start.z) ** 2;
      if (d < bd) { bd = d; s0 = acc[i]; }
    }
  }
  const vertS = vertIdx.map((idx) => wrapS(acc[idx] - s0));
  const count = Math.round(length / step);
  const ds = length / count;
  const pts = [];
  for (let i = 0; i < count; i++) { j = 0; pts.push(pointAt(s0 + i * ds)); }

  const flat = !verts.some((v) => v.y);
  if (!flat) {
    if (cannon) {
      const nearV = (q) => {
        let best = 0, bd = Infinity;
        verts.forEach((v, i) => { const d = (v.x - q.x) ** 2 + (v.z - q.z) ** 2; if (d < bd) { bd = d; best = i; } });
        return best;
      };
      const iFrom = nearV(cannon.from), iTo = nearV(cannon.to);
      const knots = [];
      let prevU = -1;
      for (let k = 0; k < n; k++) {
        const idx = (iTo + k) % n;
        let u = wrapS(vertS[idx] - vertS[iTo]);
        if (u < prevU) u += length;
        knots.push([u, verts[idx].y ?? 0]);
        prevU = u;
        if (idx === iFrom) break;
      }
      const yFn = monotone(knots);
      const driveLen = knots[knots.length - 1][0];
      const canLen = length - driveLen;
      for (let i = 0; i < count; i++) {
        const u = wrapS(i * ds - vertS[iTo]);
        if (u <= driveLen) pts[i].y = yFn(u);
        else if (u - driveLen < 2 * ds) pts[i].y = yFn(driveLen);
        else if (length - u < 2 * ds) pts[i].y = yFn(0);
        else pts[i].y = yFn(driveLen) + (yFn(0) - yFn(driveLen)) * ((u - driveLen) / canLen);
      }
      for (let pass = 0; pass < 4; pass++) {
        const ny = pts.map((p) => p.y);
        for (let i = 0; i < count; i++) {
          const u = wrapS(i * ds - vertS[iTo]);
          if (u < 2 * ds || driveLen - u < 2 * ds) continue;
          ny[i] = 0.25 * pts[(i - 1 + count) % count].y + 0.5 * pts[i].y + 0.25 * pts[(i + 1) % count].y;
        }
        for (let i = 0; i < count; i++) pts[i].y = ny[i];
      }
    } else {
      const knots = [];
      for (let rep = -1; rep <= 1; rep++) for (let i = 0; i < n; i++) knots.push([vertS[i] + rep * length, verts[i].y ?? 0]);
      knots.sort((a, b) => a[0] - b[0]);
      const yFn = monotone(knots);
      for (let i = 0; i < count; i++) pts[i].y = yFn(i * ds);
    }
  }

  for (let i = 0; i < count; i++) {
    const p = pts[(i - 1 + count) % count], q = pts[(i + 1) % count];
    pts[i].a = Math.atan2(q.x - p.x, q.z - p.z);
  }
  // curvatura (positiva = curva a destra), appena lisciata: serve a IA e cordoli
  const raw = pts.map((_, i) => -wrapAngle(pts[(i + 1) % count].a - pts[(i - 1 + count) % count].a) / (2 * ds));
  pts.forEach((p, i) => {
    let sum = 0;
    for (let d = -2; d <= 2; d++) sum += raw[(i + d + count) % count];
    p.k = Math.abs(sum / 5) < 0.004 ? 0 : sum / 5;
  });
  return { pts, length, ds, flat };
}

/** La linea centrale del circuito: vertici con raccordi, oppure spline dell'editor. */
export const mainLine = (def, step = 2) => (def.spline ? splinePath(def.path, step, def.start, def.cannon) : filletPath(def.path, true, step));

/** Interpolazione cubica monotona (Fritsch-Carlson) tra nodi [u, y]: niente scalini né rimbalzi. */
export function monotone(knots) {
  const n = knots.length;
  const u = knots.map((k) => k[0]), y = knots.map((k) => k[1]);
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (u[i + 1] - u[i]));
  const m = y.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= u[0]) return y[0];
    if (x >= u[n - 1]) return y[n - 1];
    let i = 0;
    while (x > u[i + 1]) i++;
    const h = u[i + 1] - u[i], t = (x - u[i]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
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

/** Punto della linea centrale più vicino (in pianta): indice, distanza s e scostamento laterale. */
function project(pts, ds, q, from = 0, count = pts.length) {
  const n = pts.length;
  let best = 0, bd = Infinity;
  for (let k = 0; k < count; k++) {
    const i = (from + k + n) % n;
    const d = (pts[i].x - q.x) ** 2 + (pts[i].z - q.z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const p = pts[best];
  const along = (q.x - p.x) * Math.sin(p.a) + (q.z - p.z) * Math.cos(p.a);
  const lat = -(q.x - p.x) * Math.cos(p.a) + (q.z - p.z) * Math.sin(p.a);
  const len = n * ds;
  return { i: best, s: (((best * ds + along) % len) + len) % len, lat, d: Math.sqrt(bd) };
}

/**
 * Cannone: tra `from` e `to` la "strada" è la traiettoria di volo, una parabola che parte
 * quasi in verticale, passa `over` metri sopra l'arrivo e ci ricade sopra.
 */
function cannonArc(def, pts, ds, length) {
  const n = pts.length;
  const s0 = project(pts, ds, def.from).s;
  let s1 = project(pts, ds, def.to).s;
  if (s1 < s0) s1 += length;
  const len = s1 - s0;
  const yOf = (s) => { const f = ((s % length) + length) % length / ds; const i = Math.floor(f) % n; return pts[i].y + (pts[(i + 1) % n].y - pts[i].y) * (f - Math.floor(f)); };
  const y0 = yOf(s0), y1 = yOf(s1);
  const rise = y1 - y0;
  const top = Math.max(rise, 0) + (def.over ?? 10);
  const A = 2 * top + 2 * Math.sqrt(Math.max(0, top * (top - rise)));
  const B = A - rise;
  const arc = (u) => y0 + A * u - B * u * u;
  for (let i = 0; i < n; i++) {
    let d = i * ds - s0;
    if (d < 0) d += length;
    if (d <= len) pts[i].y = arc(d / len);
  }
  return { from: s0, to: s1 % length, len, time: def.time ?? 3, arc, slope: (u) => (A - 2 * B * u) / len };
}

export function buildTrack(def) {
  const main = mainLine(def);
  const { pts, length, ds } = main;
  const n = pts.length;
  const road = def.roadHalf;
  const wall = def.roadHalf + def.shoulder;
  const cannon = def.cannon ? cannonArc(def.cannon, pts, ds, length) : null;
  const cut = def.shortcut ? filletPath(def.shortcut.path, false) : null;
  const cutHalf = def.shortcut?.half ?? 0;
  if (cut && def.shortcut.profile) {
    // quote della scorciatoia lungo la sua lunghezza (0 = imbocco, 1 = uscita)
    const f = monotone(def.shortcut.profile);
    cut.pts.forEach((p, i) => { p.y = f((i * cut.ds) / cut.length); });
    cut.flat = false;
  }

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
    // `band`: oltre il bordo della scorciatoia c'è il vuoto prima del muro, si può cadere.
    // Prima di `bandFrom` (frazione della scorciatoia) i bordi restano muri: accanto alla
    // pista non si apre nessuna fessura nel vuoto per chi esce largo.
    const band = def.shortcut.band ?? 0;
    const m = cut.pts.length - 1;
    for (let i = 0; i < m; i++) {
      stamp(dOther, cut.pts[i], cut.pts[i + 1], cutHalf + (i / m >= (def.shortcut.bandFrom ?? 0) ? band : 0));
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
    def, pts, n, ds, length, road, wall, cut, cutHalf, cannon,
    barriers: [...(def.barriers ?? [])],
    ramps: [...(def.ramps ?? [])],
    tricks: def.tricks ?? [],
    pads: [],
    gaps,
    seaY: def.seaY ?? -9,
    flat: main.flat && (!cut || cut.flat),
    // fuori dalle strade c'è il vuoto: chi ci finisce cade e viene rimesso in pista
    hasVoid: !!def.voids,
    pitch: def.pitch ?? 0.35,
    grid: { x0, z0, w, h, cell: CELL, dWall },

    /** Vero se s cade nel tratto di volo del cannone (lì sotto non c'è strada). */
    inCannon(s) {
      if (!cannon) return false;
      const d = (((s - cannon.from) % length) + length) % length;
      return d > 0.5 && d < cannon.len - 0.5;
    },

    /**
     * Quota del terreno solido sotto un punto, o null se sotto c'è il vuoto. `s`, `lat` e
     * `cutT` sono quelli trovati da locate; `top` è la quota assoluta del kart: per chi è in
     * volo vale solo una strada che sta sotto di lui, cercata anche fuori dal tratto atteso.
     */
    surface(x, z, s, lat, cutT, top = Infinity) {
      if (cut && (cutT >= 0 || Math.abs(lat) > road || track.inCannon(s))) {
        const c = track.locateCut(x, z);
        const y = track.cutAt(c.t).y;
        if (c.dist < cutHalf + 0.4 && y <= top + 4.5) return { y, cut: c.t };
      }
      if (Math.abs(lat) <= wall + 0.4 && !track.inCannon(s)) {
        const y = track.heightAt(s);
        if (y <= top + 4.5) return { y, cut: -1, s };
      }
      if (top === Infinity) return null;
      // in volo: la strada più alta tra quelle che passano sotto
      let best = null;
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d2 > (wall + 0.4) ** 2 || p.y > top + 4.5 || track.inCannon(i * ds)) continue;
        if (!best || p.y > best.y) best = { y: p.y, cut: -1, s: i * ds, i };
      }
      return best;
    },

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

    /**
     * Posizione lungo la pista. `hint` è l'indice precedente: la ricerca resta locale quando può.
     * Con `cutOk` falso conta solo la pista principale.
     */
    locate(x, z, hint = -1, cutOk = true, yHint = undefined) {
      let bestSeg = 0, bestT = 0, bestPx = pts[0].x, bestPz = pts[0].z, bd2 = Infinity, bestScore = Infinity;
      const scan = (from, m, checkY) => {
        for (let k = 0; k < m; k++) {
          const i = (from + k + n) % n;
          const p = pts[i], q = pts[(i + 1) % n];
          const dx = q.x - p.x, dz = q.z - p.z;
          const l2 = dx * dx + dz * dz;
          const t = l2 ? clamp(((x - p.x) * dx + (z - p.z) * dz) / l2, 0, 1) : 0;
          const px = p.x + dx * t, pz = p.z + dz * t;
          const d2 = (x - px) ** 2 + (z - pz) ** 2;
          let score = d2;
          if (checkY) {
            const dy = Math.abs(p.y + (q.y - p.y) * t - yHint);
            if (dy > 2.5) score += (dy - 2.5) ** 2 * 16;
          }
          if (score < bestScore) {
            bestScore = score;
            bd2 = d2;
            bestSeg = i;
            bestT = t;
            bestPx = px;
            bestPz = pz;
          }
        }
      };
      const useY = yHint !== undefined && !track.flat;
      if (hint >= 0) scan(hint - 6, 13, useY);
      const localP = pts[bestSeg], localQ = pts[(bestSeg + 1) % n];
      const localY = localP.y + (localQ.y - localP.y) * bestT;
      if (hint < 0 || bd2 > (wall + 2) ** 2 || (useY && Math.abs(localY - yHint) > 14)) {
        bestScore = Infinity;
        bd2 = Infinity;
        scan(0, n, useY);
      }
      const p = pts[bestSeg], q = pts[(bestSeg + 1) % n];
      const bestY = p.y + (q.y - p.y) * bestT;
      const a = p.a + wrapAngle(q.a - p.a) * bestT;
      const d = Math.sqrt(bd2);
      const cross = -(x - bestPx) * Math.cos(a) + (z - bestPz) * Math.sin(a);
      const lat = cross < 0 ? -d : d;
      // Proiezione continua sul ventaglio delle normali: elimina i salti di `s` (e di quota)
      // quando si guida sul lato interno di una curva in pendenza.
      const dot = (idx) => {
        const v = pts[(idx + n) % n];
        return (x - v.x) * Math.sin(v.a) + (z - v.z) * Math.cos(v.a);
      };
      let seg = bestSeg;
      let d0 = dot(seg), d1 = dot(seg + 1);
      for (let k = 0; k < 3 && d0 < 0 && d1 < 0; k++) { seg = (seg - 1 + n) % n; d1 = d0; d0 = dot(seg); }
      for (let k = 0; k < 3 && d0 > 0 && d1 > 0; k++) { seg = (seg + 1) % n; d0 = d1; d1 = dot(seg + 1); }
      const sOff = (d0 >= 0 && d1 <= 0 && d0 - d1 > 1e-6) ? (seg + d0 / (d0 - d1)) : (bestSeg + bestT);
      let s = track.wrapS(sOff * ds);
      // nella scorciatoia il progresso segue la scorciatoia, altrimenti salterebbe.
      // Sopra al tratto del cannone non c'è strada: lì vale sempre la scorciatoia.
      const overCannon = track.inCannon(s);
      const nearCannonEnd = cannon && track.wrapS(s - cannon.to) < ds * 2;
      if (cut && cutOk && (Math.abs(lat) > road || overCannon || (useY && Math.abs(bestY - yHint) > 5))) {
        const c = track.locateCut(x, z);
        const cutMatchY = useY && Math.abs(track.cutAt(c.t).y - yHint) + 1.5 < Math.abs(bestY - yHint);
        if (c.dist < cutHalf + (track.hasVoid ? 0.4 : 0) && (overCannon || (nearCannonEnd && Math.abs(lat) > road) || cutMatchY || sample(dMain, x, z) > road)) {
          s = track.wrapS(track.cutFrom + (track.cutTo - track.cutFrom) * c.t);
          return { i: bestSeg, s, lat, cut: c.t };
        }
      }
      return { i: bestSeg, s, lat, cut: -1 };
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
      return { x: p.x + (q.x - p.x) * u, z: p.z + (q.z - p.z) * u, y: p.y + (q.y - p.y) * u, a: p.a + wrapAngle(q.a - p.a) * u };
    },

    /** Orientamento e pendenza della strada al punto (s, cutT), senza sconfinare nel cannone. */
    roadFrame(s, cutT = -1) {
      if (cutT >= 0 && cut) {
        const a = track.cutAt(cutT).a;
        if (cut.flat || cut.length <= 0) return { slope: 0, a };
        const du = 2 / cut.length;
        const t0 = clamp(cutT - du, 0, 1), t1 = clamp(cutT + du, 0, 1);
        const chord = (t1 - t0) * cut.length;
        const slope = chord > 1e-3 ? Math.atan2(track.cutAt(t1).y - track.cutAt(t0).y, chord) : 0;
        return { slope, a };
      }
      const a = track.at(s).a;
      if (main.flat) return { slope: 0, a };
      let s0 = s - 2, s1 = s + 2;
      if (cannon && !track.inCannon(s)) {
        const pad = ds + 0.5;
        const dTo = track.wrapS(cannon.from - s);
        const dFrom = track.wrapS(s - cannon.to);
        if (dTo < 2 + pad) { s1 = cannon.from - pad; s0 = s1 - 4; }
        else if (dFrom < 2 + pad) { s0 = cannon.to + pad; s1 = s0 + 4; }
      }
      return { slope: Math.atan2(track.heightAt(s1) - track.heightAt(s0), 4), a };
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
    // da che lato della pista si apre la scorciatoia (+1 = destra)
    track.cutSide = Math.sign(project(pts, ds, cut.pts[Math.min(cut.pts.length - 1, 6)]).lat) || 1;
  }

  const sOf = (q) => project(pts, ds, q).s;
  if (def.overpass) addOverpass(track, def, sOf);

  // pannelli turbo sulla strada: in coordinate di pista
  for (const p of def.pads ?? []) {
    const q = project(pts, ds, p.at);
    track.pads.push({ s: q.s, lat: p.lat ?? q.lat, len: p.len ?? 6, half: p.half ?? 2.3, t: p.t ?? 1.2, mul: p.mul ?? 1.36 });
  }
  // rampe messe dove dice l'editor, allineate alla strada
  for (const r of def.jumps ?? []) {
    const q = project(pts, ds, r.at);
    const lat = r.lat ?? q.lat, len = r.len ?? 5;
    track.ramps.push({ a: track.at(q.s - len / 2, lat), b: track.at(q.s + len / 2, lat), half: r.half ?? 3.6, vy: r.vy ?? 8, height: r.height ?? 1.6 });
  }
  // ostacoli fissi (pile di barili): barriere puntiformi alla quota della strada
  for (const o of def.props ?? []) {
    const q = project(pts, ds, o.at);
    const p = track.at(q.s + (o.ds ?? 0), o.lat ?? q.lat);
    track.barriers.push({ a: { x: p.x, z: p.z }, b: { x: p.x, z: p.z }, r: o.r ?? 1.5, h: o.h ?? 2.4, y0: p.y, kind: o.kind ?? 'barrels' });
  }

  // blocchi strumento: file trasversali sulla strada e singoli nella scorciatoia
  track.boxes = [];
  for (const row of def.boxRows) {
    const s = row.at ? sOf(row.at) + (row.ds ?? 0) : row.s;
    for (const lat of row.lats) {
      const p = track.at(s, lat);
      track.boxes.push({ x: p.x, y: p.y, z: p.z });
    }
  }
  for (const t of def.shortcut?.boxes ?? []) {
    const p = track.cutAt(t);
    track.boxes.push({ x: p.x, y: p.y, z: p.z });
  }
  return track;
}

/**
 * Sovrappassi: in pianta le due carreggiate si sovrappongono, quindi il muro "piatto" lì non
 * c'è. Sul ponte servono parapetti alla quota del ponte, sotto servono pareti alla quota di
 * sotto: barriere che seguono la strada anche in pendenza (y0 -> y1).
 * Un tratto del parapetto può essere fragile (`def.fragile`): sfondato con un turbo fa cadere
 * il kart sulla pista di sotto, nel punto `land`.
 */
function addOverpass(track, def, sOf) {
  const { pts, n, ds, road, wall } = track;
  const mark = new Int8Array(n);
  const gap = new Float32Array(n).fill(Infinity);
  const sep = Math.ceil((wall * 5) / ds);
  for (let i = 0; i < n; i++) {
    if (track.inCannon(i * ds)) continue;
    for (let j = 0; j < n; j++) {
      const di = Math.abs(i - j);
      if (Math.min(di, n - di) < sep || track.inCannon(j * ds)) continue;
      if ((pts[i].x - pts[j].x) ** 2 + (pts[i].z - pts[j].z) ** 2 > (2 * wall + 1) ** 2) continue;
      const dy = pts[i].y - pts[j].y;
      if (Math.abs(dy) < 3) continue;
      mark[i] = Math.sign(dy);
      gap[i] = Math.min(gap[i], Math.abs(dy));
    }
  }
  // tratti consecutivi con lo stesso segno, allungati di qualche metro per sicurezza
  const runs = [];
  let start = mark.findIndex((m, i) => m !== 0 && mark[(i - 1 + n) % n] !== m);
  if (start < 0) return;
  for (let k = 0, i = start; k < n; k++, i = (start + k) % n) {
    if (!mark[i] || mark[(i - 1 + n) % n] === mark[i]) continue;
    let j = i, g = Infinity;
    while (mark[j % n] === mark[i] && j - i < n) { g = Math.min(g, gap[j % n]); j++; }
    runs.push({ high: mark[i] > 0, from: (i - 3) * ds, to: (j + 3) * ds, gap: g });
  }
  const segs = (from, to, lat, opts) => {
    const out = [];
    for (let s = from; s < to - 0.5; s += 4) {
      const a = track.at(s, lat), b = track.at(Math.min(s + 4, to), lat);
      out.push({ a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, y0: a.y, y1: b.y, s, ...opts });
    }
    return out;
  };
  track.overpass = runs;
  for (const r of runs) {
    for (const side of [-1, 1]) {
      const rail = r.high
        ? segs(r.from, r.to, side * (road + 1.1), { r: 0.3, h: 1.3, kind: 'parapet', side })
        : segs(r.from, r.to, side * (wall - 0.35), { r: 0.4, h: Math.min(7, r.gap - 2), kind: 'tunnel', side });
      track.barriers.push(...rail);
      r[side > 0 ? 'right' : 'left'] = rail;
    }
  }

  const f = def.fragile;
  const high = runs.find((r) => r.high);
  if (!f || !high) return;
  // il punto dove la pista di sotto passa sotto il ponte
  const low = runs.find((r) => !r.high);
  let cross = high.from, bd = Infinity;
  for (let s = high.from; s <= high.to; s += 1) {
    const p = track.at(s);
    for (let t = low.from; t <= low.to; t += 2) {
      const q = track.at(t);
      const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (d < bd) { bd = d; cross = s; }
    }
  }
  const landS = sOf(f.land);
  const lp = track.at(landS);
  const cp = track.at(cross + (f.from + f.to) / 2);
  const side = Math.sign(-(lp.x - cp.x) * Math.cos(cp.a) + (lp.z - cp.z) * Math.sin(cp.a));
  const rail = high[side > 0 ? 'right' : 'left'];
  for (const b of rail) if (b.s >= cross + f.from - 0.1 && b.s < cross + f.to) Object.assign(b, { fragile: true, kind: 'fragile', broken: 0 });
  track.drop = { s: landS, y: lp.y, a: lp.a, side, from: cross + f.from, to: cross + f.to, cross };
}

export function segDist(x, z, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1) : 0;
  const px = a.x + dx * t, pz = a.z + dz * t;
  return { d: Math.hypot(x - px, z - pz), t, px, pz };
}
