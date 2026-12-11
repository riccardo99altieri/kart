// Gare senza grafica, usate da test e bilanciamento.
import { buildTrack } from '../src/sim/track.js';
import { TEST_TRACK } from '../src/sim/tracks.js';
import { createAi } from '../src/sim/ai.js';
import { createKart } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { makeRng } from '../src/sim/util.js';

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
