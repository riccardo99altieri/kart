import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { FlatPaint, merge, part, toon } from './geo.js';

const C = {
  ground: '#39b54a', groundB: '#33a843',
  grass: '#7ed348', grassB: '#72c93d',
  road: '#6b6486', roadB: '#645d7f',
  line: '#fff3d6', kerbA: '#ff3d55', kerbB: '#fff3d6',
  dirt: '#c8813a', dirtB: '#bb7431',
  wallA: '#ff5a4e', wallB: '#fff3d6', wallTop: '#241b3d', wallBack: '#7460c4',
};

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

const flatMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });

export function buildTrackView(track) {
  const group = new THREE.Group();
  const { grid } = track;

  // --- terreno: strati complanari dipinti in ordine, quindi niente sfarfallio ---
  const layer = (paint, order) => {
    const m = new THREE.Mesh(paint.geometry(), flatMat());
    m.renderOrder = order;
    m.frustumCulled = false;
    group.add(m);
  };

  const ground = new FlatPaint();
  const T = 24;
  for (let x = grid.x0 - 260; x < grid.x0 + grid.w + 260; x += T) {
    for (let z = grid.z0 - 260; z < grid.z0 + grid.h + 260; z += T) {
      const odd = (Math.round((x - grid.x0) / T) + Math.round((z - grid.z0) / T)) & 1;
      ground.quad([x, 0, z], [x, 0, z + T], [x + T, 0, z + T], [x + T, 0, z], odd ? C.ground : C.groundB);
    }
  }
  layer(ground, -20);

  const strip = (paint, p, q, l0, l1, color) => {
    const v = (o, l) => [o.x - Math.cos(o.a) * l, 0, o.z + Math.sin(o.a) * l];
    paint.quad(v(p, l0), v(q, l0), v(q, l1), v(p, l1), color);
  };
  const { pts, n, road, wall } = track;
  const grass = new FlatPaint(), dirt = new FlatPaint(), tar = new FlatPaint();
  for (const a of track.def.areas ?? []) {
    const p = { ...a.a, a: Math.atan2(a.b.x - a.a.x, a.b.z - a.a.z) };
    strip(grass, { ...p, z: p.z - a.half }, { ...a.b, z: a.b.z + a.half, a: p.a }, -a.half - 1, a.half + 1, C.grass);
  }
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    strip(grass, p, q, -wall - 0.6, wall + 0.6, (i >> 2) & 1 ? C.grass : C.grassB);
    strip(tar, p, q, -road, road, (i >> 2) & 1 ? C.road : C.roadB);
    const bend = p.k !== 0;
    const edge = bend ? ((i >> 0) & 1 ? C.kerbA : C.kerbB) : C.line;
    const wide = bend ? 0.9 : 0.35;
    strip(tar, p, q, -road, -road + wide, edge);
    strip(tar, p, q, road - wide, road, edge);
    if (i % 5 < 2) strip(tar, p, q, -0.16, 0.16, C.line);
  }
  if (track.cut) {
    const c = track.cut.pts;
    for (let i = 0; i + 1 < c.length; i++) strip(dirt, c[i], c[i + 1], -track.cutHalf - 0.5, track.cutHalf + 0.5, (i >> 1) & 1 ? C.dirt : C.dirtB);
  }
  // traguardo a scacchi
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 16; c++) {
      const p = track.at(r * 1 - 1.5), q = track.at(r * 1 - 0.5);
      strip(tar, p, q, -road + c, -road + c + 1, (r + c) & 1 ? C.wallTop : C.line);
    }
  }
  layer(grass, -19);
  layer(dirt, -18);
  layer(tar, -17);

  // --- muri ---
  const walls = new FlatPaint();
  const H = 1.5, W = 0.7;
  for (const loop of wallLoops(track)) {
    const m = loop.length;
    const nrm = loop.map((p) => { const k = track.wallNormal(p[0], p[1]); return [p[0] - k.x * W, p[1] - k.z * W]; });
    let run = 0;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const a = loop[i], b = loop[j], c = nrm[j], d = nrm[i];
      run += Math.hypot(b[0] - a[0], b[1] - a[1]);
      const col = Math.floor(run / 5) & 1 ? C.wallA : C.wallB;
      walls.quad([a[0], 0, a[1]], [a[0], H, a[1]], [b[0], H, b[1]], [b[0], 0, b[1]], col);
      walls.quad([a[0], H, a[1]], [d[0], H, d[1]], [c[0], H, c[1]], [b[0], H, b[1]], C.wallBack);
      walls.quad([d[0], H, d[1]], [d[0], 0, d[1]], [c[0], 0, c[1]], [c[0], H, c[1]], C.wallBack);
    }
  }
  const wallMesh = new THREE.Mesh(walls.geometry(true), toon({ side: THREE.DoubleSide }));
  group.add(wallMesh);

  // --- barriere basse: si saltano con le molle ---
  const solid = [];
  for (const b of track.barriers) {
    const len = Math.hypot(b.b.x - b.a.x, b.b.z - b.a.z);
    const a = Math.atan2(b.b.x - b.a.x, b.b.z - b.a.z);
    const count = Math.round(len / 2.4);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      solid.push(part(new THREE.BoxGeometry(b.r * 2, b.h, len / count - 0.06), i & 1 ? '#ffd21f' : C.wallTop, {
        p: [b.a.x + (b.b.x - b.a.x) * t, b.h / 2, b.a.z + (b.b.z - b.a.z) * t], r: [0, a, 0],
      }));
    }
  }

  // --- arco del traguardo ---
  const s0 = track.at(0);
  const frame = new THREE.Matrix4().makeRotationY(s0.a).setPosition(s0.x, 0, s0.z);
  const gate = [];
  for (const x of [-(wall + 0.5), wall + 0.5]) gate.push(part(new THREE.BoxGeometry(1.2, 9, 1.2), '#ff3d55', { p: [x, 4.5, 0] }));
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 26; c++) gate.push(part(new THREE.BoxGeometry(1, 1, 0.8), (r + c) & 1 ? C.wallTop : C.line, { p: [c - 12.5, 8 + r, 0] }));
  }
  solid.push(...gate.map((g) => g.applyMatrix4(frame)));

  // --- frecce all'imbocco della scorciatoia ---
  if (track.cut) {
    const c = track.cutAt(0.16);
    const lead = new THREE.Matrix4().makeRotationY(c.a).setPosition(c.x, 0, c.z);
    for (const x of [-(track.cutHalf + 1.4), track.cutHalf + 1.4]) {
      const g = [
        part(new THREE.BoxGeometry(0.24, 3, 0.24), '#7a4a1e', { p: [x, 1.5, 0] }),
        part(new THREE.BoxGeometry(2.4, 1.5, 0.2), '#ffd21f', { p: [x, 3.3, 0] }),
        part(new THREE.ConeGeometry(0.5, 0.8, 3), C.wallTop, { p: [x, 3.3, -0.14], s: [1, 1, 0.2] }),
      ];
      solid.push(...g.map((q) => q.applyMatrix4(lead)));
    }
  }
  group.add(new THREE.Mesh(merge(solid), toon()));

  group.add(scenery(track));
  group.add(sky());
  return group;
}

