import { clamp } from './util.js';

// Circuiti a più piani (Bagno). Due cose che la pista "a nastro" non sa fare:
// - la conca (`basin`): una vasca larga in cui si guida dove si vuole, con fondo e sponde curve.
//   Al suo interno la linea centrale è dritta, quindi (s, lat) sono già le coordinate della vasca;
// - il piano di sotto: la scorciatoia ha la sua quota e i suoi muri, e può passare sotto a pista e
//   pavimento. Ci si arriva cadendo dal bordo aperto della pista dentro il catino (`bowl`).

const ease = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

/** La vasca: `u` metri dal bordo d'ingresso verso l'uscita, `v` verso destra. */
export function makeBasin(b) {
  const len = Math.hypot(b.b.x - b.a.x, b.b.z - b.a.z);
  const ux = (b.b.x - b.a.x) / len, uz = (b.b.z - b.a.z) / len;
  // larga e dritta, poi si chiude a imbuto verso la salita che porta fuori
  const half = (u) => b.out + (b.half - b.out) * (1 - clamp((u - b.funnel) / (len - b.funnel), 0, 1) ** 1.6);
  const climb = (u) => ease((u - b.climb) / (len - b.climb));
  return {
    ...b, len, ux, uz, halfAt: half,
    local: (x, z) => ({ u: (x - b.a.x) * ux + (z - b.a.z) * uz, v: -(x - b.a.x) * uz + (z - b.a.z) * ux }),
    point: (u, v = 0) => ({ x: b.a.x + ux * u - uz * v, z: b.a.z + uz * u + ux * v }),
    /** Il raccordo curvo tra fondo e sponde: quanto il fondo si alza vicino alle pareti. */
    edge(u, v) {
      const d = clamp(Math.min(half(u) - Math.abs(v), u) / b.curveW, 0, 1);
      return b.curveH * (1 - d) ** 2 * (1 - climb(u)) ** 2;
    },
    y(u, v) { return b.floor + (b.rim - b.floor) * climb(u) + this.edge(u, v); },
    /** Contorno percorribile, in senso orario partendo dall'ingresso. */
    outline(step = 12) {
      const us = [0];
      for (let u = b.funnel; u < len - 1; u += step) us.push(u);
      us.push(len);
      return [...us.map((u) => this.point(u, -half(u))), ...us.reverse().map((u) => this.point(u, half(u)))];
    },
  };
}

