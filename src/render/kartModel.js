import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../../assets/kart-basico.glb?url';

// Skin "Basico": modello e texture arrivano da assets/ (misure e nomi in assets/SPECIFICHE-KART.md).
const PARTS = ['Scocca', 'Pilota', 'Ruota', 'RuotaTassellata'];
export const SHOULDER_R = [-0.205, 0.695, -0.105];
let model = null;

function extractSubset(geo, index, tris) {
  const out = new THREE.BufferGeometry();
  const remap = new Map();
  const used = [];
  const nextIndex = [];
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const v = index[t * 3 + k];
      let nv = remap.get(v);
      if (nv === undefined) {
        nv = used.length;
        remap.set(v, nv);
        used.push(v);
      }
      nextIndex.push(nv);
    }
  }
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const itemSize = attr.itemSize;
    const arr = new attr.array.constructor(used.length * itemSize);
    for (let i = 0; i < used.length; i++) {
      const src = used[i] * itemSize;
      const dst = i * itemSize;
      for (let j = 0; j < itemSize; j++) arr[dst + j] = attr.array[src + j];
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, itemSize, attr.normalized));
  }
  out.setIndex(nextIndex);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** Separa braccio e guanto destri dal resto del pilota per poterli animare alla spalla. */
function splitRightArm(geo, shoulder) {
  const pos = geo.attributes.position;
  const index = geo.index ? geo.index.array : Array.from({ length: pos.count }, (_, i) => i);
  const triCount = Math.floor(index.length / 3);
  const parent = Array.from({ length: pos.count }, (_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  const byPos = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    const prev = byPos.get(key);
    if (prev !== undefined) union(i, prev);
    else byPos.set(key, i);
  }
  for (let t = 0; t < triCount; t++) {
    const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2];
    union(a, b);
    union(b, c);
  }

  const comps = new Map();
  for (let t = 0; t < triCount; t++) {
    const r = find(index[t * 3]);
    let comp = comps.get(r);
    if (!comp) comps.set(r, (comp = { tris: [], minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }));
    comp.tris.push(t);
    for (let k = 0; k < 3; k++) {
      const vi = index[t * 3 + k];
      const x = pos.getX(vi), y = pos.getY(vi);
      if (x < comp.minX) comp.minX = x;
      if (x > comp.maxX) comp.maxX = x;
      if (y < comp.minY) comp.minY = y;
      if (y > comp.maxY) comp.maxY = y;
    }
  }

  const armTris = [];
  const bodyTris = [];
  for (const comp of comps.values()) {
    const isRightArm = comp.maxX < -0.05 && comp.maxY < 0.85;
    (isRightArm ? armTris : bodyTris).push(...comp.tris);
  }
  if (!armTris.length) return { body: geo, arm: null };

  const body = extractSubset(geo, index, bodyTris);
  const arm = extractSubset(geo, index, armTris);
  arm.translate(-shoulder[0], -shoulder[1], -shoulder[2]);
  return { body, arm };
}

/** Da completare prima di creare il primo KartView. */
export async function loadKartModel() {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const parts = { BraccioDestro: [] };
  let map = null;
  for (const name of PARTS) {
    parts[name] = [];
    scene.getObjectByName(name).traverse((o) => {
      if (!o.isMesh) return;
      map ??= o.material.map;
      const paint = o.material.name === 'Vernice';
      if (name === 'Pilota' && !paint) {
        const { body, arm } = splitRightArm(o.geometry, SHOULDER_R);
        parts[name].push({ geometry: body, paint: false });
        if (arm) parts.BraccioDestro.push({ geometry: arm, paint: false });
      } else {
        parts[name].push({ geometry: o.geometry, paint });
      }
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
