import * as THREE from 'three';
import { merge, part, toon } from './geo.js';

const INK = '#241b3d';
const CREAM = '#fff3d6';
const SILVER = '#c8d2e6';

export const ITEM_COLOR = {
  oil: '#4b2f8f',
  green: '#2dff6a',
  red: '#ff2d4a',
  blue: '#2f8bff',
  nitro: '#ff6a1f',
  energy: '#12c4b4',
  plane: '#ffd21f',
  spring: '#ff3d55',
  lightning: '#ffd21f',
  plug: '#b23cff',
  tyres: '#7bd321',
  shield: '#2fb4ff',
  shield2: '#ffd21f',
};

export const ITEM_USE_STYLE = {
  shield: 'up',
  shield2: 'up',
  green: 'forward',
  red: 'forward',
  blue: 'forward',
  oil: 'back',
  nitro: 'up',
  energy: 'up',
  plane: 'up',
  spring: 'up',
  lightning: 'up',
  plug: 'up',
  tyres: 'up',
};

let sharedToon = null;
const bodyCache = new Map();
const glowGeoCache = new Map();
const glowMatCache = new Map();

const getToonMat = () => (sharedToon ??= toon());

const getGlowMat = (color, opacity = 0.55) => {
  const key = `${color}:${opacity}`;
  if (!glowMatCache.has(key)) {
    glowMatCache.set(key, new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
  }
  return glowMatCache.get(key);
};

function makeLaserGeo(color, coreColor, extra = []) {
  const parts = [
    part(new THREE.CapsuleGeometry(0.088, 0.2, 6, 12), color, { r: [Math.PI / 2, 0, 0] }),
    part(new THREE.CapsuleGeometry(0.052, 0.24, 5, 10), coreColor, { r: [Math.PI / 2, 0, 0] }),
    part(new THREE.TorusGeometry(0.09, 0.016, 6, 14), INK, { p: [0, 0, -0.06] }),
    part(new THREE.TorusGeometry(0.09, 0.016, 6, 14), INK, { p: [0, 0, 0.06] }),
    ...extra,
  ];
  const g = merge(parts);
  g.rotateX(-0.22);
  return g;
}

/** Stemma a scudo, largo `w` e alto `h`, centrato sull'origine. */
function makeShieldShapeGeo(w, h, depth, bevel) {
  const s = new THREE.Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(0, y);
  s.lineTo(x, y * 0.72);
  s.lineTo(x, -y * 0.05);
  s.bezierCurveTo(x, -y * 0.58, x * 0.5, -y * 0.86, 0, -y);
  s.bezierCurveTo(-x * 0.5, -y * 0.86, -x, -y * 0.58, -x, -y * 0.05);
  s.lineTo(-x, y * 0.72);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

function makeBoltShapeGeo(depth, bevel) {
  const s = new THREE.Shape();
  s.moveTo(0.03, 0.19);
  s.lineTo(-0.12, 0.01);
  s.lineTo(-0.01, 0.01);
  s.lineTo(-0.06, -0.18);
  s.lineTo(0.12, -0.01);
  s.lineTo(0.01, -0.01);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

const BUILDERS = {
  oil() {
    const body = merge([
      // pancia bulbosa + collo dell'ampolla d'olio
      part(new THREE.SphereGeometry(0.135, 14, 10), '#2c1d54', { p: [0, -0.01, 0], s: [1.05, 0.96, 1.05] }),
      part(new THREE.CylinderGeometry(0.055, 0.095, 0.13, 12), '#2c1d54', { p: [0, 0.11, 0] }),
      part(new THREE.TorusGeometry(0.126, 0.024, 6, 16), '#19b5c9', { p: [0, 0.01, 0], r: [Math.PI / 2, 0, 0] }),
      part(new THREE.SphereGeometry(0.065, 10, 8), '#5d3bbf', { p: [-0.05, 0.02, -0.07], s: [1.1, 0.8, 0.8] }),
      part(new THREE.CylinderGeometry(0.066, 0.066, 0.045, 12), '#ffd21f', { p: [0, 0.185, 0] }),
    ]);
    return { body };
  },

  green() {
    const body = makeLaserGeo('#1fd65a', '#d8ffe2');
    const glow = new THREE.CapsuleGeometry(0.125, 0.24, 6, 12);
    glow.rotateX(Math.PI / 2 - 0.22);
    return { body, glow, glowColor: '#2dff6a', glowOpacity: 0.45 };
  },

  red() {
    const body = makeLaserGeo('#ff2d4a', '#ffdbe0', [
      part(new THREE.CylinderGeometry(0.096, 0.096, 0.05, 14), CREAM, { r: [Math.PI / 2, 0, 0] }),
    ]);
    const glow = new THREE.CapsuleGeometry(0.125, 0.24, 6, 12);
    glow.rotateX(Math.PI / 2 - 0.22);
    return { body, glow, glowColor: '#ff2d4a', glowOpacity: 0.45 };
  },

  blue() {
    const body = makeLaserGeo('#2f8bff', '#dbebff', [
      // coroncina dorata sopra il laser blu
      part(new THREE.CylinderGeometry(0.062, 0.048, 0.05, 8), '#ffd21f', { p: [0, 0.105, -0.01] }),
      part(new THREE.ConeGeometry(0.022, 0.045, 5), '#ffd21f', { p: [-0.036, 0.145, -0.01] }),
      part(new THREE.ConeGeometry(0.022, 0.055, 5), '#ffd21f', { p: [0, 0.15, -0.01] }),
      part(new THREE.ConeGeometry(0.022, 0.045, 5), '#ffd21f', { p: [0.036, 0.145, -0.01] }),
    ]);
    const glow = new THREE.CapsuleGeometry(0.13, 0.24, 6, 12);
    glow.rotateX(Math.PI / 2 - 0.22);
    return { body, glow, glowColor: '#2f8bff', glowOpacity: 0.48 };
  },

  nitro() {
    const body = merge([
      part(new THREE.CylinderGeometry(0.095, 0.1, 0.23, 14), '#ff6a1f', { p: [0, 0.01, 0] }),
      part(new THREE.SphereGeometry(0.095, 14, 8), '#ff6a1f', { p: [0, 0.125, 0], s: [1, 0.65, 1] }),
      part(new THREE.CylinderGeometry(0.102, 0.102, 0.055, 14), CREAM, { p: [0, 0.01, 0] }),
      part(new THREE.CylinderGeometry(0.055, 0.055, 0.055, 12), SILVER, { p: [0, 0.195, 0] }),
      part(new THREE.TorusGeometry(0.1, 0.015, 6, 14), INK, { p: [0, -0.1, 0], r: [Math.PI / 2, 0, 0] }),
    ]);
    return { body };
  },

  energy() {
    const body = merge([
      part(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 14), '#12c4b4', { p: [0, 0.02, 0] }),
      part(new THREE.CylinderGeometry(0.094, 0.094, 0.032, 14), SILVER, { p: [0, 0.15, 0] }),
      part(new THREE.CylinderGeometry(0.094, 0.094, 0.032, 14), SILVER, { p: [0, -0.11, 0] }),
      part(new THREE.CylinderGeometry(0.097, 0.097, 0.055, 14), '#ffe14a', { p: [0, 0.02, 0] }),
      part(new THREE.BoxGeometry(0.045, 0.14, 0.2), '#ffe14a', { p: [0, 0.02, 0], r: [0, 0, -0.25] }),
    ]);
    return { body };
  },

  plane() {
    const body = merge([
      part(new THREE.CapsuleGeometry(0.055, 0.22, 5, 10), '#ffd21f', { r: [Math.PI / 2, 0, 0] }),
      part(new THREE.BoxGeometry(0.34, 0.025, 0.09), '#ffd21f', { p: [0, 0, 0.02] }),
      part(new THREE.BoxGeometry(0.15, 0.02, 0.055), '#ffd21f', { p: [0, 0.02, -0.13] }),
      part(new THREE.BoxGeometry(0.024, 0.08, 0.06), '#ffd21f', { p: [0, 0.055, -0.13] }),
      part(new THREE.SphereGeometry(0.046, 10, 8), '#2f8bff', { p: [0, 0.042, 0.03], s: [0.85, 0.75, 1.3] }),
      part(new THREE.SphereGeometry(0.03, 8, 6), INK, { p: [0, 0, 0.165] }),
      part(new THREE.BoxGeometry(0.14, 0.024, 0.015), INK, { p: [0, 0, 0.185], r: [0, 0, 0.55] }),
    ]);
    body.rotateX(-0.22);
    return { body };
  },

  spring() {
    const body = merge([
      part(new THREE.CylinderGeometry(0.11, 0.11, 0.042, 14), '#ff3d55', { p: [0, -0.11, 0] }),
      part(new THREE.CylinderGeometry(0.11, 0.11, 0.042, 14), '#ff3d55', { p: [0, 0.14, 0] }),
      part(new THREE.TorusGeometry(0.082, 0.022, 7, 16), SILVER, { p: [0, -0.05, 0], r: [Math.PI / 2 + 0.12, 0, 0] }),
      part(new THREE.TorusGeometry(0.082, 0.022, 7, 16), SILVER, { p: [0, 0.015, 0], r: [Math.PI / 2 - 0.12, 0, 0] }),
      part(new THREE.TorusGeometry(0.082, 0.022, 7, 16), SILVER, { p: [0, 0.08, 0], r: [Math.PI / 2 + 0.12, 0, 0] }),
    ]);
    return { body };
  },

  lightning() {
    const outer = makeBoltShapeGeo(0.048, 0.014);
    const inner = makeBoltShapeGeo(0.062, 0.008);
    inner.scale(0.68, 0.78, 1);
    const body = merge([
      part(outer, '#ffd21f', { p: [0, 0.03, 0] }),
      part(inner, '#fff59d', { p: [0, 0.03, 0] }),
    ]);
    const glow = new THREE.SphereGeometry(0.165, 10, 8);
    glow.translate(0, 0.03, 0);
    return { body, glow, glowColor: '#ffe94a', glowOpacity: 0.45, unlit: true };
  },

  plug() {
    const body = merge([
      part(new THREE.CylinderGeometry(0.052, 0.046, 0.075, 10), '#8f84b5', { p: [0, -0.07, 0] }),
      part(new THREE.CylinderGeometry(0.082, 0.082, 0.055, 6), SILVER, { p: [0, -0.005, 0] }),
      part(new THREE.CylinderGeometry(0.056, 0.066, 0.115, 12), CREAM, { p: [0, 0.08, 0] }),
      part(new THREE.CylinderGeometry(0.036, 0.036, 0.045, 10), SILVER, { p: [0, 0.155, 0] }),
      part(new THREE.SphereGeometry(0.05, 10, 8), '#b23cff', { p: [0, 0.205, 0] }),
    ]);
    const glow = new THREE.SphereGeometry(0.1, 10, 8);
    glow.translate(0, 0.205, 0);
    return { body, glow, glowColor: '#b23cff', glowOpacity: 0.58 };
  },

  tyres() {
    const lugs = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return part(new THREE.BoxGeometry(0.095, 0.044, 0.048), '#7bd321', {
        p: [0, Math.cos(a) * 0.132, Math.sin(a) * 0.132],
        r: [a, 0, 0],
      });
    });
    const body = merge([
      part(new THREE.TorusGeometry(0.105, 0.045, 8, 16), '#2f7d1d', { r: [0, Math.PI / 2, 0] }),
      part(new THREE.CylinderGeometry(0.072, 0.072, 0.085, 12), CREAM, { r: [0, 0, Math.PI / 2] }),
      part(new THREE.CylinderGeometry(0.034, 0.034, 0.095, 10), INK, { r: [0, 0, Math.PI / 2] }),
      ...lugs,
    ]);
    body.rotateY(0.45);
    return { body };
  },

  shield() {
    const body = merge([
      part(makeShieldShapeGeo(0.27, 0.32, 0.04, 0.012), '#2fb4ff', { p: [0, 0.02, 0] }),
      part(makeShieldShapeGeo(0.17, 0.2, 0.05, 0.006), '#a9e4ff', { p: [-0.012, 0.03, 0] }),
    ]);
    const glow = new THREE.SphereGeometry(0.22, 12, 10);
    glow.translate(0, 0.02, 0);
    return { body, glow, glowColor: '#5fd0ff', glowOpacity: 0.34 };
  },

  shield2() {
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.032 : 0.07;
      star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    star.closePath();
    const body = merge([
      part(makeShieldShapeGeo(0.3, 0.36, 0.045, 0.014), '#ffd21f', { p: [0, 0.02, 0] }),
      part(makeShieldShapeGeo(0.2, 0.25, 0.06, 0.006), '#7b3dff', { p: [0, 0.03, 0] }),
      part(new THREE.ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: false }), CREAM, { p: [0, 0.045, 0.035] }),
    ]);
    const glow = new THREE.SphereGeometry(0.25, 12, 10);
    glow.translate(0, 0.02, 0);
    return { body, glow, glowColor: '#ffd21f', glowOpacity: 0.36 };
  },
};

function getSpec(type) {
  if (!bodyCache.has(type)) {
    const spec = (BUILDERS[type] ?? BUILDERS.nitro)();
    bodyCache.set(type, spec);
    if (spec.glow) glowGeoCache.set(type, spec.glow);
  }
  return bodyCache.get(type);
}

/** Restituisce un gruppo 3D centrato sulla presa del guanto, riusando geometrie e materiali condivisi. */
export function createItemMesh(type) {
  const spec = getSpec(type);
  const group = new THREE.Group();
  const mat = spec.unlit
    ? (glowMatCache.get(`unlit:${type}`) ?? (() => {
        const m = new THREE.MeshBasicMaterial({ vertexColors: true });
        glowMatCache.set(`unlit:${type}`, m);
        return m;
      })())
    : getToonMat();
  group.add(new THREE.Mesh(spec.body, mat));
  if (spec.glow) {
    const halo = new THREE.Mesh(glowGeoCache.get(type), getGlowMat(spec.glowColor, spec.glowOpacity));
    group.add(halo);
    group.userData.glow = halo;
    group.userData.glowOpacity = spec.glowOpacity;
  }
  return group;
}
