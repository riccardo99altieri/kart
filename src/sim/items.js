import { ITEM } from './config.js';
import { hitHazardsByLaser } from './hazards.js';
import { absorbHit, boost, dropFromLoop, hitKart, isInvulnerable, jump, raiseShield, spinOut } from './kart.js';
import { segDist } from './track.js';
import { clamp, lerp, wrapAngle } from './util.js';

// Peso di estrazione lungo la classifica: [primo, metà gruppo, ultimo].
// I "tripli" sono voci a parte, così si regolano da soli.
// `back`: si può anche lanciare all'indietro (trascinando il pulsante verso il basso).
// `ahead`: si può anche lanciare in avanti (trascinando il pulsante verso l'alto).
export const ITEMS = {
  oil: { name: "Macchia d'olio", triple: true, ahead: true, odds: [34, 8, 0], odds3: [12, 6, 0] },
  green: { name: 'Laser verde', triple: true, back: true, odds: [28, 13, 2], odds3: [6, 8, 3] },
  red: { name: 'Laser rosso', triple: true, back: true, odds: [0, 17, 6], odds3: [0, 6, 9] },
  blue: { name: 'Laser blu', triple: true, odds: [0, 2, 5], odds3: [0, 0, 1.5] },
  nitro: { name: 'Nitro', triple: true, odds: [8, 15, 8], odds3: [0, 8, 15] },
  energy: { name: 'Energy drink', odds: [0, 2, 14] },
  plane: { name: 'Aereo', odds: [0, 0, 14] },
  spring: { name: 'Molle', odds: [6, 8, 4] },
  lightning: { name: 'Fulmine', odds: [0, 0.6, 6] },
  plug: { name: 'Candela viola', odds: [4, 7, 5] },
  tyres: { name: 'Gomme tassellate', odds: [5, 7, 4] },
  shield: { name: 'Scudo', odds: [9, 8, 4] },
  shield2: { name: 'Scudo forte', odds: [2.5, 2.5, 1.5] },
};

const oddsAt = ([a, b, c], f) => (f < 0.5 ? lerp(a, b, f * 2) : lerp(b, c, f * 2 - 1));

export function rollItem(rank, racers, rng) {
  const f = racers > 1 ? (rank - 1) / (racers - 1) : 0;
  const pool = [];
  let total = 0;
  for (const [type, d] of Object.entries(ITEMS)) {
    pool.push({ type, count: 1, w: oddsAt(d.odds, f) });
    if (d.triple) pool.push({ type, count: 3, w: oddsAt(d.odds3, f) });
  }
  // aereo solo per chi è davvero in fondo
  for (const e of pool) {
    if (e.type === 'plane' && rank <= racers * 0.6) e.w = 0;
    total += e.w;
  }
  let r = rng() * total;
  for (const e of pool) if ((r -= e.w) < 0) return { type: e.type, count: e.count };
  return { type: 'nitro', count: 1 };
}

const front = (k, d) => ({ x: k.x + Math.sin(k.h) * d, z: k.z + Math.cos(k.h) * d });

/** Lo strumento in mano si può lanciare anche all'indietro? */
export const canThrowBack = (item) => !!item && !!ITEMS[item.type]?.back;

/** Lo strumento in mano si può lanciare anche in avanti, invece di usarlo come sempre? */
export const canThrowAhead = (item) => !!item && !!ITEMS[item.type]?.ahead;

/**
 * Usa un'unità dello strumento in mano; `back` o `ahead`: lanciala all'indietro o in avanti
 * (se si può, altrimenti si usa normalmente).
 */
export function useItem(race, k, back = false, ahead = false) {
  if (!k.item || k.roulette > 0 || k.spin > 0 || k.plane > 0 || k.finish) return false;
  const type = k.item.type;
  // sparati dal cannone o in caduta dal ponte: aereo e molle aspettano l'atterraggio
  if (k.flight && (type === 'spring' || (type === 'plane' && k.flight.kind !== 'loop'))) return false;
  back = back && canThrowBack(k.item);
  ahead = ahead && canThrowAhead(k.item);
  (back ? BACK : ahead ? AHEAD : USE)[type](race, k);
  race.emit({ type: 'use', kart: k.id, item: type, back, ahead });
  if (--k.item.count <= 0) k.item = null;
  return true;
}

