import { BUMP, DRIFT, GRAVITY, HIT, ITEM, RESCUE, SPEED, STEER, TRICK } from './config.js';
import { buildParams } from './stats.js';
import { segDist } from './track.js';
import { clamp, wrapAngle } from './util.js';

export function createKart(id, build, extra = {}) {
  return {
    id, build, p: buildParams(build),
    name: '', color: 0, isPlayer: false, ai: null, ...extra,
    x: 0, y: 0, z: 0, vy: 0, // y = altezza SOPRA la strada; gy = quota della strada
    gy: 0,
    lift: 0, // altezza della rampa sotto le ruote: a terra y = lift
    h: 0, // dove guarda il muso
    mh: 0, // dove sta andando davvero
    v: 0,
    ex: 0, ez: 0, // spinta da urti, si smorza da sola
    steer: 0, // inclinazione delle ruote (-1..1): fuori drift torna fluida a 0, in drift resta dov'è
    dir: 0, // comando premuto: -1, 0, 1
    driftCmd: false, // comando derapata esplicito
    drifting: false, driftDir: 0, charge: 0, level: 0,
    omega: 0, // velocità angolare filtrata corrente (rad/s)
    slide: 0, // quanto il kart scivola (0-1): ingresso e uscita morbidi
    slope: 0, // pendenza longitudinale della strada (rad, solo per pitch visivo)
    roadA: 0, roadSlope: 0, roadBank: 0, airCos: 1, // orientamento reale della strada sotto le ruote e coseno in salto
    boostT: 0, boostMul: 1, boostSafe: false, // boostSafe: ignora il fuoristrada
    spin: 0, immune: 0, shrink: 0, shrinkMax: 1,
    rev: 0, revV: 0, stall: 0, // partenza (start.js): lancetta dei giri, la sua velocità, secondi fermi col motore rotto
    energy: 0, plane: 0, plug: 0, tyres: 0, hops: 0,
    shield: 0, shieldMax: 1, shieldHits: 0, shieldGrace: 0, // scudo: secondi rimasti, durata totale, colpi che può ancora parare
    trickBuf: 0, trickAir: false, tricking: false, trickT: 0, trickStyle: 0, trickDir: 1, trickCool: 0,
    item: null, roulette: 0,
    flat: 0, // schiacciato da un Thwomp: secondi rimasti
    offroad: false, air: false,
    flight: null, // volo guidato: cannone o caduta dal guardrail fragile; anche il giro della morte ('loop') e la caduta da lì ('toss')
    void: false, // sopra il vuoto (solo per la grafica)
    safe: null, padT: 0, // ultimo punto a terra (per rimettere in pista chi cade) e pannello turbo
    idx: -1, s: 0, lat: 0, cut: -1, prog: 0, rank: 1, lap: 1, section: 1, finish: 0,
    stuck: 0, wrong: 0, scrape: 0,
    stats: { hits: 0, boosts: [0, 0, 0], off: 0, walls: 0, tricks: 0 },
  };
}

/** Curva di risposta: inclinazione ruote -> velocità di rotazione. */
export const turnRate = (steer) => Math.sign(steer) * Math.abs(steer) ** STEER.exp * STEER.omega;
/** Inversa: che inclinazione serve per girare a quella velocità. */
export const steerFor = (omega) => clamp(Math.sign(omega) * (Math.abs(omega) / STEER.omega) ** (1 / STEER.exp), -1, 1);

/** Velocità di rotazione in derapata: simmetrica, passa fluida da 0 nello zigzag. */
export const driftTurnRate = (steer) => Math.sign(steer) * Math.abs(steer) ** DRIFT.exp * DRIFT.omegaMax;
/** Inversa: quale inclinazione ruote serve per ottenere `omega` in derapata. */
export const driftSteerFor = (omega) => clamp(Math.sign(omega) * (Math.abs(omega) / DRIFT.omegaMax) ** (1 / DRIFT.exp), -1, 1);

const inLoop = (k) => k.flight?.kind === 'loop';
export const isInvulnerable = (k) => k.energy > 0 || k.plane > 0 || k.immune > 0 || k.finish > 0 || (!!k.flight && !inLoop(k));
export const isDangerous = (k) => k.energy > 0 || k.plane > 0;

export function boost(k, t, mul, safe = false) {
  k.boostMul = k.boostT > 0 ? Math.max(k.boostMul, mul) : mul;
  k.boostT = Math.max(k.boostT, t);
  k.boostSafe = safe || (k.boostSafe && k.boostT > 0);
}

/** Accende lo scudo `kind` ('shield' | 'shield2'); se ce n'è già uno tiene il meglio dei due. */
export function raiseShield(k, kind) {
  const d = ITEM[kind];
  k.shield = Math.max(k.shield, d.t);
  k.shieldMax = k.shield;
  k.shieldHits = Math.max(k.shieldHits, d.hits);
}

/**
 * Lo scudo para il colpo e ne consuma uno. Restituisce true se il colpo è stato parato.
 * Subito dopo un colpo parato nulla passa per qualche istante: una botta sola (un ostacolo,
 * l'onda delle molle) non deve bruciare anche il secondo colpo.
 */
export function absorbHit(k, emit, by = null, kind = '') {
  if (k.shieldGrace > 0) return true;
  if (k.shield <= 0) return false;
  k.shieldHits = Math.max(0, k.shieldHits - 1);
  k.shieldGrace = ITEM.shield.grace;
  if (k.shieldHits <= 0) k.shield = 0;
  emit({ type: 'shieldHit', kart: k.id, by: by?.id ?? -1, kind, left: k.shieldHits, x: k.x, y: k.y, z: k.z });
  return true;
}

/** Colpo subito: testacoda. Restituisce false se il kart era protetto. */
export function hitKart(k, emit, by = null, kind = '') {
  if (isInvulnerable(k) || k.spin > 0) return false;
  if (absorbHit(k, emit, by, kind)) return false;
  spinOut(k);
  emit({ type: 'hit', kart: k.id, by: by?.id ?? -1, kind, x: k.x, y: k.y, z: k.z });
  if (inLoop(k)) dropFromLoop(k, emit);
  return true;
}

/** Il testacoda di chi viene colpito: si perde quasi tutta la velocità. */
export function spinOut(k) {
  k.spin = HIT.spin;
  k.immune = 0;
  k.boostT = 0;
  stopDrift(k);
  k.steer = 0;
  k.omega = 0;
  k.driftCmd = false;
  k.hops = 0;
  clearTrick(k);
  k.stats.hits++;
}

/** Schiacciato sotto un Thwomp: il kart resta piatto e lento per `t` secondi. Restituisce false se era protetto. */
export function flattenKart(k, emit, t) {
  if (isInvulnerable(k) || k.flat > 0 || k.spin > 0) return false;
  if (absorbHit(k, emit, null, 'enemy')) return false;
  k.flat = t;
  k.immune = t + 0.4;
  k.boostT = 0;
  k.v *= 0.25;
  stopDrift(k);
  k.driftCmd = false;
  clearTrick(k);
  k.stats.hits++;
  emit({ type: 'flatten', kart: k.id, x: k.x, y: k.gy + k.y, z: k.z });
  return true;
}

/** Colpito sul giro della morte: si stacca dalla strada e finisce nel vuoto, di fianco all'anello. */
export function dropFromLoop(k, emit) {
  const f = k.flight, side = f.lat >= 0 ? 1 : -1;
  // verso l'interno dell'anello (la normale) quel tanto che basta a staccarsi, poi di lato e giù
  k.flight = { kind: 'toss', t: 0, vx: f.rx * side * 17 + f.nx * 5, vy: f.ny * 5 + 3, vz: f.rz * side * 17 + f.nz * 5 };
  k.air = true;
  k.drifting = false;
  emit({ type: 'loopFall', kart: k.id, x: k.x, y: k.gy + k.y, z: k.z });
}

