import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../../assets/kart-basico.glb?url';

// Skin "Basico": modello e texture arrivano da assets/ (misure e nomi in assets/SPECIFICHE-KART.md).
const PARTS = ['Scocca', 'Pilota', 'Ruota', 'RuotaTassellata'];
let model = null;

/** Da completare prima di creare il primo KartView. */
export async function loadKartModel() {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const parts = {};
  let map = null;
  for (const name of PARTS) {
    parts[name] = [];
    scene.getObjectByName(name).traverse((o) => {
      if (!o.isMesh) return;
      map ??= o.material.map;
      parts[name].push({ geometry: o.geometry, paint: o.material.name === 'Vernice' });
    });
  }
  map.anisotropy = 4;
  model = { parts, map };
}

/** Vernice lucida: la texture è chiara e prende il colore del giocatore. */
export const paintMat = (color) => new THREE.MeshPhongMaterial({ map: model.map, color, specular: '#8a8494', shininess: 45 });
export const trimMat = () => new THREE.MeshPhongMaterial({ map: model.map, specular: '#2c2836', shininess: 18 });

/** Un pezzo del modello, coi materiali di questo kart; la geometria è condivisa da tutti. */
export function kartPart(name, paint, trim) {
  const group = new THREE.Group();
  for (const p of model.parts[name]) group.add(new THREE.Mesh(p.geometry, p.paint ? paint : trim));
  return group;
}
