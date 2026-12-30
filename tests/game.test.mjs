import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRIFT, ITEM, START, STAT_KEYS, STAT_POINTS, STEER, TICK, TRICK } from '../src/sim/config.js';
import { ITEMS, rollItem, useItem } from '../src/sim/items.js';
import { canCueTrick, collideKarts, createKart, hitKart, jump, raiseShield, requestTrick, stepKart, steerFor, boost } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { stepRev } from '../src/sim/start.js';
import { DRIVERS, KARTS } from '../src/sim/roster.js';
import { buildLook, buildParams, pointsUsed, sanitizeBuild, sanitizePoints, totalStats } from '../src/sim/stats.js';
import { rivalBuild } from '../src/net/room.js';
import { makeRng, wrapAngle } from '../src/sim/util.js';
import { checkCollection, checkKart } from '../tools/check-kart.mjs';
import { runRace, track } from '../tools/sim.mjs';
import { buildTrack, segDist } from '../src/sim/track.js';
import { BAGNO, CENTRO, COSMO, EIGHT, ISLAND, LAGUNA, LUNA, LUNGOLARGO, PEAK, ROYAL, TRACKS } from '../src/sim/tracks.js';
import { createAi } from '../src/sim/ai.js';
import { autoDrive } from '../src/devdrive.js';

const EVEN = { weight: 5, speed: 5, accel: 5, drift: 5 };
const plain = { wallDist: () => -99, isRoad: () => true, barriers: [] }; // asfalto infinito
const mud = { ...plain, isRoad: () => false };

/** Guida un kart per `secs` secondi e raccoglie gli eventi. */
function drive(k, secs, dir = 0, ground = plain, driftCmd = false) {
  const ev = [];
  for (let t = 0; t < secs; t += TICK) {
    const cmd = typeof dir === 'function' ? dir(k) : dir;
    if (cmd && typeof cmd === 'object') {
      k.dir = cmd.dir;
      k.driftCmd = !!cmd.drift;
    } else {
      k.dir = cmd;
      k.driftCmd = driftCmd;
    }
    stepKart(k, ground, TICK, (e) => ev.push(e));
  }
  return ev;
}
function startDrift(k, dir, ground = plain) {
  return drive(k, TICK, dir, ground, true);
}
const moving = (build = EVEN) => { const k = createKart(0, build); k.v = k.p.vmax; return k; };

/** Gara ferma sul rettilineo, coi kart in fila a distanza nota: il primo è karts[0]. */
function lineUp(n = 4, gap = 20) {
  const karts = Array.from({ length: n }, () => createKart(0, EVEN));
  const race = createRace({ track, karts, seed: 4, countdown: 0 });
  race.boxes.length = 0;
  karts.forEach((k, i) => {
    const s = 30 + (n - i) * gap;
    const p = track.at(s, 0);
    Object.assign(k, { x: p.x, z: p.z, h: p.a, mh: p.a, s, prog: s, v: 0.01, idx: -1 });
  });
  stepRace(race);
  race.events.length = 0;
  return race;
}
const give = (race, k, type, count = 1) => { k.item = { type, count }; assert.ok(useItem(race, k)); };
function run(race, secs, each) {
  const ev = [];
  for (let t = 0; t < secs; t += TICK) { stepRace(race); ev.push(...race.events); race.events.length = 0; each?.(); }
  return ev;
}

test('un tocco breve: sterza senza derapare e torna fluido a zero', () => {
  const k = moving();
  drive(k, 0.14, -1);
  assert.ok(k.steer < -0.5);
  assert.ok(!k.drifting);
  drive(k, 0.7);
  assert.equal(k.steer, 0);
  assert.ok(!k.drifting);
});

test('tenere premuto o fare doppio tocco sulla freccia normale NON attiva il drift', () => {
  const k = moving();
  drive(k, 1.5, 1);
  assert.ok(!k.drifting);
  assert.equal(k.slide, 0);
  assert.ok(k.steer > 0.95, `sterzo ${k.steer.toFixed(2)}`);
  assert.ok(k.h < -0.5, `angolo ${k.h.toFixed(3)}`);
  drive(k, 0.7);
  assert.equal(k.steer, 0);
  assert.ok(!k.drifting);

  drive(k, 0.05, 1);
  drive(k, 0.05, 0);
  drive(k, 0.05, 1);
  assert.ok(!k.drifting);
});

test('freccia drift: lento o in aria non parte, in velocità aggancia subito', () => {
  const slow = createKart(0, EVEN);
  slow.v = slow.p.vmax * (DRIFT.minSpeed - 0.05);
  startDrift(slow, 1);
  assert.ok(!slow.drifting);

  const airborne = moving();
  airborne.air = true;
  airborne.y = 1;
  startDrift(airborne, 1);
  assert.ok(!airborne.drifting);

  const k = moving();
  const tapEv = startDrift(k, 1);
  assert.ok(k.drifting);
  assert.equal(k.driftDir, 1);
  assert.ok(k.steer >= DRIFT.startSteer);
  assert.equal(tapEv.filter((e) => e.type === 'drift').length, 1);

  // rilasciando subito dopo l'avvio resta in drift
  drive(k, 0.25, 0);
  assert.ok(k.drifting);
  assert.ok(k.omega > 0 && k.omega < 0.5, `omega iniziale troppo stretta ${k.omega.toFixed(2)}`);

  const ev = drive(k, 5, 1);
  assert.deepEqual(ev.filter((e) => e.type === 'level').map((e) => e.level), [1, 2, 3]);
  assert.ok(k.omega > STEER.omega, `omega in curva stretta ${k.omega.toFixed(2)} <= ${STEER.omega}`);

  // rilasciando fuori dal centro il drift resta agganciato e le ruote non tornano a zero
  const tight = k.omega;
  const relEv = drive(k, 0.5, 0);
  assert.ok(k.drifting);
  assert.ok(k.steer > 0.99);
  assert.equal(relEv.filter((e) => e.type === 'miniturbo').length, 0);

  // controsterzo parziale con freccia normale: allarga la traiettoria senza uscire dal drift
  drive(k, 0.2, -1);
  drive(k, 0.2, 0);
  assert.ok(k.drifting);
  assert.equal(k.driftDir, 1);
  assert.ok(k.steer > DRIFT.straightZone, `steer ${k.steer.toFixed(2)}`);
  assert.ok(k.omega < tight * 0.65 && k.omega > 0, `omega modulato ${k.omega.toFixed(2)}`);
});

test('continuità senza scatti: slide e omega cambiano in modo fluido in ingresso, zigzag e uscita', () => {
  const k = moving();
  let prevSlide = 0, prevOmega = 0, maxDSlide = 0, maxDOmega = 0;
  const trackSmooth = (evDir, secs, drift = false) => {
    for (let t = 0; t < secs; t += TICK) {
      drive(k, TICK, evDir, plain, drift);
      maxDSlide = Math.max(maxDSlide, Math.abs(k.slide - prevSlide));
      maxDOmega = Math.max(maxDOmega, Math.abs(k.omega - prevOmega));
      prevSlide = k.slide;
      prevOmega = k.omega;
    }
  };
  trackSmooth(1, TICK, true);
  trackSmooth(1, 0.5);
  assert.ok(k.drifting);
  while (k.steer > -0.7) trackSmooth(-1, TICK);
  while (Math.abs(k.steer) > DRIFT.straightZone) trackSmooth(1, TICK);
  trackSmooth(0, 0.3);
  assert.ok(!k.drifting);
  assert.ok(maxDSlide < 0.14, `salto slide ${maxDSlide.toFixed(3)}`);
  assert.ok(maxDOmega < 0.7, `salto omega ${maxDOmega.toFixed(3)}`);
});

test('uscita dal drift solo raddrizzando le ruote al centro: parte il mini turbo, più forte a ogni colore', () => {
  const gain = [1, 2, 3].map((lv) => {
    const k = moving();
    startDrift(k, 1);
    while (k.level < lv) drive(k, TICK, 1);
    drive(k, 0.3, 0); // fuori dalla fascia centrale non esce
    assert.ok(k.drifting);
    assert.equal(k.boostT, 0);
    while (Math.abs(k.steer) > DRIFT.straightZone) drive(k, TICK, -1);
    drive(k, TICK, 0);
    assert.ok(!k.drifting);
    assert.equal(k.steer, 0);
    assert.ok(k.boostT > 0);
    return k.boostT * k.boostMul;
  });
  assert.ok(gain[0] < gain[1] && gain[1] < gain[2]);
});

test('zigzag continuo attraverso 0 senza uscire dal drift (Boom Karts)', () => {
  const k = moving();
  startDrift(k, 1);
  while (k.level < 1) drive(k, TICK, 1);
  const chargeBefore = k.charge;
  const ev = [];
  while (k.steer > -0.7) {
    ev.push(...drive(k, TICK, -1));
    assert.ok(k.drifting, `uscito dal drift a steer ${k.steer.toFixed(3)}`);
  }
  assert.equal(ev.filter((e) => e.type === 'miniturbo').length, 0);
  assert.equal(k.driftDir, -1);
  assert.ok(k.omega < 0, `omega invertita ${k.omega.toFixed(2)}`);
  assert.ok(k.charge > chargeBefore);

  // ora raddrizza le ruote al centro e rilascia: termina il drift e spara il mini turbo
  while (Math.abs(k.steer) > DRIFT.straightZone) drive(k, TICK, 1);
  const exitEv = drive(k, TICK, 0);
  assert.ok(!k.drifting);
  assert.equal(k.steer, 0);
  assert.ok(exitEv.some((e) => e.type === 'miniturbo'));
});

test('strisciando contro il muro la derapata non si carica', () => {
  const wall = { ...plain, wallDist: (x) => -x - 3, wallNormal: () => ({ x: 1, z: 0 }) }; // muro a x = -3
  const k = moving();
  Object.assign(k, { x: -1.5, h: -0.3, mh: -0.3, drifting: true, driftDir: 1, steer: 1, slide: 1 });
  drive(k, 1.2, (q) => { q.h = q.mh = -0.3; q.v = 30; return 1; }, wall);
  assert.ok(k.drifting && k.level === 0 && k.charge < 0.3, `carica ${k.charge.toFixed(2)}`);
});

test('candela viola: fiamme viola quasi subito, per 20 secondi', () => {
  const time = (plug) => { const k = moving(); k.plug = plug; startDrift(k, 1); let t = TICK; while (k.level < 3) { drive(k, TICK, 1); t += TICK; } return t; };
  assert.ok(time(20) < 1);
  assert.ok(time(0) > 2);
  assert.equal(ITEM.plug.t, 20);
});

test('fuoristrada: si rallenta, il peso rallenta di più, gli strumenti giusti annullano', () => {
  const speed = (build, setup = () => {}) => { const k = moving(build); setup(k); drive(k, 1, 0, mud); return k.v / k.p.vmax; };
  const light = speed({ weight: 0, speed: 7, accel: 7, drift: 6 });
  const heavy = speed({ weight: 10, speed: 4, accel: 3, drift: 3 });
  assert.ok(light < 0.75 && heavy < light - 0.05);
  assert.ok(speed(EVEN, (k) => (k.tyres = ITEM.tyres.t)) > 0.99, 'gomme tassellate');
  assert.ok(speed(EVEN, (k) => (k.energy = 7)) > 0.99, 'energy drink');
  assert.ok(speed(EVEN, (k) => Object.assign(k, { boostT: 1.25, boostMul: 1.4, boostSafe: true })) > 0.99, 'nitro');
  assert.equal(ITEM.tyres.t, 10);
});

test('scontri: il più leggero viene sbalzato di più', () => {
  const a = moving({ weight: 10, speed: 4, accel: 3, drift: 3 });
  const b = moving({ weight: 0, speed: 7, accel: 7, drift: 6 });
  Object.assign(a, { x: 0, ex: 5 });
  Object.assign(b, { id: 1, x: 1.5, ex: -5 });
  collideKarts(a, b, () => {});
  assert.ok(Math.abs(b.ex + 5) > Math.abs(a.ex - 5) * 2);
});

test('olio: testacoda per chi ci passa', () => {
  const race = lineUp(2, 12);
  const [first, second] = race.order;
  give(race, first, 'oil');
  run(race, 3);
  assert.equal(second.stats.hits, 1);
});

test('laser verde: rimbalza sui muri', () => {
  const race = lineUp(1);
  const k = race.karts[0];
  k.h += 0.9;
  give(race, k, 'green');
  const ev = run(race, 2, () => { k.v = 0; });
  assert.ok(ev.filter((e) => e.type === 'ricochet').length >= 2);
});

test('laser rosso: colpisce chi sta davanti, non il primo', () => {
  const race = lineUp(4, 22);
  const [p1, p2, p3] = race.order;
  give(race, p3, 'red');
  const ev = run(race, 3);
  const hit = ev.filter((e) => e.type === 'hit' && e.kind === 'red');
  assert.deepEqual(hit.map((e) => e.kart), [p2.id]);
  assert.equal(p1.stats.hits, 0);
});

test('laser blu: solo il primo, sorvolando gli altri', () => {
  const race = lineUp(5, 22);
  const order = [...race.order];
  give(race, order[4], 'blue');
  const ev = run(race, 6);
  assert.deepEqual(ev.filter((e) => e.type === 'hit').map((e) => e.kart), [order[0].id]);
});

test('olio lanciato in avanti: vola, si posa ben davanti al kart e resta lì', () => {
  const race = lineUp(1);
  const k = race.karts[0];
  const from = { x: k.x, z: k.z };
  k.item = { type: 'oil', count: 1 };
  assert.ok(useItem(race, k, false, true));
  const o = race.oils[0];
  assert.ok(o.air > 0 && o.lob);
  run(race, ITEM.oilThrow.t + 0.1, () => { k.v = 0; });
  assert.equal(o.air, 0);
  const d = Math.hypot(o.x - from.x, o.z - from.z);
  assert.ok(d > 12 && d < 22, `caduta a ${d.toFixed(1)} m`);
  assert.ok(Math.abs(o.y - 0.02) < 0.3, `quota ${o.y}`);
  assert.equal(race.oils.length, 1);
});

test('olio lanciato in avanti: prende chi sta davanti, non chi l\'ha lanciato mentre ci passa', () => {
  const race = lineUp(2, 16);
  const [first, second] = race.order;
  second.item = { type: 'oil', count: 1 };
  assert.ok(useItem(race, second, false, true));
  run(race, 1.5, () => { first.v = second.v = 0.01; });
  assert.equal(first.stats.hits, 1);

  const solo = lineUp(1);
  const k = solo.karts[0];
  k.item = { type: 'oil', count: 1 };
  useItem(solo, k, false, true);
  run(solo, 1.6, () => { k.v = 32; });
  assert.equal(k.stats.hits, 0);
});

test('olio lanciato in avanti: su ogni circuito finisce in pista o nel vuoto, mai oltre i muri', () => {
  for (const def of TRACKS) {
    const road = buildTrack(def);
    for (let i = 0; i < 24; i++) {
      const s = (i / 24) * road.length, p = road.at(s, 0);
      const karts = [createKart(0, EVEN)];
      const race = createRace({ track: road, karts, seed: 1, countdown: 0 });
      const k = karts[0];
      Object.assign(k, { x: p.x, z: p.z, gy: p.y ?? 0, h: p.a + 0.5, mh: p.a + 0.5, v: 32, idx: -1 });
      k.item = { type: 'oil', count: 1 };
      useItem(race, k, false, true);
      for (let t = 0; t < 1; t += TICK) stepRace(race);
      for (const o of race.oils) {
        assert.ok([o.x, o.y, o.z].every(Number.isFinite), `${def.id} a ${s.toFixed(0)} m`);
        assert.equal(o.air, 0, `${def.id} a ${s.toFixed(0)} m: ancora in volo`);
      }
    }
  }
});

test('i tripli hanno tre unità da usare quando si vuole', () => {
  const race = lineUp(1);
  const k = race.karts[0];
  k.item = { type: 'nitro', count: 3 };
  for (const left of [2, 1]) { useItem(race, k); assert.equal(k.item.count, left); }
  useItem(race, k);
  assert.equal(k.item, null);
  assert.deepEqual(Object.keys(ITEMS).filter((t) => ITEMS[t].triple).sort(), ['blue', 'green', 'nitro', 'oil', 'red']);
});

test('fulmine: piccoli, lenti e senza strumento; il primo più a lungo', () => {
  const race = lineUp(5);
  const order = [...race.order];
  order.forEach((k) => (k.item = { type: 'nitro', count: 1 }));
  give(race, order[4], 'lightning');
  const t = order.slice(0, 4).map((k) => k.shrink);
  assert.ok(t[0] > t[1] && t[1] > t[2] && t[2] > t[3] && t[3] > 0);
  assert.ok(order.slice(0, 4).every((k) => k.item === null));
  assert.equal(order[4].shrink, 0);
});

test('energy drink: invulnerabile e fa danno a chi tocca', () => {
  const race = lineUp(2, 10);
  const [a, b] = race.order;
  give(race, b, 'energy');
  assert.equal(hitKart(b, race.emit), false);
  run(race, 2, () => { a.v = 0; });
  assert.equal(a.stats.hits, 1);
  assert.equal(b.stats.hits, 0);
});

test('scudo: dura 30 secondi, para un colpo e si rompe', () => {
  const k = moving();
  raiseShield(k, 'shield');
  assert.deepEqual([k.shield, k.shieldHits], [ITEM.shield.t, 1]);
  assert.equal(ITEM.shield.t, 30);
  const ev = [];
  assert.equal(hitKart(k, (e) => ev.push(e), null, 'green'), false, 'il colpo è parato');
  assert.equal(k.spin, 0);
  assert.equal(k.stats.hits, 0);
  assert.equal(k.shield, 0, 'rotto dal colpo');
  assert.deepEqual(ev.map((e) => [e.type, e.kind, e.left]), [['shieldHit', 'green', 0]]);
  drive(k, ITEM.shield.grace + 0.1);
  assert.equal(hitKart(k, () => {}), true, 'senza scudo il colpo successivo passa');
});

test('scudo: se nessuno colpisce scade da solo dopo 30 secondi', () => {
  const k = moving();
  raiseShield(k, 'shield');
  const ev = drive(k, 29);
  assert.ok(k.shield > 0 && !ev.some((e) => e.type === 'shieldEnd'));
  ev.push(...drive(k, 1.5));
  assert.equal(k.shield, 0);
  assert.equal(k.shieldHits, 0);
  assert.equal(ev.filter((e) => e.type === 'shieldEnd').length, 1);
  assert.equal(hitKart(k, () => {}), true);
});

