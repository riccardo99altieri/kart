import { filletPath, mainLine } from '../sim/track.js';

/** Mappina del circuito per i pulsanti di scelta: linea centrale e scorciatoia. */
export function trackIcon(def, w = 108, h = 66) {
  const main = mainLine(def, def.open ? 12 : 6);
  const pts = def.open ? main.pts.slice(main.startIdx ?? 0, (main.finishIdx ?? main.pts.length - 1) + 1) : main.pts;
  const cut = def.shortcut ? filletPath(def.shortcut.path, false, 6) : null;
  const all = [...pts, ...(cut?.pts ?? [])];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of all) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
  }
  const pad = 7;
  const k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (z1 - z0));
  const ox = (w - (x1 - x0) * k) / 2 - x0 * k;
  const oz = (h - (z1 - z0) * k) / 2 - z0 * k;
  const d = (line, close) => line.map((p, i) => `${i ? 'L' : 'M'}${(p.x * k + ox).toFixed(1)} ${(p.z * k + oz).toFixed(1)}`).join('') + (close ? 'Z' : '');
  const start = pts[0];
  const end = pts[pts.length - 1];
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <path d="${d(pts, !def.open)}" fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" opacity=".35"/>
    <path d="${d(pts, !def.open)}" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>
    ${cut ? `<path d="${d(cut.pts, false)}" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3" opacity=".8"/>` : ''}
    <circle cx="${(start.x * k + ox).toFixed(1)}" cy="${(start.z * k + oz).toFixed(1)}" r="3.4" fill="#ffd21f"/>
    ${def.open ? `<circle cx="${(end.x * k + ox).toFixed(1)}" cy="${(end.z * k + oz).toFixed(1)}" r="3.4" fill="#ff3d55"/>` : ''}
  </svg>`;
}
