import * as THREE from 'three';
import { makeRng } from '../sim/util.js';
import { cupModel } from './cups.js';
import { merge, part, toon } from './geo.js';
import { KartView } from './kartView.js';
import {
  additive, alive, animate, ball, box, Cloth, clothMaterial, cone, cyl, drift, ease, fireworks, glowMesh, hotAirBalloons, ico, jets, placed,
  scatter, sign, skyClouds, skyDiscs, skyDome, skyAdd, still, TAU, toonMesh,
} from './scenery.js';
import { IDLE, lights } from './stage.js';

// La premiazione: la telecamera parte da lontano, si infila nella folla che urla e arriva davanti ai tre kart sul podio.
// Il podio sta nell'origine e guarda verso +z, da dove arriva la telecamera.

const DECK = 1.2; // altezza del palco
/** Gradini: [x, altezza, colore, fascia]; l'indice è il posto. */
const STEPS = [null, [0, 2.3, '#ffd21f', '#d99a00'], [-3.75, 1.45, '#cfd8ea', '#8f9bb8'], [3.75, 0.95, '#e2935a', '#a65f2c']];

const LOOKS = {
  gita: {
    title: 'FUORI PORTA', party: ['#ff3d55', '#ffd21f', '#3fd96b', '#27c6f5', '#ffffff'], drape: ['#e8364a', '#fff3d6'],
    sky: [[-0.08, '#ffe3b0'], [0.04, '#ffdca0'], [0.16, '#bfe4f5'], [0.4, '#6fbdf0'], [1, '#3a86dc']], fog: '#ffe0ae', floor: '#c9b48a', far: '#86c95c',
    sun: { dir: new THREE.Vector3(-0.42, 0.2, -0.88).normalize(), color: '#ffd078' }, discs: [[95, '#fff0b8', 0.35], [58, '#fffbe4', 1]], clouds: ['#ffd9a8', '#ffffff'],
    light: { sky: '#fff3da', ground: '#a98a70', hemi: 1.75, sun: '#ffe2ac', power: 2.2, pos: [-20, 46, 40] }, beam: 0.05,
  },
  sogni: {
    title: "SOGNI D'ORO", party: ['#ffd21f', '#b873ff', '#5ee6ff', '#ff6fc0', '#ffffff'], drape: ['#4a34b8', '#ffd21f'],
    sky: [[-0.08, '#7a4fc0'], [0.05, '#5a3cb0'], [0.2, '#33268c'], [0.5, '#1b1862'], [1, '#0d0d3c']], fog: '#6a48ba', floor: '#4b3d8f', far: '#8f7ce0',
    sun: { dir: new THREE.Vector3(0.46, 0.4, -0.8).normalize(), color: '#c8b0ff' }, discs: [[120, '#cbb8ff', 0.22], [88, '#e4dcff', 0.3], [64, '#fff6d0', 1]], clouds: ['#5a45b4', '#b7a2ff'],
    light: { sky: '#c9c2ff', ground: '#6a4aa8', hemi: 1.7, sun: '#fff0d0', power: 2, pos: [14, 46, 40] }, beam: 0.13,
  },
  corona: {
    title: 'CORONA FERREA', party: ['#ffd21f', '#ff3d55', '#ffffff', '#c22a5e', '#ff9f1c'], drape: ['#a3163f', '#ffd21f'],
    sky: [[-0.08, '#ffb877'], [0.04, '#ff9a6e'], [0.16, '#e2659a'], [0.4, '#7c4bb8'], [1, '#2f2a80']], fog: '#ff9f7a', floor: '#c79a8c', far: '#8f5f8a',
    sun: { dir: new THREE.Vector3(-0.3, 0.09, -0.95).normalize(), color: '#ffd27a' }, discs: [[130, '#ffd08a', 0.3], [86, '#ffe7a8', 0.55], [56, '#fffbe0', 1]], clouds: ['#b0508c', '#ffc79a'],
    light: { sky: '#ffdccb', ground: '#8a4a7a', hemi: 1.75, sun: '#ffd8a0', power: 2.2, pos: [-16, 44, 40] }, beam: 0.09,
  },
};

// --- il volo della telecamera ------------------------------------------------

