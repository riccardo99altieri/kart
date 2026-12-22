import * as THREE from 'three';
import { DRIVERS, KARTS } from '../sim/roster.js';
import { bodyPart, driverParts, KART_LOOK, kartPart, paintMats, SHOULDER_R, trimMats } from './kartModel.js';

// Le foto per le schede del garage: scattate sul momento coi modelli veri, così hanno il colore del giocatore.

const W = 300, H = 240;
const VIEW = {
  driver: { from: [0.95, 1.22, 2.1], to: [0, 1.03, 0], fov: 25 },
  kart: { from: [3.3, 2.0, 3.6], to: [0, 0.42, 0.02], fov: 27 },
};

function driverModel(id, paint, trim) {
  const [torso, arm] = driverParts(id);
  const g = kartPart(torso, paint, trim);
  const a = kartPart(arm, paint, trim);
  a.position.set(...SHOULDER_R);
  g.add(a);
  return g;
}

function kartModel(id, paint, trim) {
  const g = kartPart(bodyPart(id), paint, trim);
  const [wheel, front, rear, wide] = KART_LOOK[id].wheel;
  for (const [x, z] of [[0.64, 0.76], [-0.64, 0.76], [0.64, -0.7], [-0.64, -0.7]]) {
    const w = kartPart(wheel, paint, trim);
    const r = 0.3 * (z > 0 ? front : rear);
    w.position.set(x, r, z);
    w.scale.set(0.25 * wide, r, r);
    if (x < 0) w.rotation.y = Math.PI;
    g.add(w);
  }
  return g;
}

/** Restituisce { driver: { id: canvas }, kart: { id: canvas } }. `lights(scene)`: le stesse luci del garage. */
export function takePortraits(stage, color, lights) {
  const { renderer } = stage;
  const paint = paintMats(color), trim = trimMats();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#4a3789');
  lights(scene);
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 30);
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  const shoot = (kind, model) => {
    const v = VIEW[kind];
    camera.fov = v.fov;
    camera.position.set(...v.from);
    camera.lookAt(...v.to);
    camera.updateProjectionMatrix();
    scene.add(model);
    renderer.render(scene, camera);
    scene.remove(model);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
    return c;
  };
  const out = {
    driver: Object.fromEntries(DRIVERS.map(({ id }) => [id, shoot('driver', driverModel(id, paint, trim))])),
    kart: Object.fromEntries(KARTS.map(({ id }) => [id, shoot('kart', kartModel(id, paint, trim))])),
  };
  for (const m of [...paint, ...trim]) m.dispose();
  stage.resize(); // il disegno torna grande come lo schermo
  return out;
}
