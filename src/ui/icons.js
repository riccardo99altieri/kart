// Icone degli strumenti: disegnate a mano in SVG, riquadro 64x64.
const INK = '#241b3d';
const svg = (body) => `<svg viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
const line = (color, width = 3.5) => `stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const S = line(INK);

const laser = (c, light, mark) => svg(`
  <g transform="rotate(45 32 32)">
    <rect x="24" y="4" width="16" height="44" rx="8" fill="${c}" ${S}/>
    <rect x="29" y="10" width="6" height="30" rx="3" fill="${light}"/>
    <path d="M26 53v7M38 53v7M32 55v7" ${line(c, 4)}/>
  </g>${mark}`);

export const ICONS = {
  oil: svg(`<path d="M8 43c0-8 9-9 13-13S28 9 33 9s7 14 12 19 12 6 12 15-11 13-25 13S8 52 8 43z" fill="#33235f" ${S}/>
    <path d="M19 42c1-4 5-5 8-8" fill="none" stroke="#19b5c9" stroke-width="5" stroke-linecap="round"/>`),
  green: laser('#1fd65a', '#d8ffe2', `<path d="M42 50l7-7 8 8" fill="none" ${S}/>`),
  red: laser('#ff2d4a', '#ffdbe0', `<circle cx="49" cy="49" r="8" fill="#fff3d6" ${S}/><circle cx="49" cy="49" r="2.5" fill="${INK}"/>`),
  blue: laser('#2f8bff', '#dbebff', `<path d="M40 56V44l5 5 5-7 5 7 5-5v12z" fill="#ffd21f" ${S}/>`),
  nitro: svg(`<path d="M26 6h12v7H26z" fill="#b9c2d6" ${S}/>
    <path d="M19 27c0-8 5-14 13-14s13 6 13 14v25a6 6 0 0 1-6 6H25a6 6 0 0 1-6-6z" fill="#ff6a1f" ${S}/>
    <path d="M35 24l-9 14h6l-3 11 10-15h-6z" fill="#fff3d6"/>`),
  energy: svg(`<path d="M19 12l4-6h18l4 6v40l-4 6H23l-4-6z" fill="#12c4b4" ${S}/>
    <path d="M19 12h26M19 52h26" ${S}/><path d="M36 17L25 34h7l-4 13 12-18h-7z" fill="#ffe14a" ${line(INK, 2.5)}/>`),
  plane: svg(`<path d="M32 4c4 0 6 6 6 13v6l20 12v7l-20-6v11l7 6v5l-13-3-13 3v-5l7-6V36L6 42v-7l20-12v-6c0-7 2-13 6-13z" fill="#ffd21f" ${S}/>
    <path d="M28.500 15h7" ${line('#2f8bff')}/>`),
  spring: svg(`<rect x="12" y="6" width="40" height="9" rx="4.500" fill="#ff3d55" ${S}/><rect x="12" y="49" width="40" height="9" rx="4.500" fill="#ff3d55" ${S}/>
    <path d="M18 19l28 6-28 6 28 6-28 6 20 4" fill="none" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>
    <path d="M18 19l28 6-28 6 28 6-28 6 20 4" fill="none" stroke="#b9c2d6" stroke-width="3.500" stroke-linejoin="round"/>`),
  lightning: svg(`<path d="M37 4L12 36h15l-6 24 31-35H35z" fill="#ffd21f" ${S}/>`),
  plug: svg(`<path d="M26 5h12v9H26z" fill="#b9c2d6" ${S}/><path d="M23 14h18l-3 18H26z" fill="#fff3d6" ${S}/>
    <path d="M20 32h24v8H20z" fill="#b9c2d6" ${S}/><path d="M25 40h14v9H25z" fill="#8f84b5" ${S}/>
    <path d="M32 49v4" ${S}/><path d="M13 50l7 2-5 5M51 50l-7 2 5 5M32 55v6" fill="none" stroke="#b23cff" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>`),
  tyres: svg(`<g fill="#7bd321" ${S}>${Array.from({ length: 8 }, (_, i) => `<rect x="26" y="3" width="12" height="12" rx="2" transform="rotate(${i * 45} 32 32)"/>`).join('')}</g>
    <circle cx="32" cy="32" r="21" fill="#2f7d1d" ${S}/><circle cx="32" cy="32" r="9" fill="#fff3d6" ${S}/>`),
  // scudo: stemma azzurro con il riflesso della bolla; lo scudo forte è dorato, con lo stemma viola e la stella
  shield: svg(`<path d="M32 5l22 7v18c0 14-10 24-22 29C20 54 10 44 10 30V12z" fill="#2fb4ff" ${S}/>
    <path d="M32 11L16 16v14c0 9 6 16 16 21z" fill="#a9e4ff"/>
    <path d="M44 20c2 2 3 5 3 9" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round"/>`),
  shield2: svg(`<path d="M32 4l24 8v18c0 15-11 25-24 30C19 55 8 45 8 30V12z" fill="#ffd21f" ${S}/>
    <path d="M32 13l15 5v12c0 9-6 15-15 19-9-4-15-10-15-19V18z" fill="#7b3dff" ${S}/>
    <path d="M32 21l3 6.500 7 .8-5.200 4.700 1.500 7L32 36.500 25.700 40l1.500-7L22 28.300l7-.8z" fill="#fff3d6" ${line(INK, 2)}/>`),
};