/** Aggiunge al circuito i suoi piani: sostituisce le domande "dove sono" e "cosa ho sotto". */
export function addLayers(track, def, { sampleMain, sampleCut, polyDist }) {
  const L = def.layers;
  const { pts, ds, length, road, cut } = track;
  const basin = track.basin;
  const base = { locate: track.locate, at: track.at, heightAt: track.heightAt, roadFrame: track.roadFrame };
  const sA = track.locate(basin.a.x, basin.a.z, -1, false).s; // s del bordo da cui ci si tuffa
  const near = (s) => { const d = track.wrapS(s - sA); return d > length / 2 ? d - length : d; };
  const LIP = 2 * ds;
  const inside = (s) => { const u = near(s); return u > 0 && u <= basin.len; };
  const bowl = track.bowl;

  /** Il punto della vasca, o null se si è fuori dalle sue sponde. */
  const tubAt = (x, z) => {
    const q = basin.local(x, z);
    return q.u > 0 && q.u <= basin.len && Math.abs(q.v) <= basin.halfAt(q.u) + 2.5 ? q : null;
  };
  const cutS = (t) => track.wrapS(track.cutFrom + (track.cutTo - track.cutFrom) * t);

  /** Il catino e il tubo che ne esce: quota e avanzamento, o null se lì sotto non c'è niente. */
  const pipeAt = (x, z) => {
    if (sampleCut(x, z) > 2) return null; // la griglia risponde subito dove il tubo non c'è
    const c = track.locateCut(x, z);
    const inner = polyDist(x, z, bowl.poly);
    if (inner > 0.6 && c.dist > track.cutHalfAt(c.t) + 0.4) return null;
    let y = track.cutAt(c.t).y;
    // fuori dalla scia dello scarico la ceramica risale verso il bordo
    if (inner < 0.6) y += bowl.rise * (1 - clamp(-inner / bowl.slopeW, 0, 1)) ** 2 * ease((c.dist - track.cutHalf) / 9);
    return { t: c.t, dist: c.dist, y, bowl: inner <= 0.6 };
  };
  const openAt = (s, lat) => L.openEdges.some((e) => lat * e.side > (e.beyond ?? 0) && s >= e.from && s <= e.to);
  /** Vero se quel punto sta sulla pista vera e propria, o su un'area unita ad essa. */
  const joined = (def.areas ?? []).map((a) => a.poly);
  const onMain = (x, z, s, lat) => Math.abs(lat) <= road + 0.4 || joined.some((p) => polyDist(x, z, p) < 0.4);
  // Un'area con `span` sta di fianco a un tratto preciso di pista: progresso e quota vengono da lì,
  // anche dove in pianta sarebbe più vicino l'altro ramo della curva (se no in mezzo c'è uno scalino)
  const spans = (def.areas ?? []).filter((a) => a.span).map((a) => {
    const xs = a.poly.map((p) => p.x), zs = a.poly.map((p) => p.z);
    return { ...a, x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1 };
  });
  const spanAt = (x, z) => spans.find((a) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1 && polyDist(x, z, a.poly) < 0.5)?.span;
  /** Quanto si alza la strada in un punto: le aree con `lift` sono rampe che salgono contro il verso di marcia. */
  const liftAt = (x, z, s) => {
    for (const a of spans) {
      if (!a.lift || s < a.span.from || s > a.span.to || x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1) continue;
      const u = (a.lift.x - x) * a.axis.ux + (a.lift.z - z) * a.axis.uz, { foot, slope } = a.lift;
      if (u <= 0 || polyDist(x, z, a.poly) > 0.5) continue;
      return slope * (u < foot ? (u * u) / (2 * foot) : u - foot / 2);
    }
    return 0;
  };
  // strade alternative per i piloti della CPU: linee da seguire a vista
  const routes = L.routes.map((r) => {
    const line = [...r.path, ...(r.pipe ? cut.pts.slice(Math.ceil(bowl.mouthT * (cut.pts.length - 1))) : [])];
    const at = [0];
    for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
    return { ...r, line, at };
  });

  Object.assign(track, {
    layers: L,
    basinS: { from: sA, to: track.wrapS(sA + basin.len) },
    inBasin: inside,
    basinU: near,
    tubAt, pipeAt, routes,

    /** Punto da puntare `look` metri più avanti lungo una strada alternativa; null quando è finita. */
    routeAim(r, x, z, look) {
      let bd = Infinity, at = 0;
      for (let i = 0; i + 1 < r.line.length; i++) {
        const a = r.line[i], b = r.line[i + 1], len = r.at[i + 1] - r.at[i];
        const u = clamp(((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (len * len), 0, 1);
        const d = Math.hypot(a.x + (b.x - a.x) * u - x, a.z + (b.z - a.z) * u - z);
        if (d < bd) { bd = d; at = r.at[i] + len * u; }
      }
      const i = r.at.findIndex((v) => v > at + look);
      if (i < 0) return null;
      const a = r.line[i - 1], b = r.line[i], u = (at + look - r.at[i - 1]) / (r.at[i] - r.at[i - 1]);
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u };
    },

    heightAt(s, lat = 0) {
      const u = near(s);
      if (u > 0 && u <= basin.len) return basin.y(u, lat);
      if (u <= 0 && u > -LIP) { // l'orlo: oltre c'è il salto, non si interpola con il fondo
        const y0 = base.heightAt(sA - LIP);
        return y0 + (basin.rim - y0) * (1 + u / LIP);
      }
      const y = base.heightAt(s);
      if (lat <= road) return y;
      const p = base.at(s, lat);
      return y + liftAt(p.x, p.z, s);
    },
    at(s, lat = 0) {
      const p = base.at(s, lat);
      p.y = track.heightAt(s, lat);
      return p;
    },

    locate(x, z, hint = -1, cutOk = true, yHint = undefined) {
      const tub = tubAt(x, z);
      if (tub) {
        const s = track.wrapS(sA + tub.u);
        return { i: Math.floor(s / ds) % pts.length, s, lat: tub.v, cut: -1 };
      }
      const c = cutOk ? pipeAt(x, z) : null;
      if (c && sampleMain(x, z) > 2) { // solo tubo: la pista qui non passa, inutile cercarla
        const s = cutS(c.t);
        return { i: Math.floor(s / ds) % pts.length, s, lat: 0, cut: c.t };
      }
      let m = base.locate(x, z, hint, false, yHint);
      const span = spanAt(x, z);
      if (span && (m.s < span.from || m.s > span.to)) m = base.locate(x, z, -1, false, undefined, span);
      if (!c) return m;
      if (onMain(x, z, m.s, m.lat) && (yHint === undefined || Math.abs(track.heightAt(m.s, m.lat) - yHint) <= Math.abs(c.y - yHint))) return m;
      return { i: m.i, s: cutS(c.t), lat: m.lat, cut: c.t };
    },

    surface(x, z, s, lat, cutT, top = Infinity, step = 0.35) {
      if (cutT >= 0) {
        const c = pipeAt(x, z);
        return c && c.y <= top + step ? { y: c.y, cut: c.t, s: cutS(c.t) } : null;
      }
      if (!tubAt(x, z) && !onMain(x, z, s, lat)) return null;
      const y = track.heightAt(s, lat);
      return y <= top + step ? { y, cut: -1, s } : null;
    },

    roadFrame(s, cutT = -1, lat = 0, x, z) {
      if (cutT >= 0) {
        const f = base.roadFrame(s, cutT);
        const g = x === undefined ? null : track.slopeAt(x, z, cutT);
        if (!g) return f;
        const sx = Math.sin(f.a), cz = Math.cos(f.a);
        return { a: f.a, slope: Math.atan(g.x * sx + g.z * cz), bank: Math.atan(-g.x * cz + g.z * sx) };
      }
      if (x !== undefined && liftAt(x, z, s) > 0) { // rampa d'atterraggio: la pendenza è la sua, non quella della strada accanto
        const a = base.at(s).a, e = 0.4, sx = Math.sin(a), cz = Math.cos(a);
        const gx = (liftAt(x + e, z, s) - liftAt(x - e, z, s)) / (2 * e), gz = (liftAt(x, z + e, s) - liftAt(x, z - e, s)) / (2 * e);
        const along = (base.heightAt(s + 2) - base.heightAt(s - 2)) / 4;
        return { a, slope: Math.atan(along + gx * sx + gz * cz), bank: Math.atan(-gx * cz + gz * sx) };
      }
      const u = near(s);
      const lo = u > 0 && u < 2 ? s - u + 0.01 : s - 2;
      const hi = u <= 0 && u > -2 ? s - u - 0.01 : s + 2;
      const slope = Math.atan2(track.heightAt(hi, lat) - track.heightAt(lo, lat), hi - lo);
      const bank = inside(s) ? Math.atan((track.heightAt(s, lat + 0.8) - track.heightAt(s, lat - 0.8)) / 1.6) : 0;
      return { a: base.at(s).a, slope, bank };
    },

    /** Quanto è inclinata la ceramica del catino (dy/dx, dy/dz); null nel tubo, dove vale la sua pendenza. */
    slopeAt(x, z, cutT) {
      if (cutT < 0 || polyDist(x, z, bowl.poly) > 0) return null;
      const h = (a, b) => pipeAt(a, b)?.y;
      const e = 0.7, x0 = h(x - e, z), x1 = h(x + e, z), z0 = h(x, z - e), z1 = h(x, z + e);
      if (x0 === undefined || x1 === undefined || z0 === undefined || z1 === undefined) return null;
      return { x: (x1 - x0) / (2 * e), z: (z1 - z0) / (2 * e) };
    },

    /** Spinta del terreno su un kart a terra (m/s²): sulle sponde curve si scivola giù, nel water l'acqua porta allo scarico. */
    pullAt(x, z, s, lat, cutT) {
      if (cutT >= 0) {
        const g = track.slopeAt(x, z, cutT);
        if (!g) return null;
        const to = track.cutAt(bowl.mouthT), d = Math.hypot(to.x - x, to.z - z) || 1;
        return { x: -g.x * bowl.slide + ((to.x - x) / d) * bowl.flow, z: -g.z * bowl.slide + ((to.z - z) / d) * bowl.flow };
      }
      const u = near(s);
      if (u <= 0 || u > basin.len) return null;
      const e = 0.7, gu = (basin.edge(u + e, lat) - basin.edge(Math.max(0, u - e), lat)) / (2 * e), gv = (basin.edge(u, lat + e) - basin.edge(u, lat - e)) / (2 * e);
      if (Math.abs(gu) + Math.abs(gv) < 0.02) return null;
      return { x: -(gu * basin.ux - gv * basin.uz) * basin.slide, z: -(gu * basin.uz + gv * basin.ux) * basin.slide };
    },

    /** Il terreno che rallenta sotto un punto (acqua, dentifricio...), o null. */
    zoneAt(x, z, s, lat, cutT) {
      if (cutT >= 0) return polyDist(x, z, bowl.poly) < 0 ? L.zones.bowl : L.zones.pipe;
      if (inside(s)) return basin.y(near(s), lat) < basin.water ? L.zones.tub : null;
      if (Math.abs(lat) <= road) return null;
      return polyDist(x, z, L.slow.poly) < 0.5 ? L.zones.slow : null;
    },

    hasWallAt: (s, lat = 0, cutT = -1) => cutT >= 0 || !openAt(s, lat),
    wallDist: (x, z, cutT = -1) => (cutT >= 0 ? sampleCut : sampleMain)(x, z),
    wallNormal(x, z, cutT = -1) {
      const f = cutT >= 0 ? sampleCut : sampleMain, e = 0.75;
      const gx = f(x + e, z) - f(x - e, z), gz = f(x, z + e) - f(x, z - e);
      const l = Math.hypot(gx, gz) || 1;
      return { x: -gx / l, z: -gz / l };
    },
  });

  // parapetti alla quota della loro strada: dove due piani si incrociano i muri in pianta non bastano
  for (const r of L.rails) {
    if (r.end) { // un pezzo solo, dal bordo della pista a un punto qualsiasi
      const a = track.at(r.from, r.lat);
      track.barriers.push({ a: { x: a.x, z: a.z }, b: r.end, y0: a.y, r: 0.3, h: r.h, kind: r.kind ?? 'rail' });
      continue;
    }
    for (let s = r.from; s < r.to - 0.1; s += 5) {
      const a = track.at(s, r.lat), b = track.at(Math.min(s + 5, r.to), r.lat);
      track.barriers.push({ a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, y0: a.y, y1: b.y, r: 0.3, h: r.h, kind: r.kind ?? 'rail' });
    }
  }
  // la testata della vasca sotto l'orlo da cui ci si tuffa: solida per chi sta giù, non per chi salta
  const w0 = basin.point(0, -road - 1), w1 = basin.point(0, road + 1);
  track.barriers.push({ a: w0, b: w1, y0: basin.floor - 2, r: 0.6, h: basin.rim - basin.floor - 2, kind: 'tub' });
}
