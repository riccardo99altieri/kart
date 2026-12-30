import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAi } from '../src/sim/ai.js';
import { TICK } from '../src/sim/config.js';
import { createKart } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { buildTrack } from '../src/sim/track.js';
import { TRACKS } from '../src/sim/tracks.js';
import { makeRng } from '../src/sim/util.js';
import { GuestNet, HostNet, NO_INPUT, readInputs, writeInputs } from '../src/net/netplay.js';
import { applySnapshot, writeSnapshot } from '../src/net/snapshot.js';
import { GuestRoom, HostRoom, makeGrid, REASONS } from '../src/net/room.js';
import { autoDrive } from '../src/devdrive.js';

const EVEN = { weight: 5, speed: 5, accel: 5, drift: 5 };
// ogni telefono ha la sua copia del circuito (il guardrail fragile tiene lo stato lì dentro)
const tracks = new Map();
const trackOf = (id, copy) => {
  const key = `${id}${copy}`;
  if (!tracks.has(key)) tracks.set(key, buildTrack(TRACKS.find((t) => t.id === id)));
  return tracks.get(key);
};

function raceFrom(grid, slot, copy, isHost) {
  const rng = makeRng(grid.seed);
  const karts = grid.karts.map((g) => {
    const k = createKart(0, g.build, { name: g.name, color: g.color, slot: g.slot, human: g.human });
    if (!g.human) {
      k.p.vmax *= g.pace;
      if (isHost) k.ai = createAi(rng, g.skill);
    }
    return k;
  });
  const race = createRace({ track: trackOf(grid.track, copy), karts, seed: grid.seed });
  return { race, me: karts.find((k) => k.slot === slot) };
}

/** Chi ospita e un amico, con una rete che ritarda e perde pacchetti. */
function netGame({ track = 'otto', delay = 4, jitter = 2, loss = 0.05, cpu = 'normal', seed = 5 } = {}) {
  const rng = makeRng(seed * 7 + 1);
  const players = [{ slot: 0, name: 'Anna', build: EVEN }, { slot: 1, name: 'Bea', build: EVEN }];
  const grid = makeGrid({ players, settings: { track, cpu }, seed, raceId: 3 });
  const h = raceFrom(grid, 0, 'H', true), g = raceFrom(grid, 1, 'G', false);
  let now = 0;
  const mail = [];
  const g2 = { loss, cut: false };
  const post = (fn, safe) => {
    if (g2.cut || (!safe && rng() < g2.loss)) return;
    mail.push({ at: now + delay + Math.floor(rng() * (jitter + 1)), fn });
  };
  const host = new HostNet(h.race, h.me, 3);
  const guest = new GuestNet(g.race, g.me, 3, { sendFast: (b) => post(() => host.onInput(1, b)) });
  host.seat(1, { send: (text) => { const m = JSON.parse(text); post(() => guest.onEvents(m.r, m.e), true); }, sendFast: (b) => post(() => guest.onFast(b)) });
  host.running = true;
  post(() => { guest.running = true; }, true);
  const seen = { host: [], guest: [] };
  const game = {
    host, guest, h, g, net: g2, seen,
    run(secs, { hostDrive = autoDrive, guestDrive = autoDrive, each } = {}) {
      const cmd = (drive, me, race) => {
        if (!drive) return NO_INPUT;
        const c = drive(me, race);
        return typeof c === 'object' ? { ...NO_INPUT, ...c } : { ...NO_INPUT, dir: c };
      };
      for (let t = 0; t < secs; t += TICK) {
        now++;
        for (let i = 0; i < mail.length; i++) if (mail[i].at <= now) mail.splice(i--, 1)[0].fn();
        seen.host.push(...host.step(cmd(hostDrive, h.me, h.race)));
        seen.guest.push(...guest.step(cmd(guestDrive, g.me, g.race)));
        guest.flush();
        each?.();
      }
    },
  };
  return game;
}

test('rete: i comandi attraversano il pacchetto senza cambiare', () => {
  const pending = [{ seq: 7, dir: -1, drift: true, item: 2, trick: false, gas: true }, { seq: 8, dir: 1, drift: false, item: 0, trick: true, gas: false }, { seq: 9, ...NO_INPUT }];
  assert.deepEqual(readInputs(writeInputs(4, pending)), { raceId: 4, list: pending });
  assert.equal(readInputs(new ArrayBuffer(3)), null);
});

