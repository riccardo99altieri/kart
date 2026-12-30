import { DRIFT } from './config.js';
import { canTrickNow, driftSteerFor, requestTrick, steerFor } from './kart.js';
import { useItem } from './items.js';
import { clamp, wrapAngle } from './util.js';

// L'IA usa gli stessi comandi del giocatore: sterzo normale, derapata o niente.
// skill 0..1: precisione, coraggio in derapata, prontezza.

export function createAi(rng, skill = 0.8) {
  return {
    skill,
    lane: (rng() - 0.5) * 7,
    laneT: 0,
    wobble: rng() * 10,
    react: 0,
    hold: 0,
    drift: 0, // verso della derapata voluta
    useCut: false,
    decided: false,
    trickTried: false,
    itemT: 0,
    dropDecided: false,
    useDrop: false,
    route: null, // strada alternativa scelta (circuiti a più piani)
    routeSeen: null,
  };
}

const canIgnoreDirt = (k) => k.energy > 0 || k.tyres > 2.5 || (k.item && ['nitro', 'tyres', 'energy'].includes(k.item.type));

export function thinkAi(race, k, dt) {
  const { track, rng } = race;
  const m = k.ai;
  const distTo = (targetS) => (track.distAhead ? track.distAhead(k.s, targetS) : track.wrapS(targetS - k.s));
  // quanto manca alla scorciatoia che si prende in volo: il nitro lì serve tutto
  const jumpIn = track.cut && track.def.shortcut.jump ? distTo(track.cutFrom) : Infinity;
  if (k.flight?.kind === 'loop' && k.plane <= 0) {
    // sul giro della morte si cerca una corsia libera da olio e si usano gli strumenti come sempre
    const f = k.flight;
    let lane = clamp(m.lane * 0.4, -2.4, 2.4);
    for (const o of race.oils) {
      const q = m.skill > 0.45 && Math.hypot(o.x - k.x, o.y - k.gy, o.z - k.z) < 26 ? track.loop.find(o.x, o.y, o.z) : null;
      if (q && q.u > f.u + 1 && Math.abs(q.lat - f.lat) < 2.6) lane = q.lat > 0 ? q.lat - 3.2 : q.lat + 3.2;
    }
    const want = clamp((f.lat - lane) * 0.09, -0.3, 0.3) - wrapAngle(k.h - track.loop.a);
    k.dir = Math.abs(want) < 0.03 ? 0 : -Math.sign(want);
    k.driftCmd = false;
    m.drift = 0;
    thinkItem(race, k, dt, 0);
    return;
  }
  if (k.spin > 0 || k.plane > 0 || k.flight) {
    k.dir = 0;
    k.driftCmd = false;
    m.drift = 0;
    // sparati dal cannone: un'acrobazia in volo vale il mini turbo all'atterraggio
    if (k.flight && canTrickNow(k, track) && !m.trickTried) {
      m.trickTried = true;
      if (rng() < 0.3 + 0.6 * m.skill) requestTrick(k);
    }
    return;
  }

  // ogni tanto cambia corsia
  m.laneT -= dt;
  if (m.laneT <= 0) {
    m.laneT = 2 + rng() * 3;
    m.lane = (rng() - 0.5) * 8;
  }

  // scorciatoia: conviene con uno strumento giusto o con un kart pesante.
  // Se ci si entra in volo (`jump`), senza turbo si finisce dritti in acqua: niente azzardi.
  if (track.routes) chooseRoute(race, k);
  else if (track.cut && !track.def.shortcut.human) { // `human`: un salto per chi guida davvero, la CPU non ci prova
    const toCut = distTo(track.cutFrom);
    const jump = track.def.shortcut.jump;
    // sulla rampa sospesa ormai ci si è: tornare verso la pista vorrebbe dire cadere
    if (k.cut >= (track.def.shortcut.bandFrom ?? 0) - 0.14 && track.def.shortcut.boost) m.useCut = m.decided = true;
    if (toCut > (track.def.shortcut.dare?.think ?? 60) && k.cut < 0 && !(toCut > track.length - 40)) {
      m.decided = false;
      m.useCut = false;
    } else if (jump && toCut < (track.shortcutRamp ? 85 : track.def.shortcut.dare?.think ?? 55)) {
      // col salto serve lo slancio: la voglia si tira a sorte una volta, ma lo slancio
      // si ricontrolla fino allo stacco, perché il mini turbo arriva all'ultimo
      if (!m.decided) {
        m.decided = true;
        m.dare = rng() < 0.6 + 0.5 * m.skill;
      }
      // `dare`: un volo lungo in fondo a un rettilineo. Si mira alla bocca da lontano (`aim`), si accende a `fire`; un turbo che sta finendo non basta: serve lo strumento o un turbo bello pieno
      const push = track.def.shortcut.dare ? k.energy > 1.2 || ['nitro', 'energy'].includes(k.item?.type) || (k.boostT > 0.9 && k.boostMul >= 1.24) : k.boostT > 0.3 || k.energy > 0.6 || k.item?.type === 'nitro' || (k.drifting && k.level >= 1);
      if (toCut > (track.def.shortcut.dare?.lock ?? 20)) m.useCut = m.dare && push; // sotto i 20 m (o `lock`) la scelta è fatta
    } else if (!jump && toCut < 45 && !m.decided) {
      m.decided = true;
      if (track.def.shortcut.boost) {
        // rampa tutta turbo senza protezioni: piena di blocchi, la cerca chi è senza strumento
        m.useCut = m.skill > 0.4 && rng() < (k.item ? 0.12 : 0.5) * (0.4 + 0.6 * m.skill);
      } else {
        const worth = canIgnoreDirt(k) || k.p.offroadKeep > race.cutBreakEven;
        m.useCut = worth && rng() < 0.35 + 0.6 * m.skill;
      }
    }
  }

  // guardrail fragile del ponte: con un turbo in mano lo si sfonda e si cade sulla pista di sotto
  let dropAim = null;
  if (track.drop) {
    const d = track.drop;
    const to = track.wrapS(d.from - k.s);
    if (to > 110 && to < track.length - 20) {
      m.dropDecided = false;
      m.useDrop = false;
    } else if (to < 100 && !m.dropDecided) {
      m.dropDecided = true;
      const fuel = k.energy > 1 || ['nitro', 'energy'].includes(k.item?.type);
      m.useDrop = fuel && m.skill > 0.45 && rng() < 0.25 + 0.6 * m.skill;
    }
    if (m.useDrop && to < 70) {
      const span = d.to - d.from;
      dropAim = track.at(d.from + span * 0.55, d.side * (track.road + 4));
      const fueled = k.energy > 0 || (k.boostT > 0.25 && k.boostMul >= 1.2);
      if (!fueled && to < 30 && k.item && ['nitro', 'energy'].includes(k.item.type)) useItem(race, k);
      if (!fueled && to < 12 && !(k.item && ['nitro', 'energy'].includes(k.item.type))) m.useDrop = false;
    }
  }

  // --- punto da raggiungere ---
  // `aiLine`: su una strada senza sponde la CPU guarda più avanti e sta più al centro
  const { base = 7, ahead = 0.36, spread } = track.def.aiLine ?? {};
  const look = base + k.v * ahead;
  let near = track.turnAhead(k.s, 26); // curva imminente
  let far = track.turnAhead(k.s + 4, 60);
  let aim;
  let curve = near;
  const inCut = k.cut >= 0;
  const toCut = track.cut ? distTo(track.cutFrom) : Infinity;
  const toRamp = track.shortcutRamp ? distTo(track.shortcutRamp.s) : Infinity;
  const routeAim = m.route ? track.routeAim(m.route, k.x, k.z, m.route.pipe ? 6 + k.v * 0.2 : 11) : null;
  if (routeAim) {
    aim = routeAim;
    curve = near = far = 0;
    // sul dentifricio si passa solo col turbo: lo strumento si accende appena le ruote toccano la pasta
    // (prima no: lanciati non si chiude la curva a U; il mini turbo della derapata non basta, la pasta lo frena)
    const sticky = track.zoneAt(k.x, k.z, k.s, k.lat, k.cut)?.rough;
    if (m.route.boost && sticky && k.item && !(k.boostSafe && k.boostT > 0.1) && k.energy <= 0 && k.tyres <= 0 && PUSH.includes(k.item.type)) useItem(race, k);
  } else if (dropAim) {
    aim = dropAim;
    curve = near = far = 0;
  } else if (m.useCut && track.shortcutRamp && !inCut && toRamp < 85 && toRamp > 0) {
    // rampa di lancio verso la scorciatoia: punta dritto alla rampa finché non stacca
    aim = toRamp < 12 ? track.shortcutRamp.b : track.shortcutRamp.a;
    curve = near = far = 0;
    if (toRamp < 30 && k.item && !k.tyres && !k.energy && k.boostT < 0.1 && ['nitro', 'tyres', 'energy'].includes(k.item.type)) useItem(race, k);
  } else if (m.useCut && (inCut || toCut < (track.def.shortcut.dare?.aim ?? 0) || toCut < (track.def.shortcut.jump || track.def.shortcut.boost ? 26 : 14))) {
    const len = track.cut.length;
    const t = inCut ? k.cut : -toCut / len;
    // sul nastro stretto si guarda più vicino: si corregge prima
    const ahead = t + (track.def.shortcut.boost ? 6 + k.v * 0.24 : look) / len;
    aim = ahead < 1 ? track.cutAt(Math.max(ahead, 0.08)) : track.at(track.cutTo + (ahead - 1) * len, 2);
    curve = 0;
    near = 0; // puntando alla scorciatoia non si deve derapare dietro alla curva
    far = 0;
    // nel salto il turbo serve prima di staccare, non dopo
    const soon = track.def.shortcut.jump ? !inCut && toCut < (track.def.shortcut.dare?.fire ?? 26) : inCut;
    if (soon && k.item && !k.tyres && !k.energy && k.boostT < 0.1 && ['nitro', 'tyres', 'energy'].includes(k.item.type)) useItem(race, k);
  } else {
    // traiettoria: largo prima, all'interno nella curva (su piste larghe usa tutta la carreggiata)
    const wide = track.road > 12;
    const bridge = track.isBridge?.(k.s);
    const localRoad = track.roadHalfAt ? track.roadHalfAt(k.s) : track.road;
    const tub = track.inBasin?.(k.s) ? track.basin.halfAt(track.basinU(k.s)) : 0;
    const maxLat = tub ? Math.max(9.5, tub - 18) : bridge ? Math.max(4.5, localRoad - 3.5) : (track.road > 9.5 ? (track.loop ? localRoad : track.road) - 3.0 : 6.4);
    const laneScale = wide ? 1.65 : (track.road > 9.5 ? 0.85 : 0.6);
    let lat = m.lane * (spread ?? laneScale) + clamp(curve * 4.5, -5, 5);
    if (tub) lat = tubLane(track, m, k, lat, maxLat);
    if (m.useCut && toCut < 45) lat = (track.def.shortcut.boost ? 4 : 5.5) * track.cutSide;
    // la rampa sospesa si apre di fianco alla pista: chi non la vuole resta dall'altra parte
    if (track.def.shortcut?.boost && !m.useCut && track.wrapS(k.s - track.cutFrom + 25) < 60) {
      lat = track.cutSide > 0 ? Math.min(lat, 0.5) : Math.max(lat, -0.5);
    }
    if (track.shortcutRamp && !m.useCut && toRamp < 45) {
      lat = track.shortcutRamp.lat < 0 ? Math.max(lat, -8) : Math.min(lat, 8);
    }
    lat = avoid(race, k, lat, look, wide, maxLat);
    if (track.holes.length) lat = skipHoles(track, k, lat, maxLat);
    // le rampe che tagliano nel vuoto (`human`) la CPU le lascia a chi guida: ci passa di fianco
    for (const r of track.ramps ?? []) if (r.human && distTo(r.s) < 45) lat = r.lat > 0 ? Math.min(lat, r.lat - r.half - 2.6) : Math.max(lat, r.lat + r.half + 2.6);
    // un turbo subito prima di una curva senza sponde (`wild`): la CPU sa che finirebbe di sotto
    for (const q of track.pads) if (q.wild && distTo(q.s) < 45 && Math.abs(lat - q.lat) < q.half + 2.4) lat = q.lat + (q.lat > 0 ? -1 : 1) * (q.half + 2.4);
    // davanti a una rampa di lancio sul vuoto ci si allinea dritti al centro
    for (const r of track.ramps ?? []) {
      if (!r.launch || tub) continue;
      const dLaunch = distTo(r.s);
      if (dLaunch >= 0 && dLaunch < 38) lat = clamp(lat, -4.5, 4.5);
    }
    aim = track.at(k.s + look, clamp(lat, -maxLat, maxLat));
  }

  m.wobble += dt;
  const noise = Math.sin(m.wobble * 1.7) * 0.05 * (1.2 - m.skill);
  const alpha = wrapAngle(Math.atan2(aim.x - k.x, aim.z - k.z) - k.mh) + noise;
  const dist = Math.hypot(aim.x - k.x, aim.z - k.z);
  const wantOmega = (-2 * Math.max(k.v, 12) * Math.sin(alpha)) / dist;

  let cmd = 0;
  let driftCmd = false;
  let want = 0;
  // per imboccare la rampa turbo stretta serve la traiettoria pulita, non la derapata
  if (m.useCut && track.def.shortcut.boost && (inCut || toCut < 40)) near = far = 0;
  if (!k.drifting) {
    const ok = !k.air && k.v > k.p.vmax * 0.6;
    if (ok && Math.abs(near) > 0.30 && Math.abs(far) > 0.70 && near * far > 0 && wantOmega * near > 0) m.drift = Math.sign(near);
    else if (!ok || Math.abs(near) < 0.18) m.drift = 0;

    if (m.drift) {
      cmd = m.drift;
      driftCmd = true;
    } else {
      want = steerFor(wantOmega);
      if (Math.abs(want) < 0.08) cmd = 0;
      else if (want > k.steer + 0.06) cmd = 1;
      else if (want < k.steer - 0.06) cmd = -1;
      else if (k.dir !== 0 && want * k.dir > 0.15) cmd = k.dir;
      else cmd = 0;
    }
  } else {
    const side = Math.sign(k.steer || k.driftDir || m.drift || 1);
    m.drift = side;
    const done = Math.abs(track.turnAhead(k.s, 13 + 7 * m.skill)) < 0.16 && Math.abs(alpha) < 0.25;
    const flip = near * side < 0 && Math.abs(near) > 0.30 && m.skill > 0.55; // zigzag nella S
    want = driftSteerFor(wantOmega);
    if (flip) want = -side * Math.max(Math.abs(want), 0.40);
    else if (done) want = 0;
    else if (want * side < DRIFT.straightZone + 0.08) want = side * (want * side < -0.45 ? 0 : DRIFT.straightZone + 0.08);
    const diff = want - k.steer;
    const tol = want === 0 ? DRIFT.straightZone * 0.75 : 0.06;
    cmd = Math.abs(diff) > tol ? Math.sign(diff) : 0;
  }

  // --- comando con un minimo di ritardo, come un dito vero ---
  m.react -= dt;
  const urgent = (!k.drifting && driftCmd) || (k.drifting && want === 0 && Math.abs(k.steer) <= DRIFT.straightZone * 0.85);
  if (m.react <= 0 || urgent) {
    k.dir = cmd;
    k.driftCmd = driftCmd;
    m.react = 0.02 + 0.05 * (1 - m.skill);
  }

  thinkItem(race, k, dt, near, jumpIn);
  if (canTrickNow(k, track)) {
    if (!m.trickTried) {
      m.trickTried = true;
      if (rng() < 0.25 + 0.65 * m.skill) requestTrick(k);
    }
  } else if (!k.air) {
    m.trickTried = false;
  }
}

