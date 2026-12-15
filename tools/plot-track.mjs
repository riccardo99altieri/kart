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
  const cell = g.cell ?? 1;
  const gw = g.w * cell;
  const gh = g.h * cell;
  const step = Math.max(2, cell);
  let r = '';
  for (let z = g.z0; z < g.z0 + gh; z += step) for (let x = g.x0; x < g.x0 + gw; x += step) {
    if (t.wallDist(x, z) < 0) r += `<rect x="${x}" y="${z}" width="${step + 0.1}" height="${step + 0.1}" fill="${t.isRoad(x, z) ? '#777' : '#7c4'}"/>`;
  }
  for (const b of t.boxes) r += `<rect x="${b.x - 1}" y="${b.z - 1}" width="2" height="2" fill="#f0f"/>`;
  for (const p of t.pads) {
    const q = t.at(p.s, p.lat);
    r += `<circle cx="${q.x}" cy="${q.z}" r="2.2" fill="#ff0" stroke="#000" stroke-width="0.4"/>`;
  }
  for (const o of t.obstacles ?? []) r += `<circle cx="${o.x}" cy="${o.z}" r="${o.r}" fill="#80f"/>`;
  for (const e of t.enemies ?? []) {
    if (e.kind === 'thwomp') {
      r += `<rect x="${e.x - e.r}" y="${e.z - e.r}" width="${e.r * 2}" height="${e.r * 2}" fill="#241b3d" stroke="#f00" stroke-width="0.6"/>`;
    } else {
      const p = e.waypoints[0];
      r += `<circle cx="${p.x}" cy="${p.z}" r="${e.r}" fill="#e00"/>`;
    }
  }
  for (const b of t.barriers) r += `<line x1="${b.a.x}" y1="${b.a.z}" x2="${b.b.x}" y2="${b.b.z}" stroke="${b.y0 ? '#09f' : 'red'}" stroke-width="1.6"/>`;
  for (const b of t.ramps) r += `<line x1="${b.a.x}" y1="${b.a.z}" x2="${b.b.x}" y2="${b.b.z}" stroke="#f80" stroke-width="3"/>`;
  for (let s = 0; s < t.length; s += t.open ? 200 : 50) {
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
  writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${g.x0} ${g.z0} ${gw} ${gh}" width="1000"><rect x="${g.x0}" y="${g.z0}" width="${gw}" height="${gh}" fill="#fff"/>${r}</svg>`);
  return errs.length;
}

let bad = 0;
for (const d of def ? [def] : TRACKS) bad += plot(d);
process.exit(bad ? 1 : 0);
