import { START } from './config.js';
import { boost } from './kart.js';
import { clamp } from './util.js';

// La partenza: durante il conto alla rovescia si dà gas e la lancetta dei giri sale; al via conta dov'è.

/** Un passo della lancetta: ha un po' di inerzia, quindi tenerla ferma richiede tocchi ben dosati. */
export function stepRev(k, gas, dt) {
  k.revV = clamp(k.revV + (gas ? START.up : -START.down) * dt, -START.fall, START.rise);
  k.rev += k.revV * dt;
  if (k.rev <= 0 || k.rev >= 1) {
    k.rev = clamp(k.rev, 0, 1);
    k.revV = 0;
  }
}

/** Che partenza farebbe adesso: 0 niente, 1-3 turbo sempre più forte, -1 motore rotto. */
export const startLevel = (rev) => (rev >= START.red ? -1 : START.zones.filter((z) => rev >= z.from).length);

/** Scatta il via. */
export function launch(k, emit) {
  const level = startLevel(k.rev);
  if (level < 0) {
    k.stall = START.stall;
    emit({ type: 'stall', kart: k.id });
  } else if (level > 0) {
    const z = START.zones[level - 1];
    boost(k, z.t, z.mul);
    emit({ type: 'launch', kart: k.id, level });
  }
  k.rev = k.revV = 0;
}

/** La CPU dà gas come chi gioca: punta a un regime e lo tiene. I meno bravi restano bassi, ogni tanto qualcuno esagera. */
export function aiGas(race, k) {
  const m = k.ai, { rng } = race;
  if (m.revAim === undefined) {
    const lazy = 1 - m.skill, best = (START.zones[2].from + START.red) / 2;
    m.revFrom = -2.6 + rng() * 0.8;
    m.revAim = rng() < 0.02 + 0.06 * lazy ? 0.94 : Math.min(START.red - 0.05, best - lazy * 0.2 + (rng() + rng() - 1) * (0.04 + lazy * 0.25));
  }
  return race.time > m.revFrom && k.rev + k.revV * 0.15 < m.revAim;
}
