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
    if (!m.air && m.v > m.p.vmax * 0.6 && Math.abs(near) > 0.32 && wantOmega * near > 0) {
      const d = Math.sign(near);
      return m.prevDir === d ? 0 : d;
    }
    const w = steerFor(wantOmega);
    let cmd = 0;
    if (Math.abs(w) < 0.08) cmd = 0;
    else if (Math.abs(w - m.steer) > 0.06) cmd = Math.sign(w - m.steer);
    else if (m.prevDir !== 0 && w * m.prevDir > 0.15) cmd = m.prevDir;
    if (cmd !== 0 && cmd !== m.prevDir && m.tapT > 0 && m.tapDir === cmd) cmd = 0;
    return cmd;
  }
  const s = Math.sign(m.steer || m.driftDir || 1);
  const done = Math.abs(t.turnAhead(m.s, 18)) < 0.14 && Math.abs(al) < 0.2;
  let want = driftSteerFor(wantOmega);
  if (done) want = 0;
  else if (want * s < DRIFT.straightZone + 0.08) want = s * (want * s < -0.45 ? 0 : DRIFT.straightZone + 0.08);
  const diff = want - m.steer;
  const tol = want === 0 ? DRIFT.straightZone * 0.75 : 0.06;
  return Math.abs(diff) > tol ? Math.sign(diff) : 0;
}
