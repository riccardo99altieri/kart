import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { merge, toon } from './geo.js';
import {
  alive, arrowBoards, ball, bends, birds, bobToon, box, Cloth, clothMaterial, cone, cyl, drift, glowMesh, hang, hopToon, hotAirBalloons,
  ico, jets, lineUp, person, placed, scatter, skyAdd, skyClouds, skyDiscs, skyDome, swayToon, TAU, toonMesh,
} from './scenery.js';
import { LAMBRO, polyDist } from './centroWater.js';
import { greens, houses } from './centroMap.js';

// Monza Centro: tutto quello che vive. Gente, mercato, caffè, piccioni, anatre, bandiere, e le montagne dietro ai tetti.

const SUN = new THREE.Vector3(-0.5, 0.62, 0.42).normalize();
const SHIRTS = ['#d92f3f', '#fff8ee', '#d92f3f', '#3f73c8', '#ffc62b', '#2fa06a', '#f08a3c', '#8d5fc0', '#ef7fa6', '#4bb6c9'];
/** Spazi dei monumenti: niente alberi né lampioni davanti. */
const KEEP = [[34, -10, 64, 54], [58, 7, 132, 54], [8, -104, 58, -42], [-52, 148, -16, 180], [150, -36, 182, -3], [46, 370, 72, 394], [-120, 10, -93, 40], [-102, -46, -68, -26], [280, -240, 300, -206], [225, -52, 255, -5]];
/** Dove il monumento occupa davvero il terreno: qui non ci sta neanche una persona. */
const SOLID = [[-115, 16, -97, 34], [10, -94, 18, -86], [-45, 150, -20, 180], [54, 8, 130, 51], [44.5, 3.5, 49.5, 8.5], [-99, -48, -73, -31], [152, -36, 180, -3], [105, -5, 115, 7]];

