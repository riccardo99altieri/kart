// La stanza: chi c'è, con che kart, su quale circuito, e quando si parte.
// Non sa come viaggiano i messaggi: riceve dei collegamenti (`link`) già aperti, così si prova anche senza rete.
//   link = { send(oggetto o testo), sendFast(buffer), close(), onMessage(oggetto), onFast(buffer), onClose() }
import { RACERS, STAT_POINTS } from '../sim/config.js';
import { DRIVERS, KARTS } from '../sim/roster.js';
import { sanitizeBuild } from '../sim/stats.js';
import { TRACKS } from '../sim/tracks.js';
import { makeRng } from '../sim/util.js';

/** Impronta delle regole del gioco: con versioni diverse le gare non combacerebbero. La scrive vite. */
export const VERSION = typeof __NET_VERSION__ === 'string' ? __NET_VERSION__ : 'prova';

export const COLORS = ['#ff3d55', '#1fc98b', '#2f8bff', '#ffc31f', '#a03cff', '#ff7a1f', '#22d3ee', '#ff5fb0'];
export const CPU_NAMES = ['Ciliegia', 'Pistacchio', 'Zaffiro', 'Limone', 'Mirtillo', 'Mango', 'Menta', 'Lampone']; // stesso ordine dei colori
/** Bravura e passo dei piloti della CPU. */
export const LEVEL = { easy: [0.3, 0.9], normal: [0.65, 0.955], hard: [0.95, 1] };

const ABSENT = 60_000; // quanto si tiene il posto a chi cade
const LOAD_MAX = 15_000; // oltre questo tempo si parte senza chi non ha ancora caricato
const RETRY_FOR = 45_000;

export const cleanName = (raw) => String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Pilota';

/** Build casuale per un pilota della CPU: chi guida, su cosa, e 20 punti di assetto. */
export function rivalBuild(rng) {
  const b = { weight: 2, speed: 2, accel: 2, drift: 2 };
  const keys = Object.keys(b);
  for (let left = STAT_POINTS - 8; left > 0;) {
    const k = keys[Math.floor(rng() * 4)];
    if (b[k] < 10) { b[k]++; left--; }
  }
  const pick = (list) => list[Math.floor(rng() * list.length)].id;
  return { ...b, driver: pick(DRIVERS), kart: pick(KARTS) };
}

/** Griglia di una gara: umani e CPU mescolati. È tutto ciò che serve per costruire la stessa gara su ogni telefono. */
export function makeGrid({ players, settings, seed, raceId }) {
  const rng = makeRng(seed);
  const karts = players.map((p) => ({ slot: p.slot, name: p.name, build: p.build, color: COLORS[p.slot], human: true }));
  if (LEVEL[settings.cpu]) {
    const [skill, pace] = LEVEL[settings.cpu];
    for (let slot = 0; slot < RACERS; slot++) {
      if (players.some((p) => p.slot === slot)) continue;
      karts.push({
        slot, name: CPU_NAMES[slot], build: rivalBuild(rng), color: COLORS[slot], human: false,
        skill: Math.min(1, skill + (rng() - 0.5) * 0.2), pace: pace * (0.985 + rng() * 0.03),
      });
    }
  }
  for (let i = karts.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [karts[i], karts[j]] = [karts[j], karts[i]];
  }
  return { raceId, seed, track: settings.track, karts };
}

const validTrack = (id) => (TRACKS.some((t) => t.id === id) ? id : TRACKS[0].id);

/**
 * La stanza di chi ospita. `on.change()`: è cambiato qualcosa da ridisegnare;
 * `on.start(griglia)`: costruisci la gara e poi chiama `attach(net)`; `on.notice(testo)`: avviso per chi guarda.
 */
export class HostRoom {
  constructor({ code, me, settings, on }) {
    Object.assign(this, { code, on, settings: { cpu: 'normal', ...settings }, phase: 'lobby', raceId: 0, grid: null, net: null, missing: [], host: true, slot: 0, closed: false });
    this.players = [{ slot: 0, pid: me.pid, name: cleanName(me.name), build: sanitizeBuild(me.build), host: true, link: null, away: false, ready: true }];
  }

  get state() {
    const { code, settings, phase } = this;
    return { code, phase, ...settings, players: this.players.map(({ slot, name, host, away }) => ({ slot, name, host, away })) };
  }

  changed() {
    this.broadcast({ t: 'lobby', ...this.state });
    this.on.change();
  }

  broadcast(msg) {
    const text = JSON.stringify(msg);
    for (const p of this.players) p.link?.send(text);
  }

  set(settings) {
    Object.assign(this.settings, settings);
    this.changed();
  }