/** Circuiti a più piani: davanti a una strada alternativa si decide una volta sola se prenderla. */
function chooseRoute(race, k) {
  const { track, rng } = race;
  const m = k.ai;
  if (k.cut >= 0) { // dentro lo scarico, voluto o no, si può solo andare avanti
    m.route = track.routes.find((r) => r.pipe);
    return;
  }
  if (m.route && (track.inBasin(k.s) || track.wrapS(k.s - m.route.from + 20) > m.route.to - m.route.from + 20)) m.route = null;
  const next = track.routes.find((r) => track.wrapS(r.from - k.s) < 12);
  if (!next) {
    if (!m.route) m.routeSeen = null;
    return;
  }
  if (m.routeSeen === next) {
    // la voglia c'è già, il turbo si controlla fino all'imbocco
    if (m.route === next && next.boost && !hasPush(k)) m.route = null;
    return;
  }
  m.routeSeen = next;
  m.route = rng() < (next.boost ? (hasPush(k) ? 0.3 + 0.65 * m.skill : 0) : 0.08 + 0.3 * m.skill) ? next : null;
}

const PUSH = ['nitro', 'tyres', 'energy'];
const hasPush = (k) => k.energy > 1.5 || k.tyres > 1.5 || PUSH.includes(k.item?.type);

