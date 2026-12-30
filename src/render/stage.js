import * as THREE from 'three';
import { ITEM, START } from '../sim/config.js';
import { wrapAngle } from '../sim/util.js';
import { Effects, LASER_COLOR } from './effects.js';
import { part, merge, toon } from './geo.js';
import { ITEM_COLOR } from './itemModels.js';
import { DroneView } from './droneView.js';
import { FLAME, KartView } from './kartView.js';
import { takePortraits } from './portraits.js';
import { STORM_LENGTH, STRIKE_DELAY, stormDark } from './lightning.js';
import { buildTrackView, themeOf } from './trackView.js';

/** Renderer condiviso: regola da solo la risoluzione se il telefono fatica. */
export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 900);
    this.maxRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.ratio = this.maxRatio;
    this.slow = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Tiene il conto dei fotogrammi lenti e abbassa la risoluzione a scatti. */
  watch(dt) {
    this.slow = Math.max(0, this.slow + (dt > 0.024 ? 1 : -0.5));
    if (this.slow > 45 && this.ratio > 1) {
      this.ratio = Math.max(1, this.ratio - 0.25);
      this.slow = 0;
      this.resize();
    }
  }

  render(scene) {
    this.renderer.render(scene, this.camera);
  }
}

/** Luce di giorno; un tema può averne una sua (`light`): tramonto, notte... */
export function lights(scene, { sky = '#dff4ff', ground = '#7a5fb0', hemi = 1.7, sun = '#fff0cf', power = 2.3, pos = [40, 80, 25] } = {}) {
  scene.add(new THREE.HemisphereLight(sky, ground, hemi));
  const d = new THREE.DirectionalLight(sun, power);
  d.position.set(...pos);
  scene.add(d);
}

/** Un kart fermo in posa, con tutto quello che `KartView.update` si aspetta di trovare. */
export const IDLE = { steer: 0, v: 0, plane: 0, drifting: false, driftDir: 0, slide: 0, air: false, vy: 0, slope: 0, spin: 0, shrink: 0, energy: 0, plug: 0, tyres: 0, shield: 0, shieldMax: 1, shieldHits: 0, immune: 0, boostT: 0, boostMul: 1, finish: 0, level: 0, tricking: false, trickT: 0, trickStyle: 0, trickDir: 1 };

/** Vetrina del garage: il kart gira su una pedana. */
export class GarageView {
  constructor(stage, build, color) {
    this.stage = stage;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2a1d52');
    lights(this.scene);
    const stand = merge([
      part(new THREE.CylinderGeometry(1.72, 1.86, 0.28, 48), '#ffd21f', { p: [0, -0.16, 0] }),
      part(new THREE.CylinderGeometry(1.6, 1.6, 0.06, 48), '#4a3586', { p: [0, 0, 0] }),
      part(new THREE.CylinderGeometry(9, 9, 0.1, 40), '#35256a', { p: [0, -0.36, 0] }),
    ]);
    this.stand = new THREE.Mesh(stand, toon());
    this.scene.add(this.stand);
    this.view = new KartView(build, color);
    this.view.addTo(this.scene);
    this.idle = { ...IDLE };
    this.angle = 0.7;
    this.drag = 0;
    this.close = this.wantClose = 0; // 1 = inquadratura stretta sul pilota
  }

  /** Mentre si sceglie il personaggio ci si avvicina a lui; per il resto si vede tutto il kart. */
  focus(onDriver) {
    this.wantClose = onDriver ? 1 : 0;
  }

  setBuild(build) {
    this.view.setBuild(build);
  }

  update(dt) {
    this.close += (this.wantClose - this.close) * (1 - Math.exp(-7 * dt));
    // da vicino il pilota si gira solo un po' di qua e di là, per farsi vedere in faccia
    this.time = (this.time ?? 0) + dt;
    this.angle += dt * 0.35 * (1 - this.close) + this.drag;
    if (this.wantClose && !this.drag) {
      const want = Math.sin(this.time * 0.6) * 0.5 - 0.1;
      this.angle += Math.atan2(Math.sin(want - this.angle), Math.cos(want - this.angle)) * (1 - Math.exp(-3 * dt));
    }
    this.drag = Math.abs(this.drag) < 1e-4 ? 0 : this.drag * Math.exp(-6 * dt);
    this.idle.steer = Math.sin(this.angle * 1.3) * 0.5;
    this.view.update(this.idle, { x: 0, y: 0.03, z: 0, h: this.angle, gy: 0 }, dt);
    const cam = this.stage.camera;
    cam.fov = 34;
    // il kart sta nella metà sinistra: a destra c'è il pannello
    const w = window.innerWidth, h = window.innerHeight;
    cam.setViewOffset(w, h, w * 0.25, -h * 0.02, w, h);
    const far = Math.max(1, 2.6 / (w / h)); // schermi meno larghi: la pedana deve stare nella sua metà
    cam.up.set(0, 1, 0);
    const c = this.close, y = 0.55 + 0.33 * c;
    this.stand.scale.set(1 - 0.26 * c, 1, 1 - 0.26 * c); // da vicino la pedana non deve finire sotto al pannello
    cam.position.set(0, y + (1.6 - 1.1 * c) * far, (5.8 - 2.5 * c) * far);
    cam.lookAt(0, y, 0);
    cam.updateProjectionMatrix();
    this.stage.render(this.scene);
  }

