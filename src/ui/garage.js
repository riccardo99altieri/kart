import { STAT_KEYS, STAT_MAX, STAT_POINTS } from '../sim/config.js';
import { DRIVERS, driverById, KARTS, kartById } from '../sim/roster.js';
import { buildMods, pointsUsed, sanitizePoints, totalStats } from '../sim/stats.js';
import { TRACKS } from '../sim/tracks.js';
import { store } from './store.js';
import { trackIcon } from './trackIcon.js';

const $ = (s) => document.querySelector(s);

const LABEL = {
  weight: ['Peso', 'Spingi via gli altri, ma rallenti di più sullo sterrato'],
  speed: ['Velocità', 'Punta massima più alta'],
  accel: ['Accelerazione', 'Riparti prima dopo urti e colpi'],
  drift: ['Derapata', 'Fiamme più rapide, mini turbo più forti'],
};

const SHORT = { weight: 'Peso', speed: 'Vel', accel: 'Acc', drift: 'Der' };
const signed = (n) => (n > 0 ? `+${n}` : `−${-n}`);

// i tre passi della scelta; i primi due sono un elenco di schede
export const STEPS = ['driver', 'kart', 'setup'];
const PICK = {
  driver: { list: DRIVERS, label: 'Personaggio' },
  kart: { list: KARTS, label: 'Kart' },
};

export class Garage {
  /** `onStep(passo)`: si è passati a un'altra scelta; `portraits()`: le foto per le schede. */
  constructor({ onChange, onStart, onStep, portraits }) {
    this.build = store.current;
    this.step = 'driver';
    this.onChange = onChange;
    this.onStep = onStep;
    this.portraits = portraits;
    this.paintTracks();
    this.rows = {};
    const box = $('#stats');
    for (const k of STAT_KEYS) {
      const [name, what] = LABEL[k];
      const row = document.createElement('div');
      row.className = `stat ${k}`;
      row.innerHTML = `
        <div class="stat-name"><strong>${name}</strong><em></em><span>${what}</span></div>
        <button class="step" data-d="-1" aria-label="Togli un punto a ${name}">−</button>
        <div class="pips" role="slider" tabindex="0" aria-label="${name}" aria-valuemin="0" aria-valuemax="${STAT_MAX}">${'<i></i>'.repeat(STAT_MAX)}</div>
        <button class="step" data-d="1" aria-label="Aggiungi un punto a ${name}">+</button>
        <output></output>`;
      box.append(row);
      this.rows[k] = row;
      row.querySelectorAll('.step').forEach((b) => b.addEventListener('click', () => this.set(k, this.build[k] + Number(b.dataset.d))));
      const pips = row.querySelector('.pips');
      const slide = (e) => {
        const r = pips.getBoundingClientRect();
        this.set(k, Math.round(((e.clientX - r.left) / r.width) * STAT_MAX + 0.2));
      };
      pips.addEventListener('pointerdown', (e) => { pips.setPointerCapture(e.pointerId); slide(e); });
      pips.addEventListener('pointermove', (e) => { if (pips.hasPointerCapture(e.pointerId)) slide(e); });
      pips.addEventListener('keydown', (e) => {
        const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (d) { e.preventDefault(); this.set(k, this.build[k] + d); }
      });
    }

    $('#totals').innerHTML = STAT_KEYS.map((k) => `<div class="${k}"><dt>${LABEL[k][0]}</dt><dd></dd></div>`).join('');
    for (const b of document.querySelectorAll('#steps button')) b.addEventListener('click', () => this.goTo(b.dataset.step));
    $('#next').addEventListener('click', () => this.goTo(STEPS[STEPS.indexOf(this.step) + 1]));
    $('#start').addEventListener('click', onStart);
    $('#save').addEventListener('click', () => this.askName());
    $('#name-form').addEventListener('submit', (e) => {
      if (e.submitter?.value === 'ok') this.save($('#name').value.trim());
    });
    for (const b of document.querySelectorAll('#level button')) {
      b.addEventListener('click', () => { store.level = b.value; this.paintLevel(); });
    }
    this.paintLevel();
    this.paint();
    this.paintBuilds();
  }