test('scudo forte: dura 60 secondi, para due colpi, e una botta sola ne brucia uno', () => {
  const k = moving();
  raiseShield(k, 'shield2');
  assert.deepEqual([k.shield, k.shieldHits], [ITEM.shield2.t, 2]);
  assert.equal(ITEM.shield2.t, 60);
  assert.equal(hitKart(k, () => {}), false);
  assert.equal(k.shieldHits, 1);
  assert.equal(hitKart(k, () => {}), false, 'subito dopo nulla passa…');
  assert.equal(k.shieldHits, 1, '…ma non consuma il secondo colpo');
  drive(k, ITEM.shield.grace + 0.1);
  assert.equal(hitKart(k, () => {}), false);
  assert.equal(k.shieldHits, 0);
  assert.equal(k.shield, 0);
  drive(k, ITEM.shield.grace + 0.1);
  assert.equal(hitKart(k, () => {}), true);
  // in mano a chi ha già uno scudo forte, quello normale non lo peggiora
  const j = moving();
  raiseShield(j, 'shield2');
  raiseShield(j, 'shield');
  assert.deepEqual([j.shield, j.shieldHits], [ITEM.shield2.t, 2]);
});

test('scudo: l\'olio che lo colpisce si consuma senza fare testacoda', () => {
  const race = lineUp(2, 12);
  const [first, second] = race.order;
  give(race, second, 'shield');
  give(race, first, 'oil');
  const ev = run(race, 3);
  assert.equal(second.stats.hits, 0);
  assert.equal(second.shield, 0);
  assert.ok(ev.some((e) => e.type === 'shieldHit' && e.kart === second.id && e.kind === 'oil'));
  assert.equal(race.oils.length, 0, 'la macchia è sparita');
});

test('scudo: il laser rosso inseguitore si schianta sulla bolla', () => {
  const race = lineUp(4, 22);
  const [p1, p2, p3] = race.order;
  give(race, p2, 'shield2');
  give(race, p3, 'red');
  const ev = run(race, 3);
  assert.equal(p2.stats.hits, 0);
  assert.equal(p2.shieldHits, 1);
  assert.ok(ev.some((e) => e.type === 'shieldHit' && e.kart === p2.id && e.kind === 'red'));
  assert.equal(p1.stats.hits, 0);
});

test('scudo: il fulmine lo spezza, ma non lo rimpicciolisce né gli toglie lo strumento', () => {
  const race = lineUp(3, 14);
  const [a, b, c] = race.order;
  give(race, b, 'shield');
  b.item = { type: 'nitro', count: 1 };
  give(race, c, 'lightning');
  assert.equal(b.shrink, 0);
  assert.ok(a.shrink > 0);
  assert.equal(b.shield, 0);
  assert.ok(b.item, 'ha ancora lo strumento in mano');
  // chi ha l'energy drink è già invulnerabile: non consuma lo scudo
  const k = moving();
  raiseShield(k, 'shield');
  k.energy = 3;
  assert.equal(hitKart(k, () => {}), false);
  assert.equal(k.shieldHits, 1);
});

test('lancio all\'indietro: laser verde parte da dietro e colpisce chi segue', () => {
  const race = lineUp(2, 14);
  const [first, second] = race.order;
  first.item = { type: 'green', count: 1 };
  assert.ok(useItem(race, first, true));
  const [l] = race.lasers;
  assert.ok(Math.abs(wrapAngle(l.a - first.h - Math.PI)) < 1e-9, 'verso opposto al muso');
  assert.ok((l.x - first.x) * Math.sin(first.h) + (l.z - first.z) * Math.cos(first.h) < 0, 'nasce dietro il kart');
  const ev = run(race, 2);
  assert.deepEqual(ev.filter((e) => e.type === 'hit' && e.kind === 'green').map((e) => e.kart), [second.id]);
  assert.ok(ev.some((e) => e.type === 'use' && e.back === true));
});

test('lancio all\'indietro: il laser rosso non insegue nessuno, va dritto come un verde', () => {
  const race = lineUp(3, 20);
  const [p1, p2, p3] = race.order;
  p2.item = { type: 'red', count: 1 };
  assert.ok(useItem(race, p2, true));
  const [l] = race.lasers;
  assert.equal(l.type, 'red');
  assert.equal(l.straight, true);
  assert.equal(l.target, -1);
  assert.equal(l.speed, ITEM.greenSpeed);
  const ev = run(race, 3);
  assert.deepEqual(ev.filter((e) => e.type === 'hit' && e.kind === 'red').map((e) => e.kart), [p3.id]);
  assert.equal(p1.stats.hits, 0);
  assert.equal(p2.stats.hits, 0);
  // in avanti insegue ancora il kart davanti
  const race2 = lineUp(3, 20);
  const [q1, q2] = race2.order;
  give(race2, q2, 'red');
  assert.equal(race2.lasers[0].target, q1.id);
  assert.ok(!race2.lasers[0].straight);
});

test('lancio all\'indietro: gli altri strumenti si usano come sempre', () => {
  const race = lineUp(1);
  const k = race.karts[0];
  k.item = { type: 'nitro', count: 2 };
  assert.ok(useItem(race, k, true));
  assert.ok(k.boostT > 0);
  assert.equal(race.events.at(-1).back, false);
  assert.deepEqual(Object.keys(ITEMS).filter((t) => ITEMS[t].back).sort(), ['green', 'red']);
});

test('lo scudo forte è più raro di quello normale, a ogni posizione', () => {
  assert.ok(ITEMS.shield2.odds.every((w, i) => w < ITEMS.shield.odds[i]));
  const rng = makeRng(5);
  const count = (rank) => { const c = { shield: 0, shield2: 0 }; for (let i = 0; i < 20000; i++) { const t = rollItem(rank, 8, rng).type; if (t in c) c[t]++; } return c; };
  for (const rank of [1, 4, 8]) { const c = count(rank); assert.ok(c.shield2 > 0 && c.shield2 < c.shield, `posto ${rank}: ${c.shield}/${c.shield2}`); }
});

test('aereo: guida da solo, velocissimo, e resta in pista', () => {
  const race = lineUp(1);
  const k = race.karts[0];
  const from = k.prog;
  give(race, k, 'plane');
  let out = 0;
  run(race, ITEM.plane.t - 0.1, () => { if (Math.abs(k.lat) > track.road) out++; });
  assert.ok(k.prog - from > 200, `${(k.prog - from).toFixed(0)} m`);
  assert.equal(out, 0);
  assert.equal(k.stats.hits, 0);
});

test('molle: due salti, e ogni atterraggio colpisce chi è vicino', () => {
  const race = lineUp(2, 60);
  const [a, b] = race.order;
  give(race, a, 'spring');
  let top = 0;
  const ev = run(race, 2.3, () => { top = Math.max(top, a.y); if (a.hops === 1 && b.stats.hits === 0) Object.assign(b, { x: a.x + 3, z: a.z }); });
  assert.equal(ev.filter((e) => e.type === 'jump' && e.kart === a.id).length, 2);
  assert.equal(ev.filter((e) => e.type === 'shockwave').length, 2);
  assert.ok(top > 3);
  assert.equal(b.stats.hits, 1);
});

test('molle: si salta la barriera del tornante e si taglia', () => {
  const bar = track.barriers[0];
  const cross = (spring) => {
    const race = lineUp(1);
    const k = race.karts[0];
    Object.assign(k, { x: 130, z: -50, h: -Math.PI / 2, mh: -Math.PI / 2, v: 30, steer: 0 });
    if (spring) give(race, k, 'spring');
    run(race, 0.8);
    return k.x < bar.a.x - 2;
  };
  assert.equal(cross(false), false);
  assert.equal(cross(true), true);
});

test('aereo e fulmine solo a chi è indietro; il primo non trova laser blu o rossi', () => {
  const rng = makeRng(9);
  const draw = (rank) => new Set(Array.from({ length: 4000 }, () => rollItem(rank, 8, rng).type));
  const first = draw(1), last = draw(8);
  for (const t of ['plane', 'lightning', 'blue', 'red', 'energy']) assert.ok(!first.has(t), t);
  assert.ok(last.has('plane') && last.has('lightning'));
  for (const t of Object.keys(ITEMS)) assert.ok([...Array(8)].some((_, i) => draw(i + 1).has(t)), `${t} esce`);
});

test('build: 20 punti, da 0 a 10, anche se il salvataggio è rovinato', () => {
  assert.equal(pointsUsed(sanitizeBuild({ weight: 99, speed: 10, accel: 10, drift: 'x' })), STAT_POINTS);
  assert.equal(pointsUsed(sanitizeBuild(null)), 0);
  assert.deepEqual(sanitizePoints(EVEN), EVEN);
  assert.deepEqual(sanitizeBuild(EVEN), { ...EVEN, driver: 'pilota', kart: 'basico' });
  assert.deepEqual(sanitizeBuild({ ...EVEN, driver: 'rana', kart: 'nuvola' }), { ...EVEN, driver: 'rana', kart: 'nuvola' });
  assert.deepEqual(sanitizeBuild({ ...EVEN, driver: 'toString', kart: 7 }), { ...EVEN, driver: 'pilota', kart: 'basico' });
});

test('piloti e kart: ognuno sposta punti a somma zero, senza esagerare', () => {
  for (const [list, max] of [[DRIVERS, 3], [KARTS, 4]]) {
    assert.equal(list.length, 6);
    assert.equal(new Set(list.map((x) => x.id)).size, 6);
    assert.deepEqual(list[0].mods, {}, 'il primo è quello di sempre');
    for (const { id, mods } of list) {
      assert.ok(Object.keys(mods).every((k) => STAT_KEYS.includes(k)), id);
      assert.equal(Object.values(mods).reduce((a, b) => a + b, 0), 0, `${id}: la somma deve fare 0`);
      assert.ok(Object.values(mods).every((v) => Number.isInteger(v) && Math.abs(v) <= max), id);
    }
  }
  assert.deepEqual(KARTS.find((k) => k.id === 'nuvola').mods, { weight: -4, accel: 4 });
});

test('pilota e kart portano le statistiche oltre 10 e sotto 0, e la fisica continua a rispondere', () => {
  const max = totalStats({ weight: 0, speed: 10, accel: 10, drift: 0, driver: 'nonna', kart: 'razzo' });
  assert.equal(max.speed, 15);
  assert.equal(totalStats({ ...EVEN, weight: 0, driver: 'fantasma', kart: 'nuvola' }).weight, -7);
  // stessa build, un punto in più per volta su tutto l'intervallo: ogni punto conta, sempre nello stesso verso
  const kart = (id) => ({ driver: 'pilota', kart: id });
  const nuvola = buildParams({ ...EVEN, ...kart('nuvola') }), base = buildParams(EVEN), vasca = buildParams({ ...EVEN, ...kart('vasca') });
  assert.ok(nuvola.mass < base.mass && nuvola.tau < base.tau && vasca.mass > base.mass && vasca.vmax < base.vmax);
  const top = (driver, id, stat) => buildParams({ weight: 0, speed: 0, accel: 0, drift: 0, [stat]: 10, driver, kart: id });
  const plainTop = (stat) => top('pilota', 'basico', stat);
  assert.ok(top('nonna', 'razzo', 'speed').vmax > plainTop('speed').vmax + 0.1);
  assert.ok(top('rana', 'nuvola', 'accel').tau < plainTop('accel').tau - 0.1);
  assert.ok(top('polpo', 'ciabatta', 'drift').boostPower > plainTop('drift').boostPower + 0.03);
  assert.ok(top('robot', 'vasca', 'weight').mass > plainTop('weight').mass + 0.1);
  for (const d of DRIVERS) for (const k of KARTS) for (const s of STAT_KEYS) for (const v of [0, 10]) {
    const b = { weight: 0, speed: 0, accel: 0, drift: 0, [s]: v, driver: d.id, kart: k.id };
    const p = buildParams(b), look = buildLook(b);
    assert.ok(p.mass > 0.25 && p.mass < 2.3 && p.tau > 0.4 && p.tau < 2.6 && p.vmax > 31 && p.vmax < 34 && p.chargeTime > 0.7 && p.boostPower > 0.6, `${d.id} ${k.id} ${s} ${v}: ${JSON.stringify(p)}`);
    assert.ok(p.offroadKeep < 0.71, 'le scorciatoie non devono convenire da sole');
    assert.ok(look.size > 0.75 && look.size < 1.25 && look.noseWidth > 0.4, `${d.id} ${k.id}: ${JSON.stringify(look)}`);
  }
});

test('CPU: ognuna ha pilota, kart e 20 punti validi', () => {
  const rng = makeRng(4);
  const all = Array.from({ length: 300 }, () => rivalBuild(rng));
  for (const b of all) { assert.deepEqual(sanitizeBuild(b), b); assert.equal(pointsUsed(b), STAT_POINTS); }
  assert.equal(new Set(all.map((b) => b.driver)).size, DRIVERS.length);
  assert.equal(new Set(all.map((b) => b.kart)).size, KARTS.length);
});

test('le statistiche cambiano fisica e aspetto nel verso giusto', () => {
  const lo = { weight: 0, speed: 0, accel: 0, drift: 0 }, hi = { weight: 10, speed: 10, accel: 10, drift: 10 };
  const a = buildParams(lo), b = buildParams(hi);
  assert.ok(b.mass > a.mass && b.offroadKeep < a.offroadKeep && b.vmax > a.vmax && b.tau < a.tau && b.chargeTime < a.chargeTime && b.boostPower > a.boostPower);
  const only = (k) => buildLook({ ...lo, [k]: 10 });
  const base = buildLook(lo);
  assert.ok(only('weight').size > base.size);
  assert.ok(only('speed').noseWidth < base.noseWidth);
  assert.ok(only('accel').rearWheel < base.rearWheel);
  assert.equal(base.frontWheel, base.rearWheel);
  assert.ok(only('drift').rearWheel > base.rearWheel && only('drift').frontWheel < base.frontWheel);
});

test('gara intera: tutti arrivano, stesso seme stesso risultato', () => {
  const a = runRace(Array(8).fill(EVEN), { seed: 12 });
  const b = runRace(Array(8).fill(EVEN), { seed: 12 });
  assert.equal(a.finished, 8);
  assert.deepEqual(a.order.map((k) => k.finish), b.order.map((k) => k.finish));
  assert.ok(a.order[0].finish > 75 && a.order[7].finish < 130);
});

test('100 gare: nessuno resta incastrato o esce dal mondo', () => {
  const rng = makeRng(3);
  const one = (list) => list[Math.floor(rng() * list.length)].id;
  const any = () => sanitizeBuild({ weight: rng() * 11, speed: rng() * 11, accel: rng() * 11, drift: 20, driver: one(DRIVERS), kart: one(KARTS) });
  for (let s = 1; s <= 100; s++) {
    const race = runRace(Array.from({ length: 8 }, any), { seed: s, skill: s % 2 ? 0.3 : 0.9, onStep: (r) => {
      for (const k of r.karts) if (!(track.wallDist(k.x, k.z) < 0.5)) assert.fail(`kart fuori dal muro, seme ${s}`);
    } });
    assert.equal(race.finished, 8, `seme ${s}`);
  }
});

test('il modello del kart rispetta le specifiche', () => {
  assert.deepEqual(checkKart('assets/kart-basico.glb').problems, []);
  assert.deepEqual(checkCollection().problems, []);
});

test('ogni circuito si costruisce e si corre: nessuno resta fuori dal mondo', () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    const totalDist = t.length * (def.laps ?? 3);
    assert.ok(totalDist > 1200 && totalDist < 9000, `${def.id}: distanza gara ${Math.round(totalDist)} m`); // il Bagno ne fa 2 da 2,8 km
    for (let seed = 1; seed <= 3; seed++) {
      const rng = makeRng(seed * 31 + 7);
      const karts = Array.from({ length: 8 }, () => createKart(0, EVEN, { ai: createAi(rng, 0.8) }));
      const race = createRace({ track: t, karts, seed, countdown: 0 });
      while (race.finished < karts.length && race.time < 400) {
        stepRace(race);
        race.events.length = 0;
        for (const k of karts) {
          if (k.air || k.void || k.flight || t.inGap(k.x, k.z)) continue; // sull'anello del giro della morte la strada non è quella in pianta
          assert.ok(t.wallDist(k.x, k.z, k.cut) < 1, `${def.id}: kart fuori dal muro, seme ${seed}`);
        }
      }
      assert.equal(race.finished, karts.length, `${def.id}: non arrivano tutti, seme ${seed}`);
    }
  }
});

test("acrobazia sulla salitina iniziale di Grand'8: anticipo o cresta danno il mini turbo all'atterraggio", () => {
  const eight = buildTrack(EIGHT);
  for (const startS of [26, 35]) {
    const k = moving();
    const race = createRace({ track: eight, karts: [k], seed: 1, countdown: 0 });
    race.boxes.length = 0;
    const p = eight.at(startS, 0);
    Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: startS, prog: startS, v: 30, idx: -1 });
    assert.ok(canCueTrick(k, eight), `s=${startS} deve mostrare il cue`);
    assert.ok(requestTrick(k));
    let sawAirTrick = false;
    let boostAtLand = null;
    const ev = run(race, 1.8, () => {
      if (k.tricking) sawAirTrick = true;
      if (!boostAtLand && k.stats.tricks === 1) boostAtLand = { t: k.boostT, mul: k.boostMul, safe: k.boostSafe };
    });
    assert.ok(sawAirTrick, `s=${startS}: deve entrare in acrobazia`);
    assert.ok(ev.some((e) => e.type === 'trick' && e.kart === k.id));
    assert.ok(ev.some((e) => e.type === 'trickBoost' && e.kart === k.id));
    assert.equal(k.stats.tricks, 1);
    assert.ok(!k.tricking && !k.air);
    assert.ok(boostAtLand && boostAtLand.t >= TRICK.boost.t - TICK && boostAtLand.mul === TRICK.boost.mul);
  }
});

test("acrobazia sulla rampa della scorciatoia di Grand'8: anticipata o in volo dà turbo safe", () => {
  const eight = buildTrack(EIGHT);
  const ramp = eight.ramps[0];
  const a = Math.atan2(ramp.b.x - ramp.a.x, ramp.b.z - ramp.a.z);
  for (const mode of ['buffer', 'air']) {
    const k = moving();
    const race = createRace({ track: eight, karts: [k], seed: 2, countdown: 0 });
    race.boxes.length = 0;
    const x = ramp.a.x - Math.sin(a) * 5;
    const z = ramp.a.z - Math.cos(a) * 5;
    const loc = eight.locate(x, z);
    Object.assign(k, { x, z, gy: eight.heightAt(loc.s), h: a, mh: a, s: loc.s, prog: loc.s, v: 30, idx: loc.i });
    assert.ok(canCueTrick(k, eight), 'avvicinandosi alla rampa il pulsante si illumina');
    if (mode === 'buffer') assert.ok(requestTrick(k));
    let triggeredAir = false;
    let boostAtLand = null;
    const ev = run(race, 1.5, () => {
      if (mode === 'air' && !triggeredAir && k.air) {
        assert.ok(canCueTrick(k, eight));
        assert.ok(requestTrick(k));
        triggeredAir = true;
      }
      if (!boostAtLand && k.stats.tricks === 1) boostAtLand = { t: k.boostT, mul: k.boostMul, safe: k.boostSafe };
    });
    assert.ok(ev.some((e) => e.type === 'trick'));
    assert.ok(ev.some((e) => e.type === 'trickBoost'));
    assert.equal(k.stats.tricks, 1);
    assert.ok(boostAtLand && boostAtLand.t >= TRICK.boost.t - TICK && boostAtLand.safe, 'il turbo della rampa deve valere anche sullo sterrato');
  }
});