function stopDrift(k) {
  k.drifting = false;
  k.driftDir = 0;
  k.charge = 0;
  k.level = 0;
}

function finishDrift(k, emit) {
  const lv = k.level;
  stopDrift(k);
  if (lv > 0) {
    const b = DRIFT.boosts[lv - 1];
    const pw = k.p.boostPower;
    boost(k, b.t * pw, 1 + (b.mul - 1) * (0.5 + 0.5 * pw));
    k.stats.boosts[lv - 1]++;
    emit({ type: 'miniturbo', kart: k.id, level: lv });
  }
}

function updateSteer(k, dt) {
  const d = k.dir;
  if (k.drifting) {
    if (d === 0) {
      if (Math.abs(k.steer) <= DRIFT.straightZone) k.steer = 0;
      return;
    }
    const back = k.steer * d < 0;
    let rate = back ? DRIFT.steerBack : DRIFT.steerRate;
    if (Math.abs(k.steer) <= DRIFT.straightZone) rate *= DRIFT.zoneRate;
    k.steer = clamp(k.steer + d * rate * dt, -1, 1);
    return;
  }
  if (d === 0) {
    k.steer *= Math.exp(-STEER.returnRate * dt);
    if (Math.abs(k.steer) < 0.004) k.steer = 0;
    return;
  }
  const rate = k.steer * d < 0 ? STEER.reverseRate : STEER.pressRate;
  k.steer += (d - k.steer) * (1 - Math.exp(-rate * dt));
}

/**
 * 0 = grip normale, 1 = derapata piena.
 * Smorzamento esponenziale morbido per evitare scatti in ingresso o uscita.
 */
function updateSlide(k, dt) {
  const target = k.drifting ? 1 : 0;
  const rate = k.drifting ? DRIFT.slideIn : DRIFT.slideOut;
  k.slide += (target - k.slide) * (1 - Math.exp(-rate * dt));
  if (k.slide < 0.001) k.slide = 0;
  else if (k.slide > 0.999) k.slide = 1;
}

function updateDrift(k, dt, emit) {
  const fast = k.v > k.p.vmax * DRIFT.minSpeed;
  if (!k.drifting) {
    if (k.driftCmd && k.dir !== 0 && fast && !k.air) {
      k.drifting = true;
      k.driftDir = k.dir;
      if (k.steer * k.dir < DRIFT.startSteer) k.steer = k.dir * DRIFT.startSteer;
      k.charge = 0;
      k.level = 0;
      emit({ type: 'drift', kart: k.id });
    }
    return;
  }
  if (!fast) return stopDrift(k);
  if (k.dir === 0 && k.steer === 0) return finishDrift(k, emit);
  if (k.steer !== 0) k.driftDir = Math.sign(k.steer);

  if (k.air || k.scrape > 0) return; // in aria o strisciando sul muro non si carica
  // più le ruote sono sterzate, più in fretta si carica (passando da 0 nello zigzag continua a caricare)
  let rate = 0.65 + 0.40 * Math.abs(k.steer);
  if (k.plug > 0) rate *= ITEM.plug.rate;
  else if (k.boostT > 0) rate *= DRIFT.chargeInBoost; // lo zigzag rende, ma non è un turbo perpetuo
  if (k.offroad) rate *= 0.5;
  k.charge += (dt * rate) / k.p.chargeTime;
  while (k.level < 3 && k.charge >= DRIFT.thresholds[k.level]) {
    k.level++;
    emit({ type: 'level', kart: k.id, level: k.level });
  }
}

const AIR_STEP = 1.2; // in volo sopra una strada in salita: quanto può alzarsi in un istante
const RAMP_DROP = 0.3; // sotto questo scalino si scende senza staccare le ruote
const RAMP_STEP = 0.5; // scalino che si riesce a salire: più in alto il fianco della rampa è un muro
const RAMP_SIDE = 1.2; // profondità del fianco solido

/** La rampa che regge il kart, o null se ci passa solo di fianco (o dietro, contromano). */
function rampUnder(k, track, gy) {
  const q = track.rampAt?.(k.x, k.z, gy);
  if (!q) return null;
  const low = k.y < q.lift - RAMP_STEP && !q.ramp.launch;
  return low && (q.out > -RAMP_SIDE || q.along > q.ramp.len - RAMP_SIDE) ? null : q;
}

/** Quanti metri si cade nel vuoto prima di essere rimessi in pista. */
const VOID_DROP = 24;

/**
 * Riallinea quota del terreno, stato di vuoto e orientamento della strada sotto (k.x, k.z)
 * senza toccare `k.s` (che resta di proprietà di `updateProgress` per il calcolo dei giri).
 */
export function syncGround(k, track, { allowDrop = false } = {}) {
  const loc = track.locate ? track.locate(k.x, k.z, k.idx, k.flight?.kind !== 'cannon', k.gy + k.y) : null;
  const s = loc ? loc.s : k.s;
  const lat = loc ? loc.lat : k.lat;
  const cut = loc ? loc.cut : k.cut;
  let gy, overVoid = false, g = null;
  if (track.hasVoid && k.plane <= 0) {
    // terreno vero sotto le ruote: strada, scorciatoia o niente (il vuoto)
    g = track.surface(k.x, k.z, s, lat, cut, k.air ? k.gy + k.y : Infinity, k.void ? undefined : AIR_STEP);
    if (g) {
      gy = g.y;
      if (k.air && g.i !== undefined) k.idx = g.i; // atterra su un'altra strada: locate riparte da lì
    } else {
      gy = k.gy;
      overVoid = true;
    }
    // la strada sparisce sotto le ruote (bordo della rampa, ponte): si cade
    if (allowDrop && !k.air && (overVoid || gy < k.gy - 1.5)) {
      k.air = true;
      k.airCos = Math.cos(k.roadSlope || 0);
      k.vy = Math.min(k.vy, Math.min(0, k.v * Math.sin(k.roadSlope || 0) * 0.5));
      if (track.layers && gy < k.gy - 8) k.trickAir = true; // un tuffo del genere merita un'acrobazia
    }
  } else {
    gy = track.heightAt ? (cut >= 0 ? track.cutAt(cut).y : track.heightAt(s, track.layers ? lat : 0)) : 0;
  }
  if (k.air) k.y += k.gy - gy; // in volo la quota assoluta non deve saltare
  k.gy = gy;
  k.void = overVoid; // per la grafica: niente ombra sopra il vuoto
  const ramp = overVoid || k.flight ? null : rampUnder(k, track, gy);
  k.lift = ramp ? ramp.lift : 0;
  // salendo si segue il piano inclinato; se invece finisce sotto le ruote, ci pensa `leaveRamp`
  if (!k.air && !k.flight && k.plane <= 0 && k.lift >= k.y - RAMP_DROP) k.y = k.lift;
  if (track.roadFrame) {
    const fs = g && g.s !== undefined ? g.s : s;
    const fcut = g && g.cut >= 0 ? g.cut : cut;
    const rf = track.roadFrame(fs, fcut, lat, k.x, k.z);
    k.roadA = rf.a;
    k.roadSlope = rf.slope;
    k.roadBank = rf.bank ?? 0;
    if (ramp) {
      k.roadA = ramp.ramp.dir;
      k.roadSlope = Math.atan(Math.tan(rf.slope) * Math.cos(wrapAngle(ramp.ramp.dir - rf.a)) + ramp.slope);
    }
    const lim = track.pitch ?? 0.35;
    k.slope = clamp(k.roadSlope, -lim, lim);
  } else {
    k.roadA = k.h;
    k.roadSlope = 0;
    k.roadBank = 0;
    k.slope = 0;
  }
  return { s, lat, cut, g, overVoid };
}

