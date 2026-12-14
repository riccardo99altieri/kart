// Quanto rende lo zigzag continuo in rettilineo rispetto ad andare dritti?
import { createKart, stepKart } from '../src/sim/kart.js';
import { TICK } from '../src/sim/config.js';
const open = { wallDist: () => -99, isRoad: () => true, barriers: [] };
// ciclo: derapa verso un lato, passa all'altro senza fermarsi, rilascia al centro al livello voluto
function run(build, { level, flip, depth, plug }) {
  const k = createKart(0, build); k.v = k.p.vmax; let side = 1, t = 0, inSide = 0, x = 0, releasing = false, boosts = 0, maxLat = 0;
  for (; t < 40; t += TICK) {
    if (plug) k.plug = 5;
    if (releasing) { k.dir = Math.abs(k.steer) <= 0.17 ? 0 : -Math.sign(k.steer); if (!k.drifting) { releasing = false; boosts++; inSide = 0; side = k.h > 0 ? 1 : -1; } }
    else {
      k.dir = k.steer * side < depth ? side : 0; inSide += TICK;
      const heading = k.h * side; // negativo = già girato dal lato della derapata
      if (k.level >= level && heading > -0.1 && heading < 0.35) releasing = true;
      else if (heading < -flip) { side = -side; inSide = 0; }
    }
    stepKart(k, open, TICK, () => {}); maxLat = Math.max(maxLat, Math.abs(k.x));
  }
  return { fwd: k.z / t / k.p.vmax, speed: k.z / t, boosts, maxLat };
}
for (const plug of [false, true]) for (const d of [0, 5, 10]) {
  const b = { weight: 5, speed: 5, accel: 5, drift: d }; let best = { speed: 0 };
  for (const level of [1, 2, 3]) for (const flip of [0.2, 0.3, 0.45, 0.6]) for (const depth of [0.88, 0.94, 1]) { const r = run(b, { level, flip, depth, plug }); if (r.speed > best.speed && r.maxLat < 14) best = { ...r, level, flip, depth }; }
  console.log(plug ? 'candela' : 'normale', 'derapata', d, `guadagno ${((best.fwd - 1) * 100).toFixed(1)}%`, `livello ${best.level}, sbandata ${best.maxLat?.toFixed(0)} m`);
}