/** [secondi, x, y, z]: da lontano, giù nella folla a zigzag, su davanti al podio. L'ultimo punto dipende dallo schermo. */
const FLY = [
  [0, 27, 31, 142], [1.7, 13, 19, 110], [3, -2.5, 6.6, 82], [3.9, -1.7, 2.7, 67], [5, 1.9, 2.1, 51], [6.1, -1.7, 2.1, 36], [7.1, 0.7, 2.5, 25],
];
export const FLY_TIME = 9.4;

/** Curva dolce che passa per tutti i punti agli istanti dati, e si ferma all'ultimo. */
function path(keys) {
  const slope = keys.map((k, i) => {
    const a = keys[i - 1], b = keys[i + 1];
    return i && b ? [1, 2, 3].map((q) => (b[q] - a[q]) / (b[0] - a[0])) : [0, 0, 0];
  });
  return (t, out) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1], d = b[0] - a[0], u = Math.min(1, Math.max(0, (t - a[0]) / d)), u2 = u * u, u3 = u2 * u;
    const v = [1, 2, 3].map((q) => a[q] * (2 * u3 - 3 * u2 + 1) + slope[i][q - 1] * d * (u3 - 2 * u2 + u) + b[q] * (3 * u2 - 2 * u3) + slope[i + 1][q - 1] * d * (u3 - u2));
    return out.set(...v);
  };
}

// --- la folla ----------------------------------------------------------------

// ogni punto sa di cos'è fatto, così la maglia prende il colore di chi la porta ma la faccia no
const FIXED = 0, SHIRT = 1, SKIN = 2, HAIR = 3;
const kind = (g, k, arm = 0) => {
  const n = g.attributes.position.count;
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(k), 1));
  g.setAttribute('aArm', new THREE.BufferAttribute(new Float32Array(n).fill(arm), 1));
  return g;
};
/** Un tifoso con le braccia alzate. `near`: quello che la telecamera sfiora, con la bocca spalancata. */
function fan(near) {
  const arm = (s) => {
    const m = new THREE.Matrix4().makeRotationZ(-s * 0.42).setPosition(s * 0.27, 0.95, 0.02);
    return [kind(cyl(0.07, 0.085, 0.62, '#ffffff', 0, 0.31, 0, near ? 6 : 4), SHIRT, s), kind(ico(0.1, '#ffffff', 0, 0.68, 0, [1, 1, 1], near ? 1 : 0), SKIN, s)].map((g) => g.applyMatrix4(m));
  };
  const parts = [
    kind(part(new THREE.CylinderGeometry(0.25, 0.34, 1.06, near ? 9 : 6, 1, true), '#ffffff', { p: [0, 0.53, 0] }), SHIRT),
    kind(near ? ball(0.3, '#ffffff', 0, 1.3, 0, [1, 1.05, 1], 12) : ico(0.31, '#ffffff', 0, 1.3, 0, [1, 1, 1], 0), SKIN),
    ...arm(1), ...arm(-1),
  ];
  const cap = part(new THREE.SphereGeometry(0.325, near ? 12 : 6, near ? 5 : 3, 0, TAU, 0, Math.PI * 0.52), '#ffffff', { p: [0, 1.34, -0.03], r: [-0.35, 0, 0] });
  parts.push(kind(cap, HAIR));
  if (near) {
    const face = (geo, c, x, y, z, s) => kind(part(geo, c, { p: [x, y, z], s }), FIXED);
    for (const x of [-0.11, 0.11]) parts.push(face(new THREE.SphereGeometry(0.045, 6, 5), '#241b3d', x, 1.37, 0.268, [0.85, 1.25, 0.5]));
    parts.push(face(new THREE.SphereGeometry(0.1, 8, 6), '#7a1230', 0, 1.2, 0.25, [0.95, 1.15, 0.5]), face(new THREE.SphereGeometry(0.06, 7, 5), '#ff7a8a', 0, 1.15, 0.285, [1, 0.6, 0.5]));
  }
  return merge(parts);
}
/** Saltano e agitano le braccia, ognuno coi suoi tempi. */
function fanMaterial(time) {
  const mat = animate(toon(), time, 'fan', `
    float hop = max(0., sin(uT * 7.5 + ph * 5.));
    float wave = sin(uT * 10. + ph * 7. + aArm);
    transformed.x += abs(aArm) * wave * .2 * max(0., position.y - .9);
    transformed.y += hop * .3 * step(.22, fract(ph * 1.7));
    transformed.x += sin(uT * 2.6 + ph) * position.y * .05;`, 'attribute float aKind, aArm;');
  const vertex = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    vertex(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
        float who = fract(instanceMatrix[3].x * 3.71 + instanceMatrix[3].z * 5.13);
        if (aKind < .5) vColor.rgb = color.rgb;
        else if (aKind > 2.5) vColor.rgb = who < .3 ? vec3(.05, .03, .03) : who < .6 ? vec3(.2, .08, .03) : who < .8 ? vec3(.75, .45, .12) : instanceColor.rgb;
        else if (aKind > 1.5) vColor.rgb = who < .55 ? vec3(1., .69, .48) : who < .8 ? vec3(.66, .36, .2) : vec3(.3, .14, .08);
      #endif`);
  };
  return mat;
}

