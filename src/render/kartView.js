import * as THREE from 'three';
import { HIT, START, TRICK } from '../sim/config.js';
import { buildLook, sanitizeBuild } from '../sim/stats.js';
import { wrapAngle } from '../sim/util.js';
import { loft, merge, part, toon } from './geo.js';
import { bodyPart, driverParts, KART_LOOK, kartPart, paintMats, SHOULDER_R, trimMats } from './kartModel.js';
import { createItemMesh, ITEM_USE_STYLE } from './itemModels.js';
import { ShieldBubble } from './shieldBubble.js';

const HAND_R_LOCAL = [0.068, 0.005, 0.285];
const HOLD_ROT = [-0.75, -1.65, 0];
const HOLD_INV_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...HOLD_ROT, 'YXZ')).invert();
const UP = new THREE.Vector3(0, 1, 0);
const _targetUp = new THREE.Vector3();
const _shadowUp = new THREE.Vector3();
const _qYaw = new THREE.Quaternion();
const _basis = new THREE.Matrix4(), _bx = new THREE.Vector3(), _bz = new THREE.Vector3();

const USE_POSES = {
  forward: {
    windArm: [-1.22, -1.95, 0.15],
    peakArm: [-0.35, -0.35, -0.10],
    windDriver: [-0.04, -0.12, 0],
    peakDriver: [0.12, 0.18, 0],
  },
  back: {
    windArm: [-0.85, -1.35, 0],
    peakArm: [-0.30, -2.55, 0.20],
    windDriver: [0, 0.06, 0],
    peakDriver: [-0.06, -0.26, 0],
  },
  up: {
    windArm: [-0.45, -1.55, 0],
    peakArm: [-1.12, -1.68, 0.08],
    windDriver: [0.05, 0, 0],
    peakDriver: [-0.14, -0.08, 0.08],
  },
};

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const popScale = (u) => (u < 0.65 ? (1 - (1 - u / 0.65) ** 2) * 1.18 : 1.18 - 0.18 * ((u - 0.65) / 0.35));

const INK = '#241b3d';
const CREAM = '#fff3d6';
const AXLE_F = 0.76;
const AXLE_R = -0.7;
const WHEEL = 0.3;

