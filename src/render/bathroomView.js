import * as THREE from 'three';
import { wallLoops } from './trackView.js';
import { segDist } from '../sim/track.js';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';
import { rampParts } from './rampView.js';
import { racingLine, waterMaterial } from './scenery.js';
import { bathLife } from './bathroomScene.js';

// Tema "bagno": i kart sono minuscoli e corrono in una stanza da bagno vera.
// Pavimento a piastrelle a quota -14, vasca con l'acqua, asciugamani stesi a fare da rampe,
// water con la tavoletta come strada e lo scarico che porta, sotto il pavimento, fino alla vasca.
export const BATH_THEME = {
  sky: { top: '#ffeeda', low: '#ffe9d2' },
  light: { sky: '#fff3e4', ground: '#8fb2c4', hemi: 1.75, sun: '#ffe2a8', power: 2.2, pos: [12, 52, 62] }, // il sole entra dalla finestra
  fog: [500, 2600],
  far: 2800,
  tile: '#f2f7f1', tileB: '#c4e6e2', grout: '#a9d0d0', tileDot: '#3fb0bf',
  wallTile: '#b5e6e8', wallTileB: '#a3dce1', band: '#2fa3b8', plaster: '#fff0da',
  road: '#5f6690', roadB: '#575e87', rubber: '#4b5178', line: '#ffffff', kerbA: '#ff4d5e', kerbB: '#ffffff', railB: '#ffc21f', railTop: '#3b2f63',
  side: '#ff8a2a', sideDark: '#d9661a',
  ceramic: '#fbfbf7', ceramicB: '#eef0ec', ceramicC: '#d3edf0', chrome: '#c7d2db',
  water: '#62c6ee', foam: '#ffffff',
  towel: '#58a8e6', towelD: '#4794d4', towelB: '#ffffff', towelPink: '#ff9fb6',
  towel2: '#ff8f7a', towel2D: '#f47a68',
  seat: '#f4ecfb', seatB: '#e6dcf6', seatLine: '#a98fd8',
  wood: '#c9925e', woodDark: '#9c6a3e',
  pipe: '#8f9ca5', pipeB: '#7f8c95', pipeGlow: '#9ff3ff', trickle: '#5fb0cc',
};

const FLOOR = -14;
const ROOM = { x0: -1010, x1: -250, z0: -360, z1: 560, top: FLOOR + 230 };
const PIPE_R = 6.3;    // raggio del tubo disegnato
const PIPE_DROP = 4.7; // il fondo su cui si guida sta così sotto l'asse del tubo: largo 2 x 4,2 m
const BOWL_WATER = -3.3;

const layerMat = (rank) => new THREE.MeshBasicMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -rank,
  polygonOffsetUnits: -rank * 6,
});
const flatMesh = (paint, rank) => {
  const m = new THREE.Mesh(paint.geometry(), layerMat(rank));
  m.frustumCulled = false;
  return m;
};
const solidMesh = (paint) => {
  const m = new THREE.Mesh(paint.geometry(true), toon({ side: THREE.DoubleSide }));
  m.frustumCulled = false;
  return m;
};

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    if ((a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

/** L'asse del tubo dello scarico, a fettine: serve a disegnarlo e a bucare ciò che attraversa. */
function pipeAxis(track) {
  const { cut, bowl } = track;
  const out = [];
  const step = 3 / cut.length;
  for (let t = bowl.mouthT; t < 1 + step / 2; t += step) {
    const c = track.cutAt(Math.min(1, t));
    out.push(new THREE.Vector3(c.x, c.y + PIPE_DROP, c.z));
  }
  // un pezzo in più oltre la fine: il tubo entra nella parete della vasca senza lasciare fessure
  const a = out[out.length - 2], b = out[out.length - 1];
  out.push(b.clone().add(b.clone().sub(a).setLength(3)));
  return out;
}

/** Distanza dal tubo (in 3D), per bucare pavimento, vasca e water dove passa. */
function pipeDist(axis, x, y, z) {
  let best = Infinity;
  const p = new THREE.Vector3(x, y, z), d = new THREE.Vector3();
  for (let i = 0; i + 1 < axis.length; i++) {
    const a = axis[i], b = axis[i + 1];
    if (Math.abs(a.x - x) > 30 && Math.abs(b.x - x) > 30) continue;
    if (Math.abs(a.z - z) > 30 && Math.abs(b.z - z) > 30) continue;
    d.subVectors(b, a);
    const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1);
    best = Math.min(best, a.clone().addScaledVector(d, t).distanceTo(p));
  }
  return best;
}

/** Stanza: pavimento a piastrelle (bucato dove passa il tubo), pareti, finestra, porta, soffitto. */
function room(track, C, axis) {
  const g = new THREE.Group();
  const floor = new FlatPaint(), grout = new FlatPaint(), walls = new FlatPaint(), deco = new FlatPaint();
  const T = 20;
  const crossings = axis.filter((p) => Math.abs(p.y - FLOOR) < PIPE_R + 1);
  for (let x = ROOM.x0; x < ROOM.x1 - 1e-6; x += T) {
    for (let z = ROOM.z0; z < ROOM.z1 - 1e-6; z += T) {
      const col = ((Math.round((x - ROOM.x0) / T) + Math.round((z - ROOM.z0) / T)) & 1) ? C.tile : C.tileB;
      const near = crossings.some((p) => Math.hypot(p.x - x - T / 2, p.z - z - T / 2) < T + PIPE_R + 8);
      if (!near) {
        floor.quad([x, FLOOR, z], [x + T, FLOOR, z], [x + T, FLOOR, z + T], [x, FLOOR, z + T], col);
        grout.quad([x - 2.2, FLOOR, z], [x, FLOOR, z - 2.2], [x + 2.2, FLOOR, z], [x, FLOOR, z + 2.2], C.tileDot); // tozzetto all'angolo
        grout.quad([x, FLOOR, z], [x + T, FLOOR, z], [x + T, FLOOR, z + 0.45], [x, FLOOR, z + 0.45], C.grout);
        grout.quad([x, FLOOR, z], [x + 0.45, FLOOR, z], [x + 0.45, FLOOR, z + T], [x, FLOOR, z + T], C.grout);
        continue;
      }
      // vicino al tubo: piastrelle a pezzetti, si lasciano fuori quelli che il tubo attraversa
      const t = 2;
      for (let a = 0; a < T; a += t) {
        for (let b = 0; b < T; b += t) {
          if (pipeDist(axis, x + a + t / 2, FLOOR, z + b + t / 2) < PIPE_R + 1.6) continue;
          floor.quad([x + a, FLOOR, z + b], [x + a + t, FLOOR, z + b], [x + a + t, FLOOR, z + b + t], [x + a, FLOOR, z + b + t], col);
        }
      }
    }
  }
  // pareti: piastrelle fino a metà, poi intonaco
  const TILE_H = 110;
  const wall = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / T);
    for (let i = 0; i < n; i++) {
      const f0 = i / n, f1 = (i + 1) / n;
      const x0 = ax + (bx - ax) * f0, z0 = az + (bz - az) * f0, x1 = ax + (bx - ax) * f1, z1 = az + (bz - az) * f1;
      for (let y = FLOOR; y < FLOOR + TILE_H - 1e-6; y += T) {
        const col = ((i + Math.round((y - FLOOR) / T)) & 1) ? C.wallTile : C.wallTileB;
        walls.quad([x0, y, z0], [x1, y, z1], [x1, y + T, z1], [x0, y + T, z0], col);
      }
      walls.quad([x0, FLOOR + TILE_H, z0], [x1, FLOOR + TILE_H, z1], [x1, ROOM.top, z1], [x0, ROOM.top, z0], C.plaster);
    }
    const nx = (bz - az) / len, nz = -(bx - ax) / len; // verso l'interno della stanza
    const off = (y0, y1, col, d = 0.4) => deco.quad([ax + nx * d, y0, az + nz * d], [bx + nx * d, y0, bz + nz * d], [bx + nx * d, y1, bz + nz * d], [ax + nx * d, y1, az + nz * d], col);
    off(FLOOR + TILE_H - 5, FLOOR + TILE_H, C.band);
    off(FLOOR, FLOOR + 4, C.band);
  };
  const { x0, x1, z0, z1, top } = ROOM;
  wall(x0, z0, x1, z0);
  wall(x1, z0, x1, z1);
  wall(x1, z1, x0, z1);
  wall(x0, z1, x0, z0);
  walls.quad([x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1], C.plaster);
  // collare cromato dove il tubo passa il pavimento: copre il bordo del buco
  for (let i = 0; i + 1 < axis.length; i++) {
    const a = axis[i], b = axis[i + 1];
    if ((a.y - FLOOR) * (b.y - FLOOR) > 0) continue;
    const f = (FLOOR - a.y) / (b.y - a.y);
    const c = a.clone().lerp(b, f), d = b.clone().sub(a);
    const h = Math.hypot(d.x, d.z), slope = Math.abs(Math.atan2(d.y, h));
    const along = PIPE_R / Math.max(0.2, Math.sin(slope)), ux = d.x / h, uz = d.z / h;
    const N = 32;
    for (let k = 0; k < N; k++) {
      const P = (th, grow) => {
        const ca = Math.cos(th) * (along + grow), cb = Math.sin(th) * (PIPE_R + grow);
        return [c.x + ux * ca - uz * cb, FLOOR + 0.05, c.z + uz * ca + ux * cb];
      };
      const t0 = (k / N) * Math.PI * 2, t1 = ((k + 1) / N) * Math.PI * 2;
      deco.quad(P(t0, 0), P(t1, 0), P(t1, 3.2), P(t0, 3.2), C.chrome);
    }
  }
  g.add(flatMesh(floor, 1), flatMesh(grout, 2), flatMesh(walls, 1), flatMesh(deco, 3));

  // finestra a nord, con il cielo dietro; porta a ovest; lampada al soffitto
  const parts = [];
  const win = { x: -640, y: 150, w: 190, h: 100 };
  for (const [w, h, dx, dy] of [[win.w + 12, 6, 0, win.h / 2 + 3], [win.w + 12, 8, 0, -win.h / 2 - 4], [6, win.h, -win.w / 2 - 3, 0], [6, win.h, win.w / 2 + 3, 0], [3, win.h, 0, 0], [win.w, 3, 0, 0]]) {
    parts.push(part(new THREE.BoxGeometry(w, h, 3), '#ffffff', { p: [win.x + dx, win.y + dy, z1 - 1.5] }));
  }
  parts.push(part(new THREE.BoxGeometry(win.w + 20, 3, 16), '#ffffff', { p: [win.x, win.y - win.h / 2 - 8, z1 - 8] }));
  const door = { z: 440, w: 76, h: 172 };
  parts.push(part(new THREE.BoxGeometry(3, door.h, door.w), C.wood, { p: [x0 + 1.5, FLOOR + door.h / 2, door.z] }));
  for (const dz of [-1, 1]) parts.push(part(new THREE.BoxGeometry(4, door.h + 6, 5), '#ffffff', { p: [x0 + 2, FLOOR + (door.h + 6) / 2, door.z + dz * (door.w / 2 + 2.5)] }));
  parts.push(part(new THREE.BoxGeometry(4, 5, door.w + 10), '#ffffff', { p: [x0 + 2, FLOOR + door.h + 3, door.z] }));
  for (let k = 0; k < 2; k++) parts.push(part(new THREE.BoxGeometry(3.6, 60, door.w - 16), C.woodDark, { p: [x0 + 1.6, FLOOR + 45 + k * 75, door.z] }));
  parts.push(part(new THREE.CylinderGeometry(1.2, 1.2, 14, 10), C.chrome, { p: [x0 + 6, FLOOR + 85, door.z - door.w / 2 + 10], r: [Math.PI / 2, 0, 0] }));
  parts.push(part(new THREE.CylinderGeometry(30, 22, 8, 24), '#ffffff', { p: [-630, top - 4, 100] }));
  g.add(new THREE.Mesh(merge(parts), toon()));
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 1, 24), new THREE.MeshBasicMaterial({ color: '#fff6d2' }));
  lamp.position.set(-630, top - 8.6, 100);
  g.add(lamp);
  return g;
}