const CHEERS = ['VAI!', 'EVVIVA!', 'FORZA!', 'BRAVI!', 'CHE GARA!', 'CIAO MAMMA', 'DERAPA!', 'ANCORA!', 'CAMPIONI'];

function crowd(group, time, fly, look, rng) {
  // dove passa la telecamera quando è bassa: là si lascia un varco appena sufficiente
  const lane = [], v = new THREE.Vector3();
  for (let t = 2.6; t <= FLY_TIME; t += 0.04) { fly(t, v); lane.push([v.x, v.y, v.z]); }
  const laneX = (z) => lane.reduce((a, b) => (Math.abs(b[2] - z) < Math.abs(a[2] - z) ? b : a))[0];
  const near = [], far = [], pick = () => look.party[Math.floor(rng() * look.party.length)], shirts = [...look.party, '#ff7a1f', '#3fd96b', '#2f8bff', '#ff8ac4'];
  for (let z = 15.5; z < 80; z += 1.22) for (let x = -18; x <= 18; x += 1.15) {
    if (rng() > 0.86) continue;
    const X = x + (rng() - 0.5) * 0.55, Z = z + (rng() - 0.5) * 0.5, off = X - laneX(Z), d = Math.abs(off);
    if (d < 0.92) continue;
    const color = shirts[Math.floor(rng() * shirts.length)], size = 1 + rng() * 0.3;
    // chi sta lungo il varco si gira verso la telecamera che arriva, gli altri guardano il podio
    if (d < 4.4 && Z > 24) near.push([X, 0, Z, size, -Math.sign(off) * (0.35 + rng() * 0.6), color]);
    else (d < 3 ? near : far).push([X, 0, Z, size, Math.atan2(-X, -Z) + (rng() - 0.5) * 0.5, color]);
  }
  // tribune ai lati, rivolte al viale
  const steps = [];
  for (const s of [-1, 1]) for (let r = 0; r < 6; r++) {
    const x = s * (21.5 + r * 1.9), top = 1.6 + r * 1.25;
    steps.push(box(1.92, top, 66, r & 1 ? look.drape[1] : look.drape[0], x, top / 2, 46));
    for (let z = 14; z < 79; z += 1.5) if (rng() < 0.82) far.push([x, top, z + rng() * 0.4, 1 + rng() * 0.25, -s * (Math.PI / 2 + 0.35) + (rng() - 0.5) * 0.4, shirts[Math.floor(rng() * shirts.length)]]);
  }
  group.add(toonMesh(steps));
  const mat = fanMaterial(time);
  group.add(scatter(fan(true), near, mat, 16), scatter(fan(false), far, mat, 26));

  // cartelli tenuti in alto lungo il varco, bandiere nel mucchio
  const boards = CHEERS.map((text, i) => {
    const z = 71 - i * 5.4, s = i % 2 ? 1 : -1, g = new THREE.Group(), w = 1.25 + text.length * 0.11;
    const b = sign(text, w, 0.75, { bg: i % 3 ? '#fff6ea' : look.party[i % 5 === 4 ? 0 : i % 5], fg: '#2b1b3f', edge: look.drape[0] });
    b.position.y = 2.5;
    b.position.z = 0.04;
    g.add(b, toonMesh([box(0.07, 1.5, 0.05, '#a8683a', 0, 1.7, 0), box(w + 0.06, 0.81, 0.04, '#a8683a', 0, 2.5, 0)]));
    g.position.set(laneX(z) + s * (1.75 + (i % 3) * 0.35), 0, z);
    g.rotation.y = -s * 0.32;
    group.add(g);
    return g;
  });
  const cloth = new Cloth(), poles = [];
  for (let i = 0; i < 26; i++) {
    const x = (i % 2 ? 1 : -1) * (5.5 + rng() * 11), z = 18 + i * 2.3, h = 3.6 + rng() * 1.6;
    poles.push(cyl(0.05, 0.06, h, '#fff3d6', x, h / 2, z, 5));
    cloth.flag(x, h - 1.3, z, Math.PI / 2, 2.1, 1.2, i % 3 ? [pick(), pick()] : look.drape);
  }
  for (let k = 0; k < 6; k++) cloth.bunting([-20, 9.5, 20 + k * 10], [20, 9.5, 20 + k * 10], look.party, 30, 2.6, 0.95);
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) poles.push(cyl(0.12, 0.16, 9.6, '#fff3d6', s * 20, 4.8, 20 + k * 10, 6));
  group.add(toonMesh(poles), cloth.mesh(clothMaterial(time)));

  // i flash di chi fotografa
  const flash = Array.from({ length: 14 }, () => {
    const m = still(new THREE.Mesh(new THREE.CircleGeometry(0.42, 4), additive({ color: '#ffffff', opacity: 0, fog: false })));
    group.add(m);
    return { m, t: rng() * 1.5 };
  });
  return (t, dt) => {
    boards.forEach((g, i) => { g.position.y = Math.abs(Math.sin(t * 5 + i * 1.3)) * 0.26; g.rotation.z = Math.sin(t * 6.3 + i * 2) * 0.09; });
    for (const f of flash) {
      f.t -= dt;
      if (f.t < 0) {
        f.t = 0.5 + Math.random() * 1.8;
        const side = Math.random() < 0.5 ? -1 : 1, up = Math.random() < 0.4;
        f.m.position.set(side * (up ? 22 + Math.random() * 6 : 3 + Math.random() * 13), up ? 4 + Math.random() * 6 : 1.9, 15 + Math.random() * 50);
        f.m.rotation.z = Math.random() * 3;
      }
      const u = Math.max(0, 1 - Math.abs(f.t - 0.12) / 0.1);
      f.m.material.opacity = u;
      f.m.scale.setScalar(0.6 + u);
    }
  };
}

