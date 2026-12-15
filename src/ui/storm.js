import { STORM_LENGTH, STRIKE_DELAY } from '../render/lightning.js';

// Il lampo del fulmine, uguale per tutti i giocatori: il cielo si scurisce (lo fa la scena 3D),
// qualche scarica lo attraversa a scatti e subito dopo il fulmine cala sui kart colpiti.
// Questa tela, sopra la scena e sotto i comandi, disegna la parte di luce: bagliori e scariche nel cielo.

// scariche: [inizio, fine, potenza] in secondi dall'uso; la più forte coincide con l'arrivo dei fulmini
const PULSES = [
  [0.07, 0.1, 0.35],
  [STRIKE_DELAY, STRIKE_DELAY + 0.05, 1],
  [STRIKE_DELAY + 0.09, STRIKE_DELAY + 0.15, 0.75],
  [0.34, 0.375, 0.45],
  [0.46, 0.48, 0.25],
];
// con "meno movimento": un solo lampo, senza balbettii
const CALM_PULSES = [[STRIKE_DELAY, STRIKE_DELAY + 0.14, 0.55]];
const HIT_LENGTH = 0.32;
const MAX_WIDTH = 1280;

/** Un fulmine che scende dall'alto del cielo, con due o tre ramificazioni. Coordinate in pixel della tela. */
function makeBolt(W, H) {
  const pts = [[W * (0.1 + Math.random() * 0.8), -H * 0.03]];
  const steps = 9 + Math.floor(Math.random() * 4);
  const end = H * (0.24 + Math.random() * 0.26); // si ferma nel cielo, sopra l'orizzonte
  const dy = (end - pts[0][1]) / steps;
  for (let i = 0; i < steps; i++) {
    const [x, y] = pts[i];
    pts.push([x + (Math.random() - 0.5) * W * 0.07, y + dy * (0.6 + Math.random() * 0.8)]);
  }
  const forks = [];
  for (let f = 0, n = Math.random() < 0.5 ? 3 : 2; f < n; f++) {
    let [x, y] = pts[2 + Math.floor(Math.random() * (pts.length - 4))];
    const dir = Math.random() < 0.5 ? -1 : 1;
    const branch = [[x, y]];
    for (let s = 0; s < 4; s++) {
      x += dir * W * (0.02 + Math.random() * 0.03);
      y += H * (0.02 + Math.random() * 0.045);
      branch.push([x, y]);
    }
    forks.push(branch);
  }
  return { pts, forks };
}

export class Storm {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    // chi preferisce meno movimento vede un solo lampo, senza lampi a raffica
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.t = -1; // secondi dall'inizio del lampo; -1 = spento
    this.hit = null; // secondi dalla scarica sul giocatore (negativo: in arrivo)
    this.sets = [];
    this.drawn = false;
    this.size();
    this.g.clearRect(0, 0, this.cv.width, this.cv.height);
  }

  size() {
    const scale = Math.min(1, MAX_WIDTH / Math.max(1, window.innerWidth));
    const w = Math.round(window.innerWidth * scale), h = Math.round(window.innerHeight * scale);
    if (this.cv.width !== w || this.cv.height !== h) {
      this.cv.width = w;
      this.cv.height = h;
    }
  }

  onEvent(e, mine) {
    if (e.type === 'use' && e.item === 'lightning') this.start();
    else if (e.type === 'struck' && mine && !this.calm) this.hit = -STRIKE_DELAY;
  }

  start() {
    this.size();
    this.t = 0;
    this.sets = [];
  }

  update(dt) {
    if (this.t < 0 && this.hit === null && !this.drawn) return;
    if (this.t >= 0 && (this.t += dt) >= STORM_LENGTH) this.t = -1;
    if (this.hit !== null && (this.hit += dt) > HIT_LENGTH) this.hit = null;
    this.draw();
  }

  draw() {
    const { g, cv, t } = this;
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    this.drawn = false;

    if (t >= 0) {
      this.drawn = true;
      (this.calm ? CALM_PULSES : PULSES).forEach((p, i) => this.pulse(i, p));
    }

    if (this.hit !== null && this.hit >= 0) {
      this.drawn = true;
      const a = (1 - this.hit / HIT_LENGTH) ** 2 * 0.6;
      g.fillStyle = `rgba(255, 250, 220, ${a})`;
      g.fillRect(0, 0, W, H);
    }
  }

  /** Una scarica: lampo di luce sul cielo e fulmini a zig-zag, visibili solo finché dura. */
  pulse(i, [from, to, power]) {
    const { g, cv, t } = this;
    if (t < from || t >= to) return;
    const W = cv.width, H = cv.height, S = H / 450;
    const u = (t - from) / (to - from);
    // dentro la scarica la luce balbetta
    const k = power * (1 - 0.4 * u) * (this.calm || Math.random() < 0.8 ? 1 : 0.5);
    const light = g.createLinearGradient(0, 0, 0, H);
    light.addColorStop(0, `rgba(215, 225, 255, ${0.7 * k})`);
    light.addColorStop(1, `rgba(170, 190, 255, ${0.3 * k})`);
    g.fillStyle = light;
    g.fillRect(0, 0, W, H);

    const bolts = (this.sets[i] ??= Array.from({ length: power > 0.9 ? 4 : power > 0.5 ? 3 : 2 }, () => makeBolt(W, H)));
    g.lineJoin = g.lineCap = 'round';
    for (const b of bolts) {
      const [x0] = b.pts[0];
      const halo = g.createRadialGradient(x0, 0, 0, x0, 0, H * 0.45);
      halo.addColorStop(0, `rgba(200, 215, 255, ${0.4 * k})`);
      halo.addColorStop(1, 'rgba(200, 215, 255, 0)');
      g.fillStyle = halo;
      g.fillRect(0, 0, W, H);
      for (const [lw, style] of [
        [16 * S, `rgba(110, 150, 255, ${0.18 * k})`],
        [6 * S, `rgba(175, 200, 255, ${0.5 * k})`],
        [2.2 * S, `rgba(255, 255, 255, ${Math.min(1, k * 1.2)})`],
      ]) {
        g.strokeStyle = style;
        g.lineWidth = lw;
        this.path(b.pts);
        for (const f of b.forks) {
          g.lineWidth = lw * 0.55;
          this.path(f);
        }
      }
    }
  }

  path(pts) {
    const { g } = this;
    g.beginPath();
    pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
}
