import { ITEM, LAPS, START, TICK } from './config.js';
import { thinkAi } from './ai.js';
import { hitHazardsByShockwave, initHazards, stepHazards } from './hazards.js';
import { stepItems, useItem } from './items.js';
import { collideKarts, hitKart, respawn, stepKart, syncGround } from './kart.js';
import { aiGas, launch, stepRev } from './start.js';
import { makeRng, wrapAngle } from './util.js';

/**
 * Una gara completa, senza grafica: la pagina la disegna, i test la fanno correre da sola.
 * `karts` arrivano già in ordine di griglia.
 * `trial`: prova a tempo. Via i cubi strumento, e ogni kart parte con gli scatti di `ITEM.trialStart` in mano.
 */
export function createRace({ track, karts, seed = 1, laps = track.def?.laps ?? LAPS, countdown = START.countdown, trial = false }) {
  const race = {
    track, karts, laps, trial,
    sections: track.def?.sections ?? 0,
    ...initHazards(track),
    rng: makeRng(seed),
    time: -countdown,
    boxes: trial ? [] : track.boxes.map((b) => ({ ...b, cool: 0 })),
    oils: [], lasers: [],
    events: [],
    order: [...karts],
    nextId: 1,
    finished: 0,
    cutBreakEven: 0.71, // sopra questa tenuta nel fuoristrada la scorciatoia conviene da sola
  };
  race.emit = (e) => race.events.push(e);

  karts.forEach((k, i) => {
    k.id = i;
    const back = 6 + i * 4.5;
    const p = track.at(-back, i % 2 ? 3.4 : -3.4);
    Object.assign(k, {
      x: p.x, z: p.z, gy: p.y ?? 0, h: p.a, mh: p.a,
      prog: -back, s: track.open ? -back : track.wrapS(-back), section: 1, rank: i + 1,
      splits: [], // tempo di gara a ogni fine giro (o sezione, nei circuiti a giro unico): l'ultimo è il traguardo
    });
    if (trial) k.item = { ...ITEM.trialStart };
    const loc = track.locate(k.x, k.z);
    Object.assign(k, { idx: loc.i, lat: loc.lat });
    if (track.roadFrame) {
      const rf = track.roadFrame(k.s, -1);
      const lim = track.pitch ?? 0.35;
      k.roadA = rf.a;
      k.roadSlope = rf.slope;
      k.slope = Math.max(-lim, Math.min(lim, rf.slope));
    }
  });
  // il circuito resta lo stesso tra una gara e l'altra: il guardrail fragile riparte intero
  for (const b of track.barriers) if (b.fragile) b.broken = 0;
  return race;
}

export function stepRace(race, dt = TICK) {
  const { track, karts, emit } = race;
  const before = race.time;
  race.time += dt;
  if (race.time < 0) {
    const n = Math.ceil(-race.time);
    if (n <= 3 && Math.ceil(-before) !== n) emit({ type: 'count', n });
    // durante il conto alla rovescia si dà gas da fermi (chi gioca: `applyInput` in netplay.js)
    if (!race.guest) for (const k of karts) if (k.ai) stepRev(k, aiGas(race, k), dt);
    return;
  }
  if (before < 0) {
    emit({ type: 'go' });
    for (const k of karts) launch(k, emit);
  }

  for (const b of track.barriers) if (b.broken > 0) b.broken = Math.max(0, b.broken - dt);
  // `guest`: gara prevista sul telefono di un amico, i piloti della CPU li muove solo chi ospita
  if (!race.guest) for (const k of karts) if (k.ai) thinkAi(race, k, dt);
  for (const k of karts) stepKart(k, track, dt, emit);
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) collideKarts(karts[i], karts[j], emit);
  }
  shockwaves(race);
  stepItems(race, dt);
  stepHazards(race, dt);
  for (const k of karts) updateProgress(race, k, dt);
  rank(race);
}

