import { segDist } from '../sim/track.js';

// Il Lambro nel centro di Monza: dove c'è acqua e dove c'è terra. Lo usano la grafica (centroView.js) e lo
// strumento che ricava i palazzi dalla cartina (tools/centro-map.mjs). Niente three.js: gira anche in Node.

/** L'asse del fiume, da nord a sud (OpenStreetMap). */
export const LAMBRO = [
  [304, -442], [286, -410], [284, -379], [292, -342], [300, -299], [306, -249], [303, -225], [312, -205], [310, -184],
  [303, -160], [282, -118], [248, -46], [211, 11], [198, 46], [194, 85], [192, 112], [187, 134], [180, 163], [166, 189],
  [144, 216], [94, 269], [82, 288], [73, 310], [66, 346], [64, 375], [67, 400], [74, 422], [93, 461], [120, 540],
].map(([x, z]) => ({ x, z }));
export const HALF = 9; // mezza larghezza del fiume

/** Distanza con segno dall'acqua: negativa dentro. Dove manca la ringhiera l'acqua arriva fin sotto la strada. */
export function makeWater(track) {
  const pools = track.def.openEdges.map((e) => {
    const near = [], far = [];
    for (let s = e.from - 5; s <= e.to + 5.1; s += 2) {
      const p = track.at(s, e.side * (track.roadHalfAt(s) + track.shoulderAt(s).r + 0.1));
      near.push(p);
      let best = null, bd = Infinity;
      for (let i = 0; i + 1 < LAMBRO.length; i++) {
        const q = segDist(p.x, p.z, LAMBRO[i], LAMBRO[i + 1]);
        if (q.d < bd) { bd = q.d; const a = LAMBRO[i], b = LAMBRO[i + 1]; best = { x: a.x + (b.x - a.x) * q.t, z: a.z + (b.z - a.z) * q.t }; }
      }
      far.push(best);
    }
    const poly = [...near, ...far.reverse()];
    const xs = poly.map((p) => p.x), zs = poly.map((p) => p.z);
    return { poly, x0: Math.min(...xs) - 12, x1: Math.max(...xs) + 12, z0: Math.min(...zs) - 12, z1: Math.max(...zs) + 12 };
  });
  return (x, z) => {
    let d = Infinity;
    for (let i = 0; i + 1 < LAMBRO.length; i++) d = Math.min(d, segDist(x, z, LAMBRO[i], LAMBRO[i + 1]).d - HALF);
    for (const q of pools) {
      if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) continue;
      d = Math.min(d, polyDist(x, z, q.poly));
    }
    return d;
  };
}

/** Distanza con segno da un poligono: negativa dentro. */
export function polyDist(x, z, poly) {
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    d = Math.min(d, segDist(x, z, a, b).d);
    if ((a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside ? -d : d;
}
