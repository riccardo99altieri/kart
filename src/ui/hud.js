import { DRIFT, ITEM } from '../sim/config.js';
import { canThrowAhead, canThrowBack, ITEMS } from '../sim/items.js';
import { canCueTrick } from '../sim/kart.js';
import { wrapAngle } from '../sim/util.js';
import { RevGauge } from './revGauge.js';
import { ICONS } from './icons.js';
import { Storm } from './storm.js';

const $ = (s) => document.querySelector(s);
const TYPES = Object.keys(ITEMS);

export const formatTime = (t) => {
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`;
};

/** Il suggerimento giusto per chi gioca con le dita o col controller. */
const byHand = (touch, pad) => ('pad' in document.body.dataset ? pad : touch);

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
  /** `best`: record del circuito in secondi (solo prova a tempo). `rookie`: va spiegato il gas; `waiting`: in rete, si aspettano gli altri. */
  constructor(race, player, { tutorial, best = null, rookie = false, waiting = false }) {
    this.race = race;
    this.me = player;
    this.el = {
      race: $('#race'),
      place: $('#place'), best: $('#best'), lap: $('#lap'), trick: $('#trick'), item: $('#item'), itemIcon: $('#item-icon'), itemCount: $('#item-count'),
      steer: $('#steer'), needle: $('#needle'), charge: $('#charge'), big: $('#big'), hint: $('#hint'),
      alarm: $('#alarm'), effects: $('#effects'), map: $('#map'), wrong: $('#wrong'),
      left: $('#arrow-l'), right: $('#arrow-r'), driftL: $('#drift-l'), driftR: $('#drift-r'), lines: $('#lines'),
    };
    this.storm = new Storm($('#storm'));
    this.t = 0;
    this.hintT = 0;
    this.lesson = tutorial ? 0 : 99;
    this.el.hint.classList.remove('on');
    this.el.big.className = '';
    this.el.big.textContent = '';
    this.el.steer.style.setProperty('--zone', DRIFT.straightZone);
    this.prepareMap();
    this.rookie = rookie;
    this.gauge = new RevGauge($('#rev'));
    if (!waiting) this.ready();
    // prova a tempo: il cronometro prende il posto del piazzamento
    this.trial = race.trial;
    cache.delete(this.el.place); // il posto si scrive sia come testo che come html: la memoria non deve restare con la gara prima
    set(this.el.place, '.first', false);
    set(this.el.place, '.clock', this.trial);
    set(this.el.best, 'text', this.trial && best ? `Record ${formatTime(best)}` : '');
  }

  /** Comincia il conto alla rovescia. */
  ready() {
    if (this.rookie) this.hint(byHand('Tieni premuto lo schermo per dare gas: al via la lancetta dev\'essere nel verde scuro, nel rosso il motore scoppia', 'Tieni premuto A per dare gas: al via la lancetta dev\'essere nel verde scuro, nel rosso il motore scoppia'), 60);
    else this.hintT = 0.01;
  }

  /** In rete, prima del conto alla rovescia: chi manca. */
  waitFor(names) {
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names[0];
    this.hint(list ? `Aspetto ${list}…` : 'Aspetto gli altri piloti…', 1);
  }

  /** Via: i comandi ora guidano. */
  go() {
    this.big('Via!', 'via', 900);
    this.hintT = 0.01;
    if (this.trial) this.hint(byHand('Hai tre scatti: tocca il pulsante a destra per usarli', 'Hai tre scatti: premi il grilletto sinistro per usarli'), 4);
  }

  /** Tempo del giro (o della sezione) numero `i + 1`, contando da 0; null se non è ancora finito. */
  splitTime(i) {
    const s = this.me.splits;
    return s[i] === undefined ? null : s[i] - (i > 0 ? s[i - 1] : 0);
  }

  prepareMap() {
    const { track } = this.race;
    const size = (this.mapSize = 220);
    const c = this.el.map;
    c.width = c.height = size;
    const drawPts = track.open ? track.pts.slice(track.startIdx ?? 0, (track.finishIdx ?? track.pts.length - 1) + 1) : track.pts;
    const all = track.cut ? [...drawPts, ...track.cut.pts] : drawPts;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of all) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
    }
    const pad = 16;
    const span = Math.max(x1 - x0, z1 - z0, 1);
    const k = (size - pad * 2) / span;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.toMap = (x, z) => [(x - cx) * k + size / 2, (z - cz) * k + size / 2];
    const base = (this.mapBase = document.createElement('canvas'));
    base.width = base.height = size;
    const g = base.getContext('2d');
    const path = (pts, close) => {
      g.beginPath();
      pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...this.toMap(p.x, p.z)));
      if (close) g.closePath();
    };
    g.lineJoin = g.lineCap = 'round';
    if (track.basin) { path(track.basin.outline(), true); g.fillStyle = 'rgba(127, 214, 242, 0.55)'; g.fill(); } // la vasca: ci si guida dove si vuole
    if (track.cut) { path(track.cut.pts); g.strokeStyle = '#e09a4a'; g.lineWidth = 6; g.stroke(); }
    path(drawPts, !track.open);
    g.strokeStyle = '#241b3d'; g.lineWidth = 17; g.stroke();
    g.strokeStyle = '#fff3d6'; g.lineWidth = 10; g.stroke();
    if (track.open) {
      const s0 = track.at(0);
      const [sx, sy] = this.toMap(s0.x, s0.z);
      g.beginPath(); g.arc(sx, sy, 6, 0, 7); g.fillStyle = '#ffd21f'; g.fill();
      const sEnd = track.at(track.length);
      const [fx, fy] = this.toMap(sEnd.x, sEnd.z);
      g.beginPath(); g.arc(fx, fy, 6.5, 0, 7); g.fillStyle = '#ff3d55'; g.fill();
      if (this.race.sections > 1) {
        for (let i = 1; i < this.race.sections; i++) {
          const sp = track.at((track.length * i) / this.race.sections);
          const [mx, my] = this.toMap(sp.x, sp.z);
          g.beginPath(); g.arc(mx, my, 4.5, 0, 7); g.fillStyle = '#27c6f5'; g.fill();
        }
      }
    } else {
      const a = track.at(0, -track.road), b = track.at(0, track.road);
      g.beginPath(); g.moveTo(...this.toMap(a.x, a.z)); g.lineTo(...this.toMap(b.x, b.z));
      g.strokeStyle = '#ff3d55'; g.lineWidth = 6; g.lineCap = 'butt'; g.stroke();
    }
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

  /** Nella prova a tempo, a ogni giro (o sezione) dice quanto ci si è messi. */
  showSplit(word, i) {
    const t = this.trial ? this.splitTime(i) : null;
    if (t !== null) this.hint(`${word} ${i + 1}: ${formatTime(t)}`, 3.5);
  }

  /** Lezioni della prima gara: una alla volta, quando servono davvero. */
  teach(e) {
    if (this.lesson > 4) return;
    const mine = e.kart === this.me.id;
    if (e.type === 'go' && this.lesson === 0) { this.lesson = 1; this.hint(byHand('Usa le frecce in basso per sterzare, quelle sopra per derapare', 'Sterza con la levetta; col grilletto destro premuto derapi'), 14); }
    else if (mine && e.type === 'drift' && this.lesson === 1) { this.lesson = 2; this.hint('Resta in derapata o fai zigzag: azzurro, giallo, viola', 9); }
    else if (mine && e.type === 'level' && this.lesson === 2) { this.lesson = 3; this.hint('Raddrizza le ruote al centro e rilascia: parte il mini turbo', 9); }
    else if (mine && e.type === 'miniturbo' && this.lesson <= 3) { this.lesson = 4; this.hint('Perfetto! Più la fiamma è accesa, più il turbo è forte', 4); }
  }

  onEvent(e) {
    if (e.type === 'go') this.go();
    this.teach(e);
    const mine = e.kart === this.me.id;
    this.storm.onEvent(e, mine);
    if (e.type === 'count') this.big(e.n, `count n${e.n}`, 950);
    else if (mine && e.type === 'launch') this.gauge.stop(e.level);
    else if (mine && e.type === 'stall') this.gauge.stop(-1);
    else if (mine && e.type === 'section') {
      this.big(e.section === e.total ? 'Ultimo tratto!' : `Sezione ${e.section}/${e.total}`, 'lap', 1500);
      this.showSplit('Sezione', e.section - 2);
    } else if (mine && e.type === 'lap') {
      this.big(e.lap === this.race.laps ? 'Ultimo giro!' : `Giro ${e.lap}`, 'lap', 1500);
      this.showSplit('Giro', e.lap - 2);
    }
    else if (mine && e.type === 'finish') this.big('Traguardo!', 'go', 2200);
    else if (mine && e.type === 'shieldHit') this.big(e.left > 0 ? 'Parato!' : 'Scudo rotto!', 'lap', 900);
    else if (mine && e.type === 'got' && !this.toldItem && this.lesson < 90) {
      this.toldItem = true;
      const t = this.me.item?.type;
      if (canThrowBack(this.me.item)) this.hint(byHand('Tocca il pulsante per lanciare avanti, trascinalo in basso per lanciare indietro', 'Grilletto sinistro per lanciare avanti; con la levetta in giù lanci indietro'), 6);
      else if (canThrowAhead(this.me.item)) this.hint(byHand('Tocca il pulsante per lasciare la macchia, trascinalo in su per lanciarla avanti', 'Grilletto sinistro per lasciare la macchia; con la levetta in su la lanci avanti'), 6);
      else if (t === 'shield' || t === 'shield2') this.hint(byHand('Tocca il pulsante: la bolla ti protegge finché non vieni colpito', 'Premi il grilletto sinistro: la bolla ti protegge finché non vieni colpito'), 5);
      else this.hint(byHand('Tocca il pulsante a destra per usare lo strumento', 'Premi il grilletto sinistro per usare lo strumento'), 4);
    } else if (mine && e.type === 'trick' && !this.toldTrick && this.lesson < 90 && this.hintT <= 0) {
      this.toldTrick = true;
      this.hint("Bella acrobazia! Mini turbo all'atterraggio", 3);
    }
  }

  update(dt, dir, drift = false) {
    const { el, me, race } = this;
    this.t += dt;
    this.storm.update(dt);
    const grid = race.time < 0;
    set(el.race, '.grid', grid);
    if (!grid && this.gauge.result === null) race.time < 0.5 ? this.gauge.stop(0) : this.gauge.hide(); // nascosta: si rientra a gara già partita
    this.gauge.update(me.rev, dt);
    if (this.hintT > 0 && (this.hintT -= dt) <= 0) el.hint.classList.remove('on');

    if (this.trial) {
      set(el.place, 'text', formatTime(Math.max(0, me.finish || race.time)));
    } else {
      set(el.place, 'html', `${me.rank}<sup>º</sup>`);
      set(el.place, '.first', me.rank === 1);
    }
    const lapText = race.sections > 1
      ? `Sez. ${Math.min(me.section, race.sections)}/${race.sections}`
      : `Giro ${Math.min(me.lap, race.laps)}/${race.laps}`;
    set(el.lap, 'text', lapText);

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
    set(el.item, '.pullable', !me.ai && me.roulette <= 0 && canThrowBack(me.item)); // freccetta: si può trascinare in basso
    set(el.item, '.liftable', !me.ai && me.roulette <= 0 && canThrowAhead(me.item)); // freccetta sopra: si può trascinare in alto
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
      // scudo: la barra è il tempo che resta, il numero i colpi che può ancora parare (solo quello forte)
      [me.shield, me.shieldMax, me.shieldMax > ITEM.shield.t + 0.5 ? 'shield2' : 'shield', me.shieldMax > ITEM.shield.t + 0.5 ? me.shieldHits : 0],
    ].filter((x) => x[0] > 0);
    set(el.effects, 'html', list.map(([, , k, n]) => `<i>${ICONS[k]}${n ? `<u>${n}</u>` : ''}<b></b></i>`).join(''));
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
