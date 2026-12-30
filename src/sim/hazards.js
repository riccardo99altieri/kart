import { ITEM } from './config.js';
import { flattenKart, hitKart, isDangerous } from './kart.js';
import { clamp, wrapAngle } from './util.js';

/**
 * Inizializza gli ostacoli distruttibili e i nemici dinamici del circuito.
 */
export function initHazards(track) {
  const obstacles = (track.obstacles ?? []).map((o, i) => ({
    ...o,
    id: i + 1,
    broken: 0,
  }));

  const enemies = (track.enemies ?? []).map((e, i) => {
    const id = i + 1;
    if (e.kind === 'thwomp') {
      return {
        ...e,
        id,
        x: e.x,
        baseY: e.baseY,
        dropY: e.hoverH,
        y: e.baseY + e.hoverH,
        z: e.z,
        a: e.a,
        phase: 'hover',
        timer: e.phaseOffset ?? 0,
        bobT: i * 1.1,
        shake: 0,
        stun: 0,
      };
    }
    const wp0 = e.waypoints[0];
    const wp1 = e.waypoints[1] ?? wp0;
    return {
      ...e,
      id,
      wpIdx: 0,
      dir: 1,
      x: wp0.x,
      y: wp0.y,
      z: wp0.z,
      a: Math.atan2(wp1.x - wp0.x, wp1.z - wp0.z),
      walkT: i * 1.3,
      stun: 0,
    };
  });

  return { obstacles, enemies };
}

/**
 * Aggiorna nemici (Thwomp e pattuglie su waypoint), rigenerazione ostacoli
 * e collisioni con i kart.
 */
export function stepHazards(race, dt) {
  const { track, karts, obstacles, enemies } = race;
  if (!obstacles.length && !enemies.length) return;

  for (const o of obstacles) {
    if (o.broken > 0) o.broken = Math.max(0, o.broken - dt);
  }

  for (const e of enemies) {
    if (e.stun > 0) e.stun = Math.max(0, e.stun - dt);
    if (e.kind === 'thwomp') stepThwomp(e, race, dt);
    else if (e.kind === 'patrol') stepPatrol(e, track, dt);
  }

  // collisioni kart vs ostacoli
  for (const o of obstacles) {
    if (o.broken > 0) continue;
    for (const k of karts) {
      if (k.flight || k.finish) continue;
      const dx = k.x - o.x, dz = k.z - o.z;
      const minD = o.r + k.p.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      const ky = k.y + k.gy;
      if (ky < o.y - 1.2 || ky > o.y + o.h) continue;
      if (o.destructible && isDangerous(k)) {
        o.broken = 8;
        race.emit({ type: 'smashObstacle', id: o.id, kart: k.id, x: o.x, y: o.y + 1.2, z: o.z });
        break;
      }
      const d = Math.sqrt(d2) || 1;
      const nx = dx / d, nz = dz / d;
      k.x = o.x + nx * minD;
      k.z = o.z + nz * minD;
      if (o.effect === 'bounce') bounceOff(race, k, o, nx, nz);
      else hitKart(k, race.emit, null, 'obstacle');
    }
  }

  // collisioni kart vs nemici
  for (const e of enemies) {
    if (e.stun > 0) continue;
    for (const k of karts) {
      if (k.flight || k.finish) continue;
      const dx = k.x - e.x, dz = k.z - e.z;
      const minD = e.r + k.p.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      const ky = k.y + k.gy;
      const botPad = e.kind === 'thwomp' ? 1.8 : 1.2;
      const topH = e.kind === 'thwomp' ? (e.h ?? 5.4) : 3.8;
      if (ky < e.y - botPad || ky > e.y + topH) continue;
      if (isDangerous(k)) {
        e.stun = 5;
        race.emit({ type: 'hitEnemy', id: e.id, kart: k.id, x: e.x, y: e.y + 1.2, z: e.z });
        break;
      }
      if (e.effect === 'flatten' && (e.phase === 'slam' || k.flat > 0)) {
        flattenKart(k, race.emit, e.flat ?? 1.5); // preso in pieno dall'alto: resta sotto, piatto
        continue;
      }
      const d = Math.sqrt(d2) || 1;
      const nx = dx / d, nz = dz / d;
      k.x = e.x + nx * minD;
      k.z = e.z + nz * minD;
      if (e.effect === 'bounce' || e.effect === 'flatten') bounceOff(race, k, e, nx, nz, 'bumper');
      else hitKart(k, race.emit, null, 'enemy');
    }
  }
}