/** `back`: parte da dietro il kart e va nel verso opposto a dove guarda. */
const laser = (race, k, type, speed, extra, back = false) => {
  if (k.flight?.kind === 'loop' && type !== 'blue') {
    // sul giro della morte il laser corre sull'anello: `lu` e `ll` sono i metri percorsi e lo scarto di lato
    const l = { id: race.nextId++, type, owner: k.id, x: k.x, y: k.gy + 0.6, z: k.z, a: back ? wrapAngle(k.h + Math.PI) : k.h, speed, t: 0, idx: k.idx, ...extra, lu: k.flight.u + (back ? -2.4 : 2.4), ll: k.flight.lat };
    race.lasers.push(l);
    return;
  }
  const p = front(k, back ? -2.4 : 2.4);
  race.lasers.push({
    id: race.nextId++, type, owner: k.id, x: p.x, y: k.gy + 0.6, z: p.z, a: back ? wrapAngle(k.h + Math.PI) : k.h, speed, t: 0, idx: k.idx, ...extra,
  });
};

const USE = {
  oil(race, k) {
    const p = front(k, -2.8);
    if (k.flight?.kind === 'loop') {
      // sull'anello la macchia resta attaccata alla strada, anche a testa in giù
      const q = race.track.loop.at(k.flight.u - 2.8, k.flight.lat, 0.02);
      addOil(race, k, q);
      return;
    }
    if (race.track.wallDist(p.x, p.z, k.cut) > -0.5) Object.assign(p, { x: k.x, z: k.z });
    addOil(race, k, { x: p.x, y: k.gy + 0.02, z: p.z });
  },
  green: (race, k) => laser(race, k, 'green', ITEM.greenSpeed, { bounces: 0 }),
  red(race, k) {
    const ahead = race.order[k.rank - 2];
    laser(race, k, 'red', ITEM.redSpeed, { target: ahead && !ahead.finish ? ahead.id : -1 });
  },
  blue(race, k) {
    laser(race, k, 'blue', ITEM.blueSpeed, { target: blueTarget(race, k.id), dive: 0 });
  },
  nitro: (race, k) => boost(k, ITEM.nitro.t, ITEM.nitro.mul, true),
  energy(race, k) {
    k.energy = ITEM.energy.t;
    k.shrink = 0;
  },
  plane(race, k) {
    Object.assign(k, {
      plane: ITEM.plane.t, shrink: 0, drifting: false, driftDir: 0, slide: 0, omega: 0,
      driftCmd: false, charge: 0, level: 0, hops: 0, air: false, vy: 0,
      trickBuf: 0, trickAir: false, tricking: false, trickT: 0, trickCool: 0,
    });
  },
  spring(race, k) {
    k.hops = 2;
    jump(k, race.emit);
  },
  lightning(race, k) {
    const n = race.karts.length;
    for (const o of race.karts) {
      if (o === k || isInvulnerable(o)) continue;
      if (absorbHit(o, race.emit, k, 'lightning')) continue; // lo scudo para anche il fulmine
      // il primo resta piccolo più a lungo, l'ultimo quasi niente
      const f = n > 1 ? (o.rank - 1) / (n - 1) : 0;
      o.shrink = o.shrinkMax = lerp(ITEM.lightning.first, ITEM.lightning.last, f);
      o.item = null;
      o.roulette = 0;
      if (o.spin <= 0) spinOut(o); // testacoda, come per ogni altro colpo
      race.emit({ type: 'struck', kart: o.id, by: k.id });
      if (o.flight?.kind === 'loop') dropFromLoop(o, race.emit); // colpito sul giro della morte: giù
    }
  },
  plug: (race, k) => (k.plug = ITEM.plug.t),
  tyres: (race, k) => (k.tyres = ITEM.tyres.t),
  shield: (race, k) => raiseShield(k, 'shield'),
  shield2: (race, k) => raiseShield(k, 'shield2'),
};

/** Lanci all'indietro: il verde fa lo stesso di sempre, il rosso perde l'inseguimento e va dritto come un verde. */
const BACK = {
  green: (race, k) => laser(race, k, 'green', ITEM.greenSpeed, { bounces: 0 }, true),
  red: (race, k) => laser(race, k, 'red', ITEM.greenSpeed, { target: -1, straight: true, bounces: 0 }, true),
};

/** `air`: secondi di volo che restano (0 = per terra). `lob`: lanciata in avanti. */
function addOil(race, k, { x, y, z }, more) {
  race.oils.push({ id: race.nextId++, owner: k.id, x, y, z, t: 0, air: 0, vx: 0, vz: 0, lob: false, ...more });
  if (race.oils.length > 30) race.oils.shift();
}

