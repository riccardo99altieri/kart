// Fotografia binaria della gara: chi ospita la manda agli amici 20 volte al secondo, loro ripartono da lì.
// Ci sta tutto quello che serve a continuare la simulazione, non solo a disegnarla.
import { placeThwomp } from '../sim/hazards.js';
import { ITEMS } from '../sim/items.js';

const TYPES = Object.keys(ITEMS);
const LASERS = ['green', 'red', 'blue'];
const PHASES = ['hover', 'warn', 'slam', 'rest', 'rise'];

const FLOATS = [
  'x', 'y', 'z', 'vy', 'gy', 'h', 'mh', 'v', 'ex', 'ez', 'steer', 'omega', 'slide', 'slope', 'roadA', 'roadSlope', 'roadBank', 'airCos',
  'boostMul', 's', 'lat', 'cut', 'prog', 'charge', 'trickT', 'shrinkMax', 'shieldMax', 'finish', 'rev', 'revV',
];
/** Conti alla rovescia in secondi: bastano i millesimi. */
const TIMERS = [
  'boostT', 'stall', 'spin', 'immune', 'shrink', 'energy', 'plane', 'plug', 'tyres', 'shield', 'shieldGrace',
  'trickBuf', 'trickCool', 'roulette', 'padT', 'stuck', 'wrong', 'scrape', 'flat',
];
const SMALL = ['dir', 'driftDir', 'level', 'hops', 'shieldHits', 'trickStyle', 'trickDir', 'rank', 'lap', 'section'];
const FLAGS = ['driftCmd', 'drifting', 'boostSafe', 'trickAir', 'tricking', 'offroad', 'air', 'void'];
const AI = 1 << 8, SAFE = 1 << 9, CANNON = 1 << 10, DROP = 1 << 11, DRONE = 1 << 12, LOOP = 1 << 13, TOSS = 1 << 14;
const KIND = { cannon: CANNON, drop: DROP, drone: DRONE, loop: LOOP, toss: TOSS };
const FLIGHT = {
  cannon: ['u', 'lat0', 'v'],
  drop: ['u', 'T', 'v', 'x0', 'z0', 'Y0', 'gy0', 'vx0', 'vz0', 'dh', 'x1', 'z1', 'Y1', 'vx1', 'vz1', 'a1', 'i1'],
  drone: ['t', 'T', 'x0', 'z0', 'Y0', 'a0', 'x1', 'z1', 'Y1', 'a1', 's1', 'cut1'],
  loop: ['u', 'lat', 'rx', 'rz', 'nx', 'ny', 'nz'],
  toss: ['t', 'vx', 'vy', 'vz'],
};
const THWOMP = ['dropY', 'timer', 'bobT', 'stun'];
const PATROL = ['x', 'y', 'z', 'a', 'walkT', 'stun'];
const OIL = ['x', 'y', 'z', 't', 'air', 'vx', 'vz'];
const LASER = ['x', 'y', 'z', 'a', 'speed', 't', 'dive', 'cruise', 'lu', 'll'];

export const SNAPSHOT = 2; // primo byte del pacchetto
const ACK_AT = 2;

class Writer {
  constructor() { this.buf = new ArrayBuffer(8192); this.view = new DataView(this.buf); this.at = 0; }
  u8(v) { this.view.setUint8(this.at, v); this.at += 1; }
  i8(v) { this.view.setInt8(this.at, v); this.at += 1; }
  u16(v) { this.view.setUint16(this.at, v); this.at += 2; }
  i16(v) { this.view.setInt16(this.at, v); this.at += 2; }
  u32(v) { this.view.setUint32(this.at, v); this.at += 4; }
  f32(v) { this.view.setFloat32(this.at, v); this.at += 4; }
  f64(v) { this.view.setFloat64(this.at, v); this.at += 8; }
  /** Secondi -> millesimi, per eccesso: un conto ancora aperto non deve arrivare già finito. */
  ms(v) { this.u16(Math.min(65535, Math.ceil(v * 1000 - 1e-6))); }
}

class Reader {
  constructor(buf) { this.view = new DataView(buf); this.at = 0; }
  u8() { return this.view.getUint8(this.at++); }
  i8() { return this.view.getInt8(this.at++); }
  u16() { this.at += 2; return this.view.getUint16(this.at - 2); }
  i16() { this.at += 2; return this.view.getInt16(this.at - 2); }
  u32() { this.at += 4; return this.view.getUint32(this.at - 4); }
  f32() { this.at += 4; return this.view.getFloat32(this.at - 4); }
  f64() { this.at += 8; return this.view.getFloat64(this.at - 8); }
  ms() { return this.u16() / 1000; }
}

const writer = new Writer();