// medaglie: 1 oro, 2 argento, 3 bronzo; 0 è il posto ancora vuoto
const METAL = [null, ['#ffd21f', '#fff3a8', '#b97a00'], ['#cfd8ea', '#ffffff', '#75809c'], ['#e2935a', '#ffd3ad', '#8a4a1e']];
export const medalIcon = (place) => (place ? svg(`<path d="M18 4h12l6 22H26zM46 4H34l-6 22h10z" fill="#ff3d55" ${S}/><path d="M34 4h12l-8 22H28z" fill="#ff6f80" ${S}/>
    <circle cx="32" cy="41" r="19" fill="${METAL[place][0]}" ${S}/><circle cx="32" cy="41" r="13" fill="none" stroke="${METAL[place][2]}" stroke-width="2.5"/>
    <path d="M20 35a13.5 13.5 0 0 1 9-7" fill="none" ${line(METAL[place][1], 3.5)}/>
    <text x="32" y="48.500" text-anchor="middle" font-family="'Parkir Liar','Lilita One',sans-serif" font-size="21" fill="${INK}">${place}</text>`)
  : svg(`<circle cx="32" cy="41" r="18" fill="rgb(0 0 0 / .22)" stroke="currentColor" stroke-width="3" stroke-dasharray="6 6" opacity=".45"/>`));
export const starIcon = (on) => svg(`<path d="M32 5l8.300 17.300 19 2.500-13.900 13.200 3.500 18.900L32 47.700l-16.900 9.200 3.500-18.900L4.700 24.800l19-2.500z" ${on ? `fill="#ffd21f" ${S}` : 'fill="rgb(0 0 0 / .3)" stroke="currentColor" stroke-width="3" stroke-linejoin="round" opacity=".4"'}/>`);

export const UI = {
  flag: svg(`<path d="M16 58V8" ${line('currentColor', 6)}/><path d="M16 10h34l-7 12 7 12H16z" fill="currentColor" ${line('currentColor', 4)}/>`),
  cup: svg(`<path d="M18 8h28v18a14 14 0 0 1-28 0z" fill="currentColor" ${line('currentColor', 4)}/><path d="M18 14H8c0 10 4 15 11 16M46 14h10c0 10-4 15-11 16" fill="none" ${line('currentColor', 4.5)}/><path d="M32 40v10M21 56h22" ${line('currentColor', 6)}/>`),
  people: svg(`<circle cx="22" cy="22" r="9" fill="currentColor"/><circle cx="43" cy="25" r="7" fill="currentColor" opacity=".7"/><path d="M6 52c0-11 7-18 16-18s16 7 16 18z" fill="currentColor"/><path d="M42 36c9 0 16 6 16 16H44c0-6-1-12-6-14z" fill="currentColor" opacity=".7"/>`),
  clock: svg(`<path d="M24 5h16M32 5v8" ${line('currentColor', 5)}/><circle cx="32" cy="36" r="22" fill="none" ${line('currentColor', 6)}/><path d="M32 36V22M32 36l9 6" ${line('currentColor', 5)}/>`),

  left: svg(`<path d="M42 12L16 32l26 20z" fill="currentColor" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>`),
  right: svg(`<path d="M22 12l26 20-26 20z" fill="currentColor" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/>`),
  driftLeft: svg(`<path d="M34 14L12 32l22 18zM54 14L32 32l22 18z" fill="currentColor" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>`),
  driftRight: svg(`<path d="M30 14l22 18-22 18zM10 14l22 18-22 18z" fill="currentColor" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>`),
  pause: svg(`<path d="M22 14v36M42 14v36" stroke="currentColor" stroke-width="10" stroke-linecap="round"/>`),
  trick: svg(`<path d="M16 46c-4-16 6-30 20-30 10 0 16 7 15 16-1 8-8 14-16 12-6-1-9-7-7-13" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round"/><path d="M22 25l8-1 4 8" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M49 9l2.5 6.5L58 18l-6.5 2.5L49 27l-2.5-6.5L40 18l6.5-2.5z" fill="currentColor"/>`),
  rotate: svg(`<rect x="20" y="8" width="24" height="42" rx="5" fill="none" ${line('currentColor', 4)}/><path d="M10 40c2 10 10 16 20 17M30 57l-6-5M30 57l-6 4" fill="none" ${line('currentColor', 4)}/>`),
};
