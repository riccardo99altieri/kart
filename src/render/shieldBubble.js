import * as THREE from 'three';
import { ITEM } from '../sim/config.js';

// Bolla dello scudo: un ellissoide trasparente che brilla sul bordo come una bolla di sapone.
// Al centro si vede quasi solo il kart, così non copre la strada a chi guida.

const VERT = `
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vP = position;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `
uniform vec3 uA;
uniform vec3 uB;
uniform float uTime;
uniform float uAlpha;
uniform float uFlash;
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
void main() {
  float rim = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.1);
  // riflessi che scorrono sulla superficie
  float sh = 0.5 + 0.5 * sin(vP.y * 5.5 + vP.x * 3.0 - uTime * 1.8);
  vec3 c = mix(uA, uB, sh);
  float a = (0.11 + 0.8 * rim + 0.2 * sh * rim + uFlash * (0.4 + 0.5 * rim)) * uAlpha;
  gl_FragColor = vec4(mix(c, vec3(1.0), uFlash * 0.55 + rim * 0.22), a);
  #include <colorspace_fragment>
}`;

const COLORS = {
  normal: ['#5fd0ff', '#c4a3ff'],
  strong: ['#ffe14a', '#ff8a3d'],
};

let sharedGeo = null;
const geo = () => (sharedGeo ??= new THREE.SphereGeometry(1, 32, 22));

export class ShieldBubble {
  constructor(parent) {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uA: { value: new THREE.Color(COLORS.normal[0]) },
        uB: { value: new THREE.Color(COLORS.normal[1]) },
        uTime: { value: 0 },
        uAlpha: { value: 1 },
        uFlash: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo(), this.material);
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
    this.t = Math.random() * 9;
    this.amt = 0; // 0 = spento, 1 = acceso (entra e esce con un rimbalzo)
    this.flash = 0;
    this.strong = null;
  }

  /** Un colpo è stato parato: la bolla lampeggia e si gonfia per un attimo. */
  hit() {
    this.flash = 1;
  }

  /** `size`: dimensione attuale del kart (scala del modello × rimpicciolimento). */
  update(k, size, dt) {
    this.t += dt;
    const on = k.shield > 0;
    this.amt += ((on ? 1 : 0) - this.amt) * Math.min(1, (on ? 12 : 20) * dt);
    if (!on && this.amt < 0.01) this.amt = 0;
    this.flash = Math.max(0, this.flash - dt * 2.6);
    const { mesh, material } = this;
    mesh.visible = this.amt > 0;
    if (!mesh.visible) return;

    const strong = k.shieldMax > ITEM.shield.t + 0.5;
    if (strong !== this.strong) {
      this.strong = strong;
      const [a, b] = COLORS[strong ? 'strong' : 'normal'];
      material.uniforms.uA.value.set(a);
      material.uniforms.uB.value.set(b);
    }
    // lo scudo forte con un solo colpo rimasto sfarfalla; negli ultimi secondi lo fanno tutti
    const last = strong && k.shieldHits <= 1 ? 0.3 : 0;
    const dying = k.shield < 4 ? 0.45 * (0.5 + 0.5 * Math.sin(this.t * 16)) : 0;
    material.uniforms.uTime.value = this.t;
    material.uniforms.uFlash.value = this.flash;
    material.uniforms.uAlpha.value = (1 - dying - last * (0.5 + 0.5 * Math.sin(this.t * 11))) * Math.min(1, this.amt * 1.4);

    // entra gonfiandosi, respira piano, al colpo si dilata di un soffio e quando scoppia si allarga svanendo
    const base = on ? this.amt : 1 + (1 - this.amt) * 0.35;
    const grow = base * (1 + 0.04 * Math.sin(this.t * 3.4)) + this.flash * 0.14;
    mesh.position.set(0, 0.64 * size, 0.04 * size);
    mesh.scale.set(1.18 * size * grow, 1.02 * size * grow, 1.72 * size * grow);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.material.dispose();
  }
}