/** Cielo limpido di primavera: a nord, dietro ai tetti, la Grigna e il Resegone; a ovest il Monte Rosa. */
export function northSky(C) {
  const sky = skyDome([[-1, C.sky.low], [0.02, C.sky.low], [0.2, C.sky.mid], [0.75, C.sky.top], [1, '#1f66bd']], { sun: { dir: SUN, color: '#fff6dc', pow: 26, mix: 0.6 } });
  skyDiscs(sky, SUN, [[90, '#fff6d8', 0.4], [52, '#fffdf2', 1]]);
  // [gradi da nord verso est, altezza]: profili veri, solo più alti di come si vedono dal centro
  const range = (P, low, high, order, snow) => {
    const pos = [], col = [], R = 830, a = new THREE.Color(low), b = new THREE.Color(high), w = new THREE.Color('#ffffff');
    const V = (d, h) => { const r = (d * Math.PI) / 180; return [Math.sin(r) * R, h, -Math.cos(r) * R]; };
    for (let i = 0; i + 1 < P.length; i++) {
      const [d0, h0] = P[i], [d1, h1] = P[i + 1], shade = h1 > h0 ? 1 : 0.84;
      const tri = (...q) => q.forEach(([d, h, c]) => { pos.push(...V(d, h)); col.push(c.r * shade, c.g * shade, c.b * shade); });
      tri([d0, -40, a], [d1, -40, a], [d1, h1, b], [d0, -40, a], [d1, h1, b], [d0, h0, b]);
      if (snow) { const s0 = Math.max(snow, h0 - 34), s1 = Math.max(snow, h1 - 34); if (h0 > snow || h1 > snow) tri([d0, Math.min(h0, s0), w], [d1, Math.min(h1, s1), w], [d1, h1, w], [d0, Math.min(h0, s0), w], [d1, h1, w], [d0, h0, w]); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    skyAdd(sky, g, { vertexColors: true }, order);
  };
  range([[-88, 20], [-80, 44], [-74, 60], [-70, 96], [-67, 88], [-64, 112], [-61, 104], [-58, 118], [-55, 92], [-51, 98], [-46, 66], [-40, 48], [-34, 40], [-28, 34]], '#cfe0ee', '#b4cbe2', -38.5, 62); // Monte Rosa
  range([[-36, 22], [-28, 46], [-22, 60], [-17, 84], [-13, 108], [-10, 96], [-7, 82], [-4, 100], [-2, 92], [1, 70], [5, 58], [9, 62], [14, 50], [40, 56], [52, 64], [62, 48], [74, 52], [88, 30], [100, 14]], '#c2d8e6', '#8fb0ce', -38, 88); // Grignone e Grignetta
  // il Resegone: la sega
  range([[8, 40], [12, 64], [14, 84], [15.4, 78], [17, 98], [18.4, 86], [20, 108], [21.5, 92], [23, 112], [24.6, 95], [26, 106], [27.4, 90], [29, 99], [30.6, 82], [32.4, 86], [35, 66], [39, 50], [45, 36]], '#b4cfdc', '#7598bd', -37.6);
  range([[-60, 12], [-44, 26], [-30, 20], [-16, 32], [0, 26], [16, 34], [34, 24], [50, 32], [70, 22], [90, 10]], '#a9c9b8', '#8fb8a4', -37.2); // le colline della Brianza
  sky.userData.clouds = skyClouds(sky, { n: 13, y: [190, 380], under: '#cfe0f0', size: 0.9 });
  return sky;
}

const TREE = () => merge([cyl(0.22, 0.34, 3, '#8a6248', 0, 1.5, 0, 6), ico(1.9, '#6fae4c', 0, 4.4, 0, [1, 0.95, 1]), ico(1.35, '#86c25a', 0.7, 5.5, 0.4), ico(1.25, '#5f9d45', -0.8, 4.9, -0.5)]);
/** Da lontano basta una palla verde: dodici volte meno triangoli. */
const FAR_TREE = () => merge([cyl(0.26, 0.34, 3, '#8a6248', 0, 1.5, 0, 3), ico(2.25, '#72b14f', 0, 4.6, 0, [1, 0.95, 1], 0)]);
const LAMP = () => merge([cyl(0.2, 0.3, 0.7, '#2f3b3a', 0, 0.35, 0, 8), cyl(0.09, 0.12, 5.2, '#2f3b3a', 0, 2.9, 0, 6), box(1.7, 0.1, 0.1, '#2f3b3a', 0, 5.3, 0), ...[-0.8, 0.8].flatMap((x) => [cyl(0.3, 0.18, 0.6, '#fff0b8', x, 4.8, 0, 6), cone(0.38, 0.32, '#2f3b3a', x, 5.25, 0, 6)])]);
const PIGEON = () => merge([ball(0.26, '#8f9bb5', 0, 0.3, 0, [0.8, 0.8, 1.3], 6), ball(0.14, '#4f9c83', 0, 0.52, 0.24, [1, 1.1, 1], 5), box(0.18, 0.06, 0.3, '#4a5574', 0, 0.32, -0.4), cone(0.05, 0.14, '#f2b8a0', 0, 0.52, 0.42, 4, [Math.PI / 2, 0, 0])]);
const DUCK = () => merge([ball(0.55, '#b9a58c', 0, 0.18, 0, [0.8, 0.6, 1.3], 8), ball(0.3, '#fff8ee', 0, 0.35, 0.45, [1, 1, 0.9], 6), ball(0.27, '#1f8a5f', 0, 0.75, 0.6, [1, 1, 1], 7), box(0.22, 0.1, 0.35, '#ffb52e', 0, 0.7, 0.95), cone(0.25, 0.5, '#5b4a44', 0, 0.35, -0.75, 5, [-1.2, 0, 0])]);
const TABLE = (c) => merge([cyl(0.62, 0.62, 0.08, '#fff8ee', 0, 0.95, 0, 10), cyl(0.06, 0.06, 3.1, '#8a5638', 0, 1.55, 0, 5), cone(1.9, 0.8, c, 0, 3.3, 0, 8), cyl(1.9, 1.9, 0.22, '#fff8ee', 0, 2.82, 0, 8), ...[0, 1, 2].flatMap((i) => placed([box(0.5, 0.08, 0.5, c, 0, 0.55, 1.15), box(0.5, 0.65, 0.08, c, 0, 0.9, 1.4), box(0.08, 0.55, 0.08, '#8a5638', 0, 0.27, 1.15)], 0, 0, 0, (i / 3) * TAU)), cyl(0.09, 0.07, 0.14, '#d92f3f', 0.25, 1.06, 0.1, 6), cyl(0.09, 0.07, 0.14, '#ffc62b', -0.2, 1.06, -0.15, 6)]);
/** Banco del mercato: tenda a righe e cassette di frutta. */
const STALL = (c) => {
  const out = [box(3.6, 0.9, 1.7, '#b5774a', 0, 0.45, 0), ...[[-1.7, 0.9], [1.7, 0.9], [-1.7, -0.9], [1.7, -0.9]].map(([x, z]) => cyl(0.06, 0.06, 3, '#8a5638', x, 1.5, z, 5))], F = ['#e8455c', '#ff9a2e', '#ffd23c', '#6fbf4c', '#8d5fc0', '#ffb0a0'];
  for (let i = 0; i < 8; i++) out.push(box(0.5, 0.08, 1.35, i & 1 ? '#fff8ee' : c, -1.75 + i * 0.5, 3.2, 0.6, [0.35, 0, 0]), box(0.5, 0.08, 1.35, i & 1 ? '#fff8ee' : c, -1.75 + i * 0.5, 3.2, -0.6, [-0.35, 0, 0]));
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { out.push(box(0.62, 0.22, 0.7, '#d9a066', -1.4 + i * 0.7, 1, -0.4 + j * 0.8)); for (let k = 0; k < 3; k++) out.push(ico(0.17, F[(i + j * 2) % 6], -1.58 + i * 0.7 + k * 0.18, 1.2, -0.4 + j * 0.8 + (k & 1) * 0.2, [1, 1, 1], 0)); }
  return merge(out);
};
/** Una monoposto rossa in mostra in piazza, come nella settimana del Gran Premio. */
const RACER = () => {
  const R = '#d92f3f', K = '#2b2233', out = [cyl(4.2, 4.4, 0.5, '#fff8ee', 0, 0.25, 0, 24), cyl(4.25, 4.25, 0.16, R, 0, 0.42, 0, 24)];
  out.push(box(1.1, 0.55, 3.6, R, 0, 1.15, -0.5), box(0.6, 0.35, 2.2, R, 0, 1.1, 2.1), box(2.1, 0.45, 1.7, R, 0, 1.05, -0.6), box(0.5, 0.9, 1.3, R, 0, 1.75, -1.2), ball(0.34, '#ffc62b', 0, 1.65, 0.1), box(2.7, 0.1, 0.75, '#fff8ee', 0, 0.85, 3.2), box(2.3, 0.12, 0.6, R, 0, 2, -2.7), box(0.1, 0.9, 0.7, K, 1.15, 1.7, -2.7), box(0.1, 0.9, 0.7, K, -1.15, 1.7, -2.7), box(1.12, 0.12, 0.6, '#fff8ee', 0, 1.46, 0.9));
  for (const [x, z, w] of [[-1.25, 1.9, 0.5], [1.25, 1.9, 0.5], [-1.3, -2.1, 0.7], [1.3, -2.1, 0.7]]) out.push(cyl(0.62, 0.62, w, K, x, 1.12, z, 14, [0, 0, Math.PI / 2]), cyl(0.3, 0.3, w + 0.04, '#cfc6bd', x, 1.12, z, 8, [0, 0, Math.PI / 2]));
  return merge(out);
};

export function life(group, { track, water, height, near, time, C }, moving) {
  const rng = makeRng(77), H = houses().map(({ ring }) => ({ ring, x0: Math.min(...ring.map((p) => p.x)), x1: Math.max(...ring.map((p) => p.x)), z0: Math.min(...ring.map((p) => p.z)), z1: Math.max(...ring.map((p) => p.z)) }));
  const inHouse = (x, z, r) => H.some((h) => x > h.x0 - r && x < h.x1 + r && z > h.z0 - r && z < h.z1 + r && polyDist(x, z, h.ring) < r);
  /** C'è posto per un oggetto di raggio r? Fuori dalla pista, dall'acqua, dai palazzi e dai monumenti. */
  const free = (x, z, r, keep = true) => near(x, z) > r && water(x, z) > r && !(keep ? KEEP : SOLID).some(([a, b, c, d]) => x > a - r && x < c + r && z > b - r && z < d + r) && !inHouse(x, z, r);
  const spot = (x, z, k = 1, a = rng() * TAU, col) => [x, height(x, z), z, k, a, col];
  const edge = (s, sd, d) => { const p = track.at(s, sd * (11 + d)); return { ...p, face: p.a + (sd * Math.PI) / 2 }; };

  // alberi: lungo il fiume, nei giardini e dove le piazze si allargano
  const trees = [], plant = (x, z, k) => { if (free(x, z, 1.9 * k) && !trees.some((t) => (t[0] - x) ** 2 + (t[2] - z) ** 2 < 22)) trees.push(spot(x, z, k)); };
  for (let i = 0; i + 1 < LAMBRO.length; i++) {
    const a = LAMBRO[i], b = LAMBRO[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), nx = (b.z - a.z) / L, nz = -(b.x - a.x) / L;
    for (let t = 0; t < L; t += 9) for (const sd of [-1, 1]) plant(a.x + ((b.x - a.x) * t) / L + nx * sd * (12.2 + rng() * 2), a.z + ((b.z - a.z) * t) / L + nz * sd * (12.2 + rng() * 2), 0.95 + rng() * 0.5);
  }
  for (let s = 0; s < track.length; s += 11) for (const sd of [-1, 1]) for (const d of [3.4, 10]) { const p = edge(s, sd, d); plant(p.x, p.z, 0.8 + rng() * 0.35); }
  for (const p of greens()) {
    const xs = p.map((q) => q.x), zs = p.map((q) => q.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (let i = 0; i < Math.min(160, ((x1 - x0) * (z1 - z0)) / 60); i++) { const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0); if (polyDist(x, z, p) < -1) plant(x, z, 0.9 + rng() * 0.6); }
  }
  group.add(scatter(TREE(), trees, swayToon(time, 0.003), 90, 70), scatter(FAR_TREE(), trees, toon(), 90, 0, 70));

  // lampioni, a sinistra e a destra
  const lamps = [];
  for (let s = 8, i = 0; s < track.length; s += 20, i++) for (const sd of i & 1 ? [-1] : [1]) { const p = edge(s, sd, 1.35); if (free(p.x, p.z, 0.7, false)) lamps.push([p.x, p.y, p.z, 1.15, p.a]); }
  group.add(scatter(LAMP(), lamps, toon(), 130, 260));

  // gente dietro ai parapetti: tanta al traguardo e nelle piazze
  const crowd = [], line = (a, b, sd, density, rows = 1) => lineUp(track, a, b, sd, { rng, colors: SHIRTS, d: 1.1, gap: 1.5, density, rows, min: 1 }, crowd);
  for (const [a, b, l, r] of [[0, 100, 0.6, 0.6], [140, 250, 0.4, 0.75], [250, 350, 0.3, 0.3], [350, 440, 0.5, 0.45], [450, 560, 0.3, 0.3], [570, 780, 0.22, 0.22], [880, 1000, 0.25, 0], [1070, 1200, 0.25, 0.25], [1205, 1320, 0.8, 0.5], [1340, 1500, 0.3, 0.3], [1600, 1740, 0.15, 0.1], [1790, 1960, 0.4, 0.3], [1960, 2119, 0.5, 0.5]]) { line(a, b, -1, l, l > 0.7 ? 2 : 1); line(a, b, 1, r, r > 0.7 ? 2 : 1); }
  const people = crowd.filter((p) => free(p[0], p[2], 0.45, false) && !lamps.some((l) => (l[0] - p[0]) ** 2 + (l[2] - p[2]) ** 2 < 0.8));
  // e gente che gira per le piazze
  const roam = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) { const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0); if (free(x, z, 0.8, false)) people.push(spot(x, z, 0.95 + rng() * 0.3, rng() * TAU, SHIRTS[Math.floor(rng() * SHIRTS.length)])); } };
  roam(36, 2, 57, 58, 48); roam(62, -5, 104, 8, 16); roam(-70, -10, -46, 70, 46); roam(-98, -30, -60, -24, 14); roam(-20, -100, 26, -60, 30); roam(-130, -5, -112, 55, 24);
  group.add(scatter(person(), people, hopToon(time, 0.4, 5), 110, 230));

  // mercato in piazza Trento e Trieste, caffè nelle piazze
  const busy = [], place = (x, z, r, keep = false) => free(x, z, r, keep) && !busy.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r) && busy.push([x, z, r]);
  busy.push([-61, 32, 5.2]);
  ['#d92f3f', '#2f8f6d', '#3f73c8'].forEach((c, k) => {
    const list = [];
    for (let z = -4; z < 66; z += 5.2) for (const x of [-66.5, -60, -53.5]) if (Math.round(z / 5.2 + x) % 3 === k - (Math.round(z / 5.2 + x) < 0 && k ? 3 : 0) && place(x, z, 2.1)) list.push(spot(x, z, 1.1, Math.PI / 2));
    if (list.length) group.add(scatter(STALL(c), list, toon({ side: THREE.DoubleSide }), 130, 260));
  });
  ['#d92f3f', '#ffc62b', '#2f8f6d'].forEach((c, k) => {
    const list = [];
    for (const [x0, z0, x1, z1] of [[44, 50, 60, 66], [40, 2, 54, 16], [66, -4, 102, 6], [-14, -98, 8, -70], [-20, -60, 8, -48], [-128, -4, -113, 8], [-60, 72, -46, 92]]) for (let i = 0; i < 9; i++) { const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0); if (Math.hypot(x - 47, z - 6) > 4 && Math.hypot(x - 14, z + 90) > 7 && place(x, z, 2)) list.push(spot(x, z, 1)); }
    if (list.length) group.add(scatter(TABLE(c), list, toon(), 130, 260));
  });
  const racer = toonMesh([RACER()]);
  racer.position.set(-61, -0.1, 32);
  racer.scale.setScalar(1.1);

  // piccioni e anatre
  const pig = [];
  for (const [x, z, r, n] of [[42, 14, 9, 34], [-58, 20, 14, 30], [2, -82, 10, 22], [-84, -28, 9, 14], [41, 50, 7, 16]]) for (let i = 0; i < n; i++) { const a = rng() * TAU, q = Math.sqrt(rng()) * r, X = x + Math.sin(a) * q, Z = z + Math.cos(a) * q; if (free(X, Z, 0.4, false)) pig.push(spot(X, Z, 1 + rng() * 0.4)); }
  group.add(scatter(PIGEON(), pig, hopToon(time, 0.16, 8), 90, 120));
  const ducks = [];
  for (let i = 2; i + 3 < LAMBRO.length; i++) for (let k = 0; k < 3; k++) { const a = LAMBRO[i], b = LAMBRO[i + 1], t = rng(), x = a.x + (b.x - a.x) * t + (rng() - 0.5) * 9, z = a.z + (b.z - a.z) * t + (rng() - 0.5) * 9; if (water(x, z) < -2 && Math.hypot(x - 298, z + 149) > 11) ducks.push([x, -3.85, z, 1.1 + rng() * 0.5, rng() * TAU, rng() < 0.3 ? '#fff6d8' : undefined]); }
  group.add(scatter(DUCK(), ducks.map((d) => (d[5] ? d : d.slice(0, 5))), bobToon(time, 0.12, 1.6), 140, 220));

  // festoni tra le case, bandiere al traguardo e sul Municipio
  const cloth = new Cloth(), R = [C.red, C.white, C.red, C.white], ITA = ['#1f9a56', '#fff8ee', '#d92f3f'];
  const across = (s, cols, y = 10) => { const a = edge(s, -1, 1.5), b = edge(s + 3, 1, 1.5); cloth.bunting([a.x, a.y + y, a.z], [b.x, b.y + y, b.z], cols, 20, 1.8, 1.25); };
  for (const s of [22, 38, 66, 84, 1990, 2014, 2038, 2062, 2086]) across(s, s % 4 ? R : [...ITA, '#ffc62b']);
  for (const s of [468, 490, 512, 534, 1376, 1398, 1420, 1442, 1464, 1118, 1140, 1162]) across(s, s % 3 ? [C.red, C.white, '#ffc62b', '#3f73c8', '#2fa06a'] : R);
  const poles = [];
  const pole = (x, y, z, a, h, cols, w = 2.6) => { poles.push(cyl(0.07, 0.09, h, '#cfc6bd', x, y + h / 2, z, 5), ball(0.16, '#ffc62b', x, y + h, z)); cloth.flag(x, y + h - 1.9, z, a, w, 1.6, cols); };
  for (const s of [-28, -20, -12, 10, 18]) for (const sd of [-1, 1]) { const p = edge(track.wrapS(s), sd, 1.7); if (free(p.x, p.z, 0.2, false)) pole(p.x, p.y, p.z, p.a + Math.PI / 2, 7.6, sd > 0 ? ITA : [C.red, C.white]); }
  [[-90, ITA], [-86, [C.red, C.white]], [-82, ['#2f57c0', '#ffd23c', '#2f57c0']]].forEach(([x, c]) => pole(x, 7.8, -31.8, 0.4, 5, c, 2.8));
  for (const s of [1010, 1056]) for (const sd of [-1, 1]) { const p = edge(s, sd, 1); pole(p.x, p.y, p.z, p.a, 7, [C.red, C.white]); }
  group.add(toonMesh(poles), cloth.mesh(clothMaterial(time)));

  // targhe di marmo coi nomi delle vie, e i cartelli marroni dei turisti
  const posts = [], board = (s, sd, text, w, opts) => {
    const p = track.at(s, sd * 11.9), q = track.at(s, sd * (11.9 - w / 2 - 0.3)), b = track.at(s, sd * (11.9 - w - 0.4));
    posts.push(cyl(0.12, 0.14, 7, C.iron, p.x, p.y + 3.5, p.z, 6), ...placed([box(Math.hypot(b.x - p.x, b.z - p.z), 0.14, 0.14, C.iron, 0, 0, 0)], (p.x + b.x) / 2, p.y + 6.75, (p.z + b.z) / 2, p.a));
    hang(group, text, w, 1.35, q.x, q.y + 5.95, q.z, q.a, opts);
  };
  const MARMO = { bg: '#f8f4ea', fg: '#3a2c3c', edge: '#b9ad9c' }, TUR = { bg: '#7a4a2c', fg: '#fff8ee', edge: '#fff8ee' };
  for (const [s, sd, t, w = 6.4] of [[16, -1, 'VIA ITALIA'], [108, -1, 'PIAZZA TRENTO E TRIESTE', 8.4], [262, -1, 'LARGO IV NOVEMBRE', 7.6], [356, -1, 'PIAZZA ROMA'], [462, 1, 'VIA CARLO ALBERTO', 7.2], [592, -1, 'VIA DE AMICIS'], [782, -1, 'PONTE DI SAN GERARDINO', 8.4], [890, -1, 'LUNGOLAMBRO'], [1000, 1, 'PONTE DEI LEONI', 7], [1070, 1, 'VIA LAMBRO'], [1222, 1, 'PIAZZA DUOMO'], [1352, -1, 'VIA SAN MARTINO', 7], [1606, -1, 'SPALTO PIODO'], [1722, 1, 'VIA AZZONE VISCONTI', 7.6], [1872, -1, 'LARGO MAZZINI', 7], [1978, 1, 'VIA ITALIA']]) board(s, sd, t, w, MARMO);
  for (const [s, sd, t, w = 5.4] of [[88, 1, 'ARENGARIO'], [1186, 1, 'DUOMO', 4], [1836, -1, 'AUTODROMO'], [560, 1, 'VILLA REALE', 5.6]]) board(s, sd, t, w, TUR);
  group.add(toonMesh(posts), arrowBoards(track, bends(track, { min: 0.85 }), { bg: C.red, fg: C.white }));

  // luci calde sotto l'Arengario e nella Torre di Teodolinda
  const glow = [];
  for (const u of [0.7, 0.74, 0.78, 0.82]) { const p = track.cutAt(u); glow.push(ball(0.45, '#ffe9a8', p.x, 8.7, p.z), box(0.08, 1, 0.08, C.iron, p.x, 9.3, p.z)); }
  group.add(glowMesh(glow));

  const sky = group.getObjectByName('sky');
  alive(group, time, [
    ...moving,
    birds(time, { n: 16, x: 36, y: 46, z: -76, R: 30, size: 0.9, color: '#cfd6e6', tip: '#5c6788', speed: 0.3, seed: 5 }),
    birds(time, { n: 14, x: 63, y: 54, z: 14, R: 26, size: 0.9, color: '#cfd6e6', tip: '#5c6788', speed: -0.34, seed: 9 }),
    birds(time, { n: 10, x: -60, y: 34, z: 170, R: 44, size: 0.8, color: '#5a5470', tip: '#3a3450', speed: 0.42, seed: 11, flap: 12 }),
    hotAirBalloons([[-150, 105, -260, C.red, C.white, 1.5], [240, 120, 210, '#ffc62b', '#3f73c8', 1.3], [160, 135, -330, '#1f9a56', C.white, 1.2]]),
    { group: racer, update: (t) => { racer.rotation.y = t * 0.35; } },
    { group: jets(time, [{ x: 14, y: 2.5, z: -90, h: 2.6, r: 2.2, n: 60, size: 0.12 }]) },
    { group: drift(time, { n: 160, size: 0.12, colors: ['#ffffff', '#ffd9e2', '#d92f3f'], fall: 0.7, wind: [0.7, 0.4], opacity: 0.8, petal: true, area: [60, 26, 60] }) },
    (t) => sky.userData.clouds(t),
  ]);
}
