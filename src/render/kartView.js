import * as THREE from 'three';
import { HIT } from '../sim/config.js';
import { buildLook } from '../sim/stats.js';
import { loft, merge, part, toon } from './geo.js';

const INK = '#241b3d';
const CREAM = '#fff3d6';
const STEEL = '#b9c2d6';
const AXLE_F = 0.76;
const AXLE_R = -0.7;
const WHEEL = 0.3;

export const FLAME = ['#ffffff', '#2fb4ff', '#ffc31f', '#b23cff']; // livelli della derapata

/** Skin "Basico". Le prossime skin saranno altre funzioni con la stessa firma. */
function basicBody(look, color) {
  const nw = look.noseWidth;
  const nl = look.noseLength;
  const body = new THREE.Color(color);
  const dark = body.clone().multiplyScalar(0.62);
  const half = 0.46;
  const nose = 1.22 * nl;
  const hull = loft([
    { z: -0.98, w: 0.32, y0: 0.2, y1: 0.46 },
    { z: -0.78, w: 0.42, y0: 0.12, y1: 0.56 },
    { z: -0.38, w: half, y0: 0.1, y1: 0.5 },
    { z: -0.3, w: half, y0: 0.1, y1: 0.36 },
    { z: 0.22, w: half * (0.4 + 0.6 * nw), y0: 0.1, y1: 0.36 },
    { z: 0.34, w: 0.43 * nw, y0: 0.1, y1: 0.52 },
    { z: 0.72 * nl, w: 0.38 * nw, y0: 0.12, y1: 0.44 },
    { z: nose, w: 0.28 * nw, y0: 0.16, y1: 0.3 },
  ]);
  const pod = (sx) => part(loft([
    { z: -0.32, w: 0.12, y0: 0.13, y1: 0.34 },
    { z: 0.1, w: 0.13, y0: 0.12, y1: 0.36 },
    { z: 0.4, w: 0.06, y0: 0.15, y1: 0.28 },
  ]), dark, { p: [sx * 0.55, 0, 0] });
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8);
  const parts = [
    part(hull, body),
    pod(1), pod(-1),
    // striscia chiara sul muso
    part(loft([
      { z: 0.36, w: 0.11, y0: 0.5, y1: 0.545 },
      { z: 0.72 * nl, w: 0.1, y0: 0.42, y1: 0.465 },
      { z: nose - 0.02, w: 0.07, y0: 0.28, y1: 0.325 },
    ]), CREAM),
    // paraurti: si stringe col muso
    part(new THREE.CapsuleGeometry(0.06, 0.62 * nw + 0.06, 3, 8), INK, { p: [0, 0.2, nose + 0.05], r: [0, 0, Math.PI / 2] }),
    part(new THREE.CapsuleGeometry(0.055, 0.66, 3, 8), INK, { p: [0, 0.26, -1.06], r: [0, 0, Math.PI / 2] }),
    // motore e scarichi
    part(new THREE.BoxGeometry(0.46, 0.24, 0.3), STEEL, { p: [0, 0.64, -0.74] }),
    part(new THREE.BoxGeometry(0.5, 0.07, 0.34), INK, { p: [0, 0.79, -0.74] }),
    ...[-0.24, 0.24].map((x) => part(tube, STEEL, { p: [x, 0.46, -1.06], r: [Math.PI / 2 - 0.15, 0, 0], s: [0.085, 0.3, 0.085] })),
    ...[-0.24, 0.24].map((x) => part(tube, INK, { p: [x, 0.437, -1.2], r: [Math.PI / 2 - 0.15, 0, 0], s: [0.062, 0.04, 0.062] })),
    // sedile
    part(loft([
      { z: -0.5, w: 0.25, y0: 0.4, y1: 0.86 },
      { z: -0.38, w: 0.27, y0: 0.36, y1: 0.84 },
    ]), INK),
    // assali
    part(tube, INK, { p: [0, 0.3, AXLE_F], r: [0, 0, Math.PI / 2], s: [0.045, 1.24, 0.045] }),
    part(tube, INK, { p: [0, 0.3, AXLE_R], r: [0, 0, Math.PI / 2], s: [0.055, 1.24, 0.055] }),
  ];
  return merge(parts);
}