test('rete: la fotografia rimette in moto la stessa gara, su tutti i circuiti', () => {
  for (const t of TRACKS) {
    const grid = makeGrid({ players: [], settings: { track: t.id, cpu: 'hard' }, seed: 11, raceId: 1 });
    const a = raceFrom(grid, -1, 'H', true).race, b = raceFrom(grid, -1, 'G', false).race;
    b.guest = true;
    let biggest = 0, worst = 0;
    for (let i = 0; i < 90 / TICK; i++) {
      stepRace(a);
      a.events.length = 0;
      if (i % 97) continue;
      const snap = writeSnapshot(a, 1, i);
      biggest = Math.max(biggest, snap.byteLength);
      applySnapshot(b, snap);
      assert.deepEqual(new Uint8Array(writeSnapshot(b, 1, i)).slice(0, 23), new Uint8Array(snap).slice(0, 23));
      assert.deepEqual(b.karts.map((k) => [k.item?.type, k.rank, k.lap, !!k.flight, k.air]), a.karts.map((k) => [k.item?.type, k.rank, k.lap, !!k.flight, k.air]));
      assert.deepEqual([b.oils.length, b.lasers.length], [a.oils.length, a.lasers.length]);
      a.karts.forEach((k, j) => { worst = Math.max(worst, Math.hypot(k.x - b.karts[j].x, k.z - b.karts[j].z)); });
      stepRace(b);
      b.events.length = 0;
    }
    assert.ok(worst < 0.001, `${t.id}: ${worst}`);
    assert.ok(biggest < 3500, `${t.id}: ${biggest} byte`);
  }
});

test('rete: chi è appeso al drone lo è anche sul telefono degli amici, e torna in pista nello stesso punto', () => {
  const grid = makeGrid({ players: [], settings: { track: 'lungolargo', cpu: 'hard' }, seed: 5, raceId: 1 });
  const a = raceFrom(grid, -1, 'H', true).race, b = raceFrom(grid, -1, 'G', false).race;
  b.guest = true;
  for (let i = 0; i < 6 / TICK; i++) stepRace(a);
  const k = a.karts[0], p = a.track.at(500, 0), side = a.track.at(500, 40);
  Object.assign(k, { x: side.x, z: side.z, gy: p.y, y: -23, s: 500, prog: 500, lat: 40, idx: -1, air: true, void: true, vy: -30, safe: { s: 500, cut: -1 } });
  for (let i = 0; i < 1 / TICK; i++) stepRace(a);
  assert.equal(k.flight?.kind, 'drone');
  applySnapshot(b, writeSnapshot(a, 1, 1));
  const g = b.karts[0];
  assert.equal(g.flight?.kind, 'drone');
  for (let i = 0; i < 3 / TICK && k.flight; i++) { stepRace(a); stepRace(b); }
  assert.ok(!k.flight && !g.flight, 'posati entrambi');
  assert.ok(Math.hypot(k.x - g.x, k.gy + k.y - g.gy - g.y, k.z - g.z) < 0.05);
});

test('rete: con ritardo e pacchetti persi la previsione resta vicina alla gara vera', () => {
  for (const t of TRACKS) {
    const game = netGame({ track: t.id });
    const errs = [];
    game.run(60, { each: () => { if (game.h.race.time > 1) errs.push(game.guest.corrections); } });
    errs.sort((a, b) => a - b);
    const p50 = errs[errs.length >> 1], p95 = errs[Math.floor(errs.length * 0.95)];
    console.log(`  ${t.id}: correzione del proprio kart, metà delle volte sotto ${p50.toFixed(3)} m, 95% sotto ${p95.toFixed(2)} m; anticipo ${game.guest.pending.length} passi`);
    assert.ok(p50 < 0.25, `${t.id}: mediana ${p50}`);
    assert.ok(p95 < 3.5, `${t.id}: 95% ${p95}`);
    assert.ok(game.g.me.prog > 400, 'l\'amico corre davvero');
    assert.ok(game.guest.pending.length < 25);
  }
});

