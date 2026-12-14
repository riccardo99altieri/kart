import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRIFT, ITEM, STAT_POINTS, STEER, TICK, TRICK } from '../src/sim/config.js';
import { ITEMS, rollItem, useItem } from '../src/sim/items.js';
import { canCueTrick, collideKarts, createKart, hitKart, jump, requestTrick, stepKart, boost } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { buildLook, buildParams, pointsUsed, sanitizeBuild } from '../src/sim/stats.js';
import { makeRng, wrapAngle } from '../src/sim/util.js';
import { checkKart } from '../tools/check-kart.mjs';
import { runRace, track } from '../tools/sim.mjs';
import { buildTrack } from '../src/sim/track.js';
import { EIGHT, PEAK, TRACKS } from '../src/sim/tracks.js';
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
  assert.deepEqual(sanitizeBuild(EVEN), EVEN);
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
  const any = () => sanitizeBuild({ weight: rng() * 11, speed: rng() * 11, accel: rng() * 11, drift: 20 });
  for (let s = 1; s <= 100; s++) {
    const race = runRace(Array.from({ length: 8 }, any), { seed: s, skill: s % 2 ? 0.3 : 0.9, onStep: (r) => {
      for (const k of r.karts) if (!(track.wallDist(k.x, k.z) < 0.5)) assert.fail(`kart fuori dal muro, seme ${s}`);
    } });
    assert.equal(race.finished, 8, `seme ${s}`);
  }
});

test('il modello del kart rispetta le specifiche', () => {
  assert.deepEqual(checkKart('assets/kart-basico.glb').problems, []);
});

test('ogni circuito si costruisce e si corre: nessuno resta fuori dal mondo', () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    assert.ok(t.length > 400 && t.length < 2000, `${def.id}: giro di ${Math.round(t.length)} m`);
    for (let seed = 1; seed <= 3; seed++) {
      const rng = makeRng(seed * 31 + 7);
      const karts = Array.from({ length: 8 }, () => createKart(0, EVEN, { ai: createAi(rng, 0.8) }));
      const race = createRace({ track: t, karts, seed, countdown: 0 });
      while (race.finished < karts.length && race.time < 400) {
        stepRace(race);
        race.events.length = 0;
        for (const k of karts) {
          if (k.air || t.inGap(k.x, k.z)) continue;
          assert.ok(t.wallDist(k.x, k.z) < 1, `${def.id}: kart fuori dal muro, seme ${seed}`);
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