test('acrobazia: nulla su rettilineo piatto, contromano o se colpito in volo', () => {
  const eight = buildTrack(EIGHT);
  const flatK = moving();
  const flatRace = createRace({ track: eight, karts: [flatK], seed: 3, countdown: 0 });
  const fp = eight.at(120, 0);
  Object.assign(flatK, { x: fp.x, z: fp.z, gy: fp.y, h: fp.a, mh: fp.a, s: 120, prog: 120, v: 30, idx: -1 });
  assert.ok(!canCueTrick(flatK, eight));
  requestTrick(flatK);
  const flatEv = run(flatRace, 0.7);
  assert.equal(flatEv.filter((e) => e.type === 'trick').length, 0);
  assert.equal(flatK.boostT, 0);
  assert.ok(!flatK.air);

  // contromano sulla salita
  const revK = moving();
  const revRace = createRace({ track: eight, karts: [revK], seed: 4, countdown: 0 });
  const cp = eight.at(35, 0);
  Object.assign(revK, { x: cp.x, z: cp.z, gy: cp.y, h: cp.a + Math.PI, mh: cp.a + Math.PI, s: 35, prog: 35, v: 24, idx: -1 });
  assert.ok(!canCueTrick(revK, eight));
  requestTrick(revK);
  const revEv = run(revRace, 0.7);
  assert.equal(revEv.filter((e) => e.type === 'trick').length, 0);

  // colpito a mezz'aria: annulla l'acrobazia e non dà turbo all'atterraggio
  const hitK = moving();
  const hitRace = createRace({ track: eight, karts: [hitK], seed: 5, countdown: 0 });
  Object.assign(hitK, { x: cp.x, z: cp.z, gy: cp.y, h: cp.a, mh: cp.a, s: 35, prog: 35, v: 30, idx: -1 });
  requestTrick(hitK);
  let struck = false;
  const hitEv = run(hitRace, 1.6, () => {
    if (!struck && hitK.tricking) {
      hitKart(hitK, hitRace.emit);
      struck = true;
    }
  });
  assert.ok(struck);
  assert.equal(hitEv.filter((e) => e.type === 'trickBoost').length, 0);
  assert.equal(hitK.stats.tricks, 0);
  assert.equal(hitK.boostT, 0);
});

test('Picco di La Thuile: partenza in discesa già inclinata', () => {
  const peak = buildTrack(PEAK);
  const karts = Array.from({ length: 8 }, () => createKart(0, EVEN));
  createRace({ track: peak, karts, seed: 1, countdown: 3 });
  for (const k of karts) {
    assert.ok(k.slope < -0.15, `pendenza griglia troppo piatta: ${k.slope.toFixed(3)}`);
    assert.ok(Math.abs(k.roadSlope - k.slope) < 0.01);
  }
});

test('Picco di La Thuile: quota continua senza ritardo né teletrasporti sui tornanti ripidi', () => {
  const peak = buildTrack(PEAK);
  // guida su entrambi i bordi (interno ed esterno) nel tornante in discesa s=515..595
  for (const lat of [-7, 7]) {
    const k = moving();
    const race = createRace({ track: peak, karts: [k], seed: 2, countdown: 0 });
    const p = peak.at(515, lat);
    Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: 515, prog: 515, v: 32, idx: Math.floor(515 / peak.ds) });
    let prevY = k.gy;
    let maxErr = 0;
    let maxJump = 0;
    for (let step = 0; step < 90; step++) {
      const target = peak.at(k.s + 10, lat);
      const al = Math.atan2(target.x - k.x, target.z - k.z) - k.mh;
      const w = Math.atan2(Math.sin(al), Math.cos(al));
      k.dir = Math.abs(w) > 0.08 ? Math.sign(w) : 0;
      k.driftCmd = false;
      stepRace(race);
      race.events.length = 0;
      if (!k.air && !k.flight) {
        const trueY = peak.heightAt(k.s);
        maxErr = Math.max(maxErr, Math.abs(k.gy - trueY));
        maxJump = Math.max(maxJump, Math.abs(k.gy - prevY));
      }
      prevY = k.gy;
    }
    assert.ok(maxErr < 0.25, `lat=${lat}: errore quota ${maxErr.toFixed(3)} m`);
    assert.ok(maxJump < 1.5, `lat=${lat}: salto verticale ${maxJump.toFixed(3)} m`);
  }
});

test('Picco di La Thuile: velocità 3D reale su rampa turbo SC2 e in discesa ripida', () => {
  const peak = buildTrack(PEAK);
  const prevCut = globalThis.kartCut;
  try {
    globalThis.kartCut = true;
    const k = createKart(0, EVEN);
    const race = createRace({ track: peak, karts: [k], seed: 1, countdown: 0, laps: 1 });
    let enteredCut = false;
    let exitedCut = false;
    let maxScErr = 0;
    let maxSc3d = 0;
    let maxDown3d = 0;
    for (let step = 0; step < 60 * 50 && race.finished < 1; step++) {
      const cmd = autoDrive(k, race);
      k.dir = typeof cmd === 'object' ? cmd.dir : cmd;
      k.driftCmd = typeof cmd === 'object' ? !!cmd.drift : false;
      const px = k.x, py = k.y + k.gy, pz = k.z;
      stepRace(race);
      race.events.length = 0;
      const v3d = Math.hypot(k.x - px, (k.y + k.gy) - py, k.z - pz) / TICK;
      if (k.cut >= 0) {
        enteredCut = true;
        maxScErr = Math.max(maxScErr, Math.abs(k.gy - peak.cutAt(k.cut).y));
        maxSc3d = Math.max(maxSc3d, v3d);
      } else if (enteredCut && !exitedCut && k.s > peak.cutTo - 20 && k.s < peak.cutTo + 40) {
        exitedCut = true;
      }
      if (!k.air && !k.flight && k.cut < 0 && k.s > peak.cutTo + 120 && k.s < peak.cutTo + 320 && k.boostT <= 0) {
        maxDown3d = Math.max(maxDown3d, v3d);
      }
    }
    assert.ok(enteredCut && exitedCut, 'deve imboccare e completare SC2 fino in vetta');
    assert.ok(maxScErr < 0.25, `errore quota su SC2 ${maxScErr.toFixed(3)} m`);
    assert.ok(maxSc3d < 80, `velocità 3D su SC2 troppo alta: ${maxSc3d.toFixed(1)} m/s`);
    assert.ok(maxDown3d < 66, `picco velocità 3D in discesa dopo SC2: ${maxDown3d.toFixed(1)} m/s`);

    // In discesa senza boost residuo (da s = cutTo + 120) la velocità 3D resta realistica
    const kd = moving();
    const rd = createRace({ track: peak, karts: [kd], seed: 2, countdown: 0 });
    const startDownS = Math.round(peak.cutTo + 120);
    const pd = peak.at(startDownS, 0);
    Object.assign(kd, { x: pd.x, z: pd.z, gy: pd.y, h: pd.a, mh: pd.a, s: startDownS, prog: startDownS, idx: Math.floor(startDownS / peak.ds) });
    let cleanDown3d = 0;
    for (let step = 0; step < 240; step++) {
      const target = peak.at(kd.s + 10, 0);
      const al = Math.atan2(target.x - kd.x, target.z - kd.z) - kd.mh;
      const w = Math.atan2(Math.sin(al), Math.cos(al));
      kd.dir = Math.abs(w) > 0.08 ? Math.sign(w) : 0;
      const px = kd.x, py = kd.y + kd.gy, pz = kd.z;
      stepRace(rd);
      rd.events.length = 0;
      if (!kd.air && !kd.flight) cleanDown3d = Math.max(cleanDown3d, Math.hypot(kd.x - px, (kd.y + kd.gy) - py, kd.z - pz) / TICK);
    }
    assert.ok(cleanDown3d < 46, `velocità 3D in discesa pulita troppo alta: ${cleanDown3d.toFixed(1)} m/s`);
  } finally {
    globalThis.kartCut = prevCut;
  }
});

test('Picco di La Thuile: rampa J2 in discesa e salto con molle su SC2', () => {
  const peak = buildTrack(PEAK);
  const k = moving();
  const race = createRace({ track: peak, karts: [k], seed: 1, countdown: 0 });
  const rampS = peak.locate(peak.ramps[0].a.x, peak.ramps[0].a.z).s;
  const padS = peak.pads[0].s;
  const startS = rampS - 12;
  const p = peak.at(startS, -1.0);
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: startS, prog: startS, v: 32.5, idx: Math.floor(startS / peak.ds) });
  let maxY = 0;
  let clearedB1 = false;
  for (let step = 0; step < 120; step++) {
    stepRace(race);
    race.events.length = 0;
    maxY = Math.max(maxY, k.y);
    if (k.air && Math.abs(k.s - padS) < 4 && k.y > 0.5) clearedB1 = true;
  }
  assert.ok(maxY < 5, `salto J2 troppo alto: ${maxY.toFixed(2)} m`);
  assert.ok(clearedB1, 'J2 deve scavalcare il pannello B1');
  assert.ok(!k.air, 'deve atterrare prima di uscire di pista');

  const ks = moving();
  const rs = createRace({ track: peak, karts: [ks], seed: 1, countdown: 0 });
  const ps = peak.cutAt(0.45);
  Object.assign(ks, {
    x: ps.x, z: ps.z, gy: ps.y, h: ps.a, mh: ps.a,
    s: peak.cutFrom + 0.45 * (peak.cutTo - peak.cutFrom), cut: 0.45, prog: 200, v: 45, roadA: ps.a, roadSlope: 0.7,
  });
  jump(ks, () => {});
  const ev = run(rs, 2);
  assert.equal(ev.filter((e) => e.type === 'fall').length, 0);
  assert.ok(!ks.void);
});

test('Picco di La Thuile: curve e dislivelli umani e fluidi', () => {
  const peak = buildTrack(PEAK);
  for (let i = 0; i < peak.n; i++) {
    const s = i * peak.ds;
    if (peak.inCannon(s)) continue;
    assert.ok(Math.abs(peak.pts[i].k) <= 1 / 19, `curva troppo stretta a s=${s.toFixed(0)}: R=${(1 / Math.abs(peak.pts[i].k)).toFixed(1)}m`);
    const dFrom = peak.wrapS(s - peak.cannon.to);
    const dTo = peak.wrapS(peak.cannon.from - s);
    if (dFrom > 10 && dTo > 10) {
      const slopeDeg = (peak.roadFrame(s).slope * 180) / Math.PI;
      assert.ok(slopeDeg >= -22 && slopeDeg <= 14, `pendenza eccessiva a s=${s.toFixed(0)}: ${slopeDeg.toFixed(1)}°`);
      const dSlope = (Math.abs(peak.roadFrame(s + 6).slope - peak.roadFrame(s - 6).slope) * 180) / Math.PI;
      assert.ok(dSlope <= 10, `cambio pendenza brusco a s=${s.toFixed(0)}: ${dSlope.toFixed(1)}° in 12m`);
    }
  }
  let maxScSlope = 0;
  for (let i = 0; i < peak.cut.pts.length - 1; i++) {
    const a = peak.cut.pts[i], b = peak.cut.pts[i + 1];
    maxScSlope = Math.max(maxScSlope, (Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)) * 180) / Math.PI);
  }
  assert.ok(maxScSlope <= 48, `rampa SC2 troppo ripida: ${maxScSlope.toFixed(1)}°`);
  assert.ok(Math.abs(peak.cutAt(0).y - peak.heightAt(peak.cutFrom)) < 0.5, 'giunzione imbocco SC2');
  assert.ok(Math.abs(peak.cutAt(1).y - peak.heightAt(peak.cutTo)) < 0.5, 'giunzione uscita SC2');
  assert.ok(peak.overpass.every((o) => o.gap >= 12), 'luce verticale ponte insufficiente');

  // SC1: sfondare il guardrail fragile del ponte con il nitro fa atterrare puliti sulla pista di sotto
  const k = moving();
  const race = createRace({ track: peak, karts: [k], seed: 1, countdown: 0 });
  const d = peak.drop;
  const p = peak.at(d.from - 20, d.side * 5);
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: d.from - 20, prog: d.from - 20, v: 35, idx: Math.floor((d.from - 20) / peak.ds) });
  boost(k, 2.0, 1.42, true);
  let smashed = false, landed = false;
  for (let step = 0; step < 240; step++) {
    const aim = smashed ? peak.at(k.s + 14, 0) : peak.at(d.from + (d.to - d.from) * 0.5, d.side * (peak.road + 4));
    const al = wrapAngle(Math.atan2(aim.x - k.x, aim.z - k.z) - k.mh);
    k.dir = Math.abs(al) > 0.08 ? Math.sign(-al) : 0;
    stepRace(race);
    for (const e of race.events) {
      if (e.type === 'smash') smashed = true;
      if (e.type === 'landing' && e.kind === 'drop') landed = true;
    }
    race.events.length = 0;
  }
  assert.ok(smashed && landed, 'SC1 deve sfondare il guardrail fragile e atterrare di sotto');
});

test('Circuito Lungolargo: pista aperta a giro unico in 3 sezioni, lunga e larga', () => {
  const t = buildTrack(LUNGOLARGO);
  assert.equal(t.open, true);
  assert.equal(t.noWalls, true);
  assert.equal(t.road, 20);
  assert.ok(t.length > 3800 && t.length < 4300, `lunghezza ${t.length.toFixed(0)} m`);

  const rng = makeRng(11);
  const karts = Array.from({ length: 8 }, () => createKart(0, EVEN, { ai: createAi(rng, 0.8) }));
  const race = createRace({ track: t, karts, seed: 11, countdown: 0 });
  assert.equal(race.laps, 1);
  assert.equal(race.sections, 3);

  const sections = new Set();
  while (race.finished < karts.length && race.time < 220) {
    stepRace(race);
    for (const e of race.events) if (e.type === 'section') sections.add(e.section);
    race.events.length = 0;
  }
  assert.equal(race.finished, 8);
  assert.ok(sections.has(2) && sections.has(3), 'deve emettere i cambi di sezione 2 e 3');
  const winT = race.order[0].finish;
  assert.ok(winT > 100 && winT < 150, `durata vincitore ${winT.toFixed(1)} s`);
});

test('Circuito Lungolargo: rampa J3 supera il gap senza trick, con trick e da rimpiccioliti', () => {
  const t = buildTrack(LUNGOLARGO);
  const gap = t.jumpGaps[0];
  for (const mode of ['plain', 'trick', 'shrunk']) {
    const k = createKart(0, EVEN);
    const race = createRace({ track: t, karts: [k], seed: 1, countdown: 0 });
    race.boxes.length = 0;
    const startS = gap.from - 30;
    const p = t.at(startS, mode === 'plain' ? -12 : 8);
    Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: startS, prog: startS, v: mode === 'shrunk' ? 22 : 31, idx: -1 });
    if (mode === 'shrunk') { k.shrink = 4; k.shrinkMax = 4; }
    let didTrick = false;
    let fell = false;
    let minAirVyAfterTrick = Infinity;
    for (let step = 0; step < 180; step++) {
      if (mode === 'trick' && k.air && !didTrick) {
        requestTrick(k);
        didTrick = true;
      }
      const vyBefore = k.vy;
      stepRace(race);
      if (mode === 'trick' && k.tricking && k.vy < vyBefore - 1) minAirVyAfterTrick = k.vy;
      for (const e of race.events) if (e.type === 'fall') fell = true;
      race.events.length = 0;
    }
    assert.equal(fell, false, `${mode}: non deve cadere nel vuoto su J3`);
    assert.ok(k.s > gap.to + 8, `${mode}: deve atterrare oltre il gap (s=${k.s.toFixed(1)}, gap.to=${gap.to.toFixed(1)})`);
    if (mode === 'trick') {
      assert.equal(k.stats.tricks, 1, 'trick in volo su J3 completato');
      assert.equal(minAirVyAfterTrick, Infinity, 'trick su J3 non deve tagliare vy');
    }
  }
});

test('Circuito Lungolargo: senza barriere si cade nello spazio e si fa respawn in pista', () => {
  const t = buildTrack(LUNGOLARGO);
  const k = moving();
  const race = createRace({ track: t, karts: [k], seed: 1, countdown: 0 });
  const p = t.at(500, 18);
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a - 0.65, mh: p.a - 0.65, s: 500, prog: 500, v: 32, idx: -1 });
  const ev = run(race, 5.0);
  const fell = ev.some((e) => e.type === 'fall');
  const respawned = ev.some((e) => e.type === 'respawn');
  assert.ok(fell && respawned, 'uscendo dal bordo aperto si cade e si fa respawn');
  assert.ok(Math.abs(k.lat) < t.road, `dopo respawn torna in pista (lat=${k.lat.toFixed(1)})`);
});

test('Circuito Lungolargo: rampa J2 lancia sulla scorciatoia SC1', () => {
  const t = buildTrack(LUNGOLARGO);
  const r = t.shortcutRamp;
  assert.ok(r, 'shortcutRamp presente');
  const k = moving();
  const race = createRace({ track: t, karts: [k], seed: 2, countdown: 0 });
  race.boxes.length = 0;
  const dx = r.b.x - r.a.x, dz = r.b.z - r.a.z;
  const len = Math.hypot(dx, dz);
  const a = Math.atan2(dx, dz);
  const sx = r.a.x - (dx / len) * 14, sz = r.a.z - (dz / len) * 14;
  Object.assign(k, { x: sx, z: sz, gy: r.a.y, h: a, mh: a, s: r.s - 14, prog: r.s - 14, v: 31, idx: -1 });
  let enteredCut = false;
  let exitedCut = false;
  for (let step = 0; step < 60 * 25; step++) {
    if (k.cut >= 0) {
      enteredCut = true;
      const ahead = t.cutAt(Math.min(1, k.cut + 0.08));
      const al = wrapAngle(Math.atan2(ahead.x - k.x, ahead.z - k.z) - k.mh);
      k.dir = Math.abs(al) > 0.06 ? Math.sign(-al) : 0;
    } else if (enteredCut) {
      exitedCut = true;
      break;
    }
    stepRace(race);
    for (const e of race.events) assert.notEqual(e.type, 'fall', 'non deve cadere durante J2 -> SC1');
    race.events.length = 0;
  }
  assert.ok(enteredCut && exitedCut, 'deve atterrare su SC1 da J2 e rientrare sulla pista principale');
  assert.ok(t.cutTo - t.cutFrom > t.cut.length + 25, 'SC1 deve far risparmiare strada');
});

