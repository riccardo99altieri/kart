import { better, CUPS, LEVELS, STAR_GAPS } from '../gp.js';
import { TRACKS } from '../sim/tracks.js';
import { medalIcon, starIcon } from './icons.js';
import { store } from './store.js';
import { TRACK_ART } from './trackArt.js';

const $ = (s) => document.querySelector(s);
const NOTE = { easy: 'Per scaldare i motori', normal: 'Se sbagli ti passano', hard: 'Vanno fortissimo' };
const trackName = (id) => TRACKS.find((t) => t.id === id).name;
const MEDAL_NAME = ['nessuna medaglia', "medaglia d'oro", "medaglia d'argento", 'medaglia di bronzo'];

export const starRow = (n) => [1, 2, 3].map((i) => starIcon(i <= n)).join('');
const told = (r) => `${MEDAL_NAME[r?.medal ?? 0]}${r?.stars ? `, ${r.stars} ${r.stars === 1 ? 'stella' : 'stelle'}` : ''}`;

/** Scelta del Gran premio: prima la difficoltà, poi la coppa. Il 3D dietro lo disegna `CupView`. */
export class GpMenu {
  /** `onView(i)`: la coppa da mettere in vetrina (-1 = tutte); `onGo()`: scelta fatta; `photos()`: foto delle coppe. */
  constructor({ onView, onGo, photos }) {
    Object.assign(this, { onView, onGo, photos });
    this.level = store.gpLevel;
    this.cup = CUPS[0];
    this.fresh = null; // Gran premio appena finito: la sua medaglia arriva con un salto
    $('#gp-levels').replaceChildren(...Object.entries(LEVELS).map(([id, name]) => {
      const b = document.createElement('button');
      b.className = 'mode';
      b.value = id;
      b.innerHTML = `<span class="mode-text"><strong>${name}</strong><small>${NOTE[id]}</small></span><span class="gp-won"></span>`;
      b.addEventListener('click', () => this.setLevel(id));
      return b;
    }));
    $('#gp-tabs').replaceChildren(...CUPS.map((c) => {
      const b = document.createElement('button');
      b.className = 'gp-tab';
      b.setAttribute('role', 'radio');
      b.dataset.cup = c.id;
      b.innerHTML = `<span class="gp-photo"></span><span class="gp-tab-text"><strong>${c.name}</strong><span class="gp-prize"><span class="gp-medal"></span><span class="gp-stars"></span></span></span>`;
      b.addEventListener('click', () => this.select(c));
      return b;
    }));
    $('#gp-go').addEventListener('click', onGo);
    window.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!d || document.body.dataset.screen !== 'gp' || $('#gp').dataset.view !== 'cup') return;
      e.preventDefault();
      this.select(CUPS[(CUPS.indexOf(this.cup) + d + CUPS.length) % CUPS.length]);
    });
  }

  /** `view`: 'level' (difficoltà) o 'cup' (Gran premio). */
  open(view, fresh = null) {
    this.fresh = fresh;
    $('#gp').dataset.view = view;
    $('#gp-back').textContent = view === 'level' ? '‹ Menu' : '‹ Difficoltà';
    $('#gp-level-tag').textContent = LEVELS[this.level];
    if (view === 'level') {
      for (const b of $('#gp-levels').children) {
        b.classList.toggle('go', b.value === this.level);
        const won = CUPS.map((c) => store.gpResult(b.value, c.id));
        b.lastChild.innerHTML = won.map((r) => medalIcon(r?.medal ?? 0)).join('');
        b.lastChild.title = CUPS.map((c, i) => `${c.name}: ${told(won[i])}`).join(' · ');
      }
      this.onView(-1);
    } else {
      const photos = this.photos();
      for (const b of $('#gp-tabs').children) b.firstChild.replaceChildren(photos[b.dataset.cup]);
      this.select(this.cup);
    }
  }

  setLevel(id) {
    this.level = store.gpLevel = id;
    this.open('cup');
  }

  /** Torna alla difficoltà; false se si era già lì. */
  back() {
    if ($('#gp').dataset.view === 'level') return false;
    this.open('level');
    return true;
  }

  select(cup) {
    this.cup = cup;
    for (const b of $('#gp-tabs').children) {
      const r = store.gpResult(this.level, b.dataset.cup), name = CUPS.find((c) => c.id === b.dataset.cup).name;
      b.setAttribute('aria-checked', b.dataset.cup === cup.id);
      b.setAttribute('aria-label', `${name}: ${told(r)}`);
      b.querySelector('.gp-medal').innerHTML = medalIcon(r?.medal ?? 0);
      b.querySelector('.gp-stars').innerHTML = starRow(r?.stars ?? 0);
      b.classList.toggle('fresh', b.dataset.cup === this.fresh);
    }
    const name = $('#gp-name');
    name.firstElementChild.textContent = name.firstElementChild.dataset.text = cup.name;
    name.dataset.cup = cup.id;
    name.classList.remove('pop');
    void name.offsetWidth;
    name.classList.add('pop');
    $('#gp-blurb').textContent = cup.blurb;
    $('#gp-cup-name').textContent = cup.cup;
    $('#gp-tracks').replaceChildren(...cup.tracks.map((id, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<img src="${TRACK_ART[id]}" alt=""><b>${i + 1}</b><span>${trackName(id)}</span>`;
      return li;
    }));
    const [two, three] = STAR_GAPS[this.level];
    $('#gp-goals').innerHTML = `<li>${starIcon(true)} 3 vittorie su 3</li><li>${starIcon(true).repeat(2)} tutte con ${two} s di stacco</li><li>${starIcon(true).repeat(3)} tutte con ${three} s</li>`;
    this.onView(CUPS.indexOf(cup));
  }

  /** Salva il risultato, se è il migliore di sempre a questa difficoltà. Restituisce true se lo è. */
  save(cupId, level, result) {
    const old = store.gpResult(level, cupId), now = { medal: result.medal, stars: result.stars };
    if (better(old, now) !== now) return false;
    store.saveGpResult(level, cupId, now);
    return true;
  }
}