/** Nella vasca c'è spazio: ognuno si sceglie la sua corsia, anche lontano dal centro, e all'uscita si converge. */
function tubLane(track, m, k, lat, maxLat) {
  const u = track.basinU(k.s);
  const { funnel, len } = track.basin;
  const spread = clamp((funnel + 40 - u) / 120, 0, 1) * clamp((u - 20) / 50, 0, 1);
  return clamp(lat + (m.lane / 4) * 26 * spread, -maxLat, maxLat) * (u > len - 45 ? 0.5 : 1);
}

/** Un buco davanti: chi è in linea con la rampa che lo salta tira dritto, gli altri gli passano accanto. */
function skipHoles(track, k, lat, maxLat) {
  for (const o of track.holes) {
    const d = track.wrapS(o.s - k.s);
    if (d > 55 || k.air || k.lift > 0) continue;
    if (track.ramps.some((r) => track.wrapS(o.s - r.s) < 20 && d > 12 && Math.abs(k.lat - r.lat) < r.half - 1.2)) return o.lat - 1.5;
    if (Math.abs(lat - o.lat) < o.r + 2.6 || Math.abs(k.lat - o.lat) < o.r + 2.6) {
      const side = k.lat < o.lat ? -1 : 1;
      return clamp(o.lat + side * (o.r + 4), -maxLat, maxLat);
    }
  }
  return lat;
}

