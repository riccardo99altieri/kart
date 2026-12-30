// I circuiti. Vista dall'alto: x a destra, z in basso.
// Ogni vertice ha un raggio di raccordo `r` (rettilinei e archi puliti) e, se serve,
// una quota `y`: tra due vertici con quote diverse la strada sale e scende con un raccordo morbido.

// --- Coppa 1, pista 1: Grand'8 ---------------------------------------------
// Un otto vero: il rettilineo del traguardo sale in rilevato e scavalca l'altro ramo,
// che ci passa sotto in galleria. Sul giro di sotto una rampa laterale lancia il kart
// nella scorciatoia sterrata che taglia il cuore della curva.

const BRIDGE_Y = 6.5;

/** Due barriere parallele, una per lato, lungo il segmento a->b. */
function sides(a, b, half, opts) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l = Math.hypot(dx, dz);
  const nx = (-dz / l) * half, nz = (dx / l) * half;
  return [1, -1].map((s) => ({
    ...opts,
    a: { x: a.x + nx * s, z: a.z + nz * s },
    b: { x: b.x + nx * s, z: b.z + nz * s },
  }));
}

export const EIGHT = {
  id: 'otto',
  name: "Grand'8",
  blurb: 'Un otto con ponte e galleria. La rampa taglia la curva, ma solo lanciati.',
  theme: 'prato',
  roadHalf: 8,
  shoulder: 4,
  startS: 0,
  path: [
    { x: 28.5, z: -49.3, r: 1 }, // traguardo, in fondo al rettilineo
    { x: 22, z: -38.1, r: 1 }, // piede della salita
    { x: 10, z: -17.3, r: 1, y: BRIDGE_Y }, // inizio del ponte
    { x: -10, z: 17.3, r: 1, y: BRIDGE_Y }, // fine del ponte (sotto passa l'altro ramo)
    { x: -22, z: 38.1, r: 1 }, // piede della discesa
    { x: -51, z: 88.3, r: 30 }, // si entra nel giro di sotto
    { x: -96, z: 122, r: 36 },
    { x: -52, z: 184, r: 44 },
    { x: 28, z: 184, r: 44 },
    { x: 82, z: 130, r: 34 },
    { x: 36, z: 62.4, r: 26 }, // rettilineo del sottopasso
    { x: -36, z: -62.4, r: 26 }, // si entra nel giro di sopra
    { x: -86, z: -104, r: 36 },
    { x: -38, z: -168, r: 44 },
    { x: 34, z: -168, r: 44 },
    { x: 88, z: -112, r: 28 },
    { x: 51, z: -88.3, r: 26 }, // di nuovo sul rettilineo del ponte
  ],
  areas: [
    // il prato dentro al giro di sopra: si taglia, ma rallenta
    { from: 680, to: 935, lat0: 10, lat1: 20, taper: 30 },
    // uscita dello sterrato: lo spigolo tra i due guardrail è smussato, si rientra senza toccarlo
    { poly: [{ x: 45, z: 126 }, { x: 52, z: 110 }, { x: 56, z: 106 }, { x: 64, z: 118 }, { x: 60, z: 127 }] },
  ],
  barriers: [
    // pareti della galleria sotto il ponte: fermano chi passa di sotto, non chi passa sopra
    ...sides({ x: 10, z: 17.3 }, { x: -10, z: -17.3 }, 8.6, { r: 0.7, h: 5.2, y0: 0 }),
    // parapetti del ponte: fermano solo chi ci passa sopra
    ...sides({ x: -9, z: 15.6 }, { x: 9, z: -15.6 }, 8.6, { r: 0.5, h: 1.4, y0: BRIDGE_Y }),
  ],
  ramps: [
    // all'imbocco dello sterrato, nella sua stessa direzione e larga quanto basta a non lasciare fessure
    { a: { x: -65.4, z: 107 }, b: { x: -63.9, z: 113.8 }, half: 4.4, height: 1.5 },
  ],
  tricks: [
    // salitina iniziale che porta sul ponte
    { cueFrom: 21, from: 32, to: 41, vy: 8.5 },
  ],
  shortcut: {
    half: 5.5,
    path: [
      { x: -66, z: 104 },
      { x: -56, z: 150, r: 50 },
      { x: 12, z: 160, r: 64 },
      { x: 56, z: 124 },
    ],
    boxes: [0.45],
  },
  boxRows: [
    { s: 140, lats: [-5.6, -2.8, 0, 2.8, 5.6] },
    { s: 520, lats: [-5, -1.7, 1.7, 5] },
    { s: 820, lats: [-5.6, -2.8, 0, 2.8, 5.6] },
  ],
};

// --- Coppa 1, pista 2: Isola di Monza --------------------------------------
// Il circuito di Monza (tracciato vero, in scala circa 1:4 e con le varianti un po' esagerate) posato su
// un'isola al tramonto. Nord in alto, si gira in senso orario:
//   - rettilineo delle tribune, con le DRS subito dopo il traguardo;
//   - prima variante: a sinistra il guardrail manca. Tirando dritto sembra di cadere in mare, ma con un
//     turbo si arriva alla bocca del tunnel, che passa sotto la Curva Grande e risbuca dopo la Roggia;
//   - Curva Grande sopraelevata sulla scogliera, variante della Roggia, le due Lesmo nel bosco;
//   - Serraglio: il dosso (acrobazia) e poi giù, sotto la vecchia sopraelevata;
//   - Ascari: il cordolo giallo lancia sopra il prato. Con l'acrobazia è un taglio, senza è una perdita di tempo;
//   - salto del porto sul pontile, dove dopo l'atterraggio a sinistra non c'è ringhiera;
//   - Parabolica: più si sta in alto più turbo si prende.
/** 1 tra `a` e `b`, 0 lontano: sale e scende in `f` metri. */
const plateau = (s, a, b, f) => smoothstep01((s - a + f) / f) * (1 - smoothstep01((s - b) / f));

