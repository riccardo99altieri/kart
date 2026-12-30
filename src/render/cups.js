import * as THREE from 'three';
import { merge, part, toon } from './geo.js';
import { ball, box, cone, cyl, ico, TAU } from './scenery.js';

// Le coppe dei Gran premi, una per `id` di src/gp.js. Appoggiano a y = 0, alte circa 3, col davanti verso +z.

let gold = null;
/** Oro lucido: un riflesso finto disegnato su una sfera (matcap), che non ha bisogno di luci. */
function goldMat() {
  if (!gold) {
    const N = 128, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    const fill = (style) => { g.fillStyle = style; g.fillRect(0, 0, N, N); };
    const v = g.createLinearGradient(0, 0, 0, N);
    for (const [k, col] of [[0, '#fff2a8'], [0.3, '#ffd238'], [0.52, '#f0a21c'], [0.6, '#b86a10'], [0.72, '#e79a24'], [1, '#8a4a0c']]) v.addColorStop(k, col);
    fill(v);
    const spot = (x, y, r, col) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, 'rgb(255 240 190 / 0)'); fill(q); };
    spot(44, 34, 34, 'rgb(255 255 245 / 1)');
    spot(96, 88, 30, 'rgb(255 214 120 / .75)');
    gold = new THREE.CanvasTexture(c);
    gold.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshMatcapMaterial({ matcap: gold, side: THREE.DoubleSide });
}

/** Solido di rotazione: `pts` = [[raggio, altezza]]. */
const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
/** Pezzi lisci d'oro in una mesh sola. Le normali restano quelle della forma. */
const golden = (geos) => new THREE.Mesh(merge(geos.map((g) => part(g, '#ffffff'))), goldMat());
const at = (g, x, y, z, r = [0, 0, 0]) => g.rotateX(r[0]).rotateY(r[1]).rotateZ(r[2]).translate(x, y, z);
/** Forma piatta con un po' di spessore e i bordi smussati, centrata in z. */
const slab = (shape, depth, bevel = 0.05) => new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 28 }).translate(0, 0, -depth / 2);

function starShape(R, r = R * 0.5) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * TAU) / 10, q = i % 2 ? r : R; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  s.closePath();
  return s;
}
const base = (dark, light) => [
  cyl(0.74, 0.82, 0.2, dark, 0, 0.1, 0, 32), cyl(0.66, 0.72, 0.16, light, 0, 0.28, 0, 32),
];

/** Fuori Porta: una coppa gelato con una pallina per ogni gita (prato, mare, montagna). */
function gelato() {
  const g = new THREE.Group();
  const handle = (s) => at(new THREE.TorusGeometry(0.3, 0.055, 10, 26, Math.PI * 1.25).rotateZ(-Math.PI * 0.625), s * 0.72, 1.42, 0, [0, s < 0 ? Math.PI : 0, 0]);
  g.add(golden([
    lathe([[0, 0.36], [0.56, 0.36], [0.5, 0.45], [0.18, 0.54], [0.1, 0.7], [0.19, 0.8], [0.1, 0.9], [0.2, 1], [0.58, 1.16], [0.8, 1.48], [0.86, 1.72], [0.92, 1.78], [0.86, 1.8], [0.78, 1.72], [0.3, 1.6], [0, 1.6]]),
    handle(1), handle(-1),
  ]));
  const scoop = (c, x, y, z, r) => [ball(r, c, x, y, z, [1, 0.95, 1], 18), ...Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * TAU; return ico(r * 0.3, c, x + Math.cos(a) * r * 0.86, y - r * 0.42, z + Math.sin(a) * r * 0.86, [1, 0.75, 1]); })];
  const wafer = Array.from({ length: 5 }, (_, i) => cyl(0.1, 0.1, 0.2, i & 1 ? '#c98238' : '#f0bd6a', 0, i * 0.2, 0, 12));
  const stick = new THREE.Matrix4().makeRotationZ(-0.42).setPosition(0.42, 2.1, -0.18);
  const parasol = [cyl(0.025, 0.025, 1.1, '#fff3d6', 0, 0.55, 0, 6), ...Array.from({ length: 8 }, (_, i) => part(new THREE.ConeGeometry(0.46, 0.26, 3, 1, true, (i / 8) * TAU, TAU / 8), i & 1 ? '#ff3d55' : '#fff6ea', { p: [0, 1.08, 0] }))];
  const put = new THREE.Matrix4().makeRotationZ(0.36).setPosition(-0.46, 1.95, -0.2);
  g.add(new THREE.Mesh(merge([
    ...base('#5b2f1c', '#8c4d2a'),
    ...scoop('#9be36b', -0.36, 1.92, 0.2, 0.42), ...scoop('#4fc3f0', 0.38, 1.92, 0.2, 0.42), ...scoop('#fffaf0', 0, 2.42, 0.06, 0.44),
    ico(0.12, '#ff7aa8', -0.5, 2.18, 0.46), ico(0.07, '#ffd21f', -0.2, 2.1, 0.58), ico(0.07, '#ffd21f', 0.5, 2.18, 0.46), ico(0.07, '#ff3d55', 0.25, 2.1, 0.58),
    ball(0.15, '#e8203c', 0, 2.94, 0.06, [1, 1, 1], 14), cyl(0.015, 0.015, 0.3, '#5b8c2a', 0.05, 3.14, 0.06, 5, [0, 0, -0.35]),
    ...wafer.map((p) => p.applyMatrix4(put)), ...parasol.map((p) => p.applyMatrix4(stick)),
  ]), toon({ side: THREE.DoubleSide })));
  return g;
}