function driver(color) {
  const suit = new THREE.Color(color).offsetHSL(0.5, 0, 0.05);
  const arm = (sx) => part(new THREE.CapsuleGeometry(0.065, 0.3, 3, 6), suit, { p: [sx * 0.21, 0.71, 0.04], r: [1.25, 0, sx * -0.35] });
  return merge([
    part(new THREE.CapsuleGeometry(0.2, 0.2, 4, 10), suit, { p: [0, 0.64, -0.2] }),
    arm(1), arm(-1),
    part(new THREE.SphereGeometry(0.3, 14, 10), CREAM, { p: [0, 1.12, -0.16], s: [1, 0.96, 1.04] }),
    part(new THREE.SphereGeometry(0.3, 14, 6, 0, Math.PI * 2, 1.2, 0.62), INK, { p: [0, 1.12, -0.115], s: [0.96, 0.96, 1.04] }),
    part(new THREE.BoxGeometry(0.09, 0.05, 0.56), color, { p: [0, 1.41, -0.16] }),
    part(new THREE.TorusGeometry(0.13, 0.03, 6, 14), INK, { p: [0, 0.68, 0.24], r: [-0.5, 0, 0] }),
  ]);
}

function wheelGeo(knobs = false) {
  // raggio 1, larghezza 1: la scala la decide la build
  const roll = [0, 0, Math.PI / 2];
  const tyre = new THREE.CylinderGeometry(1, 1, 0.78, 16);
  const side = new THREE.CylinderGeometry(0.86, 0.86, 1, 16);
  const parts = [
    part(tyre, knobs ? '#2f7d1d' : INK, { r: roll }),
    part(side, knobs ? '#235c16' : '#3a2f58', { r: roll }),
    part(new THREE.CylinderGeometry(0.52, 0.52, 1.06, 12), knobs ? '#c6ff3d' : CREAM, { r: roll }),
    part(new THREE.BoxGeometry(1.1, 0.16, 0.9), INK),
    part(new THREE.BoxGeometry(1.1, 0.9, 0.16), INK),
  ];
  if (knobs) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      parts.push(part(new THREE.BoxGeometry(0.95, 0.3, 0.26), '#9cf02b', { p: [0, Math.cos(a) * 1.08, Math.sin(a) * 1.08], r: [a, 0, 0] }));
    }
  }
  return merge(parts);
}

function planeGeo(color) {
  const dark = new THREE.Color(color).multiplyScalar(0.62);
  return merge([
    part(loft([
      { z: -1.5, w: 0.1, y0: 0.42, y1: 0.62 },
      { z: -0.6, w: 0.34, y0: 0.2, y1: 0.8 },
      { z: 0.5, w: 0.46, y0: 0.1, y1: 0.86 },
      { z: 1.2, w: 0.38, y0: 0.2, y1: 0.74 },
    ]), color),
    part(new THREE.BoxGeometry(3.6, 0.1, 0.72), CREAM, { p: [0, 0.34, 0.35] }),
    part(new THREE.BoxGeometry(0.42, 0.12, 0.74), color, { p: [1.6, 0.34, 0.35] }),
    part(new THREE.BoxGeometry(0.42, 0.12, 0.74), color, { p: [-1.6, 0.34, 0.35] }),
    part(new THREE.BoxGeometry(1.3, 0.08, 0.4), CREAM, { p: [0, 0.56, -1.36] }),
    part(new THREE.BoxGeometry(0.08, 0.6, 0.44), dark, { p: [0, 0.84, -1.36] }),
    part(new THREE.SphereGeometry(0.36, 12, 8), '#5fd8ff', { p: [0, 0.84, 0.02], s: [0.8, 0.8, 1.2] }),
    part(new THREE.SphereGeometry(0.17, 10, 8), INK, { p: [0, 0.47, 1.24] }),
  ]);
}

const shared = {};
const sharedGeo = (key, make) => (shared[key] ??= make());

const flameMat = () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

