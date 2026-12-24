// Pilota automatico per le prove nel browser (caricato solo in sviluppo).
import { DRIFT } from './sim/config.js';
import { driftSteerFor, steerFor } from './sim/kart.js';
import { wrapAngle } from './sim/util.js';

// globalThis.kartCut = true: prende la scorciatoia
// globalThis.kartRoute = 'drain' | 'paste': nei circuiti a più piani (Bagno) segue quella strada alternativa

export function autoDrive(m, race) {
  const t = race.track;
  const look = 7 + m.v * 0.36;
  const toCut = t.cut ? (t.distAhead ? t.distAhead(m.s, t.cutFrom) : t.wrapS(t.cutFrom - m.s)) : Infinity;
  const boost = !!t.def.shortcut?.boost;
  // sulla rampa sospesa, una volta sopra, si va fino in fondo
  const cutting = !!t.cut && (globalThis.kartCut || (boost && m.cut >= 0.08)) && (m.cut >= 0 || toCut < (boost ? 26 : t.def.shortcut.jump ? 14 : t.def.shortcut.dare?.aim ?? 14));
  const near = cutting ? 0 : t.turnAhead(m.s, 26);
  const side = (t.def.shortcut?.boost ? 4 : 5.5) * t.cutSide; // dal lato da cui si apre
  let lane = t.cut && globalThis.kartCut && toCut < 45 ? side : Math.max(-5, Math.min(5, near * 4.5));
  if (boost && !globalThis.kartCut && t.wrapS(m.s - t.cutFrom + 25) < 60) lane = t.cutSide > 0 ? Math.min(lane, 0) : Math.max(lane, 0);
  for (const r of t.ramps ?? []) {
    if (!r.launch) continue;
    const dLaunch = t.distAhead ? t.distAhead(m.s, r.s) : t.wrapS(r.s - m.s);
    if (dLaunch >= 0 && dLaunch < 38) lane = Math.max(-4, Math.min(4, lane));
  }
  let a = t.at(m.s + look, lane);
  const route = t.routes?.find((r) => r.id === (globalThis.kartRoute ?? (globalThis.kartCut ? 'drain' : null)));
  if (route && !t.inBasin(m.s) && (m.cut >= 0 || t.wrapS(m.s - route.from + 20) < route.to - route.from + 20)) {
    const ra = t.routeAim(route, m.x, m.z, route.pipe ? 6 + m.v * 0.2 : 11);
    if (ra) return steerTo(m, ra, 0);
  }
  if (t.routes) {
    // nei circuiti a più piani la scorciatoia ha le sue strade: la parte sotto non serve
  } else if (cutting) {
    const u = (m.cut >= 0 ? m.cut : -toCut / t.cut.length) + (t.def.shortcut.boost ? 6 + m.v * 0.24 : look) / t.cut.length;
    a = u < 1 ? t.cutAt(Math.max(0.08, u)) : t.at(t.cutTo + (u - 1) * t.cut.length, 2);
  }
  return steerTo(m, a, near, t);
}

function steerTo(m, a, near, t = null) {
  const al = wrapAngle(Math.atan2(a.x - m.x, a.z - m.z) - m.mh);
  const wantOmega = (-2 * Math.max(m.v, 12) * Math.sin(al)) / Math.hypot(a.x - m.x, a.z - m.z);
  if (!m.drifting) {
    if (!m.air && m.v > m.p.vmax * 0.6 && Math.abs(near) > 0.32 && wantOmega * near > 0) {
      return { dir: Math.sign(near), drift: true };
    }
    const w = steerFor(wantOmega);
    let cmd = 0;
    if (Math.abs(w) < 0.08) cmd = 0;
    else if (Math.abs(w - m.steer) > 0.06) cmd = Math.sign(w - m.steer);
    else if (m.dir !== 0 && w * m.dir > 0.15) cmd = m.dir;
    return cmd;
  }
  const s = Math.sign(m.steer || m.driftDir || 1);
  const done = !t || (Math.abs(t.turnAhead(m.s, 18)) < 0.14 && Math.abs(al) < 0.2);
  let want = driftSteerFor(wantOmega);
  if (done) want = 0;
  else if (want * s < DRIFT.straightZone + 0.08) want = s * (want * s < -0.45 ? 0 : DRIFT.straightZone + 0.08);
  const diff = want - m.steer;
  const tol = want === 0 ? DRIFT.straightZone * 0.75 : 0.06;
  return Math.abs(diff) > tol ? Math.sign(diff) : 0;
}
