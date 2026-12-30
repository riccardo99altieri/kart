import { STAT_KEYS, STAT_MAX, STAT_POINTS } from '../sim/config.js';
import { DRIVERS, driverById, KARTS, kartById } from '../sim/roster.js';
import { buildMods, pointsUsed, sanitizePoints, totalStats } from '../sim/stats.js';
import { TRACKS } from '../sim/tracks.js';
import { formatTime } from './hud.js';
import { store } from './store.js';
import { TRACK_ART } from './trackArt.js';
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
const ptsWord = (n) => (n === 1 ? 'punto' : 'punti');

// i quattro passi della scelta; i primi due sono un elenco di schede, poi assetto e infine circuito
export const STEPS = ['driver', 'kart', 'setup', 'track'];
const PICK = {
  driver: { list: DRIVERS, label: 'Personaggio' },
  kart: { list: KARTS, label: 'Kart' },
};

export class Garage {
  /** `onStep(passo)`: si è passati a un'altra scelta; `portraits()`: le foto per le schede. */
  constructor({ onChange, onStart, onStep, portraits, isOnline = () => false, isTime = () => false }) {
    this.build = store.current;
    this.step = 'driver';
    this.onChange = onChange;
    this.onStart = onStart;
    this.onStep = onStep;
    this.portraits = portraits;
    this.isOnline = isOnline;
    this.isTime = isTime;
    this.paintTracks();
    this.rows = {};
    const box = $('#stats');
    for (const k of STAT_KEYS) {
      const [name, what] = LABEL[k];
      const row = document.createElement('div');
      row.className = `stat ${k}`;
      row.innerHTML = `
        <div class="stat-name"><strong>${name}</strong><em class="mod"></em><span class="stat-src">${what}</span></div>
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

    $('#totals').innerHTML = STAT_KEYS.map((k) => `<div class="${k}"><dt>${LABEL[k][0]}</dt><dd></dd><small class="neg-tag">sotto 0</small></div>`).join('');
    $('#points-max').textContent = STAT_POINTS;
    for (const b of document.querySelectorAll('#steps button')) b.addEventListener('click', () => this.tryGoTo(b.dataset.step));
    $('#next').addEventListener('click', () => this.goTo(STEPS[STEPS.indexOf(this.step) + 1]));
    $('#setup-next').addEventListener('click', () => this.finishSetup());
    $('#reset-stats').addEventListener('click', () => this.resetPoints());
    $('#track-prev').addEventListener('click', () => this.stepTrack(-1));
    $('#track-next').addEventListener('click', () => this.stepTrack(1));
    $('#start').addEventListener('click', onStart);
    $('#save').addEventListener('click', () => this.askName());
    $('#name-form').addEventListener('submit', (e) => {
      if (e.submitter?.value === 'ok') this.save($('#name').value.trim());
    });
    for (const b of document.querySelectorAll('#level button')) {
      b.addEventListener('click', () => { store.level = b.value; this.paintLevel(); });
    }
    window.addEventListener('keydown', (e) => {
      if (document.body.dataset.screen !== 'garage' || this.step !== 'track') return;
      if (e.target.closest?.('#tracks')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); this.stepTrack(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); this.stepTrack(1); }
    });
    this.paintLevel();
    this.paint();
    this.paintBuilds();
  }

  /** Impedisce di aprire la scelta del circuito finché non sono stati assegnati tutti i punti. */
  tryGoTo(step) {
    if (step === 'track') {
      if (this.isOnline()) return;
      const left = STAT_POINTS - pointsUsed(this.build);
      if (left > 0) {
        if (this.step !== 'setup') this.goTo('setup');
        this.warnPointsLeft(left);
        return;
      }
    }
    this.goTo(step);
  }

  finishSetup() {
    const left = STAT_POINTS - pointsUsed(this.build);
    if (left > 0) {
      this.warnPointsLeft(left);
      return;
    }
    if (this.isOnline()) this.onStart();
    else this.goTo('track');
  }

  warnPointsLeft(left) {
    this.nudge();
    toast(`Assegna ancora ${left} ${ptsWord(left)} (tutti e ${STAT_POINTS}) per proseguire`);
  }

  /** Apre uno dei quattro passi: personaggio, kart, assetto o circuito. */
  goTo(step) {
    if (step === 'track' && this.isOnline()) step = 'setup';
    this.step = step;
    $('#garage').dataset.step = step;
    for (const b of document.querySelectorAll('#steps button')) {
      if (b.dataset.step === step) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    }
    if (PICK[step]) this.paintCards();
    else if (step === 'setup') {
      this.paint();
      this.paintBuilds();
    } else if (step === 'track') {
      this.paintLevel();
      this.paintTracks(true);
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

  stepTrack(d) {
    const i = TRACKS.findIndex((t) => t.id === store.track);
    const next = TRACKS[(i + d + TRACKS.length) % TRACKS.length];
    store.track = next.id;
    this.paintTracks(true);
  }

  /** Scelta del circuito: anteprima grande stile Mario Kart + striscia di miniature sotto. */
  /** `reveal`: porta in vista quello scelto (l'elenco era nascosto o si è usato le frecce). */
  paintTracks(reveal = false) {
    const box = $('#tracks');
    const prevScroll = box.scrollLeft;
    const hadChildren = box.childElementCount > 0;
    let selected = null;
    const current = TRACKS.find((t) => t.id === store.track) ?? TRACKS[0];
    this.paintTrackHero(current);
    box.replaceChildren(...TRACKS.map((t) => {
      const b = document.createElement('button');
      b.className = 'track';
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.track = t.id;
      const img = document.createElement('img');
      img.src = TRACK_ART[t.id];
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      const label = document.createElement('span');
      label.className = 'track-thumb-name';
      label.dataset.track = t.id;
      label.textContent = t.name;
      b.append(img, label);
      b.title = t.blurb ?? t.name;
      b.addEventListener('click', () => {
        store.track = t.id;
        this.paintTracks(false);
        b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      });
      const active = t.id === current.id;
      b.setAttribute('aria-checked', active);
      if (active) selected = b;
      return b;
    }));
    if (hadChildren && !reveal) box.scrollLeft = prevScroll;
    else selected?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  paintTrackHero(track) {
    const hero = $('#track-hero');
    const img = $('#track-hero-img');
    const changed = hero.dataset.track !== track.id;
    hero.dataset.track = track.id;
    if (img.getAttribute('src') !== TRACK_ART[track.id]) img.src = TRACK_ART[track.id];
    img.alt = track.name;
    const wa = $('#track-wordart');
    wa.dataset.track = track.id;
    const waText = $('#track-wordart-text');
    waText.textContent = track.name;
    waText.dataset.text = track.name;
    if (changed) {
      wa.classList.remove('pop');
      void wa.offsetWidth;
      wa.classList.add('pop');
    }
    $('#track-blurb').textContent = track.blurb ?? '';
    $('#track-meta').textContent = track.open ? '1 giro · 3 sezioni' : `${track.laps ?? 3} giri`;
    const best = this.isTime() ? store.bestTime(track.id) : null;
    const rec = $('#track-record');
    rec.hidden = best === null;
    if (best !== null) rec.textContent = `Record ${formatTime(best)}`;
    $('#track-map-badge').innerHTML = trackIcon(track, 124, 72);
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

  resetPoints() {
    if (pointsUsed(this.build) === 0) return;
    this.build = { ...this.build, weight: 0, speed: 0, accel: 0, drift: 0 };
    store.current = this.build;
    this.paint();
    this.paintBuilds();
    this.onChange(this.build);
  }

  /** Punti finiti o non ancora tutti assegnati: fa sobbalzare il contatore. */
  nudge() {
    const p = $('#points');
    p.classList.remove('nudge');
    void p.offsetWidth;
    p.classList.add('nudge');
  }

  paint() {
    const used = pointsUsed(this.build);
    const left = STAT_POINTS - used;
    const ready = left === 0;
    $('#points-used').textContent = used;
    $('#points-title').textContent = ready
      ? `Tutti e ${STAT_POINTS} i punti assegnati!`
      : `${left} ${ptsWord(left)} da assegnare`;
    $('#points-sub').textContent = ready
      ? `Assetto pronto! Premi ${this.isOnline() ? 'Fatto' : 'Avanti'}.`
      : `Assegna tutti e ${STAT_POINTS} i punti dove preferisci`;
    $('#points-fill').style.width = `${(used / STAT_POINTS) * 100}%`;
    $('#points').classList.toggle('has', left > 0);
    $('#points').classList.toggle('done', ready);
    $('#setup-next').setAttribute('aria-disabled', !ready);
    $('#reset-stats').disabled = used === 0;

    const driver = driverById(this.build.driver);
    const kart = kartById(this.build.kart);
    const mods = buildMods(this.build);
    const totals = totalStats(this.build);

    // riepilogo compatto di personaggio + kart sulla sinistra mentre si assegnano i punti
    const negCount = STAT_KEYS.filter((k) => totals[k] < 0).length;
    const who = $('#setup-who');
    const modHtml = modTags(mods, SHORT);
    who.innerHTML = `<div class="who-names"><strong></strong><span>+</span><strong></strong></div>
      <div class="who-mods">${modHtml || '<em class="neutral">Nessun bonus o malus</em>'}</div>
      ${negCount ? `<div class="who-alert">⚠ ${negCount === 1 ? '1 statistica è sotto zero' : `${negCount} statistiche sono sotto zero`}</div>` : ''}`;
    const names = who.querySelectorAll('strong');
    names[0].textContent = driver.name;
    names[1].textContent = kart.name;
    who.classList.toggle('has-neg', negCount > 0);

    for (const k of STAT_KEYS) {
      const v = this.build[k];
      const row = this.rows[k];
      const dMod = driver.mods[k] ?? 0;
      const kMod = kart.mods[k] ?? 0;
      const mod = mods[k];
      const total = totals[k];
      const isNeg = total < 0;
      const isOver = total > STAT_MAX;
      row.classList.toggle('is-neg', isNeg);
      row.classList.toggle('is-over', isOver);

      // tacche: piene (assegnate), tratteggiate colore (bonus pilota/kart),
      // rigate rosse (punti assegnati mangiati dal malus), rosse tratteggiate (punti sotto lo zero!)
      const negCountBars = isNeg ? Math.min(STAT_MAX, -total) : 0;
      row.querySelectorAll('.pips i').forEach((p, i) => {
        if (i < v) p.className = i < total ? 'on' : 'lost';
        else if (i < total) p.className = 'gain';
        else if (isNeg && i < v + negCountBars) p.className = 'neg';
        else p.className = '';
      });

      const pips = row.querySelector('.pips');
      pips.setAttribute('aria-valuenow', v);
      const sources = [];
      if (dMod) sources.push(`${driver.name} ${signed(dMod)}`);
      if (kMod) sources.push(`${kart.name} ${signed(kMod)}`);
      pips.setAttribute('aria-valuetext', mod ? `${v} punti, ${signed(mod)} (${sources.join(', ')}): totale ${total}` : `${v}`);

      const modEl = row.querySelector('.stat-name .mod');
      modEl.textContent = mod ? signed(mod) : '';
      modEl.className = `mod${mod > 0 ? ' pos' : mod < 0 ? ' neg' : ''}`;

      const srcEl = row.querySelector('.stat-name .stat-src');
      if (isNeg) {
        srcEl.textContent = `⚠ Sotto zero (${sources.join(', ')})`;
        srcEl.className = 'stat-src neg';
      } else if (mod < 0) {
        srcEl.textContent = `${sources.join(', ')}`;
        srcEl.className = 'stat-src neg';
      } else if (mod > 0) {
        srcEl.textContent = `${sources.join(', ')}`;
        srcEl.className = 'stat-src pos';
      } else {
        srcEl.textContent = LABEL[k][1];
        srcEl.className = 'stat-src';
      }

      const extreme = isOver ? 'over' : isNeg ? 'under' : '';
      const text = isNeg ? `−${-total}` : total;
      const out = row.querySelector('output');
      out.textContent = text;
      out.className = extreme;
      out.title = isNeg ? `Punteggio negativo (${sources.join(', ')})` : isOver ? `Oltre il massimo (${sources.join(', ')})` : '';

      const box = $(`#totals .${k}`);
      box.classList.toggle('is-neg', isNeg);
      box.classList.toggle('is-over', isOver);
      const dd = box.querySelector('dd');
      dd.innerHTML = `${text}${mod ? `<sup class="${mod < 0 ? 'neg' : 'pos'}">${signed(mod)}</sup>` : ''}`;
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