/** Onda d'urto di chi atterra con le molle. */
function shockwaves(race) {
  for (const e of race.events) {
    if (e.type !== 'shockwave' || e.done) continue;
    e.done = true;
    const me = race.karts[e.kart];
    for (const k of race.karts) {
      if (k !== me && k.y - k.lift < 1.5 && Math.hypot(k.x - e.x, k.z - e.z) < ITEM.spring.radius && Math.abs(k.gy + k.y - me.gy - me.y) < 8) hitKart(k, race.emit, me, 'shockwave');
    }
    hitHazardsByShockwave(race, e);
  }
}

function updateProgress(race, k, dt) {
  const { track } = race;
  if (k.flight?.kind === 'drone') return; // appesi al drone non si avanza: il posto in gara è già quello del ritorno
  // sparati dal cannone si vola sopra la linea centrale, anche dove la rampa turbo le passa accanto
  if (k.flight?.kind === 'toss') return;
  const onLoop = k.flight?.kind === 'loop' ? track.loop : null;
  // sull'anello conta quanto se n'è fatto, non il punto della strada che ci sta sotto
  const loc = onLoop
    ? { s: onLoop.from + (onLoop.gap * k.flight.u) / onLoop.len, i: Math.round((onLoop.from + (onLoop.gap * k.flight.u) / onLoop.len) / track.ds) % track.n, lat: k.flight.lat, cut: -1 }
    : track.locate(k.x, k.z, k.idx, k.flight?.kind !== 'cannon', k.gy + k.y);
  k.idx = loc.i;
  k.lat = loc.lat;
  k.cut = loc.cut;
  if (!k.flight && !k.air && !k.void && !track.flat) syncGround(k, track, { allowDrop: false });
  let ds = loc.s - k.s;
  if (!track.open) {
    if (ds > track.length / 2) ds -= track.length;
    else if (ds < -track.length / 2) ds += track.length;
  }
  k.s = loc.s;
  k.prog += ds;

  if (race.sections > 1 && !k.finish) {
    const sec = Math.min(race.sections, Math.max(1, Math.floor((k.prog / track.length) * race.sections) + 1));
    if (sec > k.section) {
      k.section = sec;
      k.splits.push(race.time);
      race.emit({ type: 'section', kart: k.id, section: sec, total: race.sections });
    }
  }

  const lap = Math.max(1, Math.floor(k.prog / track.length) + 1);
  if (lap > k.lap) {
    k.lap = lap;
    if (lap <= race.laps) {
      if (race.sections <= 1) k.splits.push(race.time);
      race.emit({ type: 'lap', kart: k.id, lap });
    }
  }
  if (!k.finish && k.prog >= race.laps * track.length) {
    k.finish = race.time;
    k.splits.push(k.finish);
    k.item = null;
    k.roulette = 0;
    k.shield = k.shieldHits = 0; // la gara è finita: la bolla non serve più
    race.finished++;
    race.emit({ type: 'finish', kart: k.id, place: race.finished });
  }

  // contromano o incastrato: si torna in pista
  const along = k.cut >= 0 ? track.cutAt(k.cut).a : track.pts[k.idx].a;
  const backwards = !k.finish && Math.abs(wrapAngle(k.mh - along)) > 2 && k.v > 4 && k.spin <= 0 && !k.flight;
  k.wrong = backwards ? k.wrong + dt : 0;
  k.stuck = !k.finish && k.v < 3 && k.spin <= 0 && !k.flight && race.time > 2 ? k.stuck + dt : 0;
  if (k.wrong > 2.5 || k.stuck > 2) respawn(k, track, race.emit);
}

function rank(race) {
  race.order.sort((a, b) => {
    if (a.finish && b.finish) return a.finish - b.finish;
    if (a.finish || b.finish) return a.finish ? -1 : 1;
    return b.prog - a.prog;
  });
  race.order.forEach((k, i) => (k.rank = i + 1));
}

export { useItem };
