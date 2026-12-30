import { STAR_GAPS, starsFor } from '../gp.js';
import { formatTime } from './hud.js';
import { starIcon } from './icons.js';

const $ = (s) => document.querySelector(s);
const READ = 2600; // quanto resta ferma la classifica della gara (ms)
const COUNT = 70; // ogni punto che passa nel totale (ms)

/**
 * La classifica tra una gara e l'altra: prima l'ordine d'arrivo coi punti vinti, poi i punti passano
 * nel totale uno alla volta e le righe si spostano nell'ordine della classifica generale.
 */
export class GpBoard {
  constructor({ onNext, onQuit }) {
    this.root = $('#gp-board');
    this.onNext = onNext;
    this.timers = [];
    // il primo tocco mentre i punti si sommano porta alla fine del conto, il secondo va avanti
    $('#gp-next').addEventListener('click', () => { if (!this.settle()) this.onNext(); });
    $('#gp-rows').addEventListener('click', () => this.settle());
    $('#gp-quit').addEventListener('click', onQuit);
  }

  /** `rows`: quelle di `GrandPrix.score`. `label`: la gara appena finita; `after`: [etichetta, nota] sopra la classifica generale. */
  open({ rows, label, after, me, level }) {
    this.close();
    this.rows = rows;
    this.after = after;
    $('#gp-race-tag').textContent = label;
    const mine = rows.find((r) => r.racer === me), first = mine.place === 1;
    $('#gp-note').innerHTML = first
      ? `Hai vinto con ${rows[1].gap.toFixed(2)} s sul secondo <span>${starIcon(true).repeat(starsFor([rows[1].gap], level))}</span>`
      : `Sei arrivato ${mine.place}º, a ${mine.gap.toFixed(2)} s dal primo`;
    $('#gp-note').title = `Stelle: vittoria, ${STAR_GAPS[level].join(' s, ')} s di stacco`;
    $('#gp-rows').replaceChildren(...rows.map((r, i) => {
      const li = document.createElement('li');
      li.className = r.racer === me ? 'me' : '';
      li.style.setProperty('--c', r.racer.color);
      li.style.setProperty('--i', i);
      li.innerHTML = '<b></b><i></i><span></span><time></time><u></u><strong></strong>';
      const [rank, , name, time, won, total] = li.children;
      rank.textContent = r.place;
      name.textContent = r.racer.name;
      time.textContent = i ? `+${r.gap.toFixed(2)}` : formatTime(r.time);
      won.textContent = `+${r.won}`;
      total.textContent = r.before;
      r.el = { li, rank, won, total };
      return li;
    }));
    this.phase('race', 'Classifica della gara');
    this.root.classList.add('on');
    this.later(READ, () => this.count(0));
  }

  phase(name, title) {
    this.root.dataset.phase = name;
    $('#gp-board-title').textContent = title;
  }

  later(ms, fn) { this.timers.push(setTimeout(fn, ms)); }

  count(n) {
    if (!n) this.phase('add', 'Classifica della gara');
    const most = Math.max(...this.rows.map((r) => r.won));
    for (const { won, before, el } of this.rows) {
      const k = Math.min(n, won);
      el.won.textContent = won > k ? `+${won - k}` : '';
      el.total.textContent = before + k;
    }
    this.later(n < most ? COUNT : 450, () => (n < most ? this.count(n + 1) : this.settle()));
  }

  /** Mostra la classifica generale, saltando quello che resta del conto. False se era già lì. */
  settle() {
    if (this.root.dataset.phase === 'total') return false;
    this.stop();
    for (const { after, rank, el } of this.rows) {
      el.won.textContent = '';
      el.total.textContent = after;
      el.rank.textContent = rank;
      el.li.style.setProperty('--i', rank - 1);
    }
    [$('#gp-race-tag').textContent, $('#gp-note').textContent] = this.after;
    this.phase('total', 'Classifica generale');
    return true;
  }

  stop() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  close() {
    this.stop();
    this.root.classList.remove('on');
  }
}
