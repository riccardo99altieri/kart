import { clamp } from './util.js';

// Il giro della morte. La strada piana si stringe, si alza e si richiude su se stessa: chi entra a sinistra
// esce a destra, così entrata e uscita non si toccano. In pianta occupa solo `gap` metri di linea centrale
// (da `from` a `to`); dentro si conta `u`, i metri percorsi sull'anello, e `lat` rispetto al suo centro.

const smooth01 = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const smoother = (t) => { const u = clamp(t, 0, 1); return u * u * u * (u * (6 * u - 15) + 10); };
const N = 360;

/**
 * Prepara l'anello e adatta la linea centrale: nell'imbuto prima (`ease` metri) si sposta a sinistra di mezzo
 * `shift`, dopo rientra da destra. `at` è il punto dell'editor, `R` il raggio, `half` la mezza larghezza.
 */
export function makeLoop({ at, R = 18, gap = 8, shift = 12, half = 5, ease = 34 }, pts, ds, length) {
  const n = pts.length;
  let c = 0, bd = Infinity;
  pts.forEach((p, i) => { const d = (p.x - at.x) ** 2 + (p.z - at.z) ** 2; if (d < bd) { bd = d; c = i; } });
  const i0 = c - Math.round(gap / ds / 2), i1 = i0 + Math.round(gap / ds);
  const from = i0 * ds, to = i1 * ds, span = to - from;
  const a = pts[c].a, fx = Math.sin(a), fz = Math.cos(a), rx = -Math.cos(a), rz = Math.sin(a);
  const o = pts[(i0 + n) % n], base = { x: o.x, z: o.z }, y0 = o.y, y1 = pts[i1 % n].y;

  // quanto manca all'anello, in metri con segno: negativo prima, positivo dopo, 0 dentro
  const signed = (s) => {
    const d = ((((s - from) % length) + length) % length), b = length - d;
    return d <= span ? 0 : d - span < b ? d - span : -b;
  };
  const squeeze = (d) => 1 - smooth01((Math.abs(d) - 6) / (ease - 6)); // 1 all'imbocco, 0 dove la strada è di nuovo larga
  const side = (d) => (d < 0 ? -1 : 1) * (shift / 2) * squeeze(d);
  const reach = Math.ceil(ease / ds) + 1, moved = [];
  for (let i = i0 - reach; i <= i1 + reach; i++) {
    const p = pts[(i + n) % n], inside = i > i0 && i < i1;
    const lat = inside ? -shift / 2 + (shift * (i - i0)) / (i1 - i0) : i <= i0 ? -(shift / 2) * squeeze((i - i0) * ds) : side((i - i1) * ds || 1e-6);
    // vicino all'anello la strada è dritta: la curva dolce del circuito si riassorbe nell'imbuto
    const k = squeeze(i <= i0 ? (i - i0) * ds : i >= i1 ? (i - i1) * ds : 0), along = (i - i0) * ds;
    const X = p.x + (base.x + fx * along - p.x) * k, Z = p.z + (base.z + fz * along - p.z) * k;
    moved.push([p, X + rx * lat, Z + rz * lat, k > 0.999]);
  }
  for (const [p, x, z] of moved) { p.x = x; p.z = z; }
  for (let i = i0 - reach - 1; i <= i1 + reach + 1; i++) {
    const p = pts[(i + n) % n], q = pts[(i - 1 + n) % n], r = pts[(i + 1 + n) % n];
    p.a = i >= i0 - 1 && i <= i1 + 1 ? a : Math.atan2(r.x - q.x, r.z - q.z);
  }

  const centre = (t) => {
    const th = t * Math.PI * 2, f = span * t + R * Math.sin(th), h = R * (1 - Math.cos(th)) + y0 + (y1 - y0) * t, l = -shift / 2 + shift * smoother(t);
    return [base.x + fx * f + rx * l, h, base.z + fz * f + rz * l];
  };
  const P = [], U = [0];
  for (let i = 0; i <= N; i++) {
    P.push(centre(i / N));
    if (i) U.push(U[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  }
  const len = U[N];
  const tOf = (u) => {
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (U[m] <= u) lo = m; else hi = m; }
    return (lo + clamp((u - U[lo]) / (U[hi] - U[lo]), 0, 1)) / N;
  };
  const loop = {
    from, to, gap: span, len, half, R, a, shift, ease,
    entry: { x: base.x + rx * (-shift / 2), z: base.z + rz * (-shift / 2), y: y0 },
    exit: { x: base.x + fx * span + rx * (shift / 2), z: base.z + fz * span + rz * (shift / 2), y: y1 },
    centre: { x: base.x + (fx * span) / 2, y: (y0 + y1) / 2 + R, z: base.z + (fz * span) / 2 },
    squeeze: (s) => squeeze(signed(s)),
    signed,
    /** Punto dell'anello a `u` metri e `lat` di lato, `up` metri sopra il fondo: posizione, verso di marcia (t) e normale (n). */
    at(u, lat = 0, up = 0) {
      const t = tOf(clamp(u, 0, len)), e = 0.5 / N, p = centre(t), q0 = centre(t - e), q1 = centre(t + e);
      // la normale sta nel piano verticale dell'anello: di lato la strada resta in piano
      let tf = (q1[0] - q0[0]) * fx + (q1[2] - q0[2]) * fz, ty = q1[1] - q0[1];
      const l = Math.hypot(tf, ty);
      tf /= l; ty /= l;
      const T = [fx * tf, ty, fz * tf], M = [-fx * ty, tf, -fz * ty];
      return { x: p[0] + rx * lat + M[0] * up, y: p[1] + M[1] * up, z: p[2] + rz * lat + M[2] * up, t: T, n: M, r: [rx, 0, rz] };
    },
    /** Il contrario di `at`: `u` e `lat` di un punto nello spazio, o null se è lontano dal fondo più di `tol`. */
    find(x, y, z, tol = 2.5) {
      let best = -1, b2 = Infinity;
      for (let i = 0; i <= N; i += 2) {
        const q = P[i], f = (x - q[0]) * fx + (z - q[2]) * fz, d = f * f + (y - q[1]) ** 2, l = (x - q[0]) * rx + (z - q[2]) * rz;
        const m = d + Math.max(0, Math.abs(l) - half - 0.6) ** 2;
        if (m < b2) { b2 = m; best = i; }
      }
      if (b2 > tol * tol) return null;
      const q = P[best];
      return { u: U[best], lat: (x - q[0]) * rx + (z - q[2]) * rz };
    },
  };
  return loop;
}