test('Circuito Lungolargo: pista densa con pannelli boost (incluso B13 potente), rampe, ostacoli e Thwomp E1', () => {
  const t = buildTrack(LUNGOLARGO);
  assert.ok(t.pads.length >= 40, `pads=${t.pads.length}`);
  assert.ok(t.ramps.length >= 12, `ramps=${t.ramps.length}`);
  assert.ok(t.obstacles.length >= 25, `obstacles=${t.obstacles.length}`);
  assert.ok(t.enemies.length >= 12, `enemies=${t.enemies.length}`);
  const thwomps = t.enemies.filter((e) => e.kind === 'thwomp');
  const patrols = t.enemies.filter((e) => e.kind === 'patrol');
  assert.ok(thwomps.length >= 6, `thwomps=${thwomps.length}`);
  assert.ok(patrols.length >= 6, `patrols=${patrols.length}`);
  assert.equal(t.enemies.filter((e) => e.kind === 'piranha').length, 0);

  // pannello B13 potente da 2s
  const strongPad = t.pads.find((p) => p.strong);
  assert.ok(strongPad && strongPad.t >= 2 && strongPad.mul >= 1.45);
  const kp = moving();
  const rp = createRace({ track: t, karts: [kp], seed: 1, countdown: 0 });
  const pp = t.at(strongPad.s - 8, strongPad.lat);
  Object.assign(kp, { x: pp.x, z: pp.z, gy: pp.y, h: pp.a, mh: pp.a, s: strongPad.s - 8, prog: strongPad.s - 8, v: 28, idx: -1 });
  const padEv = run(rp, 0.6);
  assert.ok(padEv.some((e) => e.type === 'pad'));
  assert.ok(kp.boostT > 1.5 && kp.boostMul >= 1.45);

  // ostacolo O1: testacoda normale, distrutto con energy drink o laser verde
  const o1 = t.obstacles[0];
  const ko = moving();
  const ro = createRace({ track: t, karts: [ko], seed: 1, countdown: 0 });
  const po = t.at(o1.s - 10, o1.lat);
  Object.assign(ko, { x: po.x, z: po.z, gy: po.y, h: po.a, mh: po.a, s: o1.s - 10, prog: o1.s - 10, v: 30, idx: -1 });
  run(ro, 0.8);
  assert.equal(ko.stats.hits, 1, 'urto contro ostacolo causa testacoda');

  const ke = moving();
  const re = createRace({ track: t, karts: [ke], seed: 1, countdown: 0 });
  Object.assign(ke, { x: po.x, z: po.z, gy: po.y, h: po.a, mh: po.a, s: o1.s - 10, prog: o1.s - 10, v: 30, idx: -1 });
  give(re, ke, 'energy');
  const smashEv = run(re, 0.8);
  assert.equal(ke.stats.hits, 0, 'con energy drink non subisce testacoda');
  assert.ok(smashEv.some((e) => e.type === 'smashObstacle'), 'energy drink distrugge ostacolo');
  assert.ok(re.obstacles[0].broken > 0);

  const kl = moving();
  const rl = createRace({ track: t, karts: [kl], seed: 1, countdown: 0 });
  const pl = t.at(o1.s - 20, o1.lat);
  Object.assign(kl, { x: pl.x, z: pl.z, gy: pl.y, h: pl.a, mh: pl.a, s: o1.s - 20, prog: o1.s - 20, v: 0, idx: -1 });
  give(rl, kl, 'green');
  const laserEv = run(rl, 0.8);
  assert.ok(laserEv.some((e) => e.type === 'smashObstacle'), 'laser verde distrugge ostacolo');

  // nemico E1 (Thwomp a metà pista): sospeso si passa sotto, poi si schianta e risale; E2-E3 pattugliano
  const kUnder = moving();
  const rn = createRace({ track: t, karts: [kUnder], seed: 1, countdown: 0 });
  const e1 = rn.enemies[0];
  assert.equal(e1.kind, 'thwomp');
  assert.ok(e1.dropY > 5, `Thwomp parte sospeso (dropY=${e1.dropY.toFixed(2)})`);
  const e2Start = { x: rn.enemies[1].x, z: rn.enemies[1].z };
  const e3Start = { x: rn.enemies[2].x, z: rn.enemies[2].z };
  const pu = t.at(e1.s - 15, e1.lat);
  Object.assign(kUnder, { x: pu.x, z: pu.z, gy: pu.y, h: pu.a, mh: pu.a, s: e1.s - 15, prog: e1.s - 15, v: 34, idx: -1 });
  run(rn, 0.9);
  assert.equal(kUnder.stats.hits, 0, 'passando sotto al Thwomp sospeso non si viene colpiti');

  // un kart fermo vicino fa scattare warn -> slam (thwompSlam) e colpisce chi lo tocca a terra
  const kTrig = moving();
  const rt = createRace({ track: t, karts: [kTrig], seed: 1, countdown: 0 });
  const te1 = rt.enemies[0];
  const pt = t.at(te1.s - 14, te1.lat);
  Object.assign(kTrig, { x: pt.x, z: pt.z, gy: pt.y, h: pt.a, mh: pt.a, s: te1.s - 14, prog: te1.s - 14, v: 0, idx: -1 });
  let sawSlam = false;
  let minDrop = Infinity;
  let sawRise = false;
  for (let i = 0; i < 240; i++) {
    stepRace(rt);
    minDrop = Math.min(minDrop, te1.dropY);
    for (const e of rt.events) if (e.type === 'thwompSlam' && e.id === te1.id) sawSlam = true;
    rt.events.length = 0;
    if (sawSlam && te1.phase === 'hover' && te1.dropY > 5) { sawRise = true; break; }
  }
  assert.ok(sawSlam && minDrop === 0, 'Thwomp deve abbattersi fino a terra emettendo thwompSlam');
  assert.ok(sawRise, 'Thwomp dopo la pausa deve risalire in sospensione');

  // collisione a terra provoca testacoda; con energy drink lo stordisce e lo fa risalire
  const kHit = moving();
  const rh = createRace({ track: t, karts: [kHit], seed: 1, countdown: 0 });
  rh.boxes.length = 0;
  const he1 = rh.enemies[0];
  const ph = t.at(he1.s - 12, he1.lat);
  Object.assign(kHit, { x: ph.x, z: ph.z, gy: ph.y, h: ph.a, mh: ph.a, s: he1.s - 12, prog: he1.s - 12, v: 0, idx: -1 });
  while (he1.phase !== 'rest') { kHit.v = 0; stepRace(rh); rh.events.length = 0; }
  const phCrash = t.at(he1.s - 8, he1.lat);
  Object.assign(kHit, { x: phCrash.x, z: phCrash.z, gy: phCrash.y, h: phCrash.a, mh: phCrash.a, s: he1.s - 8, prog: he1.s - 8, v: 26, idx: -1 });
  run(rh, 0.6);
  assert.equal(kHit.stats.hits, 1, 'urto contro Thwomp a terra causa testacoda');

  const kPow = moving();
  const rpow = createRace({ track: t, karts: [kPow], seed: 1, countdown: 0 });
  rpow.boxes.length = 0;
  const pe1 = rpow.enemies[0];
  const ppow = t.at(pe1.s - 12, pe1.lat);
  Object.assign(kPow, { x: ppow.x, z: ppow.z, gy: ppow.y, h: ppow.a, mh: ppow.a, s: pe1.s - 12, prog: pe1.s - 12, v: 0, idx: -1 });
  while (pe1.phase !== 'rest') { kPow.v = 0; stepRace(rpow); rpow.events.length = 0; }
  Object.assign(kPow, { x: phCrash.x, z: phCrash.z, gy: phCrash.y, h: phCrash.a, mh: phCrash.a, s: pe1.s - 8, prog: pe1.s - 8, v: 28, idx: -1 });
  give(rpow, kPow, 'energy');
  const powEv = run(rpow, 0.6);
  assert.equal(kPow.stats.hits, 0, 'con energy drink non subisce testacoda dal Thwomp');
  assert.ok(powEv.some((e) => e.type === 'hitEnemy' && e.id === pe1.id));
  assert.ok(pe1.stun > 0 && pe1.dropY > 5, 'Thwomp stordito si solleva in sicurezza');

  const dE2 = Math.hypot(rn.enemies[1].x - e2Start.x, rn.enemies[1].z - e2Start.z);
  const dE3 = Math.hypot(rn.enemies[2].x - e3Start.x, rn.enemies[2].z - e3Start.z);
  assert.ok(dE2 > dE3 && dE3 > 2, `E2 deve pattugliare più veloce di E3 (${dE2.toFixed(1)} vs ${dE3.toFixed(1)})`);
});

test('prova a tempo: niente cubi strumento, si parte con tre scatti e non se ne raccolgono altri', () => {
  // la gara normale resta com'era: i cubi ci sono e si parte a mani vuote
  const normal = createRace({ track, karts: [createKart(0, EVEN)], seed: 1, countdown: 0 });
  assert.equal(normal.trial, false);
  assert.ok(normal.boxes.length > 0);
  assert.equal(normal.karts[0].item, null);

  const k = createKart(0, EVEN, { isPlayer: true });
  const race = createRace({ track, karts: [k], seed: 1, countdown: 0, trial: true });
  assert.equal(race.trial, true);
  assert.equal(race.boxes.length, 0, 'nessun cubo in pista');
  assert.deepEqual(k.item, { type: 'nitro', count: 3 });
  assert.notEqual(k.item, ITEM.trialStart, 'ogni kart ha la sua copia');

  // ogni scatto è un vero nitro, e dopo il terzo la mano è vuota
  for (let left = 3; left > 0; left--) {
    assert.equal(k.item.count, left);
    assert.ok(useItem(race, k));
    assert.ok(k.boostT > 0, 'il nitro accende il turbo');
    run(race, ITEM.nitro.t + 0.2);
  }
  assert.equal(k.item, null);
  assert.equal(ITEM.trialStart.count, 3, 'la configurazione non si consuma');
  assert.ok(!useItem(race, k));

  // passare dove di solito c'è un cubo non dà niente
  const spot = track.boxes[0];
  Object.assign(k, { x: spot.x, z: spot.z, gy: spot.y ?? 0, idx: -1 });
  const ev = run(race, 0.5);
  assert.ok(!ev.some((e) => e.type === 'box' || e.type === 'got'));
  assert.equal(k.item, null);
  assert.equal(k.roulette, 0);

  // lo scatto vale per ogni kart in gara
  const pair = [createKart(0, EVEN), createKart(0, EVEN)];
  createRace({ track, karts: pair, seed: 1, countdown: 0, trial: true });
  for (const p of pair) assert.deepEqual(p.item, { type: 'nitro', count: 3 });
});

test('prova a tempo: a ogni giro si registra il tempo di passaggio, l\'ultimo è il traguardo', () => {
  const k = createKart(0, EVEN, { isPlayer: true });
  const race = createRace({ track, karts: [k], seed: 1, countdown: 0, trial: true, laps: 2 });
  for (let step = 0; step < 60 * 120 && !k.finish; step++) {
    const cmd = autoDrive(k, race);
    k.dir = typeof cmd === 'object' ? cmd.dir : cmd;
    k.driftCmd = typeof cmd === 'object' ? !!cmd.drift : false;
    stepRace(race);
    race.events.length = 0;
  }
  assert.ok(k.finish > 0, 'il kart arriva al traguardo');
  assert.equal(k.splits.length, 2, 'un tempo per giro');
  assert.ok(k.splits[0] > 5 && k.splits[0] < k.splits[1], 'tempi crescenti');
  assert.equal(k.splits[1], k.finish);
});

test('Circuito Reale: 3 giri, geometria ibrida e luce del ponte', () => {
  const t = buildTrack(ROYAL);
  assert.equal(t.open, false);
  assert.equal(t.hasVoid, true);
  assert.ok(t.length > 1400 && t.length < 1520, `lunghezza ${t.length.toFixed(0)} m`);

  // Verifica luce verticale del sovrappasso tra ponte (#4) e sottopasso (#31->#32)
  let minDist = Infinity, clear = 0;
  for (let i = 0; i < t.n; i++) {
    for (let j = i + 40; j < t.n; j++) {
      if (t.n - (j - i) < 40) continue;
      const d = Math.hypot(t.pts[i].x - t.pts[j].x, t.pts[i].z - t.pts[j].z);
      if (d < minDist) {
        minDist = d;
        clear = Math.abs(t.pts[j].y - t.pts[i].y);
      }
    }
  }
  assert.ok(minDist < 2.0, `incrocio non trovato (${minDist.toFixed(2)})`);
  assert.ok(clear >= 3.3 && clear <= 3.9, `luce verticale ${clear.toFixed(2)} m`);

  // Gara completa di 3 giri con 8 piloti CPU
  const rng = makeRng(21);
  const karts = Array.from({ length: 8 }, () => createKart(0, EVEN, { ai: createAi(rng, 0.8) }));
  const race = createRace({ track: t, karts, seed: 21, countdown: 0 });
  while (race.finished < karts.length && race.time < 220) {
    stepRace(race);
    race.events.length = 0;
  }
  assert.equal(race.finished, 8);
  assert.ok(race.order[0].finish > 95 && race.order[0].finish < 150, `tempo vincitore ${race.order[0].finish.toFixed(1)} s`);
});

test('Circuito Reale: salto J3 (e cubi mobili IB3 in volo) e salto J2 superano il crepaccio', () => {
  const t = buildTrack(ROYAL);
  const [gap1, gap2] = t.jumpGaps;

  // Rettilineo di allineamento prima della rampa J3 (almeno 30 m dritti e allineati allo stacco)
  const j3 = t.ramps.find((r) => r.launch && Math.abs(r.s - gap1.from) < 15);
  assert.ok(j3, 'rampa J3 trovata');
  const j3Start = j3.s - 4;
  for (let s = j3Start - 30; s <= j3Start; s += 2) {
    assert.ok(Math.abs(t.at(s).k) < 0.01, `curvatura eccessiva prima di J3 a s=${s.toFixed(1)}: k=${t.at(s).k.toFixed(4)}`);
  }
  assert.ok(Math.abs(wrapAngle(t.at(j3Start - 25).a - t.at(j3.s).a)) < 0.06, 'direzione all\'imbocco allineata con J3');

  // IB3 è sospeso sopra gap1 e oscilla lateralmente col tempo
  const ib3 = t.boxes.filter((b) => b.aerial);
  assert.equal(ib3.length, 5);
  assert.ok(ib3.every((b) => b.moving && b.y >= 3.5));

  for (const mode of ['plain', 'trick', 'shrunk']) {
    const k = createKart(0, EVEN);
    const race = createRace({ track: t, karts: [k], seed: 1, countdown: 0 });
    const startS = gap1.from - 7.5;
    const p = t.at(startS, 0);
    Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: startS, prog: startS, v: mode === 'shrunk' ? 22 : 31, idx: -1 });
    if (mode === 'shrunk') { k.shrink = 4; k.shrinkMax = 4; }
    let didTrick = false;
    let fell = false;
    let gotAirBox = false;
    let landedOnBridge = false;
    for (let step = 0; step < 90; step++) {
      if (mode === 'trick' && k.air && !didTrick) {
        requestTrick(k);
        didTrick = true;
      }
      stepRace(race);
      for (const e of race.events) {
        if (e.type === 'fall') fell = true;
        if (e.type === 'box' && e.y >= 3.5) gotAirBox = true;
      }
      race.events.length = 0;
      if (!k.air && !k.void && k.s > gap1.to + 2) landedOnBridge = true;
    }
    assert.equal(fell, false, `${mode}: non deve cadere nel crepaccio su J3`);
    assert.ok(landedOnBridge, `${mode}: deve atterrare sul ponte oltre gap1 (s=${k.s.toFixed(1)}, gap1.to=${gap1.to.toFixed(1)})`);
    if (mode === 'plain') {
      assert.ok(gotAirBox, 'deve raccogliere il cubo sospeso IB3 durante il salto');
      assert.notEqual(race.boxes[10].x, race.boxes[10].baseX, 'IB3 deve muoversi');
    }
  }

  // J2 supera gap2 dal ponte (y=5) giù nel giardino reale (y=0)
  const k2 = moving();
  const r2 = createRace({ track: t, karts: [k2], seed: 2, countdown: 0 });
  r2.boxes.length = 0;
  const s2 = gap2.from - 24;
  const p2 = t.at(s2, 0);
  Object.assign(k2, { x: p2.x, z: p2.z, gy: p2.y, h: p2.a, mh: p2.a, s: s2, prog: s2, v: 32, idx: -1 });
  const ev2 = run(r2, 2.5);
  assert.equal(ev2.some((e) => e.type === 'fall'), false, 'J2 non deve cadere nel vuoto');
  assert.ok(k2.s > gap2.to + 6 && k2.gy < 0.2, `deve atterrare nel giardino (s=${k2.s.toFixed(1)}, gy=${k2.gy.toFixed(2)})`);
});

test('Circuito Reale: scorciatoia N7 saltando sul ponte con le Molle (spring)', () => {
  const t = buildTrack(ROYAL);

  // Senza molle, passando sotto il ponte si resta sulla strada inferiore (y ~ 6 m)
  const kUnder = moving();
  const rUnder = createRace({ track: t, karts: [kUnder], seed: 1, countdown: 0 });
  rUnder.boxes.length = 0;
  const p0 = t.at(635, 0);
  Object.assign(kUnder, { x: p0.x, z: p0.z, gy: p0.y, h: p0.a, mh: p0.a, s: 635, prog: 635, v: 31, idx: -1 });
  run(rUnder, 1.4);
  assert.ok(kUnder.gy < 7.2, `senza molle resta sotto (gy=${kUnder.gy.toFixed(2)})`);
  assert.ok(kUnder.s < 705);

  // Metodo A: attivando le Molle poco prima del ponte (s ~ 620.5), il primo salto segue la strada
  // e il secondo balzo porta direttamente sopra il ponte (~9.5 m)
  const kA = moving();
  const rA = createRace({ track: t, karts: [kA], seed: 1, countdown: 0 });
  rA.boxes.length = 0;
  const pA = t.at(620.5, 0);
  Object.assign(kA, { x: pA.x, z: pA.z, gy: pA.y, h: pA.a, mh: pA.a, s: 620.5, prog: 620.5, v: 32, idx: -1 });
  give(rA, kA, 'spring');
  const evA = [];
  for (let step = 0; step < Math.round(2.6 / TICK); step++) {
    const aim = kA.s > 835 ? t.at(kA.s + 16, 0) : (kA.s > 640.5 ? t.at(868.5, 0) : t.at(kA.s + 16, 0));
    const al = wrapAngle(Math.atan2(aim.x - kA.x, aim.z - kA.z) - kA.mh);
    kA.dir = Math.abs(al) > 0.05 ? Math.sign(-al) : 0;
    stepRace(rA);
    evA.push(...rA.events);
    rA.events.length = 0;
  }
  assert.equal(evA.some((e) => e.type === 'fall'), false, 'Metodo A: non deve cadere nel vuoto');
  assert.ok(!kA.air && kA.gy > 8.8, `Metodo A: deve atterrare sul ponte superiore (gy=${kA.gy.toFixed(2)})`);
  assert.ok(kA.s > 845 && kA.prog > 845 && kA.lap === 1, `Metodo A: salta la spirale (s=${kA.s.toFixed(1)})`);

  // Metodo B: attivando le Molle sotto N7 (s ~ 640.5) e sterzando verso il ponte sopra
  const kSpring = moving();
  const rSpring = createRace({ track: t, karts: [kSpring], seed: 1, countdown: 0 });
  rSpring.boxes.length = 0;
  const ps = t.at(640.5, 0);
  Object.assign(kSpring, { x: ps.x, z: ps.z, gy: ps.y, h: ps.a, mh: ps.a, s: 640.5, prog: 640.5, v: 32, idx: -1 });
  give(rSpring, kSpring, 'spring');
  const ev = [];
  for (let step = 0; step < Math.round(2.5 / TICK); step++) {
    const aim = kSpring.s > 835 ? t.at(kSpring.s + 18, 0) : t.at(869.5, 0);
    const al = wrapAngle(Math.atan2(aim.x - kSpring.x, aim.z - kSpring.z) - kSpring.mh);
    kSpring.dir = Math.abs(al) > 0.05 ? Math.sign(-al) : 0;
    stepRace(rSpring);
    ev.push(...rSpring.events);
    rSpring.events.length = 0;
  }
  assert.equal(ev.some((e) => e.type === 'fall'), false, 'Metodo B: non deve cadere nel vuoto durante la scorciatoia N7');
  assert.ok(!kSpring.air && kSpring.gy > 8.8, `Metodo B: deve atterrare sul ponte superiore (gy=${kSpring.gy.toFixed(2)})`);
  assert.ok(kSpring.s > 845, `Metodo B: deve saltare la spirale avanzando sul ponte (s=${kSpring.s.toFixed(1)})`);
  assert.ok(kSpring.prog > 845 && kSpring.lap === 1, 'prog avanza correttamente senza falsi giri');
});

