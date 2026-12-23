// Gare senza grafica, usate da test e bilanciamento.
import { buildTrack } from '../src/sim/track.js';
import { createAi } from '../src/sim/ai.js';
import { createKart } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { makeRng } from '../src/sim/util.js';

// Il banco di prova: un tracciato piatto e semplice, fuori dal gioco, su cui sono tarati statistiche e strumenti.
// Il circuito che ne è nato è "Notti al Luna Park" (LUNA in src/sim/tracks.js).
const TEST_TRACK = {
  id: 'prova',
  name: 'Circuito di prova',
  theme: 'prato',
  roadHalf: 8,
  shoulder: 4,
  startS: 0,
  path: [
    { x: -20, z: 100, r: 1 }, // traguardo (punto in mezzo al rettilineo)
    { x: 130, z: 100, r: 40 }, // curva 1, media a sinistra
    { x: 130, z: -100, r: 14 }, // tornante...
    { x: 102, z: -100, r: 14 }, // ...a sinistra, con barriera bassa al centro
    { x: 102, z: 22, r: 24 }, // destra
    { x: 48, z: 22, r: 24 }, // S: destra
    { x: 30, z: -40, r: 24 }, // S: sinistra
    { x: -150, z: -40, r: 55 }, // curvone finale, con scorciatoia sterrata
    { x: -150, z: 100, r: 55 },
  ],
  // prato che unisce le due corsie del tornante: ci si salta sopra con le molle
  areas: [{ a: { x: 116, z: -84 }, b: { x: 116, z: -14 }, half: 5 }],
  barriers: [{ a: { x: 116, z: -82 }, b: { x: 116, z: -12 }, r: 0.6, h: 1.3 }],
  shortcut: {
    half: 5,
    path: [
      { x: -78, z: -40 },
      { x: -100, z: -10, r: 30 },
      { x: -92, z: 62, r: 30 },
      { x: -66, z: 100 },
    ],
    boxes: [0.5],
  },
  boxRows: [
    { s: 75, lats: [-5.6, -2.8, 0, 2.8, 5.6] },
    { s: 400, lats: [-5, -1.7, 1.7, 5] },
    { s: 640, lats: [-5.6, -2.8, 0, 2.8, 5.6] },
  ],
};

export const track = buildTrack(TEST_TRACK);

/** Fa correre le build date (una per kart) e restituisce la gara finita. */
export function runRace(builds, { seed = 1, skill = 0.85, items = true, maxTime = 260, onStep } = {}) {
  const rng = makeRng(seed * 7919 + 13);
  const grid = builds.map((b, i) => ({ b, i, o: rng() })).sort((p, q) => p.o - q.o);
  const karts = grid.map(({ b, i }) => createKart(0, b, { slot: i, ai: createAi(rng, typeof skill === 'function' ? skill(i, rng) : skill) }));
  const race = createRace({ track, karts, seed, countdown: 0 });
  if (!items) race.boxes.length = 0;
  while (race.finished < karts.length && race.time < maxTime) {
    stepRace(race);
    onStep?.(race);
    race.events.length = 0;
  }
  return race;
}
