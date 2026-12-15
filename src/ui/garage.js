import { STAT_KEYS, STAT_MAX, STAT_POINTS } from '../sim/config.js';
import { pointsUsed } from '../sim/stats.js';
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

export class Garage {
  constructor({ onChange, onStart }) {
    this.build = store.current;
    this.onChange = onChange;
    this.paintTracks();
    this.rows = {};
    const box = $('#stats');
    for (const k of STAT_KEYS) {
      const [name, what] = LABEL[k];
      const row = document.createElement('div');
      row.className = `stat ${k}`;
      row.innerHTML = `
        <div class="stat-name"><strong>${name}</strong><span>${what}</span></div>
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

  /** Scelta del circuito: una mappina per ciascuno. */
  paintTracks() {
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
    if (hadChildren) box.scrollLeft = prevScroll;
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
    for (const k of STAT_KEYS) {
      const v = this.build[k];
      const row = this.rows[k];
      row.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < v));
      row.querySelector('.pips').setAttribute('aria-valuenow', v);
      row.querySelector('output').textContent = v;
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
      load.setAttribute('aria-label', `Usa la build ${b.name}`);
      load.addEventListener('click', () => this.load(b.stats));
      const del = document.createElement('button');
      del.className = 'chip-del';
      del.textContent = '×';
      del.setAttribute('aria-label', `Elimina la build ${b.name}`);
      del.addEventListener('click', () => this.remove(b.name));
      chip.append(load, del);
      return chip;
    }));
    box.classList.toggle('empty', list.length === 0);
  }

  load(stats) {
    this.build = { ...stats };
    store.current = this.build;
    this.paint();
    this.paintBuilds();
    this.onChange(this.build);
  }

  askName() {
    const names = new Set(store.builds.map((b) => b.name));
    let n = 1;
    while (names.has(`Build ${n}`)) n++;
    $('#name').value = `Build ${n}`;
    $('#name-dialog').showModal();
    $('#name').select();
  }

  save(name) {
    if (!name) return;
    const list = store.builds.filter((b) => b.name !== name);
    list.push({ name, stats: this.build });
    toast(store.saveBuilds(list) ? `“${name}” salvata` : 'Il telefono non permette di salvare in questa modalità');
    this.paintBuilds();
  }

  remove(name) {
    const before = store.builds;
    store.saveBuilds(before.filter((b) => b.name !== name));
    this.paintBuilds();
    toast(`“${name}” eliminata`, 'Annulla', () => { store.saveBuilds(before); this.paintBuilds(); });
  }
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