test('Circuito Reale: curva parabolica N5, banchine progressive N4/N6, prato chiuso N1, vuoto sul ponte ed E1', () => {
  const t = buildTrack(ROYAL);

  // N5: curva parabolica alzata a destra (esterno)
  assert.ok(t.heightAt(412, -10.5) < 0.05, 'bordo interno a raso');
  assert.ok(t.heightAt(412, 10.5) > 4.2, 'bordo esterno rialzato > 4.2 m');
  assert.ok(t.roadFrame(412, -1, 5).bank > 0.15, 'banking positivo a destra');

  // N4 / N6: banchina sinistra si allarga progressivamente fino a 13.5 m poi torna a 7 m
  assert.ok(Math.abs(t.shoulderAt(260).l - 7) < 0.1);
  assert.ok(t.shoulderAt(390).l > 13.0);
  assert.ok(Math.abs(t.shoulderAt(500).l - 7) < 0.1);

  // N1: prato interno chiuso dal guardrail e cubo IB4 tagliabile sull'erba
  const ib4 = t.boxes[0];
  assert.ok(!t.isRoad(ib4.x, ib4.z) && t.wallDist(ib4.x, ib4.z) < -3, 'IB4 dentro il prato N1');
  const kN1 = moving();
  const rN1 = createRace({ track: t, karts: [kN1], seed: 1, countdown: 0 });
  const pHair = t.at(88, -12);
  Object.assign(kN1, { x: pHair.x, z: pHair.z, gy: 0, h: pHair.a - 1.3, mh: pHair.a - 1.3, s: 88, prog: 88, v: 30, idx: -1 });
  run(rN1, 1.5);
  assert.ok(t.wallDist(kN1.x, kN1.z) < 0.5, 'guardrail chiuso impedisce di uscire dal prato N1');

  // Ponte sul crepaccio senza barriere: uscendo dal bordo si cade nel vuoto
  const kVoid = moving();
  const rVoid = createRace({ track: t, karts: [kVoid], seed: 1, countdown: 0 });
  rVoid.boxes.length = 0;
  const pBridge = t.at(920, 7);
  Object.assign(kVoid, { x: pBridge.x, z: pBridge.z, gy: pBridge.y, h: pBridge.a - 0.65, mh: pBridge.a - 0.65, s: 920, prog: 920, v: 32, idx: -1 });
  const evVoid = run(rVoid, 5.0);
  assert.ok(evVoid.some((e) => e.type === 'fall') && evVoid.some((e) => e.type === 'respawn'), 'caduta dal ponte + respawn');

  // Nemico E1 (Thwomp): si abbatte sul rettilineo e colpisce chi lo urta a terra
  const kE1 = moving();
  const rE1 = createRace({ track: t, karts: [kE1], seed: 1, countdown: 0 });
  rE1.boxes.length = 0;
  const e1 = rE1.enemies[0];
  assert.equal(e1.kind, 'thwomp');
  const pE = t.at(e1.s - 10, 0);
  Object.assign(kE1, { x: pE.x, z: pE.z, gy: pE.y, h: pE.a, mh: pE.a, s: e1.s - 10, prog: e1.s - 10, v: 0, idx: -1 });
  while (e1.phase !== 'rest') { kE1.v = 0; stepRace(rE1); rE1.events.length = 0; }
  const pCrash = t.at(e1.s - 6, 0);
  Object.assign(kE1, { x: pCrash.x, z: pCrash.z, gy: pCrash.y, h: pCrash.a, mh: pCrash.a, s: e1.s - 6, prog: e1.s - 6, v: 26, idx: -1 });
  run(rE1, 0.5);
  assert.equal(kE1.stats.hits, 1, 'urto contro Thwomp E1 causa testacoda');
});

test('rampe: il kart sale sul piano che si vede, stacca dal bordo e atterra in pista, su tutti i circuiti', () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    for (const r of t.ramps) {
      for (const v of [20, 32, 43]) {
        const k = moving();
        const race = createRace({ track: t, karts: [k], seed: 1, countdown: 0 });
        race.boxes.length = race.obstacles.length = race.enemies.length = 0;
        const x = r.a.x - r.ux * 6, z = r.a.z - r.uz * 6;
        const loc = t.locate(x, z, -1, r.cut !== undefined, r.a.y);
        Object.assign(k, { x, z, gy: loc.cut >= 0 ? t.cutAt(loc.cut).y : t.heightAt(loc.s, loc.lat), h: r.dir, mh: r.dir, s: loc.s, prog: loc.s, v, idx: loc.i });
        const tag = `${def.id}, rampa a ${Math.round(r.s)} m, ${v} m/s`;
        let off = null, landed = false;
        run(race, 3.5, () => { // il tuffo nella vasca del Bagno dura quasi tre secondi
          const along = (k.x - r.a.x) * r.ux + (k.z - r.a.z) * r.uz;
          if (off === null && along > 1 && along < r.len) {
            assert.ok(!k.air, `${tag}: staccato prima del bordo`);
            assert.ok(Math.abs(k.y - r.slope * along) < 0.02, `${tag}: a ${along.toFixed(1)} m è a ${k.y.toFixed(2)} m invece che a ${(r.slope * along).toFixed(2)}`);
          }
          if (off === null && k.air) off = along;
          else if (off !== null && !k.air) landed = true;
        });
        assert.ok(off > r.len && off < r.len + 1.2, `${tag}: stacco a ${off}`);
        assert.ok(landed, `${tag}: non è atterrato`);
      }
    }
  }
});

test('rampe: di fianco sono solide e non frenano, da ferme o colpiti non lanciano', () => {
  const peak = buildTrack(PEAK);
  const r = peak.ramps[0];
  const put = (along, perp, a, v) => {
    const k = moving();
    const race = createRace({ track: peak, karts: [k], seed: 1, countdown: 0 });
    race.boxes.length = 0;
    const x = r.a.x + r.ux * along + r.uz * perp, z = r.a.z + r.uz * along - r.ux * perp;
    const loc = peak.locate(x, z);
    Object.assign(k, { x, z, gy: peak.heightAt(loc.s, loc.lat), h: a, mh: a, s: loc.s, prog: loc.s, v, idx: loc.i });
    return [race, k];
  };
  // striscia sul fianco alto puntando un po' verso la rampa
  const [race, k] = put(r.len * 0.75, r.half + 0.9, r.dir + 0.2, 30);
  run(race, 0.1, () => {
    const along = (k.x - r.a.x) * r.ux + (k.z - r.a.z) * r.uz;
    if (along < r.len) assert.ok(Math.abs((k.x - r.a.x) * r.uz - (k.z - r.a.z) * r.ux) > r.half + 0.7, 'non deve entrare nel fianco');
  });
  assert.ok(!k.air && k.v > 29, `v=${k.v}`);
  // a passo d'uomo si cade giù dal bordo senza volo
  const [slow, s] = put(r.len * 0.6, 0, r.dir, 4);
  const ev = run(slow, 0.8);
  assert.ok(!ev.some((e) => e.type === 'jump') && !s.air);
});

test('muri: dentro la pista non spingono mai lontano dal bordo che si vede', () => {
  const st = 0.5, rad = Math.ceil(1.6 / st);
  for (const def of TRACKS) {
    const t = buildTrack(def);
    if (t.noWalls) continue;
    const { x0, z0, w, h, cell } = t.grid;
    const W = Math.floor((w * cell) / st), H = Math.floor((h * cell) / st);
    const d = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) d[j * W + i] = t.wallDist(x0 + i * st, z0 + j * st);
    const ghosts = [];
    for (let j = rad; j < H - rad; j++) {
      for (let i = rad; i < W - rad; i++) {
        const q = d[j * W + i];
        if (q >= 0 || q <= -0.9) continue; // fuori, o troppo lontano per toccare
        let near = false;
        for (let b = -rad; b <= rad && !near; b++) for (let a = -rad; a <= rad; a++) near ||= d[(j + b) * W + i + a] >= 0;
        if (!near) ghosts.push(`(${(x0 + i * st).toFixed(0)}, ${(z0 + j * st).toFixed(0)})`);
      }
    }
    assert.equal(ghosts.length, 0, `${def.id}: muri invisibili in ${ghosts.slice(0, 5).join(' ')}`);
  }
});

test('Picco di La Thuile: nella caduta dal tornante il kart non si gira di scatto', () => {
  const t = buildTrack(PEAK);
  const d = t.drop;
  for (const at of [-9, 0, 10]) {
    for (const ang of [0.5, 0.9]) {
      const k = moving();
      const race = createRace({ track: t, karts: [k], seed: 1, countdown: 0 });
      race.boxes.length = 0;
      const p = t.at(d.cross + at, d.side * 8.2), a = p.a - d.side * ang;
      const loc = t.locate(p.x, p.z, -1, true, p.y);
      Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: a, mh: a, s: loc.s, prog: loc.s, idx: loc.i, lat: loc.lat, v: 45, boostT: 1, boostMul: 1.42, boostSafe: true });
      let flew = 0, total = 0, h = k.h;
      run(race, 3, () => {
        const dh = Math.abs(wrapAngle(k.h - h));
        h = k.h;
        if (!k.flight) return;
        flew++;
        total += dh;
        assert.ok(dh / TICK < 4, `punto ${at}, angolo ${ang}: gira a ${Math.round((dh / TICK) * 57.3)}°/s`);
      });
      assert.ok(flew > 30, `punto ${at}, angolo ${ang}: non ha sfondato`);
      assert.ok(total < 1.75, `punto ${at}, angolo ${ang}: in tutto ha girato di ${Math.round(total * 57.3)}°`);
    }
  }
});

test('ponti: chi cade di lato resta giù e viene rimesso dove è caduto', () => {
  for (const [def, from, to] of [[ROYAL, 615, 1345], [LUNGOLARGO, 100, 2900]]) {
    const t = buildTrack(def);
    let falls = 0;
    for (let s = from; s < to; s += (to - from) / 40) {
      for (const side of [-1, 1]) {
        for (const wait of [2, 15, 35]) {
          const k = moving();
          const race = createRace({ track: t, karts: [k], seed: 1, countdown: 0 });
          race.boxes.length = race.obstacles.length = race.enemies.length = 0;
          const p = t.at(s, side * (t.roadHalfAt(s) - 1)), a = p.a - side * 0.3;
          Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: a, mh: a, s, prog: s, v: 30, idx: Math.round(s / t.ds) + (t.startIdx ?? 0) });
          const tag = `${def.id} a ${Math.round(s)} m, lato ${side}`;
          let air = 0, last = s, y = k.gy, done = false;
          for (let n = 0; n < 200 && !done; n++) {
            k.dir = air > wait ? -side : 0; // in volo prova a rientrare
            const flying = k.air;
            stepRace(race);
            if (race.events.some((e) => e.type === 'fall')) {
              falls++;
              done = true;
              assert.ok(k.prog - last < 3 && k.prog - last > -75, `${tag}: caduto a ${last.toFixed(0)}, rimesso a ${k.prog.toFixed(0)}`);
            } else if (flying) {
              assert.ok(k.gy + k.y < y + 0.4, `${tag}: risalito di ${(k.gy + k.y - y).toFixed(1)} m`);
              air++;
            }
            if (!k.air) last = k.prog;
            y = k.gy + k.y;
            race.events.length = 0;
          }
        }
      }
    }
    assert.ok(falls > 100, `${def.id}: cadute ${falls}`);
  }
});

// --- Notti al Luna Park: montagne russe, salto senza parapetto, autoscontri, tendone e parabolica ---
const luna = buildTrack(LUNA);

/** Un kart solo sul Luna Park, fermo a `s`, `lat`, puntato `turn` radianti a sinistra della strada. */
function lunaRace(s, lat = 0, turn = 0, v = 32, enemies = false) {
  const k = createKart(0, EVEN), race = createRace({ track: luna, karts: [k], seed: 1, countdown: 0 });
  race.boxes.length = 0;
  if (!enemies) race.enemies.length = 0;
  const p = luna.at(s, lat), h = p.a + turn;
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h, mh: h, s, prog: s, v, idx: -1 });
  return { k, race };
}
/** Avanza fino a `prog` col pilota automatico; `act` può intervenire a ogni passo. */
function lunaTime(from, to, { cut = false, act } = {}) {
  const { k, race } = lunaRace(from);
  globalThis.kartCut = cut;
  try {
    let T = 0;
    for (; k.prog < to && T < 60; T += TICK) {
      const c = autoDrive(k, race);
      k.dir = typeof c === 'object' ? c.dir : c;
      k.driftCmd = typeof c === 'object' && !!c.drift;
      act?.(k);
      stepRace(race);
      race.events.length = 0;
    }
    assert.ok(k.prog >= to, `non arriva a ${to}`);
    return T;
  } finally {
    globalThis.kartCut = false;
  }
}

test('Notti al Luna Park: ogni muro ha il suo guardrail, e dove il guardrail manca si cade', async () => {
  await import('../src/render/trackView.js'); // prima di lunaView: i due si importano a vicenda
  const { railSegments } = await import('../src/render/lunaView.js');
  const segs = railSegments(luna);
  const railAt = (p) => segs.some((g) => segDist(p.x, p.z, g.a, g.b).d < 2.2 && Math.abs((g.a.y + g.b.y) / 2 - p.y) < 3);
  const edge = (s, side) => side * (luna.roadHalfAt(s) + (side > 0 ? luna.shoulderAt(s).r : luna.shoulderAt(s).l));
  for (let s = 0; s < luna.length; s += 2) {
    for (const side of [1, -1]) {
      const p = luna.at(s, edge(s, side));
      if (luna.hasWallAt(s, edge(s, side)) && luna.wallDist(p.x, p.z) > -1.5) assert.ok(railAt(p), `muro invisibile a s=${s}, lato ${side}`);
    }
  }
  for (const e of LUNA.openEdges) {
    const s = (e.from + e.to) / 2;
    assert.ok(!railAt(luna.at(s, edge(s, e.side))), `guardrail nel tratto aperto a s=${s}`);
    const { k, race } = lunaRace(s, e.side * 4, -e.side * 1.2, 14); // piano: non può arrivare dall'altra parte
    const ev = run(race, 5);
    assert.ok(ev.some((x) => x.type === 'fall'), `a s=${s} non si cade`);
    assert.ok(ev.some((x) => x.type === 'respawn') && luna.isRoad(k.x, k.z), 'il drone lo riporta in pista');
  }
});

test('Notti al Luna Park: dalla corsia alta si salta il vuoto e si atterra su quella bassa', () => {
  const { k, race } = lunaRace(361, -7.5, 0.95);
  requestTrick(k);
  let landed = null;
  for (let T = 0; T < 4 && landed === null; T += TICK) {
    stepRace(race);
    assert.ok(!race.events.some((e) => e.type === 'fall'), 'cade nel vuoto');
    race.events.length = 0;
    if (!k.air && k.s > 470) landed = k.s;
  }
  assert.ok(landed > 470 && landed < 560, `atterra a s=${landed}`);
});

test('Notti al Luna Park: l\'autoscontro respinge senza testacoda', () => {
  const { k, race } = lunaRace(800, 0, 0, 30, true);
  const car = race.enemies.find((e) => e.style === 'bumper');
  assert.ok(car, 'autoscontri in pista');
  race.enemies = [car];
  const loc = luna.locate(car.x, car.z, -1), p = luna.at(loc.s - 9, loc.lat);
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: loc.s - 9, prog: loc.s - 9 });
  const ev = [];
  for (let T = 0; T < 2; T += TICK) {
    if (!ev.some((e) => e.type === 'bumper')) k.h = k.mh = Math.atan2(car.x - k.x, car.z - k.z); // lo punta
    stepRace(race);
    ev.push(...race.events);
    race.events.length = 0;
  }
  assert.ok(ev.some((e) => e.type === 'bumper'), 'nessun rimbalzo');
  assert.ok(!ev.some((e) => e.type === 'hit') && k.spin <= 0, 'niente testacoda');
});

test('Notti al Luna Park: il tendone conviene solo con gli strumenti giusti, contro la parabolica coi pannelli', () => {
  const plainCut = lunaTime(900, 1340, { cut: true });
  const tyres = lunaTime(900, 1340, { cut: true, act: (k) => { k.tyres = 3; } });
  const banked = lunaTime(900, 1340);
  assert.ok(tyres < banked - 1.5, `con le gomme ${tyres.toFixed(1)} s, parabolica ${banked.toFixed(1)} s`);
  assert.ok(tyres < plainCut - 1.5, `la sabbia deve pesare: ${tyres.toFixed(1)} contro ${plainCut.toFixed(1)}`);
  assert.ok(plainCut > banked - 1, `senza strumenti il tendone non deve regalare tempo: ${plainCut.toFixed(1)} contro ${banked.toFixed(1)}`);
});

// --- Bagno: vasca, water e scarico sono piani a parte (src/sim/layers.js) ---
const bagno = buildTrack(BAGNO);