/** Sogni d'Oro: una luna che dorme col berretto da notte, tra le nuvole, con una stella che dondola. */
function luna() {
  const g = new THREE.Group(), R = 0.95, r = 0.76, o = [0.34, 0.24], d = Math.hypot(...o), dir = Math.atan2(o[1], o[0]);
  const spread = Math.acos((R * R + d * d - r * r) / (2 * R * d)); // dove i due cerchi si incontrano: le punte
  const tips = [dir + spread, dir - spread + TAU].map((a) => [Math.cos(a) * R, Math.sin(a) * R]);
  const inner = tips.map(([x, y]) => Math.atan2(y - o[1], x - o[0]));
  const moon = new THREE.Shape();
  moon.absarc(0, 0, R, dir + spread, dir - spread + TAU, false);
  moon.absarc(o[0], o[1], r, inner[1], inner[0], true);
  const cy = 1.92;
  g.add(golden([
    lathe([[0, 0.36], [0.56, 0.36], [0.5, 0.45], [0.18, 0.54], [0.1, 0.68], [0.18, 0.78], [0.12, 0.9], [0, 0.95]]),
    slab(moon, 0.26, 0.07).translate(0, cy, 0),
  ]));
  const cloud = (x, y, z, k) => [[0, 0, 0, 0.26], [0.26, -0.03, 0.02, 0.2], [-0.27, -0.04, 0, 0.21], [0.1, 0.12, -0.05, 0.19], [-0.12, 0.1, 0.06, 0.18]].map(([a, b, c, q]) => ball(q * k, '#ffffff', x + a * k, y + b * k, z + c * k, [1, 0.85, 1], 12));
  // il viso sta nella parte più larga della falce, su tutti e due i lati
  const fa = dir + Math.PI, fx = Math.cos(fa) * 0.67, fy = cy + Math.sin(fa) * 0.67, face = [];
  for (const s of [1, -1]) {
    const z = s * 0.215, arc = (x, y, q, half) => part(new THREE.TorusGeometry(q, 0.022, 6, 12, half).rotateZ(Math.PI + (Math.PI - half) / 2), '#5a2c0c', { p: [x, y, z] });
    face.push(arc(fx - 0.12, fy + 0.12, 0.075, Math.PI), arc(fx + 0.14, fy + 0.02, 0.075, Math.PI), arc(fx + 0.02, fy - 0.12, 0.09, 2.2));
    face.push(ico(0.05, '#ff8f6a', fx - 0.22, fy - 0.02, s * 0.19, [1, 1, 0.5]), ico(0.05, '#ff8f6a', fx + 0.2, fy - 0.16, s * 0.19, [1, 1, 0.5]));
  }
  // il berretto, infilato sulla punta alta e ripiegato di lato
  const [tx, ty] = tips[0], cap = [], bend = [[0, 0, 0.3], [-0.05, 0.22, 0.26], [-0.18, 0.42, 0.2], [-0.4, 0.54, 0.14], [-0.62, 0.5, 0.09]];
  bend.forEach(([x, y, q], i) => cap.push(ball(q, i & 1 ? '#7a5cff' : '#5f86ff', tx - 0.02 + x, cy + ty - 0.02 + y, 0, [1, 1, 1], 14)));
  cap.push(part(new THREE.TorusGeometry(0.29, 0.085, 10, 24).rotateX(Math.PI / 2), '#ffffff', { p: [tx - 0.02, cy + ty - 0.08, 0] }), ball(0.13, '#ffffff', tx - 0.78, cy + ty + 0.36, 0, [1, 1, 1], 12));
  g.add(new THREE.Mesh(merge([
    ...base('#231a5c', '#3d2c9a'), ...cloud(0.02, 1, 0.22, 1.15), ...cloud(-0.5, 1.08, -0.1, 0.8), ...cloud(0.52, 1.1, -0.08, 0.85), ...face, ...cap,
  ]), toon()));
  const star = new THREE.Group();
  star.add(golden([slab(starShape(0.3), 0.09, 0.04)]), new THREE.Mesh(cyl(0.012, 0.012, 0.42, '#fff3d6', 0, 0.46, 0, 5), toon()));
  star.position.set(o[0] + 0.02, cy + o[1] + 0.02, 0);
  g.add(star);
  g.userData.update = (t) => { star.rotation.y = Math.sin(t * 1.3) * 0.9; star.position.y = cy + o[1] + 0.02 + Math.sin(t * 1.9) * 0.04; };
  return g;
}