// --- il palco ----------------------------------------------------------------

/** Numero in rilievo sul davanti del gradino. */
function numberPlate(text, size, bg) {
  const m = sign(text, size, size, { bg, fg: '#241b3d' });
  m.geometry.dispose();
  m.geometry = new THREE.CircleGeometry(size / 2, 36);
  return m;
}

function buildStage(group, cupId, look) {
  const [a, b] = look.drape, solid = [
    cyl(12.4, 12.8, DECK * 0.5, b, 0, DECK * 0.25, 0, 48), cyl(11.4, 11.8, DECK, a, 0, DECK / 2, 0, 48), cyl(11, 11, 0.06, '#fff3d6', 0, DECK + 0.02, 0, 48), cyl(10.4, 10.4, 0.06, '#5a3f9c', 0, DECK + 0.05, 0, 48),
  ];
  for (const s of STEPS.slice(1)) {
    const [x, h, c, dark] = s;
    solid.push(box(3.6, h, 3.5, c, x, DECK + h / 2, 0), box(3.78, 0.2, 3.68, '#fff6ea', x, DECK + h - 0.1, 0), box(3.78, 0.22, 3.68, dark, x, DECK + 0.11, 0));
  }
  // colonna della coppa, dietro al vincitore
  solid.push(cyl(1.5, 1.7, 0.5, b, 0, DECK + 0.25, -4.4, 24), cyl(1.15, 1.25, 4, '#fff6ea', 0, DECK + 2.4, -4.4, 20), cyl(1.55, 1.2, 0.45, b, 0, DECK + 4.5, -4.4, 24));
  // arco di tralicci col nome del Gran premio
  const truss = '#b9c2d6', bulbs = [];
  for (const s of [-1, 1]) {
    for (const [dx, dz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) solid.push(box(0.16, 14.3, 0.16, truss, s * 10.2 + dx, 7.15, -6 + dz));
    for (let y = 0.8; y < 14.3; y += 1.2) { solid.push(box(1.26, 0.1, 1.26, truss, s * 10.2, y, -6)); bulbs.push(ico(0.16, look.party[Math.round(y) % 5], s * 10.2, y, -5.2)); }
    solid.push(box(2, 0.5, 2, '#3d2c78', s * 10.2, 0.25, -6));
  }
  solid.push(box(21.6, 0.9, 1.2, truss, 0, 14.4, -6));
  for (let x = -10; x <= 10; x += 1) bulbs.push(ico(0.17, look.party[Math.abs(Math.round(x)) % 5], x, 13.8, -5.4));
  // sipario a strisce dietro
  for (let i = 0; i < 18; i++) solid.push(part(new THREE.CylinderGeometry(0.62, 0.7, 13.3, 8, 1, true), i & 1 ? a : new THREE.Color(a).multiplyScalar(0.8), { p: [-9.35 + i * 1.1, 7.05, -7.2] }));
  group.add(toonMesh(solid));
  const lamps = glowMesh(bulbs);
  group.add(lamps);
  const name = sign(look.title, 11, 1.9, { bg: '#2a1d52', fg: '#ffd21f', edge: '#ffd21f' });
  name.position.set(0, 14.6, -5.3);
  group.add(name);
  STEPS.forEach((s, place) => {
    if (!s) return;
    const n = numberPlate(String(place), Math.min(1.5, s[1] * 0.78), '#fff6ea');
    n.position.set(s[0], DECK + s[1] / 2, 1.87);
    group.add(n);
  });
  // la coppa gigante, coi raggi che le girano dietro
  const cup = cupModel(cupId);
  cup.position.set(0, DECK + 4.72, -4.4);
  cup.scale.setScalar(1.25);
  const rays = still(new THREE.Mesh(merge(Array.from({ length: 12 }, (_, i) => part(new THREE.CircleGeometry(5.6, 2, (i / 12) * TAU, Math.PI / 12), '#ffffff'))), additive({ color: '#ffe38a', opacity: 0.3 })));
  rays.position.set(0, DECK + 6.4, -6.1);
  group.add(cup, rays);
  return (t) => {
    cup.rotation.y = t * 0.7;
    cup.userData.update?.(t);
    rays.rotation.z = t * 0.2;
    lamps.material.color.setScalar(0.75 + 0.25 * Math.sin(t * 6));
  };
}

// --- lo sfondo, uno per Gran premio --------------------------------------------

function backdrop(cupId, group, sky, look, rng, parts) {
  const solid = [cyl(130, 130, 0.2, look.floor, 0, -0.1, 30, 48)];
  const dome = (x, z, r, h, c) => part(new THREE.SphereGeometry(1, 16, 7, 0, TAU, 0, Math.PI / 2), c, { p: [x, -1.5, z], s: [r, h, r] });
  if (cupId === 'gita') {
    for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + (i / 15 - 0.5) * 4.2, d = 120 + rng() * 45; solid.push(dome(Math.cos(a) * d, Math.sin(a) * d, 34 + rng() * 26, 12 + rng() * 15, ['#86c95c', '#a5d468', '#6fb54e', '#f0c552'][i % 4])); }
    for (let i = 0; i < 9; i++) { const x = -170 + i * 42 + rng() * 14, h = 58 + rng() * 38, z = -215 - rng() * 30; solid.push(cone(38, h, i & 1 ? '#8fa3cf' : '#7d92c4', x, h / 2 - 3, z, 6), cone(38 * 0.36, h * 0.36, '#ffffff', x, h * 0.82 - 2.6, z, 6)); }
    solid.push(part(new THREE.CircleGeometry(150, 40), '#4fbde0', { p: [190, 0.05, -90], r: [-Math.PI / 2, 0, 0] })); // il mare, di lato
    const tree = merge([cyl(0.4, 0.5, 2, '#7a4a2c', 0, 1, 0, 6), ball(1, '#3f9a50', 0, 5.6, 0, [1.5, 4.6, 1.5], 7)]), spots = [];
    for (let i = 0; i < 46; i++) { const a = -Math.PI / 2 + (rng() - 0.5) * 3.8, d = 48 + rng() * 60; spots.push([Math.cos(a) * d, 0, Math.sin(a) * d, 1 + rng() * 0.7, rng() * 6]); }
    group.add(scatter(tree, spots));
    parts.push(hotAirBalloons([[-46, 34, -70, '#ff3d55', '#fff3d6', 1.3], [38, 46, -95, '#2f8bff', '#ffd21f', 1.5], [70, 28, -50, '#3fd96b', '#fff3d6', 1.1], [-82, 52, -120, '#ff8ac4', '#ffffff', 1.6]]));
  } else if (cupId === 'sogni') {
    const dots = [];
    for (let i = 0; i < 420; i++) { const y = 0.05 + rng() * 0.95, a = rng() * TAU, q = Math.sqrt(1 - y * y), s = 1 + rng() * 2.2; const g = new THREE.CircleGeometry(s, 4); g.lookAt(new THREE.Vector3(-Math.cos(a) * q, -y, -Math.sin(a) * q)); dots.push(part(g, i % 4 ? '#ffffff' : look.party[i % 5], { p: [Math.cos(a) * q * 660, y * 660, Math.sin(a) * q * 660] })); }
    const stars = skyAdd(sky, merge(dots), { vertexColors: true, transparent: true }, -39.5);
    // un mare di nuvole tutto attorno
    const puff = merge([ball(3, '#b9a8ff', 0, 0, 0, [1.5, 0.75, 1], 9), ball(2.2, '#d9ceff', 2.6, 0.4, 0.4, [1.2, 0.8, 1], 9), ball(2, '#cabcff', -2.7, 0.3, 0, [1.2, 0.8, 1], 9), ball(1.8, '#efe9ff', 0.4, 1.7, 0.2, [1.3, 0.8, 1], 9)]), spots = [];
    for (let i = 0; i < 130; i++) { const a = rng() * TAU, d = 36 + rng() * 85, x = Math.cos(a) * d, z = Math.sin(a) * d; if (z > -9 && z < 125 && Math.abs(x) < 36) continue; spots.push([x, rng() * 1.6, z, 1.2 + rng() * 2, rng() * 6]); }
    group.add(scatter(puff, spots));
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * TAU) / 10, q = i % 2 ? 0.9 : 1.9; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
    const geo = part(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 1 }), '#ffd84d');
    const hung = Array.from({ length: 16 }, (_, i) => { const m = new THREE.Mesh(geo, toon({ emissive: '#7a5200' })), s = i % 2 ? 1 : -1; m.position.set(s * (15 + rng() * 26), 13 + rng() * 14, -26 + i * 6.5); m.scale.setScalar(0.6 + rng() * 0.8); group.add(m); return [m, m.position.y]; });
    parts.push((t) => { stars.material.opacity = 0.82 + 0.18 * Math.sin(t * 2); hung.forEach(([m, y], i) => { m.position.y = y + Math.sin(t * 1.1 + i) * 0.7; m.rotation.y = Math.sin(t * 0.8 + i * 1.7) * 0.8; }); });
  } else {
    // il castello in fondo, e le case col tetto rosso ai lati
    const wall = '#f4dcc4', shade = '#dcb9a4', roof = '#8f3a5c', lit = [], cloth = new Cloth();
    solid.push(box(86, 17, 12, wall, 0, 8.5, -66), box(88, 1.2, 13.4, shade, 0, 17.4, -66), box(26, 24, 15, wall, 0, 12, -65), box(28, 1.3, 16.6, shade, 0, 24.5, -65), cone(20, 11, roof, 0, 30.4, -65, 4, [0, Math.PI / 4, 0]));
    for (let x = -39; x <= 39; x += 6) for (const y of [4.6, 11.6]) lit.push(box(2.2, 3.7, 0.4, '#ffe28a', x, y, Math.abs(x) < 13 ? -57.4 : -59.9));
    for (const x of [-46, -24, 24, 46]) { const h = Math.abs(x) > 30 ? 28 : 34; solid.push(cyl(5, 5.6, h, wall, x, h / 2, -64, 12), cyl(6, 5, 1.8, shade, x, h, -64, 12), cone(6.8, 12, roof, x, h + 6.9, -64, 12), cyl(0.18, 0.18, 6, '#ffd21f', x, h + 15, -64, 5)); for (const y of [9, 18, 25]) lit.push(box(1.4, 2.8, 0.4, '#ffe28a', x, y, -58.7)); cloth.flag(x, h + 15.4, -64, Math.PI / 2, 5, 2.6, look.drape); }
    for (let i = 0; i < 18; i++) { const s = i % 2 ? 1 : -1, x = s * (46 + rng() * 14), z = -36 + i * 7.6, h = 9 + rng() * 9; solid.push(...placed([box(12, h, 12, ['#f0c9a0', '#e8a98a', '#f6dfc0', '#d98f7a'][i % 4], 0, h / 2, 0), cone(10, 5, '#b04a48', 0, h + 2.4, 0, 4, [0, Math.PI / 4, 0])], x, 0, z)); for (const dz of [-3, 0, 3]) for (let y = 3; y < h - 1; y += 3.6) lit.push(box(0.3, 1.7, 1.2, '#ffd98a', x - s * 6.1, y, z + dz)); }
    group.add(glowMesh(lit), cloth.mesh(clothMaterial(parts.time)));
  }
  group.add(toonMesh(solid));
}

