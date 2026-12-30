import * as THREE from 'three';
import { FlatPaint, part } from './geo.js';

/**
 * Le rampe di salto, disegnate sulla stessa superficie su cui sale il kart (`track.rampAt`):
 * il piano inclinato segue la strada sotto, in pendenza o in sopraelevata, senza fessure.
 * `stripes`: quante strisce colorate, `stripe` la loro mezza larghezza.
 */
export function rampParts(track, r, { color, accent, stripes, stripe = 0.32 }) {
  const NL = Math.max(4, Math.ceil(r.len)), NW = Math.max(2, Math.ceil(r.half / 1.5));
  const cut = r.cut !== undefined; // rampa sulla scorciatoia: poggia sul suo piano, non sulla strada
  const hint = track.locate((r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2, -1, false, (r.a.y + r.b.y) / 2).i;
  const at = (along, perp, up) => {
    const x = r.a.x + r.ux * along + r.uz * perp, z = r.a.z + r.uz * along - r.ux * perp;
    if (cut) return [x, track.cutAt(track.locateCut(x, z).t).y + up, z];
    const y = r.a.y + ((r.b.y - r.a.y) * along) / r.len;
    const q = track.locate(x, z, hint, false, y);
    return [x, track.heightAt(q.s, q.lat) + up, z];
  };
  const lift = (along) => r.slope * along;
  const body = new FlatPaint(), marks = new FlatPaint();
  const SKIRT = -0.3; // affonda un po' nella strada: nessuna luce sotto i bordi
  for (let i = 0; i < NL; i++) {
    const s0 = (r.len * i) / NL, s1 = (r.len * (i + 1)) / NL;
    for (let j = 0; j < NW; j++) {
      const p0 = -r.half + (2 * r.half * j) / NW, p1 = -r.half + (2 * r.half * (j + 1)) / NW;
      body.quad(at(s0, p0, lift(s0)), at(s1, p0, lift(s1)), at(s1, p1, lift(s1)), at(s0, p1, lift(s0)), color);
      if (i === NL - 1) body.quad(at(s1, p0, lift(s1)), at(s1, p0, SKIRT), at(s1, p1, SKIRT), at(s1, p1, lift(s1)), color);
    }
    body.quad(at(s0, -r.half, SKIRT), at(s1, -r.half, SKIRT), at(s1, -r.half, lift(s1)), at(s0, -r.half, lift(s0)), color);
    body.quad(at(s0, r.half, lift(s0)), at(s1, r.half, lift(s1)), at(s1, r.half, SKIRT), at(s0, r.half, SKIRT), color);
  }
  const m0 = r.len * 0.12, m1 = r.len * 0.9, M = Math.ceil(m1 - m0);
  for (let k = 0; k < stripes; k++) {
    const c = -r.half + (2 * r.half * (k + 0.5)) / stripes;
    for (let i = 0; i < M; i++) {
      const s0 = m0 + ((m1 - m0) * i) / M, s1 = m0 + ((m1 - m0) * (i + 1)) / M;
      marks.quad(at(s0, c - stripe, lift(s0) + 0.03), at(s1, c - stripe, lift(s1) + 0.03), at(s1, c + stripe, lift(s1) + 0.03), at(s0, c + stripe, lift(s0) + 0.03), accent);
    }
  }
  const solid = (paint, c) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(paint.pos, 3));
    g.computeVertexNormals();
    return part(g, c);
  };
  return [solid(body, color), solid(marks, accent)];
}