/** Mette un kart in pista sul Bagno e lo guida finché `stop` dice basta; `aim(k)` dà il punto da puntare, o null per il pilota automatico. */
function bathRun(s0, aim, stop, { lat = 0, maxT = 60, each, build = EVEN } = {}) {
  const k = createKart(0, build);
  const race = createRace({ track: bagno, karts: [k], seed: 1, countdown: 0 });
  race.boxes.length = 0;
  const p = bagno.at(s0, lat);
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: s0, prog: s0, v: 30, idx: -1 });
  const ev = [];
  let T = 0;
  while (T < maxT && !stop(k)) {
    const a = aim?.(k);
    if (a) {
      const al = wrapAngle(Math.atan2(a.x - k.x, a.z - k.z) - k.mh);
      const w = steerFor((-2 * Math.max(k.v, 12) * Math.sin(al)) / Math.hypot(a.x - k.x, a.z - k.z));
      k.dir = Math.abs(w - k.steer) > 0.06 ? Math.sign(w - k.steer) : Math.abs(w) < 0.08 ? 0 : k.dir;
      k.driftCmd = false;
    } else {
      const c = autoDrive(k, race);
      k.dir = typeof c === 'object' ? c.dir : c;
      k.driftCmd = typeof c === 'object' && c.drift;
    }
    each?.(k);
    stepRace(race);
    ev.push(...race.events);
    race.events.length = 0;
    T += TICK;
  }
  return { T, k, ev };
}
const inTub = (u) => (k) => { const q = bagno.tubAt(k.x, k.z); return !!q && q.u > u && !k.air && k.cut < 0; };
const route = (id) => bagno.routes.find((r) => r.id === id);

test('Bagno: 2 giri lunghi, si parte nella vasca e la vasca si guida tutta', () => {
  assert.equal(BAGNO.laps, 2);
  assert.ok(bagno.length > 2700 && bagno.length < 2950, `lunghezza ${bagno.length}`);
  assert.ok(bagno.inBasin(0), 'la partenza è nella vasca');
  const b = bagno.basin;
  // larga 2 x 105 m, fondo sotto il pelo dell'acqua, sponde curve, salita a imbuto verso l'uscita
  for (const v of [-90, -40, 0, 40, 90]) {
    const p = b.point(150, v);
    const loc = bagno.locate(p.x, p.z, -1);
    assert.ok(Math.abs(loc.lat - v) < 0.5, `lat ${loc.lat} invece di ${v}`);
    assert.ok(bagno.wallDist(p.x, p.z) < -5, `muro dentro la vasca a v=${v}`);
  }
  assert.ok(b.y(150, 0) < b.water && b.y(150, 104) > b.y(150, 80) + 3, 'raccordo curvo verso la parete');
  assert.ok(b.halfAt(b.len) < 14 && b.halfAt(340) > 50, 'imbuto finale (N2), ma IB4 resta raggiungibile');
  // l'acqua rallenta (Z1) ma il turbo la annulla
  const z = bagno.zoneAt(b.point(150, 0).x, b.point(150, 0).z, bagno.wrapS(bagno.basinS.from + 150), 0, -1);
  assert.equal(z.keep, 0.8);
});

test('Bagno: tuffo da J1 nella vasca, atterraggio nell\'acqua e via verso l\'uscita', () => {
  const sJ = bagno.wrapS(bagno.basinS.from - 40);
  const r = bathRun(sJ, null, inTub(60), { maxT: 8 });
  assert.ok(r.ev.some((e) => e.type === 'jump'), 'stacca dalla rampa J1');
  assert.ok(inTub(60)(r.k), `non è nella vasca: s ${r.k.s}`);
  assert.ok(Math.abs(r.k.gy - bagno.basin.floor) < 0.5, `quota ${r.k.gy}`);
  assert.ok(!r.ev.some((e) => e.type === 'respawn' || e.type === 'fall'));
});

test('Bagno: dalla tavoletta si cade nel water e lo scarico riporta nella vasca', () => {
  const drain = route('drain');
  let fell = false;
  const viaPipe = bathRun(1560, (k) => (bagno.tubAt(k.x, k.z) || k.s < drain.from ? null : bagno.routeAim(drain, k.x, k.z, 6 + k.v * 0.2)), inTub(110), {
    each: (k) => { if (k.cut >= 0) fell = true; },
  });
  assert.ok(fell, 'non è entrato nello scarico');
  assert.ok(!viaPipe.ev.some((e) => e.type === 'respawn' || e.type === 'fall'), 'cadere nel water non è morire');
});

/** Dentro un poligono, in pianta. */
const inArea = (x, z, poly) => poly.reduce((c, b, i) => {
  const a = poly[(i || poly.length) - 1];
  return (a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x) ? !c : c;
}, false);

test('Bagno: niente piattaforme invisibili, fuori dalla strada regge solo quello che si disegna', () => {
  const drawn = BAGNO.areas.filter((a, i) => i === 0 || a.road); // il dentifricio e gli allargamenti in asfalto
  assert.equal(drawn.length, BAGNO.areas.length, 'ogni area percorribile va anche disegnata (bathroomView)');
  const holds = (x, z) => { const l = bagno.locate(x, z, -1, false); return bagno.surface(x, z, l.s, l.lat, -1); };
  for (let x = -640; x <= -510; x += 1) {
    for (let z = 90; z <= 180; z += 1) {
      const l = bagno.locate(x, z, -1, false);
      if (Math.abs(l.lat) <= bagno.road + 0.5) continue;
      const near = drawn.some((a) => [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].some(([i, j]) => inArea(x + i, z + j, a.poly)));
      if (!near) assert.equal(holds(x, z), null, `regge nel vuoto a ${x}, ${z}`);
    }
  }
  // tra la rampa e la piazzola c'è davvero il vuoto
  const r = bagno.ramps.find((q) => !q.launch);
  assert.equal(holds(r.b.x + r.ux * 9, r.b.z + r.uz * 9), null);
  // e la rampa d'atterraggio scende fino alla strada senza scalini, con la testa più alta
  const lobe = BAGNO.areas[2];
  assert.ok(holds(-575.5, 125).y > holds(-560, 110).y + 1.5, 'la testa della rampa è rialzata');
  for (let x = -600; x <= -530; x += 1) {
    for (let z = 100; z <= 134; z += 1) {
      if (!inArea(x, z, lobe.poly) || !inArea(x + 1, z, lobe.poly)) continue;
      assert.ok(Math.abs(holds(x, z).y - holds(x + 1, z).y) < 0.25, `scalino a ${x}, ${z}`);
    }
  }
});

test('Bagno: J2 atterra sulla sua rampa se l\'inclinazione è giusta, se no si cade e si riparte da prima', () => {
  const r = bagno.ramps.find((q) => !q.launch);
  const hop = (v, off, da, maxT = 3) => {
    const k = createKart(0, EVEN);
    const race = createRace({ track: bagno, karts: [k], seed: 1, countdown: 0 });
    race.boxes.length = 0;
    const a = r.dir + da;
    const x = r.a.x - Math.sin(a) * 3 + r.uz * off, z = r.a.z - Math.cos(a) * 3 - r.ux * off;
    const l = bagno.locate(x, z, -1, false);
    Object.assign(k, { x, z, gy: bagno.heightAt(l.s), h: a, mh: a, s: l.s, prog: l.s, v, idx: -1 });
    const ev = [];
    let flew = false;
    for (let T = 0; T < maxT && !(flew && !k.air); T += TICK) {
      stepRace(race);
      ev.push(...race.events.map((e) => e.type));
      race.events.length = 0;
      flew ||= k.air;
    }
    return { k, ev };
  };
  for (const v of [15, 28, 32, 38, 45]) {
    for (const da of [-0.35, -0.6]) assert.ok(hop(v, 0, da).ev.includes('fall'), `v ${v}, angolo ${da}: doveva cadere`);
    for (const [off, da] of [[0, 0], [0, -0.1], [0, 0.1], [-2, 0], [2, 0]]) {
      const { k, ev } = hop(v, off, da);
      const id = `v ${v}, di fianco ${off}, angolo ${da}`;
      assert.ok(ev.includes('jump') && !ev.includes('fall'), `${id}: ${ev}`);
      assert.ok(!k.air && k.s > 760 && k.s < 830, `${id}: atterra a s ${k.s}`);
      assert.ok(bagno.isRoad(k.x, k.z), `${id}: non è asfalto`);
    }
  }
  // lasciato cadere nel buco: si ferma al pavimento e torna in pista prima della rampa
  const k = createKart(0, EVEN);
  const race = createRace({ track: bagno, karts: [k], seed: 1, countdown: 0 });
  Object.assign(k, { x: r.b.x + r.ux * 9, z: r.b.z + r.uz * 9, gy: r.b.y, y: 1, air: true, void: true, h: r.dir, mh: r.dir, s: 706, prog: 706, v: 0, idx: -1, safe: { s: 700, cut: -1 } });
  let low = 0, fell = false;
  for (let T = 0; T < 2 && !fell; T += TICK) {
    stepRace(race);
    fell = race.events.some((e) => e.type === 'fall');
    if (!fell) low = Math.min(low, k.gy + k.y);
    race.events.length = 0;
  }
  assert.ok(fell && low >= BAGNO.floorY - 0.01, `caduto ${fell}, fino a ${low}`);
  assert.ok(Math.abs(k.s - 697) < 6, `riparte da ${k.s}`);
});

test('cadute: il drone riporta in pista su ogni circuito dove si cade, senza regalare strada', () => {
  // dove uscire: circuito, da che punto, verso che lato, con che angolo
  const spots = [[LUNGOLARGO, 500, 1, 0.65], [ROYAL, 920, 1, 0.65], [BAGNO, 0, 0, 0], [PEAK, 0, 0, 0], [LUNA, 500, -1, 0.65], [ISLAND, 394, -1, 0.65], [LAGUNA, 1262, -1, 0.65]];
  for (const [def, s0, side, ang] of spots) {
    const t = buildTrack(def);
    const k = moving();
    const race = createRace({ track: t, karts: [k], seed: 1, countdown: 0 });
    race.boxes.length = race.obstacles.length = race.enemies.length = 0;
    if (side) {
      const p = t.at(s0, side * 7);
      Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a - side * ang, mh: p.a - side * ang, s: s0, prog: s0, v: 32, idx: -1 });
    } else if (t.hasVoid) { // già nel vuoto, di fianco alla pista
      const s = def === BAGNO ? 706 : 300, p = t.at(s, 0);
      Object.assign(k, { x: p.x, z: p.z, gy: p.y, s, prog: s, lat: 0, h: p.a, mh: p.a, idx: -1, air: true, void: true, vy: -30, safe: { s, cut: -1 } });
      const out = [20, -20, 26, -26].map((l) => t.at(s, l)).find((q) => { const l = t.locate(q.x, q.z, -1); return !t.surface(q.x, q.z, l.s, l.lat, l.cut, p.y); });
      assert.ok(out, `${def.id}: di fianco non c'è vuoto`);
      Object.assign(k, { x: out.x, z: out.z, y: -10 });
    } else { // sull'acqua
      const g = t.gaps[0];
      Object.assign(k, { x: (g.a.x + g.b.x) / 2, z: (g.a.z + g.b.z) / 2, y: 0.5, air: true, vy: -5 });
      const l = t.locate(k.x, k.z, -1);
      Object.assign(k, { s: l.s, prog: l.s, idx: l.i, lat: l.lat });
    }
    let start = null, back = null, prog = 0, T = 0, y = 0, x = 0, z = 0, step = 0;
    for (; T < 8 && back === null; T += TICK) {
      const before = k.prog;
      stepRace(race);
      const Y = k.gy + k.y;
      for (const e of race.events) {
        if ((e.type === 'fall' || e.type === 'splash') && start === null) { start = T; prog = before; assert.equal(k.flight?.kind, 'drone', `${def.id}: niente drone`); }
        if (e.type === 'respawn') back = T;
      }
      if (start !== null && T > start) step = Math.max(step, Math.hypot(k.x - x, Y - y, k.z - z));
      [x, y, z] = [k.x, Y, k.z];
      race.events.length = 0;
    }
    assert.ok(start !== null && back !== null, `${def.id}: caduto a ${start}, tornato a ${back}`);
    assert.ok(back - start > 1.8 && back - start < 3, `${def.id}: il drone ci mette ${(back - start).toFixed(2)} s`);
    assert.ok(step < 3, `${def.id}: scatto di ${step.toFixed(1)} m mentre lo porta`);
    assert.ok(k.prog <= prog + 3 && k.prog > prog - 90, `${def.id}: da ${prog.toFixed(0)} a ${k.prog.toFixed(0)}`);
    k.dir = 0;
    run(race, 0.8);
    assert.ok(!k.air && !k.flight && Math.abs(k.lat) < t.roadHalfAt(k.s) + 1, `${def.id}: non è tornato in pista`);
  }
});

test('Bagno: il dentifricio (Z3) senza turbo fa perdere tempo, col turbo è la via più svelta', () => {
  const normal = bathRun(2000, null, inTub(110));
  const paste = route('paste');
  const run = (turbo) => {
    let used = false;
    return bathRun(2000, (k) => {
      if (k.s < paste.from || k.s > paste.to) return null;
      // il turbo si accende toccando la pasta: lanciati prima non si chiude la curva a U
      if (turbo && !used && bagno.zoneAt(k.x, k.z, k.s, k.lat, k.cut)?.kind === 'paste') { used = true; boost(k, ITEM.nitro.t, ITEM.nitro.mul, true); }
      return bagno.routeAim(paste, k.x, k.z, 11);
    }, inTub(110));
  };
  const slow = run(false), fast = run(true);
  assert.ok(slow.T > normal.T + 1, `senza turbo ${slow.T.toFixed(2)} contro ${normal.T.toFixed(2)}`);
  assert.ok(fast.T < normal.T - 1.5, `col turbo ${fast.T.toFixed(2)} contro ${normal.T.toFixed(2)}`);
});

/** Un giro dal bordo del water al traguardo, sempre con lo stesso pilota; il nitro, se c'è, si usa una volta sola. */
function bathLap(kind, nitro, build = EVEN) {
  const drain = route('drain'), paste = route('paste');
  let used = !nitro;
  return bathRun(1560, (k) => {
    const q = bagno.tubAt(k.x, k.z);
    // il tubo sbuca davanti al pannello B1: chi esce di lì lo prende
    if (q) return q.u < 50 && !k.air && k.cut < 0 ? bagno.at(bagno.pads[0].s + 4, bagno.pads[0].lat) : null;
    if (kind === 'drain' && k.s >= drain.from) return bagno.routeAim(drain, k.x, k.z, 6 + k.v * 0.2);
    if (kind === 'paste' && k.s >= paste.from && k.s <= paste.to) return bagno.routeAim(paste, k.x, k.z, 11);
    return null;
  }, inTub(225), {
    build,
    each: (k) => {
      if (used) return;
      const now = kind === 'paste' ? bagno.zoneAt(k.x, k.z, k.s, k.lat, k.cut)?.kind === 'paste'
        : kind === 'drain' ? k.cut > 0.35 : k.cut < 0 && k.s > paste.to + 45;
      if (now) { used = true; boost(k, ITEM.nitro.t, ITEM.nitro.mul, true); }
    },
  });
}

test('Bagno: a parità di guida prima il taglio nel dentifricio, poi il tubo del water, poi la strada', () => {
  const cut = bathLap('paste', true).T, pipe = bathLap('drain', true).T, road = bathLap('road', true).T;
  const times = `taglio ${cut.toFixed(2)}, tubo ${pipe.toFixed(2)}, strada ${road.toFixed(2)}`;
  assert.ok(pipe - cut > 0.3 && pipe - cut < 2, times);
  assert.ok(road - pipe > 0.2 && road - pipe < 2, times);
  // e senza strumenti il tubo resta un pochino meglio della strada
  const pipe0 = bathLap('drain', false).T, road0 = bathLap('road', false).T;
  assert.ok(road0 - pipe0 > 0.1 && road0 - pipe0 < 1.5, `senza nitro: tubo ${pipe0.toFixed(2)}, strada ${road0.toFixed(2)}`);
});

test('Bagno: i due tornanti si guidano e il taglio perdona chi entra fuori linea o accende il nitro presto', () => {
  const paste = route('paste');
  for (let s = 1990; s < 2420; s += 2) {
    const r = 1 / Math.abs(bagno.pts[Math.floor(s / bagno.ds)].k);
    assert.ok(r > 23, `curva troppo stretta a s ${s}: ${r.toFixed(0)} m`);
  }
  const end = (k) => k.s > paste.to + 80 && k.s < paste.to + 200;
  const road = bathRun(1950, null, end).T;
  for (const off of [-6, 0, 6]) {
    for (const early of [0.4, 0]) { // secondi d'anticipo sulla pasta
      let used = false, scrape = 0;
      const r = bathRun(1950, (k) => {
        const a = k.s >= paste.from && k.s <= paste.to ? bagno.routeAim(paste, k.x, k.z, 11) : null;
        if (!a) return null;
        const dx = a.x - k.x, dz = a.z - k.z, l = Math.hypot(dx, dz);
        return { x: a.x - (dz / l) * off, z: a.z + (dx / l) * off };
      }, end, {
        each: (k) => {
          scrape = Math.max(scrape, k.scrape ?? 0);
          const x = k.x + Math.sin(k.mh) * k.v * early, z = k.z + Math.cos(k.mh) * k.v * early;
          if (!used && k.s > paste.from - 5 && bagno.zoneAt(x, z, k.s, 99, -1)?.kind === 'paste') { used = true; boost(k, ITEM.nitro.t, ITEM.nitro.mul, true); }
        },
      });
      const id = `fuori linea ${off}, anticipo ${early}`;
      assert.ok(used && scrape <= 0, `${id}: tocca il muro`);
      assert.ok(r.T < road - 1, `${id}: ${r.T.toFixed(2)} contro ${road.toFixed(2)}`);
    }
  }
});

test('Bagno: la paperella di gomma respinge senza testacoda, e si può distruggere', () => {
  const duck = bagno.obstacles.find((o) => o.kind === 'duck');
  const k = createKart(0, EVEN);
  const race = createRace({ track: bagno, karts: [k], seed: 1, countdown: 0 });
  race.boxes.length = 0;
  const loc = bagno.locate(duck.x, duck.z, -1);
  const p = bagno.at(loc.s - 25, loc.lat);
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: loc.s - 25, prog: 0, v: 30, idx: -1 });
  const ev = run(race, 1.5);
  assert.ok(ev.some((e) => e.type === 'squeak'), 'nessun rimbalzo');
  assert.ok(!ev.some((e) => e.type === 'hit') && k.spin <= 0, 'niente testacoda');
  assert.ok(Math.hypot(k.x - duck.x, k.z - duck.z) > duck.r, 'non la attraversa');
  assert.ok(duck.destructible);
});