/** Un passo di fisica per un kart guidato (l'aereo e i voli guidati hanno la loro funzione). */
export function stepKart(k, track, dt, emit) {
  tickTimers(k, dt, emit);
  if (k.flight) return stepFlight(k, track, dt, emit);
  const here = syncGround(k, track, { allowDrop: false });
  if (k.plane > 0) return stepPlane(k, track, dt, emit);

  const spinning = k.spin > 0;
  if (spinning) {
    k.spin -= dt;
    k.omega = 0;
    k.v *= Math.exp(-2.6 * dt);
    if (k.spin <= 0) {
      k.spin = 0;
      k.immune = HIT.immune;
    }
  } else {
    updateSteer(k, dt);
    updateDrift(k, dt, emit);
  }
  updateSlide(k, dt);

  // terreno che rallenta (acqua, dentifricio...): vale per chi ha le ruote a terra e niente di speciale addosso
  const boosting = k.boostT > 0;
  const safe = k.energy > 0 || k.tyres > 0 || (boosting && k.boostSafe);
  const zone = k.air || k.lift > 0 ? null : track.zoneAt?.(k.x, k.z, here.s, here.lat, here.cut) ?? null;

  // --- direzione ---
  const low = clamp(k.v / 9, 0, 1);
  const normalW = turnRate(k.steer);
  const targetW = normalW + (driftTurnRate(k.steer) - normalW) * k.slide;
  if (!spinning) {
    k.omega += (targetW - k.omega) * (1 - Math.exp(-STEER.omegaSmooth * dt));
    if (Math.abs(k.omega) < 0.001 && Math.abs(targetW) < 0.001) k.omega = 0;
    k.h = wrapAngle(k.h - k.omega * low * (k.air ? 0.7 : 1) * dt);
  }
  const grip = (DRIFT.grip + (DRIFT.gripDrift - DRIFT.grip) * k.slide) * (zone && !safe ? zone.grip : 1);
  k.mh = wrapAngle(k.mh + wrapAngle(k.h - k.mh) * (1 - Math.exp(-grip * dt)));
  if (!k.air && !k.flight && Math.abs(k.roadBank) > 0.02 && k.v > 8) {
    const assist = Math.sin(k.roadBank) * 0.28 * dt;
    k.mh = wrapAngle(k.mh + assist);
    k.h = wrapAngle(k.h + assist);
  }

  // --- velocità ---
  k.offroad = zone ? zone.rough : !k.air && k.lift <= 0 && !track.isRoad(k.x, k.z, k.cut);
  let target = k.p.vmax;
  target *= 1 + (DRIFT.speedMul - 1) * k.slide;
  if (!k.air && k.lift <= 0 && Math.abs(k.roadSlope) > 0.02) {
    const onBoostCut = k.cut >= 0 && !!track.def?.shortcut?.boost;
    if (!onBoostCut) {
      const eff = Math.sin(k.roadSlope) * Math.cos(wrapAngle(k.mh - k.roadA));
      if (eff < 0) target *= 1 + Math.min(0.14, -eff * 0.20);
      else target *= 1 - Math.min(0.08, eff * 0.14);
    }
  }
  if (boosting) target *= k.boostMul;
  if (k.energy > 0) target *= ITEM.energy.mul;
  if (k.shrink > 0) target *= ITEM.lightning.mul;
  if (k.flat > 0) target *= 0.45;
  const slowed = (k.offroad || !!zone) && !safe;
  if (slowed) {
    target *= zone ? zone.keep : k.p.offroadKeep;
    if (k.offroad) k.stats.off += dt;
  }
  if (track.open && k.finish > 0 && k.s > track.length + 55) {
    target = 0;
    if (k.s > track.length + 105) k.v = 0;
  }
  if (k.stall > 0) k.v = 0; // motore rotto al via: si aspetta che riparta
  else if (!spinning) {
    if (k.v < target) {
      const a = boosting || k.energy > 0 ? SPEED.boostAccel : (target - k.v) / k.p.tau + 1.2;
      k.v = Math.min(target, k.v + a * dt);
    } else {
      k.v = Math.max(target, k.v - (slowed ? zone?.decel ?? SPEED.offroadDecel : SPEED.overDecel) * dt);
    }
  }

  // sulle sponde curve si scivola verso il basso, dentro il water l'acqua trascina allo scarico
  const pull = track.pullAt && !k.air ? track.pullAt(k.x, k.z, here.s, here.lat, here.cut) : null;
  if (pull) {
    k.ex += pull.x * dt;
    k.ez += pull.z * dt;
  }

  // --- spostamento lungo il piano della strada (la velocità k.v è 3D, non solo in pianta) ---
  const vx = Math.sin(k.mh) * k.v + k.ex;
  const vz = Math.cos(k.mh) * k.v + k.ez;
  const cosAlong = k.air ? k.airCos : Math.cos(k.roadSlope || 0);
  if (Math.abs(cosAlong - 1) > 1e-4) {
    const ra = k.roadA, rsx = Math.sin(ra), rcz = Math.cos(ra);
    const vAlong = vx * rsx + vz * rcz;
    const vAcross = -vx * rcz + vz * rsx;
    const hzAlong = vAlong * cosAlong;
    k.x += (hzAlong * rsx - vAcross * rcz) * dt;
    k.z += (hzAlong * rcz + vAcross * rsx) * dt;
  } else {
    k.x += vx * dt;
    k.z += vz * dt;
  }
  const damp = Math.exp(-4.5 * dt);
  k.ex *= damp;
  k.ez *= damp;

  if (track.loop && enterLoop(k, track, emit)) return;
  let gr = syncGround(k, track, { allowDrop: true });
  // il buco inghiotte chi ci passa sopra con le ruote, anche lanciato
  const hole = !k.air || k.vy > -9 ? track.holes?.length && gr.overVoid && track.holeAt(k.x, k.z) : null;
  if (hole && k.plane <= 0 && k.gy + k.y < hole.y + 0.4) {
    if (k.vy > -12) k.vy = -12;
    k.air = true;
    k.airCos = 1;
    k.v = Math.min(k.v, 7);
    k.ex = k.ez = 0;
    clearTrick(k);
  }

  // oltre il bordo aperto sul mare non c'è terreno: si cade
  const overSea = !track.hasVoid && track.inGap ? track.inGap(k.x, k.z) : false;
  if (overSea && !k.air && k.plane <= 0) {
    k.air = true;
    k.airCos = Math.cos(k.roadSlope || 0);
    k.vy = 0;
  }
  if (!k.air && k.plane <= 0 && k.y > k.lift + RAMP_DROP) leaveRamp(k, track, gr, emit);
  if (k.air) {
    // atterrando in volo su una scorciatoia interrata aggiorna la quota di riferimento prima del contatto
    if (!overSea && !track.hasVoid && track.cut && !track.cut.flat) {
      const c = track.locateCut(k.x, k.z);
      if (c.dist < track.cutHalf) {
        const newGy = track.cutAt(c.t).y;
        k.y += k.gy - newGy;
        k.gy = newGy;
      }
    }
    k.vy -= GRAVITY * dt;
    k.y += k.vy * dt;
    if (gr.overVoid) {
      // sterzando verso il ponte da cui si è caduti se ne tocca il fianco, non ci si entra
      const deck = k.hops > 0 ? null : track.deckSide?.(k.x, k.z, k.gy + k.y);
      if (deck) {
        k.x += deck.nx * deck.out;
        k.z += deck.nz * deck.out;
      }
      if (k.y < -VOID_DROP || (k.gy > track.floorY && k.gy + k.y < track.floorY)) return (track.def.sea ? splash : fall)(k, track, emit);
    } else {
      const floor = overSea ? track.seaY : k.lift;
      if (k.y <= floor) {
        if (overSea) return splash(k, track, emit);
        land(k, emit);
      }
    }
  }
  if (track.hasVoid && !k.air && gr.g) {
    k.safe = { s: gr.s, cut: gr.g.cut };
    usePads(k, track, emit, gr.s, gr.lat, gr.cut);
  } else if (!k.air && track.pads?.length) {
    usePads(k, track, emit, gr.s, gr.lat, gr.cut);
  }
  updateTrick(k, track, dt, emit);
  if (!overSea && !gr.overVoid) {
    collideWalls(k, track, dt, emit, gr);
    if (!k.air && !k.flight) gr = syncGround(k, track, { allowDrop: false });
  }
  // il cannone prende chi arriva da terra sulla pista: niente volo da chi cade dalla rampa turbo
  if (track.cannon && !k.flight && gr.cut < 0 && (k.safe ? k.safe.cut < 0 : !k.air) && Math.abs(gr.lat) < track.wall) {
    const d = track.wrapS(gr.s - track.cannon.from);
    if (d < 9 || d > track.length - 1) startCannon(k, track, emit, false, gr.s, gr.lat);
  }
}

