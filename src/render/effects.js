import * as THREE from 'three';
import { merge, part, toon } from './geo.js';
import { createItemMesh } from './itemModels.js';
import { Bolts, makeDim } from './lightning.js';

const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const C = new THREE.Color();
const C3 = new THREE.Vector3();
const SPOT = new THREE.Vector3(), FWD = new THREE.Vector3(), OVER = new THREE.Vector3(), WORLD = new THREE.Vector3();
const HELD = new THREE.Quaternion(), WORLD_Q = new THREE.Quaternion();

/** Particelle in un'unica mesh istanziata: una sola chiamata di disegno per tipo. */
class Particles {
  constructor(scene, geo, material, max) {
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.items = Array.from({ length: max }, () => ({ t: 0, life: 0 }));
    this.next = 0;
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, C.set('#fff'));
    }
    scene.add(this.mesh);
  }
  add(x, y, z, { vx = 0, vy = 0, vz = 0, size = 0.3, grow = 0, life = 0.5, color = '#fff', g = 0, floor = 0.05 }) {
    const i = this.next;
    this.next = (i + 1) % this.items.length;
    Object.assign(this.items[i], { x, y, z, vx, vy, vz, size, grow, life, t: 0, g, floor, live: true });
    this.mesh.setColorAt(i, C.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    this.items.forEach((p, i) => {
      if (!p.live) return;
      p.t += dt;
      if (p.t >= p.life) {
        p.live = false;
        this.mesh.setMatrixAt(i, hidden);
        return;
      }
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y = Math.max(p.floor, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const u = p.t / p.life;
      const s = (p.size + p.grow * u) * (1 - u * u);
      this.mesh.setMatrixAt(i, M.makeScale(s, s, s).setPosition(p.x, p.y, p.z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export const LASER_COLOR = { green: '#2dff6a', red: '#ff2d4a', blue: '#2f8bff' };

const OIL_H = 1.0; // altezza della macchia d'olio al centro (m), prima di rimpicciolirla
const OIL_SIZE = [0.72, 0.85, 0.72]; // quanto è grande davvero: larghezza e altezza
// La macchia lasciata dietro, in secondi da quando si usa: l'ampolla lascia la mano, vola fino a terra e si spiaccica.
// La propria resta un attimo lì, appena dietro al kart, e solo dopo scivola via verso il suo posto vero: lasciata
// subito dov'è uscirebbe dall'inquadratura in un decimo di secondo e sembrerebbe sparire.
const OIL_TOSS = { release: 0.12, land: 0.42, stay: 1.05, gone: 1.35 };
const OIL_LAND_OTHERS = 0.25; // le altre si vedono per quello che sono: subito al loro posto
const OIL_NEAR = 1.45; // metri dietro al centro del proprio kart dove si spiaccica

// fulmine dal cielo sul kart colpito, e archi che girano attorno a chi è rimpicciolito
const BOLT_H = 46; // altezza da cui cala
const BOLT_N = 13; // punti del tronco
const FORK_N = 5; // punti di ogni ramificazione
const FORKS = 3;
const STRIKE_LIFE = 0.55;
const ARC_N = 11;
const ARC_MAX = 5;
const ELEC = ['#bfe6ff', '#ffe94a'];
const P = new Float32Array(64 * 3);

/** Ridisegna lo zig-zag del fulmine; gli scostamenti sono relativi al punto colpito. */
function genBolt(s) {
  const m = s.main;
  let jx = 0, jz = 0;
  for (let i = 0; i < BOLT_N; i++) {
    const u = i / (BOLT_N - 1); // 0 = cielo, 1 = kart
    jx = jx * 0.4 + (Math.random() - 0.5) * 5.2;
    jz = jz * 0.4 + (Math.random() - 0.5) * 5.2;
    const env = (1 - u) ** 0.6; // vicino al kart il tracciato si chiude sul bersaglio
    m[i * 3] = jx * env;
    m[i * 3 + 1] = BOLT_H * (1 - u);
    m[i * 3 + 2] = jz * env;
  }
  for (const f of s.forks) {
    const i = 1 + Math.floor(Math.random() * 8);
    let a = Math.random() * 6.28, x = m[i * 3], y = m[i * 3 + 1], z = m[i * 3 + 2];
    f.set([x, y, z]);
    for (let j = 1; j < FORK_N; j++) {
      a += (Math.random() - 0.5) * 1.2;
      const step = 1.6 + Math.random() * 1.8;
      x += Math.cos(a) * step;
      z += Math.sin(a) * step;
      y = Math.max(0.4, y - 1.8 - Math.random() * 2.6);
      f.set([x, y, z], j * 3);
    }
  }
}

export class Effects {
  /** `boxCount`: quanti cubi strumento disegnare (nella prova a tempo sono zero, anche se il circuito ne ha). */
  constructor(scene, track, boxCount = track.boxes.length) {
    this.loop = track.loop; // giro della morte: olio e laser vanno orientati sull'anello
    this.group = new THREE.Group();
    scene.add(this.group);
    const g = this.group;
    this.smoke = new Particles(g, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false }), 220);
    this.sparks = new Particles(g, new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), 320);
    this.drops = new Particles(g, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), 160); // gocce d'olio, piene

    // sgommate: rettangoli scuri a terra, riusati a rotazione
    const mark = new THREE.PlaneGeometry(0.26, 1).rotateX(-Math.PI / 2);
    this.skids = new THREE.InstancedMesh(mark, new THREE.MeshBasicMaterial({ color: '#2a2140', transparent: true, opacity: 0.42, depthWrite: false }), 700);
    this.skids.frustumCulled = false;
    this.skids.renderOrder = -10;
    for (let i = 0; i < 700; i++) this.skids.setMatrixAt(i, hidden);
    this.skidNext = 0;
    this.skidLast = new Map();
    g.add(this.skids);

    // blocchi strumento
    const n = boxCount;
    if (n > 0) {
      const q = merge([
        part(new THREE.TorusGeometry(0.28, 0.1, 6, 12, Math.PI * 1.35), '#fff', { p: [0, 0.22, 0], r: [0, 0, -0.6] }),
        part(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 8), '#fff', { p: [0, -0.16, 0] }),
        part(new THREE.SphereGeometry(0.12, 8, 6), '#fff', { p: [0, -0.46, 0] }),
      ]);
      this.boxGlass = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshToonMaterial({ color: '#ffb400', transparent: true, opacity: 0.6, depthWrite: false }), n);
      this.boxMark = new THREE.InstancedMesh(q, new THREE.MeshBasicMaterial({ vertexColors: true }), n);
      for (const m of [this.boxGlass, this.boxMark]) { m.frustumCulled = false; g.add(m); }
    }

    this.oils = new Map();
    this.lasers = new Map();
    this.obstacles = new Map();
    this.enemies = new Map();
    this.rings = [];
    this.sparks.mesh.renderOrder = 6; // le scintille restano accese anche quando il cielo si scurisce
    this.dim = makeDim(g);
    this.bolts = new Bolts(g);
    this.strikes = [];
    this.arcs = new Map();
    this.oilGeo = this.makeOil();
    this.beamGeo = new THREE.CapsuleGeometry(0.2, 2.2, 4, 8).rotateX(Math.PI / 2);
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
    this.obstacleGeo = this.makeObstacle();
    this.obstacleGemGeo = new THREE.OctahedronGeometry(0.85, 0);
    this.duckGeo = this.makeDuck();
    this.thwompBodyGeo = this.makeThwompBody();
    this.thwompEyeGeo = this.makeThwompEyes();
    this.thwompMarkGeo = this.makeThwompMark();
    this.t = 0;
  }

  makeObstacle() {
    return merge([
      part(new THREE.CylinderGeometry(1.5, 1.85, 0.55, 8), '#ffd21f', { p: [0, 0.28, 0] }),
      part(new THREE.CylinderGeometry(1.05, 1.35, 2.2, 8), '#432f82', { p: [0, 1.55, 0] }),
      part(new THREE.TorusGeometry(1.22, 0.16, 6, 12), '#ffd21f', { p: [0, 1.35, 0], r: [Math.PI / 2, 0, 0] }),
      part(new THREE.TorusGeometry(1.08, 0.16, 6, 12), '#ffd21f', { p: [0, 2.2, 0], r: [Math.PI / 2, 0, 0] }),
      part(new THREE.CylinderGeometry(1.3, 1.05, 0.4, 8), '#ffd21f', { p: [0, 2.75, 0] }),
    ]);
  }

  /** Paperella di gomma gigante (Bagno), alta circa 9 m. */
  makeDuck() {
    const Y = '#ffd51f';
    return merge([
      part(new THREE.SphereGeometry(5.6, 20, 14), Y, { p: [0, 3, -0.6], s: [1, 0.72, 1.25] }),
      part(new THREE.ConeGeometry(2.4, 4, 12), Y, { p: [0, 5.2, -6.6], r: [-1.1, 0, 0] }),
      part(new THREE.SphereGeometry(3.4, 18, 12), Y, { p: [0, 8.2, 2.6] }),
      part(new THREE.SphereGeometry(1.9, 12, 8), '#ff8a1f', { p: [0, 7.6, 5.7], s: [1.1, 0.42, 1.2] }),
      part(new THREE.SphereGeometry(0.55, 8, 6), '#241b3d', { p: [-1.5, 9.2, 5.3] }),
      part(new THREE.SphereGeometry(0.55, 8, 6), '#241b3d', { p: [1.5, 9.2, 5.3] }),
      part(new THREE.SphereGeometry(2.4, 12, 8), '#ffc400', { p: [-4.6, 4, 0], s: [0.4, 0.8, 1.2] }),
      part(new THREE.SphereGeometry(2.4, 12, 8), '#ffc400', { p: [4.6, 4, 0], s: [0.4, 0.8, 1.2] }),
    ]);
  }

  makeThwompBody() {
    const parts = [
      // blocco principale in pietra cosmica e piastre facciali su entrambi i lati
      part(new THREE.BoxGeometry(4.8, 5.2, 3.4), '#3d3a5c', { p: [0, 2.65, 0] }),
      part(new THREE.BoxGeometry(4.1, 4.4, 3.72), '#57537d', { p: [0, 2.65, 0] }),
      part(new THREE.BoxGeometry(5.1, 0.45, 3.7), '#ffd21f', { p: [0, 0.24, 0] }),
      part(new THREE.BoxGeometry(5.1, 0.35, 3.7), '#ffd21f', { p: [0, 5.15, 0] }),
    ];
    // spuntoni laterali (3 per lato) e superiori (3 in alto) + angoli
    for (const sx of [-1, 1]) {
      for (const py of [1.2, 2.65, 4.1]) {
        parts.push(part(new THREE.ConeGeometry(0.58, 1.35, 4), '#9ea7cc', {
          p: [sx * 3.05, py, 0],
          r: [0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2],
        }));
      }
      parts.push(part(new THREE.ConeGeometry(0.55, 1.25, 4), '#ffd21f', {
        p: [sx * 2.75, 5.65, 0],
        r: [0, 0, sx * -0.45],
      }));
    }
    for (const px of [-1.4, 0, 1.4]) {
      parts.push(part(new THREE.ConeGeometry(0.62, 1.4, 4), '#9ea7cc', { p: [px, 5.95, 0] }));
    }
    // espressione corrucciata su entrambi i fronti (+z e -z)
    for (const sz of [-1, 1]) {
      parts.push(
        part(new THREE.BoxGeometry(1.45, 0.38, 0.22), '#1d1830', { p: [-0.95, 3.72, sz * 1.92], r: [0, 0, -0.26] }),
        part(new THREE.BoxGeometry(1.45, 0.38, 0.22), '#1d1830', { p: [0.95, 3.72, sz * 1.92], r: [0, 0, 0.26] }),
        part(new THREE.BoxGeometry(2.3, 0.88, 0.2), '#161126', { p: [0, 1.42, sz * 1.9] }),
      );
      for (const tx of [-0.72, 0, 0.72]) {
        parts.push(
          part(new THREE.BoxGeometry(0.42, 0.32, 0.24), '#f5f7ff', { p: [tx, 1.72, sz * 1.93] }),
          part(new THREE.BoxGeometry(0.42, 0.32, 0.24), '#f5f7ff', { p: [tx, 1.12, sz * 1.93] }),
        );
      }
    }
    return merge(parts);
  }

  makeThwompEyes() {
    return merge([
      part(new THREE.BoxGeometry(0.75, 0.55, 0.16), '#ffffff', { p: [-0.92, 3.15, 1.92] }),
      part(new THREE.BoxGeometry(0.75, 0.55, 0.16), '#ffffff', { p: [0.92, 3.15, 1.92] }),
      part(new THREE.BoxGeometry(0.75, 0.55, 0.16), '#ffffff', { p: [-0.92, 3.15, -1.92] }),
      part(new THREE.BoxGeometry(0.75, 0.55, 0.16), '#ffffff', { p: [0.92, 3.15, -1.92] }),
    ]);
  }

  makeThwompMark() {
    return merge([
      part(new THREE.RingGeometry(2.55, 3.35, 8), '#ff5a2b', { r: [-Math.PI / 2, 0, Math.PI / 8], p: [0, 0.06, 0] }),
      part(new THREE.CircleGeometry(2.55, 8), '#1f1538', { r: [-Math.PI / 2, 0, Math.PI / 8], p: [0, 0.05, 0] }),
    ]);
  }

  makeThwomp(e) {
    if (e.style === 'hammer') return this.makeHammer(e);
    const grp = new THREE.Group();
    const baseScale = (e.r ?? 3.4) / 3.4;
    const shadow = new THREE.Mesh(
      this.thwompMarkGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 }),
    );
    shadow.scale.setScalar(baseScale);
    grp.add(shadow);

    const block = new THREE.Group();
    const body = new THREE.Mesh(this.thwompBodyGeo, toon());
    const eyes = new THREE.Mesh(this.thwompEyeGeo, new THREE.MeshBasicMaterial({ color: '#fff3a8' }));
    block.add(body, eyes);
    block.scale.setScalar(baseScale);
    grp.add(block);
    grp.userData = { kind: 'thwomp', block, eyes, shadow, baseScale };
    return grp;
  }

  /** Il martello della forza (Luna Park): stesso meccanismo del Thwomp, ma è una mazza da fiera. */
  makeHammer(e) {
    const grp = new THREE.Group();
    const baseScale = (e.r ?? 3.4) / 3.4;
    const shadow = new THREE.Mesh(this.thwompMarkGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }));
    const block = new THREE.Group();
    const body = new THREE.Mesh(merge([
      part(new THREE.CylinderGeometry(3.2, 3.2, 3.4, 18), '#ff3d55', { p: [0, 2.3, 0] }),
      part(new THREE.CylinderGeometry(3.45, 3.45, 0.7, 18), '#ffd21f', { p: [0, 0.35, 0] }),
      part(new THREE.CylinderGeometry(3.45, 3.45, 0.7, 18), '#ffd21f', { p: [0, 4.3, 0] }),
      part(new THREE.CylinderGeometry(0.55, 0.55, 9, 10), '#fff3d6', { p: [0, 9, 0] }),
      part(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 10), '#7a4be0', { p: [0, 13.6, 0] }),
      ...[7, 9, 11].map((y) => part(new THREE.CylinderGeometry(0.6, 0.6, 0.7, 10), '#ff3d55', { p: [0, y, 0] })),
    ]), toon());
    const eyes = new THREE.Mesh(merge(Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return part(new THREE.IcosahedronGeometry(0.42, 0), '#ffffff', { p: [Math.cos(a) * 3.3, 2.3, Math.sin(a) * 3.3] });
    })), new THREE.MeshBasicMaterial({ color: '#fff3a8' }));
    shadow.scale.setScalar(baseScale);
    block.add(body, eyes);
    grp.add(shadow, block);
    grp.userData = { kind: 'thwomp', block, eyes, shadow, baseScale };
    return grp;
  }

  /** Autoscontro: scocca lucida, paraurti di gomma e l'asta che fa le scintille in cima. */
  makeBumper(e) {
    const [shell, trim] = [['#ff3d8a', '#ffd21f'], ['#27c6f5', '#fff3d6'], ['#ffb11f', '#7a4be0'], ['#4fe08a', '#ff3d55']][e.hue % 4];
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(merge([
      part(new THREE.CylinderGeometry(1.75, 1.75, 0.55, 18), '#241b3d', { p: [0, 0.5, 0], s: [1, 1, 1.18] }),
      part(new THREE.SphereGeometry(1.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), shell, { p: [0, 0.75, 0.15], s: [1, 0.62, 1.2] }),
      part(new THREE.BoxGeometry(1.7, 1.5, 0.4), trim, { p: [0, 1.4, -1.05], r: [-0.15, 0, 0] }),
      part(new THREE.BoxGeometry(0.5, 0.12, 2.4), trim, { p: [0, 1.66, 0.8], r: [0.32, 0, 0] }),
      part(new THREE.CylinderGeometry(0.42, 0.5, 0.9, 8), trim, { p: [0, 1.9, -0.35] }),
      part(new THREE.SphereGeometry(0.46, 10, 8), '#ffe0c4', { p: [0, 2.6, -0.3] }),
      part(new THREE.CylinderGeometry(0.07, 0.07, 4.6, 6), '#d7dbe4', { p: [0, 3.2, -1.35] }),
    ]), toon()));
    const spark = new THREE.Mesh(merge([
      part(new THREE.OctahedronGeometry(0.34, 0), '#9ff3ff', { p: [0, 5.6, -1.35] }),
      ...[-0.75, 0.75].map((x) => part(new THREE.SphereGeometry(0.24, 8, 6), '#fff6c8', { p: [x, 0.95, 1.75] })),
    ]), new THREE.MeshBasicMaterial({ vertexColors: true }));
    grp.add(spark);
    grp.userData = { kind: 'patrol', legs: [] };
    return grp;
  }

  /** Rotolacampo: un groviglio di rami secchi che rotola nel verso in cui va. */
  makeTumbleweed() {
    const grp = new THREE.Group(), ball = new THREE.Mesh(merge([
      part(new THREE.IcosahedronGeometry(1.15, 0), '#9a6a38'),
      ...Array.from({ length: 11 }, (_, i) => part(new THREE.TorusGeometry(1.3 + (i % 3) * 0.16, 0.09, 4, 11), ['#d9a659', '#b9803f', '#f0c987'][i % 3], { r: [i * 1.1, i * 0.7, i * 1.9], p: [Math.sin(i * 2) * 0.16, Math.cos(i * 3) * 0.16, 0] })),
    ]), toon());
    ball.position.y = 1.5;
    grp.add(ball);
    grp.userData = { kind: 'patrol', legs: [], ball };
    return grp;
  }

  /** Un piccione di piazza grosso come un kart: le zampe camminano, la testa va avanti e indietro. */
  makePigeon() {
    const grp = new THREE.Group(), mat = toon(), ball = (r, c, p, s, r0) => part(new THREE.SphereGeometry(r, 12, 9), c, { p, s, r: r0 });
    grp.add(new THREE.Mesh(merge([
      ball(1.35, '#8f9bb5', [0, 1.75, -0.1], [0.95, 0.86, 1.2]), ball(1, '#aab5cc', [0, 1.55, 0.5], [0.95, 0.85, 0.9]),
      ...[-1, 1].flatMap((d) => [ball(1, '#7683a3', [d * 1.08, 1.85, -0.35], [0.3, 0.62, 1.25]), part(new THREE.BoxGeometry(0.12, 0.2, 1.1), '#3c4560', { p: [d * 1.4, 1.75, -0.6] }), part(new THREE.BoxGeometry(0.12, 0.2, 0.9), '#3c4560', { p: [d * 1.36, 1.35, -0.7] })]),
      part(new THREE.BoxGeometry(1.1, 0.2, 1.3), '#5c6788', { p: [0, 1.7, -1.9], r: [-0.2, 0, 0] }), part(new THREE.BoxGeometry(1.14, 0.22, 0.3), '#3c4560', { p: [0, 1.82, -2.45], r: [-0.2, 0, 0] }),
      ball(0.62, '#4f9c83', [0, 2.55, 0.85], [1, 1.1, 0.95]), ball(0.6, '#8a6fb0', [0, 2.2, 0.82], [1.1, 0.6, 1]),
      ball(0.56, '#7f8bab', [0, 3.2, 1.05]), part(new THREE.ConeGeometry(0.17, 0.55, 7), '#f2b8a0', { p: [0, 3.12, 1.72], r: [Math.PI / 2 + 0.2, 0, 0] }), ball(0.17, '#ffffff', [0, 3.27, 1.52]),
      ...[-1, 1].flatMap((d) => [ball(0.19, '#ff8a3c', [d * 0.42, 3.32, 1.32]), ball(0.11, '#241b3d', [d * 0.5, 3.33, 1.42])]),
    ]), mat));
    const leg = merge([part(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 6), '#e8636b', { p: [0, -0.45, 0] }), ...[-0.35, 0, 0.35].map((a) => part(new THREE.BoxGeometry(0.12, 0.1, 0.6), '#e8636b', { p: [Math.sin(a) * 0.25, -0.88, 0.22], r: [0, a, 0] }))]);
    const legs = [-1, 1].map((side, idx) => { const mesh = new THREE.Mesh(leg, mat); mesh.position.set(side * 0.45, 0.95, 0.1); grp.add(mesh); return { mesh, side, idx, walk: true }; });
    grp.userData = { kind: 'patrol', legs };
    return grp;
  }

  makePatrol(e) {
    if (e.style === 'bumper') return this.makeBumper(e);
    if (e.style === 'tumble') return this.makeTumbleweed();
    if (e.style === 'pigeon') return this.makePigeon();
    const slow = e.style === 'slow';
    const shellCol = slow ? '#27c6f5' : '#ff4d6d';
    const trimCol = slow ? '#8a4fff' : '#ffd21f';
    const legCol = slow ? '#5ee8ff' : '#ff8a1f';
    const mat = toon();
    const grp = new THREE.Group();
    const body = new THREE.Mesh(merge([
      part(new THREE.SphereGeometry(1.85, 12, 8), shellCol, { p: [0, 1.35, 0], s: [1.18, 0.68, 1.0] }),
      part(new THREE.TorusGeometry(1.75, 0.24, 6, 14), trimCol, { p: [0, 1.15, 0], r: [Math.PI / 2, 0, 0], s: [1.15, 0.96, 1] }),
      part(new THREE.CylinderGeometry(0.14, 0.16, 0.7, 6), '#fff3d6', { p: [-0.7, 2.25, 0.85] }),
      part(new THREE.CylinderGeometry(0.14, 0.16, 0.7, 6), '#fff3d6', { p: [0.7, 2.25, 0.85] }),
      part(new THREE.SphereGeometry(0.32, 8, 6), '#ffd21f', { p: [-0.7, 2.65, 0.85] }),
      part(new THREE.SphereGeometry(0.32, 8, 6), '#ffd21f', { p: [0.7, 2.65, 0.85] }),
      part(new THREE.SphereGeometry(0.16, 6, 6), '#241b3d', { p: [-0.7, 2.68, 1.12] }),
      part(new THREE.SphereGeometry(0.16, 6, 6), '#241b3d', { p: [0.7, 2.68, 1.12] }),
      // chele anteriori
      part(new THREE.SphereGeometry(0.58, 8, 6), trimCol, { p: [-1.75, 1.25, 1.45], s: [0.85, 0.65, 1.25] }),
      part(new THREE.SphereGeometry(0.58, 8, 6), trimCol, { p: [1.75, 1.25, 1.45], s: [0.85, 0.65, 1.25] }),
    ]), mat);
    grp.add(body);

    const legs = [];
    const legGeo = part(new THREE.BoxGeometry(1.1, 0.28, 0.34), legCol, { p: [0.55, 0, 0] });
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const l = new THREE.Mesh(legGeo, mat);
        l.position.set(side * 1.45, 0.65, (k - 1) * 0.85);
        l.rotation.y = side > 0 ? 0 : Math.PI;
        grp.add(l);
        legs.push({ mesh: l, side, idx: k });
      }
    }
    grp.userData = { kind: 'patrol', body, legs };
    return grp;
  }

  /**
   * La macchia d'olio è una montagnetta lucida, alta quanto basta per leggersi da lontano:
   * contorno irregolare, cupola che sale al centro, una goccia in cima e i riflessi.
   * Parte un po' sotto la strada, così sui dossi non resta nulla scoperto.
   */
  makeOil() {
    const SEG = 36, RINGS = 8, H = OIL_H, SINK = 0.18;
    const outline = (a) => 1.5 + 0.26 * Math.sin(a * 3 + 0.6) + 0.14 * Math.sin(a * 5);
    const pos = [], col = [], idx = [];
    const rim = new THREE.Color('#241447'), top = new THREE.Color('#5a3bb0'), c = new THREE.Color();
    pos.push(0, H - SINK, 0);
    col.push(top.r, top.g, top.b);
    for (let j = 1; j <= RINGS; j++) {
      const u = j / RINGS;
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        const r = u * outline(a);
        const y = H * (1 - u * u) ** 0.85 * (1 + 0.1 * u * Math.sin(a * 2 + 1)) - SINK;
        pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
        c.copy(rim).lerp(top, (1 - u) ** 1.4);
        col.push(c.r, c.g, c.b);
      }
    }
    const v = (j, i) => (j === 0 ? 0 : 1 + (j - 1) * SEG + (i % SEG));
    for (let i = 0; i < SEG; i++) idx.push(0, v(1, i + 1), v(1, i));
    for (let j = 1; j < RINGS; j++) {
      for (let i = 0; i < SEG; i++) idx.push(v(j, i), v(j, i + 1), v(j + 1, i), v(j, i + 1), v(j + 1, i + 1), v(j + 1, i));
    }
    const dome = new THREE.BufferGeometry();
    dome.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    dome.setIndex(idx);
    dome.computeVertexNormals();
    const blob = (r, color, p, s = [1, 1, 1]) => part(new THREE.SphereGeometry(r, 12, 8), color, { p, s });
    return merge([
      dome.toNonIndexed(),
      blob(0.42, '#3a2580', [0.12, H - SINK + 0.1, -0.05], [1, 1.35, 1]), // la goccia in cima
      blob(0.2, '#c9b8ff', [-0.2, H - SINK + 0.28, -0.22], [1.2, 0.7, 0.8]), // riflesso lucido
      blob(0.13, '#19b5c9', [-0.62, H * 0.62 - SINK, -0.5], [1.3, 0.6, 0.9]), // riflesso azzurro sul fianco
    ]).scale(...OIL_SIZE);
  }

  /** La macchia (per terra) e l'ampolla (finché è in aria). */
  makeOilDrop() {
    const grp = new THREE.Group();
    const pool = new THREE.Mesh(this.oilGeo, this.oilMat ??= toon());
    const flask = createItemMesh('oil');
    grp.add(pool, flask);
    grp.userData = { pool, flask };
    return grp;
  }

  /**
   * Lasciata dietro, l'ampolla parte dalla mano e si spiaccica sulla strada; lanciata avanti, vola roteando
   * (la posizione la dà la simulazione). Toccata terra la pozza si allarga di colpo, schizza gocce e un anello.
   */
  placeOil(m, o) {
    const { pool, flask } = m.userData;
    m.position.set(o.x, o.y ?? 0, o.z);
    m.userData.on ??= this.onLoop(o) ?? 0;
    if (m.userData.on) this.stick(m, m.userData.on, o.id);
    else m.rotation.set(0, o.id, 0);

    // `who`: chi l'ha appena buttata; `mine`: sono io, e la macchia la accompagno finché non si è vista bene
    const who = !o.lob && o.t < OIL_TOSS.gone ? this.thrower?.(o.owner) : null;
    const mine = !!who?.mine;
    const land = o.lob ? 0 : mine ? OIL_TOSS.land : OIL_LAND_OTHERS;
    const since = o.t - land; // secondi da quando ha toccato terra
    const air = o.air > 0 || since < 0;
    flask.visible = air && (o.air > 0 || o.t >= OIL_TOSS.release);
    pool.visible = !air;

    WORLD.copy(m.position);
    WORLD_Q.copy(m.quaternion);
    if (mine) this.besideKart(who, o.t - land); // SPOT e HELD: il punto appena dietro al mio kart
    else {
      SPOT.copy(WORLD);
      HELD.copy(WORLD_Q);
    }

    if (air) {
      flask.position.set(0, 0, 0);
      flask.rotation.set(o.t * 14, 0, o.t * 5);
      flask.scale.setScalar(4.2);
      if (o.air > 0) {
        if (Math.random() < 0.8) this.drops.add(o.x, o.y, o.z, { size: 0.14, life: 0.25, g: 9, floor: o.y - 4, color: '#4b2f8f' });
        return;
      }
      const u = Math.max(0, (o.t - OIL_TOSS.release) / (land - OIL_TOSS.release));
      m.quaternion.identity();
      if (who) {
        // dalla mano, con una bella parabola; cresce in volo per leggersi bene
        const { root } = who.view;
        m.userData.from ??= who.view.handPos(new THREE.Vector3()).sub(root.position);
        m.position.copy(root.position).add(m.userData.from).lerp(SPOT, u).addScaledVector(OVER.set(0, 1, 0).applyQuaternion(root.quaternion), 3 * u * (1 - u));
        flask.scale.setScalar(1.4 + 1.2 * u);
      } else m.position.copy(SPOT).y += 1.5 * (1 - u * u);
      return;
    }

    let near = 0; // 1 = è la mia, appena buttata: schiacciata e più stretta, o coprirebbe il kart
    if (mine) {
      // resta lì un attimo, poi il kart la lascia indietro
      const w = Math.max(0, (o.t - OIL_TOSS.stay) / (OIL_TOSS.gone - OIL_TOSS.stay)) ** 2;
      near = 1 - Math.min(1, w);
      m.position.copy(SPOT).lerp(WORLD, w);
      m.quaternion.copy(HELD).slerp(WORLD_Q, w);
    }
    if (!m.userData.splashed) {
      m.userData.splashed = true;
      if (since < 0.3) this.splash(m, mine ? who.kart : null);
    }
    // si allarga schiacciata, rimbalza un attimo, poi respira appena
    const grow = Math.min(1, 0.35 + since * 7);
    const bounce = since < 0.6 ? Math.sin(since * 17) * Math.exp(-since * 7) * 0.45 : 0;
    const rise = Math.min(1, 0.3 + since * 4);
    const wide = grow * (1 - bounce * 0.55) * (1 - 0.22 * near);
    pool.scale.set(wide, grow * rise * (1 + bounce + 0.025 * Math.sin(this.t * 3 + o.id)) * (1 - 0.62 * near), wide);
  }

  /** Il punto sulla strada appena dietro al proprio kart, al centro dell'inquadratura (in `SPOT` e `HELD`). */
  besideKart({ view, kart }, since) {
    const { root } = view;
    OVER.set(0, 1, 0).applyQuaternion(root.quaternion);
    // "dietro" è verso la telecamera, non dove punta il muso: così in derapata non finisce di lato
    this.camera.getWorldDirection(FWD).addScaledVector(OVER, -FWD.dot(OVER)).normalize();
    const slip = 0.4 * Math.max(0, Math.min(1, since / (OIL_TOSS.stay - OIL_TOSS.land)));
    SPOT.copy(root.position).addScaledVector(FWD, -(OIL_NEAR + slip));
    if (kart.flight?.kind !== 'loop') SPOT.y -= kart.y; // in salto la macchia va comunque per terra
    SPOT.y += 0.04;
    HELD.copy(root.quaternion);
  }

  /** `k`: kart che la sta accompagnando; schizzi e anello vanno con lui. */
  splash(m, k) {
    const { x, y, z } = m.position;
    const cx = k ? Math.sin(k.mh) * k.v : 0, cz = k ? Math.cos(k.mh) * k.v : 0;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 6.28 + Math.random() * 0.3, v = 2.5 + Math.random() * 3;
      this.drops.add(x, y + 0.3, z, {
        floor: y + 0.05, vx: cx + Math.cos(a) * v, vz: cz + Math.sin(a) * v, vy: 3 + Math.random() * 4,
        g: 17, size: (k ? 0.06 : 0.14) + Math.random() * (k ? 0.07 : 0.14), life: 0.4 + Math.random() * 0.25, color: i % 4 ? '#4b2f8f' : '#19b5c9',
      });
    }
    this.ring(x, z, k ? 1.6 : 3, '#c9b8ff', y + 0.12);
    if (k) this.rings.at(-1).follow = m;
  }

  skid(key, x, y, z) {
    const last = this.skidLast.get(key);
    if (last && Math.hypot(last[0] - x, last[1] - z) < 0.7) return;
    this.skidLast.set(key, [x, z, y]);
    if (!last || Math.hypot(last[0] - x, last[1] - z) > 3) return;
    const d = Math.hypot(last[0] - x, last[1] - z);
    Q.setFromAxisAngle(UP, Math.atan2(x - last[0], z - last[1]));
    M.compose(V.set((x + last[0]) / 2, (y + last[2]) / 2 + 0.02, (z + last[1]) / 2), Q, S.set(1, 1, d * 1.05));
    this.skids.setMatrixAt(this.skidNext, M);
    this.skids.instanceMatrix.needsUpdate = true;
    this.skidNext = (this.skidNext + 1) % 700;
  }

  endSkid(key) {
    this.skidLast.delete(key);
  }

  ring(x, z, radius, color, y = 0.15) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    this.group.add(m);
    this.rings.push({ m, t: 0, radius });
  }

  /** `k`: kart da cui nascono le scintille; ne ereditano la corsa, così non finiscono in faccia alla telecamera. */
  explode(x, y, z, color, n = 22, power = 9, k = null) {
    const cx = k ? Math.sin(k.mh) * k.v * 0.85 : 0, cz = k ? Math.cos(k.mh) * k.v * 0.85 : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, u = 0.3 + Math.random() * 0.7;
      this.sparks.add(x, y + 0.4, z, {
        floor: Math.min(y, 0.05),
        vx: cx + Math.cos(a) * power * u, vz: cz + Math.sin(a) * power * u, vy: 3 + Math.random() * power * 0.8,
        g: 22, size: 0.08 + Math.random() * 0.12, life: 0.4 + Math.random() * 0.4, color: i % 3 ? color : '#ffffff',
      });
    }
  }

  puff(x, y, z, n, color = '#fff', spread = 2) {
    for (let i = 0; i < n; i++) {
      this.smoke.add(x, y, z, {
        floor: Math.min(y, 0.05),
        vx: (Math.random() - 0.5) * spread, vz: (Math.random() - 0.5) * spread, vy: 0.6 + Math.random() * 1.4,
        size: 0.12 + Math.random() * 0.1, grow: 0.34, life: 0.25 + Math.random() * 0.25, color,
      });
    }
  }

  /** Il cielo si scurisce: 0 = luce normale. */
  darken(amount) {
    this.dim.material.uniforms.amount.value = amount;
    this.dim.visible = amount > 0.001;
  }

  /** Un fulmine cala dal cielo sul kart `id`, dopo `delay` secondi; `onHit` parte all'impatto. */
  strike(id, delay = 0, onHit = null) {
    this.strikes.push({
      id, t: -delay, jt: 0, hit: false, onHit,
      main: new Float32Array(BOLT_N * 3),
      forks: Array.from({ length: FORKS }, () => new Float32Array(FORK_N * 3)),
    });
  }

  impact(x, y, z, k) {
    this.explode(x, y + 0.5, z, ELEC[0], 12, 8, k);
    this.explode(x, y + 0.5, z, ELEC[1], 8, 6, k);
    this.ring(x, z, 4.4, ELEC[0], y + 0.15);
    this.ring(x, z, 2.5, ELEC[1], y + 0.2);
    this.puff(x, y + 0.3, z, 5, '#dfe9ff', 4);
  }

  /**
   * Fulmini dal cielo e archi elettrici sui kart rimpiccioliti.
   * Da chiamare dopo aver mosso la telecamera: i nastri si orientano verso di lei.
   */
  electric(race, views, dt, cam) {
    const b = this.bolts;
    b.begin(cam);
    for (const s of this.strikes) this.drawStrike(s, race.karts[s.id], views[s.id], dt);
    this.strikes = this.strikes.filter((s) => s.t < STRIKE_LIFE);
    race.karts.forEach((k, i) => {
      if (k.shrink > 0 && views[i].zapClock >= 0) this.arcsAround(k, views[i], dt);
      else this.arcs.delete(k.id);
    });
    b.end();
  }

  drawStrike(s, kart, view, dt) {
    s.t += dt;
    if (s.t < 0 || s.t >= STRIKE_LIFE) return;
    const { x, y, z } = view.root.position;
    if (!s.hit) {
      s.hit = true;
      this.impact(x, y, z, kart);
      s.onHit?.();
    }
    if ((s.jt -= dt) <= 0) {
      genBolt(s);
      s.jt = 0.045;
    }
    // intensa e nervosa all'inizio, poi si spegne a scatti
    const u = s.t / STRIKE_LIFE;
    const k = u < 0.5 ? (Math.random() < 0.85 ? 1 : 0.4) : (1 - (u - 0.5) * 2) * (Math.random() < 0.65 ? 1 : 0.25);
    const w = 0.09 * (1 - u * 0.5);
    const path = (src, n) => {
      for (let j = 0; j < n; j++) {
        P[j * 3] = x + src[j * 3];
        P[j * 3 + 1] = y + 0.8 + src[j * 3 + 1];
        P[j * 3 + 2] = z + src[j * 3 + 2];
      }
    };
    path(s.main, BOLT_N);
    this.bolts.glow(P, BOLT_N, w, k);
    for (const f of s.forks) {
      path(f, FORK_N);
      this.bolts.glow(P, FORK_N, w * 0.5, k * 0.7, true);
    }
  }

  /** Archi elettrici che girano attorno al kart, e qualche scintilla che schizza via. */
  arcsAround(k, view, dt) {
    let a = this.arcs.get(k.id);
    if (!a) this.arcs.set(k.id, (a = { t: Math.random() * 9, jt: 0, jit: new Float32Array(ARC_MAX * ARC_N * 2) }));
    a.t += dt;
    if ((a.jt -= dt) <= 0) {
      a.jt = 0.035 + Math.random() * 0.03;
      for (let i = 0; i < a.jit.length; i++) a.jit[i] = Math.random() * 2 - 1;
    }
    const { position, quaternion } = view.root;
    const sc = view.base * view.scale; // seguono le dimensioni del kart, anche mentre si rimpicciolisce
    const burst = view.zapClock < 0.9; // appena colpito: più archi e più luminosi
    const fade = Math.min(1, k.shrink / 0.8); // si spengono quando l'effetto sta per finire
    for (let i = 0, n = burst ? ARC_MAX : 3; i < n; i++) {
      const dir = i % 2 ? -1 : 1;
      const th = a.t * (5.5 + i * 1.3) * dir + i * 2.1;
      const span = 1.1 + (i % 3) * 0.25;
      for (let j = 0; j < ARC_N; j++) {
        const f = j / (ARC_N - 1), mid = Math.sin(f * Math.PI), ang = th + span * f * dir;
        const jr = a.jit[(i * ARC_N + j) * 2] * mid, jy = a.jit[(i * ARC_N + j) * 2 + 1] * mid;
        const y = Math.max(0.1 * sc, (0.55 + 0.5 * Math.sin(ang * 1.7 + i * 1.9) + 0.3 * jy) * sc);
        V.set(Math.cos(ang) * (0.95 + 0.4 * jr) * sc, y, Math.sin(ang) * (1.45 + 0.5 * jr) * sc).applyQuaternion(quaternion).add(position);
        P[j * 3] = V.x;
        P[j * 3 + 1] = V.y;
        P[j * 3 + 2] = V.z;
      }
      this.bolts.glow(P, ARC_N, 0.03,fade * (Math.random() < 0.85 ? 1 : 0.3) * (burst ? 1 : 0.85), true);
    }
    if (Math.random() < dt * 16) {
      const j = Math.floor(Math.random() * ARC_N);
      this.sparks.add(P[j * 3], P[j * 3 + 1], P[j * 3 + 2], {
        vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 3,
        size: 0.06 + Math.random() * 0.05, life: 0.18 + Math.random() * 0.15, g: 9, floor: k.gy + 0.05, color: ELEC[Math.random() < 0.6 ? 0 : 1],
      });
    }
  }

  update(race, dt, poseOf) {
    this.t += dt;
    const t = this.t;

    race.boxes.forEach((b, i) => {
      // ricompare crescendo, sparisce di colpo quando viene preso
      const s = b.cool > 0 ? Math.max(0, 1 - b.cool * 3) : 1;
      Q.setFromEuler(new THREE.Euler(0.35, t * 1.5 + i, 0.2));
      this.boxGlass.setMatrixAt(i, M.compose(V.set(b.x, (b.y ?? 0) + 1.3 + Math.sin(t * 2.4 + i) * 0.14, b.z), Q, S.setScalar(s)));
      Q.setFromAxisAngle(UP, t * 1.5 + i);
      this.boxMark.setMatrixAt(i, M.compose(V, Q, S.setScalar(s * 1.1)));
    });
    if (this.boxGlass) this.boxGlass.instanceMatrix.needsUpdate = this.boxMark.instanceMatrix.needsUpdate = true;

    this.sync(this.oils, race.oils, () => this.makeOilDrop(), (m, o) => this.placeOil(m, o));

    this.sync(this.lasers, race.lasers, (l) => {
      const color = LASER_COLOR[l.type];
      const grp = new THREE.Group();
      const halo = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.scale.set(2.1, 2.1, 1.5);
      const solid = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color }));
      const core = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      core.scale.set(0.55, 0.55, 1.02);
      core.position.y = 0.12;
      grp.add(halo, solid, core);
      return grp;
    }, (m, l) => {
      const p = poseOf(l);
      m.position.set(p.x, p.y + 0.15, p.z);
      const on = l.lu >= 0 ? this.onLoop(p) : null;
      if (on) this.stick(m, on);
      else m.rotation.set(l.dive ? 0.9 : 0, l.a, 0, 'YXZ');
      if (Math.random() < 0.7) this.sparks.add(p.x, p.y + 0.1, p.z, { size: 0.16, life: 0.3, color: LASER_COLOR[l.type], vy: Math.random() });
    });

    this.sync(this.obstacles, race.obstacles ?? [], (o) => {
      const grp = new THREE.Group();
      if (o.kind === 'duck') {
        grp.add(new THREE.Mesh(this.duckGeo, toon()));
        grp.userData = { duck: true };
        return grp;
      }
      const base = new THREE.Mesh(this.obstacleGeo, toon());
      const gem = new THREE.Mesh(this.obstacleGemGeo, new THREE.MeshBasicMaterial({ color: '#ff48d0' }));
      gem.position.y = 3.75;
      grp.add(base, gem);
      grp.userData = { gem };
      return grp;
    }, (m, o) => {
      m.position.set(o.x, o.y, o.z);
      const s = o.broken > 0 ? Math.max(0, 1 - o.broken * 2) : 1;
      m.scale.setScalar(s);
      if (m.userData.duck) { // galleggia dondolando
        m.position.y += Math.sin(t * 1.6 + o.id) * 0.3 - 1.2;
        m.rotation.set(Math.sin(t * 1.3 + o.id) * 0.05, o.a ?? 0, Math.sin(t * 1.1 + o.id * 2) * 0.06);
        return;
      }
      m.userData.gem.rotation.y = t * 2.2 + o.id;
    });

    this.sync(this.enemies, race.enemies ?? [], (e) => (
      e.kind === 'thwomp' ? this.makeThwomp(e) : this.makePatrol(e)
    ), (m, e) => {
      if (e.kind === 'thwomp') {
        const { block, eyes, shadow, baseScale } = m.userData;
        m.position.set(e.x, e.baseY, e.z);
        m.rotation.y = e.a;
        const jx = e.shake ? Math.sin(t * 58 + e.id) * 0.25 : 0;
        const jz = e.shake ? Math.cos(t * 64 + e.id) * 0.16 : 0;
        block.position.set(jx, e.dropY, jz);
        if (e.stun > 0) {
          block.rotation.y = t * 9;
          block.scale.setScalar(baseScale * 0.65);
        } else {
          block.rotation.y = 0;
          block.scale.setScalar(baseScale);
        }
        const angry = e.phase === 'warn' || e.phase === 'slam';
        eyes.material.color.set(angry ? '#ff3020' : '#fff3a8');
        const hFrac = Math.max(0, Math.min(1, e.dropY / (e.hoverH || 7.5)));
        shadow.scale.setScalar(baseScale * (0.72 + 0.34 * (1 - hFrac)));
        shadow.material.opacity = angry || e.phase === 'rest' ? 0.92 : 0.55;
      } else {
        m.position.set(e.x, e.y, e.z);
        m.rotation.y = e.stun > 0 ? t * 10 : e.a;
        m.scale.set(1, e.stun > 0 ? 0.35 : 1, 1);
        if (m.userData.ball) {
          m.userData.ball.rotation.x = e.walkT * 2.6;
          m.userData.ball.position.y = 1.5 + Math.abs(Math.sin(e.walkT * 1.7)) * 0.7;
        }
        for (const l of m.userData.legs) {
          if (l.walk) { l.mesh.rotation.x = Math.sin(e.walkT * 5 + (l.side > 0 ? 0 : Math.PI)) * 0.6; continue; }
          l.mesh.rotation.z = Math.sin(e.walkT * 4 + l.idx * 2.1 + (l.side > 0 ? 0 : Math.PI)) * 0.35 - 0.3;
        }
      }
    });

    this.rings = this.rings.filter((r) => {
      r.t += dt;
      const u = r.t / 0.45;
      if (u >= 1) {
        r.m.removeFromParent();
        r.m.material.dispose();
        return false;
      }
      if (r.follow) r.m.position.copy(r.follow.position).y += 0.12;
      r.m.scale.setScalar(r.radius * (0.2 + 0.8 * Math.sqrt(u)));
      r.m.material.opacity = 1 - u;
      return true;
    });

    this.smoke.update(dt);
    this.sparks.update(dt);
    this.drops.update(dt);
  }

  /** Il piano dell'anello sotto a un punto, se quel punto ci sta sopra. */
  onLoop(o) {
    const q = this.loop?.find(o.x, o.y ?? 0, o.z, 1.6);
    return q && q.u > 0.5 && q.u < this.loop.len - 0.5 ? this.loop.at(q.u) : null;
  }

  /** Appoggia una mesh sull'anello, girata di `yaw`. */
  stick(m, { t, n, r }, yaw = 0) {
    M.makeBasis(V.set(-r[0], -r[1], -r[2]), S.set(...n), C3.set(...t));
    m.quaternion.setFromRotationMatrix(M).multiply(Q.setFromAxisAngle(UP, yaw));
  }

  /** Tiene allineate le mesh agli oggetti della simulazione, per id. */
  sync(map, list, make, place) {
    const alive = new Set();
    for (const o of list) {
      alive.add(o.id);
      let m = map.get(o.id);
      if (m && m.userData.type !== o.type) {
        // in rete, dopo una correzione, lo stesso numero può toccare a un altro laser
        m.removeFromParent();
        m = null;
      }
      if (!m) {
        m = make(o);
        m.userData.type = o.type;
        map.set(o.id, m);
        this.group.add(m);
      }
      place(m, o);
    }
    for (const [id, m] of map) {
      if (alive.has(id)) continue;
      m.removeFromParent();
      map.delete(id);
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
}

export { toon };
