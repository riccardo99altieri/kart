// Torneo tra build diverse per verificare che nessuna statistica domini.
//   node tools/balance.mjs [gare] [bravura 0-1] [build|piloti|kart|estremi]
// Posizione media ideale: 4.50 per tutte.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { runRace } from './sim.mjs';
import { makeRng } from '../src/sim/util.js';
import { DRIVERS, KARTS } from '../src/sim/roster.js';
import { totalStats } from '../src/sim/stats.js';

const K = ['weight', 'speed', 'accel', 'drift'];
const B = (...v) => Object.fromEntries(K.map((k, i) => [k, v[i]]));
const BUILDS = [
  ['equilibrata', B(5, 5, 5, 5)],
  ['PESO+velocità', B(10, 10, 0, 0)],
  ['PESO+accel', B(10, 0, 10, 0)],
  ['PESO+derapata', B(10, 0, 0, 10)],
  ['VEL+accel', B(0, 10, 10, 0)],
  ['VEL+derapata', B(0, 10, 0, 10)],
  ['ACC+derapata', B(0, 0, 10, 10)],
  ['tanto peso', B(10, 4, 3, 3)],
  ['tanta velocità', B(3, 10, 4, 3)],
  ['tanta accel', B(3, 3, 10, 4)],
  ['tanta derapata', B(4, 3, 3, 10)],
  ['zero peso', B(0, 7, 7, 6)],
  ['zero velocità', B(6, 0, 7, 7)],
  ['zero accel', B(7, 6, 0, 7)],
  ['zero derapata', B(7, 7, 6, 0)],
  ['equilibrata bis', B(5, 5, 5, 5)],
];
const EVEN = B(5, 5, 5, 5);
const POOLS = {
  build: BUILDS,
  // stesso assetto per tutti: conta solo chi guida, o su cosa (sedici posti: i sei più dieci di riempimento)
  piloti: Array.from({ length: 16 }, (_, i) => DRIVERS[i % 6]).map((d, i) => [`${d.name} ${1 + Math.floor(i / 6)}`, { ...EVEN, driver: d.id }]),
  kart: Array.from({ length: 16 }, (_, i) => KARTS[i % 6]).map((k, i) => [`${k.name} ${1 + Math.floor(i / 6)}`, { ...EVEN, kart: k.id }]),
  // tutto spinto dalla stessa parte, contro build normali
  estremi: [
    ['velocità 15', { ...B(0, 10, 5, 5), driver: 'nonna', kart: 'razzo' }],
    ['accel 16', { ...B(5, 0, 10, 5), driver: 'rana', kart: 'nuvola' }],
    ['derapata 15', { ...B(5, 5, 0, 10), driver: 'polpo', kart: 'ciabatta' }],
    ['peso 15', { ...B(10, 5, 5, 0), driver: 'robot', kart: 'vasca' }],
    ['peso -7', { ...B(0, 7, 7, 6), driver: 'fantasma', kart: 'nuvola' }],
    ['peso -7, accel 15', { ...B(0, 5, 10, 5), driver: 'fantasma', kart: 'nuvola' }],
    ['ciabatta senza peso', { ...B(0, 7, 6, 7), driver: 'fantasma', kart: 'ciabatta' }],
    ['tutto compensato', { ...B(8, 5, 2, 5), driver: 'rana', kart: 'nuvola' }],
    ...BUILDS.slice(0, 1), ...BUILDS.slice(4, 7), ...BUILDS.slice(11, 15),
  ],
};

function play(from, to, skill, pool) {
  const POOL = POOLS[pool];
  const rows = [];
  for (let r = from; r < to; r++) {
    const rng = makeRng(r * 31 + 5);
    const ids = POOL.map((_, i) => [rng(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (const half of [ids.slice(0, 8), ids.slice(8)]) {
      const race = runRace(half.map((i) => POOL[i][1]), { seed: r + 1, skill });
      const mean = race.karts.reduce((s, k) => s + (k.finish || 260), 0) / 8;
      for (const k of race.karts) {
        rows.push([half[k.slot], k.rank, (k.finish || 260) - mean, k.stats.hits, k.stats.off, ...k.stats.boosts, k.finish ? 0 : 1]);
      }
    }
  }
  return rows;
}

if (!isMainThread) {
  parentPort.postMessage(play(...workerData));
} else {
  const races = Number(process.argv[2] ?? 320);
  const skill = Number(process.argv[3] ?? 0.85);
  const pool = process.argv[4] ?? 'build';
  const POOL = POOLS[pool];
  const cores = Math.max(1, Math.min(12, availableParallelism() - 1));
  const per = Math.ceil(races / 2 / cores);
  const parts = await Promise.all(
    Array.from({ length: cores }, (_, i) => new Promise((ok, ko) => {
      const w = new Worker(new URL(import.meta.url), { workerData: [i * per, (i + 1) * per, skill, pool] });
      w.on('message', ok).on('error', ko);
    })),
  );
  const rows = parts.flat();
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const out = POOL.map(([name], i) => {
    const m = rows.filter((r) => r[0] === i);
    const col = (c) => avg(m.map((r) => r[c]));
    return { build: name, posizione: col(1), distacco: col(2), vittorie: avg(m.map((r) => (r[1] === 1 ? 100 : 0))), colpi: col(3), fuori: col(4), azz: col(5), gia: col(6), viola: col(7), ritirati: col(8) };
  });
  out.sort((a, b) => a.posizione - b.posizione);
  console.table(Object.fromEntries(out.map(({ build, ...v }) => [build, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, +x.toFixed(2)]))])));
  // effetto di 1 punto di ogni statistica sul distacco (regressione lineare)
  const eff = K.map((k) => {
    let sxy = 0, sxx = 0;
    for (const r of rows) { const x = totalStats(POOL[r[0]][1])[k] - 5; sxy += x * r[2]; sxx += x * x; }
    return [k, +(sxy / sxx).toFixed(3)];
  });
  console.log('secondi per punto (negativo = aiuta):', Object.fromEntries(eff), ' errore posizione ±', (2.3 / Math.sqrt(rows.length / 16)).toFixed(2));
}
