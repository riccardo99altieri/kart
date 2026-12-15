import * as THREE from 'three';

/** Secondi tra l'uso del fulmine e la scarica sui kart: il tempo che il cielo ha per scurirsi. */
export const STRIKE_DELAY = 0.16;

/** Durata del lampo (s) e buio massimo del cielo: li usano sia la scena sia i lampi sulla tela della HUD. */
export const STORM_LENGTH = 0.75;
const STORM_DARK = 0.58;

/** Quanto è buia la scena `t` secondi dopo l'uso del fulmine (0 = niente, 1 = buio massimo). */
export function stormDark(t) {
  if (t < 0 || t >= STORM_LENGTH) return 0;
  const rise = 1 - (1 - Math.min(1, t / 0.09)) ** 2;
  return rise * Math.min(1, (STORM_LENGTH - t) / (STORM_LENGTH - 0.42)) * STORM_DARK;
}

/**
 * Velo scuro a schermo intero, in alto più denso che in basso: sta dentro la scena, così
 * i fulmini e le scintille (disegnati dopo) restano luminosi mentre tutto il resto si spegne.
 */
export function makeDim(parent) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { amount: { value: 0 } },
    vertexShader: 'varying float up; void main() { up = position.y * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float amount; varying float up; void main() { gl_FragColor = vec4(0.03, 0.016, 0.125, amount * mix(0.72, 1.0, up)); }',
    transparent: true, depthTest: false, depthWrite: false, fog: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  parent.add(mesh);
  return mesh;
}

const MAX_V = 30000; // vertici disponibili in un fotogramma (sette fulmini e otto kart elettrizzati ne usano circa metà)
const HALO = [0.3, 0.55, 1];
// triangoli tra un punto e il successivo: coppie (0 = punto i, 1 = punto i+1; bordo 0/1/2)
const QUADS = [
  [0, 0, 0, 1, 1, 1], [0, 0, 1, 1, 1, 0],
  [0, 1, 0, 2, 1, 2], [0, 1, 1, 2, 1, 1],
];

/**
 * Fulmini e archi elettrici: nastri morbidi che guardano sempre la telecamera,
 * accumulati in un'unica mesh additiva (una sola chiamata di disegno).
 * Ogni tratto ha il centro caldo e i bordi spenti, così il bagliore sfuma da solo.
 * Si ridisegna tutto a ogni fotogramma: `begin`, poi `glow` quante volte serve, poi `end`.
 */
export class Bolts {
  constructor(parent) {
    this.pos = new Float32Array(MAX_V * 3);
    this.col = new Float32Array(MAX_V * 3);
    this.tmp = new Float32Array(64 * 10);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    parent.add(this.mesh);
    this.cam = new THREE.Vector3();
    this.n = 0;
    this.shown = 0;
  }

  begin(cam) {
    this.cam.copy(cam);
    this.n = 0;
  }

  /** Aggiunge un vertice del nastro: `part` 0 = bordo sinistro, 1 = centro, 2 = bordo destro. */
  push(i, part, r, g, b) {
    const { tmp, pos, col } = this;
    const o = i * 10 + part * 3;
    const v = this.n++ * 3;
    pos[v] = tmp[o];
    pos[v + 1] = tmp[o + 1];
    pos[v + 2] = tmp[o + 2];
    const f = part === 1 ? tmp[i * 10 + 9] : 0;
    col[v] = r * f;
    col[v + 1] = g * f;
    col[v + 2] = b * f;
  }

  /**
   * `p`: n punti [x, y, z, …]; `w`: mezza larghezza; `rgb`: colore al centro.
   * Con `taper` le estremità si spengono (archi); a distanza i nastri s'ingrossano appena, per restare visibili.
   */
  ribbon(p, n, w, r, g, b, taper = false) {
    if (n < 2 || n > 64 || this.n + (n - 1) * 12 > MAX_V) return;
    const { cam, tmp } = this;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const a = Math.max(0, i - 1) * 3, c = Math.min(n - 1, i + 1) * 3;
      const dx = p[c] - p[a], dy = p[c + 1] - p[a + 1], dz = p[c + 2] - p[a + 2];
      const vx = cam.x - p[o], vy = cam.y - p[o + 1], vz = cam.z - p[o + 2];
      const sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
      const len = Math.hypot(sx, sy, sz);
      const edge = taper ? Math.sin((Math.PI * i) / (n - 1)) ** 0.6 : 1;
      const k = len > 1e-6 ? (w * (1 + Math.hypot(vx, vy, vz) * 0.006) * edge) / len : 0;
      const t = i * 10;
      tmp[t] = p[o] - sx * k; tmp[t + 1] = p[o + 1] - sy * k; tmp[t + 2] = p[o + 2] - sz * k;
      tmp[t + 3] = p[o]; tmp[t + 4] = p[o + 1]; tmp[t + 5] = p[o + 2];
      tmp[t + 6] = p[o] + sx * k; tmp[t + 7] = p[o + 1] + sy * k; tmp[t + 8] = p[o + 2] + sz * k;
      tmp[t + 9] = edge;
    }
    for (let i = 0; i + 1 < n; i++) {
      for (const q of QUADS) {
        for (let v = 0; v < 6; v += 2) this.push(i + q[v], q[v + 1], r, g, b);
      }
    }
  }

  /** Un fulmine: alone azzurro largo e anima bianca stretta. */
  glow(p, n, w, k = 1, taper = false, halo = HALO) {
    if (k <= 0) return;
    this.ribbon(p, n, w * 3.4, halo[0] * k * 0.8, halo[1] * k * 0.8, halo[2] * k * 0.8, taper);
    this.ribbon(p, n, w, k * 0.96, k * 0.98, k, taper);
  }

  end() {
    const { geo, n } = this;
    if (n === 0 && this.shown === 0) return;
    const upto = Math.max(n, this.shown) * 3;
    for (const a of [geo.attributes.position, geo.attributes.color]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, upto);
      a.needsUpdate = true;
    }
    geo.setDrawRange(0, n);
    this.mesh.visible = n > 0;
    this.shown = n;
  }
}