/** Lanci in avanti: la macchia parte davanti al muso, fa una parabola e si spiaccica sulla strada. */
const AHEAD = {
  oil(race, k) {
    const loop = race.track.loop;
    if (k.flight?.kind === 'loop') {
      // sull'anello niente parabola: si attacca più avanti, o appena dopo l'uscita
      const u = k.flight.u + 16, lat = k.flight.lat;
      let q;
      if (u < loop.len) q = loop.at(u, lat, 0.02);
      else {
        const e = loop.exit, fx = Math.sin(loop.a), fz = Math.cos(loop.a), past = u - loop.len;
        q = { x: e.x + fx * past - fz * lat, y: e.y + 0.02, z: e.z + fz * past + fx * lat };
      }
      addOil(race, k, q, { lob: true });
      return;
    }
    const p = front(k, 1.5), v = Math.max(0, k.v) + ITEM.oilThrow.speed;
    const air = ITEM.oilThrow.t;
    addOil(race, k, { x: p.x, y: k.gy + oilHeight({ air }), z: p.z }, { air, vx: Math.sin(k.h) * v, vz: Math.cos(k.h) * v, lob: true, idx: k.idx });
  },
};

/** Quanto sta sopra la strada una macchia in volo: parte dalla mano del pilota e finisce a terra. */
export function oilHeight({ air }) {
  const left = air / ITEM.oilThrow.t, u = 1 - left;
  return left * 1.1 + 4 * u * left * ITEM.oilThrow.height;
}

/** Il blu cerca il primo; se è chi l'ha lanciato a essere primo, il secondo. */
function blueTarget(race, owner) {
  const t = race.order.find((o) => o.id !== owner && !o.finish);
  return t ? t.id : -1;
}

export function stepItems(race, dt) {
  const { track, karts, emit } = race;

  // blocchi strumento (anche mobili o sospesi in aria)
  for (const b of race.boxes) {
    if (b.moving) {
      const off = Math.sin(Math.max(0, race.time) * b.moveSpeed + (b.movePhase ?? 0)) * b.moveAmp;
      b.x = b.baseX + b.nx * off;
      b.z = b.baseZ + b.nz * off;
    }
    if (b.cool > 0) {
      b.cool -= dt;
      continue;
    }
    for (const k of karts) {
      if (k.finish) continue;
      if (b.aerial) {
        if ((k.x - b.x) ** 2 + (k.z - b.z) ** 2 > 6.5) continue;
        if (Math.abs((k.gy + k.y) - (b.y + 1.0)) > 3.0) continue;
      } else {
        if (k.y > 2.2 || (k.x - b.x) ** 2 + (k.z - b.z) ** 2 > 5.3) continue;
        if (b.y !== undefined && Math.abs(k.gy + k.y - b.y) > 4) continue; // un'altra strada sopra o sotto
      }
      b.cool = ITEM.boxRespawn;
      emit({ type: 'box', kart: k.id, x: b.x, y: b.y ?? 0, z: b.z });
      if (!k.item && k.roulette <= 0 && k.plane <= 0) k.roulette = ITEM.roulette;
      break;
    }
  }
  for (const k of karts) {
    if (k.roulette <= 0) continue;
    k.roulette -= dt;
    if (k.roulette <= 0 && race.guest) k.roulette = 0.001; // in rete lo strumento lo estrae chi ospita: la roulette gira finché non arriva
    else if (k.roulette <= 0) {
      k.roulette = 0;
      k.item = rollItem(k.rank, karts.length, race.rng);
      emit({ type: 'got', kart: k.id, item: k.item.type, count: k.item.count });
    }
  }

  // macchie d'olio
  for (const o of race.oils) {
    o.t += dt;
    if (o.air > 0) {
      flyOil(race, o, dt);
      continue;
    }
    if (o.t > ITEM.oilLife) o.dead = true;
    for (const k of karts) {
      if (o.dead || k.y > 0.6 || (o.owner === k.id && o.t < (o.lob ? ITEM.oilThrow.safe : 0.6))) continue;
      if (track.loop && Math.abs(k.gy + k.y - (o.y ?? 0)) > 2.2) continue; // la strada passa anche sopra e sotto
      if ((k.x - o.x) ** 2 + (k.z - o.z) ** 2 < ITEM.oilRadius ** 2) {
        o.dead = true;
        hitKart(k, emit, karts[o.owner], 'oil');
      }
    }
  }

  for (const l of race.lasers) stepLaser(race, l, dt);
  race.oils = race.oils.filter((o) => !o.dead);
  race.lasers = race.lasers.filter((l) => !l.dead);
}

