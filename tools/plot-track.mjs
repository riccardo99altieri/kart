// Disegna una pista vista dall'alto in un SVG: node tools/plot-track.mjs [id] [file.svg]
import { writeFileSync } from 'node:fs';
import { buildTrack, filletPath } from '../src/sim/track.js';
import { TRACKS, trackById } from '../src/sim/tracks.js';

const id = process.argv[2] ?? 'prova';
const def = id === 'all' ? null : trackById(id);

/** Controlla che i raccordi non si mangino i rettilinei tra due vertici. */
function checkFillets(verts, closed, name) {
  const n = verts.length;
  const bad = [];
  const ang = (p, q) => Math.atan2(q.x - p.x, q.z - p.z);
  for (let i = 0; i < n; i++) {
    const p = verts[(i - 1 + n) % n], v = verts[i], q = verts[(i + 1) % n];
    if (!closed && (i === 0 || i === n - 1)) continue;
    let turn = ang(v, q) - ang(p, v);
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    v._t = (v.r ?? 0) * Math.tan(Math.abs(turn) / 2);
  }
  for (let i = 0; i < n; i++) {
    if (!closed && i === n - 1) break;
    const v = verts[i], q = verts[(i + 1) % n];
    const len = Math.hypot(q.x - v.x, q.z - v.z);
    const need = (v._t ?? 0) + (q._t ?? 0);
    if (need > len - 0.5) bad.push(`${name}: tra il vertice ${i} e il ${(i + 1) % n} servono ${need.toFixed(1)} m di raccordo ma ce ne sono ${len.toFixed(1)}`);
  }
  return bad;
}

function plot(def) {
  const t = buildTrack(def);
  const g = t.grid;
  let r = '';
  for (let j = 0; j < g.h; j += 2) for (let i = 0; i < g.w; i += 2) {
    const x = g.x0 + i, z = g.z0 + j;
    if (t.wallDist(x, z) < 0) r += `<rect x="${x}" y="${z}" width="2.1" height="2.1" fill="${t.isRoad(x, z) ? '#777' : '#7c4'}"/>`;
  }
  for (const b of t.boxes) r += `<rect x="${b.x - 1}" y="${b.z - 1}" width="2" height="2" fill="#f0f"/>`;
  for (const b of t.barriers) r += `<line x1="${b.a.x}" y1="${b.a.z}" x2="${b.b.x}" y2="${b.b.z}" stroke="${b.y0 ? '#09f' : 'red'}" stroke-width="1.6"/>`;
  for (const b of t.ramps) r += `<line x1="${b.a.x}" y1="${b.a.z}" x2="${b.b.x}" y2="${b.b.z}" stroke="#f80" stroke-width="3"/>`;
  for (let s = 0; s < t.length; s += 50) {
    const p = t.at(s);
    r += `<circle cx="${p.x}" cy="${p.z}" r="1.6" fill="#003"/><text x="${p.x + 2}" y="${p.z}" font-size="8">${s}${p.y ? ` (${p.y.toFixed(1)}m)` : ''}</text>`;
  }
  const errs = [...(def.spline ? [] : checkFillets(def.path, true, 'pista')), ...(def.shortcut ? checkFillets(def.shortcut.path, false, 'scorciatoia') : [])];
  const info = {
    id: def.id, length: Math.round(t.length), punti: t.n,
    quotaMax: Math.round(Math.max(...t.pts.map((p) => p.y)) * 10) / 10,
    cut: t.cut ? { da: Math.round(t.cutFrom), a: Math.round(t.cutTo), lungh: Math.round(t.cut.length), risparmio: Math.round(t.cutTo - t.cutFrom - t.cut.length) } : null,
  };
  console.log(info);
  for (const e of errs) console.log('  ⚠', e);
  const file = process.argv[3] ?? `track-${def.id}.svg`;
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${g.x0} ${g.z0} ${g.w} ${g.h}" width="1000"><rect x="${g.x0}" y="${g.z0}" width="${g.w}" height="${g.h}" fill="#fff"/>${r}</svg>`);
  return errs.length;
}

let bad = 0;
for (const d of def ? [def] : TRACKS) bad += plot(d);
process.exit(bad ? 1 : 0);