export const FLAME = ['#ffffff', '#2fb4ff', '#ffc31f', '#b23cff']; // livelli della derapata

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
    this.tilt.rotation.order = 'YXZ';
    this.root.add(this.tilt);
    this.paint = paintMats(color);
    this.trim = trimMats();
    this.frontMat = trimMats();
    this.rearMat = trimMats();
    this.planeMat = toon();
    this.kart = new THREE.Group();
    this.stunt = new THREE.Group();
    this.stunt.position.y = 0.55;
    this.stunt.rotation.order = 'YXZ';
    this.tilt.add(this.stunt);
    this.stunt.add(this.kart);
    this.chassis = new THREE.Group();
    this.kart.add(this.chassis);
    this.driver = new THREE.Group();
    this.rightArm = new THREE.Group();
    this.rightArm.position.set(...SHOULDER_R);
    this.rightArm.rotation.order = 'YXZ';
    this.driver.add(this.rightArm);
    this.handMount = new THREE.Group();
    this.handMount.position.set(...HAND_R_LOCAL);
    this.handMount.quaternion.copy(HOLD_INV_Q);
    this.rightArm.add(this.handMount);
    this.chassis.add(this.driver);

    this.wheels = [0, 1, 2, 3].map((i) => {
      const pivot = new THREE.Group();
      const mesh = new THREE.Group(); // gira e si scala
      const knobs = kartPart('RuotaTassellata', this.paint, i < 2 ? this.frontMat : this.rearMat);
      knobs.visible = false;
      if (i % 2) knobs.rotation.y = Math.PI; // il lato bello sempre verso fuori
      mesh.add(knobs);
      pivot.add(mesh);
      this.kart.add(pivot);
      return { pivot, mesh, road: null, knobs };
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

    this.plane = new THREE.Mesh(planeGeo(color), this.planeMat);
    this.prop = new THREE.Mesh(sharedGeo('prop', () => merge([part(new THREE.BoxGeometry(1.5, 0.16, 0.06), INK), part(new THREE.BoxGeometry(0.16, 1.5, 0.06), INK)])), this.planeMat);
    this.prop.position.set(0, 0.47, 1.4);
    this.plane.add(this.prop);
    this.plane.visible = false;
    this.tilt.add(this.plane);
    this.bubble = new ShieldBubble(this.root); // fuori da `tilt`: non gira nei testacoda

    this.shadow = new THREE.Mesh(
      sharedGeo('shadow', () => new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2)),
      new THREE.MeshBasicMaterial({ color: '#150c2e', transparent: true, opacity: 0.34, depthWrite: false }),
    );
    this.shadow.renderOrder = -1;
    this.roll = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.upVec = new THREE.Vector3(0, 1, 0);
    this.hasUp = false;
    this.hopT = 0;
    this.wasDrifting = false;
    this.wasTricking = false;
    this.landT = 0;
    this.squash = 1; // schiacciamento del Thwomp: 1 = intero
    this.zapClock = 99; // secondi dalla scarica del fulmine; negativo = sta per arrivare
    this.spinWheel = 0;
    this.scale = 1;
    this.t = Math.random() * 9;
    this.knobs = false;
    this.itemMeshes = new Map();
    this.shownItem = null;
    this.armBlend = 0;
    this.itemPop = 1;
    this.useAnim = null;
    this.armCur = [0, 0, 0];
    this.setBuild(build);
  }

  /** Monta pilota e kart scelti; le geometrie sono condivise, quindi cambiare nel garage è immediato. */
  setSkin(driver, kart) {
    if (this.driverId !== driver) {
      this.driverId = driver;
      const [torso, arm] = driverParts(driver);
      this.torso?.removeFromParent();
      this.arm?.removeFromParent();
      this.driver.add((this.torso = kartPart(torso, this.paint, this.trim)));
      this.rightArm.add((this.arm = kartPart(arm, this.paint, this.trim)));
    }
    if (this.kartId !== kart) {
      this.kartId = kart;
      this.skin = KART_LOOK[kart];
      this.body?.removeFromParent();
      this.chassis.add((this.body = kartPart(bodyPart(kart), this.paint, this.trim)));
      this.wheels.forEach((w, i) => {
        w.road?.removeFromParent();
        w.road = kartPart(this.skin.wheel[0], this.paint, i < 2 ? this.frontMat : this.rearMat);
        if (i % 2) w.road.rotation.y = Math.PI;
        w.road.visible = !this.knobs;
        w.mesh.add(w.road);
      });
    }
  }

  /** Adatta kart, pilota e proporzioni: chiamato anche a ogni tocco nel garage. */
  setBuild(build) {
    const { driver, kart } = sanitizeBuild(build);
    this.setSkin(driver, kart);
    const look = (this.look = buildLook(build));
    // muso_stretto = 1 dimezza la punta; sotto zero la allarga
    for (const m of this.body.children) if (m.morphTargetInfluences) m.morphTargetInfluences[0] = (1 - look.noseWidth) / 0.5;
    const [, front, rear, wide] = this.skin.wheel;
    const rf = WHEEL * look.frontWheel * front;
    const rr = WHEEL * look.rearWheel * rear;
    this.radii = [rf, rf, rr, rr];
    const wf = 0.24 * wide * (0.7 + 0.3 * look.frontWheel);
    const wr = 0.26 * wide * (0.55 + 0.45 * look.rearWheel);
    this.wheels.forEach(({ pivot, mesh }, i) => {
      const front = i < 2;
      const w = front ? wf : wr;
      const side = i % 2 ? -1 : 1;
      pivot.position.set(side * ((front ? 0.5 : 0.53) + w / 2), this.radii[i], front ? AXLE_F : AXLE_R);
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
    for (const w of this.wheels) {
      w.road.visible = !on;
      w.knobs.visible = on;
    }
  }

  /** Posizione in mondo di una ruota posteriore (0 sinistra, 1 destra). */
  rearWheel(i, out) {
    return this.wheels[2 + i].pivot.getWorldPosition(out);
  }

  /** Posizione in mondo di uno scarico, o null se il kart ne ha uno solo. */
  exhaust(i, out) {
    const from = this.skin.flames[i];
    return from ? this.chassis.localToWorld(out.set(from[0], from[1], -1.2)) : null;
  }

  /** Posizione in mondo della mano destra del pilota. */
  handPos(out) {
    return this.handMount.getWorldPosition(out);
  }

  /** Avvia l'animazione di lancio/uso dello strumento; `back` o `ahead`: lo lancia all'indietro o in avanti. */
  playUse(type, back = false, ahead = false) {
    this.useAnim = {
      type,
      style: back ? 'back' : ahead ? 'forward' : (ITEM_USE_STYLE[type] ?? 'up'),
      t: 0,
      dur: 0.42,
      releaseAt: 0.13,
      start: [...this.armCur],
    };
    this.armBlend = 1;
  }

  /** Il fulmine sta per colpire: tra `delay` secondi il kart si scuote, lampeggia e si rimpicciolisce. */
  zap(delay = 0) {
    this.zapClock = -delay;
  }

  showItem(type, scale) {
    if (this.shownItem && this.shownItem !== type) {
      const prev = this.itemMeshes.get(this.shownItem);
      if (prev) prev.visible = false;
    }
    this.shownItem = type || null;
    if (!type) return;
    let mesh = this.itemMeshes.get(type);
    if (!mesh) {
      mesh = createItemMesh(type);
      this.itemMeshes.set(type, mesh);
      this.handMount.add(mesh);
    }
    mesh.visible = scale > 0.01;
    mesh.scale.setScalar(scale);
    if (mesh.visible && mesh.userData.glow) {
      const pulse = 0.9 + 0.16 * Math.sin(this.t * 10);
      mesh.userData.glow.scale.setScalar(pulse);
      mesh.userData.glow.material.opacity = mesh.userData.glowOpacity * (0.78 + 0.22 * Math.sin(this.t * 10));
    }
  }

  update(k, pose, dt) {
    this.t += dt;
    this.zapClock += dt;
    const flying = k.plane > 0;
    this.kart.visible = !flying;
    this.plane.visible = flying;

    this.root.position.set(pose.x, pose.y, pose.z);
    if (!k.air && !k.flight && !flying) {
      const ra = pose.roadA ?? k.roadA ?? pose.h;
      const rs = pose.roadSlope ?? k.roadSlope ?? k.slope ?? 0;
      const rb = pose.roadBank ?? k.roadBank ?? 0;
      const ts = Math.tan(rs), tb = Math.tan(rb);
      _targetUp.set(Math.cos(ra) * tb - Math.sin(ra) * ts, 1, -Math.sin(ra) * tb - Math.cos(ra) * ts).normalize();
    } else if (k.flight?.kind === 'cannon') {
      const sl = k.slope || 0;
      _targetUp.set(-Math.sin(pose.h) * Math.sin(sl), Math.cos(sl), -Math.cos(pose.h) * Math.sin(sl)).normalize();
    } else if (flying) {
      const sl = (k.slope || 0) * 0.85;
      _targetUp.set(-Math.sin(pose.h) * Math.sin(sl), Math.cos(sl), -Math.cos(pose.h) * Math.sin(sl)).normalize();
    } else if (k.flight?.kind === 'drone') { // appeso ai cavi: dondola
      const a = Math.sin(this.t * 4.2) * 0.09, b = Math.sin(this.t * 3.1 + 1) * 0.06;
      _targetUp.set(Math.cos(pose.h) * a + Math.sin(pose.h) * b, 1, -Math.sin(pose.h) * a + Math.cos(pose.h) * b).normalize();
    } else {
      const ap = Math.max(-0.45, Math.min(0.45, Math.atan2(k.vy || 0, Math.max(12, k.v || 12)) * 0.45));
      _targetUp.set(-Math.sin(pose.h) * Math.sin(ap), Math.cos(ap), -Math.cos(pose.h) * Math.sin(ap)).normalize();
    }
    if (!this.hasUp || dt === 0) {
      this.upVec.copy(_targetUp);
      this.hasUp = true;
    } else {
      // su una rampa l'assetto deve seguire subito il piano, o il muso ci entra dentro
      this.upVec.lerp(_targetUp, 1 - Math.exp(-(!k.air && k.lift > 0 ? 120 : 14) * dt)).normalize();
    }
    if (pose.loop) {
      // giro della morte: base esplicita dell'anello, che a testa in giù non ha ambiguità
      const { t, n, r } = pose.loop;
      this.upVec.set(...n);
      this.root.quaternion.setFromRotationMatrix(_basis.makeBasis(_bx.set(-r[0], -r[1], -r[2]), this.upVec, _bz.set(...t)));
      this.root.quaternion.multiply(_qYaw.setFromAxisAngle(UP, wrapAngle(pose.h - pose.loop.a)));
    } else if (k.flight?.kind === 'toss') this.root.rotateX(dt * 3.2); // cade capriolando
    else this.root.quaternion.setFromUnitVectors(UP, this.upVec).multiply(_qYaw.setFromAxisAngle(UP, pose.h));

    // hop visivo all'attacco della derapata (non tocca la fisica)
    if (k.drifting && !this.wasDrifting && !k.air && !flying) this.hopT = 0.16;
    this.wasDrifting = !!k.drifting;
    if (this.hopT > 0) this.hopT = Math.max(0, this.hopT - dt);
    const hopU = this.hopT > 0 ? 1 - this.hopT / 0.16 : 0;
    const hopY = this.hopT > 0 ? Math.sin(hopU * Math.PI) * 0.28 : 0;
    const hopStretch = this.hopT > 0 ? 1 + Math.sin(hopU * Math.PI) * 0.08 : 1;
    this.kart.position.y = -0.55 + hopY;

    if (k.tricking && !flying) {
      const u = Math.min(1, (k.trickT || 0) / TRICK.animDur);
      const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
      const d = k.trickDir || 1;
      if (k.trickStyle === 0) {
        this.stunt.rotation.set(-Math.sin(u * Math.PI) * 0.22, 0, e * Math.PI * 2 * d);
      } else if (k.trickStyle === 1) {
        this.stunt.rotation.set(-Math.sin(u * Math.PI) * 0.42, e * Math.PI * 2 * d, Math.sin(u * Math.PI) * 0.22 * d);
      } else {
        this.stunt.rotation.set(-e * Math.PI * 2, 0, 0);
      }
    } else {
      if (this.wasTricking) this.landT = 0.14;
      const kDecay = Math.exp(-18 * dt);
      for (const axis of ['x', 'y', 'z']) {
        const a = wrapAngle(this.stunt.rotation[axis]) * kDecay;
        this.stunt.rotation[axis] = Math.abs(a) < 0.01 ? 0 : a;
      }
    }
    this.wasTricking = !!k.tricking;
    if (this.landT > 0) this.landT = Math.max(0, this.landT - dt);
    const landU = this.landT > 0 ? 1 - this.landT / 0.14 : 0;
    const landSquash = this.landT > 0 ? Math.sin(landU * Math.PI) * 0.12 : 0;

    // in derapata il muso entra nella curva seguendo lo sterzo, così lo zigzag attraverso 0 è fluido
    const slide = k.slide || 0;
    const s = k.steer || 0;
    const driftYaw = -(Math.sign(s) * Math.abs(s) ** 0.65) * 0.34 * slide;
    this.yaw += (driftYaw - this.yaw) * (1 - Math.exp(-9.5 * dt));
    if (slide === 0 && Math.abs(this.yaw) < 0.0005) this.yaw = 0;

    const lean = flying ? -k.steer * 0.7 : k.steer * (0.08 + 0.05 * slide);
    this.roll += (lean - this.roll) * (1 - Math.exp(-10 * dt));

    const wantPitch = (!k.air && !k.flight && !flying && k.boostT > 0) ? -0.055 * Math.min(1, k.boostT * 3) : k.rev * -0.035;
    this.pitch += (wantPitch - this.pitch) * (1 - Math.exp(-10 * dt));

    const spin = k.spin > 0 ? (1 - k.spin / HIT.spin) ** 0.6 * Math.PI * 4 : 0;
    this.tilt.rotation.set(this.pitch, this.yaw + spin, this.roll);

    // colpito dal fulmine: resta della sua taglia finché la scarica non arriva, poi si schiaccia di botto e rimbalza
    const zapping = this.zapClock >= 0 && this.zapClock < 0.8;
    const small = k.shrink > 0 && (this.zapClock >= 0 || this.scale < 0.8) ? 0.52 : 1;
    this.scale += (small - this.scale) * Math.min(1, (zapping ? 24 : 10) * dt);
    const wob = this.zapClock >= 0 && this.zapClock < 0.55 ? Math.sin(this.zapClock * 36) * Math.exp(-this.zapClock * 7) * 0.22 : 0;
    const bob = 1 + Math.sin(this.t * 34) * 0.006;
    const sx = this.base * this.scale * (1 + landSquash * 0.6 + wob);
    const sy = this.base * this.scale * bob * hopStretch * (1 - landSquash - wob);
    const sz = this.base * this.scale * (1 + landSquash * 0.6 + wob);
    // schiacciato dal Thwomp: una frittella per un secondo e mezzo, poi si rigonfia con un rimbalzo
    const flat = k.flat > 0 ? 1 : 0;
    this.squash += ((flat ? 0.16 : 1) - this.squash) * (1 - Math.exp(-(flat ? 40 : 13) * dt));
    const wide = 1 + (1 - this.squash) * 0.42;
    this.tilt.scale.set(sx * wide, sy * this.squash, sz * wide);
    this.bubble.update(k, this.base * this.scale, dt);

    // ruote
    this.spinWheel += k.v * dt;
    this.setKnobs(k.tyres > 0);
    this.wheels.forEach(({ pivot, mesh }, i) => {
      if (i < 2) pivot.rotation.y = -k.steer * 0.55;
      mesh.rotation.x = this.spinWheel / this.radii[i];
    });
    const heldType = !flying && !(k.roulette > 0) && k.item ? k.item.type : null;
    if (flying) this.useAnim = null;

    let armTarget = [0, 0, 0];
    let driverThrow = [0, 0, 0];
    let displayType = null;
    let itemScale = 0;

    if (this.useAnim) {
      const a = this.useAnim;
      a.t += dt;
      const p = USE_POSES[a.style] ?? USE_POSES.up;
      if (a.t < 0.07) {
        const u = a.t / 0.07;
        const e = 1 - (1 - u) ** 2;
        armTarget = lerp3(a.start, p.windArm, e);
        driverThrow = lerp3([0, 0, 0], p.windDriver, e);
        displayType = a.type;
        itemScale = 1;
      } else if (a.t < 0.16) {
        const u = (a.t - 0.07) / 0.09;
        const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
        armTarget = lerp3(p.windArm, p.peakArm, e);
        driverThrow = lerp3(p.windDriver, p.peakDriver, e);
        if (a.t < a.releaseAt) {
          displayType = a.type;
          itemScale = 1;
        } else {
          displayType = a.type;
          itemScale = Math.max(0, 1 - (a.t - a.releaseAt) / (0.16 - a.releaseAt));
        }
      } else if (a.t < 0.26) {
        armTarget = p.peakArm;
        driverThrow = p.peakDriver;
      } else if (a.t < a.dur) {
        const u = (a.t - 0.26) / (a.dur - 0.26);
        const e = u * u * (3 - 2 * u);
        armTarget = lerp3(p.peakArm, heldType ? HOLD_ROT : [0, 0, 0], e);
        driverThrow = lerp3(p.peakDriver, [0, 0, 0], e);
        if (heldType) {
          displayType = heldType;
          itemScale = popScale(u);
        }
      } else {
        this.useAnim = null;
        this.armBlend = heldType ? 1 : 0;
        this.itemPop = 1;
        armTarget = heldType ? HOLD_ROT : [0, 0, 0];
        displayType = heldType;
        itemScale = heldType ? 1 : 0;
      }
    }

    if (!this.useAnim) {
      if (heldType && heldType !== this.shownItem) this.itemPop = 0;
      const targetBlend = heldType ? 1 : 0;
      this.armBlend += (targetBlend - this.armBlend) * (1 - Math.exp(-(heldType ? 16 : 10) * dt));
      if (!heldType && this.armBlend < 0.001) this.armBlend = 0;
      this.itemPop = Math.min(1, this.itemPop + dt / 0.22);
      const bobX = Math.sin(this.t * 4.5) * 0.04 * this.armBlend;
      const bobY = Math.cos(this.t * 3.2) * 0.03 * this.armBlend;
      const s = this.armBlend * this.armBlend * (3 - 2 * this.armBlend);
      armTarget = lerp3([0, 0, 0], [HOLD_ROT[0] + bobX, HOLD_ROT[1] + bobY, HOLD_ROT[2]], s);
      displayType = heldType;
      itemScale = heldType ? popScale(this.itemPop) * Math.min(1, this.armBlend * 2.2) : 0;
    }

    this.armCur = armTarget;
    this.rightArm.rotation.set(armTarget[0], armTarget[1], armTarget[2]);
    this.driver.rotation.x = driverThrow[0];
    this.driver.rotation.y = -k.steer * 0.18 + driverThrow[1];
    this.driver.rotation.z = k.steer * 0.12 + driverThrow[2];
    this.showItem(displayType, itemScale);
    if (flying) this.prop.rotation.z += dt * 40;

    // energy drink: tutto il kart brilla e cambia colore
    const glow = k.energy > 0;
    const blink = k.energy > 0 && k.energy < 1.6 ? 0.5 + 0.5 * Math.sin(this.t * 26) : 1;
    for (const m of [...this.paint, ...this.trim, ...this.frontMat, this.planeMat]) {
      if (glow) m.emissive.setHSL((this.t * 1.7) % 1, 1, 0.27 * blink);
      else m.emissive.setHex(0);
    }
    for (const m of this.rearMat) {
      if (glow) m.emissive.copy(this.paint[0].emissive);
      else if (k.plug > 0) m.emissive.setRGB(0.45 + 0.25 * Math.sin(this.t * 22), 0.02, 0.8);
      else m.emissive.setHex(0);
    }

    // scossa del fulmine: il kart lampeggia bianco e giallo e trema; poi, finché è piccolo, ogni tanto scintilla
    const zapU = this.zapClock / 0.8;
    const jolt = zapU >= 0 && zapU < 1 ? (1 - zapU) * (Math.sin(this.zapClock * 80) > 0 ? 0.95 : 0.3) : 0;
    const blip = k.shrink > 0 && this.zapClock >= 0.8 && Math.sin(this.t * 37) * Math.sin(this.t * 23 + 1) > 0.8 ? 0.3 : 0;
    const flash = Math.max(jolt, blip);
    if (flash > 0) for (const m of [...this.paint, ...this.trim, ...this.frontMat, ...this.rearMat, this.planeMat]) m.emissive.setRGB(flash, flash * 0.94, flash * (jolt ? 0.55 : 0.9));
    const shake = jolt > 0 ? 0.13 * (1 - zapU) : 0;
    // in griglia il kart vibra coi giri del motore, nel rosso si scuote tutto
    const buzz = shake + (k.rev > 0 ? 0.012 + 0.03 * k.rev * k.rev + (k.rev >= START.red ? 0.05 : 0) : 0);
    this.tilt.position.set((Math.random() - 0.5) * buzz, Math.random() * (buzz - shake), (Math.random() - 0.5) * buzz);
    if (k.stall > 0) this.stalled(START.stall - k.stall);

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
      const from = this.skin.flames[i];
      f.visible = on && !flying && !!from;
      if (!from) return;
      f.position.set(from[0], from[1], -1.2);
      const s = (c ? 0.24 : 0.42) * power * (this.skin.power ?? 1);
      f.scale.set(s, s, (c ? 0.8 : 1.6) * power * flick);
    }));
    this.boostMat.color.set(k.boostMul > 1.35 ? '#ff6a1f' : '#3aa8ff');
    this.coreMat.color.set('#fff4c4');

    const gy = k.air || k.flight || flying ? (pose.gy ?? 0) + (k.lift || 0) : pose.y;
    const airY = Math.max(0, pose.y - gy) + hopY;
    const ra = pose.roadA ?? k.roadA ?? pose.h;
    const rs = pose.roadSlope ?? k.roadSlope ?? k.slope ?? 0;
    const rb = pose.roadBank ?? k.roadBank ?? 0;
    const ts = Math.tan(rs), tb = Math.tan(rb);
    _shadowUp.set(Math.cos(ra) * tb - Math.sin(ra) * ts, 1, -Math.sin(ra) * tb - Math.cos(ra) * ts).normalize();
    this.shadow.position.set(pose.x + _shadowUp.x * 0.05, gy + _shadowUp.y * 0.05, pose.z + _shadowUp.z * 0.05);
    const sh = this.base * this.scale * (flying ? 1.5 : 0.98) * Math.max(0.45, 1 - airY * 0.12);
    this.shadow.scale.set(sh, 1, sh * 1.25);
    // sulle rampe ripide l'ombra si stende sulla strada; in volo guidato o sopra il vuoto non c'è
    this.shadow.quaternion.setFromUnitVectors(UP, _shadowUp).multiply(_qYaw.setFromAxisAngle(UP, pose.h + this.yaw));
    if (pose.loop) {
      const { n } = pose.loop;
      this.shadow.position.set(pose.x + n[0] * 0.06, pose.y + n[1] * 0.06, pose.z + n[2] * 0.06);
      this.shadow.quaternion.copy(this.root.quaternion);
    }
    this.shadow.visible = (!k.flight || !!pose.loop) && !k.void;
  }

  /** Motore rotto al via: il botto fa saltare il kart, poi tossisce tre volte mentre il pilota si guarda intorno. */
  stalled(t) {
    if (t < 0.42) {
      const u = Math.sin((t / 0.42) * Math.PI);
      this.tilt.position.y += u * 0.55;
      this.tilt.rotation.x += u * 0.3;
      this.tilt.rotation.z += Math.sin(t * 30) * 0.1 * u;
    } else {
      const c = ((t - 0.42) % 0.46) / 0.46, jolt = Math.exp(-c * 7) * Math.sin(c * 30);
      this.tilt.rotation.x += jolt * 0.07;
      this.tilt.rotation.z += jolt * 0.06;
      this.tilt.position.y += Math.abs(jolt) * 0.06;
      this.driver.rotation.y += Math.sin((t - 0.42) * 5.5) * 0.5;
      this.driver.rotation.x += 0.12;
    }
  }

  addTo(scene) {
    scene.add(this.root, this.shadow);
  }

  dispose() {
    this.root.removeFromParent();
    this.shadow.removeFromParent();
    this.bubble.dispose();
    this.plane.geometry.dispose();
    for (const m of [...this.paint, ...this.trim, ...this.frontMat, ...this.rearMat, this.planeMat, this.driftMat, this.boostMat, this.coreMat, this.shadow.material]) m.dispose();
  }
}
