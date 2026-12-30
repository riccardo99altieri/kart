import { DEFAULT_BUILD, sanitizeBuild, sanitizePoints } from '../sim/stats.js';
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
  /** Solo pilota e kart restano memorizzati: i punti assetto ripartono sempre da zero. */
  get current() {
    const raw = read('current', null);
    if (!raw) return { ...DEFAULT_BUILD };
    const { driver, kart } = sanitizeBuild(raw);
    return { ...DEFAULT_BUILD, driver, kart };
  },
  set current(b) {
    const { driver, kart } = sanitizeBuild(b);
    write('current', { driver, kart });
  },

  /** Gli assetti salvati: solo i 20 punti, valgono con qualunque pilota e kart. */
  get builds() {
    const raw = read('builds', []);
    return Array.isArray(raw) ? raw.filter((b) => b?.name).map((b) => ({ name: String(b.name).slice(0, 16), stats: sanitizePoints(b.stats) })) : [];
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

  /** Nome per il Multiplayer. */
  get name() { const n = read('name', ''); return typeof n === 'string' ? n.slice(0, 12) : ''; },
  set name(v) { write('name', v); },

  /** Piloti della CPU nelle stanze del Multiplayer. */
  get cpu() { return ['none', 'easy', 'normal', 'hard'].includes(read('cpu')) ? read('cpu') : 'normal'; },
  set cpu(v) { write('cpu', v); },

  get taught() { return read('taught', false); },
  set taught(v) { write('taught', v); },

  /** Miglior tempo della prova a tempo su un circuito, in secondi; null se non è mai stato completato. */
  bestTime(trackId) {
    const all = read('best', {});
    const t = all && typeof all === 'object' ? all[trackId] : null;
    return Number.isFinite(t) && t > 0 ? t : null;
  },
  /** Salva il tempo se batte il record; restituisce true se è un nuovo record. */
  saveBestTime(trackId, seconds) {
    const prev = this.bestTime(trackId);
    if (prev !== null && seconds >= prev) return false;
    const all = read('best', {});
    write('best', { ...(all && typeof all === 'object' ? all : {}), [trackId]: seconds });
    return true;
  },
};