/** Le strade fuori dalla vasca: pista da corsa, asciugamani e tavoletta del water. */
function roads(track, C, axis) {
  const { pts, n, ds, road } = track;
  const g = new THREE.Group();
  const tar = new FlatPaint(), marks = new FlatPaint(), sides = new FlatPaint();
  const { bowl } = track;
  const s1 = track.locate(track.def.path[0].x, track.def.path[0].z, -1, false).s;
  const s6 = track.locate(-557.9, 492.7, -1, false).s;
  const { from: sA, to: sB } = track.basinS;
  const kind = (s) => {
    if (s >= s1 - 1 && s <= sA + 0.5) return 'towel';
    if (s >= sB - 0.5 && s <= s6 + 1) return 'towel';
    if (s >= bowl.from - 2 && s <= bowl.to + 2) return 'seat';
    return 'road';
  };
  const V = (p, s, l, dy = 0) => [p.x - Math.cos(p.a) * l, track.heightAt(s, 0) + dy, p.z + Math.sin(p.a) * l];
  // dove dalla pista si stacca altro asfalto (`areas`): lì il bordo non è un bordo
  const lobes = (track.def.areas ?? []).filter((a) => a.road);
  const joins = (s) => { const p = track.at(s, road + 0.5); return lobes.some((a) => inPoly(p.x, p.z, a.poly)); };
  const pillars = [], line = racingLine(track, 5.5);
  for (let i = 0; i < n; i++) {
    const sp = i * ds, sq = (i + 1) * ds, sm = (i + 0.5) * ds;
    if (track.inBasin(sm)) continue;
    const p = pts[i], q = pts[(i + 1) % n];
    const k = kind(sm);
    const band = (i >> 2) & 1;
    const L = road + 0.2;
    // carreggiata
    let col = band ? C.road : C.roadB;
    if (k === 'seat') col = band ? C.seat : C.seatB;
    if (k === 'towel') { // spugna a righe, con una fascia di rombi ogni tanto
      const [A, B] = sm >= sB - 0.5 && sB > sA && sm < sA ? [C.towel2, C.towel2D] : sm < track.length / 2 ? [C.towel2, C.towel2D] : [C.towel, C.towelD], row = Math.floor(sm / 2), N = 12;
      for (let j = 0; j < N; j++) {
        const f0 = -1 + (2 * j) / N, f1 = f0 + 2 / N, m = row % 14, c = m === 0 || m === 4 ? C.towelB : m > 0 && m < 4 ? ((j + m) % 3 === 0 ? C.towelB : B) : (j & 1) ? A : B;
        tar.quad(V(p, sp, L * f0), V(q, sq, L * f0), V(q, sq, L * f1), V(p, sp, L * f1), c);
      }
    } else for (const [f0, f1] of [[-1, 0], [0, 1]]) tar.quad(V(p, sp, L * f0), V(q, sq, L * f0), V(q, sq, L * f1), V(p, sp, L * f1), col);
    // segnaletica
    const mq = (l0, l1, c) => marks.quad(V(p, sp, l0, 0.03), V(q, sq, l0, 0.03), V(q, sq, l1, 0.03), V(p, sp, l1, 0.03), c);
    if (k === 'road' && i + 1 < n) for (const o of [-1.2, 1.2]) marks.quad(V(p, sp, line[i] + o - 0.45, 0.02), V(q, sq, line[i + 1] + o - 0.45, 0.02), V(q, sq, line[i + 1] + o + 0.45, 0.02), V(p, sp, line[i] + o + 0.45, 0.02), C.rubber); // gomma in traiettoria
    if (k === 'road') {
      const bend = Math.abs(p.k) > 0.012;
      const edge = bend ? ((i & 1) ? C.kerbA : C.kerbB) : C.line;
      const w = bend ? 1.0 : 0.45;
      mq(-L, -L + w, edge);
      if (!joins(sm)) mq(L - w, L, edge);
      else if (i % 3 === 0) mq(L - 0.45, L, C.line); // dove l'asfalto continua, solo un tratteggio
      if (i % 5 < 2) mq(-0.2, 0.2, C.line);
    } else if (k === 'seat') {
      if (i % 5 < 2) mq(-0.25, 0.25, C.seatLine);
    } else {
      mq(-L, -L + 1.2, C.towelB); // orli dell'asciugamano
      mq(L - 1.2, L, C.towelB);
    }
    // fianchi: l'asciugamano scende fino a terra, la pista e la tavoletta hanno il loro spessore
    const y = track.heightAt(sm, 0);
    const thick = k === 'towel' ? y - FLOOR : k === 'seat' ? 3 : y - FLOOR < 12 ? y - FLOOR : 2.5;
    const sideCol = k === 'towel' ? (sm < track.length / 2 ? C.towel2 : C.towel) : k === 'seat' ? '#c9d8ee' : band ? C.side : C.sideDark;
    for (const sg of [-1, 1]) {
      if (sg > 0 && joins(sm)) continue; // di qui l'asfalto continua
      const a = V(p, sp, sg * L), b = V(q, sq, sg * L);
      sides.quad(a, b, [b[0], b[1] - thick, b[2]], [a[0], a[1] - thick, a[2]], sideCol);
    }
    if (thick < y - FLOOR - 0.5) {
      const a = V(p, sp, -L, -thick), b = V(q, sq, -L, -thick), c = V(q, sq, L, -thick), d = V(p, sp, L, -thick);
      sides.quad(a, b, c, d, k === 'seat' ? '#c9d8ee' : C.sideDark);
    }
    // flaconi colorati a fare da piloni sotto i tratti sopraelevati
    if (k === 'road' && thick === 2.5 && i % 18 === 0) pillars.push({ s: sm, y: y - thick });
  }

  // la pedana di J2 e la sua rampa d'atterraggio: asfalto a strisce lungo il verso di marcia, bordi e fianchi fino a terra
  const L = road + 0.2, under = new FlatPaint();
  for (const { poly, axis: ax, lift } of lobes) {
    const o = poly[0];
    const loc = (p) => ({ u: (p.x - o.x) * ax.ux + (p.z - o.z) * ax.uz, v: (p.x - o.x) * ax.uz - (p.z - o.z) * ax.ux });
    const P = (u, v, dy = 0) => {
      const x = o.x + ax.ux * u + ax.uz * v, z = o.z + ax.uz * u - ax.ux * v;
      const q = track.locate(x, z, -1, false);
      return [x, track.heightAt(q.s, q.lat) + dy, z];
    };
    const q = poly.map(loc);
    /** Da dove a dove arriva l'asfalto, di traverso, a `u` metri dalla testa. */
    const across = (u) => {
      let lo = Infinity, hi = -Infinity;
      q.forEach((b, i) => {
        const a = q[(i || q.length) - 1];
        if (Math.min(a.u, b.u) > u || Math.max(a.u, b.u) < u) return;
        for (const v of Math.abs(b.u - a.u) < 1e-6 ? [a.v, b.v] : [a.v + ((b.v - a.v) * (u - a.u)) / (b.u - a.u)]) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      });
      return [lo, hi];
    };
    const u0 = Math.min(...q.map((p) => p.u)), u1 = Math.max(...q.map((p) => p.u));
    const cuts = [...new Set([...q.map((p) => p.u), ...Array.from({ length: Math.ceil((u1 - u0) / 0.75) }, (_, i) => u0 + i * 0.75)])].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [a, b] = [cuts[i] + 1e-5, cuts[i + 1] - 1e-5];
      if (b <= a) continue;
      const [l0, h0] = across(a), [l1, h1] = across(b), N = 6;
      for (let j = 0; j < N; j++) {
        const f = j / N, g = (j + 1) / N, m = (lo, hi, t) => lo + (hi - lo) * t;
        under.quad(P(a, m(l0, h0, f)), P(b, m(l1, h1, f)), P(b, m(l1, h1, g)), P(a, m(l0, h0, g)), Math.floor((a - u0) / 4) & 1 ? C.road : C.roadB);
      }
    }
    // bordi e fianchi, tranne dove l'asfalto entra nella strada
    q.forEach((b, i) => {
      const a = q[(i || q.length) - 1], len = Math.hypot(b.u - a.u, b.v - a.v), n = Math.ceil(len);
      const iu = -(b.v - a.v) / len, iv = (b.u - a.u) / len; // un lato...
      const mid = { x: (a.u + b.u) / 2 + iu * 0.3, z: (a.v + b.v) / 2 + iv * 0.3 };
      const sg = inPoly(mid.x, mid.z, q.map((p) => ({ x: p.u, z: p.v }))) ? 1 : -1; // ...o l'altro: quello verso l'interno
      for (let k = 0; k < n; k++) {
        const at = (t, w = 0, dy = 0) => P(a.u + (b.u - a.u) * t + iu * sg * w, a.v + (b.v - a.v) * t + iv * sg * w, dy);
        const A = at(k / n), B = at((k + 1) / n);
        if ([A, B].some(([x, , z]) => track.locate(x, z, -1, false).lat <= L + 0.05)) continue;
        marks.quad(A.map((c, j) => c + (j === 1 ? 0.03 : 0)), B.map((c, j) => c + (j === 1 ? 0.03 : 0)), at((k + 1) / n, 0.8, 0.03), at(k / n, 0.8, 0.03), (k >> 1) & 1 ? C.kerbA : C.kerbB);
        sides.quad(A, B, [B[0], FLOOR, B[2]], [A[0], FLOOR, A[2]], (k >> 2) & 1 ? C.side : C.sideDark);
      }
    });
    if (!lift) continue;
    // frecce gialle sulla rampa: da che parte si va, e dove mirare dal salto
    const head = q[1].v / 2;
    for (let c = 0; c < 4; c++) {
      const u = 2.5 + c * 3.6;
      for (const side of [-1, 1]) {
        marks.quad(P(u + 2, head, 0.03), P(u + 3.2, head, 0.03), P(u + 1.2, head + side * 3, 0.03), P(u, head + side * 3, 0.03), '#ffd21f');
      }
    }
  }

  // partenza: scacchi sull'acqua della vasca
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 16; c++) {
      const l0 = -24 + c * 3, l1 = l0 + 3, s0 = -1 + r * 1.5, s1b = s0 + 1.5;
      const yy = track.basin.water + 0.06;
      const P = (s, l) => { const o = track.at(s, l); return [o.x, Math.max(o.y, yy), o.z]; };
      marks.quad(P(s0, l0), P(s1b, l0), P(s1b, l1), P(s0, l1), (r + c) & 1 ? '#241b3d' : '#ffffff');
    }
  }
  g.add(flatMesh(under, 1), flatMesh(tar, 2), flatMesh(marks, 3), solidMesh(sides));

  // piloni: solo dove sotto non passa un'altra strada, il tubo o il water
  const rng = makeRng(7);
  const bottle = ['#ff6fa8', '#7bd3a4', '#ffd166', '#8fb8ff', '#c79bff'];
  const parts = [];
  const body = toiletOutline(track);
  for (const pl of pillars) {
    const p = track.at(pl.s);
    if (inPoly(p.x, p.z, body)) continue;
    let clear = true;
    for (let j = 0; j < n && clear; j += 2) {
      const dsJ = Math.abs(track.wrapS(j * ds - pl.s + track.length / 2) - track.length / 2);
      if (dsJ < 40) continue;
      if (Math.hypot(pts[j].x - p.x, pts[j].z - p.z) < road + 8 && pts[j].y < pl.y) clear = false;
    }
    if (!clear) continue;
    const h = pl.y - FLOOR, c = bottle[Math.floor(rng() * bottle.length)];
    parts.push(part(new THREE.CylinderGeometry(4.2, 4.6, h - 3, 14), c, { p: [p.x, FLOOR + (h - 3) / 2, p.z] }));
    parts.push(part(new THREE.CylinderGeometry(2.6, 4.2, 3, 14), '#ffffff', { p: [p.x, pl.y - 1.5, p.z] }));
  }
  if (parts.length) g.add(new THREE.Mesh(merge(parts), toon()));
  return g;
}