/** Corona Ferrea: un calice che finisce in una corona di piastre, smalti e gemme, come quella nel Duomo di Monza. */
function corona() {
  const g = new THREE.Group(), N = 8, Y = 1.98, R = 0.8, solid = [], extra = [];
  const ring = (y, q = 0.045) => at(new THREE.TorusGeometry(R + 0.02, q, 8, 48), 0, y, 0, [Math.PI / 2, 0, 0]);
  const handle = (s) => at(new THREE.TorusGeometry(0.34, 0.06, 10, 26, Math.PI * 1.2).rotateZ(-Math.PI * 0.6), s * 0.6, 1.3, 0, [0, s < 0 ? Math.PI : 0, 0]);
  solid.push(
    lathe([[0, 0.36], [0.58, 0.36], [0.52, 0.46], [0.2, 0.55], [0.11, 0.7], [0.22, 0.82], [0.11, 0.94], [0.2, 1.02], [0.52, 1.14], [0.7, 1.42], [0.76, 1.72], [R, 1.76], [R, 2.2], [0.75, 2.2], [0.75, 1.8]]),
    ring(1.76), ring(2.2), handle(1), handle(-1),
  );
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, on = (geo, q, y) => geo.applyMatrix4(new THREE.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * q, y, Math.cos(a) * q));
    const b = a + TAU / N / 2, off = (geo, q, y) => geo.applyMatrix4(new THREE.Matrix4().makeRotationY(b).setPosition(Math.sin(b) * q, y, Math.cos(b) * q));
    // punte: alta con la sfera davanti a ogni gemma grande, bassa in mezzo
    solid.push(on(new THREE.ConeGeometry(0.17, 0.52, 4), R - 0.02, 2.44), on(new THREE.SphereGeometry(0.085, 12, 9), R - 0.02, 2.74), off(new THREE.ConeGeometry(0.12, 0.26, 4), R - 0.02, 2.32), off(new THREE.SphereGeometry(0.05, 10, 7), R - 0.02, 2.47));
    extra.push(on(box(0.44, 0.3, 0.05, '#1f9d68'), R - 0.015, Y), on(ico(0.115, i & 1 ? '#2f7bff' : '#ff2d4a', 0, 0, 0, [1, 1, 0.7], 1), R + 0.03, Y));
    for (const [x, y] of [[-0.15, 0.08], [0.15, 0.08], [-0.15, -0.08], [0.15, -0.08]]) extra.push(on(ico(0.034, '#fff6ea', x, y, 0), R + 0.02, Y));
  }
  g.add(golden(solid));
  const tassel = [0, 1, 2, 3].flatMap((i) => { const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a) * 0.92, z = Math.sin(a) * 0.92; return [ball(0.09, '#ffd21f', x, 0.16, z), cone(0.1, 0.2, '#ffb400', x, 0.05, z, 8)]; });
  // cuscino di velluto sotto, fodera rossa dentro
  g.add(new THREE.Mesh(merge([
    ball(0.9, '#8a1646', 0, 0.18, 0, [1, 0.2, 1], 24), cyl(0.5, 0.62, 0.1, '#c22a5e', 0, 0.35, 0, 28), ...tassel, ball(0.72, '#d1224b', 0, 2, 0, [1, 0.75, 1], 24), ...extra,
  ]), toon()));
  return g;
}

const MAKE = { gita: gelato, sogni: luna, corona };
/** `userData.update(t)`, se c'è, muove i pezzi mobili. */
export const cupModel = (id) => MAKE[id]();