/** Pannelli turbo sulla strada e rampa tutta turbo della scorciatoia. */
function usePads(k, track, emit, s = k.s, lat = k.lat, cut = k.cut) {
  if (cut >= 0) {
    const sc = track.def.shortcut;
    if (sc?.boost) {
      boost(k, 0.3, sc.boost, true);
      if (k.padT <= 0) emit({ type: 'pad', kart: k.id });
      k.padT = 0.5;
    }
    // pannelli turbo dentro alla scorciatoia, larghi quanto lei: `pads` sono frazioni della sua lunghezza
    for (const t of sc?.pads ?? []) {
      if (Math.abs(cut - t) * track.cut.length > 3) continue;
      boost(k, 1.2, 1.36, true);
      if (k.padT <= 0) emit({ type: 'pad', kart: k.id });
      k.padT = 0.3;
    }
    return;
  }
  for (const p of track.pads) {
    const d = track.open ? s - p.s + p.len / 2 : track.wrapS(s - p.s + p.len / 2);
    if (d < 0 || d > p.len || Math.abs(lat - p.lat) > p.half) continue;
    boost(k, p.t, p.mul, true);
    if (k.padT <= 0) emit({ type: 'pad', kart: k.id });
    k.padT = 0.3;
  }
}

/** Il cannone: il kart parte in volo lungo la traiettoria fino all'atterraggio in vetta. */
function startCannon(k, track, emit, fromPlane = false, s = k.s, lat = k.lat) {
  const c = track.cannon;
  let d = track.wrapS(s - c.from);
  if (d > c.len) d = 0;
  stopDrift(k);
  Object.assign(k, {
    flight: { kind: 'cannon', u: d / c.len, lat0: fromPlane ? 0 : clamp(lat, -track.road, track.road), v: c.len / c.time },
    air: true, airCos: 1, trickAir: true, vy: 0, y: 0, steer: 0, omega: 0, driftCmd: false, slide: 0, hops: 0, ex: 0, ez: 0,
  });
  emit({ type: 'cannon', kart: k.id, x: k.x, y: k.gy, z: k.z });
}

/**
 * Sfondato il guardrail fragile del ponte: caduta guidata sulla pista di sotto, con una
 * curva (Hermite) che parte dalla direzione del kart e atterra nel verso della strada.
 */
function startDrop(k, track, emit) {
  const d = track.drop;
  // chi sfonda più avanti atterra più avanti: il salto è sempre lungo abbastanza per girarsi con calma
  const landS = d.s + clamp(k.s - d.cross, -12, 12) * 0.7;
  const land = track.at(landS, -d.side * 2);
  const v = Math.max(k.v, 28);
  const dist = Math.hypot(land.x - k.x, land.z - k.z);
  const T = clamp(dist / v, 1.2, 1.8); // oltre 20 m di caduta: che si veda
  // le tangenti sono lunghe quanto il salto: più lunghe, la curva farebbe un cappio e il kart si girerebbe
  const vt = dist / T;
  stopDrift(k);
  Object.assign(k, {
    flight: {
      kind: 'drop', u: 0, T, v,
      x0: k.x, z0: k.z, Y0: k.gy + k.y, gy0: k.gy,
      vx0: Math.sin(k.mh) * vt, vz0: Math.cos(k.mh) * vt, dh: wrapAngle(k.h - k.mh),
      x1: land.x, z1: land.z, Y1: land.y,
      vx1: Math.sin(land.a) * vt, vz1: Math.cos(land.a) * vt,
      a1: land.a, i1: Math.round(track.wrapS(landS) / track.ds) % track.n,
    },
    air: true, trickAir: true, vy: 0, driftCmd: false, slide: 0, hops: 0, ex: 0, ez: 0,
  });
}

const smooth01 = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

/** Volo guidato: niente sterzo, ma l'acrobazia si può fare e vale all'atterraggio. */
function stepFlight(k, track, dt, emit) {
  const f = k.flight;
  if (f.kind === 'drone') return stepRescue(k, track, dt, emit);
  if (f.kind === 'loop') return stepLoop(k, track, dt, emit);
  if (f.kind === 'toss') {
    f.t += dt;
    f.vy -= GRAVITY * dt;
    k.x += f.vx * dt;
    k.gy += f.vy * dt;
    k.z += f.vz * dt;
    k.y = 0;
    k.spin = Math.max(k.spin, 0.1);
    if (f.t > 1.5) {
      k.safe = { s: track.loop.from, cut: -1 }; // si riparte da prima dell'anello, con la rincorsa
      fall(k, track, emit);
    }
    return;
  }
  if (k.tricking) k.trickT += dt;
  else if (k.trickBuf > 0 && k.trickCool <= 0 && k.spin <= 0) beginTrick(k, emit);
  if (f.kind === 'cannon') {
    const c = track.cannon;
    f.u = Math.min(1, f.u + dt / c.time);
    const p = track.at(c.from + c.len * f.u, f.lat0 * (1 - smooth01(f.u / 0.35)));
    const rise = c.slope(f.u);
    const sl = clamp(Math.atan(rise), -1.3, 1.3);
    Object.assign(k, { x: p.x, z: p.z, gy: p.y, y: 0, h: p.a, mh: p.a, v: f.v, vy: rise * f.v, slope: sl, roadA: p.a, roadSlope: sl, airCos: 1 });
  } else {
    f.u = Math.min(1, f.u + dt / f.T);
    const u = f.u, T = f.T;
    const h00 = 2 * u ** 3 - 3 * u * u + 1, h10 = u ** 3 - 2 * u * u + u, h01 = -2 * u ** 3 + 3 * u * u, h11 = u ** 3 - u * u;
    const g00 = 6 * u * u - 6 * u, g10 = 3 * u * u - 4 * u + 1, g01 = -6 * u * u + 6 * u, g11 = 3 * u * u - 2 * u;
    k.x = h00 * f.x0 + h10 * T * f.vx0 + h01 * f.x1 + h11 * T * f.vx1;
    k.z = h00 * f.z0 + h10 * T * f.vz0 + h01 * f.z1 + h11 * T * f.vz1;
    const dx = g00 * f.x0 + g10 * T * f.vx0 + g01 * f.x1 + g11 * T * f.vx1;
    const dz = g00 * f.z0 + g10 * T * f.vz0 + g01 * f.z1 + g11 * T * f.vz1;
    k.mh = Math.atan2(dx, dz);
    k.h = wrapAngle(k.mh + f.dh * (1 - smooth01(u * 3))); // se stava derapando si raddrizza in volo
    const pop = 5 * T;
    const Y = f.Y0 + pop * u + (f.Y1 - f.Y0 - pop) * u * u;
    k.gy = f.gy0 + (f.Y1 - f.gy0) * smooth01(u);
    k.y = Math.max(0, Y - k.gy);
    k.vy = (pop + 2 * (f.Y1 - f.Y0 - pop) * u) / T;
    const sl = clamp(Math.atan2(k.vy, Math.max(12, k.v)) * 0.5, -0.55, 0.35);
    k.slope = sl;
    k.roadA = k.mh;
    k.roadSlope = sl;
    k.airCos = 1;
    k.v = f.v;
    if (u >= 1) {
      k.idx = f.i1; // locate riparte dalla pista di sotto
      Object.assign(k, { x: f.x1, z: f.z1, gy: f.Y1, h: f.a1, mh: f.a1 });
    }
  }
  if (f.u >= 1) {
    k.flight = null;
    k.lift = 0;
    k.vy = 0;
    k.safe = null;
    land(k, emit);
    emit({ type: 'landing', kart: k.id, x: k.x, y: k.gy, z: k.z, kind: f.kind });
  }
}