  /** Foto di tutti i piloti e i kart, per le schede. */
  portraits() {
    return takePortraits(this.stage, this.view.color, lights);
  }

  dispose() {
    this.stage.camera.clearViewOffset();
    this.view.dispose();
  }
}

const LOOK = new THREE.Vector3();
const LAUNCH = ['', '#f2f59a', '#a4ec74', '#2dff55']; // colori della partenza: gli stessi della lancetta
const NO_ERR = { x: 0, y: 0, z: 0, h: 0, mh: 0 };
/**
 * Dove disegnare un kart: la sua altezza è relativa alla strada, che può essere in quota.
 * `err` (solo in rete) è lo scarto tra dove lo si vedeva e dove sta davvero: si riassorbe in pochi istanti.
 */
function placeOf(k) {
  const e = k.err ?? NO_ERR;
  return {
    x: k.x + e.x, y: k.y + k.gy + e.y, z: k.z + e.z,
    h: k.h + e.h, mh: k.mh + e.mh, gy: k.gy + e.y,
    roadA: k.roadA ?? k.h, roadSlope: k.roadSlope ?? 0, roadBank: k.roadBank ?? 0,
  };
}

/** Targhetta col nome sopra il kart di un amico. */
function nameTag(name, color) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = "400 44px 'Parkir Liar', 'Lilita One', sans-serif";
  g.font = font;
  c.width = Math.ceil(g.measureText(name).width) + 44;
  c.height = 72;
  g.font = font;
  g.fillStyle = 'rgb(36 27 61 / .72)';
  g.beginPath();
  g.roundRect(0, 0, c.width, c.height, 22);
  g.fill();
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, c.width / 2, c.height / 2 + 3);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, fog: false }));
  tag.userData.ratio = c.width / c.height;
  return tag;
}

export class RaceView {
  constructor(stage, race, player) {
    this.stage = stage;
    this.race = race;
    this.player = player;
    this.scene = new THREE.Scene();
    const C = themeOf(race.track);
    this.scene.fog = new THREE.Fog(C.sky.low, ...(C.fog ?? [130, 420]));
    stage.camera.far = C.far ?? 900;
    stage.camera.updateProjectionMatrix();
    lights(this.scene, C.light);
    this.track = buildTrackView(race.track);
    this.sky = this.track.getObjectByName('sky');
    this.fragile = this.track.getObjectByName('fragile'); // guardrail che si può sfondare
    // piste ripide (montagna): la telecamera segue la pendenza e non resta indietro in quota
    this.steep = (race.track.pitch ?? 0) > 0.5;
    this.camPitch = this.steep ? this.wantCamPitch(player) : 0;
    this.camJump = 0;
    this.camPos = new THREE.Vector3(); // dove stava la telecamera nell'ultimo fotogramma
    this.camQuat = new THREE.Quaternion();
    this.toss = null; // ripresa ferma di chi cade dal giro della morte
    this.loopK = 0; // 1 = telecamera agganciata al giro della morte
    this.snap = true;
    this.scene.add(this.track);
    this.karts = race.karts.map((k) => {
      const v = new KartView(k.build, k.color);
      v.addTo(this.scene);
      return v;
    });
    this.drones = race.karts.map(() => null); // il drone di recupero si costruisce alla prima caduta
    this.tags = race.karts.map((k) => {
      if (!k.human || k === player) return null;
      const tag = nameTag(k.name, k.color);
      this.scene.add(tag);
      return tag;
    });
    this.fx = new Effects(this.scene, race.track, race.boxes.length);
    // la macchia lasciata dietro parte dalla mano di chi la butta: agli effetti servono i kart e la telecamera
    this.fx.camera = stage.camera;
    this.fx.thrower = (id) => ({ view: this.karts[id], kart: race.karts[id], mine: id === this.player.id });
    this.prev = new Map();
    this.camA = player.h;
    this.camY = player.gy ?? 0;
    this.camDrift = 0;
    this.camBank = 0;
    this.camBack = 0; // col drone la camera si allarga: si deve vedere chi ti porta
    this.fov = 60;
    this.shake = 0;
    this.stormT = -1; // secondi dall'ultimo fulmine usato da chiunque; -1 = nessun lampo in corso
    this.alpha = 1;
    this.savePrev();
    stage.camera.clearViewOffset();
  }

  /** Da chiamare prima di ogni passo: serve a interpolare tra due passi di fisica. */
  savePrev() {
    for (const k of this.race.karts) {
      const p = placeOf(k);
      this.store(`k${k.id}`, p.x, p.y, p.z, p.h, p.mh, p.gy, p.roadA, p.roadSlope, p.roadBank);
      this.prev.get(`k${k.id}`).u = k.flight?.kind === 'loop' ? k.flight.u : -1;
    }
    for (const l of this.race.lasers) this.store(`l${l.id}`, l.x, l.y, l.z, l.a);
  }

  store(key, x, y, z, h, mh = h, gy = 0, roadA = h, roadSlope = 0, roadBank = 0) {
    const p = this.prev.get(key);
    if (p) Object.assign(p, { x, y, z, h, mh, gy, roadA, roadSlope, roadBank });
    else this.prev.set(key, { x, y, z, h, mh, gy, roadA, roadSlope, roadBank });
  }

