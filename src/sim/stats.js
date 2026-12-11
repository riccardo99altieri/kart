import { STAT_CURVE, STAT_EFFECT, STAT_KEYS, STAT_MAX, STAT_POINTS } from './config.js';
import { clamp, lerp } from './util.js';

export const DEFAULT_BUILD = { weight: 5, speed: 5, accel: 5, drift: 5 };

export const pointsUsed = (b) => STAT_KEYS.reduce((n, k) => n + b[k], 0);

/** Rende valida una build letta da fuori (salvataggi vecchi o rovinati). */
export function sanitizeBuild(raw) {
  const b = {};
  let left = STAT_POINTS;
  for (const k of STAT_KEYS) {
    b[k] = clamp(Math.round(Number(raw?.[k]) || 0), 0, Math.min(STAT_MAX, left));
    left -= b[k];
  }
  return b;
}

/** Rendimenti leggermente decrescenti: i primi punti valgono un po' più degli ultimi,
 *  così una build equilibrata non perde contro quelle estreme. */
const ease = (t) => t + STAT_CURVE * t * (1 - t);

/** Punti -> numeri usati dalla fisica. */
export function buildParams(b) {
  const at = (key, stat) => lerp(...STAT_EFFECT[key], ease(b[stat] / STAT_MAX));
  return {
    mass: at('mass', 'weight'),
    offroadKeep: at('offroadKeep', 'weight'),
    vmax: at('vmax', 'speed'),
    tau: at('tau', 'accel'),
    chargeTime: at('chargeTime', 'drift'),
    boostPower: at('boostPower', 'drift'),
    radius: 1.1 * (1 + (buildLook(b).size - 1) * 0.5), // l'ingombro negli urti cresce meno della sagoma
  };
}

/** Punti -> proporzioni del kart. Differenze visibili ma mai grottesche. */
export function buildLook(b) {
  const t = (k) => b[k] / STAT_MAX;
  const wheel = lerp(1.16, 0.84, t('accel'));
  return {
    size: lerp(0.88, 1.14, t('weight')),
    noseWidth: lerp(1.14, 0.56, t('speed')),
    noseLength: lerp(0.94, 1.14, t('speed')),
    frontWheel: wheel * lerp(1, 0.84, t('drift')),
    rearWheel: wheel * lerp(1, 1.2, t('drift')),
  };
}