/** Gomma (la paperella, gli autoscontri): niente testacoda, si rimbalza indietro e si perde lo slancio. */
function bounceOff(race, k, o, nx, nz, type = 'squeak') {
  const into = Math.sin(k.mh) * nx + Math.cos(k.mh) * nz;
  k.ex = nx * 15;
  k.ez = nz * 15;
  if (into < 0) {
    k.v *= 1 + 0.65 * into; // di striscio si perde poco, di muso quasi tutto
    k.mh = Math.atan2(Math.sin(k.mh) - 1.4 * into * nx, Math.cos(k.mh) - 1.4 * into * nz);
    k.h = wrapAngle(k.h + wrapAngle(k.mh - k.h) * 0.6);
  }
  race.emit({ type, id: o.id, kart: k.id, x: k.x, y: k.gy + k.y, z: k.z, nx, nz });
}

function stepThwomp(e, race, dt) {
  const { karts } = race;
  // chi oscilla si muove solo da sospeso: dal momento in cui mira resta dov'è
  if (!e.sway || e.stun > 0 || e.phase === 'hover' || e.phase === 'rise') e.bobT += dt;
  placeThwomp(e);
  if (e.stun > 0) {
    e.dropY = Math.min(e.hoverH + 2.0, e.dropY + dt * 14);
    e.shake = 0;
    e.phase = 'hover';
    e.timer = 0;
  } else {
    switch (e.phase) {
      case 'hover': {
        e.timer += dt;
        e.shake = 0;
        e.dropY = e.hoverH + Math.sin(e.bobT * 2.6) * 0.25;
        const triggered = e.timer >= 0.45 && karts.some((k) => {
          if (k.finish || k.flight) return false;
          const d2 = (k.x - e.x) ** 2 + (k.z - e.z) ** 2;
          return d2 <= e.triggerR * e.triggerR;
        });
        if (triggered || e.timer >= e.interval) {
          e.phase = 'warn';
          e.timer = 0;
        }
        break;
      }
      case 'warn': {
        e.timer += dt;
        const u = clamp(e.timer / 0.36, 0, 1);
        e.dropY = e.hoverH + Math.sin(u * Math.PI) * 0.55;
        e.shake = 1;
        if (e.timer >= 0.36) {
          e.phase = 'slam';
          e.timer = 0;
        }
        break;
      }
      case 'slam': {
        e.timer += dt;
        const u = clamp(e.timer / 0.24, 0, 1);
        e.dropY = e.hoverH * (1 - u * u);
        e.shake = 0;
        if (e.timer >= 0.24) {
          e.dropY = 0;
          e.phase = 'rest';
          e.timer = 0;
          race.emit({ type: 'thwompSlam', id: e.id, x: e.x, y: e.baseY, z: e.z, r: e.r });
        }
        break;
      }
      case 'rest': {
        e.timer += dt;
        e.dropY = 0;
        e.shake = 0;
        if (e.timer >= e.rest) {
          e.phase = 'rise';
          e.timer = 0;
        }
        break;
      }
      case 'rise': {
        e.timer += dt;
        const u = clamp(e.timer / e.rise, 0, 1);
        e.dropY = e.hoverH * (u * u * (3 - 2 * u));
        e.shake = 0;
        if (e.timer >= e.rise) {
          e.dropY = e.hoverH;
          e.phase = 'hover';
          e.timer = 0;
        }
        break;
      }
    }
  }
  e.y = e.baseY + e.dropY;
}

/** Un Thwomp che oscilla: di lato sopra la strada, seguendo il suo orologio `bobT`. */
export function placeThwomp(e) {
  if (!e.sway) return;
  const off = Math.sin(e.bobT * e.swaySpeed) * e.sway;
  e.x = e.cx + e.rx * off;
  e.z = e.cz + e.rz * off;
}

