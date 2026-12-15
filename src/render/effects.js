import * as THREE from 'three';
import { merge, part, toon } from './geo.js';

const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const C = new THREE.Color();

/** Particelle in un'unica mesh istanziata: una sola chiamata di disegno per tipo. */
class Particles {
  constructor(scene, geo, material, max) {
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.items = Array.from({ length: max }, () => ({ t: 0, life: 0 }));
    this.next = 0;
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, C.set('#fff'));
    }
    scene.add(this.mesh);
  }
  add(x, y, z, { vx = 0, vy = 0, vz = 0, size = 0.3, grow = 0, life = 0.5, color = '#fff', g = 0, floor = 0.05 }) {
    const i = this.next;
    this.next = (i + 1) % this.items.length;
    Object.assign(this.items[i], { x, y, z, vx, vy, vz, size, grow, life, t: 0, g, floor, live: true });
    this.mesh.setColorAt(i, C.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    this.items.forEach((p, i) => {
      if (!p.live) return;
      p.t += dt;
      if (p.t >= p.life) {
        p.live = false;
        this.mesh.setMatrixAt(i, hidden);
        return;
      }
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y = Math.max(p.floor, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const u = p.t / p.life;
      const s = (p.size + p.grow * u) * (1 - u * u);
      this.mesh.setMatrixAt(i, M.makeScale(s, s, s).setPosition(p.x, p.y, p.z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export const LASER_COLOR = { green: '#2dff6a', red: '#ff2d4a', blue: '#2f8bff' };

export class Effects {
  constructor(scene, track) {
    this.group = new THREE.Group();
    scene.add(this.group);
    const g = this.group;
    this.smoke = new Particles(g, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false }), 220);
    this.sparks = new Particles(g, new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), 320);

    // sgommate: rettangoli scuri a terra, riusati a rotazione
    const mark = new THREE.PlaneGeometry(0.26, 1).rotateX(-Math.PI / 2);
    this.skids = new THREE.InstancedMesh(mark, new THREE.MeshBasicMaterial({ color: '#2a2140', transparent: true, opacity: 0.42, depthWrite: false }), 700);
    this.skids.frustumCulled = false;
    this.skids.renderOrder = -10;
    for (let i = 0; i < 700; i++) this.skids.setMatrixAt(i, hidden);
    this.skidNext = 0;
    this.skidLast = new Map();
    g.add(this.skids);

    // blocchi strumento
    const n = track.boxes.length;
    const q = merge([
      part(new THREE.TorusGeometry(0.28, 0.1, 6, 12, Math.PI * 1.35), '#fff', { p: [0, 0.22, 0], r: [0, 0, -0.6] }),
      part(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 8), '#fff', { p: [0, -0.16, 0] }),
      part(new THREE.SphereGeometry(0.12, 8, 6), '#fff', { p: [0, -0.46, 0] }),
    ]);
    this.boxGlass = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshToonMaterial({ color: '#ffb400', transparent: true, opacity: 0.6, depthWrite: false }), n);
    this.boxMark = new THREE.InstancedMesh(q, new THREE.MeshBasicMaterial({ vertexColors: true }), n);
    for (const m of [this.boxGlass, this.boxMark]) { m.frustumCulled = false; g.add(m); }

    this.oils = new Map();
    this.lasers = new Map();
    this.obstacles = new Map();
    this.enemies = new Map();
    this.rings = [];
    this.oilGeo = this.makeOil();
    this.beamGeo = new THREE.CapsuleGeometry(0.2, 2.2, 4, 8).rotateX(Math.PI / 2);
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
    this.obstacleGeo = this.makeObstacle();
    this.obstacleGemGeo = new THREE.OctahedronGeometry(0.85, 0);
    this.t = 0;
  }

  makeObstacle() {
    return merge([
      part(new THREE.CylinderGeometry(1.5, 1.85, 0.55, 8), '#ffd21f', { p: [0, 0.28, 0] }),
      part(new THREE.CylinderGeometry(1.05, 1.35, 2.2, 8), '#432f82', { p: [0, 1.55, 0] }),
      part(new THREE.TorusGeometry(1.22, 0.16, 6, 12), '#ffd21f', { p: [0, 1.35, 0], r: [Math.PI / 2, 0, 0] }),
      part(new THREE.TorusGeometry(1.08, 0.16, 6, 12), '#ffd21f', { p: [0, 2.2, 0], r: [Math.PI / 2, 0, 0] }),
      part(new THREE.CylinderGeometry(1.3, 1.05, 0.4, 8), '#ffd21f', { p: [0, 2.75, 0] }),
    ]);
  }

  makePiranha(e) {
    const grp = new THREE.Group();
    const mat = toon();
    const pot = new THREE.Mesh(merge([
      part(new THREE.CylinderGeometry(1.5, 1.15, 1.9, 10), '#ffd21f', { p: [0, 0.95, 0] }),
      part(new THREE.CylinderGeometry(1.75, 1.75, 0.45, 10), '#ff8a1f', { p: [0, 1.95, 0] }),
      part(new THREE.CylinderGeometry(1.35, 1.35, 0.15, 10), '#241b3d', { p: [0, 2.15, 0] }),
    ]), mat);
    pot.position.set(e.anchor.x, e.anchor.y, e.anchor.z);
    grp.add(pot);

    const stem = new THREE.Mesh(
      part(new THREE.CylinderGeometry(0.32, 0.36, 1, 8), '#2cd16b', { p: [0, 0.5, 0] }),
      mat,
    );
    grp.add(stem);

    const head = new THREE.Group();
    const upperGeo = merge([
      part(new THREE.SphereGeometry(1.45, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54), '#ff2d6a'),
      part(new THREE.SphereGeometry(0.35, 6, 6), '#ffd21f', { p: [0.85, 0.9, 0.4] }),
      part(new THREE.SphereGeometry(0.35, 6, 6), '#ffd21f', { p: [-0.85, 0.9, 0.4] }),
      part(new THREE.SphereGeometry(0.38, 6, 6), '#ffd21f', { p: [0, 1.25, -0.45] }),
      part(new THREE.ConeGeometry(0.22, 0.5, 5), '#ffffff', { p: [0.65, -0.15, 1.15], r: [Math.PI, 0, 0] }),
      part(new THREE.ConeGeometry(0.22, 0.5, 5), '#ffffff', { p: [-0.65, -0.15, 1.15], r: [Math.PI, 0, 0] }),
      part(new THREE.ConeGeometry(0.22, 0.5, 5), '#ffffff', { p: [0, -0.15, 1.32], r: [Math.PI, 0, 0] }),
    ]);
    const lowerGeo = merge([
      part(new THREE.SphereGeometry(1.38, 12, 8, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52), '#ff2d6a'),
      part(new THREE.TorusGeometry(1.38, 0.18, 6, 16), '#fff3d6', { p: [0, 0.04, 0], r: [Math.PI / 2, 0, 0] }),
      part(new THREE.ConeGeometry(0.2, 0.45, 5), '#ffffff', { p: [0.42, 0.18, 1.12] }),
      part(new THREE.ConeGeometry(0.2, 0.45, 5), '#ffffff', { p: [-0.42, 0.18, 1.12] }),
    ]);
    const upper = new THREE.Mesh(upperGeo, mat);
    const lower = new THREE.Mesh(lowerGeo, mat);
    head.add(upper, lower);
    grp.add(head);
    grp.userData = { kind: 'piranha', pot, stem, head, upper, lower };
    return grp;
  }

  makePatrol(e) {
    const slow = e.style === 'slow';
    const shellCol = slow ? '#27c6f5' : '#ff4d6d';
    const trimCol = slow ? '#8a4fff' : '#ffd21f';
    const legCol = slow ? '#5ee8ff' : '#ff8a1f';
    const mat = toon();
    const grp = new THREE.Group();
    const body = new THREE.Mesh(merge([
      part(new THREE.SphereGeometry(1.85, 12, 8), shellCol, { p: [0, 1.35, 0], s: [1.18, 0.68, 1.0] }),
      part(new THREE.TorusGeometry(1.75, 0.24, 6, 14), trimCol, { p: [0, 1.15, 0], r: [Math.PI / 2, 0, 0], s: [1.15, 0.96, 1] }),
      part(new THREE.CylinderGeometry(0.14, 0.16, 0.7, 6), '#fff3d6', { p: [-0.7, 2.25, 0.85] }),
      part(new THREE.CylinderGeometry(0.14, 0.16, 0.7, 6), '#fff3d6', { p: [0.7, 2.25, 0.85] }),
      part(new THREE.SphereGeometry(0.32, 8, 6), '#ffd21f', { p: [-0.7, 2.65, 0.85] }),
      part(new THREE.SphereGeometry(0.32, 8, 6), '#ffd21f', { p: [0.7, 2.65, 0.85] }),
      part(new THREE.SphereGeometry(0.16, 6, 6), '#241b3d', { p: [-0.7, 2.68, 1.12] }),
      part(new THREE.SphereGeometry(0.16, 6, 6), '#241b3d', { p: [0.7, 2.68, 1.12] }),
      // chele anteriori
      part(new THREE.SphereGeometry(0.58, 8, 6), trimCol, { p: [-1.75, 1.25, 1.45], s: [0.85, 0.65, 1.25] }),
      part(new THREE.SphereGeometry(0.58, 8, 6), trimCol, { p: [1.75, 1.25, 1.45], s: [0.85, 0.65, 1.25] }),
    ]), mat);
    grp.add(body);

    const legs = [];
    const legGeo = part(new THREE.BoxGeometry(1.1, 0.28, 0.34), legCol, { p: [0.55, 0, 0] });
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const l = new THREE.Mesh(legGeo, mat);
        l.position.set(side * 1.45, 0.65, (k - 1) * 0.85);
        l.rotation.y = side > 0 ? 0 : Math.PI;
        grp.add(l);
        legs.push({ mesh: l, side, idx: k });
      }
    }
    grp.userData = { kind: 'patrol', body, legs };
    return grp;
  }

  makeOil() {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = 1.55 + 0.28 * Math.sin(a * 3 + 0.6) + 0.16 * Math.sin(a * 5);
      shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    const flat = (geo, color, y) => part(geo, color, { r: [-Math.PI / 2, 0, 0], p: [0, y, 0] });
    return merge([
      flat(new THREE.ShapeGeometry(shape, 1), '#160f2b', 0.05),
      part(new THREE.CircleGeometry(0.5, 14), '#4b2f8f', { r: [-Math.PI / 2, 0, 0], p: [-0.5, 0.07, -0.4], s: [1.3, 0.6, 1] }),
      part(new THREE.CircleGeometry(0.3, 12), '#19b5c9', { r: [-Math.PI / 2, 0, 0], p: [-0.42, 0.09, -0.42], s: [1.3, 0.5, 1] }),
    ]);
  }

  skid(key, x, y, z) {
    const last = this.skidLast.get(key);
    if (last && Math.hypot(last[0] - x, last[1] - z) < 0.7) return;
    this.skidLast.set(key, [x, z, y]);
    if (!last || Math.hypot(last[0] - x, last[1] - z) > 3) return;
    const d = Math.hypot(last[0] - x, last[1] - z);
    Q.setFromAxisAngle(UP, Math.atan2(x - last[0], z - last[1]));
    M.compose(V.set((x + last[0]) / 2, (y + last[2]) / 2 + 0.02, (z + last[1]) / 2), Q, S.set(1, 1, d * 1.05));
    this.skids.setMatrixAt(this.skidNext, M);
    this.skids.instanceMatrix.needsUpdate = true;
    this.skidNext = (this.skidNext + 1) % 700;
  }

  endSkid(key) {
    this.skidLast.delete(key);
  }

  ring(x, z, radius, color, y = 0.15) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    this.group.add(m);
    this.rings.push({ m, t: 0, radius });
  }

  /** `k`: kart da cui nascono le scintille; ne ereditano la corsa, così non finiscono in faccia alla telecamera. */
  explode(x, y, z, color, n = 22, power = 9, k = null) {
    const cx = k ? Math.sin(k.mh) * k.v * 0.85 : 0, cz = k ? Math.cos(k.mh) * k.v * 0.85 : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, u = 0.3 + Math.random() * 0.7;
      this.sparks.add(x, y + 0.4, z, {
        floor: Math.min(y, 0.05),
        vx: cx + Math.cos(a) * power * u, vz: cz + Math.sin(a) * power * u, vy: 3 + Math.random() * power * 0.8,
        g: 22, size: 0.08 + Math.random() * 0.12, life: 0.4 + Math.random() * 0.4, color: i % 3 ? color : '#ffffff',
      });
    }
  }

  puff(x, y, z, n, color = '#fff', spread = 2) {
    for (let i = 0; i < n; i++) {
      this.smoke.add(x, y, z, {
        floor: Math.min(y, 0.05),
        vx: (Math.random() - 0.5) * spread, vz: (Math.random() - 0.5) * spread, vy: 0.6 + Math.random() * 1.4,
        size: 0.12 + Math.random() * 0.1, grow: 0.34, life: 0.25 + Math.random() * 0.25, color,
      });
    }
  }

  update(race, dt, poseOf) {
    this.t += dt;
    const t = this.t;

    race.boxes.forEach((b, i) => {
      // ricompare crescendo, sparisce di colpo quando viene preso
      const s = b.cool > 0 ? Math.max(0, 1 - b.cool * 3) : 1;
      Q.setFromEuler(new THREE.Euler(0.35, t * 1.5 + i, 0.2));
      this.boxGlass.setMatrixAt(i, M.compose(V.set(b.x, (b.y ?? 0) + 1.3 + Math.sin(t * 2.4 + i) * 0.14, b.z), Q, S.setScalar(s)));
      Q.setFromAxisAngle(UP, t * 1.5 + i);
      this.boxMark.setMatrixAt(i, M.compose(V, Q, S.setScalar(s * 1.1)));
    });
    this.boxGlass.instanceMatrix.needsUpdate = this.boxMark.instanceMatrix.needsUpdate = true;

    this.sync(this.oils, race.oils, () => new THREE.Mesh(this.oilGeo, this.oilMat ??= new THREE.MeshBasicMaterial({ vertexColors: true })), (m, o) => {
      m.position.set(o.x, o.y ?? 0, o.z);
      m.rotation.y = o.id;
      m.scale.setScalar(Math.min(1, 0.3 + o.t * 4));
    });

    this.sync(this.lasers, race.lasers, (l) => {
      const color = LASER_COLOR[l.type];
      const grp = new THREE.Group();
      const halo = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.scale.set(2.1, 2.1, 1.5);
      const solid = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color }));
      const core = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      core.scale.set(0.55, 0.55, 1.02);
      core.position.y = 0.12;
      grp.add(halo, solid, core);
      return grp;
    }, (m, l) => {
      const p = poseOf(l);
      m.position.set(p.x, p.y + 0.15, p.z);
      m.rotation.set(l.dive ? 0.9 : 0, l.a, 0, 'YXZ');
      if (Math.random() < 0.7) this.sparks.add(p.x, p.y + 0.1, p.z, { size: 0.16, life: 0.3, color: LASER_COLOR[l.type], vy: Math.random() });
    });

    this.sync(this.obstacles, race.obstacles ?? [], () => {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(this.obstacleGeo, toon());
      const gem = new THREE.Mesh(this.obstacleGemGeo, new THREE.MeshBasicMaterial({ color: '#ff48d0' }));
      gem.position.y = 3.75;
      grp.add(base, gem);
      grp.userData = { gem };
      return grp;
    }, (m, o) => {
      m.position.set(o.x, o.y, o.z);
      const s = o.broken > 0 ? Math.max(0, 1 - o.broken * 2) : 1;
      m.scale.setScalar(s);
      m.userData.gem.rotation.y = t * 2.2 + o.id;
    });

    this.sync(this.enemies, race.enemies ?? [], (e) => (
      e.kind === 'piranha' ? this.makePiranha(e) : this.makePatrol(e)
    ), (m, e) => {
      if (e.kind === 'piranha') {
        const { stem, head, upper, lower } = m.userData;
        const bx = e.anchor.x, by = e.anchor.y + 1.8, bz = e.anchor.z;
        const hx = e.x, hy = e.y + 2.2, hz = e.z;
        const dx = hx - bx, dy = hy - by, dz = hz - bz;
        const len = Math.max(0.4, Math.hypot(dx, dy, dz));
        stem.position.set(bx, by, bz);
        stem.scale.set(1, len, 1);
        stem.quaternion.setFromUnitVectors(UP, V.set(dx, dy, dz).normalize());
        head.position.set(hx, hy, hz);
        head.rotation.y = e.a;
        head.scale.setScalar(e.stun > 0 ? 0.45 : 1);
        const jaw = e.chomp * 0.68;
        upper.rotation.x = -jaw;
        lower.rotation.x = jaw;
      } else {
        m.position.set(e.x, e.y, e.z);
        m.rotation.y = e.stun > 0 ? t * 10 : e.a;
        m.scale.set(1, e.stun > 0 ? 0.35 : 1, 1);
        for (const l of m.userData.legs) {
          l.mesh.rotation.z = Math.sin(e.walkT * 4 + l.idx * 2.1 + (l.side > 0 ? 0 : Math.PI)) * 0.35 - 0.3;
        }
      }
    });

    this.rings = this.rings.filter((r) => {
      r.t += dt;
      const u = r.t / 0.45;
      if (u >= 1) {
        r.m.removeFromParent();
        r.m.material.dispose();
        return false;
      }
      r.m.scale.setScalar(r.radius * (0.2 + 0.8 * Math.sqrt(u)));
      r.m.material.opacity = 1 - u;
      return true;
    });

    this.smoke.update(dt);
    this.sparks.update(dt);
  }

  /** Tiene allineate le mesh agli oggetti della simulazione, per id. */
  sync(map, list, make, place) {
    const alive = new Set();
    for (const o of list) {
      alive.add(o.id);
      let m = map.get(o.id);
      if (!m) {
        m = make(o);
        map.set(o.id, m);
        this.group.add(m);
      }
      place(m, o);
    }
    for (const [id, m] of map) {
      if (alive.has(id)) continue;
      m.removeFromParent();
      map.delete(id);
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
}

export { toon };
