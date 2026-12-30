// La gara in rete, senza grafica e senza sapere come viaggiano i pacchetti.
// Chi ospita fa correre la gara vera. Gli amici la fanno correre anche da loro, in anticipo, così il proprio
// kart risponde subito: a ogni fotografia ripartono da quella e rigiocano i comandi non ancora confermati.
import { createAi } from '../sim/ai.js';
import { STEER, TICK } from '../sim/config.js';
import { requestTrick } from '../sim/kart.js';
import { stepRace, useItem } from '../sim/race.js';
import { stepRev } from '../sim/start.js';
import { wrapAngle } from '../sim/util.js';
import { applySnapshot, readHeader, SNAPSHOT, withAck, writeSnapshot } from './snapshot.js';

export const INPUT = 1; // primo byte del pacchetto coi comandi
const SNAP_EVERY = 3; // passi tra due fotografie: 20 al secondo
const SPARE = 2; // comandi di riserva in coda, contro i ritardi irregolari
const QUEUE_MAX = 30;
const RELEASE = 20; // passi senza comandi dopo cui si lascia lo sterzo
const AUTOPILOT = 90; // ...e dopo cui guida la CPU
const MAX_AHEAD = 50; // passi di anticipo massimi: oltre, la connessione è ferma e si aspetta
const ERR_DECAY = Math.exp(-10 * TICK); // le correzioni si vedono scivolare, non scattare
const ERR_MAX = 9; // oltre questi metri si salta e basta

export const NO_INPUT = { dir: 0, drift: false, item: 0, trick: false, gas: false };

/** Comandi di un pilota per un passo. `item`: 0 niente, 1 usa lo strumento, 2 lancialo all'indietro, 3 in avanti. `gas`: acceleratore, conta solo prima del via. */
export function applyInput(race, k, { dir, drift, item, trick, gas }) {
  k.dir = dir;
  k.driftCmd = drift;
  if (race.time < 0) {
    stepRev(k, gas, TICK);
    return aimBeforeStart(k);
  }
  if (race.time === 0) return;
  if (item) useItem(race, k, item === 2, item === 3);
  if (trick) requestTrick(k);
}

/** Durante il conto alla rovescia le ruote si possono già girare. */
function aimBeforeStart(k) {
  if (k.dir) k.steer += (k.dir * 0.6 - k.steer) * (1 - Math.exp(-STEER.pressRate * TICK));
  else {
    k.steer *= Math.exp(-STEER.returnRate * TICK);
    if (Math.abs(k.steer) < 0.004) k.steer = 0;
  }
}

const pack = ({ dir, drift, item, trick, gas }) => (dir + 1) | (drift ? 4 : 0) | (item << 3) | (trick ? 32 : 0) | (gas ? 64 : 0);
const unpack = (b) => ({ dir: Math.min(1, (b & 3) - 1), drift: !!(b & 4), item: (b >> 3) & 3, trick: !!(b & 32), gas: !!(b & 64) });

/** Tutti i comandi non ancora confermati: se un pacchetto si perde, il prossimo li contiene di nuovo. */
export function writeInputs(raceId, pending) {
  const buf = new ArrayBuffer(7 + pending.length);
  const v = new DataView(buf);
  v.setUint8(0, INPUT);
  v.setUint8(1, raceId);
  v.setUint32(2, pending.at(-1)?.seq ?? 0);
  v.setUint8(6, pending.length);
  pending.forEach((p, i) => v.setUint8(7 + i, pack(p)));
  return buf;
}

export function readInputs(buf) {
  if (buf.byteLength < 7) return null;
  const v = new DataView(buf);
  const last = v.getUint32(2), n = v.getUint8(6);
  if (v.getUint8(0) !== INPUT || buf.byteLength !== 7 + n) return null;
  return { raceId: v.getUint8(1), list: Array.from({ length: n }, (_, i) => ({ seq: last - n + 1 + i, ...unpack(v.getUint8(7 + i)) })) };
}