/** All'imbocco del giro della morte le ruote passano dalla strada piana all'anello. */
function enterLoop(k, track, emit) {
  const l = track.loop, dx = k.x - l.entry.x, dz = k.z - l.entry.z, fx = Math.sin(l.a), fz = Math.cos(l.a);
  const u = dx * fx + dz * fz, lat = -dx * fz + dz * fx, up = k.gy + k.y - l.entry.y;
  if (u < 0 || u > 5 || Math.abs(lat) > l.half + 0.6 || up < -1.5 || up > 14 || Math.cos(k.mh - l.a) < 0.2) return false;
  if (k.tricking) land(k, emit);
  clearTrick(k);
  Object.assign(k, { flight: { kind: 'loop', u, lat }, air: false, airCos: 1, hops: 0, vy: 0, lift: 0, void: false, y: Math.max(0, up), roadSlope: 0, roadBank: 0, slope: 0, cut: -1, ex: 0, ez: 0 });
  if (k.plane <= 0) boost(k, 0.35, 1.36, true);
  placeOnLoop(k, l);
  emit({ type: 'loopIn', kart: k.id });
  return true;
}

function placeOnLoop(k, l) {
  const f = k.flight, h = k.plane > 0 ? 1.5 : k.y, p = l.at(f.u, f.lat, h);
  Object.assign(f, { rx: p.r[0], rz: p.r[2], nx: p.n[0], ny: p.n[1], nz: p.n[2] });
  k.x = p.x;
  k.z = p.z;
  k.gy = p.y - k.y; // `gy + y` resta la quota vera delle ruote
}

/**
 * Sul giro della morte si guida come su una strada dritta, srotolata: `u` avanti, `lat` di lato, e il muso
 * (h, mh) misurato rispetto alla sua direzione. È tutto un turbo e le sponde tengono dentro.
 */
function stepLoop(k, track, dt, emit) {
  const l = track.loop, f = k.flight;
  k.trickBuf = 0;
  if (k.spin > 0) {
    k.spin = Math.max(0, k.spin - dt);
    if (k.spin === 0) k.immune = HIT.immune;
    k.omega = 0;
  } else {
    updateSteer(k, dt);
    updateDrift(k, dt, emit);
  }
  updateSlide(k, dt);
  if (k.padT <= 0) emit({ type: 'pad', kart: k.id });
  k.padT = 0.3;
  if (k.plane > 0) {
    k.plane = Math.max(0, k.plane - dt);
    k.h = k.mh = l.a;
    f.lat *= Math.exp(-4 * dt);
    if (k.plane === 0) emit({ type: 'planeEnd', kart: k.id });
  } else boost(k, 0.35, 1.36, true);

  const normalW = turnRate(k.steer), targetW = normalW + (driftTurnRate(k.steer) - normalW) * k.slide;
  k.omega += (targetW - k.omega) * (1 - Math.exp(-STEER.omegaSmooth * dt));
  let rel = wrapAngle(k.h - l.a) - k.omega * dt, mov = wrapAngle(k.mh - l.a);
  // le sponde e la forza centrifuga raddrizzano: di traverso sull'anello non ci si resta
  rel = clamp(rel * Math.exp(-1.5 * dt), -0.9, 0.9);
  mov = clamp(mov + (rel - mov) * (1 - Math.exp(-(DRIFT.grip + (DRIFT.gripDrift - DRIFT.grip) * k.slide) * dt)), -0.9, 0.9);

  let target = k.plane > 0 ? 32 * ITEM.plane.mul : k.p.vmax * k.boostMul;
  if (k.energy > 0) target *= ITEM.energy.mul;
  if (k.shrink > 0) target *= ITEM.lightning.mul;
  if (k.v < target) k.v = Math.min(target, Math.max(k.v, 20) + SPEED.boostAccel * dt);
  else k.v = Math.max(target, k.v - SPEED.overDecel * dt);

  f.u = Math.max(0, f.u) + k.v * Math.cos(mov) * dt;
  f.lat -= k.v * Math.sin(mov) * dt;
  const max = l.half - 0.4 - k.p.radius * 0.8, over = Math.abs(f.lat) - max;
  if (over > 0) {
    const sg = Math.sign(f.lat);
    f.lat = sg * max;
    if (-mov * sg > 0) {
      const into = Math.sin(-mov * sg);
      if (into * k.v > 3 && k.scrape <= 0) emit({ type: 'wall', kart: k.id, power: into * k.v, x: k.x, z: k.z });
      k.scrape = 0.25;
      k.v *= 1 - 0.3 * into;
      mov *= -0.15;
      rel *= 0.6;
    }
  }
  k.h = wrapAngle(l.a + rel);
  k.mh = wrapAngle(l.a + mov);
  k.y = k.y < 0.02 ? 0 : k.y * Math.exp(-9 * dt); // chi arriva saltando si posa sull'anello
  if (f.u < l.len) return placeOnLoop(k, l);

  // fuori dall'anello: di nuovo sulla strada piana, dalla parte destra
  const past = f.u - l.len, fx = Math.sin(l.a), fz = Math.cos(l.a);
  k.flight = null;
  k.x = l.exit.x + fx * past - fz * f.lat;
  k.z = l.exit.z + fz * past + fx * f.lat;
  k.gy = l.exit.y;
  k.y = 0;
  k.idx = Math.round(l.to / track.ds) % track.n;
  k.safe = null;
  if (k.plane <= 0) boost(k, 0.6, 1.36, true);
  syncGround(k, track, { allowDrop: false });
}

/** Caduto nel vuoto: il drone lo riporta dove era a terra l'ultima volta. */
function fall(k, track, emit) {
  emit({ type: 'fall', kart: k.id, x: k.x, y: k.gy + k.y, z: k.z });
  startRescue(k, track);
}