  pose(key, o, h, mh = h, gy = 0, roadA = h, roadSlope = 0, roadBank = 0) {
    const p = this.prev.get(key);
    const a = this.alpha;
    if (!p || Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) > 12) return { x: o.x, y: o.y, z: o.z, h, mh, gy, roadA, roadSlope, roadBank };
    return {
      x: p.x + (o.x - p.x) * a,
      y: p.y + (o.y - p.y) * a,
      z: p.z + (o.z - p.z) * a,
      h: p.h + wrapAngle(h - p.h) * a,
      mh: p.mh + wrapAngle(mh - p.mh) * a,
      gy: p.gy + (gy - p.gy) * a,
      roadA: p.roadA + wrapAngle(roadA - p.roadA) * a,
      roadSlope: p.roadSlope + (roadSlope - p.roadSlope) * a,
      roadBank: (p.roadBank ?? 0) + (roadBank - (p.roadBank ?? 0)) * a,
    };
  }

  /** La targhetta si legge anche da lontano e sparisce quando il kart è addosso alla telecamera. */
  placeTag(tag, pose) {
    tag.position.set(pose.x, pose.y + 2.3, pose.z);
    const d = tag.position.distanceTo(this.stage.camera.position);
    const size = 0.42 * Math.max(1, Math.min(5, d / 13));
    tag.position.y += size / 2;
    tag.scale.set(tag.userData.ratio * size, size, 1);
    tag.material.opacity = Math.max(0, Math.min(1, (d - 7) / 4));
    tag.visible = tag.material.opacity > 0;
  }

  kartPose(k) {
    const p = placeOf(k);
    const pose = this.pose(`k${k.id}`, p, p.h, p.mh, p.gy, p.roadA, p.roadSlope, p.roadBank);
    if (k.flight?.kind === 'loop') { // sul giro della morte conta il piano dell'anello in quel punto, non l'alto del mondo
      const u0 = this.prev.get(`k${k.id}`)?.u ?? -1;
      const { loop } = this.race.track;
      pose.loop = { ...loop.at(u0 >= 0 ? u0 + (k.flight.u - u0) * this.alpha : k.flight.u, k.flight.lat), a: loop.a };
    }
    return pose;
  }

  /** Traduce gli eventi della simulazione in particelle e scossoni. */
  onEvent(e) {
    const { fx, race, player } = this;
    const k = race.karts[e.kart];
    const mine = e.kart === player.id;
    switch (e.type) {
      case 'hit':
        fx.explode(e.x, e.y, e.z, LASER_COLOR[e.kind] ?? '#ffc31f');
        fx.puff(e.x, (k?.gy ?? 0) + 0.5, e.z, 6, '#e9e2ff', 5);
        if (mine) this.shake = 1;
        break;
      case 'launch':
        for (const i of [0, 1]) {
          const p = this.karts[e.kart].rearWheel(i, new THREE.Vector3());
          fx.explode(p.x, p.y, p.z, LAUNCH[e.level], 4 + e.level * 5, 4 + e.level * 2, k);
          fx.puff(p.x, p.y + 0.15, p.z, 2 + e.level * 3, '#ffffff', 3);
        }
        if (e.level === 3) fx.ring(k.x, k.z, 3.6, LAUNCH[3], k.gy + 0.15);
        break;
      case 'stall': // il motore scoppia: botto, scintille e una nuvola nera
        fx.explode(k.x, k.gy + 0.5, k.z, '#ff6a1f', 34, 9);
        fx.explode(k.x, k.gy + 0.5, k.z, '#ffd21f', 14, 6);
        fx.ring(k.x, k.z, 4.2, '#ff6a1f', k.gy + 0.15);
        for (let i = 0; i < 16; i++) this.soot(this.karts[e.kart], 1.7);
        if (mine) this.shake = 1;
        break;
      case 'miniturbo':
        fx.explode(k.x, k.gy + 0.2, k.z, FLAME[e.level], 14, 6, k);
        break;
      case 'level':
        for (const i of [0, 1]) {
          const p = this.karts[e.kart].rearWheel(i, new THREE.Vector3());
          fx.explode(p.x, p.y, p.z, FLAME[e.level], 6, 4, k);
        }
        break;
      case 'burst':
        fx.explode(e.x, e.y, e.z, LASER_COLOR[e.color], 12, 6);
        break;
      case 'blast':
        fx.explode(e.x, (e.y ?? 0) + 0.5, e.z, LASER_COLOR.blue, 40, 14);
        fx.ring(e.x, e.z, 8, '#8fd0ff', (e.y ?? 0) + 0.15);
        break;
      case 'ricochet':
        fx.explode(e.x, 0.6, e.z, LASER_COLOR.green, 6, 5);
        break;
      case 'shockwave':
        fx.ring(e.x, e.z, 6.5, '#ffe27a', k.gy + 0.15);
        fx.puff(e.x, k.gy + 0.2, e.z, 12, '#fff3d6', 14);
        if (mine) this.shake = Math.max(this.shake, 0.5);
        break;
      case 'loopIn':
        fx.explode(k.x, k.gy + 0.3, k.z, '#ffd21f', 16, 8, k);
        fx.ring(k.x, k.z, 5, '#58f3ff', k.gy + 0.2);
        break;
      case 'loopFall': // si stacca dal soffitto
        fx.explode(e.x, e.y, e.z, '#ff6fc0', 18, 8);
        fx.puff(e.x, e.y, e.z, 8, '#ffffff', 5);
        if (mine) this.shake = Math.max(this.shake, 0.7);
        break;
      case 'flatten':
        fx.puff(e.x, e.y + 0.2, e.z, 14, '#fff3d6', 11);
        fx.ring(e.x, e.z, 4.5, '#ffd21f', e.y + 0.15);
        if (mine) this.shake = Math.max(this.shake, 0.9);
        break;
      case 'jump':
        fx.puff(k.x, k.gy + 0.2, k.z, 6, '#ffffff', 4);
        break;
      case 'trick':
        fx.explode(k.x, k.y + k.gy + 0.4, k.z, '#ffd21f', 14, 7, k);
        fx.ring(k.x, k.z, 3.2, '#ffd21f', k.y + k.gy + 0.2);
        break;
      case 'trickBoost':
        fx.explode(k.x, k.gy + 0.25, k.z, '#ffaa1f', 16, 7, k);
        fx.ring(k.x, k.z, 3.8, '#27c6f5', k.gy + 0.15);
        break;
      case 'box':
        fx.explode(e.x, (e.y ?? 0) + 0.9, e.z, '#ffb400', 14, 7, k);
        break;
      case 'wall':
        fx.explode(e.x, k.gy + 0.3, e.z, '#ffd9a0', 6, 5, k);
        if (mine) this.shake = Math.max(this.shake, Math.min(0.6, e.power / 30));
        break;
      case 'bump':
        fx.explode(e.x, race.karts[e.a].gy + 0.4, e.z, '#fff3d6', 6, 5, race.karts[e.a]);
        if (e.a === player.id || e.b === player.id) this.shake = Math.max(this.shake, 0.3);
        break;
      case 'struck':
        // il cielo si scurisce, poi il fulmine cala sul kart: scintille e scossone all'impatto
        this.karts[e.kart].zap(STRIKE_DELAY);
        fx.strike(e.kart, STRIKE_DELAY, () => { if (mine) this.shake = 0.8; });
        break;
      case 'splash': {
        // tonfo in acqua: schizzo e cerchio sul pelo dell'acqua
        const y = e.y + 0.7;
        fx.ring(e.x, e.z, 7, '#dff4ff', y + 0.1);
        fx.explode(e.x, y, e.z, '#bdf0ff', 26, 7);
        fx.puff(e.x, y, e.z, 14, '#ffffff', 6);
        if (mine) this.shake = Math.max(this.shake, 0.45);
        break;
      }
      case 'cannon':
        // il mortaio spara: lampo, fumo e un bel colpo
        fx.explode(e.x, e.y + 1, e.z, '#ffb400', 30, 14);
        fx.ring(e.x, e.z, 9, '#ffd21f', e.y + 0.3);
        fx.puff(e.x, e.y + 1.5, e.z, 18, '#e9e2ff', 9);
        if (mine) this.shake = 1;
        break;
      case 'landing':
        fx.ring(e.x, e.z, e.kind === 'drop' ? 5 : 7, '#fff3d6', e.y + 0.15);
        fx.puff(e.x, e.y + 0.3, e.z, 14, '#d9b48a', 7);
        if (mine) this.shake = Math.max(this.shake, 0.6);
        break;
      case 'smash':
        // il guardrail di legno va in pezzi
        fx.explode(e.x, e.y + 0.4, e.z, '#a8683a', 26, 9);
        fx.explode(e.x, e.y + 0.6, e.z, '#ffd21f', 10, 6);
        if (mine) this.shake = 0.9;
        break;
      case 'squeak': // rimbalzo sulla paperella di gomma
        fx.explode(e.x, e.y + 1, e.z, '#ffd51f', 12, 6);
        fx.puff(e.x, e.y + 0.6, e.z, 6, '#ffffff', 5);
        if (mine) this.shake = Math.max(this.shake, 0.35);
        break;
      case 'bumper': // rimbalzo su un autoscontro: scintille e un bello scossone
        fx.explode(e.x, e.y + 0.6, e.z, '#5ee6ff', 14, 8);
        fx.explode(e.x, e.y + 0.6, e.z, '#ffd21f', 8, 6);
        fx.ring(e.x, e.z, 3.6, '#5ee6ff', e.y + 0.15);
        if (mine) this.shake = Math.max(this.shake, 0.4);
        break;
      case 'smashObstacle':
        fx.explode(e.x, e.y, e.z, '#ffd21f', 24, 10);
        fx.explode(e.x, e.y + 0.4, e.z, '#ff48d0', 14, 7);
        fx.ring(e.x, e.z, 5.5, '#ffd21f', e.y - 0.8);
        if (mine) this.shake = Math.max(this.shake, 0.55);
        break;
      case 'hitEnemy':
        fx.explode(e.x, e.y, e.z, '#ff3d55', 22, 9);
        fx.puff(e.x, e.y + 0.4, e.z, 10, '#fff3d6', 7);
        if (mine) this.shake = Math.max(this.shake, 0.5);
        break;
      case 'thwompSlam': {
        fx.ring(e.x, e.z, (e.r ?? 3.4) * 2.1, '#ffd21f', e.y + 0.12);
        fx.puff(e.x, e.y + 0.35, e.z, 10, '#fff3d6', 6);
        fx.explode(e.x, e.y + 0.3, e.z, '#ffd21f', 12, 6);
        const d = Math.hypot(player.x - e.x, player.z - e.z);
        if (d < 55) this.shake = Math.max(this.shake, 0.38 * (1 - d / 55));
        break;
      }
      case 'fall':
        fx.puff(e.x, e.y, e.z, 8, '#f4f8ff', 6);
        break;
      case 'pad':
        if (mine) fx.explode(k.x, k.gy + 0.3, k.z, '#ff7a1f', 6, 4, k);
        break;
      case 'respawn':
        // chi arriva appeso al drone è già inquadrato; rimessi in pista di colpo, la camera si riallinea subito
        if (mine && !e.drone) this.snap = true;
        fx.puff(k.x, k.y + k.gy, k.z, 10, '#ffffff', 5);
        break;
      case 'planeEnd':
        fx.puff(k.x, k.y + k.gy, k.z, 10, '#ffffff', 5);
        break;
      case 'use': {
        const v = this.karts[e.kart];
        if (e.item === 'lightning') this.stormT = 0; // il cielo si scurisce per tutti, chiunque lo usi
        v.playUse(e.item, e.back, e.ahead);
        if (k.plane <= 0) {
          const p = v.handPos(new THREE.Vector3());
          fx.explode(p.x, p.y - 0.4, p.z, ITEM_COLOR[e.item] ?? '#fff3d6', 8, 4.5, k);
        }
        if (e.item === 'shield' || e.item === 'shield2') fx.ring(k.x, k.z, 3.4, ITEM_COLOR[e.item], k.y + k.gy + 0.2);
        break;
      }
      case 'shieldHit': {
        // la bolla para il colpo: lampo, scintille e anello; se era l'ultimo colpo, scoppia
        const strong = k.shieldMax > ITEM.shield.t + 0.5;
        const color = strong ? '#ffd21f' : '#5fd0ff';
        const y = k.y + k.gy;
        this.karts[e.kart].bubble.hit();
        fx.explode(k.x, y + 0.7, k.z, color, e.left > 0 ? 14 : 30, e.left > 0 ? 8 : 12, k);
        fx.ring(k.x, k.z, e.left > 0 ? 3.4 : 4.6, color, y + 0.2);
        if (e.left <= 0) fx.puff(k.x, y + 0.6, k.z, 8, '#e9f8ff', 5);
        if (mine) this.shake = Math.max(this.shake, e.left > 0 ? 0.35 : 0.5);
        break;
      }
      case 'shieldEnd': {
        // la bolla si spegne da sola
        const y = k.y + k.gy;
        fx.explode(k.x, y + 0.7, k.z, '#bfeaff', 10, 5, k);
        fx.puff(k.x, y + 0.6, k.z, 6, '#e9f8ff', 4);
        break;
      }
    }
  }

  /** Uno sbuffo di fumo nero dal motore. */
  soot(view, spread = 0.8) {
    const p = view.exhaust(0, new THREE.Vector3());
    const back = view.exhaust(1, new THREE.Vector3());
    if (back) p.lerp(back, Math.random());
    const g = 0.12 + Math.random() * 0.16;
    this.fx.smoke.add(p.x, p.y + 0.25, p.z, {
      floor: p.y - 0.3, vx: (Math.random() - 0.5) * spread, vz: (Math.random() - 0.5) * spread, vy: 1.3 + Math.random() * 1.7,
      size: 0.2 + Math.random() * 0.14, grow: 0.6, life: 0.8 + Math.random() * 0.6, color: new THREE.Color(g, g * 0.92, g * 1.1),
    });
  }

  /** In griglia gli scarichi sbuffano sempre più forte; nel rosso esce fumo nero con qualche scintilla. */
  revving(k, view, dt) {
    const red = k.rev >= START.red;
    if (Math.random() < dt * (5 + 26 * k.rev)) {
      const p = view.exhaust(Math.random() < 0.5 ? 0 : 1, new THREE.Vector3()) ?? view.exhaust(0, new THREE.Vector3());
      const v = 1.2 + 2.6 * k.rev;
      this.fx.smoke.add(p.x, p.y, p.z, {
        floor: p.y - 0.3, vx: -Math.sin(k.h) * v + (Math.random() - 0.5), vz: -Math.cos(k.h) * v + (Math.random() - 0.5), vy: 0.3 + Math.random() * 0.6,
        size: 0.06 + 0.07 * k.rev, grow: 0.2 + 0.15 * k.rev, life: 0.3 + Math.random() * 0.25, color: red ? '#4a4355' : '#e8e4f2',
      });
    }
    if (!red) return;
    if (Math.random() < dt * 22) this.soot(view);
    if (Math.random() < dt * 30) {
      const p = view.exhaust(0, new THREE.Vector3());
      this.fx.sparks.add(p.x, p.y, p.z, { floor: k.gy + 0.05, vx: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 4, vy: 1.5 + Math.random() * 3, g: 14, size: 0.07, life: 0.35, color: '#ff8a1f' });
    }
    if (k === this.player) this.shake = Math.max(this.shake, 0.4);
  }

  trails(k, view, dt) {
    const { fx } = this;
    if (k.rev > 0) this.revving(k, view, dt);
    if (k.stall > 0 && Math.random() < dt * 34) this.soot(view);
    if (k.plane > 0) {
      fx.puff(k.x - Math.sin(k.h) * 1.8, k.y + k.gy + 0.4, k.z - Math.cos(k.h) * 1.8, 1, '#ffffff', 1);
      return;
    }
    const ground = !k.air && k.v > 4 && !k.flight;
    // nell'acqua (vasca, water) le ruote sollevano spruzzi
    const zone = ground && this.race.track.zoneAt ? this.race.track.zoneAt(k.x, k.z, k.s, k.lat, k.cut) : null;
    if (zone?.kind === 'water' && Math.random() < dt * 30) {
      const p = view.rearWheel(Math.random() < 0.5 ? 0 : 1, new THREE.Vector3());
      fx.puff(p.x, p.y + 0.2, p.z, 1, '#e6f8ff', 2.2);
    }
    for (const i of [0, 1]) {
      const key = k.id * 2 + i;
      if (ground && (k.drifting || k.spin > 0)) {
        const p = view.rearWheel(i, new THREE.Vector3());
        if (!k.offroad) fx.skid(key, p.x, p.y, p.z);
        if (Math.random() < dt * 20) fx.puff(p.x, p.y + 0.12, p.z, 1, k.offroad ? '#d9a066' : '#ffffff', 1.4);
        if (k.level > 0 && Math.random() < dt * (20 + k.level * 16)) {
          fx.sparks.add(p.x, p.y + 0.15, p.z, {
            floor: k.gy + 0.05,
            vx: (Math.random() - 0.5) * 5 + Math.sin(k.mh) * k.v * 0.6, vz: (Math.random() - 0.5) * 5 + Math.cos(k.mh) * k.v * 0.6,
            vy: 2 + Math.random() * 4, g: 16, size: 0.07 + k.level * 0.035, life: 0.35, color: FLAME[k.level],
          });
        }
      } else {
        fx.endSkid(key);
        if (ground && k.offroad && Math.random() < dt * 18) {
          const p = view.rearWheel(i, new THREE.Vector3());
          fx.puff(p.x, p.y + 0.15, p.z, 1, k.cut >= 0 ? '#d9a066' : '#a5e07a', 1.6);
        }
      }
    }
    if (k.tricking && Math.random() < dt * 45) {
      fx.sparks.add(k.x + (Math.random() - 0.5) * 0.9, k.y + k.gy + 0.4 + Math.random() * 0.4, k.z + (Math.random() - 0.5) * 0.9, {
        floor: k.gy + 0.05,
        vx: Math.sin(k.mh) * k.v * 0.75 + (Math.random() - 0.5) * 3,
        vz: Math.cos(k.mh) * k.v * 0.75 + (Math.random() - 0.5) * 3,
        vy: 1.5 + Math.random() * 2.5,
        size: 0.09,
        life: 0.35,
        color: Math.random() < 0.5 ? '#ffd21f' : '#27c6f5',
      });
    }
    if (k.energy > 0 && Math.random() < dt * 40) {
      fx.sparks.add(k.x + (Math.random() - 0.5) * 1.6, k.gy + 0.4 + Math.random(), k.z + (Math.random() - 0.5) * 1.6, {
        vx: Math.sin(k.mh) * k.v * 0.8, vz: Math.cos(k.mh) * k.v * 0.8, vy: 2, size: 0.1, life: 0.45, color: new THREE.Color().setHSL(Math.random(), 1, 0.6),
      });
    }
  }

  update(alpha, dt, frozen) {
    this.alpha = alpha;
    const step = frozen ? 0 : dt;
    this.race.karts.forEach((k, i) => {
      const v = this.karts[i];
      const pose = this.kartPose(k);
      v.update(k, pose, step);
      if (k.flight?.kind === 'drone') this.drones[i] ??= new DroneView(this.scene);
      this.drones[i]?.update(k, pose, step);
      if (this.tags[i]) this.placeTag(this.tags[i], pose);
      if (step) this.trails(k, v, step);
    });
    this.fx.update(this.race, step, (l) => this.pose(`l${l.id}`, l, l.a));
    if (this.fragile) this.fragile.visible = !this.race.track.barriers.some((b) => b.fragile && b.broken > 0);
    if (this.prev.size > 200) for (const key of this.prev.keys()) if (key[0] === 'l' && !this.race.lasers.some((l) => `l${l.id}` === key)) this.prev.delete(key);
    this.moveCamera(dt);
    this.track.userData.update?.(step, this.stage.camera.position); // scenografia che si muove
    if (this.stormT >= 0 && (this.stormT += step) >= STORM_LENGTH) this.stormT = -1;
    this.fx.darken(stormDark(this.stormT));
    this.fx.electric(this.race, this.karts, step, this.stage.camera.position);
    this.stage.render(this.scene);
  }

  /** Pendenza ideale della camera: fonde strada sotto al kart e tratto 16m davanti. */
  wantCamPitch(k) {
    const track = this.race.track;
    if (k.flight?.kind === 'drone') return 0;
    if (k.flight?.kind === 'cannon') return Math.max(-0.45, Math.min(0.92, (k.slope || 0) * 0.72));
    if (k.flight?.kind === 'drop') return Math.max(-0.55, Math.min(0.25, Math.atan2(k.vy || 0, Math.max(15, k.v || 15)) * 0.65));
    const rf = track.roadFrame(k.s, k.cut);
    const dirSign = Math.cos(wrapAngle(k.mh - rf.a)) >= 0 ? 1 : -1;
    const slLocal = rf.slope * dirSign;
    const LA = 22;
    const ds2d = Math.max(5, Math.min(22, LA * Math.cos(rf.slope)));
    let pHere, pAhead;
    if (k.cut >= 0 && track.cut) {
      pHere = track.cutAt(k.cut);
      const uAhead = k.cut + (dirSign * ds2d) / track.cut.length;
      if (uAhead > 1) pAhead = track.at(track.cutTo + (uAhead - 1) * track.cut.length, 0);
      else if (uAhead < 0) pAhead = track.at(track.cutFrom + uAhead * track.cut.length, 0);
      else pAhead = track.cutAt(uAhead);
    } else {
      pHere = track.at(k.s, 0);
      let sAhead = k.s + dirSign * ds2d;
      if (track.cannon && !track.inCannon(k.s)) {
        const pad = track.ds + 0.5;
        if (dirSign > 0 && track.wrapS(track.cannon.from - k.s) < ds2d + pad) sAhead = track.cannon.from - pad;
        else if (dirSign < 0 && track.wrapS(k.s - track.cannon.to) < ds2d + pad) sAhead = track.cannon.to + pad;
      }
      pAhead = track.at(sAhead, 0);
    }
    const hDist = Math.hypot(pAhead.x - pHere.x, pAhead.z - pHere.z);
    const slAhead = hDist > 2 ? Math.atan2(pAhead.y - pHere.y, hDist) : slLocal;
    const blended = slLocal * 0.35 + slAhead * 0.65;
    return blended >= 0 ? Math.min(1.22, blended * 0.95) : Math.max(-1.05, blended * 0.92);
  }

  moveCamera(dt) {
    const k = this.player;
    const p = this.kartPose(k);
    const cam = this.stage.camera;
    const snap = this.snap;
    this.snap = false;
    // segue la direzione di marcia interpolata, non il muso: così la derapata si vede fluida e di traverso
    this.camA = snap ? p.mh : wrapAngle(this.camA + wrapAngle(p.mh - this.camA) * (1 - Math.exp(-8.5 * dt)));
    const wantDrift = k.drifting ? k.steer * (k.slide || 0) : 0;
    this.camDrift += (wantDrift - this.camDrift) * (1 - Math.exp(-5.5 * dt));
    const rush = Math.max(0, k.v / k.p.vmax - 1);
    this.fov += (60 + Math.min(20, rush * 55) - this.fov) * Math.min(1, 6 * dt);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const s = this.shake ** 2 * 0.35;
    const back = 5.7 + this.camBack + (k.plane > 0 ? 1.6 : 0) + (k.flight?.kind === 'cannon' ? 3 : 0);
    this.camBack = snap ? 0 : this.camBack + ((k.flight?.kind === 'drone' ? 2.6 : 0) - this.camBack) * (1 - Math.exp(-5 * dt));
    const sx = Math.sin(this.camA), cz = Math.cos(this.camA);
    // in derapata sposta leggermente la camera verso l'esterno e guarda verso l'interno curva
    const outX = cz * this.camDrift, outZ = -sx * this.camDrift;
    if (this.steep) {
      // la quota della strada si segue subito (sulle rampe cambia di decine di metri al
      // secondo), i salti con dolcezza; la camera si inclina con la pendenza
      // nei voli guidati (cannone, caduta dal ponte) la camera sta col kart
      // nei tuffi lunghi del Bagno la camera segue tutta l'altezza, se no il kart esce dall'inquadratura
      const follow = k.flight ? 1 : this.race.track.layers ? 0.75 + 0.25 * Math.min(1, Math.max(0, (p.y - p.gy - 4) / 8)) : 0.75;
      const jumpTarget = (p.y - p.gy) * follow;
      this.camJump = snap ? jumpTarget : this.camJump + (jumpTarget - this.camJump) * (1 - Math.exp(-(k.flight ? 16 : 10) * dt));
      // appesi al drone non c'è una strada sotto a cui riferirsi: si insegue la quota del kart
      if (k.flight?.kind === 'drone') this.camJump = this.camY + (p.y + 0.8 - this.camY) * (1 - Math.exp(-22 * dt)) - p.gy;
      this.camY = p.gy + this.camJump;
      const want = this.wantCamPitch(k);
      this.camPitch = snap ? want : this.camPitch + (want - this.camPitch) * (1 - Math.exp(-7.5 * dt));
      const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
      const downExtra = Math.max(0, -this.camPitch);
      const upExtra = Math.max(0, this.camPitch - 0.5);
      const upH = 2.85 + downExtra * 0.95 + upExtra * 0.55;
      const backD = back + downExtra * 0.6;
      const lookFwd = 5.5 + downExtra * 3.5 + upExtra * 2.5;
      // (alto, avanti) nel riferimento inclinato -> mondo
      const at = (up, fwd) => [sx * (fwd * cp - up * sp), up * cp + fwd * sp, cz * (fwd * cp - up * sp)];
      const c = at(upH, -backD), l = at(0.95, lookFwd);
      const camX = p.x + c[0] + outX * 0.45 + (Math.random() - 0.5) * s;
      let camY = this.camY + c[1] + (Math.random() - 0.5) * s;
      const camZ = p.z + c[2] + outZ * 0.45 + (Math.random() - 0.5) * s;
      if (!k.flight) {
        const track = this.race.track;
        let roadYAtCam = null;
        if (track.layers) {
          // vasca, catino e tubo: la quota sotto la camera la dice il piano su cui sta il kart
          const cl = track.locate(camX, camZ, k.idx, k.cut >= 0, this.camY);
          const sf = track.surface(camX, camZ, cl.s, cl.lat, cl.cut);
          if (sf && Math.abs(sf.y - this.camY) < 12) roadYAtCam = sf.y;
        } else if (k.cut >= 0 && track.cut) {
          const cc = track.locateCut(camX, camZ);
          if (cc.dist < track.cutHalf + 3) roadYAtCam = track.cutAt(cc.t).y;
        } else {
          const cl = track.locate(camX, camZ, k.idx, false, this.camY);
          if (Math.abs(cl.lat) < track.wall + 4 && !track.inCannon(cl.s)) roadYAtCam = track.heightAt(cl.s);
        }
        if (roadYAtCam !== null) camY = Math.max(camY, roadYAtCam + 1.6);
      }
      cam.up.set(-sx * sp, cp, -cz * sp);
      cam.position.set(camX, camY, camZ);
      cam.lookAt(p.x + l[0] - outX * 0.9, this.camY + l[1], p.z + l[2] - outZ * 0.9);
    } else {
      // la telecamera segue la quota interpolata della strada, e solo in parte i salti
      const drone = k.flight?.kind === 'drone'; // sale in fretta: la camera gli sta dietro e lo inquadra tutto
      const yTarget = drone ? p.y + 0.8 : p.gy + (p.y - p.gy) * 0.75;
      this.camY = snap ? yTarget : this.camY + (yTarget - this.camY) * Math.min(1, (drone ? 22 : 10) * dt);
      const wantBank = !k.air && !k.flight ? (p.roadBank ?? 0) * 0.3 : 0;
      this.camBank = snap ? wantBank : this.camBank + (wantBank - this.camBank) * (1 - Math.exp(-6 * dt));
      const rx = Math.cos(this.camA), rz = -Math.sin(this.camA);
      cam.up.set(rx * Math.sin(this.camBank), Math.cos(this.camBank), rz * Math.sin(this.camBank)).normalize();
      cam.position.set(
        p.x - sx * back + outX * 0.45 + (Math.random() - 0.5) * s,
        2.75 + this.camY + (Math.random() - 0.5) * s,
        p.z - cz * back + outZ * 0.45 + (Math.random() - 0.5) * s,
      );
      cam.lookAt(p.x + sx * 5 - outX * 0.9, 0.95 + this.camY, p.z + cz * 5 - outZ * 0.9);
    }
    this.loopCamera(p, back, snap, dt);
    this.camPos.copy(cam.position);
    this.camQuat.copy(cam.quaternion);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position);
  }

  /** Staccati dall'anello: la telecamera resta dov'era e guarda il kart cadere nel vuoto, poi torna da lui. */
  tossCamera(p, snap, dt) {
    const cam = this.stage.camera, f = this.player.flight;
    if (snap) this.toss = null;
    if (f?.kind === 'toss') {
      this.toss ??= { pos: this.camPos.clone(), from: this.camQuat.clone(), quat: this.camQuat.clone(), t: 0 };
      const o = this.toss, u = Math.min(1, (o.t += dt) / 0.45);
      o.k = 1;
      // gli resta dietro di qualche metro, un po' più in alto: si vede il volo e si vede il vuoto
      LOOK.set(p.x, p.y + 2, p.z);
      const far = o.pos.distanceTo(LOOK);
      cam.position.copy(o.pos).lerp(LOOK, Math.max(0, 1 - 9 / far));
      cam.up.set(0, 1, 0);
      cam.lookAt(p.x, p.y, p.z);
      cam.quaternion.copy(o.quat.copy(o.from).slerp(cam.quaternion, u * u * (3 - 2 * u)));
      this.loopK = 0;
    } else if (this.toss) {
      const o = this.toss, u = (o.k = Math.max(0, o.k - 1.8 * dt)), k = u * u * (3 - 2 * u);
      cam.position.lerp(o.last, k);
      cam.quaternion.slerp(o.quat, k);
      if (!u) this.toss = null;
    } else return false;
    if (f?.kind === 'toss') this.toss.last = cam.position.clone();
    return true;
  }

  /**
   * Sul giro della morte la telecamera sta dietro al kart e "sopra" rispetto all'anello, quindi si capovolge con lui.
   * Entra ed esce sfumando dalla telecamera normale, che intanto continua a essere calcolata.
   */
  loopCamera(p, back, snap, dt) {
    if (this.tossCamera(p, snap, dt)) return;
    if (p.loop) this.loopAt = p.loop;
    const want = p.loop ? 1 : 0;
    this.loopK = snap ? want : Math.max(0, Math.min(1, this.loopK + (want ? 4 : -2.8) * dt));
    if (!this.loopK || !this.loopAt) return;
    const cam = this.stage.camera, { t, n } = this.loopAt, u = this.loopK, k = u * u * (3 - 2 * u);
    const from = cam.position.clone(), q = cam.quaternion.clone();
    // lo sguardo punta un po' in alto: la strada davanti sale sempre
    const at = (f, h) => [p.x + t[0] * f + n[0] * h, p.y + t[1] * f + n[1] * h, p.z + t[2] * f + n[2] * h];
    cam.up.set(...n);
    cam.position.set(...at(-back, 3.1));
    cam.lookAt(...at(7, 2.3));
    cam.position.lerpVectors(from, cam.position, k);
    cam.quaternion.copy(q.slerp(cam.quaternion, k));
  }

  dispose() {
    this.stage.camera.up.set(0, 1, 0);
    this.stage.camera.far = 900;
    this.stage.camera.updateProjectionMatrix();
    for (const v of this.karts) v.dispose();
    for (const t of this.tags) t?.material.map.dispose();
    this.fx.dispose();
    this.scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  }
}