export class KartView {
  constructor(build, color) {
    this.color = color;
    this.root = new THREE.Group(); // posizione e direzione
    this.tilt = new THREE.Group(); // rollio, testacoda, scala
    this.root.add(this.tilt);
    this.mat = toon();
    this.wheelMat = toon();
    this.rearMat = toon();
    this.kart = new THREE.Group();
    this.tilt.add(this.kart);
    this.chassis = new THREE.Group();
    this.kart.add(this.chassis);
    this.driver = new THREE.Mesh(driver(color), this.mat);
    this.body = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.chassis.add(this.body, this.driver);

    const wg = sharedGeo('wheel', () => wheelGeo());
    this.wheels = [0, 1, 2, 3].map((i) => {
      const pivot = new THREE.Group();
      const mesh = new THREE.Mesh(wg, i < 2 ? this.wheelMat : this.rearMat);
      pivot.add(mesh);
      this.kart.add(pivot);
      return { pivot, mesh };
    });

    // fiamme della derapata dietro le ruote posteriori, fiammate dagli scarichi
    const cone = sharedGeo('flame', () => new THREE.ConeGeometry(0.5, 1, 7, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2));
    this.driftMat = flameMat();
    this.boostMat = flameMat();
    this.coreMat = flameMat();
    this.driftFlames = [0, 1].map(() => new THREE.Mesh(cone, this.driftMat));
    this.boostFlames = [0, 1].map(() => new THREE.Mesh(cone, this.boostMat));
    this.coreFlames = [0, 1].map(() => new THREE.Mesh(cone, this.coreMat));
    this.kart.add(...this.driftFlames);
    this.chassis.add(...this.boostFlames, ...this.coreFlames);

    this.plane = new THREE.Mesh(planeGeo(color), this.mat);
    this.prop = new THREE.Mesh(sharedGeo('prop', () => merge([part(new THREE.BoxGeometry(1.5, 0.16, 0.06), INK), part(new THREE.BoxGeometry(0.16, 1.5, 0.06), INK)])), this.wheelMat);
    this.prop.position.set(0, 0.47, 1.4);
    this.plane.add(this.prop);
    this.plane.visible = false;
    this.tilt.add(this.plane);

    this.shadow = new THREE.Mesh(
      sharedGeo('shadow', () => new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)),
      new THREE.MeshBasicMaterial({ color: '#150c2e', transparent: true, opacity: 0.34, depthWrite: false }),
    );
    this.shadow.renderOrder = -1;
    this.roll = 0;
    this.yaw = 0;
    this.spinWheel = 0;
    this.scale = 1;
    this.t = Math.random() * 9;
    this.knobs = false;
    this.setBuild(build);
  }

  /** Ricostruisce le proporzioni: chiamato anche a ogni tocco nel garage. */
  setBuild(build) {
    const look = (this.look = buildLook(build));
    this.body.geometry.dispose();
    this.body.geometry = basicBody(look, this.color);
    const rf = WHEEL * look.frontWheel;
    const rr = WHEEL * look.rearWheel;
    this.radii = [rf, rf, rr, rr];
    const wf = 0.24 * (0.7 + 0.3 * look.frontWheel);
    const wr = 0.26 * (0.55 + 0.45 * look.rearWheel);
    this.wheels.forEach(({ pivot, mesh }, i) => {
      const front = i < 2;
      const w = front ? wf : wr;
      const side = i % 2 ? -1 : 1;
      pivot.position.set(side * ((front ? 0.6 : 0.62) + w / 2), this.radii[i], front ? AXLE_F : AXLE_R);
      mesh.scale.set(w, this.radii[i], this.radii[i]);
    });
    // il telaio poggia sui due assali: ruote diverse = assetto inclinato
    const pitch = Math.atan2(rr - rf, AXLE_F - AXLE_R);
    this.chassis.rotation.x = pitch;
    this.chassis.position.y = rr - 0.3 * Math.cos(pitch) + AXLE_R * Math.sin(pitch);
    this.base = look.size;
  }

  setKnobs(on) {
    if (this.knobs === on) return;
    this.knobs = on;
    const g = on ? sharedGeo('knobs', () => wheelGeo(true)) : shared.wheel;
    for (const w of this.wheels) w.mesh.geometry = g;
  }

  /** Posizione in mondo di una ruota posteriore (0 sinistra, 1 destra). */
  rearWheel(i, out) {
    return this.wheels[2 + i].pivot.getWorldPosition(out);
  }

  update(k, pose, dt) {
    this.t += dt;
    const flying = k.plane > 0;
    this.kart.visible = !flying;
    this.plane.visible = flying;

    this.root.position.set(pose.x, pose.y, pose.z);
    this.root.rotation.y = pose.h;

    // in derapata il muso entra ancora di più nella curva
    const drift = k.drifting ? -Math.sign(k.steer || 1) * (0.12 + 0.12 * Math.abs(k.steer)) : 0;
    this.yaw += (drift - this.yaw) * Math.min(1, 9 * dt);
    const lean = flying ? -k.steer * 0.7 : k.steer * (k.drifting ? 0.1 : 0.05);
    this.roll += (lean - this.roll) * Math.min(1, 9 * dt);
    const spin = k.spin > 0 ? (1 - k.spin / HIT.spin) ** 0.6 * Math.PI * 4 : 0;
    this.tilt.rotation.set(0, this.yaw + spin, this.roll);

    const small = k.shrink > 0 ? 0.52 : 1;
    this.scale += (small - this.scale) * Math.min(1, 10 * dt);
    const bob = 1 + Math.sin(this.t * 34) * 0.006;
    this.tilt.scale.set(this.base * this.scale, this.base * this.scale * bob, this.base * this.scale);

    // ruote
    this.spinWheel += k.v * dt;
    this.setKnobs(k.tyres > 0);
    const grow = this.knobs ? 1.14 : 1;
    this.wheels.forEach(({ pivot, mesh }, i) => {
      if (i < 2) pivot.rotation.y = -k.steer * 0.55;
      mesh.rotation.x = this.spinWheel / this.radii[i];
      mesh.scale.y = mesh.scale.z = this.radii[i] * grow;
    });
    this.driver.rotation.z = k.steer * 0.12;
    this.driver.rotation.y = -k.steer * 0.18;
    if (flying) this.prop.rotation.z += dt * 40;

    // energy drink: tutto il kart brilla e cambia colore
    const glow = k.energy > 0;
    const blink = k.energy > 0 && k.energy < 1.6 ? 0.5 + 0.5 * Math.sin(this.t * 26) : 1;
    for (const m of [this.mat, this.wheelMat]) {
      if (glow) m.emissive.setHSL((this.t * 1.7) % 1, 1, 0.42 * blink);
      else m.emissive.setHex(0);
    }
    if (glow) this.rearMat.emissive.copy(this.mat.emissive);
    else if (k.plug > 0) this.rearMat.emissive.setRGB(0.45 + 0.25 * Math.sin(this.t * 22), 0.02, 0.8);
    else this.rearMat.emissive.setHex(0);

    // invulnerabilità dopo un colpo: lampeggia
    this.tilt.visible = !(k.immune > 0 && !k.finish && Math.sin(this.t * 38) > 0.35);

    const flick = 0.82 + 0.36 * Math.abs(Math.sin(this.t * 47));
    const lv = k.drifting ? k.level : 0;
    this.driftFlames.forEach((f, i) => {
      f.visible = lv > 0 && !flying;
      const w = this.wheels[2 + i].pivot.position;
      f.position.set(w.x, 0.1, w.z - this.radii[2] * 0.7);
      const s = 0.36 + lv * 0.16;
      f.scale.set(s * 0.62, s * 0.7, s * 1.7 * flick);
    });
    this.driftMat.color.set(FLAME[lv]);

    const on = k.boostT > 0 || k.energy > 0;
    const power = on ? Math.min(1, 0.35 + k.boostT * 1.4) * (k.boostMul > 1.35 ? 1.35 : 1) : 0;
    [this.boostFlames, this.coreFlames].forEach((set, c) => set.forEach((f, i) => {
      f.visible = on && !flying;
      f.position.set(i ? -0.24 : 0.24, 0.44, -1.2);
      const s = (c ? 0.24 : 0.42) * power;
      f.scale.set(s, s, (c ? 0.8 : 1.6) * power * flick);
    }));
    this.boostMat.color.set(k.boostMul > 1.35 ? '#ff6a1f' : '#3aa8ff');
    this.coreMat.color.set('#fff4c4');

    this.shadow.position.set(pose.x, 0.03, pose.z);
    const sh = this.base * this.scale * (flying ? 1.5 : 1.12) * Math.max(0.45, 1 - pose.y * 0.1);
    this.shadow.scale.set(sh, 1, sh * 1.25);
    this.shadow.rotation.y = pose.h + this.yaw;
  }

  addTo(scene) {
    scene.add(this.root, this.shadow);
  }

  dispose() {
    this.root.removeFromParent();
    this.shadow.removeFromParent();
    this.body.geometry.dispose();
    this.driver.geometry.dispose();
    this.plane.geometry.dispose();
    for (const m of [this.mat, this.wheelMat, this.rearMat, this.driftMat, this.boostMat, this.coreMat, this.shadow.material]) m.dispose();
  }
}