/** Eventi che agli amici non servono: li calcolano da soli o non si vedono. */
const PRIVATE = new Set(['count', 'go', 'drift', 'pad']);
const round = (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

/** Chi ospita: la gara vera. */
export class HostNet {
  constructor(race, me, raceId) {
    Object.assign(this, { race, me, raceId, running: false, tick: 0, seats: new Map(), outbox: [], away: null });
  }

  /** Un amico ha caricato la gara; `link` è dove mandargli le cose. Se torna dopo una disconnessione riprende il suo kart. */
  seat(slot, link) {
    const kart = this.race.karts.find((k) => k.slot === slot);
    if (!kart) return;
    this.seats.set(slot, { kart, link, queue: [], queued: 0, ack: 0, last: NO_INPUT, quiet: 0, low: Infinity, n: 0, skip: 0, auto: kart.ai });
  }

  onInput(slot, buf) {
    const seat = this.seats.get(slot);
    const msg = seat && readInputs(buf);
    if (!msg || msg.raceId !== this.raceId) return;
    for (const c of msg.list) {
      if (c.seq <= seat.queued) continue;
      seat.queued = c.seq;
      seat.queue.push(c);
    }
  }

  /** Chi ospita ha nascosto il gioco: intanto guida la CPU. */
  setAway(on) {
    const { me } = this;
    if (on && !me.ai) me.ai = this.away = createAi(this.race.rng, 0.7);
    else if (!on && this.away) {
      if (me.ai === this.away && !me.finish) me.ai = null;
      this.away = null;
    }
  }

  step(cmd) {
    const { race, me } = this;
    if (!this.running) return [];
    // amici mai arrivati o caduti: il loro kart non resta fermo in mezzo alla pista
    for (const k of race.karts) if (k.human && k !== me && !k.ai && !this.seats.has(k.slot)) k.ai = createAi(race.rng, 0.7);
    for (const seat of this.seats.values()) this.feed(seat);
    if (!me.ai) applyInput(race, me, cmd);
    stepRace(race);
    const events = race.events.splice(0);
    for (const e of events) if (!PRIVATE.has(e.type)) this.outbox.push(e);
    if (++this.tick % SNAP_EVERY === 0) this.send();
    return events;
  }

  feed(seat) {
    const { race } = this;
    const { kart: k, queue: q } = seat;
    // se in coda avanzano sempre comandi, il ritardo è inutile: se ne consumano due per volta
    seat.low = Math.min(seat.low, q.length);
    if (++seat.n >= 60) {
      seat.skip = Math.max(0, seat.low - 1 - SPARE);
      seat.low = Infinity;
      seat.n = 0;
    }
    let cmd = null;
    const take = () => {
      const c = q.shift();
      cmd = cmd ? { ...c, item: c.item || cmd.item, trick: c.trick || cmd.trick } : c;
      seat.ack = c.seq;
    };
    if (q.length) {
      // coda troppo lunga (rete che si sblocca di colpo): si recupera tutto insieme
      let extra = q.length > QUEUE_MAX ? q.length - 1 - SPARE : seat.skip > 0 ? 1 : 0;
      if (seat.skip > 0) seat.skip--;
      for (take(); extra > 0 && q.length; extra--) take();
      seat.last = cmd;
      seat.quiet = 0;
      if (k.ai && k.ai === seat.auto && !k.finish) k.ai = seat.auto = null;
    } else {
      seat.quiet++;
      cmd = { ...(seat.quiet > RELEASE ? NO_INPUT : seat.last), item: 0, trick: false };
    }
    if (!k.ai && (k.finish || seat.quiet > AUTOPILOT)) k.ai = seat.auto = createAi(race.rng, 0.7);
    if (!k.ai) applyInput(race, k, cmd);
  }

  send() {
    if (!this.seats.size) { this.outbox.length = 0; return; }
    const snap = writeSnapshot(this.race, this.raceId, this.tick);
    const events = this.outbox.length ? JSON.stringify({ t: 'ev', r: this.raceId, e: this.outbox }, round) : null;
    this.outbox.length = 0;
    for (const { link, ack } of this.seats.values()) {
      if (events) link.send(events);
      link.sendFast(withAck(snap, ack));
    }
  }

  flush() {}
}

/** Eventi del proprio kart mostrati subito, senza aspettare la conferma. I colpi subiti li decide sempre chi ospita. */
const INSTANT = new Set([
  'drift', 'level', 'miniturbo', 'jump', 'trick', 'trickBoost', 'wall', 'pad', 'use', 'bump', 'cannon', 'landing', 'splash', 'fall',
  'loopIn', 'respawn', 'smash', 'box', 'planeEnd', 'lap', 'section', 'shockwave', 'shieldEnd', 'smashObstacle', 'hitEnemy', 'launch', 'stall',
]);
const ONCE = new Set(['lap', 'section', 'launch', 'stall']); // succedono una volta sola: una correzione può farli ripassare
const keyOf = (e) => (e.type === 'lap' ? `lap${e.lap}` : e.type === 'section' ? `section${e.section}` : e.type);

/** Un amico: gara prevista in anticipo e corretta dalle fotografie. */
export class GuestNet {
  constructor(race, me, raceId, link) {
    race.guest = true;
    Object.assign(this, { race, me, raceId, link, running: false, seq: 0, pending: [], snap: null, lastTick: -1, inbox: [], shown: new Map(), clock: 0, count: Math.ceil(-race.time), gone: false, stalled: false, corrections: 0 });
    for (const k of race.karts) k.err = { x: 0, y: 0, z: 0, h: 0, mh: 0 };
  }

  onFast(buf) {
    if (new DataView(buf).getUint8(0) !== SNAPSHOT) return;
    const head = readHeader(buf);
    if (head.raceId !== this.raceId || head.tick <= this.lastTick) return; // arrivata in ritardo: ce n'è già una più nuova
    this.lastTick = head.tick;
    this.snap = { buf, ...head };
  }

  onEvents(raceId, list) {
    if (raceId === this.raceId) this.inbox.push(...list);
  }

  step(cmd) {
    const { race } = this;
    if (!this.running) return [];
    this.clock += TICK;
    const out = this.inbox.splice(0).filter((e) => !this.alreadyShown(e));
    if (this.snap) this.reconcile();
    this.stalled = this.pending.length >= MAX_AHEAD;
    if (this.stalled) return out;
    const input = { seq: ++this.seq, ...cmd };
    this.pending.push(input);
    this.advance(input);
    for (const e of race.events) {
      if (!INSTANT.has(e.type) || !this.isMine(e)) continue;
      const key = keyOf(e);
      if (ONCE.has(e.type) && this.shown.has(key)) continue;
      this.shown.set(key, [...(this.shown.get(key) ?? []), this.clock]);
      out.push(e);
    }
    race.events.length = 0;
    this.countdown(out);
    for (const { err } of race.karts) for (const f in err) err[f] = Math.abs(err[f]) < 1e-4 ? 0 : err[f] * ERR_DECAY;
    return out;
  }

  isMine(e) {
    const { id } = this.me;
    return e.kart === id || (e.type === 'bump' && (e.a === id || e.b === id));
  }

  /** L'evento confermato da chi ospita è lo stesso già mostrato in anticipo? */
  alreadyShown(e) {
    if (!INSTANT.has(e.type) || !this.isMine(e)) return false;
    const key = keyOf(e);
    const once = ONCE.has(e.type);
    const times = (this.shown.get(key) ?? []).filter((t) => once || this.clock - t < 1.5);
    const hit = times.length > 0;
    if (!once) this.shown.set(key, times.slice(1));
    else if (!hit) this.shown.set(key, [this.clock]);
    return hit;
  }

  /** Il conto alla rovescia si conta qui: con le correzioni il tempo può saltare avanti o indietro di qualche passo. */
  countdown(out) {
    const { race } = this;
    if (race.time >= 0) {
      if (!this.gone && race.time < 1.5) out.push({ type: 'go' });
      this.gone = true;
      return;
    }
    const n = Math.ceil(-race.time);
    if (n >= this.count) return;
    this.count = n;
    if (n <= 3) out.push({ type: 'count', n });
  }

  advance(input) {
    const { race, me } = this;
    race.events.length = 0;
    if (!me.finish && !me.auto) applyInput(race, me, input);
    stepRace(race);
  }

  reconcile() {
    const { race, snap } = this;
    this.snap = null;
    const before = race.karts.map((k) => ({ x: k.x + k.err.x, y: k.y + k.gy + k.err.y, z: k.z + k.err.z, h: k.h + k.err.h, mh: k.mh + k.err.mh }));
    applySnapshot(race, snap.buf);
    this.pending = this.pending.filter((p) => p.seq > snap.ack);
    for (const p of this.pending) this.advance(p);
    race.events.length = 0;
    race.karts.forEach((k, i) => {
      const b = before[i];
      const err = { x: b.x - k.x, y: b.y - k.y - k.gy, z: b.z - k.z, h: wrapAngle(b.h - k.h), mh: wrapAngle(b.mh - k.mh) };
      const far = Math.hypot(err.x, err.y, err.z);
      if (k === this.me) this.corrections = far;
      k.err = far > ERR_MAX ? { x: 0, y: 0, z: 0, h: 0, mh: 0 } : err;
    });
  }

  /** Una volta per fotogramma: manda i comandi. */
  flush() {
    if (this.running && this.pending.length) this.link.sendFast(writeInputs(this.raceId, this.pending));
  }

  setAway() {} // se l'amico nasconde il gioco, chi ospita se ne accorge da solo
}