/** Il contorno in pianta del corpo del water: fuori la tavoletta, davanti la conca del catino. */
function toiletOutline(track) {
  const { bowl, road } = track;
  const out = [];
  for (let s = bowl.from; s <= bowl.to; s += 4) {
    const p = track.at(s, -(road + 0.5));
    out.push({ x: p.x, z: p.z, s });
  }
  const e = track.at(bowl.to, road + 0.5), b = track.at(bowl.from, road + 0.5);
  out.push({ x: e.x, z: e.z, front: true }, { x: b.x, z: b.z, front: true });
  return out;
}

const RAIL_H = 1.4;

/**
 * Dove sta il guardrail: un pezzo per ogni muro che ferma davvero i kart, e nessuno dove
 * si cade. `a` e `b` sono i capi alla quota della strada, `out` lo spessore verso fuori.
 */
export function railSegments(track) {
  const basin = track.basin;
  const cross = { x: -409.7, z: -164.7 };
  const W = 0.7;
  const out = [];
  for (const loop of wallLoops(track)) {
    const meta = loop.map(([x, z]) => {
      const loc = track.locate(x, z, -1, false);
      const n = track.wallNormal(x, z);
      const q = basin.local(x, z);
      const tub = q.u > -8 && q.u < basin.len + 8 && Math.abs(q.v) > 14 && Math.abs(q.v) < basin.half + 8; // le pareti della vasca, non le strade che le passano accanto
      // all'incrocio il contorno in pianta mescola i due piani: lì valgono i parapetti a quota
      const skip = tub || !track.hasWallAt(loc.s, loc.lat) || Math.hypot(x - cross.x, z - cross.z) < 34;
      return { x, y: track.heightAt(loc.s, 0), z, ox: -n.x * W, oz: -n.z * W, skip };
    });
    for (let i = 0; i < meta.length; i++) {
      const a = meta[i], b = meta[(i + 1) % meta.length];
      if (a.skip || b.skip || Math.abs(a.y - b.y) > 3) continue;
      out.push({ a, b, h: RAIL_H });
    }
  }
  // parapetti a quota dove due strade si incrociano, e il muretto basso accanto a J2
  for (const r of track.barriers) {
    if (r.kind !== 'rail' && r.kind !== 'low') continue;
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    const mid = track.locate((r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2, -1, false, (r.y0 + (r.y1 ?? r.y0)) / 2);
    const n = Math.max(1, Math.round(len / 1.5));
    // lo spessore va dalla parte opposta alla strada
    let ox = -(r.b.z - r.a.z) / len, oz = (r.b.x - r.a.x) / len;
    const c = track.at(mid.s, 0);
    if (ox * (r.a.x - c.x) + oz * (r.a.z - c.z) < 0) { ox = -ox; oz = -oz; }
    const at = (u) => ({ x: r.a.x + (r.b.x - r.a.x) * u, y: r.y0 + ((r.y1 ?? r.y0) - r.y0) * u, z: r.a.z + (r.b.z - r.a.z) * u, ox: ox * W, oz: oz * W });
    // `screen`: la paratia alta sotto il ponte, con il solito guardrail ai suoi piedi
    for (let i = 0; i < n; i++) out.push({ a: at(i / n), b: at((i + 1) / n), h: r.kind === 'low' ? RAIL_H : r.h, screen: r.kind === 'low' ? r.h : 0 });
  }
  return out;
}

/** Guardrail: lo stesso ovunque, a blocchi rossi e gialli che si vedono su pavimento, teli e tavoletta. */
function rails(track, C) {
  const paint = new FlatPaint();
  let run = 0;
  for (const { a, b, h, screen } of railSegments(track)) {
    run += Math.hypot(b.x - a.x, b.z - a.z);
    const col = Math.floor(run / 5) & 1 ? C.railB : C.kerbA;
    const A = (p, dy, o = 0) => [p.x + p.ox * o, p.y + dy, p.z + p.oz * o];
    paint.quad(A(a, 0), A(b, 0), A(b, h), A(a, h), col);
    paint.quad(A(a, h), A(b, h), A(b, h, 1), A(a, h, 1), C.railTop);
    paint.quad(A(a, 0, 1), A(b, 0, 1), A(b, h, 1), A(a, h, 1), col);
    if (screen) paint.quad(A(a, h, 1), A(b, h, 1), A(b, screen, 1), A(a, screen, 1), '#d7dbe4');
  }
  return solidMesh(paint);
}

/** Bordo senza guardrail: strisce gialle e nere sull'asfalto, da qui si cade. */
function dropEdges(track) {
  const marks = new FlatPaint();
  const guarded = (x, z) => track.barriers.some((r) => (r.kind === 'rail' || r.kind === 'low') && segDist(x, z, r.a, r.b).d < 2);
  for (const e of track.layers.openEdges) {
    if (e.beyond) continue; // la rampa di J2 ha già i suoi cordoli
    for (let s = e.from; s < e.to; s += 2) {
      const P = (at, lat) => { const p = track.at(at, lat * e.side); return [p.x, p.y + 0.06, p.z]; };
      const [x, , z] = P(s + 1, track.road);
      if (guarded(x, z)) continue;
      const to = Math.min(s + 2, e.to);
      marks.quad(P(s, track.road - 1.6), P(to, track.road - 1.6), P(to, track.road + 0.2), P(s, track.road + 0.2), (s - e.from) % 4 < 2 ? '#ffd21f' : '#241b3d');
    }
  }
  return flatMesh(marks, 4);
}

/** La vasca: fondo con il raccordo curvo, pareti, bordo, acqua, rubinetti e flaconi. */
function bathtub(track, C, axis, time) {
  const g = new THREE.Group();
  const b = track.basin;
  const { len } = b;
  const OUT = b.half + 6, RIM = 6, TOP = b.rim;
  const P = (u, v, y) => { const q = b.point(u, v); return [q.x, y, q.z]; };
  const ceramic = new FlatPaint();
  const NU = 72, NV = 28;
  for (let i = 0; i < NU; i++) {
    const u0 = (len * i) / NU, u1 = (len * (i + 1)) / NU;
    for (let j = 0; j < NV; j++) {
      const f0 = -1 + (2 * j) / NV, f1 = -1 + (2 * (j + 1)) / NV;
      const Q = (u, f) => { const v = f * b.halfAt(u); return P(u, v, b.y(u, v)); };
      ceramic.quad(Q(u0, f0), Q(u1, f0), Q(u1, f1), Q(u0, f1), i % 4 < 2 ? C.ceramic : C.ceramicC); // fasce antiscivolo: fanno sentire la velocità
    }
    for (const sg of [-1, 1]) { // pareti interne
      const v0 = sg * b.halfAt(u0), v1 = sg * b.halfAt(u1);
      ceramic.quad(P(u0, v0, b.y(u0, v0)), P(u1, v1, b.y(u1, v1)), P(u1, v1, TOP), P(u0, v0, TOP), C.ceramic);
      // bordo piatto in cima
      ceramic.quad(P(u0, v0, TOP), P(u1, v1, TOP), P(u1, sg * OUT, TOP), P(u0, sg * OUT, TOP), C.ceramicB);
    }
  }
  // parete di testa (quella del tuffo), bucata dove esce lo scarico
  const holed = (A, Bp, y0, y1, step) => {
    const nh = Math.ceil(Math.hypot(Bp[0] - A[0], Bp[2] - A[2]) / step), nv = Math.ceil((y1 - y0) / step);
    for (let i = 0; i < nh; i++) {
      for (let j = 0; j < nv; j++) {
        const f0 = i / nh, f1 = (i + 1) / nh, ya = y0 + ((y1 - y0) * j) / nv, yb = y0 + ((y1 - y0) * (j + 1)) / nv;
        const x0 = A[0] + (Bp[0] - A[0]) * f0, z0 = A[2] + (Bp[2] - A[2]) * f0, x1 = A[0] + (Bp[0] - A[0]) * f1, z1 = A[2] + (Bp[2] - A[2]) * f1;
        if (pipeDist(axis, (x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2) < PIPE_R + 0.2) continue;
        ceramic.quad([x0, ya, z0], [x1, ya, z1], [x1, yb, z1], [x0, yb, z0], C.ceramic);
      }
    }
  };
  for (let j = 0; j < NV; j++) {
    const v0 = -b.half + (2 * b.half * j) / NV, v1 = v0 + (2 * b.half) / NV;
    const yb = Math.min(b.y(0.01, v0), b.y(0.01, v1));
    const near = pipeDist(axis, P(0, (v0 + v1) / 2, 0)[0], -2, P(0, (v0 + v1) / 2, 0)[2]) < PIPE_R + 12;
    if (near) holed(P(0, v0, 0), P(0, v1, 0), yb, TOP, 1.5);
    else ceramic.quad(P(0, v0, yb), P(0, v1, yb), P(0, v1, TOP), P(0, v0, TOP), C.ceramic);
  }
  // testate del bordo, tranne dove ci passa sopra l'asciugamano
  for (const [ua, ub] of [[-RIM, 0], [len, len + RIM]]) {
    for (const [va, vb] of [[-OUT, -13.5], [13.5, OUT]]) ceramic.quad(P(ua, va, TOP), P(ub, va, TOP), P(ub, vb, TOP), P(ua, vb, TOP), C.ceramicB);
  }
  // fuori: pannelli fino a terra (quello di testa bucato per il tubo)
  holed(P(-RIM, -OUT, 0), P(-RIM, OUT, 0), FLOOR, TOP, 4);
  for (const [A, Bv] of [[P(-RIM, OUT, 0), P(len + RIM, OUT, 0)], [P(len + RIM, OUT, 0), P(len + RIM, -OUT, 0)], [P(len + RIM, -OUT, 0), P(-RIM, -OUT, 0)]]) {
    ceramic.quad([A[0], FLOOR, A[2]], [Bv[0], FLOOR, Bv[2]], [Bv[0], TOP, Bv[2]], [A[0], TOP, A[2]], C.ceramicB);
  }
  g.add(solidMesh(ceramic));

  // acqua bassa sul fondo, con un po' di schiuma lungo i bordi
  const water = new FlatPaint();
  const uw = 312;
  for (let i = 0; i < 40; i++) {
    const u0 = (uw * i) / 40, u1 = (uw * (i + 1)) / 40;
    water.quad(P(u0, -b.halfAt(u0), b.water), P(u1, -b.halfAt(u1), b.water), P(u1, b.halfAt(u1), b.water), P(u0, b.halfAt(u0), b.water), C.water);
  }
  const wm = new THREE.Mesh(water.geometry(), Object.assign(waterMaterial(time, { base: '#4fc4ec', light: '#a4ecfb', scale: 7, opacity: 0.72 }), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -12 }));
  wm.frustumCulled = false;
  wm.renderOrder = 2;
  g.add(wm);

  const parts = [], foam = [];
  const rng = makeRng(11);
  for (let i = 0; i < 46; i++) { // ciuffi di schiuma lungo le pareti
    const u = 6 + rng() * 280, sg = rng() < 0.5 ? -1 : 1;
    const v = sg * (b.halfAt(u) - 11 - rng() * 4);
    for (let k = 0; k < 4; k++) {
      const q = b.point(u + (rng() - 0.5) * 9, v + (rng() - 0.5) * 5);
      foam.push(part(new THREE.IcosahedronGeometry(1.6 + rng() * 2.4, 1), ['#ffffff', '#f2fbff', '#ffeef6', '#e6f6ff'][k], { p: [q.x, b.water + 0.3, q.z], s: [1, 0.5, 1] }));
    }
  }
  const fm = new THREE.Mesh(merge(foam), new THREE.MeshBasicMaterial({ vertexColors: true }));
  g.add(fm);
  // rubinetto e doccetta sul bordo verso il muro
  const tap = (u) => {
    const base = b.point(u, b.half + 3);
    const inX = b.uz, inZ = -b.ux; // verso il centro della vasca
    parts.push(part(new THREE.CylinderGeometry(2.6, 3.2, 14, 14), C.chrome, { p: [base.x, TOP + 7, base.z] }));
    const spout = new THREE.CylinderGeometry(1.4, 1.4, 16, 10).rotateZ(Math.PI / 2).rotateY(-Math.atan2(inZ, inX));
    parts.push(part(spout, C.chrome, { p: [base.x + inX * 8, TOP + 13.5, base.z + inZ * 8] }));
    for (const s of [-1, 1]) {
      const h = b.point(u + s * 11, b.half + 3);
      parts.push(part(new THREE.CylinderGeometry(2, 2, 5, 12), C.chrome, { p: [h.x, TOP + 2.5, h.z] }));
      parts.push(part(new THREE.SphereGeometry(2.6, 12, 8), s < 0 ? '#ff6b6b' : '#5aa7ff', { p: [h.x, TOP + 6, h.z], s: [1, 0.6, 1] }));
    }
  };
  tap(150);
  // flaconi, saponetta e spugna sul bordo largo in fondo
  const onRim = (u, v) => { const q = b.point(u, v); return [q.x, TOP, q.z]; };
  for (const [u, v, r, h, c] of [[352, -86, 5, 26, '#ff6fa8'], [338, -72, 4, 20, '#7bd3a4'], [362, -66, 3.5, 30, '#8fb8ff'], [360, 88, 5, 22, '#ffd166']]) {
    const [x, y, z] = onRim(u, v);
    parts.push(part(new THREE.CylinderGeometry(r, r, h, 14), c, { p: [x, y + h / 2, z] }));
    parts.push(part(new THREE.CylinderGeometry(r * 0.55, r * 0.7, 5, 12), '#ffffff', { p: [x, y + h + 2.5, z] }));
  }
  {
    const [x, y, z] = onRim(326, 82);
    parts.push(part(new THREE.BoxGeometry(16, 6, 11), '#ffe066', { p: [x, y + 3, z], r: [0, 0.4, 0] }));
    const [x2, y2, z2] = onRim(345, 100);
    parts.push(part(new THREE.CapsuleGeometry(4.5, 7, 4, 10), '#ffc8dd', { p: [x2, y2 + 4, z2], r: [0, 0.2, Math.PI / 2], s: [1, 1, 0.6] }));
  }
  // anello cromato dello scarico nella parete di testa
  {
    const end = axis[axis.length - 2];
    const ring = new THREE.TorusGeometry(PIPE_R + 0.4, 0.9, 8, 28);
    const q = b.local(end.x, end.z);
    const c = b.point(0.15, q.v);
    parts.push(part(ring, C.chrome, { p: [c.x, end.y, c.z], r: [0, Math.atan2(b.ux, b.uz), 0], s: [1.3, 1, 1] }));
  }
  g.add(new THREE.Mesh(merge(parts), toon()));
  return g;
}

/** Il water: corpo in ceramica, catino che scende allo scarico, acqua, coperchio alzato, cassetta. */
function toilet(track, C, axis, time) {
  const g = new THREE.Group();
  const { bowl } = track;
  const ceramic = new FlatPaint();
  const outline = toiletOutline(track);
  const cx = outline.reduce((s, p) => s + p.x, 0) / outline.length, cz = outline.reduce((s, p) => s + p.z, 0) / outline.length;
  // corpo: profilo panciuto sotto la tavoletta, che si stringe verso il piede
  const prof = [[FLOOR, -15], [FLOOR + 6, -11], [-1, -4], [8, 0.5], [14, 0]];
  const profAt = (y, top) => {
    const yy = Math.min(y, top);
    for (let k = 0; k + 1 < prof.length; k++) {
      const [ya, oa] = prof[k], [yb, ob] = prof[k + 1];
      if (yy <= yb || k + 2 === prof.length) return oa + (ob - oa) * THREE.MathUtils.clamp((yy - ya) / (yb - ya), 0, 1);
    }
    return 0;
  };
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const front = a.front && b.front;
    const top = front ? 10.5 : track.heightAt(a.s ?? bowl.to, 0) - 3;
    const off = (p, y) => {
      if (front) return [p.x, y, p.z];
      const dx = p.x - cx, dz = p.z - cz, l = Math.hypot(dx, dz) || 1, o = profAt(y, top);
      return [p.x + (dx / l) * o, y, p.z + (dz / l) * o];
    };
    const steps = Math.ceil((top - FLOOR) / 2.5);
    for (let k = 0; k < steps; k++) {
      const y0 = FLOOR + ((top - FLOOR) * k) / steps, y1 = FLOOR + ((top - FLOOR) * (k + 1)) / steps;
      const A0 = off(a, y0), B0 = off(b, y0), B1 = off(b, y1), A1 = off(a, y1);
      const m = [(A0[0] + B1[0]) / 2, (y0 + y1) / 2, (A0[2] + B1[2]) / 2];
      if (pipeDist(axis, m[0], m[1], m[2]) < PIPE_R + 0.6) continue;
      ceramic.quad(A0, B0, B1, A1, k & 1 ? C.ceramic : C.ceramicB);
    }
  }
  // catino: superficie a raggiera dal centro fino al bordo, con le quote della simulazione
  const water = new FlatPaint();
  const poly = bowl.poly;
  const rim = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 3));
    for (let k = 0; k < n; k++) rim.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  const bx = poly.reduce((s, p) => s + p.x, 0) / poly.length, bz = poly.reduce((s, p) => s + p.z, 0) / poly.length;
  const RINGS = 18;
  const yAt = (x, z, prev) => track.pipeAt(x, z)?.y ?? prev;
  const grid = rim.map((p) => {
    const col = [];
    let y = track.pipeAt(bx, bz)?.y ?? -4;
    for (let r = 0; r <= RINGS; r++) {
      const f = (r / RINGS) ** 0.8 * 0.997; // più fitto vicino al bordo, dove la ceramica risale
      const x = bx + (p.x - bx) * f, z = bz + (p.z - bz) * f;
      y = yAt(x, z, y);
      col.push([x, y, z]);
    }
    return col;
  });
  for (let i = 0; i < rim.length; i++) {
    const A = grid[i], B = grid[(i + 1) % rim.length];
    for (let r = 0; r < RINGS; r++) {
      ceramic.quad(A[r], A[r + 1], B[r + 1], B[r], C.ceramic);
      if (Math.min(A[r][1], B[r][1]) < BOWL_WATER) {
        const w = [A[r], A[r + 1], B[r + 1], B[r]].map(([x, , z]) => [x, BOWL_WATER, z]);
        water.quad(w[0], w[1], w[2], w[3], C.water);
      }
    }
  }
  // imbocco dello scarico: dal bordo del catino a dove comincia il tubo, con le sue pareti
  const { cut } = track;
  const corridorAt = (t) => {
    const c = track.cutAt(t), h = track.cutHalfAt(t);
    const n = cut.pts.length - 1, i = Math.min(n - 1, Math.floor(t * n));
    const dx = cut.pts[i + 1].x - cut.pts[i].x, dz = cut.pts[i + 1].z - cut.pts[i].z, l = Math.hypot(dx, dz);
    return { c, h, sx: -dz / l, sz: dx / l };
  };
  const tIn = (() => { for (let t = 0; t < bowl.mouthT; t += 0.002) { const c = track.cutAt(t); if (!inPoly(c.x, c.z, poly)) return Math.max(0, t - 0.01); } return bowl.mouthT; })();
  const dt = 2 / cut.length;
  for (let t = tIn; t < bowl.mouthT - 1e-6; t += dt) {
    const t1 = Math.min(bowl.mouthT, t + dt);
    const a = corridorAt(t), b2 = corridorAt(t1);
    const P = (o, s, y) => [o.c.x + o.sx * o.h * s, y, o.c.z + o.sz * o.h * s];
    ceramic.quad(P(a, -1, a.c.y), P(b2, -1, b2.c.y), P(b2, 1, b2.c.y), P(a, 1, a.c.y), C.ceramicB);
    for (const s of [-1, 1]) ceramic.quad(P(a, s, a.c.y - 1), P(b2, s, b2.c.y - 1), P(b2, s, 19), P(a, s, 19), C.ceramic);
  }
  // pareti del catino fino sotto la tavoletta (davanti, verso la strada che scende, più basse); varco per l'imbocco
  const chordA = outline[outline.length - 2], chordB = outline[outline.length - 1];
  const nearChord = (x, z) => {
    const dx = chordB.x - chordA.x, dz = chordB.z - chordA.z, l2 = dx * dx + dz * dz;
    const t = THREE.MathUtils.clamp(((x - chordA.x) * dx + (z - chordA.z) * dz) / l2, 0, 1);
    return Math.hypot(chordA.x + dx * t - x, chordA.z + dz * t - z) < 2.5;
  };
  for (let i = 0; i < rim.length; i++) {
    const a = grid[i][RINGS], b2 = grid[(i + 1) % rim.length][RINGS];
    const mx = (a[0] + b2[0]) / 2, mz = (a[2] + b2[2]) / 2;
    const lc = track.locateCut(mx, mz);
    if (lc.t < bowl.mouthT && lc.dist < track.cutHalfAt(lc.t) + 0.5) continue;
    const top = nearChord(mx, mz) ? 10.5 : 19;
    ceramic.quad([a[0], a[1] - 0.5, a[2]], [b2[0], b2[1] - 0.5, b2[2]], [b2[0], top, b2[2]], [a[0], top, a[2]], C.ceramic);
  }
  // bocca del tubo: una faccia con il buco tondo dove comincia lo scarico
  {
    const a = axis[0], b2 = axis[1];
    const t = b2.clone().sub(a).normalize();
    const side = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(side, t).normalize();
    const N = 20, SQ = 16;
    for (let k = 0; k < N; k++) {
      const th0 = (k / N) * Math.PI * 2, th1 = ((k + 1) / N) * Math.PI * 2;
      const ring = (th, r) => a.clone().addScaledVector(side, Math.cos(th) * r).addScaledVector(up, Math.sin(th) * r);
      const sq = (th) => { const c = Math.cos(th), s = Math.sin(th), m = Math.max(Math.abs(c), Math.abs(s)); return a.clone().addScaledVector(side, (c / m) * SQ).addScaledVector(up, (s / m) * SQ); };
      const p = [ring(th0, PIPE_R), ring(th1, PIPE_R), sq(th1), sq(th0)].map((v) => [v.x, v.y, v.z]);
      ceramic.quad(p[0], p[1], p[2], p[3], C.ceramicB);
    }
  }
  g.add(solidMesh(ceramic));
  const wm = new THREE.Mesh(water.geometry(), waterMaterial(time, { base: '#3f9ff0', light: '#8fe0ff', scale: 4, opacity: 0.72, speed: 2 }));
  wm.frustumCulled = false;
  wm.renderOrder = 2;
  g.add(wm);

  // coperchio alzato appoggiato alla cassetta, cerniere, cassetta con il pulsante
  const parts = [];
  const back = track.at((bowl.from + bowl.to) / 2, -(track.road + 0.5)); // il punto più a sud della tavoletta
  const lidX = cx, lidZ = Math.min(back.z, -300) - 6;
  const lid = new THREE.CylinderGeometry(1, 1, 1, 40);
  parts.push(part(lid, C.ceramic, { p: [lidX, 20 + 76, lidZ - 10], r: [Math.PI / 2 - 0.16, 0, 0], s: [70, 5, 80] }));
  parts.push(part(lid, '#e9ece8', { p: [lidX, 20 + 76, lidZ - 7.5], r: [Math.PI / 2 - 0.16, 0, 0], s: [62, 1, 72] }));
  // coprivaso di spugna: anelli rosa e una margherita
  [['#ff9ac4', 58, 68], ['#ffc2da', 47, 56], ['#ff9ac4', 37, 45]].forEach(([c, w, h], i) => parts.push(part(lid, c, { p: [lidX, 96, lidZ - 6.9 + i * 0.7], r: [Math.PI / 2 - 0.16, 0, 0], s: [w, 1, h] })));
  for (let i = 0; i < 9; i++) { const a = i < 8 ? (i / 8) * Math.PI * 2 : 0, r = i < 8 ? 15 : 0, v = Math.cos(a) * r; parts.push(part(lid, i < 8 ? '#ffffff' : '#ffd21f', { p: [lidX + Math.sin(a) * r, 96 + v, lidZ - 4.6 + (i < 8 ? 0 : 0.9) - v * 0.16], r: [Math.PI / 2 - 0.16, 0, 0], s: [8, 1, 8] })); }
  for (const dx of [-38, 38]) parts.push(part(new THREE.CylinderGeometry(3, 3, 12, 12), C.chrome, { p: [lidX + dx, 21, lidZ + 2], r: [0, 0, Math.PI / 2] }));
  const tz = (lidZ - 14 + ROOM.z0) / 2;
  parts.push(part(new THREE.BoxGeometry(150, 92, ROOM.z0 - lidZ + 18), C.ceramic, { p: [lidX, FLOOR + 46, (lidZ - 18 + ROOM.z0) / 2 + 2] }));
  parts.push(part(new THREE.BoxGeometry(156, 6, Math.abs(ROOM.z0 - lidZ + 22)), C.ceramicB, { p: [lidX, FLOOR + 95, tz] }));
  parts.push(part(new THREE.CylinderGeometry(7, 7, 2, 20), C.chrome, { p: [lidX, FLOOR + 99, tz] }));
  parts.push(part(new THREE.BoxGeometry(150, 6, 4), C.ceramicB, { p: [lidX, FLOOR + 3, lidZ - 16] }));
  g.add(new THREE.Mesh(merge(parts), toon()));
  return g;
}

