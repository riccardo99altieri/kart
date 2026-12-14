// Pilota automatico per le prove nel browser (caricato solo in sviluppo).
import { STEER } from './sim/config.js';
import { steerFor } from './sim/kart.js';
import { wrapAngle } from './sim/util.js';

// globalThis.kartCut = true: prende la scorciatoia

export function autoDrive(m, race) {
  const t = race.track;
  const look = 7 + m.v * 0.36;
  const toCut = t.wrapS(t.cutFrom - m.s);
  const cutting = globalThis.kartCut && (m.cut >= 0 || toCut < 14);
  const near = cutting ? 0 : t.turnAhead(m.s, 26);
  let a = t.at(m.s + look, globalThis.kartCut && toCut < 45 ? -5.5 : Math.max(-5, Math.min(5, near * 4.5)));
  if (cutting) {
    const u = (m.cut >= 0 ? m.cut : -toCut / t.cut.length) + look / t.cut.length;
    a = u < 1 ? t.cutAt(Math.max(0.08, u)) : t.at(t.cutTo + (u - 1) * t.cut.length, 2);
  }
  const al = wrapAngle(Math.atan2(a.x - m.x, a.z - m.z) - m.mh);
  let w = steerFor((-2 * Math.max(m.v, 12) * Math.sin(al)) / Math.hypot(a.x - m.x, a.z - m.z));
  if (!m.drifting && Math.abs(near) > 0.32 && w * near > 0) w = Math.sign(near) * Math.max(STEER.driftOn + 0.06, Math.abs(w));
  if (m.drifting) {
    const s = Math.sign(m.steer);
    if (Math.abs(t.turnAhead(m.s, 18)) < 0.14 && Math.abs(al) < 0.2) w = 0;
    else if (w * s < 0.26) w = s * 0.26;
  }
  const d = w - m.steer;
  return Math.abs(d) > (w === 0 ? STEER.driftZone * 0.8 : 0.06) ? Math.sign(d) : 0;
}
