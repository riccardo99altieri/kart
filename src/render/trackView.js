import { buildMountainView, MOUNTAIN } from './mountainView.js';
import { buildMonzaView, MONZA_THEME } from './monzaView.js';
import { BATH_THEME, buildBathroomView } from './bathroomView.js';
import { buildRoyalView, ROYAL_THEME } from './royalView.js';
import { buildSpaceView, SPACE } from './spaceView.js';
import { buildLunaView, LUNA_THEME } from './lunaView.js';
import { buildLagunaView, LAGUNA_THEME } from './lagunaView.js';
import { buildCentroView, CENTRO_THEME } from './centroView.js';
import { buildCosmoView, COSMO_THEME } from './cosmoView.js';
import { buildFarmView, FARM_THEME } from './farmView.js';

const THEMES = {
  prato: FARM_THEME,  // Grand'8: costruito a parte, in farmView.js
  montagna: MOUNTAIN, // Picco di La Thuile: costruito a parte, in mountainView.js
  spazio: SPACE,      // Circuito Lungolargo: costruito a parte, in spaceView.js
  reale: ROYAL_THEME, // Circuito Reale: costruito a parte, in royalView.js
  bagno: BATH_THEME,  // Bagno: costruito a parte, in bathroomView.js
  luna: LUNA_THEME,   // Notti al Luna Park: costruito a parte, in lunaView.js
  isola: MONZA_THEME, // Isola di Monza: costruita a parte, in monzaView.js
  laguna: LAGUNA_THEME, // Laguna Secca: costruita a parte, in lagunaView.js
  cosmo: COSMO_THEME, // Nello Spazio: costruita a parte, in cosmoView.js
  centro: CENTRO_THEME, // Monza Centro: costruita a parte, in centroView.js
};

export const themeOf = (track) => THEMES[track.def.theme] ?? FARM_THEME;

/** Contorno della zona percorribile, ricavato dalla griglia delle distanze (marching squares). */
export function wallLoops(track) {
  const { x0, z0, w, h, cell, dWall } = track.grid;
  const at = (i, j) => dWall[j * w + i];
  const segs = new Map(); // bordo di partenza -> { punto, bordo di arrivo }
  const edge = (i, j, dir) => (j * w + i) * 2 + dir; // dir 0 = orizzontale, 1 = verticale
  const point = (i, j, dir) => {
    const a = at(i, j), b = dir ? at(i, j + 1) : at(i + 1, j);
    const t = a / (a - b);
    return dir ? [x0 + i * cell, z0 + (j + t) * cell] : [x0 + (i + t) * cell, z0 + j * cell];
  };
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = at(i, j) < 0, b = at(i + 1, j) < 0, c = at(i + 1, j + 1) < 0, d = at(i, j + 1) < 0;
      if (a === b && b === c && c === d) continue;
      const E = { t: [i, j, 0], r: [i + 1, j, 1], b: [i, j + 1, 0], l: [i, j, 1] };
      // percorro il perimetro della cella: l'interno resta sempre dallo stesso lato
      const cross = [];
      if (a !== b) cross.push(['t', a]);
      if (b !== c) cross.push(['r', b]);
      if (c !== d) cross.push(['b', c]);
      if (d !== a) cross.push(['l', d]);
      for (let q = 0; q < cross.length; q++) {
        const [name, out] = cross[q];
        if (!out) continue;
        const to = cross[(q + cross.length - 1) % cross.length][0];
        segs.set(edge(...E[name]), { p: point(...E[name]), to: edge(...E[to]) });
      }
    }
  }
  const loops = [];
  while (segs.size) {
    const start = segs.keys().next().value;
    const loop = [];
    let k = start;
    while (segs.has(k)) {
      const s = segs.get(k);
      segs.delete(k);
      loop.push(s.p);
      k = s.to;
    }
    if (loop.length > 8) loops.push(smooth(loop));
  }
  return loops;
}

function smooth(loop) {
  const n = loop.length;
  let cur = loop;
  for (let it = 0; it < 2; it++) {
    cur = cur.map((p, i) => {
      const a = cur[(i - 1 + n) % n], b = cur[(i + 1) % n];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return cur;
}

export function buildTrackView(track) {
  switch (track.def.theme) {
    case 'montagna': return buildMountainView(track);
    case 'spazio': return buildSpaceView(track);
    case 'reale': return buildRoyalView(track);
    case 'isola': return buildMonzaView(track);
    case 'bagno': return buildBathroomView(track);
    case 'cosmo': return buildCosmoView(track);
    case 'centro': return buildCentroView(track);
    case 'luna': return buildLunaView(track);
    case 'laguna': return buildLagunaView(track);
    default: return buildFarmView(track);
  }
}

/**
 * Dentro o fuori dall'anello della pista (poligono della linea centrale). Le sponde sono
 * raccolte in fasce di z: il raggio ne incontra poche, e la prova costa quasi niente.
 */
export function insideTest(track) {
  const poly = track.pts;
  const n = poly.length;
  const BIN = 8;
  let z0 = Infinity, z1 = -Infinity;
  for (const p of poly) { z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const rows = Math.ceil((z1 - z0) / BIN) + 1;
  const bins = Array.from({ length: rows }, () => []);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = poly[j], b = poly[i];
    if (a.z === b.z) continue;
    const lo = Math.floor((Math.min(a.z, b.z) - z0) / BIN);
    const hi = Math.floor((Math.max(a.z, b.z) - z0) / BIN);
    for (let r = lo; r <= hi; r++) bins[r].push(j);
  }
  return (x, z) => {
    if (z < z0 || z > z1) return false;
    let inside = false;
    for (const j of bins[Math.floor((z - z0) / BIN)]) {
      const a = poly[j], b = poly[(j + 1) % n];
      if ((a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
    }
    return inside;
  };
}
