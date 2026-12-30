import assert from 'node:assert/strict';
import { test } from 'node:test';
import { better, CUPS, finishOrder, GrandPrix, POINTS, STAR_GAPS, starsFor } from '../src/gp.js';
import { RACERS } from '../src/sim/config.js';
import { createAi } from '../src/sim/ai.js';
import { createKart } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { TRACKS } from '../src/sim/tracks.js';
import { makeRng } from '../src/sim/util.js';
import { track } from '../tools/sim.mjs';

const racers = () => Array.from({ length: RACERS }, (_, i) => ({ name: `P${i}`, isPlayer: i === 5 }));
/** Ordine d'arrivo coi nomi dati davanti e gli altri dietro, con `gap` secondi tra uno e l'altro. */
const arrive = (gp, names, gap = 1) => [...names.map((n) => gp.racers.find((r) => r.name === n)), ...gp.racers.filter((r) => !names.includes(r.name))]
  .map((racer, i) => ({ racer, time: 90 + i * gap }));

test('Gran premi: tre da tre gare, nessun circuito ripetuto, fuori solo Nello Spazio', () => {
  assert.equal(CUPS.length, 3);
  const used = CUPS.flatMap((c) => c.tracks);
  assert.ok(CUPS.every((c) => c.tracks.length === 3));
  assert.equal(new Set(used).size, 9);
  assert.deepEqual(TRACKS.map((t) => t.id).filter((id) => !used.includes(id)), ['cosmo']);
  assert.deepEqual(CUPS[2].tracks, ['isola', 'centro', 'reale']);
});

test('Gran premio: i punti si sommano e la griglia dopo segue la classifica generale', () => {
  const gp = new GrandPrix(CUPS[0], 'normal', racers());
  assert.equal(POINTS.length, RACERS);
  let rows = gp.score(arrive(gp, ['P3', 'P5']));
  assert.deepEqual(rows.slice(0, 2).map((r) => [r.racer.name, r.before, r.won, r.after, r.rank]), [['P3', 0, 10, 10, 1], ['P5', 0, 8, 8, 2]]);
  gp.next();
  assert.equal(gp.track, 'laguna');
  assert.equal(gp.grid[0].name, 'P3');
  rows = gp.score(arrive(gp, ['P5', 'P0', 'P1', 'P2', 'P3']));
  assert.equal(rows[0].after, 18);
  assert.equal(rows[0].rank, 1);
  assert.equal(rows[4].rank, 2); // P3: 10 + 4
  assert.deepEqual([...rows].map((r) => r.rank).sort(), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('Gran premio: a pari punti passa chi ha il piazzamento migliore', () => {
  const gp = new GrandPrix(CUPS[0], 'normal', racers());
  gp.racers[0].points = gp.racers[1].points = 16;
  gp.racers[0].places = [2, 2];
  gp.racers[1].places = [1, 3];
  assert.equal(gp.standings[0].name, 'P1');
});

test('Gran premio: medaglie e stelle', () => {
  const play = (gaps, level = 'normal') => {
    const gp = new GrandPrix(CUPS[1], level, racers());
    gaps.forEach((g, i) => { if (i) gp.next(); gp.score(arrive(gp, g === null ? ['P0', 'P5'] : ['P5'], g ?? 1)); });
    return gp.result;
  };
  const [two, three] = STAR_GAPS.normal;
  assert.deepEqual(play([1, 1, 1]), { place: 1, medal: 1, stars: 1 });
  assert.deepEqual(play([two, 20, 20]), { place: 1, medal: 1, stars: 2 });
  assert.deepEqual(play([three, 20, three]), { place: 1, medal: 1, stars: 3 });
  assert.deepEqual(play([20, two - 0.01, 20]), { place: 1, medal: 1, stars: 1 });
  assert.deepEqual(play([20, null, 20]), { place: 1, medal: 1, stars: 0 }); // oro, ma non tre vittorie
  assert.equal(play([null, null, null]).medal, 2);
  assert.equal(starsFor([two - 0.004], 'normal'), 2); // in classifica si legge già il valore pieno
  assert.ok(Object.values(STAR_GAPS).every(([a, b]) => a > 0 && b > a));

  const gp = new GrandPrix(CUPS[1], 'easy', racers());
  for (let i = 0; i < 3; i++) { if (i) gp.next(); gp.score(arrive(gp, ['P0', 'P1', 'P2', 'P3', 'P5'])); }
  assert.deepEqual(gp.result, { place: 5, medal: 0, stars: 0 });
});

test('Gran premio: resta salvato solo il risultato migliore', () => {
  const gold = { medal: 1, stars: 0 }, star = { medal: 1, stars: 2 }, silver = { medal: 2, stars: 0 }, none = { medal: 0, stars: 0 };
  assert.equal(better(null, silver), silver);
  assert.equal(better(silver, gold), gold);
  assert.equal(better(star, gold), star);
  assert.equal(better(gold, star), star);
  assert.equal(better(silver, none), silver);
  assert.equal(better(null, none), null);
});

test('Gran premio: chi non è ancora arrivato prende un tempo stimato, dietro a chi è arrivato', () => {
  const rng = makeRng(3);
  const karts = Array.from({ length: 8 }, () => createKart(0, { weight: 5, speed: 5, accel: 5, drift: 5 }, { ai: createAi(rng, 0.3 + rng() * 0.7) }));
  const race = createRace({ track, karts, seed: 3, countdown: 0 });
  while (race.finished < 2) { stepRace(race); race.events.length = 0; }
  const guess = finishOrder(race);
  assert.equal(guess.length, 8);
  assert.deepEqual(guess.slice(0, 2).map((g) => g.id), race.order.slice(0, 2).map((k) => k.id));
  assert.ok(guess.every((g, i) => !i || g.time >= guess[i - 1].time));
  while (race.finished < 8 && race.time < 300) { stepRace(race); race.events.length = 0; }
  for (const g of guess) assert.ok(Math.abs(g.time - race.karts[g.id].finish) < 8, `stima ${g.time.toFixed(1)}, vero ${race.karts[g.id].finish.toFixed(1)}`);
});