  profile({ name, build }) {
    Object.assign(this.players[0], { name: cleanName(name), build: sanitizeBuild(build) });
    this.changed();
  }

  addLink(link) {
    if (this.closed) return link.close();
    link.onMessage = (m) => this.receive(link, m);
    link.onFast = (buf) => { const p = this.playerOf(link); if (p) this.net?.onInput(p.slot, buf); };
    link.onClose = () => this.lost(link);
  }

  playerOf(link) {
    return this.players.find((p) => p.link === link);
  }

  receive(link, m) {
    if (m.t === 'hello') return this.hello(link, m);
    const p = this.playerOf(link);
    if (!p) return;
    if (m.t === 'profile') {
      Object.assign(p, { name: cleanName(m.name), build: sanitizeBuild(m.build) });
      this.changed();
    } else if (m.t === 'ready' && m.r === this.raceId && this.phase === 'race') {
      p.ready = true;
      this.net?.seat(p.slot, link);
      if (this.net?.running) link.send({ t: 'go', r: this.raceId });
      else this.tryGo();
    } else if (m.t === 'bye') this.remove(p);
  }

  hello(link, m) {
    const deny = (why) => { link.send({ t: 'deny', why }); setTimeout(() => link.close(), 500); };
    if (m.v !== VERSION) return deny('version');
    const pid = String(m.pid ?? '');
    let p = pid && this.players.find((x) => x.pid === pid && !x.host);
    if (p) {
      // già visto: era caduto e torna al suo posto
      const old = p.link;
      p.link = null;
      if (old && old !== link) old.close();
      clearTimeout(p.timer);
    } else {
      const slot = COLORS.findIndex((_, i) => !this.players.some((x) => x.slot === i));
      if (slot < 0) return deny('full');
      p = { slot, pid, host: false };
      this.players.push(p);
      this.on.notice(`${cleanName(m.name)} è entrato nella stanza`);
    }
    Object.assign(p, { link, name: cleanName(m.name), build: sanitizeBuild(m.build), away: false, ready: false });
    link.send({ t: 'welcome', slot: p.slot });
    this.changed();
    // torna a gara in corso: riprende il suo kart
    if (this.phase === 'race' && this.grid.karts.some((k) => k.human && k.slot === p.slot)) link.send({ t: 'start', grid: this.grid });
  }

  lost(link) {
    const p = this.playerOf(link);
    if (!p) return;
    p.link = null;
    p.away = true;
    this.net?.seats.delete(p.slot);
    p.timer = setTimeout(() => this.remove(p), ABSENT);
    this.changed();
    this.tryGo();
  }

  remove(p) {
    if (!this.players.includes(p) || this.closed) return;
    clearTimeout(p.timer);
    this.players = this.players.filter((x) => x !== p);
    this.net?.seats.delete(p.slot);
    const { link } = p;
    p.link = null;
    link?.close();
    this.on.notice(`${p.name} è uscito`);
    this.changed();
    this.tryGo();
  }

  start() {
    this.net = null;
    this.missing = [];
    this.raceId = (this.raceId + 1) & 255;
    this.phase = 'race';
    const players = this.players.filter((p) => !p.away);
    for (const p of players) p.ready = p.host;
    this.settings.track = validTrack(this.settings.track);
    this.grid = makeGrid({ players, settings: this.settings, seed: (Math.random() * 2 ** 31) | 0, raceId: this.raceId });
    this.changed();
    this.broadcast({ t: 'start', grid: this.grid });
    clearTimeout(this.goTimer);
    this.goTimer = setTimeout(() => this.tryGo(true), LOAD_MAX);
    this.on.start(this.grid);
  }

  /** La gara di chi ospita è costruita: si aspetta che abbiano caricato anche gli altri. */
  attach(net) {
    this.net = net;
    for (const p of this.players) if (p.link && p.ready) net.seat(p.slot, p.link);
    this.tryGo();
  }

  tryGo(late = false) {
    const { net } = this;
    if (this.phase !== 'race' || !net || net.running) return;
    this.missing = this.players.filter((p) => p.link && !p.ready && this.grid.karts.some((k) => k.slot === p.slot && k.human)).map((p) => p.name);
    if (this.missing.length && !late) return this.broadcast({ t: 'wait', names: this.missing }); // chi è già in griglia sa chi si aspetta
    clearTimeout(this.goTimer);
    net.running = true;
    for (const p of this.players) if (p.ready) p.link?.send({ t: 'go', r: this.raceId });
  }

  /** Amici ancora in corsa. */
  get racing() {
    return this.net ? this.net.race.karts.filter((k) => k.human && !k.finish && this.net.seats.has(k.slot)).map((k) => k.name) : [];
  }

