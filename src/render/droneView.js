import * as THREE from 'three';
import { RESCUE } from '../sim/config.js';
import { merge, part, toon } from './geo.js';

// Il drone che ripesca chi cade: scende dall'alto, aggancia il kart, lo riporta in pista e se ne va.
// Dove sta il kart lo decide la simulazione (`flight.kind === 'drone'`): qui si disegna solo chi lo porta.

const HANG = 2.75;  // quanto sta sopra il kart
const LEAVE = 1.1;  // secondi per sparire dopo averlo posato
const ROTORS = [[1.25, 0.95], [-1.25, 0.95], [1.25, -0.95], [-1.25, -0.95]];
const HOOKS = [[0.62, 0.75], [-0.62, 0.75], [0.62, -0.75], [-0.62, -0.75]];
const INK = '#241b3d', CREAM = '#fff3d6', YELLOW = '#ffd21f', ORANGE = '#ff7a1f';

const ease = (t) => { const u = THREE.MathUtils.clamp(t, 0, 1); return u * u * (3 - 2 * u); };

function bodyGeo() {
  const parts = [
    part(new THREE.SphereGeometry(0.82, 20, 14), CREAM, { s: [1.05, 0.62, 1] }),
    part(new THREE.CylinderGeometry(0.87, 0.87, 0.16, 24), YELLOW, { p: [0, -0.06, 0], s: [1.03, 1, 0.98] }),
    part(new THREE.CylinderGeometry(0.5, 0.62, 0.26, 18), INK, { p: [0, -0.5, 0] }), // verricello
    part(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8), INK, { p: [0, 0.66, 0] }),
    part(new THREE.SphereGeometry(0.62, 18, 10), INK, { p: [0, 0.06, -0.38], s: [1, 0.56, 0.86] }), // visiera, verso chi guida
  ];
  for (const [x, z] of ROTORS) {
    const len = Math.hypot(x, z), a = Math.atan2(x, z);
    parts.push(part(new THREE.BoxGeometry(0.17, 0.13, len), ORANGE, { p: [x / 2, 0.1, z / 2], r: [0, a, 0] }));
    parts.push(part(new THREE.CylinderGeometry(0.15, 0.18, 0.3, 12), INK, { p: [x, 0.16, z] }));
    parts.push(part(new THREE.TorusGeometry(0.68, 0.06, 8, 28), YELLOW, { p: [x, 0.3, z], r: [Math.PI / 2, 0, 0] }));
  }
  return merge(parts);
}

export class DroneView {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.visible = false;
    this.t = 0;
    this.leave = LEAVE;
    this.last = new THREE.Vector3();
    this.lean = new THREE.Vector2();
    const mat = toon();
    this.body = new THREE.Group(); // si inclina da solo: i cavi restano tesi verso il kart
    this.root.add(this.body);
    this.body.add(new THREE.Mesh(bodyGeo(), mat));
    const blade = merge([0, Math.PI / 2].map((r) => part(new THREE.BoxGeometry(1.2, 0.03, 0.14), INK, { r: [0, r, 0] })));
    this.rotors = ROTORS.map(([x, z]) => {
      const m = new THREE.Mesh(blade, mat);
      m.position.set(x, 0.33, z);
      this.body.add(m);
      return m;
    });
    // occhi luminosi che ogni tanto sbattono, e la spia in cima
    const glow = new THREE.MeshBasicMaterial({ color: '#7df3ff' });
    const eye = new THREE.SphereGeometry(0.13, 12, 10);
    this.eyes = [-0.2, 0.2].map((x) => {
      const m = new THREE.Mesh(eye, glow);
      m.position.set(x, 0.12, -0.88);
      this.body.add(m);
      return m;
    });
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff4d5e' }));
    this.lamp.position.y = 0.9;
    this.body.add(this.lamp);
    // cavi: lunghi 1 e scalati, dal verricello ai quattro angoli del kart
    const cable = part(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), INK, { p: [0, -0.5, 0] });
    const hook = part(new THREE.SphereGeometry(0.11, 10, 8), ORANGE);
    this.cables = HOOKS.map(([x, z]) => {
      const line = new THREE.Mesh(cable, mat), end = new THREE.Mesh(hook, mat);
      this.root.add(line, end);
      return { line, end, x, z };
    });
    scene.add(this.root);
  }

  /** `out`: quanto sono svolti i cavi, da 0 (raccolti) a 1 (agganciati al kart). */
  setCables(out) {
    const from = new THREE.Vector3(0, -0.6, 0), to = new THREE.Vector3(), dir = new THREE.Vector3();
    for (const c of this.cables) {
      to.set(c.x * (0.35 + 0.65 * out), -0.7 - (HANG - 1.25) * out, c.z * (0.35 + 0.65 * out));
      dir.subVectors(to, from);
      c.line.position.copy(from);
      c.line.scale.set(1, dir.length(), 1);
      c.line.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
      c.end.position.copy(to);
    }
  }

  update(k, pose, dt) {
    const f = k.flight?.kind === 'drone' ? k.flight : null;
    if (f) this.leave = 0;
    else if (this.leave < LEAVE) this.leave = Math.min(LEAVE, this.leave + dt);
    this.root.visible = this.leave < LEAVE;
    if (!this.root.visible) return;
    this.t += dt;
    const { root } = this;
    if (f) {
      // arriva in picchiata dall'alto e di lato, poi sta fermo sopra il kart
      const far = 1 - ease(f.t / RESCUE.grab);
      const side = far * 9, up = HANG + far * 15 + Math.sin(this.t * 5) * 0.06;
      const x = pose.x + Math.cos(pose.h) * side, z = pose.z - Math.sin(pose.h) * side;
      if (dt > 0) {
        const vx = (pose.x - this.last.x) / dt, vz = (pose.z - this.last.z) / dt;
        const jump = Math.hypot(vx, vz) > 90 ? 0 : 1; // la prima volta arriva da un altro punto della pista
        const sin = Math.sin(pose.h), cos = Math.cos(pose.h);
        const want = new THREE.Vector2((vx * sin + vz * cos) * 0.012 * jump, (vx * cos - vz * sin) * 0.012 * jump).clampScalar(-0.3, 0.3);
        this.lean.lerp(want, 1 - Math.exp(-7 * dt));
      }
      this.last.set(pose.x, pose.y, pose.z);
      root.position.set(x, pose.y + up, z);
      root.rotation.set(0, pose.h, 0);
      this.body.rotation.set(this.lean.x, 0, -this.lean.y);
      this.setCables(ease((f.t - RESCUE.grab * 0.55) / 0.3));
    } else {
      const u = this.leave / LEAVE;
      root.position.set(this.last.x, this.last.y + HANG + u * u * 22, this.last.z);
      this.setCables(1 - ease(u * 3));
    }
    for (const [i, r] of this.rotors.entries()) r.rotation.y = this.t * (i % 2 ? 41 : -41);
    const blink = this.t % 1.7 < 0.1 ? 0.12 : 1;
    for (const e of this.eyes) e.scale.set(1, blink, 0.6);
    this.lamp.visible = this.t % 0.4 < 0.24;
  }
}