/** Il tubo dello scarico: dentro è scuro con anelli luminosi, sul fondo scorre un filo d'acqua. */
function drainPipe(track, C, axis) {
  const paint = new FlatPaint(), trickle = new FlatPaint();
  const N = 16;
  const rings = axis.map((c, i) => {
    const a = axis[Math.max(0, i - 1)], b = axis[Math.min(axis.length - 1, i + 1)];
    const t = b.clone().sub(a).normalize();
    const side = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(side, t).normalize();
    return { c, side, up, pts: Array.from({ length: N }, (_, k) => {
      const th = (k / N) * Math.PI * 2;
      return c.clone().addScaledVector(side, Math.cos(th) * PIPE_R).addScaledVector(up, Math.sin(th) * PIPE_R);
    }) };
  });
  const arr = (v) => [v.x, v.y, v.z];
  for (let i = 0; i + 1 < rings.length; i++) {
    const A = rings[i], B = rings[i + 1];
    const col = i % 12 === 0 ? C.pipeGlow : (i >> 2) & 1 ? C.pipe : C.pipeB;
    for (let k = 0; k < N; k++) {
      const k1 = (k + 1) % N;
      paint.quad(arr(A.pts[k]), arr(B.pts[k]), arr(B.pts[k1]), arr(A.pts[k1]), col);
    }
    const w = 4.3, dy = -PIPE_DROP + 0.04;
    const f = (R, s) => arr(R.c.clone().addScaledVector(R.side, s * w).addScaledVector(R.up, dy));
    trickle.quad(f(A, -1), f(B, -1), f(B, 1), f(A, 1), C.trickle);
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(paint.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.frustumCulled = false;
  g.add(m, flatMesh(trickle, 3));
  return g;
}

/** Pedane turbo: sull'acqua della vasca stanno a pelo d'acqua. */
function boostPads(track) {
  const base = new FlatPaint(), chevrons = new FlatPaint();
  const at = (s, lat, dy) => {
    const p = track.at(s, lat);
    const y = track.inBasin(s) ? Math.max(p.y, track.basin.water) : p.y;
    return [p.x, y + dy, p.z];
  };
  for (const p of track.pads) {
    const l0 = p.lat - p.half - 0.3, l1 = p.lat + p.half + 0.3, s0 = p.s - p.len / 2, s1 = p.s + p.len / 2;
    for (let k = 0; k < 4; k++) {
      const sa = s0 + ((s1 - s0) * k) / 4, sb = s0 + ((s1 - s0) * (k + 1)) / 4;
      base.quad(at(sa, l0, 0.05), at(sb, l0, 0.05), at(sb, l1, 0.05), at(sa, l1, 0.05), '#2b2150');
    }
    for (let s = 0; s < p.len - 0.3; s += 1.5) {
      const qs = s0 + s;
      const tip = at(qs + 1.15, p.lat, 0.09), bl = at(qs, p.lat - p.half, 0.09), br = at(qs, p.lat + p.half, 0.09);
      const bl2 = at(qs + 0.55, p.lat - p.half, 0.09), br2 = at(qs + 0.55, p.lat + p.half, 0.09), tip2 = at(qs + 1.7, p.lat, 0.09);
      const col = Math.round(s / 1.5) & 1 ? '#ffd21f' : '#ff7a1f';
      chevrons.quad(bl, tip, tip2, bl2, col);
      chevrons.quad(tip, br, br2, tip2, col);
    }
  }
  const g = new THREE.Group();
  g.add(flatMesh(base, 4), flatMesh(chevrons, 5));
  return g;
}

/** Rampe di salto, il dentifricio del passaggio Z3 e il portale della partenza. */
function structures(track, C) {
  const parts = [];
  for (const r of track.ramps) {
    parts.push(...rampParts(track, r, { color: r.launch ? '#ff8a1f' : '#ffd21f', accent: r.launch ? '#ffd21f' : '#ff5a1f', stripes: 2 * Math.max(3, Math.round(r.half / 2.2)) + 1 }));
  }
  // il passaggio nel dentifricio: pasta a strisce sul pavimento e il tubetto spremuto di fianco
  const paste = track.def.areas[0].poly;
  const paint = new FlatPaint();
  const y = (x, z) => track.heightAt(track.locate(x, z, -1, false).s, 0) + 0.06;
  const cx = paste.reduce((s, p) => s + p.x, 0) / paste.length, cz = paste.reduce((s, p) => s + p.z, 0) / paste.length;
  for (let k = 0; k < 3; k++) {
    const sh = 1 - k * 0.3;
    for (let i = 0; i < paste.length; i++) {
      const a = paste[i], b = paste[(i + 1) % paste.length];
      const A = [cx + (a.x - cx) * sh, 0, cz + (a.z - cz) * sh], B = [cx + (b.x - cx) * sh, 0, cz + (b.z - cz) * sh];
      A[1] = y(A[0], A[2]) + k * 0.03; B[1] = y(B[0], B[2]) + k * 0.03;
      paint.quad([cx, y(cx, cz) + k * 0.03, cz], A, B, [cx, y(cx, cz) + k * 0.03, cz], ['#ffffff', '#4fc3f7', '#ff5a6e'][k]);
    }
  }
  const tube = { x: -622, z: 4 };
  parts.push(part(new THREE.CylinderGeometry(9, 12, 62, 18), '#ffffff', { p: [tube.x, FLOOR + 9, tube.z], r: [0, 0.5, Math.PI / 2], s: [1, 1, 0.55] }));
  parts.push(part(new THREE.CylinderGeometry(4, 4, 8, 14), '#4fc3f7', { p: [tube.x + 34, FLOOR + 6, tube.z + 4], r: [0, 0.5, Math.PI / 2] }));
  parts.push(part(new THREE.BoxGeometry(24, 2, 18), '#4fc3f7', { p: [tube.x - 32, FLOOR + 8, tube.z - 2], r: [0, 0.5, 0] }));
  // portale di partenza nella vasca: due flaconi giganti e lo striscione a scacchi
  const s0 = track.at(0.5);
  const fr = new THREE.Matrix4().makeRotationY(s0.a).setPosition(s0.x, track.basin.floor, s0.z);
  const gate = [];
  for (const x of [-30, 30]) {
    gate.push(part(new THREE.CylinderGeometry(6, 6, 34, 16), x < 0 ? '#ff6fa8' : '#8fb8ff', { p: [x, 17, 0] }));
    gate.push(part(new THREE.CylinderGeometry(3.5, 5, 6, 14), '#ffffff', { p: [x, 37, 0] }));
  }
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 24; c++) gate.push(part(new THREE.BoxGeometry(2.5, 2.5, 0.8), (r + c) & 1 ? '#241b3d' : '#ffffff', { p: [-28.75 + c * 2.5, 29 + r * 2.5, 0] }));
  }
  const gateGeo = merge(gate);
  gateGeo.applyMatrix4(fr);
  parts.push(gateGeo);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(merge(parts.map((p) => (p.index ? p.toNonIndexed() : p))), toon()));
  g.add(flatMesh(paint, 3));
  return g;
}

