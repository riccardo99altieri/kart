// Pilota automatico per le prove nel browser (caricato solo in sviluppo).
import { DRIFT } from './sim/config.js';
import { driftSteerFor, steerFor } from './sim/kart.js';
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
  const wantOmega = (-2 * Math.max(m.v, 12) * Math.sin(al)) / Math.hypot(a.x - m.x, a.z - m.z);
  if (!m.drifting) {
    if (Math.abs(near) > 0.32 && wantOmega * near > 0) return Math.sign(near);
    const w = steerFor(wantOmega);
    if (Math.abs(w) < 0.08) return 0;
    return Math.abs(w - m.steer) > 0.06 ? Math.sign(w - m.steer) : 0;
  }
  const s = m.driftDir;
  if (Math.abs(t.turnAhead(m.s, 18)) < 0.14 && Math.abs(al) < 0.2) return 0;
  if (m.releaseT > DRIFT.releaseTime * 0.5 || m.counterT > DRIFT.counterExit * 0.65) return s;
  const wantU = driftSteerFor(s, wantOmega);
  const u = m.steer * s;
  if (wantU > u + 0.12) return s;
  if (wantU < u - 0.18) return -s;
  return wantU > 0.15 ? s : 0;
}
