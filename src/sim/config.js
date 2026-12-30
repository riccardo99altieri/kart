// Tutti i numeri del gioco stanno qui. Unità: metri, secondi, radianti.

export const TICK = 1 / 60;
export const LAPS = 3;
export const RACERS = 8;

export const STAT_KEYS = ['weight', 'speed', 'accel', 'drift'];
export const STAT_MAX = 10;
export const STAT_POINTS = 20;
export const STAT_CURVE = 0.25; // rendimenti decrescenti: 0 = lineare

// Effetto di ogni statistica: [valore a 0 punti, valore a 10 punti].
// Pilota e kart (roster.js) possono portarla sotto 0 o sopra 10: la curva prosegue (`ease` in stats.js).
// Tarati con `npm run balance`: rilancialo dopo ogni modifica.
export const STAT_EFFECT = {
  mass: [0.7, 1.8], // peso: chi viene sbalzato negli scontri
  offroadKeep: [0.70, 0.60], // peso: quanta velocità resta nel fuoristrada (più pesi, più rallenti)
  vmax: [31.8, 33.2], // velocità massima
  tau: [2.0, 0.9], // accelerazione: più basso = riparte prima
  chargeTime: [1.18, 0.84], // derapata: moltiplicatore del tempo di carica
  boostPower: [0.82, 1.19], // derapata: moltiplicatore del mini turbo
};

// Fuori da 0-10 il peso non tocca più la tenuta sullo sterrato: oltre 0.71 le scorciatoie converrebbero anche senza strumenti.
export const OFFROAD_RANGE = [0.6, 0.7];

export const STEER = {
  pressRate: 9.5,    // reattività immediata al tocco (1/s, esponenziale)
  reverseRate: 13.5, // cambio di lato ancora più pronto
  returnRate: 12.5,  // molla di ritorno: rilasciando torna sempre fluido a 0
  omega: 1.85,       // velocità di rotazione massima in aderenza (rad/s)
  exp: 1.2,          // leggera precisione al centro, pronto subito
  omegaSmooth: 15,   // filtro fluido della velocità angolare: elimina ogni scatto nei cambi di stato
};

export const DRIFT = {
  grip: 16,          // aderenza normale: precisa, zero effetto sapone
  gripDrift: 6.5,    // aderenza fisica in derapata: reattiva, lo slittamento spettacolare lo aggiunge la grafica
  minSpeed: 0.35,    // frazione di vmax sotto cui non si derapa
  startSteer: 0.28,  // inclinazione iniziale minima all'ingresso in derapata
  straightZone: 0.18, // fascia centrale delle ruote: rilasciando qui dentro si esce col mini turbo
  zoneRate: 0.5,     // nella fascia centrale sterza più piano per fermarsi dritti con facilità
  steerRate: 1.5,    // velocità sterzo in derapata verso l'esterno (lineare)
  steerBack: 3.0,    // velocità sterzo in derapata verso il centro (lineare)
  exp: 1.6,          // progressione in derapata: ampia all'inizio, chiude fino in fondo sterzando
  omegaMax: 2.38,    // rotazione massima in derapata (chiude anche i tornanti r = 14 m)
  slideIn: 7.5,      // ingresso morbido in derapata (1/s, esponenziale)
  slideOut: 9.0,     // rientro morbido in aderenza (1/s, esponenziale)
  speedMul: 0.975,
  chargeInBoost: 0.4, // carica più lenta mentre un boost è attivo
  thresholds: [0.7, 1.5, 2.5], // secondi per azzurro, giallo, viola
  boosts: [
    { t: 0.55, mul: 1.2 },
    { t: 1.0, mul: 1.24 },
    { t: 1.65, mul: 1.28 },
  ],
};

export const SPEED = {
  boostAccel: 42,
  overDecel: 9, // perdita di velocità quando un boost finisce
  offroadDecel: 24,
  wallLoss: 0.5,
};