  /** Fine gara: tutti di nuovo nella stanza. */
  lobby() {
    this.net = null;
    this.phase = 'lobby';
    clearTimeout(this.goTimer);
    this.changed();
  }

  close() {
    if (this.closed) return;
    this.broadcast({ t: 'bye' });
    this.closed = true;
    clearTimeout(this.goTimer);
    for (const p of this.players) {
      clearTimeout(p.timer);
      const { link } = p;
      p.link = null;
      if (link) setTimeout(() => link.close(), 300); // il saluto deve fare in tempo a partire
    }
  }
}

export const REASONS = {
  version: 'Avete versioni diverse del gioco: ricaricate la pagina tutti e due',
  full: 'La stanza è piena',
  host: "Chi ospitava ha chiuso la stanza",
  missing: 'Non trovo questa stanza: controlla il codice',
  lost: 'Connessione persa',
  network: 'Non riesco a collegarmi: controlla la rete e riprova',
  blocked: 'La stanza c\'è, ma le vostre reti non si collegano: provate sullo stesso Wi-Fi',
};

/**
 * La stanza vista da un amico. `connect(code)` apre un collegamento o fallisce con `{ kind }`.
 * Se il collegamento cade si riprova da soli per un po'. `on.status(testo)`: cosa sta succedendo;
 * `on.start(griglia)`: costruisci la gara e chiama `attach(net)`; `on.end(motivo)`: si torna fuori.
 */
export class GuestRoom {
  constructor({ code, me, connect, on, retryFor = RETRY_FOR, retryEvery = 2500 }) {
    Object.assign(this, { code, me, connect, on, retryFor, retryEvery, missing: [], host: false, slot: -1, state: null, link: null, net: null, raceId: -1, closed: false });
  }

  async join() {
    const until = Date.now() + this.retryFor;
    let why = 'network';
    while (!this.closed) {
      try {
        const link = await this.connect(this.code);
        if (this.closed) return link.close();
        this.link = link;
        link.onMessage = (m) => { if (this.link === link) this.receive(m); };
        link.onFast = (buf) => { if (this.link === link) this.net?.onFast(buf); };
        link.onClose = () => this.lost(link);
        link.send({ t: 'hello', v: VERSION, ...this.me });
        return;
      } catch (err) {
        why = REASONS[err?.kind] ? err.kind : 'network';
        if (!REASONS[err?.kind]) console.error(err);
        if (this.closed) return;
        if (Date.now() > until) return this.end(why);
        // chi ospita può essere un attimo fuori dal gioco, per esempio a mandare l'invito
        this.on.status(why === 'missing' ? 'La stanza non risponde: riprovo…' : 'Collegamento difficile: riprovo…');
        await new Promise((r) => setTimeout(r, this.retryEvery));
      }
    }
  }

  receive(m) {
    if (m.t === 'welcome') this.slot = m.slot;
    else if (m.t === 'lobby') {
      const was = this.state?.phase;
      this.state = m;
      this.on.status('');
      if (m.phase === 'lobby') {
        this.net = null;
        if (was === 'race') this.on.lobby?.();
      }
      this.on.change();
    } else if (m.t === 'start') {
      // tornati dopo una caduta con la gara ancora montata: si riparte con una gara nuova di zecca, la fotografia fa il resto
      this.net = null;
      this.missing = [];
      this.raceId = m.grid.raceId;
      this.on.start(m.grid);
    } else if (m.t === 'go') { if (this.net?.raceId === m.r) this.net.running = true; }
    else if (m.t === 'wait') this.missing = Array.isArray(m.names) ? m.names.slice(0, RACERS).map(cleanName) : [];
    else if (m.t === 'ev') this.net?.onEvents(m.r, m.e);
    else if (m.t === 'deny') this.end(m.why);
    else if (m.t === 'bye') this.end('host');
  }

  attach(net) {
    this.net = net;
    this.link?.send({ t: 'ready', r: this.raceId });
  }

  profile({ name, build }) {
    Object.assign(this.me, { name, build });
    this.link?.send({ t: 'profile', name, build });
  }

  lost(link) {
    if (this.link !== link || this.closed) return;
    this.link = null;
    this.on.status('Connessione persa: mi ricollego…');
    this.join();
  }

  end(why) {
    if (this.closed) return;
    this.close();
    this.on.end(REASONS[why] ?? REASONS.lost);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    const { link } = this;
    this.link = null;
    link?.send({ t: 'bye' });
    if (link) setTimeout(() => link.close(), 300);
  }
}