/** Il drone aggancia il kart dov'è caduto; posizione in gara e progresso sono già quelli del punto di ritorno. */
function startRescue(k, track) {
  const { p, s, cut } = respawnSpot(k, track);
  const T = clamp(1.8 + Math.hypot(p.x - k.x, p.z - k.z) / 70, RESCUE.min, RESCUE.max);
  stopDrift(k);
  clearTrick(k);
  let ds = s - k.s;
  if (!track.open) ds -= Math.round(ds / track.length) * track.length;
  Object.assign(k, {
    s, prog: k.prog + ds, cut, lat: 0,
    flight: { kind: 'drone', t: 0, T, x0: k.x, z0: k.z, Y0: k.gy + k.y, a0: k.h, x1: p.x, z1: p.z, Y1: p.y ?? 0, a1: p.a, s1: s, cut1: cut },
    air: true, airCos: 1, void: false, lift: 0, v: 0, vy: 0, ex: 0, ez: 0, steer: 0, omega: 0, driftCmd: false, slide: 0,
    spin: 0, hops: 0, plane: 0, boostT: 0, wrong: 0, stuck: 0, slope: 0, roadSlope: 0, roadBank: 0,
  });
}

/** Appeso al drone: su in verticale, di traverso fino alla pista, giù piano; poi il drone molla e si riparte. */
function stepRescue(k, track, dt, emit) {
  const f = k.flight;
  f.t = Math.min(f.T, f.t + dt);
  k.trickBuf = 0;
  const { grab, lower, over, drop } = RESCUE;
  const top = Math.max(f.Y0, f.Y1) + over;
  const up = smooth01((f.t - grab * 0.8) / clamp((top - f.Y0) / 25, 0.7, 1.1)), down = smooth01((f.t - f.T + lower) / lower);
  const go = smooth01((f.t - grab - 0.15) / (f.T - lower * 0.7 - grab - 0.15));
  k.x = f.x0 + (f.x1 - f.x0) * go;
  k.z = f.z0 + (f.z1 - f.z0) * go;
  k.gy = f.Y0 + (top - f.Y0) * up + (f.Y1 + drop - top) * down;
  k.y = 0;
  k.h = k.mh = k.roadA = wrapAngle(f.a0 + wrapAngle(f.a1 - f.a0) * go);
  if (f.t >= f.T) respawn(k, track, emit, { p: { x: f.x1, z: f.z1, y: f.Y1, a: f.a1 }, s: f.s1, cut: f.cut1 }, drop);
}

function tickTimers(k, dt, emit) {
  const shielded = k.shield > 0;
  for (const t of ['stall', 'scrape', 'flat', 'boostT', 'immune', 'shrink', 'energy', 'plug', 'tyres', 'trickBuf', 'trickCool', 'padT', 'shield', 'shieldGrace']) if (k[t] > 0) k[t] = Math.max(0, k[t] - dt);
  if (k.boostT === 0) k.boostSafe = false;
  if (shielded && k.shield <= 0) {
    k.shieldHits = 0; // scaduto da solo (se si è rotto per un colpo, `absorbHit` l'ha già annunciato)
    emit({ type: 'shieldEnd', kart: k.id, x: k.x, y: k.y, z: k.z });
  }
}

export function jump(k, emit) {
  k.air = true;
  k.airCos = Math.cos(k.roadSlope || 0);
  k.vy = ITEM.spring.vy + Math.max(0, k.v * Math.sin(k.roadSlope || 0));
  emit({ type: 'jump', kart: k.id });
}

/** Finito in acqua: il drone lo ripesca e lo rimette in pista, con tutto il tempo perso. */
function splash(k, track, emit) {
  emit({ type: 'splash', kart: k.id, x: k.x, y: track.seaY, z: k.z });
  startRescue(k, track);
}

function land(k, emit) {
  k.y = k.lift;
  k.vy = 0;
  k.air = false;
  k.airCos = 1;
  k.trickAir = false;
  if (k.tricking) {
    k.tricking = false;
    k.trickT = 0;
    k.trickCool = TRICK.cool;
    boost(k, TRICK.boost.t, TRICK.boost.mul, TRICK.boost.safe);
    k.stats.tricks++;
    emit({ type: 'trickBoost', kart: k.id });
  }
  if (k.hops > 0) {
    k.hops--;
    emit({ type: 'shockwave', kart: k.id, x: k.x, z: k.z });
    if (k.hops > 0) jump(k, emit);
  }
  k.safe = null;
}

/**
 * La rampa è finita sotto le ruote. Dal bordo alto, in corsa e nel verso giusto, si parte in
 * volo; di lato o a passo d'uomo si cade e basta.
 */
function leaveRamp(k, track, gr, emit) {
  const road = track.roadFrame(gr.s, gr.g ? gr.g.cut : gr.cut, gr.lat).slope;
  const roadVy = k.v * Math.sin(road);
  k.air = true;
  k.airCos = Math.cos(road);
  k.vy = Math.min(0, roadVy) * 0.55;
  if (k.spin > 0) return;
  const r = track.ramps.find((q) => {
    const dx = k.x - q.a.x, dz = k.z - q.a.z;
    const past = dx * q.ux + dz * q.uz - q.len;
    return past > 0 && past < 3 && Math.abs(dx * q.uz - dz * q.ux) < q.half + 1 && Math.cos(wrapAngle(k.mh - q.dir)) > 0.45;
  });
  if (!r || k.v < (r.launch ? 4 : 12)) return;
  k.v = Math.max(k.v, r.minV);
  const push = r.vy * Math.min(1.35, k.v / 26);
  k.vy += r.launch ? Math.max(r.vy, push) : push;
  k.trickAir = true;
  emit({ type: 'jump', kart: k.id });
}

/** I fianchi e la testata di una rampa sono solidi per chi ci arriva da terra: ci si scivola accanto. */
function collideRamps(k, track, emit) {
  const r = 0.75; // mezza carreggiata del kart
  for (const q of track.ramps ?? []) {
    if (q.launch) continue;
    const dx = k.x - q.a.x, dz = k.z - q.a.z;
    const along = dx * q.ux + dz * q.uz;
    if (along < 0 || along > q.len + r) continue;
    const perp = dx * q.uz - dz * q.ux;
    const out = Math.abs(perp) - q.half;
    if (out > r || k.y >= q.slope * Math.min(along, q.len) - RAMP_STEP) continue;
    if (Math.abs(q.a.y + ((q.b.y - q.a.y) * along) / q.len - k.gy) > 2.5) continue;
    if (along > q.len - RAMP_SIDE && Math.cos(wrapAngle(k.mh - q.dir)) < 0 && out < -0.3) {
      bounce(k, { x: q.ux, z: q.uz }, q.len + r - along, emit);
    } else if (along <= q.len && out > -RAMP_SIDE) {
      const side = Math.sign(perp) * (r - out);
      k.x += q.uz * side;
      k.z -= q.ux * side;
    }
  }
}

function clearTrick(k) {
  k.tricking = false;
  k.trickT = 0;
  k.trickAir = false;
  k.trickBuf = 0;
  k.trickCool = 0;
}

function inRangeS(s, from, to, len) {
  const d = (((s - from) % len) + len) % len;
  const span = (((to - from) % len) + len) % len;
  return d <= span;
}

function findTrickZone(k, track, useCue = false) {
  if (!track?.tricks?.length || !track.length || k.cut >= 0) return null;
  const pt = track.at(k.s);
  if (Math.cos(wrapAngle(k.mh - pt.a)) < 0.45) return null;
  for (const z of track.tricks) {
    if (!inRangeS(k.s, useCue ? (z.cueFrom ?? z.from) : z.from, z.to, track.length)) continue;
    if (z.lat0 !== undefined && z.lat1 !== undefined) {
      if (k.lat < Math.min(z.lat0, z.lat1) || k.lat > Math.max(z.lat0, z.lat1)) continue;
    }
    return z;
  }
  return null;
}

