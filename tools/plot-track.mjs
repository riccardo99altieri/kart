// Disegna la pista vista dall'alto in un SVG: node tools/plot-track.mjs [file.svg]
import { writeFileSync } from 'node:fs';
import { buildTrack } from '../src/sim/track.js';
import { TEST_TRACK } from '../src/sim/tracks.js';
const t = buildTrack(TEST_TRACK);
const g = t.grid;
let r = '';
for (let j = 0; j < g.h; j += 2) for (let i = 0; i < g.w; i += 2) {
  const x = g.x0 + i, z = g.z0 + j;
  if (t.wallDist(x, z) < 0) r += `<rect x="${x}" y="${z}" width="2.1" height="2.1" fill="${t.isRoad(x, z) ? '#777' : '#7c4'}"/>`;
}
for (const b of t.boxes) r += `<rect x="${b.x - 1}" y="${b.z - 1}" width="2" height="2" fill="#f0f"/>`;
for (const b of t.barriers) r += `<line x1="${b.a.x}" y1="${b.a.z}" x2="${b.b.x}" y2="${b.b.z}" stroke="red" stroke-width="1.4"/>`;
for (let s = 0; s < t.length; s += 50) { const p = t.at(s); r += `<text x="${p.x}" y="${p.z}" font-size="7">${s}</text>`; }
writeFileSync(process.argv[2] ?? 'track.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${g.x0} ${g.z0} ${g.w} ${g.h}" width="1100"><rect x="${g.x0}" y="${g.z0}" width="${g.w}" height="${g.h}" fill="#fff"/>${r}</svg>`);
console.log({ length: t.length, n: t.n, cutFrom: t.cutFrom, cutTo: t.cutTo, cutLen: t.cut.length });
let seam = 0; for (let i = 0; i < t.n; i++) { const a = t.pts[i], b = t.pts[(i + 1) % t.n]; seam = Math.max(seam, Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - t.ds)); } console.log('errore max passo', seam);
