// Il Gran premio: quali circuiti, quanti punti, medaglie e stelle. Solo regole, niente grafica né pagina.
// Sta fuori da src/sim apposta: là dentro ogni modifica cambia l'impronta con cui il Multiplayer riconosce la versione.

export const CUPS = [
  {
    id: 'gita', name: 'Fuori Porta', cup: 'Coppa Gelato',
    blurb: 'Campagna, mare e montagna: tre gite in un giorno solo.',
    tracks: ['otto', 'laguna', 'picco'],
  },
  {
    id: 'sogni', name: "Sogni d'Oro", cup: 'Coppa della Buonanotte',
    blurb: "Un salto in bagno, poi si vola tra le luci e le stelle.",
    tracks: ['bagno', 'luna', 'lungolargo'],
  },
  {
    id: 'corona', name: 'Corona Ferrea', cup: 'Coppa Reale',
    blurb: "Dall'autodromo al castello: chi vince si prende la corona.",
    tracks: ['isola', 'centro', 'reale'],
  },
];
export const cupById = (id) => CUPS.find((c) => c.id === id) ?? CUPS[0];

export const LEVELS = { easy: 'Facile', normal: 'Normale', hard: 'Difficile' };
/** Punti dal primo all'ottavo posto. */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const MEDALS = [null, 'oro', 'argento', 'bronzo'];
/**
 * Una stella: tre vittorie su tre. Due e tre stelle: anche con almeno tanti secondi sul secondo, in ognuna.
 * Tarate sulle gare simulate: più gli avversari vanno forte, meno distacco si riesce a fare.
 */
export const STAR_GAPS = { easy: [5, 10], normal: [3, 6], hard: [2, 4] };

/** Al centesimo, come si legge in classifica: 3.00 scritto deve valere 3.00. */
const cents = (t) => Math.round(t * 100) / 100;

/** Quante stelle vale un distacco (o il peggiore di più distacchi); null = gara non vinta. */
export function starsFor(gaps, level) {
  if (!gaps.length || gaps.some((g) => g === null)) return 0;
  const worst = cents(Math.min(...gaps));
  return 1 + STAR_GAPS[level].filter((s) => worst >= s).length;
}

/** Il risultato migliore tra due: conta prima la medaglia, poi le stelle. `medal`: 1 oro, 2 argento, 3 bronzo, 0 niente. */
export function better(a, b) {
  const v = (r) => (r?.medal ? (4 - r.medal) * 10 + r.stars : 0);
  return v(b) > v(a) ? b : a;
}

/**
 * L'ordine d'arrivo completo: [{ id, time }], dal primo all'ultimo. Chi non è ancora arrivato prende
 * il tempo che farebbe andando avanti col passo tenuto finora.
 */
export function finishOrder(race) {
  const goal = race.laps * race.track.length;
  return race.karts
    .map((k) => ({ id: k.id, time: k.finish || race.time + Math.max(0.01, goal - k.prog) / Math.max(8, k.prog / Math.max(1, race.time)) }))
    .sort((a, b) => a.time - b.time);
}

export class GrandPrix {
  /** `racers`: chi corre, sempre gli stessi per tutte le gare; uno ha `isPlayer`. L'ordine è la griglia della prima gara. */
  constructor(cup, level, racers) {
    this.cup = cup;
    this.level = level;
    this.racers = racers.map((r) => ({ ...r, points: 0, places: [] }));
    this.me = this.racers.find((r) => r.isPlayer);
    this.grid = [...this.racers]; // poi si parte nell'ordine della classifica generale
    this.round = 0;
    this.gaps = []; // per ogni gara: secondi sul secondo, o null se non è stata vinta
  }

  get track() { return this.cup.tracks[this.round]; }
  get rounds() { return this.cup.tracks.length; }
  /** La gara in corso è l'ultima? */
  get last() { return this.round === this.rounds - 1; }

  /** A pari punti vale chi ha i piazzamenti migliori, poi chi è arrivato davanti nell'ultima gara. */
  get standings() {
    const best = (r) => [...r.places].sort((a, b) => a - b);
    return [...this.racers].sort((a, b) => {
      if (a.points !== b.points) return b.points - a.points;
      const p = best(a), q = best(b);
      for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] - q[i];
      return (a.places.at(-1) ?? 0) - (b.places.at(-1) ?? 0);
    });
  }

  /** Assegna i punti. `order`: [{ racer, time }] dal primo all'ultimo. Restituisce le righe della classifica. */
  score(order) {
    const rows = order.map(({ racer, time }, i) => {
      const before = racer.points;
      racer.points += POINTS[i] ?? 0;
      racer.places.push(i + 1);
      return { racer, time, gap: i ? cents(time) - cents(order[0].time) : 0, place: i + 1, won: racer.points - before, before, after: racer.points };
    });
    this.gaps.push(rows[0].racer === this.me ? rows[1].gap : null);
    const table = this.standings;
    for (const r of rows) r.rank = table.indexOf(r.racer) + 1;
    return rows;
  }

  next() {
    this.grid = this.standings;
    this.round++;
  }

  /** A fine torneo: il posto finale, la medaglia (0 se fuori dal podio) e le stelle. */
  get result() {
    const place = this.standings.indexOf(this.me) + 1;
    return { place, medal: place <= 3 ? place : 0, stars: place === 1 ? starsFor(this.gaps, this.level) : 0 };
  }
}