function approachingRamp(k, track) {
  if (!track?.ramps?.length) return false;
  for (const r of track.ramps) {
    const { ux, uz, len } = r;
    if (Math.cos(wrapAngle(k.mh - r.dir)) < 0.35) continue;
    const vx = k.x - r.a.x, vz = k.z - r.a.z;
    const along = vx * ux + vz * uz;
    const perp = Math.abs(-vx * uz + vz * ux);
    if (along >= -16 && along <= len && perp <= r.half + 3) return true;
  }
  return false;
}

export function requestTrick(k) {
  if (k.finish || k.spin > 0 || k.plane > 0) return false;
  k.trickBuf = TRICK.buffer;
  return true;
}

export function canCueTrick(k, track) {
  if (k.finish || k.spin > 0 || k.plane > 0 || k.tricking || k.trickCool > 0) return false;
  if (k.air) return !!k.trickAir;
  if (k.v < TRICK.minSpeed) return false;
  return !!findTrickZone(k, track, true) || approachingRamp(k, track);
}

export function canTrickNow(k, track) {
  if (k.finish || k.spin > 0 || k.plane > 0 || k.tricking || k.trickCool > 0) return false;
  if (k.air) return !!k.trickAir;
  return k.v >= TRICK.minSpeed && !!findTrickZone(k, track, false);
}

function beginTrick(k, emit) {
  stopDrift(k);
  k.tricking = true;
  k.trickT = 0;
  k.trickBuf = 0;
  k.trickStyle = (k.stats.tricks + k.id) % 3;
  k.trickDir = k.steer ? Math.sign(k.steer) : ((k.stats.tricks + k.id) % 2 ? 1 : -1);
  emit({ type: 'trick', kart: k.id, style: k.trickStyle });
}

function updateTrick(k, track, dt, emit) {
  if (k.tricking) {
    k.trickT += dt;
    return;
  }
  if (k.trickBuf <= 0 || k.spin > 0 || k.plane > 0 || k.finish || k.trickCool > 0) return;
  if (k.air && k.trickAir) {
    const cap = Math.max(TRICK.maxVy, k.vy);
    k.vy = Math.min(cap, Math.max(k.vy + TRICK.airPop, TRICK.airMinVy));
    beginTrick(k, emit);
    return;
  }
  if (!k.air && k.v >= TRICK.minSpeed) {
    const z = findTrickZone(k, track, false);
    if (!z) return;
    const roadVy = Math.max(0, k.v * Math.tan(k.slope));
    k.air = true;
    k.airCos = Math.cos(k.roadSlope || 0);
    k.trickAir = true;
    k.vy = Math.min(TRICK.maxVy, Math.max(z.vy ?? TRICK.hopVy, roadVy + TRICK.slopeAdd));
    emit({ type: 'jump', kart: k.id });
    beginTrick(k, emit);
  }
}

function collideWalls(k, track, dt, emit, { s, lat, cut }) {
  const r = k.p.radius;
  collideRamps(k, track, emit);
  if (!track.noWalls && (!track.hasWallAt || track.hasWallAt(s, lat, cut))) {
    const d = track.wallDist(k.x, k.z, cut);
    if (d > -r) bounce(k, track.wallNormal(k.x, k.z, cut), d + r, emit);
  }
  for (const b of track.barriers) {
    const q = segDist(k.x, k.z, b.a, b.b);
    const pen = b.r + r - q.d;
    if (pen <= 0) continue;
    // barriere a quote diverse: ponte e sottopasso, anche in pendenza (y0 -> y1)
    const base = b.y0 === undefined ? 0 : b.y0 + ((b.y1 ?? b.y0) - b.y0) * q.t;
    const rel = k.y + k.gy - base;
    if (rel > b.h || rel < -1.2) continue;
    const l = q.d || 1;
    const nrm = { x: (k.x - q.px) / l, z: (k.z - q.pz) / l };
    if (b.fragile) {
      const out = Math.sin(k.mh) * nrm.x + Math.cos(k.mh) * nrm.z < 0.1; // ci va contro, o almeno ci striscia
      if (out && track.drop && (b.broken > 0 || canSmash(k))) return smash(k, track, emit);
      if (b.broken > 0) continue;
    }
    bounce(k, nrm, pen, emit);
  }
}

/** Chi ha un turbo forte addosso sfonda il guardrail fragile; da rotto ci si passa e basta. */
const canSmash = (k) => k.energy > 0 || (k.boostT > 0 && k.boostMul >= 1.3); // fungo, energia o pannello: il mini turbo non basta

function smash(k, track, emit) {
  if (!track.barriers.some((o) => o.broken > 0)) {
    for (const o of track.barriers) if (o.fragile) o.broken = 6; // si ricompone dopo qualche secondo
    emit({ type: 'smash', kart: k.id, x: k.x, y: k.gy + 0.6, z: k.z });
  }
  startDrop(k, track, emit);
}

function bounce(k, n, depth, emit) {
  k.x += n.x * depth;
  k.z += n.z * depth;
  const fx = Math.sin(k.mh), fz = Math.cos(k.mh);
  const into = fx * n.x + fz * n.z; // negativo = va contro il muro
  const push = k.ex * n.x + k.ez * n.z;
  if (push < 0) {
    k.ex -= 1.4 * push * n.x;
    k.ez -= 1.4 * push * n.z;
  }
  if (into >= 0) return;
  k.scrape = 0.25;
  const impact = -into * k.v;
  // resta la componente lungo il muro, più un piccolo rimbalzo
  const tx = fx - 1.15 * into * n.x, tz = fz - 1.15 * into * n.z;
  k.mh = Math.atan2(tx, tz);
  k.h = wrapAngle(k.h + wrapAngle(k.mh - k.h) * 0.35); // aiuto: il muso segue il muro
  if (into < -0.25) k.omega *= 0.5;
  k.v *= 1 - SPEED.wallLoss * Math.min(1, -into * 1.2);
  if (impact > 3) {
    k.stats.walls++;
    emit({ type: 'wall', kart: k.id, power: impact, x: k.x - n.x * k.p.radius, z: k.z - n.z * k.p.radius });
  }
}

/** Aereo: pilota automatico a filo di terra lungo la linea centrale. */
function stepPlane(k, track, dt, emit) {
  k.plane -= dt;
  k.omega = 0;
  const aim = track.layers && k.cut >= 0 && k.cut < 0.97 ? track.cutAt(k.cut + 13 / track.cut.length) : track.at(k.s + 13, 0);
  const want = Math.atan2(aim.x - k.x, aim.z - k.z);
  const turn = wrapAngle(want - k.h);
  k.h = wrapAngle(k.h + turn * (1 - Math.exp(-9 * dt)));
  k.mh = k.h;
  k.steer = clamp(-turn * 1.5, -1, 1); // solo estetico: inclina l'aereo
  const top = 32 * ITEM.plane.mul;
  k.v = Math.min(top, k.v + 70 * dt);
  k.ex = k.ez = 0;
  const vx = Math.sin(k.mh) * k.v, vz = Math.cos(k.mh) * k.v;
  const cosAlong = Math.cos(k.roadSlope || 0);
  if (Math.abs(cosAlong - 1) > 1e-4) {
    const ra = k.roadA, rsx = Math.sin(ra), rcz = Math.cos(ra);
    const vAlong = vx * rsx + vz * rcz;
    const vAcross = -vx * rcz + vz * rsx;
    const hzAlong = vAlong * cosAlong;
    k.x += (hzAlong * rsx - vAcross * rcz) * dt;
    k.z += (hzAlong * rcz + vAcross * rsx) * dt;
  } else {
    k.x += vx * dt;
    k.z += vz * dt;
  }
  k.y += (1.5 + k.lift - k.y) * Math.min(1, 8 * dt);
  const d = track.wallDist(k.x, k.z, k.cut);
  if (d > -k.p.radius) {
    const n = track.wallNormal(k.x, k.z, k.cut);
    k.x += n.x * (d + k.p.radius);
    k.z += n.z * (d + k.p.radius);
  }
  const before = k.gy;
  syncGround(k, track, { allowDrop: false });
  if (track.layers && k.gy < before - 3) k.y += before - k.gy; // il tuffo nella vasca si fa planando
  if (k.plane <= 0) {
    k.plane = 0;
    k.steer = 0;
    k.air = true;
    k.airCos = Math.cos(k.roadSlope || 0);
    k.vy = 0;
    k.immune = 1;
    boost(k, 0.6, 1.2, true);
    emit({ type: 'planeEnd', kart: k.id });
    // l'aereo finisce sopra il tratto del cannone: si prosegue in volo fino alla vetta
    if (track.inCannon?.(k.s)) startCannon(k, track, emit, true);
    else if (track.inJumpGap?.(k.s)) k.vy = 12;
  }
}