  /** Apre uno dei tre passi: personaggio, kart o assetto. */
  goTo(step) {
    this.step = step;
    $('#garage').dataset.step = step;
    for (const b of document.querySelectorAll('#steps button')) {
      if (b.dataset.step === step) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    }
    if (PICK[step]) this.paintCards();
    else {
      this.paintTracks(true);
      this.paintBuilds();
    }
    this.onStep(step);
  }

  /** Torna al passo prima; false se si era già al primo. */
  back() {
    const i = STEPS.indexOf(this.step);
    if (i > 0) this.goTo(STEPS[i - 1]);
    return i > 0;
  }

  /** Le schede dei personaggi o dei kart, con la foto e quello che cambiano. */
  paintCards() {
    const { step } = this;
    const { list, label } = PICK[step];
    const photos = this.portraits()[step];
    $('#cards').setAttribute('aria-label', label);
    $('#cards').replaceChildren(...list.map(({ id, name, mods }) => {
      const b = document.createElement('button');
      b.className = 'card';
      b.type = 'button';
      b.dataset.id = id;
      b.setAttribute('role', 'radio');
      b.innerHTML = `<strong>${name}</strong><small>${modTags(mods, SHORT) || 'Neutro'}</small>`;
      b.prepend(photos[id]);
      b.addEventListener('click', () => this.pick(step, id));
      return b;
    }));
    this.paintPick();
  }

  pick(what, id) {
    if (this.build[what] === id) return;
    this.build = { ...this.build, [what]: id };
    store.current = this.build;
    this.paint();
    this.paintPick();
    this.onChange(this.build);
  }

  paintPick() {
    const { step } = this;
    if (!PICK[step]) return;
    for (const b of document.querySelectorAll('.card')) b.setAttribute('aria-checked', b.dataset.id === this.build[step]);
    const { name, blurb, mods } = (step === 'driver' ? driverById : kartById)(this.build[step]);
    $('#pick-info strong').textContent = name;
    $('#pick-info span').textContent = blurb;
    $('#pick-mods').innerHTML = modTags(mods, Object.fromEntries(STAT_KEYS.map((k) => [k, LABEL[k][0]]))) || 'Non cambia le statistiche';
  }

