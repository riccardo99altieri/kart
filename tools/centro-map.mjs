// Ricava i palazzi di Monza Centro dalla cartina vera e scrive src/render/centroMap.js.
//   node tools/centro-map.mjs <file.json>
// Il file è la risposta di overpass-api.de a:
//   [out:json];(way["building"](45.578,9.266,45.592,9.283);relation["building"](45.578,9.266,45.592,9.283);
//   way["leisure"](45.578,9.266,45.592,9.283););out body geom;
// Dove la strada del gioco è più larga di quella vera il palazzo si arretra: si tiene solo la parte fuori dai muri.
// Va rilanciato se cambia il percorso di CENTRO. Dati © OpenStreetMap contributors (ODbL).
import { readFileSync, writeFileSync } from 'node:fs';
import { buildTrack } from '../src/sim/track.js';
import { CENTRO } from '../src/sim/tracks.js';
import { makeWater, polyDist } from '../src/render/centroWater.js';

const LAT0 = 45.5838, LON0 = 9.2747, KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KZ = 110950;
const at = (q) => ({ x: (q.lon - LON0) * KX, z: -(q.lat - LAT0) * KZ });
const PAVE = 2.4;  // marciapiede tra il muro della pista e le facciate
const REACH = 85;  // oltre, dalla strada non si vedono più
const MONUMENTS = /^(Duomo di Monza|Arengario di Monza|Chiesa di Santa Maria in Strada|Torre di Teodolinda|Torretta Viscontea|Monumento ai Caduti)$|^ingresso ped|^Edicola/i;
/** Spazi da tenere liberi: piazze e monumenti, che la grafica costruisce a mano. [x0, z0, x1, z1] */
const CLEAR = [
  [48, -8, 130, 53], [8, -103, 58, -42], [-60, 152, -18, 177], [153, -34, 179, -4], [48, 372, 70, 392],
  [-122, -8, -60, 60], [36, 0, 58, 58], [286, -238, 300, -208],
];

const track = buildTrack(CENTRO), water = makeWater(track);
const { elements } = JSON.parse(readFileSync(process.argv[2], 'utf8'));

const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.z - b.x * a.z; }, 0) / 2;
/** Toglie i punti quasi allineati (Douglas-Peucker su un anello chiuso). */
function simplify(p, tol) {
  const run = (a, b) => {
    let worst = tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const A = p[a], B = p[b % p.length], q = p[i], dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz);
      const d = l < 0.01 ? Math.hypot(q.x - A.x, q.z - A.z) : Math.abs((q.x - A.x) * dz - (q.z - A.z) * dx) / l;
      if (d > worst) { worst = d; at = i; }
    }
    return at < 0 ? [p[a]] : [...run(a, at), ...run(at, b)];
  };
  let far = 0;
  p.forEach((q, i) => { if (Math.hypot(q.x - p[0].x, q.z - p[0].z) > Math.hypot(p[far].x - p[0].x, p[far].z - p[0].z)) far = i; });
  return [...run(0, far), ...run(far, p.length)];
}
/** Contorni della zona dove `f` è negativa, su una griglia da un metro. */
function contours(f, x0, z0, x1, z1) {
  const w = Math.ceil(x1 - x0) + 1, h = Math.ceil(z1 - z0) + 1, v = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v.push(f(x0 + i, z0 + j) || 1e-6);
  const V = (i, j) => v[j * w + i], segs = new Map();
  const pt = (i, j, dir) => { const a = V(i, j), b = dir ? V(i, j + 1) : V(i + 1, j), t = a / (a - b); return dir ? { x: x0 + i, z: z0 + j + t } : { x: x0 + i + t, z: z0 + j }; };
  for (let j = 0; j + 1 < h; j++) for (let i = 0; i + 1 < w; i++) {
    const c = [V(i, j) < 0, V(i + 1, j) < 0, V(i + 1, j + 1) < 0, V(i, j + 1) < 0], E = [[i, j, 0], [i + 1, j, 1], [i, j + 1, 0], [i, j, 1]], cross = [];
    for (let k = 0; k < 4; k++) if (c[k] !== c[(k + 1) % 4]) cross.push([E[k], c[k]]);
    cross.forEach(([e, out], q) => { if (out) { const to = cross[(q + cross.length - 1) % cross.length][0]; segs.set(e.join(), { p: pt(...e), to: to.join() }); } });
  }
  const loops = [];
  while (segs.size) {
    const loop = [];
    let k = segs.keys().next().value;
    while (segs.has(k)) { const s = segs.get(k); segs.delete(k); loop.push(s.p); k = s.to; }
    loops.push(loop);
  }
  return loops;
}