export class PodiumView {
  /** `racers`: la classifica finale, dal primo; ognuno ha `build`, `color` e uno ha `isPlayer`. */
  constructor(stage, cupId, racers) {
    this.stage = stage;
    this.scene = new THREE.Scene();
    const look = (this.look = LOOKS[cupId]), rng = makeRng(77), time = { value: 0 }, group = (this.group = new THREE.Group());
    this.scene.fog = new THREE.Fog(look.fog, 70, 330);
    lights(this.scene, look.light);
    const sky = (this.sky = skyDome(look.sky, { R: 720, sun: { ...look.sun, pow: 12, mix: 0.7 } }));
    skyDiscs(sky, look.sun.dir, look.discs, 660);
    this.scene.add(sky, group);
    this.keys = [...FLY, [FLY_TIME, 0, 5, 17]];
    this.fit();
    const parts = [skyClouds(sky, { n: 13, R: 640, y: [60, 210], under: look.clouds[0], top: look.clouds[1] })];
    parts.time = time;
    backdrop(cupId, group, sky, look, rng, parts);
    parts.push(crowd(group, time, path(this.keys), look, rng), buildStage(group, cupId, look));
    parts.push(fireworks({ x: 0, z: -95, r: [10, 95], y: [42, 88], colors: look.party, bursts: 5, size: 2.6, power: 26 }));

    // fari che spazzano la piazza
    const beams = [[-10.2, 1], [10.2, -1], [-6, -1], [6, 1]].map(([x, k], i) => {
      const m = still(new THREE.Mesh(new THREE.CylinderGeometry(5.5, 0.35, 70, 14, 1, true).translate(0, 35, 0), additive({ color: look.party[i], opacity: look.beam, fog: false })));
      m.position.set(x, 13.9, -6);
      group.add(m);
      return (t) => m.rotation.set(0.5 + Math.sin(t * 0.6 * k + i) * 0.4, 0, Math.cos(t * 0.5 + i * 2) * 0.55);
    });
    parts.push(...beams);
    group.add(drift(time, { n: 800, size: 0.17, area: [44, 24, 44], colors: look.party, fall: 2.3, wind: [0.5, 0.3], petal: true, opacity: 1 }));
    // cannoni di coriandoli: sparano solo quando la telecamera arriva
    this.cannons = new THREE.Group();
    look.party.slice(0, 4).forEach((color, i) => this.cannons.add(jets(time, [-1, 1].map((s) => ({ x: s * (8.3 + i * 0.12), y: DECK, z: 3.2, h: 8.5 - i * 0.7, r: 3, n: 16, size: 0.13, color })), { mat: new THREE.MeshBasicMaterial() })));
    this.cannons.visible = false;
    group.add(this.cannons);
    alive(group, time, parts);

    // i tre kart sul podio; chi gioca, se è rimasto fuori, guarda dal palco
    this.karts = racers.slice(0, 3).map((r, i) => this.park(r, STEPS[i + 1][0], DECK + STEPS[i + 1][1], 0, [0.32, 0.5, -0.5][i], i + 1));
    const me = racers.findIndex((r) => r.isPlayer);
    if (me > 2) this.karts.push(this.park(racers[me], -6.6, DECK + 0.08, 4.4, 0.75, 0));
    this.t = 0;
    this.life = 0;
    this.aside = 0; // 1 = podio spostato a sinistra, per far posto al risultato
    this.pos = new THREE.Vector3();
    this.ahead = new THREE.Vector3();
    stage.camera.far = 900;
    stage.camera.clearViewOffset();
  }