test('Bagno: ogni muro ha il suo guardrail, e dove il guardrail manca si cade', async () => {
  await import('../src/render/trackView.js'); // prima di bathroomView: i due si importano a vicenda
  const { railSegments } = await import('../src/render/bathroomView.js');
  const segs = railSegments(bagno);
  const railAt = (p, y) => segs.some((g) => segDist(p.x, p.z, g.a, g.b).d < 2.2 && Math.abs((g.a.y + g.b.y) / 2 - y) < 3);
  for (let s = 0; s < bagno.length; s += 2) {
    if (bagno.inBasin(s)) continue;
    for (const side of [1, -1]) {
      const p = bagno.at(s, side * bagno.road);
      if (bagno.hasWallAt(s, side * bagno.road) && bagno.wallDist(p.x, p.z) > -1.5) assert.ok(railAt(p, p.y), `muro invisibile a s=${s}, lato ${side}`);
    }
  }
  for (const e of BAGNO.layers.openEdges.filter((o) => !o.beyond && o.from !== 686)) {
    const s = (e.from + e.to) / 2, edge = bagno.at(s, e.side * bagno.road);
    assert.ok(!railAt(edge, edge.y), `guardrail nel tratto aperto a s=${s}`);
    const k = createKart(0, EVEN);
    const race = createRace({ track: bagno, karts: [k], seed: 1, countdown: 0 });
    race.boxes.length = 0;
    const p = bagno.at(s, e.side * 7), h = p.a - e.side * 1.2; // puntato verso il bordo aperto
    Object.assign(k, { x: p.x, z: p.z, gy: p.y, h, mh: h, s, prog: s, v: 30, idx: -1 });
    let fell = false, out = false;
    for (let T = 0; T < 3 && !fell && !out; T += TICK) {
      stepRace(race);
      fell = race.events.some((ev) => ev.type === 'fall');
      out = k.cut >= 0; // nel water non c'è il vuoto: si finisce nello scarico
      race.events.length = 0;
    }
    assert.ok(fell || out, `a s=${s} non si cade`);
  }
});

// --- Isola di Monza --------------------------------------------------------
const monza = buildTrack(ISLAND);
/** Un kart solo sull'Isola: `aim` = punto verso cui è girato (se no segue la strada). */
function onMonza(s, lat = 0, v = 33, aim = null) {
  const k = createKart(0, EVEN), p = monza.at(s, lat), h = aim ? Math.atan2(aim.x - p.x, aim.z - p.z) : p.a;
  const race = createRace({ track: monza, karts: [k], seed: 1, countdown: 0 });
  race.boxes.length = race.enemies.length = race.obstacles.length = 0;
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h, mh: h, s, prog: s, lat, v, idx: -1 });
  return { k, race };
}
const steerAuto = (k, race) => { const c = autoDrive(k, race); k.dir = c.dir ?? c; k.driftCmd = !!c.drift; };
/** Tira dritto alla prima variante, puntando la bocca del tunnel; il turbo parte a 30 m dall'orlo. */
function leap(turbo, lat = 0) {
  const { k, race } = onMonza(100, lat, 33, monza.cut.pts[0]);
  let fired = false;
  const ev = [];
  for (let T = 0; T < 4 && !(k.cut >= 0 && !k.air) && !k.flight; T += TICK) {
    if (turbo && !fired && k.s > 128) { boost(k, ...turbo); fired = true; }
    stepRace(race);
    ev.push(...race.events.map((e) => e.type));
    race.events.length = 0;
  }
  return { k, race, ev };
}

test('Monza: il giro ha la forma di quello vero, nel verso giusto', () => {
  // somma delle curve tratto per tratto (+ = destra): variante, Curva Grande, Roggia, Lesmo 1 e 2, Ascari, Parabolica
  const turn = (a, b) => monza.pts.reduce((sum, p, i) => { const s = i * monza.ds; return s >= a && s < b ? sum + p.k * monza.ds : sum; }, 0) * 180 / Math.PI;
  assert.ok(turn(130, 182) > 40 && turn(182, 232) < -30, 'prima variante: destra e poi sinistra');
  assert.ok(turn(270, 440) > 60, 'Curva Grande a destra');
  assert.ok(turn(470, 523) < -30 && turn(523, 575) > 25, 'Roggia: sinistra e poi destra');
  assert.ok(turn(605, 690) > 60 && turn(700, 800) > 40, 'due Lesmo a destra');
  assert.ok(turn(1000, 1052) < -20 && turn(1052, 1104) > 30 && turn(1104, 1165) < -20, 'Ascari: sinistra, destra, sinistra');
  assert.ok(turn(1330, 1580) > 150, 'Parabolica: mezzo giro a destra');
});

test('Monza: alla prima variante senza turbo ci si tuffa, col nitro si entra nel tunnel', () => {
  for (const lat of [-5, 0, 5]) {
    const no = leap(null, lat);
    assert.ok(no.ev.includes('splash') && no.k.cut < 0, `corsia ${lat}: senza turbo non si deve arrivare`);
    const yes = leap([ITEM.nitro.t, ITEM.nitro.mul], lat);
    assert.ok(yes.k.cut >= 0 && !yes.k.air && !yes.ev.includes('splash'), `corsia ${lat}: col nitro si deve atterrare`);
  }
  // il mini turbo pieno basta solo dalla corsia giusta: è la via difficile, senza strumenti
  assert.ok(leap([1, 1.24], 0).k.cut >= 0 && leap([1, 1.24], -5).k.cut < 0);
});

test('Monza: il tunnel passa sotto la Curva Grande, è asfaltato e fa guadagnare tempo', () => {
  const time = (cut) => {
    let k, race;
    if (cut) ({ k, race } = leap([ITEM.nitro.t, ITEM.nitro.mul]));
    else {
      ({ k, race } = onMonza(100));
      let fired = false;
      while (k.s < 170) { steerAuto(k, race); if (!fired && k.s > 128) { fired = true; boost(k, ITEM.nitro.t, ITEM.nitro.mul); } stepRace(race); race.events.length = 0; }
    }
    globalThis.kartCut = cut;
    let under = false;
    while (k.s < 620 || k.cut >= 0) {
      steerAuto(k, race);
      stepRace(race);
      if (k.cut >= 0 && k.cut < 0.6 && !k.air) {
        assert.ok(!k.offroad, `rallenta a ${k.cut.toFixed(2)}`);
        assert.ok(k.gy < -7, 'è rimasto sotto');
        const q = monza.locate(k.x, k.z, -1, false);
        if (Math.abs(q.lat) < 8) { under = true; assert.ok(monza.at(q.s).y - k.gy > 9, 'la strada passa sopra alla volta'); }
      }
      assert.ok(!race.events.some((e) => ['splash', 'fall', 'respawn'].includes(e.type)));
      race.events.length = 0;
      assert.ok(race.time < 40, 'bloccato');
    }
    globalThis.kartCut = false;
    assert.equal(under, cut);
    return race.time;
  };
  const gain = time(false) - time(true);
  assert.ok(gain > 1 && gain < 3, `il tunnel fa guadagnare ${gain.toFixed(2)} s`);
});

test('Monza: chi passa sulla Curva Grande non finisce nel tunnel che ha sotto', () => {
  const { k, race } = onMonza(250);
  while (k.s < 460) { steerAuto(k, race); stepRace(race); race.events.length = 0; assert.ok(k.cut < 0 && k.gy > 0.5, `a s=${k.s.toFixed(0)}`); }
});

test('Monza: dove si vede il guardrail c\'è un muro, dove manca si cade', async () => {
  await import('../src/render/trackView.js');
  const { wallShown } = await import('../src/render/monzaView.js');
  for (let s = 0; s < monza.length; s += 4) {
    for (const side of [1, -1]) {
      const edge = side * (monza.roadHalfAt(s) + monza.shoulderAt(s)[side < 0 ? 'l' : 'r']);
      const p = monza.at(s, edge);
      if (monza.wallDist(p.x, p.z) < -1.2) continue; // qui la pista si allarga: esce il tunnel, o c'è il prato dell'Ascari
      const { k, race } = onMonza(s, side * 7, 30);
      k.h = k.mh = k.h - side * 1.2;
      let fell = false;
      for (let T = 0; T < 1.6 && !fell; T += TICK) { stepRace(race); fell = race.events.some((e) => ['fall', 'splash'].includes(e.type)); race.events.length = 0; }
      const open = ISLAND.openEdges.find((e) => e.side === side && s > e.from - 12 && s < e.to + 12);
      const gap = monza.jumpGaps.some((g) => s > g.from - 26 && s < g.to + 2);
      if (!open && !gap) {
        assert.ok(wallShown(monza, p.x, p.z), `muro invisibile a s=${s}, lato ${side}`);
        assert.ok(!fell, `si cade attraverso il guardrail a s=${s}, lato ${side}`);
      } else if (open && s > open.from + 4 && s < open.to - 12) {
        assert.ok(!wallShown(monza, p.x, p.z), `guardrail nel tratto aperto a s=${s}`);
        assert.ok(fell || k.cut >= 0, `a s=${s} non si cade`);
      }
    }
  }
});

test('Monza: il salto del porto riesce da ogni corsia, anche a chi riparte quasi da fermo', () => {
  for (const lat of [-6, 0, 6]) {
    const { k, race } = onMonza(1205, lat, 32);
    const ev = run(race, 2.2).map((e) => e.type);
    assert.ok(ev.includes('jump') && !ev.includes('splash') && k.s > 1255 && !k.air, `corsia ${lat}`);
  }
  const slow = onMonza(1229, 0, 5); // la rampa spinge comunque: nessuno resta bloccato al porto
  assert.ok(!run(slow.race, 4).some((e) => e.type === 'splash') && slow.k.s > 1255);
});

// --- Laguna Secca -----------------------------------------------------------
const laguna = buildTrack(LAGUNA);
/** Un kart solo sulla Laguna: `turn` lo gira rispetto alla strada. */
function onLaguna(s, lat = 0, v = 33, turn = 0) {
  const k = createKart(0, EVEN), p = laguna.at(s, lat);
  const race = createRace({ track: laguna, karts: [k], seed: 1, countdown: 0 });
  race.boxes.length = race.obstacles.length = race.enemies.length = 0;
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a + turn, mh: p.a + turn, s, prog: s, lat, v, idx: -1 });
  return { k, race };
}
/** Sterza verso un punto con la stessa scala di comandi di un giocatore. */
function steerTo(k, aim) {
  const a = wrapAngle(Math.atan2(aim.x - k.x, aim.z - k.z) - k.mh);
  const w = steerFor((-2 * Math.max(k.v, 12) * Math.sin(a)) / Math.hypot(aim.x - k.x, aim.z - k.z));
  k.dir = Math.abs(w - k.steer) > 0.06 ? Math.sign(w - k.steer) : Math.abs(w) < 0.08 ? 0 : k.dir;
  k.driftCmd = false;
}
/** Tira verso il traghetto dalla corsia `lat`, accendendo (o no) un turbo prima dell'orlo. */
function ferryLeap(lat, turbo) {
  const { k, race } = onLaguna(1200, lat), m = laguna.cutAt(0.02), ev = [];
  const to = { x: m.x - Math.cos(m.a) * lat, z: m.z + Math.sin(m.a) * lat };
  let lit = false;
  for (let T = 0; T < 5 && !(k.cut >= 0 && !k.air) && !ev.includes('fall'); T += TICK) {
    steerTo(k, to);
    if (turbo && !lit && k.s > 1236) { boost(k, ...turbo); lit = true; }
    stepRace(race);
    ev.push(...race.events.map((e) => e.type));
    race.events.length = 0;
  }
  return k.cut >= 0 && !k.air;
}

test('Laguna Secca: è il giro di Laguna Seca, antiorario, col Cavatappi che scende di 15 metri', () => {
  const { pts, ds, n } = laguna;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a.x * b.z - b.x * a.z; }
  assert.ok(area < 0, 'si gira in senso antiorario');
  const top = pts.reduce((m, p, i) => (p.y > pts[m].y ? i : m), 0) * ds;
  assert.ok(top > 1000 && top < 1060, `il punto più alto è l'ingresso del Cavatappi (s=${top.toFixed(0)})`);
  assert.ok(laguna.at(top).y - laguna.at(top + 110).y > 14, 'il Cavatappi precipita');
  assert.ok(laguna.turnAhead(1020, 45) * laguna.turnAhead(1064, 36) < 0, 'una curva da una parte e subito una dall\'altra');
});

test('Laguna Secca: nel traghetto si entra solo col turbo', () => {
  for (const lat of [-5, 0, 5]) {
    assert.ok(!ferryLeap(lat, null), `corsia ${lat}: senza turbo si deve cadere`);
    assert.ok(ferryLeap(lat, [1.25, 1.42]), `corsia ${lat}: col nitro si deve entrare`);
  }
});

test('Laguna Secca: il traghetto fa guadagnare un paio di secondi', () => {
  const time = (cut) => {
    const { k, race } = onLaguna(1180);
    let lit = false;
    while (k.prog < laguna.length + 20) {
      if (!lit && k.s > 1236) { boost(k, 1.25, 1.42); lit = true; }
      const u = k.cut + (7 + k.v * 0.36) / laguna.cut.length;
      if (cut && k.cut < 0 && k.s < 1300) steerTo(k, laguna.cutAt(0.02));
      else if (k.cut >= 0) steerTo(k, u < 1 ? laguna.cutAt(u) : laguna.at(laguna.cutTo + (u - 1) * laguna.cut.length, 2));
      else steerAuto(k, race);
      stepRace(race);
      race.events.length = 0;
      assert.ok(race.time < 40, 'non arriva');
    }
    return race.time;
  };
  const gain = time(false) - time(true);
  assert.ok(gain > 1.5 && gain < 3.5, `il traghetto fa guadagnare ${gain.toFixed(2)} s`);
});

test('Laguna Secca: il pontile del Cavatappi si prende senza strumenti e conviene di poco', () => {
  const r = laguna.ramps[0];
  const time = (jumping) => {
    const { k, race } = onLaguna(940);
    let flew = false, back = !jumping;
    while (k.prog < 1200) {
      const along = (k.x - r.a.x) * r.ux + (k.z - r.a.z) * r.uz; // prima l'imbocco della rampa, poi dritto oltre l'orlo
      if (back) steerAuto(k, race);
      else if (k.s < 980 && !flew) steerTo(k, laguna.at(k.s + 14, 0));
      else steerTo(k, along < -3 ? r.a : { x: r.b.x + r.ux * 20, z: r.b.z + r.uz * 20 });
      if (k.air && !back) { flew = true; requestTrick(k); } else if (flew) back = true;
      stepRace(race);
      assert.ok(!race.events.some((e) => e.type === 'fall'), 'cade nel canale');
      race.events.length = 0;
      assert.ok(race.time < 30, 'non arriva');
    }
    assert.equal(flew, jumping);
    return race.time;
  };
  const gain = time(false) - time(true);
  assert.ok(gain > 0.2 && gain < 1.2, `il pontile fa guadagnare ${gain.toFixed(2)} s`);
});

test('Laguna Secca: ogni muro ha la sua palizzata, e dove manca si cade', async () => {
  await import('../src/render/trackView.js'); // prima di lagunaView: i due si importano a vicenda
  const { railSegments } = await import('../src/render/lagunaView.js');
  const segs = railSegments(laguna);
  const railAt = (p) => segs.some((g) => segDist(p.x, p.z, g.a, g.b).d < 2.2 && Math.abs((g.a.y + g.b.y) / 2 - p.y) < 3);
  for (let s = 0; s < laguna.length; s += 3) {
    for (const side of [1, -1]) {
      const p = laguna.at(s, side * (laguna.roadHalfAt(s) + laguna.shoulderAt(s)[side < 0 ? 'l' : 'r']));
      if (laguna.wallDist(p.x, p.z) < -1.2) continue; // qui sbuca la pista del traghetto
      const open = LAGUNA.openEdges.find((e) => e.side === side && s > e.from - 12 && s < e.to + 12);
      if (!open) assert.ok(railAt(p), `muro invisibile a s=${s}, lato ${side}`);
      else if (s > open.from + 5 && s < open.to - 5) assert.ok(!railAt(p), `palizzata nel tratto aperto a s=${s}`);
      if (s % 9) continue;
      const { k, race } = onLaguna(s, side * 7, 30, -side * 1.2);
      const fell = run(race, 1.6).some((e) => e.type === 'fall');
      if (!open) assert.ok(!fell, `si cade attraverso la palizzata a s=${s}, lato ${side}`);
      else if (s > open.from + 8 && s < open.to - 40) assert.ok(fell || k.cut >= 0 || k.air || k.s > s + 30, `a s=${s} non si cade`);
    }
  }
  // dentro la nave e sulla pista di fango i lati sono chiusi, il portellone di poppa no
  for (const u of [0.1, 0.3, 0.5, 0.7]) for (const side of [1, -1]) { const p = laguna.cutAt(u), l = side * laguna.cutHalf; assert.ok(railAt({ x: p.x - Math.cos(p.a) * l, y: p.y, z: p.z + Math.sin(p.a) * l }), `murata mancante a ${u}`); }
});

// --- Monza Centro -----------------------------------------------------------
const centro = buildTrack(CENTRO);
function inCentro(s, lat = 0, v = 33) {
  const k = createKart(0, EVEN), p = centro.at(s, lat);
  const race = createRace({ track: centro, karts: [k], seed: 1, countdown: 0 });
  race.boxes.length = race.enemies.length = race.obstacles.length = 0;
  Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s, prog: s, lat, v, idx: -1 });
  return { k, race };
}

test('Monza Centro: il giro passa dai posti veri, nell\'ordine e dal lato giusto', () => {
  // [nome, x, z sulla cartina, lato rispetto alla marcia]
  let last = -1;
  for (const [name, x, z, side] of [
    ['Santa Maria in Strada', -38, 164, 1], ['Monumento ai Caduti', -103, 25, -1], ['Municipio', -86, -60, -1], ['Fontana delle Rane', 14, -90, 1],
    ['ponte di San Gerardino', 311, -194, 0], ['ponte dei Leoni', 238, -30, 0], ['Torre di Teodolinda', 166, -20, 0], ['campanile del Duomo', 63, 13, -1],
    ['ponte di Santa Maddalena', 98, 262, 0], ['Torretta Viscontea', 59, 380, 1], ['Rinascente', -58, 380, 1],
  ]) {
    const q = centro.locate(x, z, -1, false);
    assert.ok(q.s > last, `${name}: fuori ordine`);
    assert.ok(side ? q.lat * side > 11 && q.lat * side < 45 : Math.abs(q.lat) < 6, `${name}: a ${q.lat.toFixed(0)} m`);
    last = q.s;
  }
  const c = centro.locateCut(34.2, -80); // la scorciatoia passa sotto l'Arengario
  assert.ok(c.dist < 3 && c.t > 0.65 && c.t < 0.85);
});