/** Scrive lo stato della gara. La conferma dei comandi cambia per ogni amico: la mette `withAck`. */
export function writeSnapshot(race, raceId, tick) {
  const w = writer;
  w.at = 0;
  w.u8(SNAPSHOT); w.u8(raceId); w.u32(0); w.u32(tick);
  w.f64(race.time); w.u32(race.nextId); w.u8(race.finished);

  for (const k of race.karts) {
    let flags = 0;
    FLAGS.forEach((f, i) => { if (k[f]) flags |= 1 << i; });
    if (k.ai) flags |= AI;
    if (k.safe) flags |= SAFE;
    if (k.flight) flags |= KIND[k.flight.kind];
    w.u16(flags);
    for (const f of FLOATS) w.f32(k[f]);
    for (const f of TIMERS) w.ms(k[f]);
    for (const f of SMALL) w.i8(k[f]);
    w.i16(k.idx);
    w.u8(k.stats.tricks & 255);
    w.u8(k.item ? TYPES.indexOf(k.item.type) : 255);
    w.u8(k.item ? k.item.count : 0);
    if (k.safe) { w.f32(k.safe.s); w.f32(k.safe.cut); }
    if (k.flight) for (const f of FLIGHT[k.flight.kind]) w.f32(k.flight[f]);
  }

  const cool = race.boxes.flatMap((b, i) => (b.cool > 0 ? [[i, b.cool]] : []));
  w.u8(cool.length);
  for (const [i, t] of cool) { w.u8(i); w.ms(t); }

  w.u8(race.oils.length);
  for (const o of race.oils) { w.u32(o.id); w.i8(o.owner); w.u8(o.lob ? 1 : 0); for (const f of OIL) w.f32(o[f] ?? 0); }

  w.u8(race.lasers.length);
  for (const l of race.lasers) {
    w.u32(l.id); w.u8(LASERS.indexOf(l.type)); w.i8(l.owner); w.i8(l.target ?? -2); w.i8(l.bounces ?? -1); w.u8(l.straight ? 1 : 0); w.i16(l.idx);
    for (const f of LASER) w.f32(l[f] ?? NaN);
  }

  w.ms(Math.max(0, ...race.track.barriers.map((b) => b.broken ?? 0))); // i pezzi del guardrail si rompono tutti insieme
  const broken = race.obstacles.flatMap((o, i) => (o.broken > 0 ? [[i, o.broken]] : []));
  w.u8(broken.length);
  for (const [i, t] of broken) { w.u8(i); w.ms(t); }
  for (const e of race.enemies) {
    if (e.kind === 'thwomp') {
      w.u8(PHASES.indexOf(e.phase));
      for (const f of THWOMP) w.f32(e[f]);
    } else {
      w.u8(e.wpIdx); w.i8(e.dir);
      for (const f of PATROL) w.f32(e[f]);
    }
  }
  return w.buf.slice(0, w.at);
}

/** Copia della fotografia con l'ultimo comando dell'amico già entrato in gara. */
export function withAck(snap, ack) {
  const copy = snap.slice(0);
  new DataView(copy).setUint32(ACK_AT, ack);
  return copy;
}

export function readHeader(buf) {
  const r = new Reader(buf);
  r.u8();
  return { raceId: r.u8(), ack: r.u32(), tick: r.u32() };
}

/** Rimette la gara esattamente com'era nella fotografia. */
export function applySnapshot(race, buf) {
  const r = new Reader(buf);
  r.at = 10;
  race.time = r.f64(); race.nextId = r.u32(); race.finished = r.u8();

  for (const k of race.karts) {
    const flags = r.u16();
    FLAGS.forEach((f, i) => { k[f] = !!(flags & (1 << i)); });
    k.auto = !!(flags & AI); // lo guida la CPU di chi ospita
    for (const f of FLOATS) k[f] = r.f32();
    for (const f of TIMERS) k[f] = r.ms();
    for (const f of SMALL) k[f] = r.i8();
    k.idx = r.i16();
    k.stats.tricks = r.u8();
    const type = r.u8(), count = r.u8();
    k.item = type === 255 ? null : { type: TYPES[type], count };
    k.safe = flags & SAFE ? { s: r.f32(), cut: r.f32() } : null;
    k.flight = null;
    const kind = Object.keys(KIND).find((q) => flags & KIND[q]);
    if (kind) {
      k.flight = { kind };
      for (const f of FLIGHT[kind]) k.flight[f] = r.f32();
    }
    k.splits.length = 0;
  }
  race.order.sort((a, b) => a.rank - b.rank);

  for (const b of race.boxes) b.cool = 0;
  for (let n = r.u8(); n > 0; n--) { const i = r.u8(); race.boxes[i].cool = r.ms(); }

  race.oils = [];
  for (let n = r.u8(); n > 0; n--) {
    const o = { id: r.u32(), owner: r.i8(), lob: !!r.u8() };
    for (const f of OIL) o[f] = r.f32();
    race.oils.push(o);
  }

  race.lasers = [];
  for (let n = r.u8(); n > 0; n--) {
    const l = { id: r.u32(), type: LASERS[r.u8()], owner: r.i8() };
    const target = r.i8(), bounces = r.i8(), straight = r.u8();
    if (target > -2) l.target = target;
    if (bounces >= 0) l.bounces = bounces;
    if (straight) l.straight = true;
    l.idx = r.i16();
    for (const f of LASER) { const v = r.f32(); if (!Number.isNaN(v)) l[f] = v; }
    race.lasers.push(l);
  }

  const gap = r.ms();
  for (const b of race.track.barriers) if (b.fragile) b.broken = gap;
  for (const o of race.obstacles) o.broken = 0;
  for (let n = r.u8(); n > 0; n--) { const i = r.u8(); race.obstacles[i].broken = r.ms(); }
  for (const e of race.enemies) {
    if (e.kind === 'thwomp') {
      e.phase = PHASES[r.u8()];
      for (const f of THWOMP) e[f] = r.f32();
      e.shake = e.phase === 'warn' && e.stun <= 0 ? 1 : 0;
      e.y = e.baseY + e.dropY;
      placeThwomp(e);
    } else {
      e.wpIdx = r.u8(); e.dir = r.i8();
      for (const f of PATROL) e[f] = r.f32();
    }
  }
}