test('rete: i comandi dell\'amico muovono il suo kart nella gara vera', () => {
  const game = netGame({ cpu: 'none', loss: 0 });
  const mine = game.h.race.karts.find((k) => k.slot === 1);
  game.run(8);
  assert.ok(mine.prog > 60);
  assert.equal(mine.ai, null);
  mine.item = { type: 'nitro', count: 1 };
  game.run(0.4);
  assert.equal(game.g.me.item?.type, 'nitro');
  game.seen.host.length = game.seen.guest.length = 0;
  let sent = false;
  game.run(0.8, { guestDrive: (m, r) => { const c = autoDrive(m, r); const base = typeof c === 'object' ? c : { dir: c }; const item = sent ? 0 : 1; sent = true; return { ...base, item }; } });
  const uses = (list) => list.filter((e) => e.type === 'use' && e.kart === game.g.me.id).length;
  assert.equal(uses(game.seen.host), 1, 'usato una volta sola');
  assert.equal(uses(game.seen.guest), 1, 'e mostrato una volta sola');
  assert.equal(mine.item, null);
  assert.equal(game.g.me.item, null);
});

test('rete: gara intera, stesso ordine d\'arrivo e stessi tempi per tutti', () => {
  const game = netGame({ track: 'otto', seed: 9 });
  let guard = 0;
  while (game.h.race.karts.some((k) => k.human && !k.finish) && guard++ < 60) game.run(5);
  game.run(1);
  const list = (race) => race.karts.filter((k) => k.human).map((k) => [k.name, k.finish.toFixed(2), k.rank]);
  assert.ok(game.h.race.karts.filter((k) => k.human).every((k) => k.finish));
  assert.deepEqual(list(game.g.race), list(game.h.race));
  const mine = (type) => game.seen.guest.filter((e) => e.type === type && e.kart === game.g.me.id).length;
  assert.equal(mine('finish'), 1);
  assert.equal(mine('lap'), 2);
  assert.equal(game.seen.guest.filter((e) => e.type === 'go').length, 1);
  assert.equal(game.seen.guest.filter((e) => e.type === 'count').length, 3);
});

test('rete: la partenza col gas dà lo stesso risultato a chi ospita e all\'amico', () => {
  for (const [name, want, drive] of [
    ['verde scuro', 'launch', (me) => ({ dir: 0, gas: me.rev + me.revV * 0.15 < 0.76 })],
    ['rosso', 'stall', () => ({ dir: 0, gas: true })],
  ]) {
    const game = netGame({ seed: 4 });
    game.run(4.8, { guestDrive: drive });
    let still = 0;
    game.run(1.2, { guestDrive: () => 0, each: () => { still = Math.max(still, game.h.race.karts.find((k) => k.slot === 1).stall); } });
    const id = game.g.me.id;
    for (const side of ['guest', 'host']) {
      const mine = game.seen[side].filter((e) => ['launch', 'stall'].includes(e.type) && e.kart === id);
      assert.deepEqual(mine.map((e) => e.type), [want], `${name}, ${side}`);
      if (want === 'launch') assert.equal(mine[0].level, 3);
    }
    assert.equal(still > 0, want === 'stall');
  }
});

test('rete: se l\'amico sparisce guida la CPU, se torna riprende i comandi', () => {
  const game = netGame({ loss: 0 });
  const mine = game.h.race.karts.find((k) => k.slot === 1);
  game.run(6);
  game.net.cut = true;
  game.run(3);
  assert.ok(mine.ai, 'guida la CPU');
  assert.ok(game.guest.stalled, 'l\'amico si ferma ad aspettare invece di correre da solo');
  const before = mine.prog;
  game.run(3);
  assert.ok(mine.prog > before + 30);
  game.net.cut = false;
  game.run(1.5);
  assert.equal(mine.ai, null);
  assert.ok(!game.guest.stalled);
  assert.ok(Math.abs(game.g.me.prog - mine.prog) < 20);
});

