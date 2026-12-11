import { DEFAULT_BUILD, sanitizeBuild } from '../sim/stats.js';
import { TRACKS } from '../sim/tracks.js';

// Salvataggi sul telefono. Se la memoria è bloccata (navigazione privata) il gioco va avanti lo stesso.

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(`kart.${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(`kart.${key}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

export const store = {
  get current() {
    const raw = read('current', null);
    return raw ? sanitizeBuild(raw) : { ...DEFAULT_BUILD };
  },
  set current(b) { write('current', b); },

  get builds() {
    const raw = read('builds', []);
    return Array.isArray(raw) ? raw.filter((b) => b?.name).map((b) => ({ name: String(b.name).slice(0, 16), stats: sanitizeBuild(b.stats) })) : [];
  },
  /** Restituisce false se il telefono non permette di salvare. */
  saveBuilds: (list) => write('builds', list),

  get track() {
    const id = read('track', null);
    return TRACKS.some((t) => t.id === id) ? id : TRACKS[0].id;
  },
  set track(v) { write('track', v); },

  get level() { return ['easy', 'normal', 'hard'].includes(read('level')) ? read('level') : 'normal'; },
  set level(v) { write('level', v); },

  get taught() { return read('taught', false); },
  set taught(v) { write('taught', v); },
};
