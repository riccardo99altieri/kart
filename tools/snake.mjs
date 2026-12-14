// Quanto rende lo zigzag continuo in rettilineo rispetto ad andare dritti?
import { createKart, stepKart } from '../src/sim/kart.js';
import { DRIFT, TICK } from '../src/sim/config.js';
const open = { wallDist: () => -99, isRoad: () => true, barriers: [] };

// ciclo: derapa a zigzag passando da 0 senza fermarsi; al livello voluto raddrizza le ruote e spara il mini turbo
function run(build, { level, angle, plug }) {
  const k = createKart(0, build); k.v = k.p.vmax;
  let side = 1, t = 0, exiting = false, maxLat = 0;
  for (; t < 40; t += TICK) {
    if (plug) k.plug = 5;
    if (exiting) {
      k.dir = Math.abs(k.steer) > DRIFT.straightZone * 0.75 ? -Math.sign(k.steer) : 0;
      k.driftCmd = false;
      if (!k.drifting) {
        exiting = false;
        side = k.x > 0 ? -1 : 1;
      }
    } else if (!k.drifting) {
      if (k.h * side < -0.25) side = -side;
      k.dir = side;
      k.driftCmd = true;
    } else {
      const heading = k.h * side; // negativo = sta curvando verso `side`
      if (k.level >= level) exiting = true;
      else if (heading < -angle) side = -side;
      k.dir = side;
      k.driftCmd = false;
    }
    stepKart(k, open, TICK, () => {});
    maxLat = Math.max(maxLat, Math.abs(k.x));
  }
  return { fwd: k.z / t / k.p.vmax, speed: k.z / t, maxLat };
}

for (const plug of [false, true]) for (const d of [0, 5, 10]) {
  const b = { weight: 5, speed: 5, accel: 5, drift: d };
  let best = { speed: -Infinity }, any = { speed: -Infinity };
  for (const level of [1, 2, 3]) for (const angle of [0.1, 0.2, 0.35, 0.55]) {
    const r = run(b, { level, angle, plug });
    if (r.speed > any.speed) any = { ...r, level, angle };
    if (r.speed > best.speed && r.maxLat < 30) best = { ...r, level, angle };
  }
  const pick = best.fwd !== undefined ? best : any;
  console.log(plug ? 'candela' : 'normale', 'derapata', d, `guadagno ${((pick.fwd - 1) * 100).toFixed(1)}%`, `livello ${pick.level}, sbandata ${pick.maxLat?.toFixed(0)} m`);
}