  /** Scelta del circuito: una mappina per ciascuno. */
  /** `reveal`: porta in vista quello scelto (l'elenco era nascosto). */
  paintTracks(reveal = false) {
    const box = $('#tracks');
    const prevScroll = box.scrollLeft;
    const hadChildren = box.childElementCount > 0;
    let selected = null;
    box.replaceChildren(...TRACKS.map((t) => {
      const b = document.createElement('button');
      b.className = 'track';
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.innerHTML = `${trackIcon(t)}<b></b>`;
      b.lastChild.textContent = t.name;
      b.title = t.blurb ?? t.name;
      b.addEventListener('click', () => { store.track = t.id; this.paintTracks(); });
      const active = t.id === store.track;
      b.setAttribute('aria-checked', active);
      if (active) selected = b;
      return b;
    }));
    if (hadChildren && !reveal) box.scrollLeft = prevScroll;
    else selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  set(key, value) {
    const free = STAT_POINTS - pointsUsed(this.build) + this.build[key];
    const v = Math.max(0, Math.min(STAT_MAX, value, free));
    if (value > v && value <= STAT_MAX) this.nudge();
    if (v === this.build[key]) return;
    this.build = { ...this.build, [key]: v };
    store.current = this.build;
    this.paint();
    this.paintBuilds();
    this.onChange(this.build);
  }

  /** Punti finiti: fa sobbalzare il contatore invece di non reagire. */
  nudge() {
    const p = $('#points');
    p.classList.remove('nudge');
    void p.offsetWidth;
    p.classList.add('nudge');
  }

  paint() {
    const left = STAT_POINTS - pointsUsed(this.build);
    $('#points-left').textContent = left;
    $('#points-word').textContent = left === 1 ? 'punto da spendere' : 'punti da spendere';
    $('#points').classList.toggle('has', left > 0);
    const mods = buildMods(this.build), totals = totalStats(this.build);
    for (const k of STAT_KEYS) {
      const v = this.build[k];
      const row = this.rows[k];
      const mod = mods[k], total = totals[k];
      // i punti spesi, più le tacche che pilota e kart aggiungono (chiare) o si mangiano (vuote)
      row.querySelectorAll('.pips i').forEach((p, i) => {
        p.className = i < v ? (i < total ? 'on' : 'lost') : i < total ? 'gain' : '';
      });
      const pips = row.querySelector('.pips');
      pips.setAttribute('aria-valuenow', v);
      pips.setAttribute('aria-valuetext', mod ? `${v} punti, ${signed(mod)} da pilota e kart: totale ${total}` : `${v}`);
      row.querySelector('.stat-name em').textContent = mod ? signed(mod) : '';
      const extreme = total > STAT_MAX ? 'over' : total < 0 ? 'under' : '';
      const text = total < 0 ? `−${-total}` : total;
      row.querySelector('output').textContent = text;
      row.querySelector('output').className = extreme;
      const dd = $(`#totals .${k} dd`);
      dd.innerHTML = `${text}${mod ? `<sup>${signed(mod)}</sup>` : ''}`;
      dd.className = extreme;
      const [minus, plus] = row.querySelectorAll('.step');
      minus.disabled = v === 0;
      plus.disabled = v === STAT_MAX || left === 0;
    }
  }

  paintLevel() {
    for (const b of document.querySelectorAll('#level button')) b.setAttribute('aria-pressed', b.value === store.level);
  }

  paintBuilds() {
    const box = $('#builds');
    const list = store.builds;
    box.replaceChildren(...list.map((b) => {
      const same = STAT_KEYS.every((k) => b.stats[k] === this.build[k]);
      const chip = document.createElement('div');
      chip.className = `chip${same ? ' same' : ''}`;
      const load = document.createElement('button');
      load.className = 'chip-load';
      load.innerHTML = `<span></span><em>${STAT_KEYS.map((k) => `<i class="${k}" style="--v:${b.stats[k]}"></i>`).join('')}</em>`;
      load.firstChild.textContent = b.name;
      load.setAttribute('aria-label', `Usa l'assetto ${b.name}`);
      load.addEventListener('click', () => this.load(b.stats));
      const del = document.createElement('button');
      del.className = 'chip-del';
      del.textContent = '×';
      del.setAttribute('aria-label', `Elimina l'assetto ${b.name}`);
      del.addEventListener('click', () => this.remove(b.name));
      chip.append(load, del);
      return chip;
    }));
    box.classList.toggle('empty', list.length === 0);
  }

  /** Carica un assetto salvato: pilota e kart restano quelli scelti. */
  load(stats) {
    this.build = { ...this.build, ...stats };
    store.current = this.build;
    this.paint();
    this.paintBuilds();
    this.onChange(this.build);
  }

  askName() {
    const names = new Set(store.builds.map((b) => b.name));
    let n = 1;
    while (names.has(`Assetto ${n}`)) n++;
    $('#name').value = `Assetto ${n}`;
    $('#name-dialog').showModal();
    $('#name').select();
  }

  save(name) {
    if (!name) return;
    const list = store.builds.filter((b) => b.name !== name);
    list.push({ name, stats: sanitizePoints(this.build) });
    toast(store.saveBuilds(list) ? `“${name}” salvato` : 'Il telefono non permette di salvare in questa modalità');
    this.paintBuilds();
  }

  remove(name) {
    const before = store.builds;
    store.saveBuilds(before.filter((b) => b.name !== name));
    this.paintBuilds();
    toast(`“${name}” eliminato`, 'Annulla', () => { store.saveBuilds(before); this.paintBuilds(); });
  }
}

/** Etichette colorate con quello che un pilota o un kart sposta. */
function modTags(mods, names) {
  return STAT_KEYS.filter((k) => mods[k]).sort((a, b) => mods[b] - mods[a])
    .map((k) => `<i class="${k}${mods[k] < 0 ? ' minus' : ''}">${signed(mods[k])} ${names[k]}</i>`).join('');
}

let timer;
export function toast(text, action, fn) {
  const t = $('#toast');
  t.replaceChildren(text);
  if (action) {
    const b = document.createElement('button');
    b.textContent = action;
    b.addEventListener('click', () => { fn(); t.classList.remove('on'); });
    t.append(b);
  }
  t.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove('on'), action ? 5000 : 2200);
}