/**
 * Quota della strada sotto a una cosa che vola (laser o macchia lanciata), a partire da quella dove stava (`y`);
 * `loc` è il punto della pista più vicino, `gap` dice se lì c'è il vuoto.
 */
function roadUnder(track, o, y) {
  const loc = track.locate(o.x, o.z, o.idx ?? -1, true, track.layers ? y : undefined);
  o.idx = loc.i;
  const gap = !!track.hasVoid && !track.surface(o.x, o.z, loc.s, loc.lat, loc.cut);
  let road = track.pipeAt && loc.cut >= 0 ? track.pipeAt(o.x, o.z).y : loc.cut >= 0 ? track.cutAt(loc.cut).y : track.heightAt(loc.s, loc.lat);
  road += track.rampAt?.(o.x, o.z, road)?.lift ?? 0; // sale sulle rampe come un kart
  return { loc, gap, y: road };
}

/** Muri e barriere a distanza minore di `r`: di quanto spostare `o` e in che direzione (null se è libero). */
function obstacleAt(track, o, loc, y, r) {
  let hit = null;
  const s = loc ? loc.s : (track.hasWallAt ? track.locate(o.x, o.z, o.idx).s : 0);
  const cut = loc ? loc.cut : -1;
  if (!track.noWalls && (!track.hasWallAt || track.hasWallAt(s, loc?.lat, cut))) {
    const d = track.wallDist(o.x, o.z, cut);
    if (d > -r) hit = { n: track.wallNormal(o.x, o.z, cut), depth: d + r };
  }
  for (const b of track.barriers) {
    if (b.broken > 0) continue;
    const q = segDist(o.x, o.z, b.a, b.b);
    const pen = b.r + r - q.d;
    if (pen > 0 && b.y0 !== undefined) {
      const base = b.y0 + ((b.y1 ?? b.y0) - b.y0) * q.t;
      if (y < base - 0.8 || y > base + b.h + 0.8) continue; // barriera a un'altra quota
    }
    if (pen > 0) hit = { n: { x: (o.x - q.px) / (q.d || 1), z: (o.z - q.pz) / (q.d || 1) }, depth: pen };
  }
  return hit;
}

/** La macchia in volo: va dritta, si ferma contro i muri, prende chi trova ad altezza di kart e poi si posa. */
function flyOil(race, o, dt) {
  const { track, karts, emit } = race;
  let ground = o.y - oilHeight(o);
  o.air = Math.max(0, o.air - dt);
  o.x += o.vx * dt;
  o.z += o.vz * dt;
  let under = null;
  if (!track.flat) {
    under = roadUnder(track, o, ground);
    ground = under.y;
  }
  const wall = obstacleAt(track, o, under?.loc, ground + 0.6, 1);
  if (wall) {
    // cade ai piedi del muro
    o.x += wall.n.x * wall.depth;
    o.z += wall.n.z * wall.depth;
    o.vx = o.vz = 0;
  }
  const height = oilHeight(o);
  o.y = ground + height;
  if (height < 1.8) {
    for (const k of karts) {
      if (o.dead || o.owner === k.id || Math.abs(k.gy + k.y - o.y) > 2) continue;
      if ((k.x - o.x) ** 2 + (k.z - o.z) ** 2 > (ITEM.oilRadius + 0.3) ** 2) continue;
      o.dead = true;
      hitKart(k, emit, karts[o.owner], 'oil');
    }
  }
  if (o.air > 0 || o.dead) return;
  if (under?.gap) {
    o.dead = true; // finita nel vuoto
    return;
  }
  o.y = ground + 0.02;
  o.t = 0; // la vita della macchia comincia quando tocca terra
}

function burst(race, l) {
  l.dead = true;
  race.emit({ type: 'burst', color: l.type, x: l.x, y: l.y, z: l.z });
}