// Partenza: la lancetta dei giri va da 0 a 1. Al via, più è alta e più il turbo è forte; dal rosso in su il motore si rompe.
export const START = {
  countdown: 4,       // un secondo di attesa, poi 3, 2, 1, via
  online: 5,          // in rete un secondo in più, perché il 3 lo vedano tutti
  up: 2.6, down: 2.4, // quanto in fretta la lancetta prende velocità col gas e senza (1/s²)
  rise: 0.62, fall: 0.75, // velocità massima della lancetta (1/s)
  zones: [ // giallo, verde chiaro, verde scuro
    { from: 0.32, t: 0.45, mul: 1.1 },
    { from: 0.5, t: 0.8, mul: 1.18 },
    { from: 0.68, t: 1.3, mul: 1.3 },
  ],
  red: 0.84,
  stall: 1.8, // secondi fermi col motore rotto
};

export const HIT = { spin: 1.15, immune: 1.6 };

// Urti tra kart: chi è più leggero viene sbalzato di più e perde più velocità.
export const BUMP = { push: 1.6, speedLoss: 0.5 };

export const ITEM = {
  roulette: 1.1,
  boxRespawn: 3,
  oilLife: 45,
  oilRadius: 1.6, // chi passa a meno di così dal centro della macchia va in testacoda
  // lancio in avanti: si aggiunge `speed` a quella del kart, vola per `t` secondi fino a `height` metri di campata;
  // chi l'ha lanciata ci passa sopra indenne per `safe` secondi da quando tocca terra (poi vale anche per lui)
  oilThrow: { speed: 20, t: 0.8, height: 2.6, safe: 1.5 },
  greenSpeed: 64,
  greenLife: 5,
  greenBounces: 7,
  redSpeed: 56,
  redLife: 9,
  blueSpeed: 78,
  blueHeight: 7,
  nitro: { t: 1.25, mul: 1.42 },
  // prova a tempo: niente cubi, si parte con questi scatti in mano (i tre funghi di Mario Kart)
  trialStart: { type: 'nitro', count: 3 },
  energy: { t: 7, mul: 1.2 },
  plane: { t: 5, mul: 1.6 },
  spring: { vy: 16, radius: 6.5 },
  lightning: { first: 6.5, last: 2, mul: 0.7 },
  plug: { t: 20, rate: 7 }, // candela: carica la derapata 7 volte più in fretta
  tyres: { t: 10 },
  // scudi: una bolla che dura `t` secondi e para `hits` colpi; dopo ogni colpo parato resta intoccabile `grace` secondi
  shield: { t: 30, hits: 1, grace: 0.6 },
  shield2: { t: 60, hits: 2, grace: 0.6 },
};

export const GRAVITY = 32;

/** Il drone che ripesca chi cade: secondi per agganciare il kart, per posarlo, e quanto lo tiene alto sulla strada. */
export const RESCUE = { grab: 0.45, lower: 0.7, min: 2, max: 2.8, over: 5, drop: 1.2 };

export const TRICK = {
  minSpeed: 12,
  buffer: 0.5,        // anticipo del tocco prima della cresta/rampa (s)
  cool: 0.45,         // attesa dopo l'atterraggio prima di un'altra acrobazia (s)
  hopVy: 8.5,         // spinta verticale minima sulla cresta di una salita
  slopeAdd: 4.5,      // spinta extra aggiunta alla componente verticale della salita
  maxVy: 13.0,        // tetto alla spinta verticale (controllabile anche col nitro)
  airPop: 1.0,        // guizzo extra quando si fa l'acrobazia già in volo da rampa
  airMinVy: 5.5,      // velocità verticale minima garantita in aria per chiudere la capriola
  animDur: 0.46,      // durata visiva della rotazione acrobatica (s)
  boost: { t: 0.6, mul: 1.22, safe: true }, // piccolo mini turbo all'atterraggio (funziona anche sullo sterrato della scorciatoia)
};