const hash = (n) => { let h = Math.imul(n | 0, 2654435761); h ^= h >>> 15; return ((Math.imul(h, 2246822519) ^ (h >>> 13)) >>> 0) / 4294967296; };
const out = [], greens = [];
for (const e of elements) {
  const T = e.tags ?? {};
  const rings = e.type === 'way' ? [e.geometry] : (e.members ?? []).filter((m) => m.role === 'outer').map((m) => m.geometry);
  for (const g of rings) {
    if (!g || g.length < 4 || g.some((q) => !q)) continue;
    let p = g.map(at);
    if (Math.hypot(p[0].x - p.at(-1).x, p[0].z - p.at(-1).z) < 0.1) p.pop();
    const xs = p.map((q) => q.x), zs = p.map((q) => q.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    if (x1 < -200 || x0 > 430 || z1 < -350 || z0 > 520) continue;
    if (T.leisure) { if (/park|garden/.test(T.leisure)) greens.push(simplify(p, 0.8)); continue; }
    if (!T.building || MONUMENTS.test(T.name ?? '') || T['tower:type'] === 'bell_tower' || Math.abs(area(p)) < 24) continue;
    const near = Math.min(...p.map((q) => track.wallDist(q.x, q.z)), track.wallDist((x0 + x1) / 2, (z0 + z1) / 2));
    if (near > REACH) continue;
    const box = CLEAR.filter(([a, b, c, d]) => x1 > a - 1 && x0 < c + 1 && z1 > b - 1 && z0 < d + 1);
    const wet = Math.min(...p.map((q) => water(q.x, q.z)));
    let parts = [p];
    if (near < PAVE + 1 || box.length || wet < 2) {
      const f = (x, z) => Math.max(polyDist(x, z, p), PAVE - track.wallDist(x, z), PAVE - (track.locateCut(x, z).dist - track.cutHalf), 1.5 - water(x, z),
        ...box.map(([a, b, c, d]) => Math.min(x - a, c - x, z - b, d - z)));
      parts = contours(f, Math.floor(x0) - 1, Math.floor(z0) - 1, x1 + 2, z1 + 2).filter((q) => q.length > 6 && Math.abs(area(q)) > 30);
    }
    for (const q of parts) {
      let r = simplify(q, 0.45);
      if (r.length < 3) continue;
      if (area(r) < 0) r = r.reverse();
      const k = hash(e.id), lv = Number(T['building:levels']) || (Math.abs(area(p)) < 70 ? 2 : 3 + (k > 0.45 ? 1 : 0));
      const cx = r.reduce((s, a) => s + a.x, 0) / r.length, cz = r.reduce((s, a) => s + a.z, 0) / r.length;
      out.push({ lv: Math.min(9, lv), k: Math.floor(k * 64), r, cx, cz });
    }
  }
}
// numeri interi in decimetri, ognuno come differenza dal precedente: il file resta piccolo
const enc = (r) => { let px = 0, pz = 0; return r.map((p) => { const x = Math.round(p.x * 10), z = Math.round(p.z * 10), s = `${x - px},${z - pz}`; px = x; pz = z; return s; }).join(','); };
writeFileSync('src/render/centroMap.js', `// Generato da tools/centro-map.mjs: non modificare a mano.
// Palazzi e giardini del centro di Monza. Dati © OpenStreetMap contributors, licenza ODbL (openstreetmap.org/copyright).
// Ogni palazzo: piani, caso (0-63), poi i vertici in decimetri, ognuno come differenza dal precedente.
const HOUSES = '${out.map((b) => `${b.lv},${b.k},${enc(b.r)}`).join(';')}';
const GREENS = '${greens.map(enc).join(';')}';

const ring = (n) => { const p = []; let x = 0, z = 0; for (let i = 0; i < n.length; i += 2) { x += n[i]; z += n[i + 1]; p.push({ x: x / 10, z: z / 10 }); } return p; };
export const houses = () => HOUSES.split(';').map((s) => { const [levels, k, ...n] = s.split(',').map(Number); return { levels, k, ring: ring(n) }; });
export const greens = () => GREENS.split(';').map((s) => ring(s.split(',').map(Number)));
`);
console.log(out.length, 'palazzi,', greens.length, 'giardini,', out.reduce((s, b) => s + b.r.length, 0), 'vertici');