/** Alberi e massi fuori dai muri: servono a sentire la velocità. */
function scenery(track) {
  const { grid } = track;
  const rng = makeRng(77);
  const tree = merge([
    part(new THREE.CylinderGeometry(0.3, 0.42, 1.8, 6), '#7a4a1e', { p: [0, 0.9, 0] }),
    part(new THREE.ConeGeometry(2, 3, 7), '#1f9d63', { p: [0, 3, 0] }),
    part(new THREE.ConeGeometry(1.5, 2.6, 7), '#28b873', { p: [0, 4.7, 0] }),
  ]);
  const rock = merge([
    part(new THREE.IcosahedronGeometry(1.4, 0), '#a59bc7', { p: [0, 0.7, 0], s: [1, 0.8, 1.1] }),
    part(new THREE.IcosahedronGeometry(0.8, 0), '#8f84b5', { p: [1.3, 0.3, 0.5] }),
  ]);
  const spots = { tree: [], rock: [] };
  for (let tries = 0; tries < 2600 && spots.tree.length < 190; tries++) {
    const x = grid.x0 - 30 + rng() * (grid.w + 60), z = grid.z0 - 30 + rng() * (grid.h + 60);
    const inside = x > grid.x0 && x < grid.x0 + grid.w && z > grid.z0 && z < grid.z0 + grid.h;
    if (inside && track.wallDist(x, z) < 4.5) continue;
    spots[rng() < 0.82 ? 'tree' : 'rock'].push([x, z, 0.8 + rng() * 0.9, rng() * 6.3]);
  }
  const g = new THREE.Group();
  const mat = toon({ flatShading: true });
  for (const [key, geo] of [['tree', tree], ['rock', rock]]) {
    const mesh = new THREE.InstancedMesh(geo, mat, spots[key].length);
    const m = new THREE.Matrix4();
    spots[key].forEach(([x, z, s, a], i) => mesh.setMatrixAt(i, m.makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z)));
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  return g;
}

export const SKY = { top: '#1487e8', low: '#a6ecff' };

function sky() {
  const geo = new THREE.SphereGeometry(480, 20, 12);
  const top = new THREE.Color(SKY.top), low = new THREE.Color(SKY.low);
  const c = new THREE.Color();
  const p = geo.attributes.position;
  const col = [];
  for (let i = 0; i < p.count; i++) {
    c.lerpColors(low, top, Math.min(1, Math.max(0, p.getY(i) / 260)));
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false }));
  m.renderOrder = -30;
  m.frustumCulled = false;
  m.name = 'sky';
  return m;
}