/** Sposta la traiettoria per prendere un blocco, schivare olio/ostacoli/nemici o prendere un boost. */
function avoid(race, k, lat, look, wide = false, maxLat = 6.4) {
  const { track } = race;
  const fx = Math.sin(k.mh), fz = Math.cos(k.mh);
  for (const o of race.oils) {
    const dx = o.x - k.x, dz = o.z - k.z;
    const f = dx * fx + dz * fz;
    if (f < 2 || f > 24) continue;
    const side = -dx * fz + dz * fx; // positivo = olio a destra
    if (Math.abs(side) < 2.6 && k.ai.skill > 0.45) return k.lat + (side > 0 ? -4 : 4);
  }
  if (race.time < 4) { // al via qualcuno può essere fermo col motore rotto
    for (const o of race.karts) {
      if (o.stall <= 0 || o === k) continue;
      const dx = o.x - k.x, dz = o.z - k.z, f = dx * fx + dz * fz, side = -dx * fz + dz * fx;
      if (f > 1 && f < 22 && Math.abs(side) < 2.4) return o.lat > 0 ? o.lat - 3.6 : o.lat + 3.6;
    }
  }
  if ((wide || track.road > 9.5) && k.ai.skill > 0.35) {
    for (const o of race.obstacles ?? []) {
      if (o.broken > 0) continue;
      const dx = o.x - k.x, dz = o.z - k.z;
      const f = dx * fx + dz * fz;
      if (f < 2 || f > 36) continue;
      const side = -dx * fz + dz * fx;
      if (Math.abs(side) < o.r + 2.4) {
        const dodge = o.r + 4.5;
        const leftLat = k.lat - dodge, rightLat = k.lat + dodge;
        if (side > 0) return leftLat >= -maxLat ? leftLat : rightLat;
        return rightLat <= maxLat ? rightLat : leftLat;
      }
    }
    for (const e of race.enemies ?? []) {
      if (e.stun > 0) continue;
      if (e.kind === 'thwomp' && e.phase === 'hover' && e.dropY > 4.5 && e.timer < e.interval - 0.5) continue;
      const dx = e.x - k.x, dz = e.z - k.z;
      const f = dx * fx + dz * fz;
      if (f < 2 || f > 38) continue;
      const side = -dx * fz + dz * fx;
      if (Math.abs(side) < e.r + 2.8) {
        const dodge = e.r + 5.2;
        const leftLat = k.lat - dodge, rightLat = k.lat + dodge;
        if (side > 0) return leftLat >= -maxLat ? leftLat : rightLat;
        return rightLat <= maxLat ? rightLat : leftLat;
      }
    }
  }
  if (!k.item && k.roulette <= 0) {
    let best = null, bd = 42;
    for (const b of race.boxes) {
      if (b.cool > 0) continue;
      const dx = b.x - k.x, dz = b.z - k.z;
      const f = dx * fx + dz * fz;
      if (f < 4 || f > 40) continue;
      const side = Math.abs(-dx * fz + dz * fx);
      if (track.layers && Math.abs(b.y - k.gy) > 7) continue; // è su un altro piano
      if (side < (wide ? 11 : 7) && f + side * 2 < bd) { bd = f + side * 2; best = b; }
    }
    if (best) return clamp(track.locate(best.x, best.z, -1).lat, -maxLat, maxLat);
  }
  if ((wide || track.road > 9.5) && k.ai.skill > 0.5 && track.pads?.length) {
    let bestPad = null, bd = 44;
    for (const p of track.pads) {
      if (p.wild) continue;
      const f = track.distAhead ? track.distAhead(k.s, p.s) : p.s - k.s;
      if (f < 8 || f > 42) continue;
      const dLat = Math.abs(p.lat - k.lat);
      if (dLat < 9 && f + dLat * 2 < bd) { bd = f + dLat * 2; bestPad = p; }
    }
    if (bestPad) return clamp(bestPad.lat, -maxLat, maxLat);
  }
  return lat;
}