  park(racer, x, y, z, h, place) {
    const view = new KartView(racer.build, racer.color), k = { ...IDLE };
    view.base *= 1.4; // più grandi del vero: qui le stelle sono loro
    view.addTo(this.scene);
    if (place === 1) k.item = { type: 'energy', count: 1 }; // il vincitore brinda
    return { view, k, x, y, z, h, place, ph: place * 1.9 };
  }

  /** Quanto stare lontani perché podio e coppa entrino nello schermo, col risultato di fianco. */
  fit() {
    const aspect = window.innerWidth / window.innerHeight, half = Math.tan((40 * Math.PI) / 360);
    const dist = Math.max(9.6 / 2 / half, 17.6 / 2 / half / aspect);
    this.keys.at(-1)[3] = dist + 1.5;
    this.fly = path(this.keys);
  }

  get arrived() { return this.t >= FLY_TIME - 0.7; }
  skip() { this.t = Math.max(this.t, FLY_TIME - 0.7); }

  update(dt) {
    // i primi fotogrammi sono lenti (la scheda grafica prepara la scena): il volo non deve partire a scatti
    const step = Math.min(dt, this.life < 0.1 ? 0.005 : 0.05);
    this.life += step;
    this.t += step;
    const { t, pos, ahead } = this, cam = this.stage.camera, done = ease((t - FLY_TIME + 1.4) / 1.6);
    this.fit();
    this.fly(t, pos);
    this.fly(t + 0.8, ahead);
    // arrivati, si dondola piano davanti al podio
    const calm = ease((t - FLY_TIME) / 3), sway = Math.sin((t - FLY_TIME) * 0.35) * calm;
    cam.up.set(0, 1, 0);
    cam.position.set(pos.x + sway * 2.2, pos.y + sway * sway * 0.3, pos.z);
    // nella folla lo sguardo segue il varco, poi si fissa sul podio
    const low = ease((t - 2.4) / 1.2) * (1 - ease((t - 6.4) / 1.6));
    cam.lookAt(ahead.x * 0.75 * low, 5.35 - 2.55 * low, -1 + (pos.z - 15) * low);
    cam.rotateZ(Math.sin(t * 2.9) * 0.035 * low);
    cam.fov = 40 + 22 * ease(t / 2.4) * (1 - ease((t - 6.6) / 2.2));
    const w = window.innerWidth, h = window.innerHeight;
    cam.setViewOffset(w, h, w * 0.17 * done, 0, w, h);
    cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position);

    this.cannons.visible = this.arrived;
    for (const q of this.karts) {
      const beat = Math.sin(this.life * 6.5 + q.ph), hop = q.place ? Math.max(0, beat) * (q.place === 1 ? 0.42 : 0.24) : 0;
      Object.assign(q.k, { air: hop > 0.02, vy: 0, steer: Math.sin(this.life * 3 + q.ph) * (q.place ? 0.5 : 0.15) });
      q.view.update(q.k, { x: q.x, y: q.y + hop, z: q.z, h: q.h + (q.place === 1 ? Math.sin(this.life * 0.8) * 0.3 : 0), gy: q.y }, step);
    }
    this.group.userData.update(step, cam.position);
    this.stage.render(this.scene);
  }

  dispose() {
    this.stage.camera.clearViewOffset();
    this.stage.camera.up.set(0, 1, 0);
    for (const q of this.karts) q.view.dispose();
    this.scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
}
