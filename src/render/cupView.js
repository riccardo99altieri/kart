import * as THREE from 'three';
import { CUPS } from '../gp.js';
import { cupModel } from './cups.js';
import { merge, part, toon } from './geo.js';
import { lights } from './stage.js';

/** Vetrina delle coppe: tutte e tre in fila mentre si sceglie la difficoltà, poi quella del Gran premio scelto sulla pedana. */
export class CupView {
  constructor(stage) {
    this.stage = stage;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2a1d52');
    lights(this.scene);
    this.scene.add(new THREE.Mesh(merge([part(new THREE.CylinderGeometry(9, 9, 0.1, 40), '#35256a', { p: [0, -0.36, 0] })]), toon()));
    const stand = merge([
      part(new THREE.CylinderGeometry(1.22, 1.36, 0.28, 48), '#ffd21f', { p: [0, -0.16, 0] }),
      part(new THREE.CylinderGeometry(1.12, 1.12, 0.06, 48), '#4a3586', { p: [0, 0, 0] }),
    ]);
    this.cups = CUPS.map(({ id }, i) => {
      const root = new THREE.Group(), cup = cupModel(id);
      cup.position.y = 0.03;
      root.add(cup, new THREE.Mesh(stand, toon()));
      this.scene.add(root);
      return { root, cup, x: (i - 1) * 2.7, k: 0.62, spin: 0 };
    });
    // raggi che girano dietro alla coppa scelta
    const rays = [];
    for (let i = 0; i < 14; i++) { const s = new THREE.CircleGeometry(16, 1, (i / 14) * Math.PI * 2, Math.PI / 14); rays.push(part(s, '#ffd21f')); }
    this.rays = new THREE.Mesh(merge(rays), new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0, depthWrite: false }));
    this.rays.position.set(0, 1.7, -4);
    this.scene.add(this.rays);
    this.pick = -1; // indice della coppa scelta, -1 = tutte
    this.t = 0;
    this.glow = 0;
    this.drag = 0;
  }

  /** `i`: la coppa da mettere al centro, -1 per tutte e tre. */
  select(i) {
    if (i >= 0 && i !== this.pick) this.cups[i].spin = 9; // arriva girando
    this.pick = i;
  }

  update(dt) {
    this.t += dt;
    const soft = 1 - Math.exp(-9 * dt), one = this.pick >= 0;
    this.drag = Math.abs(this.drag) < 1e-4 ? 0 : this.drag * Math.exp(-6 * dt);
    this.cups.forEach((c, i) => {
      const mine = i === this.pick;
      c.k += ((one ? (mine ? 1 : 0) : 0.62) - c.k) * soft;
      c.x += ((one ? (mine ? 0 : (i - this.pick) * 3.4) : (i - 1) * 1.95) - c.x) * soft;
      c.spin *= Math.exp(-2.6 * dt);
      c.root.position.set(c.x, one ? 0 : Math.sin(this.t * 1.6 + i * 1.4) * 0.07 + 0.35, 0);
      c.root.scale.setScalar(Math.max(0.001, c.k));
      c.root.visible = c.k > 0.02;
      c.root.rotation.y += dt * (0.55 + c.spin) + (mine || !one ? this.drag : 0);
      c.cup.userData.update?.(this.t);
    });
    this.glow += ((one ? 0.13 : 0) - this.glow) * soft;
    this.rays.material.opacity = this.glow;
    this.rays.rotation.z = this.t * 0.12;

    const cam = this.stage.camera, w = window.innerWidth, h = window.innerHeight;
    cam.fov = 34;
    // la coppa sta a sinistra: a destra ci sono i pulsanti, sopra il titolo, sotto il suo nome e la fila dei Gran premi
    const shift = one ? 0.31 : w / h > 1.6 ? 0.25 : 0.235;
    this.shift = (this.shift ?? shift) + (shift - (this.shift ?? shift)) * soft;
    const label = one && document.querySelector('#gp-cup-name').getBoundingClientRect().top;
    const top = 60, low = label > top ? label : h, room = Math.min(low - top, w * 0.46);
    this.drop = (this.drop ?? 0) + ((one ? 0.5 - (top + low) / 2 / h : 0) - (this.drop ?? 0)) * soft;
    cam.setViewOffset(w, h, w * this.shift, h * this.drop, w, h);
    // da sola: 4.6 unità, pedana compresa, dentro lo spazio libero
    const far = one ? 4.6 * h / (room * 2 * Math.tan(17 * Math.PI / 180)) / 9 : Math.max(1, 2.3 / (w / h));
    cam.up.set(0, 1, 0);
    cam.position.set(0, 1.45 + 1.1 * far, (one ? 9 : 8.4) * far);
    cam.lookAt(0, 1.45, 0);
    cam.updateProjectionMatrix();
    this.stage.render(this.scene);
  }

  dispose() {
    this.stage.camera.clearViewOffset();
    this.scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
}

/** Foto delle coppe per i pulsanti: { id: canvas }. */
export function takeCupPhotos(stage, W = 160, H = 160) {
  const { renderer } = stage, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 30), out = {};
  scene.background = new THREE.Color('#4a3789');
  lights(scene);
  camera.position.set(0, 2.2, 8.6);
  camera.lookAt(0, 1.62, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  for (const { id } of CUPS) {
    const cup = cupModel(id);
    cup.rotation.y = -0.3;
    scene.add(cup);
    renderer.render(scene, camera);
    scene.remove(cup);
    cup.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    const c = (out[id] = document.createElement('canvas'));
    c.width = W;
    c.height = H;
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
  }
  stage.resize();
  return out;
}