function stepLaser(race, l, dt) {
  const { track, karts, emit } = race;
  l.t += dt;
  if (l.type === 'blue') return stepBlue(race, l, dt);
  // il rosso lanciato all'indietro (`straight`) non insegue nessuno: da qui in poi è un laser normale
  const homing = l.type === 'red' && !l.straight;
  if (track.loop && loopLaser(race, l, homing, dt)) return;
  if (homing) steerRed(race, l, dt);

  l.x += Math.sin(l.a) * l.speed * dt;
  l.z += Math.cos(l.a) * l.speed * dt;
  let loc = null;
  if (!track.flat) {
    // il laser segue la strada su e giù; sopra il vuoto si perde
    const under = roadUnder(track, l, l.y - 0.6);
    if (under.gap) return burst(race, l);
    loc = under.loc;
    l.y = under.y + 0.6;
  }

  const wall = obstacleAt(track, l, loc, l.y, 0.35);
  if (wall) {
    const { n, depth } = wall;
    if (homing || l.bounces >= ITEM.greenBounces) return burst(race, l);
    l.x += n.x * depth;
    l.z += n.z * depth;
    const fx = Math.sin(l.a), fz = Math.cos(l.a);
    const into = fx * n.x + fz * n.z;
    if (into < 0) {
      l.a = Math.atan2(fx - 2 * into * n.x, fz - 2 * into * n.z);
      l.bounces++;
      emit({ type: 'ricochet', x: l.x, y: l.y, z: l.z });
    }
  }
  if (l.t > (homing ? ITEM.redLife : ITEM.greenLife)) return burst(race, l);

  // l'olio brucia e ferma il laser: è la difesa di chi sta davanti
  for (const o of race.oils) {
    if (!o.dead && !o.air && (o.x - l.x) ** 2 + (o.z - l.z) ** 2 < 1.6) {
      o.dead = true;
      return burst(race, l);
    }
  }
  if (hitHazardsByLaser(race, l)) return;
  for (const k of karts) {
    if (k.id === l.owner && (homing || l.t < 0.35)) continue;
    if (track.loop && Math.abs(k.gy + k.y - l.y) > 3) continue;
    if (k.y - k.lift > 1.8 || (k.x - l.x) ** 2 + (k.z - l.z) ** 2 > (k.p.radius + 0.5) ** 2) continue;
    hitKart(k, emit, karts[l.owner], l.type);
    return burst(race, l);
  }
}

/** Un laser sul giro della morte: corre lungo l'anello, rimbalza sulle sponde e fa cadere chi tocca. Falso se è altrove. */
function loopLaser(race, l, homing, dt) {
  const { track, karts, emit } = race, r = track.loop, fx = Math.sin(r.a), fz = Math.cos(r.a);
  if (l.lu === undefined) {
    // ci entra dall'imbocco (o dall'uscita, se corre al contrario)
    const back = Math.cos(l.a - r.a) < 0, e = back ? r.exit : r.entry;
    const u = (l.x - e.x) * fx + (l.z - e.z) * fz, lat = -(l.x - e.x) * fz + (l.z - e.z) * fx;
    if (Math.abs(lat) > r.half + 0.5 || Math.abs(l.y - e.y) > 3 || (back ? u > 0 || u < -3 : u < 0 || u > 3)) return false;
    l.lu = back ? r.len + u : u;
    l.ll = lat;
  }
  let rel = wrapAngle(l.a - r.a);
  if (homing) {
    const t = karts[l.target], f = t?.flight?.kind === 'loop' && t.flight.u > l.lu ? t.flight : null;
    const want = Math.atan2(-((f ? f.lat : 0) - l.ll), f ? Math.max(3, f.u - l.lu) : 14);
    rel += clamp(wrapAngle(want - rel), -7.5 * dt, 7.5 * dt);
  }
  l.lu += Math.cos(rel) * l.speed * dt;
  l.ll -= Math.sin(rel) * l.speed * dt;
  const max = r.half - 0.6;
  if (Math.abs(l.ll) > max) {
    if (l.bounces >= ITEM.greenBounces) return burst(race, l), true;
    l.ll = Math.sign(l.ll) * max;
    if (-Math.sin(rel) * l.ll > 0) {
      rel = wrapAngle(-rel);
      if (!homing) l.bounces++;
    }
  }
  l.a = wrapAngle(r.a + rel);
  if (l.lu < 0 || l.lu > r.len) {
    // di nuovo sulla strada piana
    const e = l.lu < 0 ? r.entry : r.exit, past = l.lu < 0 ? l.lu : l.lu - r.len;
    Object.assign(l, { x: e.x + fx * past - fz * l.ll, z: e.z + fz * past + fx * l.ll, y: e.y + 0.6, idx: Math.round((l.lu < 0 ? r.from : r.to) / track.ds) % track.n });
    delete l.lu;
    delete l.ll;
    return true;
  }
  const p = r.at(l.lu, l.ll, 0.6);
  Object.assign(l, { x: p.x, y: p.y, z: p.z });
  if (l.t > (homing ? ITEM.redLife : ITEM.greenLife)) return burst(race, l), true;
  for (const o of race.oils) {
    if (!o.dead && !o.air && (o.x - l.x) ** 2 + (o.y - l.y) ** 2 + (o.z - l.z) ** 2 < 2) {
      o.dead = true;
      return burst(race, l), true;
    }
  }
  for (const k of karts) {
    if (k.flight?.kind !== 'loop' || (k.id === l.owner && (homing || l.t < 0.35))) continue;
    if ((k.flight.u - l.lu) ** 2 + (k.flight.lat - l.ll) ** 2 > (k.p.radius + 0.6) ** 2) continue;
    hitKart(k, emit, karts[l.owner], l.type);
    return burst(race, l), true;
  }
  return true;
}

