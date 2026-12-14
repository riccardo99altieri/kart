import { DRIFT, ITEM } from '../sim/config.js';
import { ITEMS } from '../sim/items.js';
import { canCueTrick } from '../sim/kart.js';
import { wrapAngle } from '../sim/util.js';
import { ICONS } from './icons.js';

const $ = (s) => document.querySelector(s);
const TYPES = Object.keys(ITEMS);

export const formatTime = (t) => {
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`;
};

/** Scrive nel DOM solo quando il valore cambia: la HUD gira a ogni fotogramma. */
const cache = new WeakMap();
function set(el, key, value) {
  let c = cache.get(el);
  if (!c) cache.set(el, (c = {}));
  if (c[key] === value) return;
  c[key] = value;
  if (key === 'html') el.innerHTML = value;
  else if (key === 'text') el.textContent = value;
  else if (key[0] === '.') el.classList.toggle(key.slice(1), value);
  else el.style.setProperty(key, value);
}

export class Hud {
  constructor(race, player, { tutorial }) {
    this.race = race;
    this.me = player;
    this.el = {
      place: $('#place'), lap: $('#lap'), trick: $('#trick'), item: $('#item'), itemIcon: $('#item-icon'), itemCount: $('#item-count'),
      steer: $('#steer'), needle: $('#needle'), charge: $('#charge'), big: $('#big'), hint: $('#hint'),
      alarm: $('#alarm'), effects: $('#effects'), map: $('#map'), wrong: $('#wrong'),
      left: $('#arrow-l'), right: $('#arrow-r'), driftL: $('#drift-l'), driftR: $('#drift-r'), lines: $('#lines'),
    };
    this.t = 0;
    this.hintT = 0;
    this.lesson = tutorial ? 0 : 99;
    this.el.hint.classList.remove('on');
    this.el.big.className = '';
    this.el.big.textContent = '';
    this.el.steer.style.setProperty('--zone', DRIFT.straightZone);
    this.prepareMap();
    if (tutorial) this.hint('Usa le frecce in basso per sterzare, quelle sopra per derapare', 60);
  }

  prepareMap() {
    const { track } = this.race;
    const size = (this.mapSize = 220);
    const c = this.el.map;
    c.width = c.height = size;
    const { x0, z0, w, h } = track.grid;
    const pad = 20; // la griglia ha già un margine abbondante
    const k = size / (Math.max(w, h) - pad * 2);
    this.toMap = (x, z) => [(x - x0 - w / 2) * k + size / 2, (z - z0 - h / 2) * k + size / 2];
    const base = (this.mapBase = document.createElement('canvas'));
    base.width = base.height = size;
    const g = base.getContext('2d');
    const path = (pts, close) => {
      g.beginPath();
      pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...this.toMap(p.x, p.z)));
      if (close) g.closePath();
    };
    g.lineJoin = g.lineCap = 'round';
    if (track.cut) { path(track.cut.pts); g.strokeStyle = '#e09a4a'; g.lineWidth = 6; g.stroke(); }
    path(track.pts, true);
    g.strokeStyle = '#241b3d'; g.lineWidth = 17; g.stroke();
    g.strokeStyle = '#fff3d6'; g.lineWidth = 10; g.stroke();
    const a = track.at(0, -track.road), b = track.at(0, track.road);
    g.beginPath(); g.moveTo(...this.toMap(a.x, a.z)); g.lineTo(...this.toMap(b.x, b.z));
    g.strokeStyle = '#ff3d55'; g.lineWidth = 6; g.lineCap = 'butt'; g.stroke();
  }

  drawMap() {
    const g = this.el.map.getContext('2d');
    g.clearRect(0, 0, this.mapSize, this.mapSize);
    g.drawImage(this.mapBase, 0, 0);
    const dot = (k, r) => {
      const [x, y] = this.toMap(k.x, k.z);
      g.beginPath(); g.arc(x, y, r, 0, 7);
      g.fillStyle = k.color; g.fill();
      g.lineWidth = 3.5; g.strokeStyle = k === this.me ? '#fff' : '#241b3d'; g.stroke();
    };
    for (const k of this.race.karts) if (k !== this.me) dot(k, 7);
    dot(this.me, 11);
  }

  big(text, cls = '', ms = 900) {
    const b = this.el.big;
    b.textContent = text;
    b.className = '';
    void b.offsetWidth; // fa ripartire l'animazione
    b.className = `on ${cls}`;
    clearTimeout(this.bigTimer);
    this.bigTimer = setTimeout(() => (b.className = ''), ms);
  }

  hint(text, secs = 4) {
    this.el.hint.textContent = text;
    this.el.hint.classList.add('on');
    this.hintT = secs;
  }

  /** Lezioni della prima gara: una alla volta, quando servono davvero. */
  teach(e) {
    if (this.lesson > 4) return;
    const mine = e.kart === this.me.id;
    if (e.type === 'go' && this.lesson === 0) { this.lesson = 1; this.hint('Tocca la freccia derapata sopra quella normale per entrare in derapata', 12); }
    else if (mine && e.type === 'drift' && this.lesson === 1) { this.lesson = 2; this.hint('Resta in derapata o fai zigzag: azzurro, giallo, viola', 9); }
    else if (mine && e.type === 'level' && this.lesson === 2) { this.lesson = 3; this.hint('Raddrizza le ruote al centro e rilascia: parte il mini turbo', 9); }
    else if (mine && e.type === 'miniturbo' && this.lesson <= 3) { this.lesson = 4; this.hint('Perfetto! Più la fiamma è accesa, più il turbo è forte', 4); }
  }

  onEvent(e) {
    this.teach(e);
    const mine = e.kart === this.me.id;
    if (e.type === 'count') this.big(e.n, 'count', 950);
    else if (e.type === 'go') this.big('Via!', 'go', 900);
    else if (mine && e.type === 'lap') this.big(e.lap === this.race.laps ? 'Ultimo giro!' : `Giro ${e.lap}`, 'lap', 1500);
    else if (mine && e.type === 'finish') this.big('Traguardo!', 'go', 2200);
    else if (mine && e.type === 'got' && !this.toldItem && this.lesson < 90) {
      this.toldItem = true;
      this.hint('Tocca il pulsante a destra per usare lo strumento', 4);
    } else if (mine && e.type === 'trick' && !this.toldTrick && this.lesson < 90 && this.hintT <= 0) {
      this.toldTrick = true;
      this.hint("Bella acrobazia! Mini turbo all'atterraggio", 3);
    }
  }

  update(dt, dir, drift = false) {
    const { el, me, race } = this;
    this.t += dt;
    if (this.hintT > 0 && (this.hintT -= dt) <= 0) el.hint.classList.remove('on');

    set(el.place, 'html', `${me.rank}<sup>º</sup>`);
    set(el.place, '.first', me.rank === 1);
    set(el.lap, 'text', `Giro ${Math.min(me.lap, race.laps)}/${race.laps}`);

    // strumento in mano
    if (me.roulette > 0) {
      const i = Math.floor(this.t * 14) % TYPES.length;
      set(el.itemIcon, 'html', ICONS[TYPES[i]]);
      set(el.itemCount, 'text', '');
    } else {
      set(el.itemIcon, 'html', me.item ? ICONS[me.item.type] : '');
      set(el.itemCount, 'text', me.item?.count > 1 ? `×${me.item.count}` : '');
    }
    set(el.item, '.ready', !!me.item && me.roulette <= 0);
    set(el.item, '.rolling', me.roulette > 0);
    set(el.trick, '.ready', !me.ai && canCueTrick(me, race.track));
    set(el.trick, '.active', !!me.tricking);

    // indicatore delle ruote e carica della derapata
    set(el.needle, '--x', me.steer.toFixed(3));
    set(el.steer, '.straight', me.steer === 0);
    set(el.steer, '.drifting', me.drifting);
    set(el.steer, '.in-zone', me.drifting && Math.abs(me.steer) <= DRIFT.straightZone);
    const fill = me.drifting ? Math.min(1, me.charge / DRIFT.thresholds[2]) : 0;
    set(el.steer, '--fill', fill.toFixed(3));
    const level = me.drifting ? String(me.level) : 'off';
    if (el.steer.dataset.level !== level) el.steer.dataset.level = level;
    set(el.left, '.on', dir < 0 && !drift);
    set(el.right, '.on', dir > 0 && !drift);
    set(el.driftL, '.on', dir < 0 && drift);
    set(el.driftR, '.on', dir > 0 && drift);
    set(el.driftL, '.drifting', me.drifting && me.driftDir < 0);
    set(el.driftR, '.drifting', me.drifting && me.driftDir > 0);

    // effetti a tempo
    const list = [
      [me.energy, ITEM.energy.t, 'energy'],
      [me.plane, ITEM.plane.t, 'plane'],
      [me.plug, ITEM.plug.t, 'plug'],
      [me.tyres, ITEM.tyres.t, 'tyres'],
      [me.shrink, me.shrinkMax, 'lightning'],
    ].filter((x) => x[0] > 0);
    set(el.effects, 'html', list.map(([, , k]) => `<i>${ICONS[k]}<b></b></i>`).join(''));
    list.forEach(([v, max], i) => el.effects.children[i].style.setProperty('--left', (v / max).toFixed(3)));

    // laser in arrivo: rosso o blu puntato su di me
    const threat = race.lasers.find((l) => l.target === me.id && l.owner !== me.id && (l.type === 'blue' || Math.hypot(l.x - me.x, l.z - me.z) < 60));
    set(el.alarm, '.on', !!threat);
    if (threat) {
      const d = Math.hypot(threat.x - me.x, threat.z - me.z);
      set(el.alarm, 'html', ICONS[threat.type]);
      set(el.alarm, '--beat', `${Math.max(0.12, Math.min(0.6, d / 90)).toFixed(2)}s`);
      const side = wrapAngle(Math.atan2(threat.x - me.x, threat.z - me.z) - me.mh);
      set(el.alarm, '--side', (-Math.sin(side)).toFixed(2));
    }
    set(el.wrong, '.on', me.wrong > 0.6);
    set(el.lines, 'opacity', Math.max(0, Math.min(0.8, (me.v / me.p.vmax - 1.08) * 3)).toFixed(2));
    this.drawMap();
  }
}