test('Monza Centro: nessun palazzo e nessun monumento invade la strada, la scorciatoia o il fiume', async () => {
  const { houses } = await import('../src/render/centroMap.js');
  const { makeWater } = await import('../src/render/centroWater.js');
  const water = makeWater(centro);
  const list = houses();
  assert.ok(list.length > 300);
  for (const { ring } of list) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    for (const f of [0, 0.25, 0.5, 0.75]) {
      const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      assert.ok(centro.wallDist(x, z) > 1.2, `palazzo in strada a ${x.toFixed(0)}, ${z.toFixed(0)}`);
      assert.ok(centro.locateCut(x, z).dist - centro.cutHalf > 1.2, `palazzo nella scorciatoia a ${x.toFixed(0)}, ${z.toFixed(0)}`);
      assert.ok(water(x, z) > 0.5, `palazzo nel Lambro a ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  });
});

test('Monza Centro: dove si vede il parapetto c\'è un muro, dove manca si finisce nel Lambro', async () => {
  await import('../src/render/trackView.js');
  const { wallShown } = await import('../src/render/centroView.js');
  let dives = 0;
  for (let s = 0; s < centro.length; s += 4) for (const side of [1, -1]) {
    const p = centro.at(s, side * (centro.roadHalfAt(s) + centro.shoulderAt(s)[side < 0 ? 'l' : 'r']));
    if (centro.wallDist(p.x, p.z) < -1.2) continue; // gli imbocchi della scorciatoia
    const { k, race } = inCentro(s, side * 7, 30);
    k.h = k.mh = k.h - side * 1.2;
    let fell = false;
    for (let T = 0; T < 1.6 && !fell; T += TICK) { stepRace(race); fell = race.events.some((e) => ['fall', 'splash'].includes(e.type)); race.events.length = 0; }
    const open = CENTRO.openEdges.find((e) => e.side === side && s > e.from - 12 && s < e.to + 12);
    if (!open) {
      assert.ok(wallShown(centro, p.x, p.z), `muro invisibile a s=${s}, lato ${side}`);
      assert.ok(!fell, `si cade attraverso il parapetto a s=${s}, lato ${side}`);
    } else if (s > open.from + 4 && s < open.to - 12) {
      assert.ok(!wallShown(centro, p.x, p.z), `parapetto nel tratto aperto a s=${s}`);
      if (fell) dives++; else assert.ok(k.s > 838, `a s=${s} non si cade`); // dal ponte si può anche atterrare di là
    }
  }
  assert.ok(dives > 15, `${dives} tuffi`);
});

test('Monza Centro: tirare dritto in via Italia conviene solo con un turbo', () => {
  const time = (cut, nitro) => {
    const { k, race } = inCentro(40);
    globalThis.kartCut = cut;
    let fired = false;
    try {
      while (k.prog < 520) {
        steerAuto(k, race);
        if (nitro && !fired && (cut ? k.cut > 0.1 : k.s > 240)) { give(race, k, 'nitro'); fired = true; }
        stepRace(race);
        assert.ok(!race.events.some((e) => ['splash', 'fall'].includes(e.type)));
        race.events.length = 0;
        assert.ok(race.time < 40, 'bloccato');
      }
    } finally { globalThis.kartCut = false; }
    return race.time;
  };
  const lost = time(true) - time(false), gain = time(false, true) - time(true, true);
  assert.ok(lost > 0.1, `senza turbo il taglio costa solo ${lost.toFixed(2)} s`);
  assert.ok(gain > 0.6 && gain < 2.5, `col nitro il taglio fa guadagnare ${gain.toFixed(2)} s`);
});

test('Monza Centro: dal dosso di San Gerardino si salta il Lambro senza strumenti, ma solo col tempo giusto', () => {
  const fly = (cue) => {
    const { k, race } = inCentro(762, 3);
    let done = false;
    for (let T = 0; T < 5; T += TICK) {
      k.dir = k.s > 782 && !k.air ? 1 : 0;
      k.driftCmd = k.dir === 1;
      if (cue && !done && k.s > cue && !k.air) { requestTrick(k); done = true; }
      stepRace(race);
      if (race.events.some((e) => ['splash', 'fall'].includes(e.type))) return false;
      race.events.length = 0;
      if (k.s > 842 && !k.air) return true;
    }
    return false;
  };
  assert.ok(fly(796), 'con l\'acrobazia in cima al dosso si arriva di là');
  assert.ok(!fly(0), 'senza acrobazia si fa il bagno');
});

// --- Nello Spazio ---------------------------------------------------------------
const cosmo = buildTrack(COSMO);
/** Un kart già lanciato in un punto della strada arcobaleno, senza cubi e senza Thwomp. */
function inCosmo(s, lat = 0, v = 33, n = 1) {
  const karts = Array.from({ length: n }, () => moving());
  const race = createRace({ track: cosmo, karts, seed: 1, countdown: 0 });
  race.boxes.length = race.enemies.length = 0;
  karts.forEach((k, i) => {
    const p = cosmo.at(s - i * 8, lat);
    Object.assign(k, { x: p.x, z: p.z, gy: p.y, h: p.a, mh: p.a, s: s - i * 8, prog: s - i * 8, v, idx: -1 });
  });
  return { race, k: karts[0], karts };
}
/** Avanza finché il kart è a `u` metri sull'anello. */
function toLoop(race, k, u) {
  for (let i = 0; i < 400 && !(k.flight?.kind === 'loop' && k.flight.u >= u); i++) { stepRace(race); race.events.length = 0; }
  assert.equal(k.flight?.kind, 'loop', 'non è sul giro della morte');
}
const LOOP = cosmo.loop;

test('Nello Spazio: il giro della morte si fa da ogni corsia, anche piano, ed è tutto un turbo', () => {
  for (const lat of [-3.5, 0, 3.5]) for (const v of [9, 33, 44]) {
    const { race, k } = inCosmo(LOOP.from - 3, lat, v);
    let top = 0, upside = false, out = 0;
    run(race, 5, () => {
      if (k.flight?.kind === 'loop') {
        top = Math.max(top, k.gy + k.y - LOOP.entry.y);
        upside ||= LOOP.at(k.flight.u).n[1] < -0.98;
        assert.ok(k.boostT > 0, 'niente turbo sull\'anello');
        assert.ok(Math.abs(k.flight.lat) < LOOP.half, 'fuori dalle sponde');
      } else if (upside && !out) out = race.time;
    });
    assert.ok(top > 2 * LOOP.R - 1 && upside, `corsia ${lat}: non è salito fino in cima`);
    assert.ok(out > 1.5 && out < 4.5, `corsia ${lat}, ${v} m/s: anello in ${out.toFixed(1)} s`);
    assert.equal(k.stats.hits, 0);
  }
});

test('Nello Spazio: entrata e uscita del giro della morte non si toccano, e la strada ci arriva combaciando', () => {
  for (let u = 0; u < LOOP.len; u += 2) for (let w = u + 40; w < LOOP.len; w += 2) {
    const a = LOOP.at(u), b = LOOP.at(w);
    const flat = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    assert.ok(flat > 2 * LOOP.half || (u < 25 && w > LOOP.len - 25 && flat > 2 * LOOP.half - 0.5), `si toccano a ${u} e ${w} m: ${flat.toFixed(1)}`);
  }
  for (const [s, e] of [[LOOP.from, LOOP.entry], [LOOP.to, LOOP.exit]]) {
    const p = cosmo.at(s);
    assert.ok(Math.hypot(p.x - e.x, p.z - e.z) < 0.05 && Math.abs(p.y - e.y) < 0.05, 'scalino tra strada e anello');
    assert.ok(Math.abs(cosmo.roadHalfAt(s) - LOOP.half) < 0.05);
  }
});

test('Nello Spazio: colpiti sul giro della morte si cade nel vuoto e si riparte da prima', () => {
  const hits = {
    olio: (race, k, o) => { const q = LOOP.at(k.flight.u + 12, k.flight.lat, 0.02); race.oils.push({ id: 99, owner: o.id, x: q.x, y: q.y, z: q.z, t: 0 }); },
    verde: (race, k, o) => give(race, o, 'green'),
    fulmine: (race, k, o) => give(race, o, 'lightning'),
  };
  for (const [name, hit] of Object.entries(hits)) {
    const { race, k, karts: [, o] } = inCosmo(LOOP.from - 2, 0, 33, 2);
    toLoop(race, o, 35);
    o.flight.lat = k.flight.lat = 0;
    k.immune = o.immune = 0;
    hit(race, k, o);
    const ev = run(race, 6);
    assert.ok(ev.some((e) => e.type === 'loopFall' && e.kart === k.id), `${name}: è rimasto attaccato`);
    assert.ok(ev.some((e) => e.type === 'fall' && e.kart === k.id), `${name}: non è finito nel vuoto`);
    const back = ev.find((e) => e.type === 'respawn' && e.kart === k.id);
    assert.ok(back, `${name}: il drone non lo riporta`);
  }
  // lo scudo para
  const { race, k } = inCosmo(LOOP.from - 2);
  toLoop(race, k, 40);
  raiseShield(k, 'shield');
  assert.ok(!hitKart(k, race.emit, null, 'green'));
  assert.equal(k.flight.kind, 'loop');
});

test('Nello Spazio: l\'olio si lascia anche a testa in giù, e chi passa di sotto non lo tocca', () => {
  const { race, k } = inCosmo(LOOP.from - 2);
  toLoop(race, k, LOOP.len / 2);
  give(race, k, 'oil');
  const o = race.oils[0];
  assert.ok(o.y > LOOP.entry.y + 2 * LOOP.R - 2, `olio a ${o.y.toFixed(1)} m`);
  const q = LOOP.find(o.x, o.y, o.z);
  assert.ok(q && Math.abs(q.u - LOOP.len / 2) < 5);
  // un kart sulla strada piana, proprio lì sotto
  const p = cosmo.at(LOOP.to + 6), c = moving();
  Object.assign(c, { x: o.x, z: o.z, gy: p.y, y: 0 });
  race.karts.push(Object.assign(c, { id: 1, rank: 2, s: LOOP.to + 6, prog: LOOP.to + 6, splits: [] }));
  o.t = 1;
  stepRace(race);
  assert.equal(c.spin, 0);
});

test('Nello Spazio: nel buco si casca, con la rampa lo si salta, di fianco si passa', () => {
  const [hole] = cosmo.holes;
  for (const v of [15, 33, 45]) {
    const { race, k } = inCosmo(hole.s - 5, hole.lat, v);
    if (v > 40) boost(k, 2, 1.36);
    const ev = run(race, 5);
    assert.ok(ev.some((e) => e.type === 'fall'), `a ${v} m/s ci passa sopra`);
    assert.ok(k.s < hole.s, 'si riparte da prima della rampa');
  }
  for (const [lat, name] of [[-0.9, 'rampa'], [-6, 'sinistra'], [7.5, 'destra']]) {
    const { race } = inCosmo(hole.s - 30, lat);
    assert.ok(!run(race, 1.8).some((e) => e.type === 'fall'), `${name}: è caduto`);
  }
});

test('Nello Spazio: la curva in cima è larga, il bordo interno non si ripiega', () => {
  const top = cosmo.pts.reduce((b, p, i) => (p.y > cosmo.pts[b].y ? i : b), 0) * cosmo.ds;
  for (let s = top - 60; s < top + 40; s += 2) {
    const r = 1 / Math.abs(cosmo.at(s).k);
    assert.ok(r > 2 * cosmo.road, `raggio di ${r.toFixed(1)} m a s=${s.toFixed(0)}`);
  }
});

test('Nello Spazio: le sponde ci sono solo dove si vedono, altrove si cade', () => {
  const railed = (s, side) => cosmo.barriers.some((b) => b.side === side && Math.abs(cosmo.wrapS(s - b.s + 20) - 20) < 12);
  const solid = (s, side) => cosmo.barriers.some((b) => b.side === side && cosmo.wrapS(s - b.s) < 3);
  let falls = 0;
  for (let s = 0; s < cosmo.length; s += 9) for (const side of [1, -1]) {
    if (cosmo.wrapS(s - LOOP.from + 40) < 90 || cosmo.at(s).k * side > 1 / 16) continue; // sull'anello, o all'interno di un tornante: di là c'è di nuovo strada
    const { race, k } = inCosmo(s, side * (cosmo.roadHalfAt(s) - 2.5), 26);
    k.h = k.mh = k.h - side * 1.1;
    let off = false;
    run(race, 0.6, () => { off ||= k.void || k.air; });
    if (solid(s, side) && solid(cosmo.wrapS(s + 9), side)) assert.ok(!off, `si passa attraverso la sponda a s=${s}, lato ${side}`);
    else if (!railed(s, side)) { assert.ok(off, `muro invisibile a s=${s}, lato ${side}`); falls++; }
  }
  assert.ok(falls > 200, `${falls}`);
});

test('Nello Spazio: il Thwomp che oscilla schiaccia ogni 3 secondi e lascia piatti per un secondo e mezzo', () => {
  const { race, k } = inCosmo(100);
  const e = createRace({ track: cosmo, karts: [moving()], seed: 1, countdown: 0 }).enemies[1];
  race.enemies.push(e);
  const slams = [], xs = [];
  run(race, 12, () => { k.v = 0; k.stuck = 0; xs.push(e.x); if (e.phase === 'rest' && e.timer === 0) slams.push(race.time); });
  assert.ok(slams.length >= 3);
  for (let i = 1; i < slams.length; i++) assert.ok(Math.abs(slams[i] - slams[i - 1] - 3) < 0.15, `uno schianto ogni ${(slams[i] - slams[i - 1]).toFixed(2)} s`);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 6, 'non oscilla');
  while (e.phase !== 'slam') { k.v = 0; stepRace(race); }
  Object.assign(k, { x: e.x + 0.5, z: e.z, gy: e.baseY, y: 0, air: false, flight: null, v: 5, idx: -1, immune: 0, spin: 0 });
  race.events.length = 0;
  const ev = run(race, 0.4);
  assert.ok(ev.some((q) => q.type === 'flatten'), 'non lo schiaccia');
  assert.ok(k.flat > 0.9 && k.flat <= 1.5 && k.spin === 0);
  run(race, 1.6);
  assert.equal(k.flat, 0);
});

test('Nello Spazio: la scorciatoia si prende senza strumenti, ma il salto è stretto', () => {
  // si gira a destra a `turn` metri e si punta il nastro; da lì in poi si guida e basta
  const steerTo = (k, x, z) => {
    const e = wrapAngle(Math.atan2(x - k.x, z - k.z) - k.mh), w = -Math.sign(e) * Math.min(1, Math.abs(e) * 5);
    k.dir = Math.abs(e) < 0.02 ? 0 : Math.abs(k.steer) < Math.abs(w) || k.steer * w < 0 ? Math.sign(w) : 0;
  };
  const jumpAt = (turn) => {
    const { race, k } = inCosmo(890, -0.5);
    let landed = false;
    for (let T = 0; T < 14; T += TICK) {
      if (k.s < turn && !landed && k.cut < 0) { const p = cosmo.at(k.s + 14, -0.5); steerTo(k, p.x, p.z); }
      else if (!landed) { const q = cosmo.cutAt(0.2); steerTo(k, q.x, q.z); landed = k.cut >= 0 && !k.air; }
      else if (k.x > -24) { const u = k.cut + 12 / cosmo.cut.length, q = cosmo.cutAt(Math.min(1, u)); if (k.cut >= 0 && u < 1) steerTo(k, q.x, q.z); else steerTo(k, -46, 30); }
      else { const p = cosmo.at(k.s + 13); steerTo(k, p.x, p.z); }
      stepRace(race);
      if (race.events.some((e) => e.type === 'fall')) return 0;
      race.events.length = 0;
      if (landed && k.s > 1250 && !k.air) return race.time;
      if (!landed && k.s > 1010 && k.cut < 0) return 0;
    }
    return 0;
  };
  const good = [];
  for (let s = 915; s <= 985; s += 5) if (jumpAt(s)) good.push(s);
  assert.ok(good.length >= 1, 'non ci si arriva mai');
  assert.ok(good.length <= 7, `troppo facile: ${good}`);
});

// --- partenza ---

test('partenza: più la lancetta è alta più si scatta, nel rosso si resta fermi e poi si riparte', () => {
  const start = (rev) => {
    const k = createKart(0, EVEN), race = createRace({ track, karts: [k], seed: 1, countdown: 0.05 });
    k.rev = rev;
    const at = [], ev = [];
    for (let t = 0; t < 4; t += TICK) {
      stepRace(race);
      ev.push(...race.events.splice(0));
      if (at.length < Math.floor(t)) at.push(k.prog);
    }
    return { at, ev, k };
  };
  const [none, low, mid, best, bust] = [0.1, 0.4, 0.6, 0.76, 0.9].map(start);
  assert.ok(none.at[1] < low.at[1] && low.at[1] < mid.at[1] && mid.at[1] < best.at[1]);
  assert.ok(best.at[2] - none.at[2] > 12, 'la partenza perfetta si sente');
  assert.ok(bust.ev.some((e) => e.type === 'stall'));
  assert.ok(Math.abs(bust.at[0] + 6) < 0.01, 'fermo in griglia');
  assert.ok(bust.k.v > 10, 'poi riparte');
});

test('partenza: col gas la lancetta sale fino al rosso, senza scende; il conto fa 3, 2, 1, via', () => {
  const k = createKart(0, EVEN), race = createRace({ track, karts: [k], seed: 1 });
  for (let t = 0; t < 2; t += TICK) stepRev(k, true, TICK);
  assert.ok(k.rev >= START.red && k.rev <= 1);
  for (let t = 0; t < 2.5; t += TICK) stepRev(k, false, TICK);
  assert.equal(k.rev, 0);
  const ev = [];
  for (let t = 0; t < 4.1; t += TICK) { stepRace(race); ev.push(...race.events.splice(0)); }
  assert.deepEqual(ev.map((e) => e.n ?? e.type), [3, 2, 1, 'go']);
});

test('partenza: la CPU brava parte meglio di quella scarsa, e ogni tanto qualcuno rompe il motore', () => {
  const tally = (skill) => {
    let sum = 0, bust = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = makeRng(seed), karts = [0, 1, 2, 3].map(() => createKart(0, EVEN, { ai: createAi(rng, skill) }));
      const race = createRace({ track, karts, seed });
      while (race.time < 0) stepRace(race);
      for (const e of race.events) if (e.type === 'launch') sum += e.level; else if (e.type === 'stall') bust++;
    }
    return { mean: sum / 240, bust: bust / 240 };
  };
  const easy = tally(0.3), hard = tally(0.95);
  assert.ok(hard.mean > easy.mean + 0.4, `${hard.mean} ${easy.mean}`);
  assert.ok(easy.bust > 0 && easy.bust < 0.15 && hard.bust < 0.08, `${easy.bust} ${hard.bust}`);
});

test('fulmine: chi viene colpito va in testacoda e perde quasi tutta la velocità', () => {
  const race = lineUp(3);
  const [a, , c] = race.order;
  a.v = 30;
  give(race, c, 'lightning');
  assert.ok(a.spin > 0 && a.shrink > 0);
  run(race, 1);
  assert.ok(a.v < 5, `${a.v}`);
});