function thinkItem(race, k, dt, near, jumpIn = Infinity) {
  const m = k.ai;
  if (!k.item || k.roulette > 0) {
    m.itemT = 0.5 + race.rng() * 2.2;
    m.hold = 0;
    return;
  }
  m.itemT -= dt;
  m.hold += dt;
  if (m.itemT > 0) return;
  const late = m.hold > 9;
  const straight = Math.abs(near) < 0.15 && !k.drifting;
  const behind = race.karts.some((o) => o !== k && gap(race, o, k) > 2 && gap(race, o, k) < 14);
  let go = false;
  let back = false; // lancio all'indietro
  const rival = (o, rear) => o !== k && !o.finish && inSights(k, o, rear);
  switch (k.item.type) {
    case 'oil': go = behind || late; break;
    case 'green':
      back = !race.karts.some((o) => rival(o, false)) && race.karts.some((o) => rival(o, true));
      go = late || back || race.karts.some((o) => rival(o, false));
      break;
    case 'red':
      // davanti c'è qualcuno da inseguire; se invece qualcuno ti sta incollato dietro, il rosso va a dritto verso di lui
      back = k.rank === 1 && race.karts.some((o) => rival(o, true));
      go = back || (k.rank > 1 && (late || gap(race, k, race.order[k.rank - 2]) < 70));
      break;
    case 'blue': go = k.rank > 1 || late; break;
    case 'nitro': go = !m.route?.boost && straight && !k.offroad && k.boostT <= 0 && !m.useCut && !m.useDrop && jumpIn > 70; break;
    case 'energy': go = !m.useDrop; break;
    case 'spring': go = late || (straight && behind); break;
    case 'plug': go = Math.abs(near) > 0.3 || late; break;
    case 'tyres': go = m.useCut || late; break;
    case 'shield':
    case 'shield2': go = k.shield <= 0 && (threatened(race, k) || behind || late); break;
    default: go = true;
  }
  if (go && useItem(race, k, back)) m.itemT = 0.5 + race.rng() * 1.5;
}

/** Un laser rosso o blu punta proprio a me. */
const threatened = (race, k) => race.lasers.some((l) => l.target === k.id && l.owner !== k.id);

/** Quanti metri b è davanti ad a. */
const gap = (race, a, b) => b.prog - a.prog;

/** `o` è dritto davanti a `k` (o dritto dietro, con `rear`), a tiro di laser. */
function inSights(k, o, rear = false) {
  const dx = o.x - k.x, dz = o.z - k.z;
  const d = Math.hypot(dx, dz);
  return d > 4 && d < 38 && Math.abs(wrapAngle(Math.atan2(dx, dz) - k.h - (rear ? Math.PI : 0))) < 0.09;
}