export const ISLAND = {
  id: 'isola',
  name: 'Isola di Monza',
  blurb: 'Monza in mezzo al mare. Alla prima variante, chi ha un turbo e tira dritto scopre che non si cade.',
  theme: 'isola',
  hasVoid: true,
  sea: true, // chi cade fa un tuffo
  floorY: -11,
  seaY: -11,
  roadHalf: 10,
  shoulder: 4,
  pitch: 0.45,
  path: [
    { x: -135, z: 31, r: 1 },               // traguardo
    { x: -122, z: -128, r: 21 },            // prima variante: destra...
    { x: -76, z: -150, r: 21 },             // ...sinistra
    { x: -79, z: -200, r: 1, y: 1 },
    { x: -86, z: -318, r: 86, y: 7 },       // Curva Grande
    { x: 84, z: -318, r: 19, y: 6 },        // Roggia: sinistra...
    { x: 112, z: -354, r: 19, y: 6 },       // ...destra
    { x: 212, z: -386, r: 27, y: 8 },       // prima di Lesmo
    { x: 226, z: -268, r: 25, y: 5 },       // seconda di Lesmo
    { x: 120, z: -204, r: 60, y: 0.5 },     // Serraglio
    { x: 84, z: -170.5, r: 1, y: 4.5 },     // il dosso
    { x: 48, z: -137, r: 1 },
    { x: 4, z: -96, r: 19 },                // Ascari: sinistra...
    { x: 10, z: -48, r: 19 },               // ...destra...
    { x: -34, z: -12, r: 22 },              // ...sinistra
    { x: -48, z: 235, r: 38 },              // Parabolica
    { x: -116, z: 262, r: 46 },
    { x: -150, z: 184, r: 70 },
  ],
  // più largo il rettilineo delle tribune, Parabolica compresa
  widthProfile: (s) => 10 + 2 * (s < 400 ? 1 - smoothstep01((s - 100) / 30) : smoothstep01((s - 1360) / 40)),
  // sul pontile niente prato; dove si salta nel tunnel l'asfalto arriva fino all'orlo
  shoulderProfile(s) {
    const w = 4 - 3 * plateau(s, 1196, 1300, 16);
    return { l: w - 3.6 * plateau(s, 142, 184, 12), r: w };
  },
  bankings: [
    { from: 262, to: 448, fadeIn: 40, fadeOut: 40, side: -1, height: 3.4 }, // Curva Grande
    { from: 1322, to: 1560, fadeIn: 45, fadeOut: 45, side: -1, height: 6 }, // Parabolica
  ],
  openEdges: [
    { from: 144, to: 190, side: -1 },   // prima variante: di qui si vola nel tunnel
    { from: 384, to: 424, side: -1 },   // il belvedere della Curva Grande
    { from: 1262, to: 1300, side: -1 }, // il pontile dopo il salto
  ],
  jumpGaps: [{ from: 1238, to: 1255 }], // l'imboccatura del porto
  tricks: [{ cueFrom: 902, from: 912, to: 926, vy: 8.5 }], // il dosso del Serraglio
  shortcut: {
    jump: true, // ci si entra solo in volo: senza turbo si finisce in acqua
    dare: { think: 95, aim: 70, fire: 40, lock: 48 }, // per la CPU: a quanti metri decide, mira, accende e non cambia più idea
    paved: true,
    under: true, // passa sotto la Curva Grande
    surfaceFrom: 0.88, // da qui in poi è uscita, a livello della pista
    half: 6,
    portalIn: 10, // piattaforma di atterraggio prima della bocca
    from: { x: -103, z: -137.5 },
    path: [
      { x: -118.4, z: -175.7 },
      { x: -113.6, z: -232, r: 26 },
      { x: 72, z: -276, r: 60 },
      { x: 170, z: -371 }, // rientro dopo la Roggia
    ],
    profile: [[0, -8.5], [0.06, -9], [0.58, -9], [0.88, 6.8], [1, 7.2]],
    boxes: [0.3, 0.52],
    pads: [0.62, 0.72], // due pannelli turbo
  },
  // Ascari: il prato all'interno, da saltare col cordolo
  areas: [{ poly: [{ x: 2, z: -88 }, { x: -12, z: -84 }, { x: -36, z: -30 }, { x: -24, z: -18 }, { x: 8, z: -44 }] }],
  ramps: [{ a: { x: -2, z: -86 }, b: { x: -5, z: -78.5 }, half: 2.4, height: 1.3 }],
  jumps: [{ s: 1234, lat: 0, len: 8, half: 10, vy: 10.5, minV: 28, height: 2, launch: true }], // salto del porto
  pads: [
    { s: 34, lat: -6 }, { s: 34, lat: 6 },         // DRS del rettilineo
    { s: 1200, lat: -5.5 }, { s: 1200, lat: 5.5 }, // DRS del pontile
    { s: 1392, lat: -7.5 }, { s: 1440, lat: -7.5 }, { s: 1488, lat: -7.5 }, // in alto sulla Parabolica
  ],
  enemies: [
    // granchi che dalla spiaggia si affacciano in pista, uno per lato
    { kind: 'patrol', r: 1.8, speed: 4, waypoints: [{ s: 1170, lat: -11 }, { s: 1170, lat: -5 }] },
    { kind: 'patrol', r: 1.8, speed: 4.6, waypoints: [{ s: 1186, lat: 11 }, { s: 1186, lat: 5 }] },
  ],
  boxRows: [
    { s: 78, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
    { s: 452, lats: [-6, -2, 2, 6] },
    { s: 694, lats: [-6, -2, 2, 6] },
    { s: 980, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
    { s: 1247, lats: [-6, -2, 2, 6], y: 3.4, aerial: true, moving: true, moveAmp: 2 }, // sospesi sul salto del porto
    { s: 1570, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
  ],
};

// --- Coppa 1, pista 3: Picco di La Thuile ----------------------------------
// Circuito di montagna ispirato all'editor (KartForge), rifinito per curve scorrevoli e
// dislivelli progressivi. Dal fondovalle un cannone spara i kart in vetta (150 m); poi si
// scende tra tornanti ampi e panoramici su sterrato e asfalto, passando sopra al tratto
// finale con un ponte. Tutto intorno c'è il vuoto, ma i guardrail lo tengono fuori.
//   SC1: un pezzo di guardrail del ponte è fragile: con un turbo forte lo si sfonda e si
//        cade sulla strada di sotto, saltando un bel pezzo di discesa.
//   SC2: al posto del cannone una rampa stretta tutta pannelli turbo, piena di cubi:
//        un filo più veloce ma rischiosa: chi sbaglia cade nel vuoto.

export const PEAK = {
  id: 'picco',
  name: 'Picco di La Thuile',
  blurb: 'Il cannone ti spara in vetta, poi giù tra tornanti panoramici. Un turbo sfonda il guardrail del ponte.',
  theme: 'montagna',
  roadHalf: 9,
  shoulder: 3,
  spline: true,
  start: { x: -16, z: 48 }, // SF1, partenza in discesa morbida verso il fondovalle
  pitch: 0.95, // telecamera e kart seguono le pendenze di montagna
  path: [
    { x: -84, z: 44, y: 31 },     // uscita sottopasso (IB6)
    { x: -54, z: 64, y: 26 },     // curvone d'ingresso sul rettilineo (O1)
    { x: -16, z: 48, y: 16 },     // traguardo SF1, discesa fluida
    { x: 22, z: 36, y: 3 },       // raccordo verso il fondovalle
    { x: 54, z: 48, y: 0 },       // curva destra in piano
    { x: 80, z: 62, y: 0 },       // ansa di fondovalle: da qui si apre SC2
    { x: 112, z: 54, y: 0 },      // sinistra verso il mortaio
    { x: 138, z: 40, y: 0 },      // G1, il cannone
    { x: 262, z: 12, y: 150 },    // J1, atterraggio in vetta
    { x: 292, z: -18, y: 147 },   // spianata panoramica sulla neve
    { x: 286, z: -58, y: 141 },   // ampio tornante sinistro in quota
    { x: 248, z: -80, y: 131 },   // uscita dalla vetta (IB1)
    { x: 194, z: -72, y: 117 },   // ingresso tratto asfaltato
    { x: 158, z: -26, y: 103 },   // fine asfalto, tornante destro largo
    { x: 116, z: -28, y: 92 },    // uscita dal tornante
    { x: 84, z: -78, y: 81 },     // sinistra sul rettilineo nord
    { x: 20, z: -82, y: 71 },     // rettilineo nord: IB2, rampa J2, IB3, pannello B1
    { x: -56, z: -78, y: 63 },    // ingresso sul ponte
    { x: -94, z: -32, y: 57 },    // ponte dritto sopra al tratto finale
    { x: -120, z: 6, y: 50 },     // uscita ponte (SC1 guardrail fragile)
    { x: -146, z: 38, y: 38 },    // anello ovest sul baratro (IB4)
    { x: -188, z: 36, y: 26 },
    { x: -204, z: -4, y: 19 },    // fondo dolce dell'anello ovest
    { x: -176, z: -46, y: 24 },   // risalita morbida (IB5)
    { x: -134, z: -44, y: 30 },   // rientro verso il sottopasso
  ],
  cannon: { from: { x: 138, z: 40 }, to: { x: 262, z: 12 }, over: 14, time: 2.5 },
  voids: [
    [{ x: -235, z: -64 }, { x: -165, z: -78 }, { x: -108, z: -62 }, { x: -80, z: -18 }, { x: -106, z: 58 }, { x: -190, z: 68 }, { x: -242, z: 24 }],
    [{ x: 85, z: 96 }, { x: 276, z: 44 }, { x: 240, z: 6 }, { x: 116, z: 42 }, { x: 80, z: 62 }],
    [{ x: -88, z: -108 }, { x: -88, z: -92 }, { x: 115, z: -92 }, { x: 115, z: -114 }],
  ],
  overpass: true,
  fragile: { from: -10, to: 12, land: { x: -92.5, z: 31 } }, // si atterra più avanti, nel verso della corsa
  shortcut: {
    paved: true,
    boost: 1.85,
    half: 4.8,
    band: 2,
    bandFrom: 0.20,
    path: [
      { x: 90, z: 72 },
      { x: 268, z: 30, r: 36 },
      { x: 286, z: -6 },
    ],
    profile: [[0, 0], [0.08, 0], [0.22, 18], [0.50, 74], [0.78, 128], [0.92, 148.5], [1, 148.2]],
    boxes: [0.22, 0.34, 0.46, 0.58, 0.70, 0.82],
  },
  pads: [{ at: { x: -8, z: -83 }, lat: 1.5, len: 6, half: 2.3, t: 1.2 }], // B1
  jumps: [{ at: { x: 12, z: -82.4 }, lat: -1.0, half: 3.8, height: 1.6 }], // J2: scavalca B1
  props: [{ kind: 'barrels', at: { x: -58, z: 62 }, lat: 4.2, r: 1.6, h: 2.2 }], // O1
  asphalt: [{ from: { x: 194, z: -72 }, to: { x: 158, z: -26 } }],
  boxRows: [
    { at: { x: 270, z: -72 }, lats: [-5, -1.7, 1.7, 5] }, // IB1
    { at: { x: 60, z: -82 }, lats: [-5, -1.7, 1.7, 5] }, // IB2
    { at: { x: 4, z: -82.8 }, lats: [-5, -1.7, 1.7, 5] }, // IB3, subito dopo J2
    { at: { x: -166, z: 40 }, lats: [-5, -1.7, 1.7, 5] }, // IB4
    { at: { x: -168, z: -48 }, lats: [-5, -1.7, 1.7, 5] }, // IB5
    { at: { x: -88, z: 36 }, lats: [-5.6, -2.8, 0, 2.8, 5.6] }, // IB6
  ],
};

// --- Coppa 1, pista 4: Circuito Lungolargo ----------------------------------
// Lunga e larga pista d'oro nello spazio, point-to-point (A -> B) a giro unico
// diviso in tre sezioni. Nessun guardrail ai lati: chi esce cade nello spazio.
//   SC1: rampa J2 lancia su una scorciatoia in polvere stellare che taglia la curva.
//   J3: rampa larga tutta la carreggiata per saltare il vuoto cosmico tra #6 e #7.

export const LUNGOLARGO = {
  id: 'lungolargo',
  name: 'Circuito Lungolargo',
  blurb: "Lunga e larga pista d'oro nello spazio: un solo giro in tre sezioni, senza barriere ai lati.",
  theme: 'spazio',
  open: true,
  spline: true,
  noWalls: true,
  hasVoid: true,
  laps: 1,
  sections: 3,
  roadHalf: 20,
  shoulder: 0,
  step: 4,
  cell: 4,
  startPad: 56,
  endPad: 140,
  pitch: 0.45,
  path: [
    { x: -1802, z: 78, y: 0 },     // #1 SF1 partenza
    { x: -1648, z: 12, y: 1.1 },   // #2
    { x: -593, z: -377, y: 26.3 }, // #3 vetta panoramica (J1)
    { x: 330, z: 364, y: 0 },      // #4 ingresso valle
    { x: 368, z: 372, y: -7.0 },   // #5 fondo valle
    { x: 783, z: 299, y: -6.6 },   // #6 inizio salto nel vuoto (J3)
    { x: 840, z: 288, y: -7.0 },   // #7 atterraggio dopo salto
    { x: 1799, z: 78, y: 24.5 },   // #8 traguardo finale
  ],
  jumpGaps: [{ from: 2972, to: 2998 }],
  shortcut: {
    half: 7.5,
    paved: false,
    jump: true,
    path: [
      { x: 212.7, z: 221.4 },
      { x: 397.3, z: 268.2, r: 200 },
      { x: 578.5, z: 326.5 },
    ],
    profile: [[0, 10.32], [1, -6.79]],
    boxes: [0.5], // IB7
  },
  jumps: [
    { s: 290, lat: 0, len: 7, half: 4.8, height: 1.7 },
    { s: 605, lat: -9, len: 7, half: 4.5, height: 1.8 },
    { s: 605, lat: 9, len: 7, half: 4.5, height: 1.8 },
    { s: 940, lat: -8, len: 7, half: 4.5, height: 1.8 },
    { s: 1291, lat: 0, len: 7, half: 5.5, height: 1.9 },                 // J1
    { s: 1580, lat: 0, len: 7, half: 5.0, height: 1.8 },
    { s: 1825, lat: -9, len: 7, half: 4.5, height: 1.7 },
    { s: 1825, lat: 9, len: 7, half: 4.5, height: 1.7 },
    { s: 2300, lat: -15.5, len: 8, half: 5.0, vy: 10, minV: 28, height: 2.1, aimCut: true }, // J2 -> SC1
    { s: 2795, lat: 0, len: 7, half: 5.2, height: 1.8 },
    { s: 2965, lat: 0, len: 9, half: 20, vy: 14, minV: 32, height: 2.6, launch: true },      // J3 (tutta larghezza)
    { s: 3305, lat: -9, len: 7, half: 4.5, height: 1.8 },
    { s: 3305, lat: 9, len: 7, half: 4.5, height: 1.8 },
    { s: 3695, lat: 0, len: 8, half: 6.0, height: 2.0 },
  ],
  pads: [
    // Sezione 1
    { s: 135, lat: -9, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 135, lat: 9, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 229, lat: -10, len: 9, half: 3.0, t: 1.1, mul: 1.33 },   // B1
    { s: 229, lat: 10, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 385, lat: 12, len: 9, half: 3.0, t: 1.1, mul: 1.33 },    // B2
    { s: 385, lat: -12, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 530, lat: -13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 685, lat: 0, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 835, lat: 0, len: 11, half: 3.5, t: 2.0, mul: 1.46, strong: true },
    { s: 1035, lat: -13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 1093, lat: 7, len: 9, half: 3.0, t: 1.1, mul: 1.33 },    // B3
    { s: 1197, lat: -10, len: 9, half: 3.0, t: 1.1, mul: 1.33 },  // B4
    { s: 1197, lat: 10, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    // Sezione 2
    { s: 1365, lat: -11, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 1365, lat: 11, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 1405, lat: 0, len: 9, half: 3.0, t: 1.1, mul: 1.33 },    // B5
    { s: 1530, lat: 12.5, len: 9, half: 3.0, t: 1.1, mul: 1.33 }, // B6
    { s: 1530, lat: -10.5, len: 9, half: 3.0, t: 1.1, mul: 1.33 },// B7
    { s: 1645, lat: -13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 1645, lat: 13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 1920, lat: 0, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2010, lat: -12, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2010, lat: 12, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2100, lat: 0, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2235, lat: -14, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2235, lat: 9, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2331, lat: 0, len: 9, half: 3.0, t: 1.1, mul: 1.33 },    // B8
    { s: 2331, lat: 12, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2475, lat: -6, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2475, lat: 10, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2605, lat: -12.5, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2605, lat: 12.5, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    // Sezione 3
    { s: 2730, lat: -10, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2730, lat: 10, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2855, lat: -8, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 2855, lat: 8, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3060, lat: -11, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3060, lat: 0, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3060, lat: 11, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3102, lat: 13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },   // B9
    { s: 3102, lat: -13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3226, lat: -11, len: 9, half: 3.0, t: 1.1, mul: 1.33 },  // B10
    { s: 3351, lat: 12.5, len: 9, half: 3.0, t: 1.1, mul: 1.33 }, // B11
    { s: 3351, lat: -12.5, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3507, lat: -11, len: 9, half: 3.0, t: 1.1, mul: 1.33 },  // B12
    { s: 3507, lat: 11, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3643, lat: 11.5, len: 11, half: 3.5, t: 2.0, mul: 1.48, strong: true }, // B13 potente
    { s: 3643, lat: -11.5, len: 11, half: 3.5, t: 2.0, mul: 1.48, strong: true },
    { s: 3755, lat: -13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3755, lat: 13, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3830, lat: 0, len: 9, half: 3.0, t: 1.1, mul: 1.33 },    // B14
    { s: 3885, lat: -9, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
    { s: 3885, lat: 9, len: 9, half: 3.0, t: 1.1, mul: 1.33 },
  ],
  obstacles: [
    { s: 645, lat: -5.5, r: 2.5, h: 3.6, destructible: true },   // O1
    { s: 645, lat: 5.5, r: 2.5, h: 3.6, destructible: true },
    { s: 440, lat: -6, r: 2.5, h: 3.6, destructible: true },
    { s: 440, lat: 6, r: 2.5, h: 3.6, destructible: true },
    { s: 978, lat: 6, r: 2.5, h: 3.6, destructible: true },      // O2
    { s: 978, lat: -12, r: 2.5, h: 3.6, destructible: true },
    { s: 1145, lat: -3, r: 2.5, h: 3.6, destructible: true },
    { s: 1145, lat: 11, r: 2.5, h: 3.6, destructible: true },
    { s: 1245, lat: -11, r: 2.5, h: 3.6, destructible: true },
    { s: 1245, lat: 11, r: 2.5, h: 3.6, destructible: true },
    { s: 1455, lat: -7, r: 2.5, h: 3.6, destructible: true },
    { s: 1455, lat: 7, r: 2.5, h: 3.6, destructible: true },
    { s: 1728, lat: -13, r: 2.5, h: 3.6, destructible: true },   // O4
    { s: 1728, lat: 11.5, r: 2.5, h: 3.6, destructible: true },  // O3
    { s: 1728, lat: -0.5, r: 2.5, h: 3.6, destructible: true },
    { s: 2150, lat: -8, r: 2.5, h: 3.6, destructible: true },
    { s: 2150, lat: 8, r: 2.5, h: 3.6, destructible: true },
    { s: 2425, lat: -9, r: 2.5, h: 3.6, destructible: true },
    { s: 2425, lat: 5, r: 2.5, h: 3.6, destructible: true },
    { s: 2545, lat: -10, r: 2.5, h: 3.6, destructible: true },
    { s: 2545, lat: 9, r: 2.5, h: 3.6, destructible: true },
    { s: 2795, lat: -12, r: 2.5, h: 3.6, destructible: true },
    { s: 2795, lat: 12, r: 2.5, h: 3.6, destructible: true },
    { s: 3130, lat: -6, r: 2.5, h: 3.6, destructible: true },
    { s: 3130, lat: 6, r: 2.5, h: 3.6, destructible: true },
    { s: 3395, lat: -12, r: 2.5, h: 3.6, destructible: true },
    { s: 3395, lat: 12, r: 2.5, h: 3.6, destructible: true },
    { s: 3497, lat: 0, r: 2.5, h: 3.6, destructible: true },     // O5
    { s: 3830, lat: -12, r: 2.5, h: 3.6, destructible: true },   // O6
    { s: 3830, lat: 12.5, r: 2.5, h: 3.6, destructible: true },  // O7
    { s: 3924, lat: 0, r: 2.5, h: 3.6, destructible: true },     // O8
    { s: 3924, lat: -13, r: 2.5, h: 3.6, destructible: true },
    { s: 3924, lat: 13, r: 2.5, h: 3.6, destructible: true },
  ],
  enemies: [
    // E1 a metà pista: Thwomp
    { kind: 'thwomp', s: 1645, lat: 0.5, r: 3.5, hoverH: 7.5, triggerR: 28, interval: 2.3, phaseOffset: 0 }, // E1
    {
      kind: 'patrol', speed: 9.5, r: 2.8, style: 'crab',
      waypoints: [
        { s: 1905, lat: -13 }, { s: 1884, lat: 14.5 }, { s: 1967, lat: -9 },
        { s: 1998, lat: 9 }, { s: 2061, lat: -9 }, { s: 1936, lat: -15 },
      ],
    }, // E2
    {
      kind: 'patrol', speed: 4.8, r: 2.8, style: 'slow',
      waypoints: [
        { s: 2030, lat: -9 }, { s: 2040, lat: 9 }, { s: 1988, lat: 5 },
        { s: 1967, lat: 5 }, { s: 1936, lat: 12 }, { s: 1957, lat: -15 },
      ],
    }, // E3 (lento)
    {
      kind: 'patrol', speed: 9.5, r: 2.8, style: 'crab',
      waypoints: [
        { s: 2050, lat: 15 }, { s: 1988, lat: -15 }, { s: 1852, lat: -7 },
        { s: 1915, lat: 12 }, { s: 2113, lat: -15 }, { s: 2102, lat: 12 },
      ],
    }, // E4
    // Altri Thwomp lungo le 3 sezioni
    { kind: 'thwomp', s: 720, lat: -7.5, r: 3.4, hoverH: 7.5, triggerR: 28, interval: 2.5, phaseOffset: 0 },
    { kind: 'thwomp', s: 748, lat: 7.5, r: 3.4, hoverH: 7.5, triggerR: 28, interval: 2.5, phaseOffset: 1.5 },
    { kind: 'thwomp', s: 2605, lat: 0, r: 3.4, hoverH: 7.5, triggerR: 28, interval: 2.4, phaseOffset: 0.8 },
    { kind: 'thwomp', s: 3425, lat: -7.5, r: 3.4, hoverH: 7.5, triggerR: 28, interval: 2.3, phaseOffset: 0.3 },
    { kind: 'thwomp', s: 3455, lat: 7.5, r: 3.4, hoverH: 7.5, triggerR: 28, interval: 2.3, phaseOffset: 1.6 },
    { kind: 'thwomp', s: 3755, lat: 0, r: 3.5, hoverH: 7.5, triggerR: 28, interval: 2.2, phaseOffset: 0.6 },
    // Altre pattuglie in Sezione 1 e Sezione 3
    {
      kind: 'patrol', speed: 8.8, r: 2.8, style: 'crab',
      waypoints: [
        { s: 475, lat: -12 }, { s: 500, lat: 12 }, { s: 535, lat: -8 }, { s: 515, lat: 13 },
      ],
    },
    {
      kind: 'patrol', speed: 5.2, r: 2.8, style: 'slow',
      waypoints: [
        { s: 1020, lat: 11 }, { s: 1060, lat: -9 }, { s: 1105, lat: 8 }, { s: 1055, lat: 12 },
      ],
    },
    {
      kind: 'patrol', speed: 9.2, r: 2.8, style: 'crab',
      waypoints: [
        { s: 3170, lat: -13 }, { s: 3200, lat: 12 }, { s: 3240, lat: -10 }, { s: 3210, lat: 13 },
      ],
    },
    {
      kind: 'patrol', speed: 5.4, r: 2.8, style: 'slow',
      waypoints: [
        { s: 3550, lat: 12 }, { s: 3585, lat: -11 }, { s: 3620, lat: 10 }, { s: 3575, lat: 0 },
      ],
    },
  ],
  boxRows: [
    { s: 354, lats: [-13, -6.5, 0, 6.5, 13] },  // IB1
    { s: 575, lats: [-13, -6.5, 0, 6.5, 13] },
    { s: 780, lats: [-13, -6.5, 0, 6.5, 13] },  // IB2
    { s: 895, lats: [-13, -6.5, 0, 6.5, 13] },  // IB3
    { s: 1490, lats: [-13, -6.5, 0, 6.5, 13] },
    { s: 1780, lats: [-13, -6.5, 0, 6.5, 13] }, // IB4
    { s: 2196, lats: [-13, -6.5, 0, 6.5, 13] }, // IB5
    { s: 2363, lats: [-13, -6.5, 0, 6.5, 13] }, // IB6
    { s: 2675, lats: [-13, -6.5, 0, 6.5, 13] }, // IB8
    { s: 2904, lats: [-10.5, -3.5, 3.5, 10.5] },// IB9
    { s: 3258, lats: [-13, -6.5, 0, 6.5, 13] }, // IB10
    { s: 3590, lats: [-10.5, -3.5, 3.5, 10.5] },// IB11
  ],
};

const smoothstep01 = (t) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

// --- Coppa 1, pista 5: Circuito Reale --------------------------------------
// I giardini reali del castello e il ponte a spirale sospeso sopra un crepaccio altissimo.
//   - N1: tornante a nord-est chiuso sul prato interno con cubo oggetto IB4 tagliabile.
//   - N2/N3: castello reale al centro del giardino e spalti panoramici lungo il rettilineo.
//   - N4/N5/N6: banchina esterna progressivamente allargata e grande curva parabolica con B2/B3/B4.
//   - J3 + IB3: rampa a tutta larghezza che lancia oltre il crepaccio tra #29 e #30 verso i cubi in volo.
//   - N7: passando sotto il ponte del crepaccio, con le Molle si può saltare sulla carreggiata sopra!
//   - J2: rampa finale che riporta giù nel giardino reale verso il traguardo.

export const ROYAL = {
  id: 'reale',
  name: 'Circuito Reale',
  blurb: 'Giardini del castello, curva parabolica e ponte sospeso sul crepaccio. Con le molle puoi saltare sul ponte.',
  theme: 'reale',
  spline: true,
  hasVoid: true,
  overpassBridgeJump: true,
  laps: 3,
  roadHalf: 10.5,
  shoulder: 7,
  pitch: 0.45,
  start: { x: 93.0, z: -17.0 },
  path: [
    { x: -140.5, z: 185.0, y: 7.0 },  // #1 spirale interna ovest (IB1 subito dopo)
    { x: -103.5, z: 178.0, y: 7.8 },  // #2 spirale interna sud-est
    { x: -91.5,  z: 142.0, y: 8.8 },  // #3 salita verso il sovrappasso
    { x: -119.5, z: 110.5, y: 9.65 }, // #4 impalcato del sovrappasso sopra #31->#32
    { x: -151.0, z: 96.5,  y: 9.45 }, // #5 uscita sovrappasso
    { x: -200.0, z: 117.5, y: 9.0 },  // #6 spirale esterna nord-ovest
    { x: -207.0, z: 170.0, y: 8.5 },  // #7 spirale esterna ovest
    { x: -165.0, z: 222.5, y: 8.0 },  // #8 spirale esterna sud-ovest
    { x: -120.0, z: 222.5, y: 7.5 },  // #9 rettilineo di ritorno sul ponte (B1, J1)
    { x: 34.5,   z: 69.5,  y: 5.0 },  // #10 stacco rampa J2 (salto #2 -> #11)
    { x: 47.5,   z: 59.5,  y: 0.0 },  // #11 atterraggio nel giardino reale (IB2)
    { x: 78.0,   z: 36.0,  y: 0.0 },  // #12 esse destra
    { x: 75.5,   z: 6.0,   y: 0.0 },  // #13 esse sinistra verso SF1
    { x: 96.0,   z: -21.0, y: 0.0 },  // #14 rettilineo traguardo SF1
    { x: 112.0,  z: -44.0, y: 0.0 },  // #15 ingresso tornante N1
    { x: 119.0,  z: -66.0, y: 0.0 },  // #16 apice est tornante N1
    { x: 97.0,   z: -88.0, y: 0.0 },  // #17 apice nord tornante N1
    { x: 66.5,   z: -78.0, y: 0.0 },  // #18
    { x: 56.0,   z: -71.0, y: 0.0 },  // #19 uscita tornante N1
    { x: 17.5,   z: -45.5, y: 0.0 },  // #20 rettilineo davanti al castello (N2, IB5)
    { x: -73.5,  z: -80.5, y: 0.0 },  // #21 davanti agli spalti (N3) e Thwomp (E1)
    { x: -101.5, z: -94.5, y: 0.0 },  // #22 ingresso curva parabolica (N4)
    { x: -133.0, z: -94.5, y: 0.0 },  // #23 inizio curva parabolica (B2)
    { x: -157.5, z: -73.5, y: 0.0 },  // #24 curva parabolica (IB6, N5)
    { x: -168.0, z: -38.5, y: 0.0 },  // #25 apice curva parabolica (B3)
    { x: -150.5, z: -14.0, y: 0.0 },  // #26 uscita curva parabolica (B4)
    { x: -119.0, z: -7.5,  y: 0.0 },  // #27 rampa J4 e chiusura banchina (N6)
    { x: -97.0,  z: -14.5, y: 0.0 },  // #28a ingresso curva morbida verso il salto
    { x: -83.0,  z: -10.5, y: 0.0 },  // #28b arco curva verso il rettilineo
    { x: -74.5,  z: 0.0,   y: 0.0 },  // #28c uscita curva
    { x: -73.5,  z: 12.0,  y: 0.0 },  // #28d inizio rettilineo di allineamento verso J3
    { x: -76.5,  z: 29.0,  y: 0.0 },  // #28e rettilineo prima di J3
    { x: -79.5,  z: 46.5,  y: 0.0 },  // #28f approccio dritto a J3
    { x: -82.0,  z: 61.5,  y: 0.0 },  // #29 stacco J3 (salto #1 -> #30)
    { x: -85.0,  z: 78.5,  y: 5.0 },  // #30 piano allargato d'atterraggio sul ponte
    { x: -89.5,  z: 104.5, y: 5.5 },  // #31 approccio sotto il sovrappasso (N7 Molle!)
    { x: -147.5, z: 142.0, y: 7.0 },  // #32 uscita sottopasso verso la spirale
  ],
  jumpGaps: [
    { from: 590.0, to: 608.0 }, // #29 -> #30: salto sul ponte del crepaccio (J3)
    { from: 1351.5, to: 1369.5 }, // #10 -> #11: salto giù nel giardino reale (J2)
  ],
  bridgeRanges: [{ from: 606.5, to: 1353.5 }],
  widthProfile(s) {
    if (s >= 606 && s < 642) {
      return 10.5 + 3.3 * (1 - smoothstep01((s - 608) / 34));
    }
    return 10.5;
  },
  shoulderProfile(s) {
    if (s >= 606.5 && s <= 1353.5) return { l: 0, r: 0 };
    // restringimento progressivo verso la testata del ponte J3 e apertura dopo J2
    let edgeMul = 1;
    if (s >= 571.5 && s <= 606.5) edgeMul = 1 - smoothstep01((s - 571.5) / 19) * 0.85;
    else if (s >= 1369 && s <= 1387) edgeMul = 0.15 + smoothstep01((s - 1369) / 18) * 0.85;
    // N4 -> N6: banchina sinistra più ampia e progressiva nella parabolica
    let extraL = 0;
    if (s >= 300 && s < 345) extraL = 6.5 * smoothstep01((s - 300) / 45);
    else if (s >= 345 && s <= 445) extraL = 6.5;
    else if (s > 445 && s <= 488) extraL = 6.5 * (1 - smoothstep01((s - 445) / 43));
    return { l: (7 + extraL) * edgeMul, r: 7 * edgeMul };
  },
  areas: [
    // N1: prato interno del tornante #14-#19, chiuso verso l'esterno da guardrail continuo
    // (gli spigoli stanno dentro la banchina, così l'imbocco si apre a cuneo e non c'è nulla da urtare)
    { poly: [{ x: 80, z: -52.5 }, { x: 86, z: -37 }, { x: 109, z: -63 }, { x: 95, z: -78 }, { x: 72, z: -69 }, { x: 66, z: -56.5 }] },
  ],
  bankings: [
    { from: 315, to: 470, fadeIn: 35, fadeOut: 35, side: 1, height: 4.6 },
  ],
  pads: [
    { s: 374, lat: 5.2, len: 7, half: 2.5, t: 1.2, mul: 1.36 }, // B2
    { s: 412, lat: 3.8, len: 7, half: 2.5, t: 1.2, mul: 1.36 }, // B3
    { s: 448, lat: 4.4, len: 7, half: 2.5, t: 1.2, mul: 1.36 }, // B4
    { s: 1231, lat: 0, len: 7, half: 2.5, t: 1.2, mul: 1.36 },  // B1
  ],
  jumps: [
    { s: 468, lat: 0, len: 6, half: 4.2, height: 1.6 },                          // J4
    { s: 584.5, lat: 0, len: 8, half: 10.5, vy: 13.5, minV: 30, height: 2.2, launch: true }, // J3
    { s: 1247, lat: 0, len: 6, half: 4.5, height: 1.7 },                        // J1
    { s: 1346, lat: 0, len: 8, half: 10.5, vy: 8, minV: 26, height: 1.8, launch: true }, // J2
  ],
  enemies: [
    { kind: 'thwomp', s: 256, lat: 0, r: 3.0, hoverH: 7.5, triggerR: 20, interval: 2.5, phaseOffset: 0 }, // E1
  ],
  boxRows: [
    { x: 85, z: -58, y: 0 },                                                                                // IB4 (scorciatoia N1)
    { s: 196, lats: [-6.6, -2.2, 2.2, 6.6] },                                                               // IB5
    { s: 392, lats: [-7.6, -3.8, 0, 3.8, 7.6] },                                                            // IB6
    { s: 599, lats: [-6.8, -3.4, 0, 3.4, 6.8], y: 4.2, aerial: true, moving: true, moveAmp: 2.4, moveSpeed: 2.2 }, // IB3
    { s: 768, lats: [-7.6, -3.8, 0, 3.8, 7.6] },                                                            // IB1
    { s: 1383, lats: [-7.6, -3.8, 0, 3.8, 7.6] },                                                           // IB2
  ],
  landmarks: {
    castle: { x: 0, z: -4 },
    stands: { x: -21, z: -91, a: Math.atan2(-35, 91) },
    gardenRim: [
      { x: -242, z: -38 },
      { x: -200, z: 21 },
      { x: -133, z: 21 },
      { x: -102, z: 21 },
      { x: -100, z: 60.5 },
      { x: -64, z: 66.5 },
      { x: -50, z: 14 },
      { x: -3.5, z: 21 },
      { x: 87.5, z: 94.5 },
      { x: 175, z: -3.5 },
      { x: 185.5, z: -122.5 },
      { x: -28, z: -189 },
      { x: -66.5, z: -178.5 },
      { x: -185.5, z: -150.5 },
    ],
  },
};

// Bagno (traccia in `Istruzioni piste/bagno`). I kart sono minuscoli dentro una stanza da bagno: si parte
// dalla vasca, si corre tra i mobili, si sale sulla tavoletta del water e ci si rituffa nella vasca.
// Quota 0 = bordo inferiore dei teli; pavimento a -14. La vasca (`basin`) e lo scarico (`bowl` e la
// scorciatoia) sono piani a parte: vedi layers.js.
const TUB = {
  a: { x: -853.5, z: 86.2 },   // #2: l'orlo da cui ci si tuffa (J1)
  b: { x: -639.7, z: 412.7 },  // #5: l'orlo da cui si esce
  rim: 30, floor: -12.5, water: -12.1,
  half: 105, out: 12.5,        // metà larghezza della vasca e della salita finale
  funnel: 250, climb: 292,     // da dove si stringe a imbuto (N2) e da dove comincia a salire
  curveH: 6, curveW: 16, slide: 16, // raccordo tra fondo e pareti
};
const TUB_LEN = Math.hypot(TUB.b.x - TUB.a.x, TUB.b.z - TUB.a.z);
const TUB_START = 225.5; // la partenza sta qui, dentro l'acqua
/** Punto della vasca: `u` metri dal bordo del tuffo, `v` a destra. */
const tub = (u, v = 0) => {
  const ux = (TUB.b.x - TUB.a.x) / TUB_LEN, uz = (TUB.b.z - TUB.a.z) / TUB_LEN;
  return { x: TUB.a.x + ux * u - uz * v, z: TUB.a.z + uz * u + ux * v };
};
const tubS = (u) => u - TUB_START; // la linea centrale nella vasca è dritta: s e u vanno insieme
// J2: il punto da cui parte la rampa e la sua direzione, per la pedana che la regge
const J2 = { x: -597.34, z: 143.23, ux: 0.755, uz: -0.656 };
const j2 = (along, perp) => ({ x: J2.x + J2.ux * along + J2.uz * perp, z: J2.z + J2.uz * along - J2.ux * perp });
const row5 = (c, gap = 4.6) => [-2, -1, 0, 1, 2].map((i) => c + i * gap);

// Il taglio nel dentifricio (Z3): la pasta che frena e, sui due lati, l'asfalto d'invito
const PASTE = [{ x: -713.9, z: -111.2 }, { x: -691.3, z: -42.9 }, { x: -706.9, z: -33.2 }, { x: -756.8, z: -82.4 }];
const PASTE_IN = [{ x: -709.3, z: -123.2 }, { x: -716.3, z: -110.5 }, { x: -693.7, z: -42.2 }, { x: -684, z: -43.1 }];
const PASTE_OUT = [{ x: -710.3, z: -26.8 }, { x: -705.2, z: -35 }, { x: -755, z: -84.2 }, { x: -769.5, z: -83.5 }];

export const BAGNO = {
  id: 'bagno',
  name: 'Bagno',
  blurb: 'Minuscoli in una stanza da bagno: tuffo nella vasca, tavoletta del water e scorciatoia giù per lo scarico.',
  theme: 'bagno',
  spline: true,
  hasVoid: true,
  floorY: -14, // il pavimento della stanza: chi cade di sotto si ferma lì
  laps: 2,
  roadHalf: 12.5,
  shoulder: 0,
  cell: 1.5,
  pitch: 0.6,
  start: tub(TUB_START),
  path: [
    { x: -893.9, z: 1.5, y: 0 },        // #1
    { ...tub(-30), y: 27 },             //    ci si raddrizza prima del tuffo
    { ...tub(-8), y: 30 },              //    in cima all'asciugamano, sul bordo della vasca
    { ...tub(0), y: 30 },               // #2 orlo della vasca (J1)
    { ...tub(60), y: 0 },               // #3 dentro la vasca la quota la dà `layers.basin`
    { ...tub(150), y: 0 },
    { ...tub(240), y: 0 },
    { ...tub(325), y: 0 },              // #4
    { ...tub(TUB_LEN), y: 30 },         // #5 orlo d'uscita
    { ...tub(TUB_LEN + 22), y: 28 },
    { x: -557.9, z: 492.7, y: 0 },      // #6 fondo del telo
    { x: -471.2, z: 355.8, y: -7.5 },   // #7
    { x: -610.1, z: 134.5, y: -7.2 },   // #8
    { x: -606.1, z: 103.2, y: -6.8 },   // #9
    { x: -552.5, z: 98.6, y: -6.5 },    // #10
    { x: -450.6, z: 164.8, y: -5 },     // #11
    { x: -307.2, z: 61, y: 0 },         // #12 comincia la salita al water
    { x: -416.9, z: -173.8, y: 20 },    // #13 tavoletta
    { x: -459.3, z: -205.7, y: 20 },    // #14
    { x: -462.8, z: -261.3, y: 20 },    // #15
    { x: -426.3, z: -285.7, y: 20 },    // #16
    { x: -356.6, z: -259.8, y: 19.5 },  // #17 a destra niente guardrail: si cade nel water
    { x: -353.2, z: -200.1, y: 19.5 },  // #18
    { x: -414.5, z: -162.2, y: -6.9 },  // #19 sotto la strada appena fatta
    { x: -461.2, z: -139.2, y: -7.3 },  // #20
    { x: -590.8, z: -77.6, y: -8.9 },   // #21
    { x: -650.1, z: -156.1, y: -9.9 },  // #22 primo tornante: 29 m di raggio (la traccia ne ha 17), per poterlo guidare in derapata
    { x: -663, z: -165.8, y: -10.2 },
    { x: -678.9, z: -167.2, y: -10.4 }, // #23
    { x: -693.2, z: -159.9, y: -10.6 }, // #24
    { x: -701.4, z: -146, y: -10.8 },
    { x: -701, z: -130, y: -10.9 },     // #25
    { x: -676.9, z: -53.7, y: -11.2 },  // #27 a destra, tra #25 e qui, si apre il dentifricio (Z3)
    { x: -676.3, z: -39.1, y: -11.2 },  // #28 secondo tornante, 28 m
    { x: -683.1, z: -26.2, y: -11.3 },
    { x: -695.5, z: -18.5, y: -11.3 },  // #29
    { x: -710.2, z: -18.1, y: -11.3 },
    { x: -723, z: -25.1, y: -11.3 },    // #30
    { x: -764.3, z: -64.6, y: -11.2 },  // #31
    { x: -780.4, z: -74.3, y: -11 },    // #32
    { x: -799.2, z: -75.9, y: -10.6 },
    { x: -816.8, z: -69.1, y: -10.1 },
  ],
  shortcut: {
    // il tubo: dal fondo del water, sotto il pavimento, fino allo scarico della vasca
    path: [
      { x: -411.7, z: -224.6 }, { x: -592.9, z: -208.6, r: 32 }, { x: -581.3, z: -127.2, r: 90 },
      { x: -593.3, z: -2.4, r: 32 }, { x: -677.3, z: 12, r: 90 }, { x: -800, z: 14, r: 28 }, { x: -806, z: 55.4 },
    ],
    half: 4.2,
    fall: true, // ci si entra cadendo dal bordo aperto della tavoletta
    from: { x: -353.5, z: -229 }, to: TUB.a,
    profile: [[0, -4], [0.07, -5], [0.18, -26], [0.87, -26], [1, -6.5]], // sotto il pavimento (-14) ci sta tutto il tubo
    boxes: [0.305, 0.606, 0.846], // IB8, IB9, IB10
  },
  layers: {
    basin: TUB,
    bowl: { from: 1384, to: 1674, rise: 14, slopeW: 18, slide: 20, flow: 9, mouth: 13, mouthFrom: 30, mouthTo: 58 },
    // dove non c'è guardrail non c'è muro: si cade. Tutto il resto del bordo è protetto
    openEdges: [
      { from: 896, to: 944, side: 1 },   // l'esterno del curvone dopo J2
      { from: 1450, to: 1530, side: -1 }, // l'esterno della tavoletta: giù fino al pavimento
      { from: 1609, to: 1673, side: 1 }, // #17 -> #18 (N3): di qui si cade nel water
      { from: 2050, to: 2110, side: 1 }, // l'esterno del primo tornante
      { from: 2212, to: 2262, side: -1 }, // l'esterno del secondo tornante
      { from: 686, to: 752, side: 1 },   // J2: sotto il salto c'è il vuoto, chiuso dai parapetti bassi qui sotto
      { from: 752, to: 850, side: 1, beyond: 19 }, // la rampa d'atterraggio di J2: niente sponde, tranne dove si innesta nella strada
    ],
    rails: [
      // la strada che sale al water passa sopra quella che ne scende
      ...[-12.3, 12.3].flatMap((lat) => [{ from: 1336, to: 1398, lat, h: 1.4 }, { from: 1710, to: 1716, lat, h: 1.4 }, { from: 1716, to: 1774, lat, h: 9, kind: 'low' }]),
      // interno della curva di J2: basso, così chi salta ci passa sopra; l'unico varco è la rampa
      { from: 684, to: 698, lat: 12.8, h: 1.1 }, { from: 709, to: 753, lat: 12.8, h: 1.1 },
      { from: 698, lat: 12.8, end: j2(7.4, -5.4), h: 1.1 }, { from: 709, lat: 12.8, end: j2(7.4, 5.4), h: 1.1 },
    ],
    slow: { poly: PASTE },
    routes: [
      { id: 'drain', from: 1590, to: 1660, pipe: true, path: [{ x: -374, z: -272 }, { x: -364, z: -264 }, { x: -359, z: -253 }, { x: -361, z: -242 }, { x: -370, z: -233 }, { x: -385, z: -228 }, { x: -411.7, z: -224.6 }] },
      { id: 'paste', from: 2132, to: 2327, boost: true, path: [{ x: -698, z: -120.5 }, { x: -693.3, z: -105.8 }, { x: -691.5, z: -90.2 }, { x: -695.5, z: -74.9 }, { x: -704.9, z: -62.3 }, { x: -718.3, z: -54 }, { x: -733.8, z: -51.2 }, { x: -749.2, z: -54.3 }, { x: -762.5, z: -62.8 }, { x: -774, z: -74 }] },
    ],
    zones: {
      tub: { kind: 'water', keep: 0.8, grip: 0.75, rough: false },    // Z1
      bowl: { kind: 'water', keep: 0.55, grip: 0.7, rough: false },   // Z2
      pipe: { kind: 'pipe', keep: 0.8, grip: 1, rough: false },     // tarato: vedi il test sulla classifica dei tre percorsi
      slow: { kind: 'paste', keep: 0.2, grip: 0.7, rough: true, decel: 80 }, // Z3: senza turbo ci si pianta
    },
  },
  areas: [
    // Z3: la pasta tra i due rami, dove manca il guardrail; ai lati ha gli inviti in asfalto in fondo alla lista
    { poly: PASTE },
    // J2, in asfalto e disegnate da bathroomView: la pedana sotto la rampa e, oltre il vuoto, la rampa su cui
    // si atterra, stretta e senza sponde. `span`: il tratto di pista a cui appartengono; `axis`: il verso di marcia
    { road: true, span: { from: 690, to: 720 }, axis: J2, poly: [j2(-1, -5.6), j2(7.4, -5.6), j2(7.4, 5.6), j2(-1, 5.6)] },
    {
      road: true, span: { from: 750, to: 850 }, axis: { ux: 0.848, uz: -0.53 },
      lift: { x: -566, z: 109, slope: 0.17, foot: 5 }, // sale verso la testa, a filo della strada dove ci si innesta
      poly: [
        { x: -579.7, z: 120.5 }, { x: -572.5, z: 130.6 }, { x: -564.5, z: 125.6 }, { x: -557.2, z: 121.2 }, { x: -551, z: 118.6 }, { x: -543.5, z: 117.8 },
        { x: -540, z: 114 }, { x: -548, z: 108 }, { x: -558, z: 105 }, { x: -567.5, z: 104.5 }, { x: -567, z: 109 }, { x: -569.8, z: 111.4 }, { x: -574, z: 115 },
      ],
    },
    // gli inviti del dentifricio: asfalto in più da cui ci si butta dentro e su cui si esce, per girare larghi
    { road: true, axis: { ux: 0.301, uz: 0.953 }, poly: PASTE_IN },
    { road: true, axis: { ux: -0.722, uz: -0.692 }, poly: PASTE_OUT },
  ],
  pads: [
    { s: tubS(51.7), lat: 4.5, half: 2.25 },    // B1 dove atterra chi si tuffa senza rampa
    { s: tubS(99), lat: 33.6, half: 2.25 },     // B2
    { s: tubS(151), lat: -64.4, half: 2.25 },   // B3
    { s: tubS(216.1), lat: 61.6, half: 2.25 },  // B4
    { s: tubS(262.5), lat: -0.4, half: 2.25 },  // B5
    { s: 1009.8, lat: 0, half: 2.25 },          // B6
  ],
  jumps: [
    { s: tubS(-4.3), lat: 0, len: 8, half: 3.8, height: 3.2, minV: 26, launch: true }, // J1 il tuffo nella vasca
    { s: 706, lat: 8.6, len: 7, half: 3.8, height: 2.8, vy: 12.5, minV: 28, aim: j2(40, 0) }, // J2 taglia la curva
  ],
  obstacles: [
    { ...tub(137.5, 3), y: TUB.water, r: 5.5, h: 9, kind: 'duck', effect: 'bounce', a: 2.2 },  // O1
    { ...tub(291.8, 49.8), y: TUB.water, r: 5.5, h: 9, kind: 'duck', effect: 'bounce', a: -0.6 }, // O2
  ],
  boxRows: [
    { s: tubS(97.9), lats: [3.9], moving: true, moveAmp: 5 },                         // IB1
    { s: tubS(127), lats: row5(65.5), moving: true, moveAmp: 4 },                     // IB2
    { s: tubS(278.5), lats: row5(-45.2), moving: true, moveAmp: 4 },                  // IB3
    { s: tubS(339), lats: [50], moving: true, moveAmp: 4 },                           // IB4
    { s: 394.3, lats: row5(0) },                                                      // IB5
    { x: -590.5, z: 133.1, y: -4.6, aerial: true },                                   // IB6 si prende saltando da J2
    { s: 1247.3, lats: row5(0) },                                                     // IB7
  ],
};

// --- Coppa 1, pista 7: Notti al Luna Park ----------------------------------
// Nato dal vecchio circuito di prova: curvone a sinistra, tornante, destra, esse e curva finale con
// scorciatoia sterrata. Ora è un luna park di notte e ogni pezzo è un'attrazione.
//   - Montagne russe: la salita, il tornante e la picchiata stanno su un castello di legno; sui dossi si fa l'acrobazia.
//   - Il vuoto tra le due corsie, in cima: lì mancano i parapetti. Chi si butta di traverso atterra sulla
//     corsia che scende e salta il tornante, senza bisogno di strumenti. Chi sbaglia cade giù.
//   - Autoscontri: la pista si allarga e le macchinine respingono chi le tocca.
//   - Tendone: la scorciatoia taglia la parabolica sulla segatura, che rallenta, e in mezzo c'è il cerchio di fuoco.
const UP_X = 175, DOWN_X = 141; // le due corsie delle montagne russe
const LUNA_WEST = -50, LUNA_SOUTH = 130; // il rettilineo degli autoscontri e quello del traguardo

export const LUNA = {
  id: 'luna',
  name: 'Notti al Luna Park',
  blurb: 'Montagne russe, autoscontri e un tendone da attraversare. In cima manca un parapetto: chi ha coraggio salta.',
  theme: 'luna',
  hasVoid: true,
  floorY: 0.2, // sotto le montagne russe c'è il prato: chi cade si ferma lì
  roadHalf: 10,
  shoulder: 3.5,
  pitch: 0.6,
  path: [
    { x: -20, z: LUNA_SOUTH, r: 1 },             // traguardo
    { x: UP_X, z: LUNA_SOUTH, r: 50 },           // curvone a sinistra
    { x: UP_X, z: 62, r: 1 },                    // piede delle montagne russe
    { x: UP_X, z: 22, r: 1, y: 8 },              // primo dosso
    { x: UP_X, z: -8, r: 1, y: 5.5 },
    { x: UP_X, z: -50, r: 1, y: 14 },            // in cima
    { x: UP_X, z: -135, r: 16.7, y: 15 },        // tornante...
    { x: DOWN_X, z: -135, r: 16.7, y: 15 },      // ...a sinistra
    { x: DOWN_X, z: -84, r: 1, y: 8 },           // la corsia che scende passa sotto quella che sale
    { x: DOWN_X, z: -64, r: 1, y: 9.5 },         // secondo dosso
    { x: DOWN_X, z: -20, r: 1 },                 // fondo della picchiata
    { x: DOWN_X, z: 45, r: 30 },                 // destra
    { x: 60, z: 45, r: 30 },                     // esse: destra
    { x: 36, z: LUNA_WEST, r: 34 },              // esse: sinistra
    { x: -235, z: LUNA_WEST, r: 75 },            // parabolica, con il tendone all'interno
    { x: -235, z: LUNA_SOUTH, r: 75 },
  ],
  // il castello di legno è più stretto, gli autoscontri sono una piazza
  widthProfile(s) {
    const coaster = smoothstep01((s - 225) / 20) * (1 - smoothstep01((s - 575) / 25));
    const arena = smoothstep01((s - 800) / 24) * (1 - smoothstep01((s - 912) / 26));
    return 10 - 1.5 * coaster + 6 * arena;
  },
  shoulderProfile(s) {
    const coaster = smoothstep01((s - 225) / 20) * (1 - smoothstep01((s - 575) / 25));
    const arena = smoothstep01((s - 800) / 24) * (1 - smoothstep01((s - 912) / 26));
    const w = 3.5 - 2.3 * coaster - 2 * arena;
    return { l: w, r: w };
  },
  bankings: [{ from: 975, to: 1262, fadeIn: 42, fadeOut: 42, side: 1, height: 4.5 }],
  // dove manca il parapetto si cade: in cima, sul lato del vuoto tra le due corsie
  openEdges: [
    { from: 346, to: 382, side: -1 },  // da qui ci si butta
    { from: 484, to: 526, side: -1 },  // qui si atterra
  ],
  tricks: [
    { cueFrom: 260, from: 271, to: 285, vy: 8.5 }, // primo dosso
    { cueFrom: 334, from: 344, to: 357, vy: 8 },   // in cima
    { cueFrom: 510, from: 519, to: 533, vy: 9 },   // secondo dosso, prima della picchiata
  ],
  shortcut: {
    half: 6,
    from: { x: -124, z: LUNA_WEST }, // la bocca si apre di sbieco: ci si infila fin qui
    path: [
      { x: -106, z: LUNA_WEST },
      { x: -158, z: -10, r: 34 },
      { x: -158, z: 94, r: 34 },
      { x: -112, z: LUNA_SOUTH },
    ],
    boxes: [0.34],
  },
  ramps: [{ a: { x: -158, z: 42 }, b: { x: -158, z: 49 }, half: 4.2, height: 1.5 }], // il cerchio di fuoco
  pads: [
    { s: 252, lat: 0 }, // le catene che tirano su i vagoni
    { s: 324, lat: 0 },
    { s: 1050, lat: 5.6 }, // in alto sulla parabolica
    { s: 1118, lat: 5.6 },
    { s: 1186, lat: 5.6 },
  ],
  enemies: [
    // i martelli della forza, sfalsati: si passa a zigzag
    { kind: 'thwomp', style: 'hammer', s: 66, lat: -5, r: 2.8, hoverH: 7.5, triggerR: 24, interval: 2.4, phaseOffset: 0 },
    { kind: 'thwomp', style: 'hammer', s: 92, lat: 5, r: 2.8, hoverH: 7.5, triggerR: 24, interval: 2.4, phaseOffset: 1.3 },
    // gli autoscontri
    ...[
      [[826, -11], [858, 4], [890, -10], [862, -3]],
      [[838, 11], [872, -8], [906, 9], [880, 12]],
      [[852, -4], [832, 7], [868, 12], [896, 2]],
      [[908, -9], [884, 6], [848, -12], [878, -4]],
    ].map((w, i) => ({ kind: 'patrol', style: 'bumper', effect: 'bounce', hue: i, r: 1.9, speed: 7.5 + i, waypoints: w.map(([s, lat]) => ({ s, lat })) })),
  ],
  boxRows: [
    { s: 36, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
    { s: 304, lats: [-5.4, -1.8, 1.8, 5.4] },
    { x: 158, z: -80, y: 11.5, aerial: true }, // sospeso sul vuoto: lo prende solo chi salta il tornante
    { s: 700, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
    { s: 1084, lats: [-6.6, -2.2, 2.2, 6.6] },
  ],
  landmarks: {
    tent: { x: -158, z: 40, r: 40 },
    wheel: { x: -42, z: 42 },
    carousel: { x: 80, z: 88 },
  },
};

// --- Coppa 1, pista 8: Laguna Secca ----------------------------------------
// Il tracciato vero di Laguna Seca (in scala circa 1:2, con le curve strette un po' esagerate), in senso
// antiorario e con le sue salite, posato su una laguna prosciugata: argini, barene e barche in secca.
//   - Traguardo sul dosso della curva 1, poi giù al tornante; lungo curvone in basso e la salita dei Trabocchi.
//   - Cavatappi: sinistra-destra in picchiata dalla cima dell'isola.
//   - Il Sorpasso (piccola, senza strumenti): a metà Cavatappi il parapetto interno manca e c'è un pontile
//     spezzato. Chi lo prende dritto vola sulla strada di sotto; chi lo sbaglia finisce nel canale.
//   - Il traghetto (grande, serve un turbo): alla penultima curva si tira dritto oltre il canale secco e si entra
//     dal portellone di poppa nella nave arenata, che sbuca sul rettilineo del traguardo.
export const LAGOON_BED = -6; // il fondo della laguna: chi cade si ferma lì

export const LAGUNA = {
  id: 'laguna',
  name: 'Laguna Secca',
  blurb: "Il Cavatappi in una laguna senz'acqua. Chi ha un turbo tira dritto e attraversa il traghetto arenato.",
  theme: 'laguna',
  hasVoid: true,
  floorY: LAGOON_BED,
  roadHalf: 10,
  shoulder: 3.5,
  pitch: 0.6,
  path: [
    { x: -183, z: 26, r: 1, y: 9 },          // traguardo, in cima al dosso
    { x: -183, z: 113, r: 21, y: 1 },        // curva 2, il tornante a due corde
    { x: -140, z: 113, r: 21, y: 0.5 },
    { x: -141, z: -28, r: 25, y: 1.5 },      // curva 3
    { x: -13, z: 3, r: 26, y: 0 },           // curva 4
    { x: -7, z: 95, r: 90, y: 0.5 },
    { x: -42, z: 246, r: 31, y: 2 },         // curva 5
    { x: 12, z: 245, r: 60, y: 3.5 },
    { x: 163, z: 219, r: 26, y: 9 },         // curva 6
    { x: 185, z: 164, r: 70, y: 11 },
    { x: 188, z: 100, r: 1, y: 19 },         // il dosso a metà salita
    { x: 189, z: 78, r: 1, y: 19 },
    { x: 192, z: -20, r: 19, y: 31 },        // Cavatappi: sinistra...
    { x: 140, z: -24, r: 19, y: 23 },        // ...destra
    { x: 141, z: -72, r: 1, y: 15 },
    { x: 146, z: -140, r: 46, y: 13 },       // curva 9
    { x: 30, z: -107, r: 27, y: 11 },        // curva 10: di qui si vola nel traghetto
    { x: -42, z: -236, r: 20, y: 6 },        // curva 11
    { x: -183, z: -12, r: 110, y: 7 },       // curva 1, quasi dritta
  ],
  // dove si vola nel traghetto l'asfalto arriva fino all'orlo
  // (a sinistra); nel Cavatappi, a destra, la banchina si allarga per fare posto al pontile
  shoulderProfile: (s) => ({ l: 3.5 - 3.3 * plateau(s, 1246, 1284, 12), r: 3.5 + 3 * plateau(s, 1042, 1054, 10) }),
  openEdges: [
    { from: 1036, to: 1134, side: 1 },  // Cavatappi: di qui si salta sulla strada di sotto
    { from: 1244, to: 1294, side: -1 }, // curva 10: oltre l'orlo c'è il canale, e di là il traghetto
  ],
  shortcut: {
    jump: true, // ci si entra solo in volo: senza turbo si finisce nel canale
    dare: { think: 118, aim: 84, fire: 54, lock: 66 },
    pavedTo: 0.56, // il ponte del traghetto è liscio, il fango dopo la prua no
    half: 6.5,
    ship: { from: 0.02, to: 0.52 }, // il tratto dentro la nave (serve al disegno)
    from: { x: 16.6, z: -131 }, // oltre l'orlo: finché si vola non lo si è ancora passato
    path: [
      { x: -13, z: -94.2 },
      { x: -125, z: -62, r: 50 },
      { x: -164, z: -40 },
    ],
    profile: [[0, 0.8], [0.58, 0.8], [0.92, 6.8], [1, 6.9]],
    boxes: [0.3],
  },
  // il pontile spezzato: b è l'orlo, puntato sulla strada che sta sotto
  ramps: [{ a: { x: 171.2, z: -30.4 }, b: { x: 167, z: -36 }, half: 3.2, height: 2.1, vy: 9, minV: 30 }],
  bankings: [{ from: 536, to: 664, fadeIn: 34, fadeOut: 38, side: 1, height: 3.4 }], // curva 5
  tricks: [
    { cueFrom: 0, from: 6, to: 20, vy: 7 },       // il dosso del traguardo
    { cueFrom: 892, from: 902, to: 918, vy: 8 },  // il dosso a metà salita
  ],
  pads: [
    { s: 590, lat: 6 }, { s: 622, lat: 6 },       // in alto sulla curva 5
    { s: 866, lat: -5.5 }, { s: 866, lat: 5.5 },  // la salita dei Trabocchi
    { s: 1452, lat: 5.5 },
  ],
  enemies: [
    // granchi rimasti senz'acqua, e i rotolacampo che il vento spinge di traverso
    { kind: 'patrol', r: 1.8, speed: 4, waypoints: [{ s: 404, lat: -11 }, { s: 404, lat: -4.5 }] },
    { kind: 'patrol', r: 1.8, speed: 4.6, waypoints: [{ s: 426, lat: 11 }, { s: 426, lat: 4.5 }] },
    { kind: 'patrol', style: 'tumble', effect: 'bounce', r: 1.7, speed: 8, waypoints: [{ s: 730, lat: 12 }, { s: 742, lat: -12 }, { s: 752, lat: -12 }, { s: 738, lat: 12 }] },
    { kind: 'patrol', style: 'tumble', effect: 'bounce', r: 1.7, speed: 9.5, waypoints: [{ s: 1524, lat: 12 }, { s: 1536, lat: -12 }, { s: 1548, lat: 12 }] },
  ],
  boxRows: [
    { s: 50, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
    { s: 300, lats: [-6, -2, 2, 6] },
    { s: 700, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
    { x: 157.5, z: -48.5, y: 24, aerial: true }, // sospeso sul canale: lo prende solo chi salta dal pontile
    { s: 1140, lats: [-6, -2, 2, 6] },           // l'ultima occasione per un turbo prima del traghetto
    { s: 1480, lats: [-7.2, -3.6, 0, 3.6, 7.2] },
  ],
};

// --- Monza Centro -------------------------------------------------------
// Il centro storico di Monza in scala 1:1, ricalcato dalla cartina (OpenStreetMap). Nord in alto; lo zero è
// a due passi da piazza Duomo. Le strade sono solo più larghe del vero.
//   - Via Italia dal largo Mazzini, poi a sinistra in piazza Trento e Trieste, davanti al Monumento ai Caduti;
//   - piazza Roma attorno all'Arengario, via Carlo Alberto, via De Amicis;
//   - ponte di San Gerardino e discesa lungo il Lambro, dove verso il fiume la ringhiera manca;
//   - ponte dei Leoni, via Lambro sotto la Torre di Teodolinda, piazza Duomo;
//   - via San Martino, spalto Piodo, il ponte accanto alla Torretta Viscontea e di nuovo largo Mazzini.
// Scorciatoia: si resta dritti su via Italia e si passa sotto gli archi dell'Arengario. Il ciottolato frena:
//   serve un turbo.
// Per chi è bravo (senza strumenti): dal dosso di San Gerardino si vola a destra oltre il Lambro, come il santo
//   sul suo mantello, e si atterra già sul lungofiume.
export const CENTRO = {
  id: 'centro',
  name: 'Monza Centro',
  blurb: "Il centro di Monza, via per via. Chi ha un turbo tira dritto in via Italia e passa sotto l'Arengario. Cartina © OpenStreetMap.",
  theme: 'centro',
  laps: 2,
  hasVoid: true,
  sea: true, // chi cade fa un tuffo nel Lambro
  floorY: -4.5,
  seaY: -4.5,
  roadHalf: 8.5,
  shoulder: 2.5,
  pitch: 0.5,
  path: [
    { x: -61.5, z: 214, r: 1 },          // traguardo, via Italia
    { x: -58, z: 150, r: 60 },           // Santa Maria in Strada
    { x: -50, z: 98, r: 30 },            // a sinistra, in piazza Trento e Trieste
    { x: -82, z: 68, r: 30 },
    { x: -82, z: -7, r: 24 },            // davanti al Municipio
    { x: -44, z: -21, r: 24 },           // largo IV Novembre
    { x: -42, z: -103, r: 22 },
    { x: 48, z: -117, r: 24 },           // piazza Roma, dietro l'Arengario
    { x: 63, z: -180, r: 90 },           // via Carlo Alberto
    { x: 74, z: -252, r: 24 },
    { x: 190, z: -238, r: 70 },          // via De Amicis
    { x: 270, z: -200, r: 50 },
    { x: 311, z: -194, r: 1, y: 4.4 },   // ponte di San Gerardino
    { x: 346, z: -190, r: 24, y: 1 },
    { x: 318, z: -134, r: 1 },
    { x: 281, z: -52, r: 1 },            // lungo il Lambro
    { x: 268, z: -28, r: 24, y: 0.6 },
    { x: 240, z: -31, r: 1, y: 2.4 },    // ponte dei Leoni
    { x: 206, z: -20, r: 60 },
    { x: 12, z: -17, r: 21 },            // via Lambro, poi piazza Duomo puntando verso la facciata
    { x: 38, z: 62, r: 60 },
    { x: 47, z: 96, r: 60 },
    { x: 44, z: 140, r: 90 },            // via San Martino
    { x: 24, z: 242, r: 26 },
    { x: 98, z: 262, r: 1, y: 2.2 },     // ponte di Santa Maddalena
    { x: 134, z: 271, r: 24 },
    { x: 102, z: 340, r: 60 },           // spalto Piodo
    { x: 101, z: 388, r: 25 },
    { x: 66, z: 402, r: 1, y: 2.4 },     // accanto alla Torretta Viscontea
    { x: 0, z: 430, r: 60 },
    { x: -108, z: 424, r: 28 },          // largo Mazzini
    { x: -94, z: 338, r: 80 },
    { x: -70, z: 262, r: 90 },
  ],
  shortcut: {
    half: 5.5,
    dare: { aim: 40 }, // la CPU punta dritto prima che la strada pieghi
    path: [
      { x: -50, z: 100 },
      { x: -39, z: 38, r: 60 },
      { x: 18, z: -44, r: 40 },
      { x: 32, z: -76, r: 60 },
      { x: 41, z: -92, r: 30 },
      { x: 52, z: -134 },
    ],
    boxes: [0.44],
    pads: [0.62, 0.72], // due pannelli turbo
  },
  // verso il Lambro la ringhiera manca: chi esce largo fa il bagno
  openEdges: [
    { from: 800, to: 878, side: 1 },   // ponte di San Gerardino e i primi metri del lungofiume
    { from: 918, to: 960, side: 1 },   // lungo il Lambro
    { from: 1621, to: 1663, side: 1 }, // spalto Piodo
  ],
  // i ponti sono a schiena d'asino: in cima si fa l'acrobazia
  tricks: [
    { cueFrom: 778, from: 794, to: 816, vy: 9 },
    { cueFrom: 1012, from: 1024, to: 1042, vy: 8 },
    { cueFrom: 1539, from: 1551, to: 1569, vy: 8 },
    { cueFrom: 1747, from: 1761, to: 1779, vy: 8 },
  ],
  pads: [
    { s: 212, lat: -4 }, { s: 212, lat: 4 },   // piazza Trento e Trieste
    { s: 646, lat: 0 },                        // via De Amicis
    { s: 1118, lat: 0 },                       // dopo la Torre di Teodolinda
    { s: 1831, lat: -4 }, { s: 1831, lat: 4 }, // via Azzone Visconti
  ],
  enemies: [
    // i piccioni di piazza Duomo e di piazza Trento e Trieste: grossi, tondi e per niente spaventati
    ...[
      [[176, -5], [190, 5]],
      [[262, 5], [248, -4]],
      [[1253, 5], [1271, -4]],
      [[1283, -5], [1267, 3], [1277, 6]],
    ].map((w, i) => ({ kind: 'patrol', style: 'pigeon', effect: 'bounce', r: 1.5, speed: 3 + (i % 3) * 0.6, waypoints: w.map(([s, lat]) => ({ s, lat })) })),
  ],
  boxRows: [
    { s: 24, lats: [-6, -3, 0, 3, 6] },          // in tempo per il bivio
    { s: 378, lats: [-4.8, -1.6, 1.6, 4.8] },    // piazza Roma
    { s: 722, lats: [-6, -3, 0, 3, 6] },         // piazza Garibaldi
    { x: 322, z: -174, y: 3, aerial: true },     // sospeso sul Lambro: solo per chi vola
    { s: 1166, lats: [-4.8, -1.6, 1.6, 4.8] },   // via Lambro
    { s: 1433, lats: [-6, -3, 0, 3, 6] },        // via San Martino
    { s: 1869, lats: [-6, -3, 0, 3, 6] },        // largo Mazzini
  ],
};

// --- Nello Spazio ----------------------------------------------------------
// La strada arcobaleno: un nastro di luce iridescente sospeso nel cosmo, quasi senza sponde. Si sale fino a
// 85 metri, ci si butta giù da una discesa all'80% e in mezzo c'è un giro della morte tutto turbo.
// I nodi sono quelli dell'editor (`y` è la quota); lunghezze e posizioni degli oggetti anche, dove la fisica lo permette.

export const COSMO = {
  id: 'cosmo',
  name: 'Nello Spazio',
  blurb: 'Una strada di luce nel vuoto, quasi senza sponde: giro della morte, un buco nero e un salto per chi ha coraggio.',
  theme: 'cosmo',
  spline: true,
  noWalls: true,
  hasVoid: true,
  aiLine: { base: 9, ahead: 0.45, spread: 0.6 },
  roadHalf: 10,
  shoulder: 0,
  pitch: 0.75,
  start: { x: -90, z: -140 },
  path: [
    { x: -80, z: -45, y: 31 },        // #1
    { x: -88.4, z: -62.7, y: 30.7 },  // #2
    { x: -105, z: -90, y: 27.5 },     // #3
    { x: -103.7, z: -101.5, y: 26.5 }, // #4
    { x: -55, z: -190, y: 20 },       // #5
    { x: 0, z: -205, y: 18.5 },       // #6
    { x: 35, z: -185, y: 19.5 },      // #7
    { x: 75, z: -180, y: 21.1 },      // #8
    { x: 95, z: -160, y: 23 },        // #9
    { x: 345, z: -85, y: 27.1 },      // #10
    { x: 390, z: -35, y: 28.1 },      // #11
    { x: 345, z: 15, y: 28.4 },       // #12
    { x: 240, z: -10, y: 29.1 },      // #13
    { x: 115, z: -45, y: 32 },        // #14
    { x: 80, z: 65, y: 41 },          // #15
    // #16, la cima: una curva tonda di raggio 28 m, che si apre in fuori e si fa quasi tutta salendo;
    // la discesa comincia solo quando il muso è già dritto, così si vede dove si va
    { x: 9, z: 146.5, y: 73 },
    { x: -4.8, z: 155, y: 79 },
    { x: -21.6, z: 154.3, y: 83 },
    { x: -34.9, z: 144.1, y: 84.5 },
    { x: -40, z: 128, y: 83.5 },
    { x: -40.2, z: 117, y: 79 },      // (la strada comincia subito a cadere: discesa costante, senza muro in mezzo)
    { x: -40, z: 45, y: 16.5 },       // #17 in fondo alla discesa
    { x: -70, z: 15, y: 8 },          // #18
    { x: -81.6, z: -1, y: 0 },        // #19
    { x: -160, z: -70, y: -0.9 },     // #20
    { x: -200, z: -75, y: 0 },        // #21
    { x: -230, z: -30, y: -1.4 },     // #22
    { x: -215, z: 60, y: -2.4 },      // #23
    { x: -175, z: 74.4, y: 0 },       // #24
    { x: -127, z: 34.2, y: 13.3 },    // #25
  ],
  // N1: al posto del rettilineo, un giro della morte alto 36 metri
  loop: { at: { x: 235, z: -120 }, R: 18, gap: 8, shift: 12, half: 5, ease: 36 },
  // le uniche sponde: a sinistra da #1 a #4, da tutti e due i lati nel cavalcavia da #25 a #1
  rails: [
    { from: { x: -80, z: -45 }, to: { x: -103.7, z: -101.5 }, side: -1 },
    { from: { x: -127, z: 34.2 }, to: { x: -80, z: -45 }, side: -1 },
    { from: { x: -127, z: 34.2 }, to: { x: -80, z: -45 }, side: 1 },
  ],
  holes: [{ at: { x: 155.4, z: -141.6 }, lat: 1.66, r: 2.5 }], // O1: il buco nero nella strada
  // SC1: si salta giù dalla salita e si atterra su un nastro largo 8 metri. Nessuno strumento, tanta mira.
  shortcut: {
    half: 4.2, paved: true, human: true, openEnds: true,
    from: { x: 84, z: 45 }, to: { x: -46, z: 38 },
    path: [{ x: 45, z: 35 }, { x: 20, z: 40, r: 60 }, { x: 0, z: 40 }],
    profile: [[0, 21.5], [0.5, 20.2], [1, 19.1]],
    ramps: [
      { t: 0.4, len: 2.5, half: 4.2, height: 1.01, vy: 3.4 }, // J4: 22 gradi, da un bordo all'altro; un saltello per l'acrobazia
      { t: 1, len: 5, half: 4.2, height: 1.62, vy: 12, minV: 33, aim: -1.78 }, // J5: 18 gradi; lancia verso la discesa anche chi arriva piano
    ],
  },
  jumps: [
    { at: { x: 56.2, z: -172.9 }, lat: 5.2, len: 5, half: 3.8, height: 2.02, aim: { x: 71.7, z: -168.8 }, human: true }, // J1: taglia la curva
    { at: { x: 144.79, z: -144.12 }, lat: -0.9, len: 5, half: 3.8, height: 2.02 }, // J2: salta il buco
    { at: { x: 208.13, z: -15.2 }, lat: 5.15, len: 5, half: 3.8, height: 2.02 },   // J3
    { at: { x: -125.33, z: -44.63 }, lat: 0.5, len: 5, half: 3.8, height: 2.02 },  // J6
  ],
  pads: [
    { at: { x: -73.35, z: -168.84 }, lat: -2 },  // B1
    { at: { x: 16.47, z: -196.95 }, lat: 2.4, wild: true }, // B2: dà la spinta proprio prima delle curve a S
    { at: { x: 177.08, z: -29.33 }, lat: -4.8 }, // B3
    { at: { x: 99.5, z: -15.1 }, lat: -0.5 },    // B4: la spinta per la scorciatoia
    { at: { x: 45.5, z: 95.7 }, lat: 0.9 },      // B5
    { at: { x: -213.5, z: -63.7 }, lat: 1.9 },   // B6
    { at: { x: -189.96, z: 74.8 }, lat: 0.2 },   // B7
    { at: { x: -107.24, z: 12.06 }, lat: -3.4 }, // B8
  ],
  enemies: [
    { kind: 'thwomp', at: { x: 265, z: -2 }, lat: -2, r: 3, triggerR: 12, interval: 60 }, // E1: si butta quando passi
    // E2: va da un bordo all'altro e si schianta ogni 3 secondi; chi c'è sotto resta piatto per un secondo e mezzo
    { kind: 'thwomp', at: { x: -230, z: 15 }, lat: 0, r: 3, triggerR: 0, interval: 0.8, rest: 1, rise: 0.6, sway: 6, swaySpeed: 1.3, effect: 'flatten', flat: 1.5 },
  ],
  boxRows: [
    { at: { x: -100.17, z: -115.05 }, lats: [-5, 0, 5], moving: true, moveAmp: 2.6 }, // IB1
    { x: 64.1, z: -169.6, y: 21.8, aerial: true },                                    // IB2: solo saltando da J1
    { at: { x: 126, z: -148.8 }, lats: [-7, -3.5, 0, 3.5, 7] },                       // IB3
    { at: { x: 27, z: 126 }, lats: [-7, -3.5, 0, 3.5, 7] },                          // IB4
    { at: { x: -156.1, z: 63.6 }, lats: [-6, -2, 2, 6] },                             // IB5
  ],
};

export const TRACKS = [EIGHT, ISLAND, PEAK, LUNGOLARGO, ROYAL, BAGNO, LUNA, LAGUNA, CENTRO, COSMO];
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