// --- la stanza ---

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
/** Coppia di collegamenti che si parlano, con le stesse regole di quelli veri. */
function wire() {
  const make = () => ({ onMessage() {}, onFast() {}, onClose() {} });
  const a = make(), b = make();
  let open = true;
  const join = (x, y) => {
    x.send = (m) => { const text = typeof m === 'string' ? m : JSON.stringify(m); if (open) queueMicrotask(() => y.onMessage(JSON.parse(text))); };
    x.sendFast = (buf) => { if (open) queueMicrotask(() => y.onFast(buf)); };
    x.close = () => { if (!open) return; open = false; x.onClose(); y.onClose(); };
  };
  join(a, b);
  join(b, a);
  return [a, b];
}
function hostRoom(extra = {}) {
  const log = [];
  const room = new HostRoom({ code: 'ABCDE', me: { pid: 'h', name: 'Anna', build: EVEN }, settings: { track: 'otto', cpu: 'normal' }, on: { change() {}, start: (g) => log.push(g), notice() {}, ...extra } });
  return { room, log };
}
function guestRoom(host, pid, name) {
  const log = { starts: [], end: null, links: [] };
  const room = new GuestRoom({
    code: 'ABCDE', me: { pid, name, build: EVEN }, retryEvery: 5, retryFor: 40,
    connect: async () => {
      if (host.gone) throw Object.assign(new Error(), { kind: 'missing' });
      const [a, b] = wire();
      log.links.push(b);
      host.room.addLink(a);
      return b;
    },
    on: { change() {}, status() {}, start: (g) => log.starts.push(g), end: (why) => (log.end = why) },
  });
  return { room, log };
}

test('stanza: si entra, si vede chi c\'è, si parte quando tutti hanno caricato', async () => {
  const host = hostRoom();
  const bea = guestRoom(host, 'b', '  Bea <b>  ');
  await bea.room.join();
  await tick();
  assert.deepEqual(bea.room.state.players.map((p) => p.name), ['Anna', 'Bea <b>']);
  assert.equal(bea.room.slot, 1);
  assert.ok(!JSON.stringify(bea.room.state).includes('pid'), 'l\'identità degli altri non si manda in giro');

  host.room.start();
  await tick();
  const grid = bea.log.starts[0];
  assert.deepEqual(grid, host.log[0]);
  assert.equal(grid.karts.length, 8);
  assert.equal(grid.karts.filter((k) => k.human).length, 2);
  assert.equal(new Set(grid.karts.map((k) => k.color)).size, 8);

  const h = raceFrom(grid, 0, 'H', true);
  const net = new HostNet(h.race, h.me, grid.raceId);
  host.room.attach(net);
  await tick();
  assert.ok(!net.running, 'si aspetta chi sta caricando');
  assert.deepEqual(host.room.missing, ['Bea <b>']);
  assert.deepEqual(bea.room.missing, ['Bea <b>']);
  const g = raceFrom(grid, 1, 'G', false);
  const gnet = new GuestNet(g.race, g.me, grid.raceId, bea.room.link);
  bea.room.attach(gnet);
  await tick();
  assert.ok(net.running && gnet.running);
  assert.deepEqual(host.room.missing, []);

  // cade e torna: ritrova posto, gara e via
  bea.log.links[0].close();
  await tick(20);
  assert.equal(bea.log.starts.length, 2);
  assert.equal(bea.room.slot, 1);
  const g2 = new GuestNet(g.race, g.me, grid.raceId, bea.room.link);
  bea.room.attach(g2);
  await tick();
  assert.ok(g2.running && net.seats.has(1));

  host.room.lobby();
  await tick();
  assert.equal(bea.room.state.phase, 'lobby');
  host.room.close();
  await tick();
  assert.equal(bea.log.end, REASONS.host);
});

test('stanza: piena, versione diversa, codice sbagliato', async () => {
  const host = hostRoom();
  const friends = Array.from({ length: 8 }, (_, i) => guestRoom(host, `p${i}`, `P${i}`));
  for (const f of friends) await f.room.join();
  await tick();
  assert.equal(host.room.players.length, 8);
  assert.equal(friends[7].log.end, REASONS.full);

  friends[0].room.close();
  await tick();
  assert.equal(host.room.players.length, 7);
  const [a, b] = wire();
  let answer;
  b.onMessage = (m) => (answer = m);
  host.room.addLink(a);
  b.send({ t: 'hello', v: 'vecchia', pid: 'x', name: 'X', build: EVEN });
  await tick();
  assert.equal(answer.why, 'version');

  host.gone = true;
  const lost = guestRoom(host, 'z', 'Zoe');
  await lost.room.join();
  assert.equal(lost.log.end, REASONS.missing);
  host.room.close();
});
