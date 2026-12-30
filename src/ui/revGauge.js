import { START } from '../sim/config.js';
import { startLevel } from '../sim/start.js';

// La lancetta della partenza: da in basso a sinistra (motore al minimo) a destra (scoppia).
const FROM = -125, SWEEP = 225;
const angle = (v) => FROM + v * SWEEP;
const at = (v, r) => {
  const a = (angle(v) * Math.PI) / 180;
  return `${(100 + Math.sin(a) * r).toFixed(1)} ${(100 - Math.cos(a) * r).toFixed(1)}`;
};
const ring = (a, b, r0, r1) => `M${at(a, r1)}A${r1} ${r1} 0 0 1 ${at(b, r1)}L${at(b, r0)}A${r0} ${r0} 0 0 0 ${at(a, r0)}Z`;
const COLORS = ['#f2f59a', '#a4ec74', '#14c92b'];
const NOW = { '-1': 'Troppo!', 0: 'Dai gas!', 1: 'Dai gas!', 2: 'Dai gas!', 3: 'Così!' }; // mentre si preme
const LABEL = { '-1': 'Motore KO!', 0: 'Partenza', 1: 'Discreta', 2: 'Buona!', 3: 'Perfetta!' };

const { zones, red } = START;
const [bx, by] = at((red + 1) / 2, 59).split(' ').map(Number);
const burst = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2, r = i % 2 ? 5.5 : 12;
  return `${(bx + Math.sin(a) * r).toFixed(1)},${(by - Math.cos(a) * r).toFixed(1)}`;
}).join(' ');

const SVG = `<svg viewBox="0 0 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="rev-rim" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#b9c3d6"/><stop offset="1" stop-color="#737d99"/></linearGradient>
    <radialGradient id="rev-face"><stop offset="0" stop-color="#35303f"/><stop offset="1" stop-color="#121016"/></radialGradient>
    <path id="rev-arc" d="M${at(0.12, 86)}A86 86 0 0 1 ${at(0.88, 86)}"/>
  </defs>
  <circle cx="100" cy="100" r="98" fill="#241b3d"/>
  <circle cx="100" cy="100" r="94" fill="url(#rev-rim)"/>
  <circle cx="100" cy="100" r="79" fill="#241b3d"/>
  <circle cx="100" cy="100" r="76" fill="url(#rev-face)"/>
  <text class="rev-name"><textPath href="#rev-arc" startOffset="50%" text-anchor="middle">SCOPPIOMETRO</textPath></text>
  ${zones.map((z, i) => `<path class="seg z${i + 1}" fill="${COLORS[i]}" d="${ring(z.from, zones[i + 1]?.from ?? red, 45, 75)}"/>`).join('')}
  <path class="seg boom" fill="#ff4326" d="${ring(red, 1, 41, 75)}"/>
  <polygon points="${burst}" fill="#6d1010"/><circle cx="${bx}" cy="${by}" r="3.6" fill="#ffc31f"/>
  ${[0, ...zones.map((z) => z.from), red, 1].map((v) => `<path d="M${at(v, 58)}L${at(v, 75)}" stroke="#fff" stroke-width="6"/>`).join('')}
  <g class="rev-needle"><path d="M94 108L97.5 36Q100 30 102.5 36L106 108Z" fill="#ff5a2b" stroke="#241b3d" stroke-width="3" stroke-linejoin="round"/></g>
  <circle cx="100" cy="100" r="12" fill="#ff5a2b" stroke="#241b3d" stroke-width="4"/><circle cx="97" cy="96" r="3.5" fill="#ffc9a8"/>
</svg><b></b>`;

export class RevGauge {
  constructor(el) {
    this.el = el;
    if (!el.firstChild) el.innerHTML = SVG;
    this.needle = el.querySelector('.rev-needle');
    this.label = el.querySelector('b');
    this.shown = 0;
    this.result = null; // com'è andata, dal via in poi
    this.left = 0;
    this.level = null;
    el.className = 'on';
    this.paint(0);
  }

  paint(level) {
    if (level === this.level) return;
    this.level = level;
    this.el.dataset.level = level;
    this.label.textContent = (this.result === null ? NOW : LABEL)[level];
  }

  /** Al via la lancetta si ferma dov'era e resta un attimo a dire com'è andata. */
  stop(level) {
    this.result = level;
    this.level = null;
    this.left = 1.1;
    // la lancetta disegnata è un soffio indietro: non deve fermarsi in una fascia diversa da quella che ha contato
    const lo = level < 0 ? red : level ? zones[level - 1].from : 0, hi = level < 0 ? 1 : zones[level]?.from ?? red;
    this.shown = Math.max(lo + 0.015, Math.min(hi - 0.015, this.shown));
    this.paint(level);
  }

  hide() {
    this.el.className = '';
    this.left = 0;
  }

  update(rev, dt) {
    if (!this.el.classList.contains('on')) return;
    if (this.result === null) {
      this.shown += (rev - this.shown) * (1 - Math.exp(-28 * dt));
      this.paint(startLevel(this.shown));
    } else if ((this.left -= dt) <= 0) return this.hide();
    // vicino al fondo scala la lancetta trema
    const jitter = this.result === null ? (Math.random() - 0.5) * (this.shown >= red ? 5 : this.shown * 1.6) : 0;
    this.needle.style.transform = `rotate(${(angle(this.shown) + jitter).toFixed(1)}deg)`;
  }
}