/** Urto tra due kart: il più leggero viene sbalzato di più. */
export function collideKarts(a, b, emit) {
  if (inLoop(a) && inLoop(b)) return collideInLoop(a, b, emit);
  if (a.flight || b.flight) return;
  if (Math.abs(a.y + a.gy - b.y - b.gy) > 1.6) return;
  const dx = b.x - a.x, dz = b.z - a.z;
  const min = a.p.radius * scaleOf(a) + b.p.radius * scaleOf(b);
  const d = Math.hypot(dx, dz);
  if (d >= min || d === 0) return;
  if (isDangerous(a) && !isDangerous(b)) hitKart(b, emit, a, 'contact');
  if (isDangerous(b) && !isDangerous(a)) hitKart(a, emit, b, 'contact');
  const nx = dx / d, nz = dz / d;
  const ma = massOf(a), mb = massOf(b);
  const shareA = mb ** 1.6 / (ma ** 1.6 + mb ** 1.6); // quanta spinta prende A
  const overlap = min - d;
  a.x -= nx * overlap * shareA;
  a.z -= nz * overlap * shareA;
  b.x += nx * overlap * (1 - shareA);
  b.z += nz * overlap * (1 - shareA);
  const rel =
    (Math.sin(a.mh) * a.v + a.ex - Math.sin(b.mh) * b.v - b.ex) * nx +
    (Math.cos(a.mh) * a.v + a.ez - Math.cos(b.mh) * b.v - b.ez) * nz;
  if (rel <= 0) return;
  const power = 5 + rel * 1.1;
  a.ex -= nx * power * shareA * BUMP.push;
  a.ez -= nz * power * shareA * BUMP.push;
  b.ex += nx * power * (1 - shareA) * BUMP.push;
  b.ez += nz * power * (1 - shareA) * BUMP.push;
  // chi è più leggero ci rimette anche velocità
  a.v *= 1 - BUMP.speedLoss * shareA;
  b.v *= 1 - BUMP.speedLoss * (1 - shareA);
  emit({ type: 'bump', a: a.id, b: b.id, power, x: a.x + nx * a.p.radius, z: a.z + nz * a.p.radius });
}

/** Due kart sul giro della morte: ci si spinge di lato; chi è lanciato dall'energy drink fa cadere l'altro. */
function collideInLoop(a, b, emit) {
  const du = b.flight.u - a.flight.u, dl = b.flight.lat - a.flight.lat;
  const min = a.p.radius * scaleOf(a) + b.p.radius * scaleOf(b), d = Math.hypot(du, dl);
  if (d >= min || d === 0) return;
  if (isDangerous(a) && !isDangerous(b)) return void hitKart(b, emit, a, 'contact');
  if (isDangerous(b) && !isDangerous(a)) return void hitKart(a, emit, b, 'contact');
  const ma = massOf(a) ** 1.6, mb = massOf(b) ** 1.6, shareA = mb / (ma + mb), push = (min - d) / d;
  a.flight.u -= du * push * shareA;
  a.flight.lat -= dl * push * shareA;
  b.flight.u += du * push * (1 - shareA);
  b.flight.lat += dl * push * (1 - shareA);
}

const scaleOf = (k) => (k.shrink > 0 ? 0.65 : 1);
const massOf = (k) => k.p.mass * (k.shrink > 0 ? 0.5 : 1) * (isDangerous(k) ? 6 : 1);

/** Dove si torna in pista: il punto, la sua posizione lungo il giro e sulla scorciatoia (-1 = sulla pista). */
function respawnSpot(k, track) {
  let p = null;
  let rs = k.s, rcut = -1;
  if (track.hasVoid) {
    // dove si era a terra l'ultima volta: sulla scorciatoia o sulla pista, mai sopra il vuoto del cannone
    const safe = k.safe ?? { s: k.s, cut: k.cut };
    if (safe.cut >= 0 && track.cut) {
      rcut = Math.max(0.03, safe.cut - 5 / track.cut.length);
      const c = track.cutAt(rcut);
      p = { x: c.x, z: c.z, y: c.y, a: c.a };
    } else {
      let s = safe.s - 3;
      const c = track.cannon;
      if (c && track.wrapS(s - c.from + 6) < c.len + 6) s = c.from - 14;
      for (const g of track.jumpGaps ?? []) {
        // a ridosso di un salto (o sopra): si riparte da prima, con la rincorsa per rifarlo
        const span = g.to - g.from;
        const near = track.open ? s > g.from - 16 && s < g.to + 8 : track.wrapS(s - g.from + 16) < track.wrapS(span) + 24;
        if (near) s = g.from - 26;
      }
      for (const q of track.holes ?? []) if (track.wrapS(s - q.s + 20) < 28) s = q.s - 42; // prima della rampa che lo salta
      if (track.open) s = clamp(s, 0, track.length - 10);
      rs = track.wrapS(s);
      p = track.at(rs, 0);
    }
  } else p = track.at(k.s, 0);
  return { p, s: rs, cut: rcut };
}

/** Rimette il kart in pista e lo lascia cadere da `y` metri. `spot`: dove, se è già deciso. */
export function respawn(k, track, emit, spot = respawnSpot(k, track), y = 2.5) {
  const { p, s: rs, cut: rcut } = spot;
  const drone = k.flight?.kind === 'drone';
  k.gy = p.y ?? 0;
  k.flight = null;
  if (track.hasVoid) {
    k.idx = -1; // cadendo si era finiti accanto ad altri tratti: la posizione si cerca da capo
    k.safe = null;
    k.void = false;
  }
  Object.assign(k, {
    x: p.x, z: p.z, y, lift: 0, vy: 0, air: true, airCos: 1, h: p.a, mh: p.a, v: 6, ex: 0, ez: 0,
    steer: 0, omega: 0, driftCmd: false, slope: 0, roadA: p.a, roadSlope: 0, roadBank: 0, slide: 0, spin: 0, stuck: 0, wrong: 0, hops: 0, immune: 1.5,
  });
  if (track.roadFrame) {
    const rf = track.roadFrame(rs, rcut);
    k.roadA = rf.a;
    k.roadSlope = rf.slope;
    k.roadBank = rf.bank ?? 0;
    k.slope = clamp(rf.slope, -(track.pitch ?? 0.35), track.pitch ?? 0.35);
  }
  stopDrift(k);
  clearTrick(k);
  emit({ type: 'respawn', kart: k.id, drone });
}
