// I circuiti. Vista dall'alto: x a destra, z in basso.
// Ogni vertice ha un raggio di raccordo `r` (rettilinei e archi puliti) e, se serve,
// una quota `y`: tra due vertici con quote diverse la strada sale e scende con un raccordo morbido.

export const TEST_TRACK = {
  id: 'prova',
  name: 'Circuito di prova',
  blurb: 'Il tracciato di collaudo: curvone, tornante e una scorciatoia sterrata.',
  theme: 'prato',
  roadHalf: 8,
  shoulder: 4,
  startS: 0,
  path: [
    { x: -20, z: 100, r: 1 }, // traguardo (punto in mezzo al rettilineo)
    { x: 130, z: 100, r: 40 }, // curva 1, media a sinistra
    { x: 130, z: -100, r: 14 }, // tornante...
    { x: 102, z: -100, r: 14 }, // ...a sinistra, con barriera bassa al centro
    { x: 102, z: 22, r: 24 }, // destra
    { x: 48, z: 22, r: 24 }, // S: destra
    { x: 30, z: -40, r: 24 }, // S: sinistra
    { x: -150, z: -40, r: 55 }, // curvone finale, con scorciatoia sterrata
    { x: -150, z: 100, r: 55 },
  ],
  // prato che unisce le due corsie del tornante: ci si salta sopra con le molle
  areas: [{ a: { x: 116, z: -84 }, b: { x: 116, z: -14 }, half: 5 }],
  barriers: [{ a: { x: 116, z: -82 }, b: { x: 116, z: -12 }, r: 0.6, h: 1.3 }],
  shortcut: {
    half: 5,
    path: [
      { x: -78, z: -40 },
      { x: -100, z: -10, r: 30 },
      { x: -92, z: 62, r: 30 },
      { x: -66, z: 100 },
    ],
    boxes: [0.5],
  },
  boxRows: [
    { s: 75, lats: [-5.6, -2.8, 0, 2.8, 5.6] },
    { s: 400, lats: [-5, -1.7, 1.7, 5] },
    { s: 640, lats: [-5.6, -2.8, 0, 2.8, 5.6] },
  ],
};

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
  // il prato dentro al giro di sopra: si taglia, ma rallenta
  areas: [
    { from: 700, to: 915, lat0: 12, lat1: 26 },
  ],
  barriers: [
    // pareti della galleria sotto il ponte: fermano chi passa di sotto, non chi passa sopra
    ...sides({ x: 10, z: 17.3 }, { x: -10, z: -17.3 }, 8.6, { r: 0.7, h: 5.2, y0: 0 }),
    // parapetti del ponte: fermano solo chi ci passa sopra
    ...sides({ x: -9, z: 15.6 }, { x: 9, z: -15.6 }, 8.6, { r: 0.5, h: 1.4, y0: BRIDGE_Y }),
  ],
  ramps: [
    { a: { x: -65.8, z: 101.3 }, b: { x: -62.3, z: 110.7 }, half: 3.5, vy: 7.5, height: 1.6 },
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
// Un anello lungo su un'isola: mare tutto intorno, montagne nel mezzo, erba che
// rallenta ai due lati. In cima si cade verso il mare e con un turbo si infila la
// galleria sotto terra, che riemerge più avanti sul lungo rettilineo.

export const ISLAND = {
  id: 'isola',
  name: 'Isola di Monza',
  blurb: "Un anello in mezzo al mare. Si vola giù dalla scogliera per infilare la galleria.",
  theme: 'isola',
  roadHalf: 8.5,
  shoulder: 4,
  startS: 0,
  path: [
    { x: 58, z: -150, r: 1 }, // traguardo, si risale la costa di levante
    { x: 62, z: -206, r: 24 },
    { x: 28, z: -240, r: 26 }, // costa di tramontana, si va verso ponente
    { x: -30, z: -241, r: 15 }, // A: angolo di maestrale. Tirando dritto si vola in mare
    { x: -20, z: -200, r: 26 }, // la pista rientra dentro l'isola...
    { x: 20, z: -166, r: 19 }, // ...e fa l'ansa larga che la galleria taglia
    { x: -20, z: -140, r: 28 },
    { x: -80, z: -142, r: 30 }, // si torna sulla costa di ponente
    { x: -92, z: -84, r: 44 }, // B: qui riemerge la galleria
    { x: -84, z: 6, r: 50 },
    { x: -96, z: 96, r: 46 },
    { x: -62, z: 170, r: 34 }, // tornante in fondo...
    { x: 0, z: 176, r: 34 }, // ...in fondo all'isola
    { x: 30, z: 104, r: 46 }, // risalita: sezione più larga, ma con ostacoli
    { x: 16, z: 20, r: 48 },
    { x: 34, z: -62, r: 42 },
    { x: 60, z: -108, r: 26 },
  ],
  areas: [
    // la sezione larga del ritorno
    { from: 745, to: 900, lat0: 8.5, lat1: 16, road: true },
    { from: 745, to: 900, lat0: -8.5, lat1: -15, road: true },
  ],
  barriers: [
    // gli ostacoli della sezione larga
    { a: { x: 31, z: 109 }, b: { x: 31, z: 113 }, r: 1.7, h: 1.6 },
    { a: { x: 21, z: 69 }, b: { x: 21, z: 73 }, r: 1.7, h: 1.6 },
    { a: { x: 27, z: 27 }, b: { x: 27, z: 31 }, r: 1.7, h: 1.6 },
    { a: { x: 15, z: -12 }, b: { x: 15, z: -8 }, r: 1.7, h: 1.6 },
  ],
  // il bordo aperto sul mare all'angolo di maestrale: chi ci esce vola
  // il mare davanti alla scogliera di maestrale: fasce sovrapposte per una baia pulita
  gaps: [
    { from: 120, to: 192, lat0: 13, lat1: 38 },
    { from: 124, to: 186, lat0: 32, lat1: 62 },
    { from: 130, to: 178, lat0: 52, lat1: 88 },
    { from: 134, to: 158, lat0: 9.5, lat1: 20 }, // la porta: qui il muro manca e si vola
  ],
  seaY: -11,
  shortcut: {
    jump: true, // ci si entra solo in volo: senza turbo si finisce in acqua
    paved: true, // dentro è asfaltata: il rischio è arrivarci
    half: 6,
    portalIn: 10, // piattaforma di atterraggio prima del portale nella scogliera
    path: [
      { x: -64, z: -240, y: -8.5 }, // piattaforma d'atterraggio davanti alla bocca
      { x: -84, z: -240, r: 20, y: -9 }, // imbocco dritto verso il salto, poi curva dolce
      { x: -102, z: -206, r: 38, y: -9 },
      { x: -110, z: -158, r: 50, y: -9 },
      { x: -110, z: -108, r: 28, y: 0 }, // risalita dolce in trincea aperta, lontana dalla pista
      { x: -91, z: -74 }, // B: rientro morbido a raso sul rettilineo
    ],
    roof: -6.5, // sotto questa quota la galleria è coperta
    boxes: [0.5],
  },
  boxRows: [
    { s: 70, lats: [-5.6, -2.8, 0, 2.8, 5.6] },
    { s: 480, lats: [-5, -1.7, 1.7, 5] },
    { s: 770, lats: [-11, -5.5, 0, 5.5, 11] },
  ],
};

// --- Coppa 1, pista 3: Picco di La Thuile ----------------------------------
// Circuito di montagna disegnato nell'editor (KartForge): la linea centrale è la sua
// spline, che passa per i nodi in 3D. Dal fondovalle un cannone spara i kart in vetta,
// 345 m più su; poi si scende a rotta di collo tra rocce e sterrato, passando sopra al
// tratto finale con un ponte. Tutto intorno c'è il vuoto, ma i guardrail lo tengono fuori.
//   SC1: un pezzo di guardrail del ponte è fragile: con un turbo forte lo si sfonda e si
//        cade sulla strada di sotto, saltando un bel pezzo di discesa.
//   SC2: al posto del cannone una rampa stretta tutta pannelli turbo, piena di cubi:
//        un filo più lenta del cannone, e chi sbaglia cade nel vuoto.

export const PEAK = {
  id: 'picco',
  name: 'Picco di La Thuile',
  blurb: 'Il cannone ti spara in vetta, poi giù a rotta di collo. Un turbo sfonda il guardrail del ponte.',
  theme: 'montagna',
  roadHalf: 9,
  shoulder: 3,
  spline: true, // Catmull-Rom centripeta per i nodi, come nell'editor
  start: { x: -20.1, z: 44.9 }, // SF1
  pitch: 1.35, // pendenze vere: i kart si inclinano fino a ~77°
  path: [
    { x: -65, z: 65, y: 67.5 }, // #1
    { x: 15, z: 30, y: 0 }, // #2 discesa in fondovalle, passando per il traguardo
    { x: 35, z: 70, y: 0 }, // #3 tornante: da qui parte la rampa turbo (SC2)
    { x: 65, z: 45, y: 0 }, // #4 G1, il cannone
    { x: 190, z: 20, y: 345 }, // #5 J1, l'atterraggio in vetta
    { x: 220, z: 0, y: 334 },
    { x: 210, z: -40, y: 333.5 },
    { x: 150, z: -50, y: 280 }, // #8 -> #9 asfaltato
    { x: 125, z: -15, y: 239 },
    { x: 85, z: -75, y: 220 },
    { x: 20, z: -65, y: 190 }, // rettilineo nord: rampa J2 e pannello B1
    { x: -65, z: -70, y: 144.5 },
    { x: -140, z: 25, y: 91.5 }, // il ponte passa sopra al tratto finale
    { x: -180, z: 0, y: 50 },
    { x: -130, z: -40, y: 73.5 },
  ],
  // G1 -> J1: la traiettoria del proiettile, che passa `over` metri sopra l'atterraggio
  cannon: { from: { x: 65, z: 45 }, to: { x: 190, z: 20 }, over: 12, time: 2.5 },
  // le zone di vuoto dell'editor (Z1, Z2, Z3): servono alla grafica, il vuoto vero è ovunque
  voids: [
    [{ x: -210, z: -55 }, { x: -150, z: -70 }, { x: -105, z: -60 }, { x: -80, z: -20 }, { x: -100, z: 45 }, { x: -165, z: 55 }, { x: -220, z: 25 }],
    [{ x: 45, z: 90 }, { x: 190, z: 35 }, { x: 165, z: 15 }, { x: 45, z: 45 }, { x: 40, z: 50 }],
    [{ x: -85, z: -95 }, { x: -85, z: -75 }, { x: 110, z: -75 }, { x: 110, z: -100 }],
  ],
  overpass: true, // parapetti sul ponte e pareti sotto, calcolati dalle quote
  // SC1: metri del parapetto (dal punto dove il ponte scavalca la strada) e dove si atterra
  fragile: { from: -9, to: 11, land: { x: -99, z: 7 } },
  // SC2: rampa turbo stretta, con il vuoto ai lati (band)
  shortcut: {
    paved: true,
    boost: 2.05,
    half: 4.2,
    band: 2,
    bandFrom: 0.22, // finché costeggia la pista ha i muri; poi è un nastro sospeso nel vuoto
    path: [
      { x: 45, z: 75 },
      { x: 186, z: 27, r: 24 },
      { x: 201.7, z: 16.7 }, // si rientra sulla pista oltre l'atterraggio del cannone
    ],
    // quota lungo la rampa: piatta finché è accanto alla strada, poi su fino alla vetta
    profile: [[0, -1.1], [0.13, -2], [0.5, 165], [0.86, 343.5], [0.92, 346.2], [1, 345.6]],
    boxes: [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8],
  },
  pads: [{ at: { x: -10.267, z: -68.713 }, lat: 1.31, len: 6, half: 2.25, t: 1.2 }], // B1
  jumps: [{ at: { x: 5.133, z: -65.875 }, lat: -0.89, half: 3.8, vy: 8, height: 1.6 }], // J2: si scavalca B1
  props: [{ kind: 'barrels', at: { x: -55.46, z: 66.05 }, lat: 4, r: 1.6, h: 2.2 }], // O1
  asphalt: [{ from: { x: 150, z: -50 }, to: { x: 125, z: -15 } }],
  boxRows: [
    { at: { x: 200.69, z: -46.41 }, lats: [-5, -1.7, 1.7, 5] }, // IB1
    { at: { x: 40.3, z: -69.01 }, lats: [-5, -1.7, 1.7, 5] }, // IB2
    { at: { x: 0, z: -60 }, lats: [-5, -1.7, 1.7, 5] }, // IB3, appena dopo la rampa J2
    { at: { x: -158.62, z: 21.99 }, lats: [-5, -1.7, 1.7, 5] }, // IB4
    { at: { x: -155.04, z: -30.05 }, lats: [-5, -1.7, 1.7, 5] }, // IB5
    { at: { x: -82.88, z: 44.24 }, lats: [-5.6, -2.8, 0, 2.8, 5.6] }, // IB6
  ],
};

export const TRACKS = [EIGHT, ISLAND, PEAK, TEST_TRACK];
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
