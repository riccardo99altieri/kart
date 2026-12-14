// Tutti i numeri del gioco stanno qui. Unità: metri, secondi, radianti.

export const TICK = 1 / 60;
export const LAPS = 3;
export const RACERS = 8;

export const STAT_KEYS = ['weight', 'speed', 'accel', 'drift'];
export const STAT_MAX = 10;
export const STAT_POINTS = 20;
export const STAT_CURVE = 0.25; // rendimenti decrescenti: 0 = lineare

// Effetto di ogni statistica: [valore a 0 punti, valore a 10 punti].
// Tarati con `npm run balance`: rilancialo dopo ogni modifica.
export const STAT_EFFECT = {
  mass: [0.7, 1.8], // peso: chi viene sbalzato negli scontri
  offroadKeep: [0.70, 0.60], // peso: quanta velocità resta nel fuoristrada (più pesi, più rallenti)
  vmax: [31.8, 33.2], // velocità massima
  tau: [2.0, 0.9], // accelerazione: più basso = riparte prima
  chargeTime: [1.18, 0.84], // derapata: moltiplicatore del tempo di carica
  boostPower: [0.82, 1.19], // derapata: moltiplicatore del mini turbo
};

export const STEER = {
  rate: 1.75, // quanto in fretta girano le ruote (corsa completa = 1)
  rateBack: 2.7, // tornando verso il centro si va più svelti
  straightZone: 0.12, // rilasciando qui dentro le ruote si raddrizzano
  driftZone: 0.18, // lo stesso in derapata, più generoso
  zoneRate: 0.5, // vicino al centro lo sterzo rallenta: aiuta a fermarsi dritti
  rateReturn: 2.6, // rilasciando senza derapare le ruote tornano dritte da sole
  driftOn: 0.74, // oltre questa inclinazione parte la derapata
  slideFrom: 0.52, // da qui il kart comincia a scivolare: sotto, curva sempre in aderenza
  omega: 1.95, // velocità di rotazione a sterzo pieno
  exp: 1.15, // progressività dello sterzo
};

export const DRIFT = {
  grip: 12, // aderenza normale
  gripDrift: 3.4, // aderenza in derapata: il kart scivola e si mette di traverso
  minSpeed: 0.35, // frazione di vmax sotto cui non si derapa
  speedMul: 0.975,
  turnMul: 0.78, // in derapata la curva si allarga: il kart slitta invece di girare sul posto
  slideRate: 1.8, // il passaggio aderenza <-> derapata avanza a velocita' costante (quota al secondo)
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

export const HIT = { spin: 1.15, immune: 1.6 };

// Urti tra kart: chi è più leggero viene sbalzato di più e perde più velocità.
export const BUMP = { push: 1.6, speedLoss: 0.5 };

export const ITEM = {
  roulette: 1.1,
  boxRespawn: 3,
  oilLife: 45,
  greenSpeed: 64,
  greenLife: 5,
  greenBounces: 7,
  redSpeed: 56,
  redLife: 9,
  blueSpeed: 78,
  blueHeight: 7,
  nitro: { t: 1.25, mul: 1.42 },
  energy: { t: 7, mul: 1.2 },
  plane: { t: 5, mul: 1.6 },
  spring: { vy: 16, radius: 6.5 },
  lightning: { first: 6.5, last: 2, mul: 0.7 },
  plug: { t: 20, rate: 7 }, // candela: carica la derapata 7 volte più in fretta
  tyres: { t: 10 },
};

export const GRAVITY = 32;
