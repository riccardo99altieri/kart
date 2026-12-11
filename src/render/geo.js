import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Piccoli attrezzi per costruire modelli a colori pieni, senza texture.

const ramp = new THREE.DataTexture(new Uint8Array([120, 185, 255]), 3, 1, THREE.RedFormat);
ramp.needsUpdate = true;

/** Materiale cartoon: tre toni netti, colore preso dai vertici. */
export const toon = (opts = {}) => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, ...opts });

/** Colora una geometria e la sposta; pronta per essere unita alle altre. */
export function part(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
      new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s])),
    ),
  );
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

export const merge = (parts) => mergeGeometries(parts);

/** Corpo ottenuto unendo sezioni smussate lungo z: [{z, w, y0, y1}], w = mezza larghezza. */
export function loft(sections, bevel = 0.28) {
  const ring = ({ z, w, y0, y1 }) => {
    const b = Math.min(w, (y1 - y0) / 2) * bevel * 2;
    return [
      [w, y0 + b], [w, y1 - b], [w - b, y1], [-w + b, y1],
      [-w, y1 - b], [-w, y0 + b], [-w + b, y0], [w - b, y0],
    ].map(([x, y]) => [x, y, z]);
  };
  const rings = sections.map(ring);
  const v = [];
  const tri = (a, b, c) => v.push(...a, ...b, ...c);
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < 8; j++) {
      const a = rings[i][j], b = rings[i][(j + 1) % 8];
      const c = rings[i + 1][j], d = rings[i + 1][(j + 1) % 8];
      tri(a, c, b);
      tri(b, c, d);
    }
  }
  const cap = (r, flip) => { for (let j = 1; j < 7; j++) flip ? tri(r[0], r[j + 1], r[j]) : tri(r[0], r[j], r[j + 1]); };
  cap(rings[0], true);
  cap(rings[rings.length - 1], false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

/** Striscia piatta a colori: accumula quadrilateri e produce una mesh sola. */
export class FlatPaint {
  pos = [];
  col = [];
  quad(a, b, c, d, color) {
    const k = new THREE.Color(color);
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(k.r, k.g, k.b);
    }
  }
  geometry(normals = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (normals) g.computeVertexNormals();
    return g;
  }
}
