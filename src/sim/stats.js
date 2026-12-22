import { OFFROAD_RANGE, STAT_CURVE, STAT_EFFECT, STAT_KEYS, STAT_MAX, STAT_POINTS } from './config.js';
import { driverById, kartById } from './roster.js';
import { clamp, lerp } from './util.js';

// Una build è l'assetto (i 20 punti: weight, speed, accel, drift) più chi guida (`driver`) e su cosa (`kart`).
export const DEFAULT_BUILD = { weight: 5, speed: 5, accel: 5, drift: 5, driver: 'pilota', kart: 'basico' };

export const pointsUsed = (b) => STAT_KEYS.reduce((n, k) => n + b[k], 0);

/** Solo l'assetto, reso valido (salvataggi vecchi o rovinati). */
export function sanitizePoints(raw) {
  const b = {};
  let left = STAT_POINTS;
  for (const k of STAT_KEYS) {
    b[k] = clamp(Math.round(Number(raw?.[k]) || 0), 0, Math.min(STAT_MAX, left));
    left -= b[k];
  }
  return b;
}

/** Rende valida una build letta da fuori: pilota o kart sconosciuti diventano quelli di base. */
export function sanitizeBuild(raw) {
  return { ...sanitizePoints(raw), driver: driverById(raw?.driver).id, kart: kartById(raw?.kart).id };
}

/** Quanto pilota e kart, insieme, spostano ogni statistica. */
export function buildMods(b) {
  const d = driverById(b.driver).mods, k = kartById(b.kart).mods;
  return Object.fromEntries(STAT_KEYS.map((s) => [s, (d[s] ?? 0) + (k[s] ?? 0)]));
}

/** Statistiche finali: assetto + pilota + kart. Possono scendere sotto 0 e superare 10. */
export function totalStats(b) {
  const mods = buildMods(b);
  return Object.fromEntries(STAT_KEYS.map((s) => [s, b[s] + mods[s]]));
}

/** Rendimenti leggermente decrescenti: i primi punti valgono un po' più degli ultimi,
 *  così una build equilibrata non perde contro quelle estreme.
 *  Sopra 10 la curva continua e rende sempre meno; sotto 0 ogni punto in meno si sente, ma si smorza. */
const ease = (t) => (t >= 0 ? t + STAT_CURVE * t * (1 - t) : ((1 + STAT_CURVE) * t) / (1 - t));

/** Punti -> numeri usati dalla fisica. */
export function buildParams(b) {
  const stats = totalStats(b);
  const at = (key, stat) => lerp(...STAT_EFFECT[key], ease(stats[stat] / STAT_MAX));
  const [m0, m1] = STAT_EFFECT.mass;
  return {
    // sotto lo zero la massa cala in proporzione: non può mai azzerarsi
    mass: stats.weight >= 0 ? at('mass', 'weight') : m0 * Math.exp(((m1 - m0) / m0) * ease(stats.weight / STAT_MAX)),
    offroadKeep: clamp(at('offroadKeep', 'weight'), ...OFFROAD_RANGE),
    vmax: at('vmax', 'speed'),
    tau: at('tau', 'accel'),
    chargeTime: at('chargeTime', 'drift'),
    boostPower: at('boostPower', 'drift'),
    radius: 1.1 * (1 + (buildLook(b).size - 1) * 0.5), // l'ingombro negli urti cresce meno della sagoma
  };
}

/** Statistiche finali -> proporzioni del kart. Differenze visibili ma mai grottesche, nemmeno agli estremi. */
export function buildLook(b) {
  const stats = totalStats(b);
  const t = (k) => clamp(stats[k] / STAT_MAX, -0.3, 1.2);
  const wheel = lerp(1.16, 0.84, t('accel'));
  return {
    size: lerp(0.88, 1.14, t('weight')),
    noseWidth: lerp(1.14, 0.56, t('speed')),
    noseLength: lerp(0.94, 1.14, t('speed')),
    frontWheel: wheel * lerp(1, 0.84, t('drift')),
    rearWheel: wheel * lerp(1, 1.2, t('drift')),
  };
}