/** Arredo: lavandino con lo specchio, portasciugamani, tappetino, bilancia, cesto, carta igienica... */
function furniture(C) {
  const parts = [];
  const add = (geo, col, o) => parts.push(part(geo, col, o));
  const F = FLOOR;
  // mobile del lavandino contro la parete est
  const sink = { x: -292, z: 290 };
  add(new THREE.BoxGeometry(84, 72, 200), C.wood, { p: [sink.x, F + 36, sink.z] });
  for (const dz of [-50, 50]) add(new THREE.BoxGeometry(1, 60, 92), C.woodDark, { p: [sink.x - 42.5, F + 36, sink.z + dz] });
  for (const dz of [-8, 8]) add(new THREE.BoxGeometry(3, 3, 14), C.chrome, { p: [sink.x - 44, F + 54, sink.z + dz] });
  add(new THREE.BoxGeometry(92, 4, 208), '#f4f1ec', { p: [sink.x, F + 74, sink.z] });
  add(new THREE.CylinderGeometry(30, 26, 8, 28), C.ceramic, { p: [sink.x - 4, F + 79, sink.z], s: [1, 1, 1.35] });
  add(new THREE.CylinderGeometry(25, 22, 1, 28), '#dbe8ee', { p: [sink.x - 4, F + 83.2, sink.z], s: [1, 1, 1.35] });
  add(new THREE.CylinderGeometry(2.4, 3, 18, 12), C.chrome, { p: [sink.x + 36, F + 85, sink.z] });
  add(new THREE.CylinderGeometry(1.6, 1.6, 16, 10), C.chrome, { p: [sink.x + 29, F + 93, sink.z], r: [0, 0, Math.PI / 2] });
  add(new THREE.CylinderGeometry(4, 3.4, 12, 14), '#7fd3c6', { p: [sink.x + 34, F + 82, sink.z - 80] });
  add(new THREE.BoxGeometry(1.4, 20, 1.6), '#ff6b6b', { p: [sink.x + 33, F + 92, sink.z - 81], r: [0.2, 0, 0.1] });
  add(new THREE.BoxGeometry(1.4, 20, 1.6), '#5aa7ff', { p: [sink.x + 35, F + 92, sink.z - 79], r: [-0.15, 0, -0.1] });
  add(new THREE.CylinderGeometry(4.5, 4.5, 15, 14), '#ff9fb6', { p: [sink.x + 32, F + 83.5, sink.z + 82] });
  add(new THREE.CylinderGeometry(1, 1, 6, 8), C.chrome, { p: [sink.x + 32, F + 94, sink.z + 82] });
  // specchio
  add(new THREE.BoxGeometry(3, 112, 176), '#ffffff', { p: [ROOM.x1 - 1.5, F + 150, sink.z] });
  add(new THREE.BoxGeometry(1, 104, 168), '#cfe3ee', { p: [ROOM.x1 - 3.2, F + 150, sink.z] });
  add(new THREE.BoxGeometry(1, 70, 10), '#e9f4fa', { p: [ROOM.x1 - 3.8, F + 160, sink.z - 30], r: [0.6, 0, 0] });
  // portasciugamani con un asciugamano rosa sulla parete ovest
  add(new THREE.CylinderGeometry(1.6, 1.6, 170, 10), C.chrome, { p: [ROOM.x0 + 9, F + 120, -40], r: [Math.PI / 2, 0, 0] });
  for (const dz of [-85, 85]) add(new THREE.CylinderGeometry(1.4, 1.4, 9, 8), C.chrome, { p: [ROOM.x0 + 4.5, F + 120, -40 + dz], r: [0, 0, Math.PI / 2] });
  add(new THREE.BoxGeometry(3, 84, 120), C.towelPink, { p: [ROOM.x0 + 9, F + 80, -40] });
  add(new THREE.BoxGeometry(3.2, 6, 120), '#ffffff', { p: [ROOM.x0 + 9, F + 46, -40] });
  // tappetino davanti alla vasca
  add(new THREE.BoxGeometry(110, 1.2, 70), '#8fd6a5', { p: [-690, F + 0.6, 85], r: [0, 0.52, 0] });
  add(new THREE.BoxGeometry(96, 1.4, 4), '#ffffff', { p: [-690, F + 0.8, 85], r: [0, 0.52, 0] });
  // bilancia, cesto della biancheria, pantofole
  add(new THREE.BoxGeometry(44, 6, 44), '#ffffff', { p: [-905, F + 3, -245], r: [0, 0.2, 0] });
  add(new THREE.BoxGeometry(14, 1, 7), '#2b3a48', { p: [-905, F + 6.2, -258], r: [0, 0.2, 0] });
  add(new THREE.CylinderGeometry(32, 28, 76, 22), '#d8b47a', { p: [-955, F + 38, -305] });
  add(new THREE.CylinderGeometry(34, 34, 5, 22), '#c49a5c', { p: [-955, F + 78, -305] });
  for (const [dz, dx] of [[-9, 0], [9, 6]]) {
    add(new THREE.CapsuleGeometry(6, 14, 4, 10), '#a7c7ff', { p: [-972 + dx, F + 3, 330 + dz], r: [Math.PI / 2, 0, 0.1], s: [1, 1, 0.5] });
  }
  // carta igienica e scopino vicino al water
  add(new THREE.BoxGeometry(6, 3, 16), C.chrome, { p: [ROOM.x1 - 3, F + 60, -150] });
  add(new THREE.CylinderGeometry(6.5, 6.5, 12, 20), '#ffffff', { p: [ROOM.x1 - 10, F + 54, -150], r: [Math.PI / 2, 0, 0] });
  add(new THREE.CylinderGeometry(2.2, 2.2, 12.2, 12), '#c9a27a', { p: [ROOM.x1 - 10, F + 54, -150], r: [Math.PI / 2, 0, 0] });
  add(new THREE.CylinderGeometry(9, 8, 30, 18), '#ffffff', { p: [-298, F + 15, -320] });
  add(new THREE.CylinderGeometry(1.4, 1.4, 34, 8), C.chrome, { p: [-298, F + 46, -320] });
  add(new THREE.SphereGeometry(2.8, 10, 8), '#ffffff', { p: [-298, F + 63, -320] });
  // pianta in un angolo
  add(new THREE.CylinderGeometry(20, 15, 36, 18), '#e07a5f', { p: [-282, F + 18, 525] });
  const rng = makeRng(4);
  for (let i = 0; i < 9; i++) add(new THREE.IcosahedronGeometry(13 + rng() * 6, 1), i & 1 ? '#3f9f5a' : '#56b870', { p: [-282 + (rng() - 0.5) * 26, F + 52 + rng() * 34, 525 + (rng() - 0.5) * 26] });
  return new THREE.Mesh(merge(parts), toon());
}

export function buildBathroomView(track) {
  const C = BATH_THEME;
  const group = new THREE.Group();
  const sky = new THREE.Group(); // la stanza è chiusa: il cielo si vede solo dalla finestra
  sky.name = 'sky';
  group.add(sky);
  const axis = pipeAxis(track);
  group.add(room(track, C, axis));
  group.add(roads(track, C, axis));
  group.add(rails(track, C), dropEdges(track));
  const time = { value: 0 };
  group.add(bathtub(track, C, axis, time));
  group.add(toilet(track, C, axis, time));
  group.add(drainPipe(track, C, axis));
  group.add(boostPads(track));
  group.add(structures(track, C));
  group.add(furniture(C));
  // il sole, le paperelle, il gatto, le bolle...
  const life = bathLife(track, C, { time, ROOM });
  group.add(...life.children);
  group.userData.update = life.userData.update;
  return group;
}