function stepPatrol(e, track, dt) {
  if (e.stun > 0 || e.waypoints.length < 2) return;
  const n = e.waypoints.length;
  let nextIdx = e.wpIdx + e.dir;
  if (nextIdx >= n || nextIdx < 0) {
    e.dir *= -1;
    nextIdx = e.wpIdx + e.dir;
  }
  const target = e.waypoints[nextIdx];
  const dx = target.x - e.x, dz = target.z - e.z;
  const dist = Math.hypot(dx, dz);
  const step = e.speed * dt;
  e.walkT += step;

  if (dist <= step + 0.05) {
    e.x = target.x;
    e.z = target.z;
    e.y = target.y;
    e.wpIdx = nextIdx;
    let lookIdx = e.wpIdx + e.dir;
    if (lookIdx >= n || lookIdx < 0) lookIdx = e.wpIdx - e.dir;
    const nxt = e.waypoints[lookIdx];
    if (nxt) e.a = Math.atan2(nxt.x - e.x, nxt.z - e.z);
  } else {
    const ux = dx / dist, uz = dz / dist;
    e.x += ux * step;
    e.z += uz * step;
    e.a = Math.atan2(ux, uz);
    const prev = e.waypoints[e.wpIdx];
    const segLen = Math.hypot(target.x - prev.x, target.z - prev.z) || 1;
    const frac = clamp(1 - dist / segLen, 0, 1);
    const roadY = track.heightAt ? track.heightAt(prev.s + (target.s - prev.s) * frac) : prev.y + (target.y - prev.y) * frac;
    e.y = roadY;
  }
}

/**
 * Un laser verde o rosso colpisce un ostacolo distruttibile o un nemico.
 * Restituisce true se il laser è esploso sull'impatto.
 */
export function hitHazardsByLaser(race, l) {
  for (const o of race.obstacles) {
    if (o.broken > 0 || !o.destructible) continue;
    const d2 = (o.x - l.x) ** 2 + (o.z - l.z) ** 2;
    if (d2 > (o.r + 0.5) ** 2) continue;
    if (l.y < o.y - 0.8 || l.y > o.y + o.h + 0.8) continue;
    o.broken = 8;
    race.emit({ type: 'smashObstacle', id: o.id, kart: l.owner, x: o.x, y: o.y + 1.2, z: o.z });
    l.dead = true;
    race.emit({ type: 'burst', color: l.type, x: l.x, y: l.y, z: l.z });
    return true;
  }
  for (const e of race.enemies) {
    if (e.stun > 0) continue;
    const d2 = (e.x - l.x) ** 2 + (e.z - l.z) ** 2;
    if (d2 > (e.r + 0.5) ** 2) continue;
    const topH = e.kind === 'thwomp' ? (e.h ?? 5.4) : 3.6;
    if (l.y < e.y - 0.8 || l.y > e.y + topH) continue;
    e.stun = 5;
    race.emit({ type: 'hitEnemy', id: e.id, kart: l.owner, x: e.x, y: e.y + 1.2, z: e.z });
    l.dead = true;
    race.emit({ type: 'burst', color: l.type, x: l.x, y: l.y, z: l.z });
    return true;
  }
  return false;
}

/** L'onda d'urto delle molle abbatte ostacoli e stordisce nemici vicini. */
export function hitHazardsByShockwave(race, e) {
  const rad = ITEM.spring.radius;
  for (const o of race.obstacles) {
    if (o.broken > 0 || !o.destructible) continue;
    if (Math.hypot(o.x - e.x, o.z - e.z) < rad + o.r) {
      o.broken = 8;
      race.emit({ type: 'smashObstacle', id: o.id, kart: e.kart, x: o.x, y: o.y + 1.2, z: o.z });
    }
  }
  for (const en of race.enemies) {
    if (en.stun > 0) continue;
    if (en.kind === 'thwomp' && en.dropY > 4.5) continue;
    if (Math.hypot(en.x - e.x, en.z - e.z) < rad + en.r) {
      en.stun = 5;
      race.emit({ type: 'hitEnemy', id: en.id, kart: e.kart, x: en.x, y: en.y + 1.2, z: en.z });
    }
  }
}