function steerRed(race, l, dt) {
  const { track, karts } = race;
  const loc = track.locate(l.x, l.z, l.idx, true, track.layers ? l.y - 0.6 : undefined);
  l.idx = loc.i;
  l.s = loc.s;
  const t = karts[l.target];
  if (!t || t.finish) return; // senza bersaglio tira dritto
  let aim = null;
  const dist = Math.hypot(t.x - l.x, t.z - l.z);
  if (dist < 34 && clearLine(track, l, t, loc.cut)) aim = t;
  else if (loc.cut >= 0) aim = track.cutAt(loc.cut + 0.08);
  else aim = track.at(loc.s + 11, clamp(loc.lat, -4, 4) * 0.7);
  const turn = wrapAngle(Math.atan2(aim.x - l.x, aim.z - l.z) - l.a);
  l.a += clamp(turn, -7.5 * dt, 7.5 * dt);
}

function clearLine(track, a, b, cut = -1) {
  if (track.layers && Math.abs(b.gy + b.y + 0.6 - a.y) > 6) return false; // è su un altro piano
  for (let i = 1; i < 8; i++) {
    const x = lerp(a.x, b.x, i / 8), z = lerp(a.z, b.z, i / 8);
    if (track.wallDist(x, z, cut) > -0.4) return false;
    for (const w of track.barriers) if (segDist(x, z, w.a, w.b).d < w.r + 2) return false;
  }
  return true;
}

function stepBlue(race, l, dt) {
  const { track, karts, emit } = race;
  let t = karts[l.target];
  if (!l.dive) {
    l.target = blueTarget(race, l.owner);
    t = karts[l.target];
  }
  if (!t || t.finish || l.t > 25) return burst(race, l);
  const dist = Math.hypot(t.x - l.x, t.z - l.z);
  if (l.dive || (dist < 16 && l.t > 0.6)) {
    // picchiata: insegue il bersaglio finché non lo tocca
    l.dive += dt;
    const u = clamp(l.dive / 0.55, 0, 1);
    const pull = 1 - Math.exp(-(6 + 22 * u) * dt);
    l.x = lerp(l.x, t.x, pull);
    l.z = lerp(l.z, t.z, pull);
    l.y = lerp(l.cruise ?? ITEM.blueHeight, t.gy + t.y + 0.4, u * u);
    l.a = t.mh;
    if (u >= 1) {
      hitKart(t, emit, karts[l.owner], 'blue');
      emit({ type: 'blast', x: t.x, y: t.gy + t.y, z: t.z });
      l.dead = true;
    }
    return;
  }
  const loc = track.locate(l.x, l.z, l.idx);
  l.idx = loc.i;
  l.s = loc.s;
  const aim = track.at(loc.s + 14, 0);
  const turn = wrapAngle(Math.atan2(aim.x - l.x, aim.z - l.z) - l.a);
  l.a += clamp(turn, -9 * dt, 9 * dt);
  l.x += Math.sin(l.a) * l.speed * dt;
  l.z += Math.cos(l.a) * l.speed * dt;
  // vola sempre alla stessa altezza sopra la strada, anche in salita
  const want = ITEM.blueHeight + (track.flat ? 0 : track.heightAt(loc.s));
  l.y += (want - l.y) * Math.min(1, 4 * dt);
  l.cruise = l.y;
}
