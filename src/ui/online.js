// Schermata del Multiplayer: crea o raggiungi una stanza, poi la stanza stessa con gli amici dentro.
import { TRACKS } from '../sim/tracks.js';
import { cleanName, COLORS, GuestRoom, HostRoom, REASONS } from '../net/room.js';
import { toast } from './garage.js';
import { store } from './store.js';
import { trackIcon } from './trackIcon.js';

const $ = (s) => document.querySelector(s);
const CPU_LABEL = { none: 'Senza CPU', easy: 'CPU facile', normal: 'CPU normale', hard: 'CPU difficile' };

/** Identità di questa scheda: se cade la linea si ritrova il proprio posto, anche dopo aver ricaricato la pagina. */
function myId() {
  let id = null;
  try { id = sessionStorage.getItem('kart.pid'); } catch { /* memoria bloccata */ }
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('');
    try { sessionStorage.setItem('kart.pid', id); } catch { /* pazienza */ }
  }
  return id;
}

/** Codice nel link d'invito (…/#stanza=ABCDE), poi tolto dall'indirizzo. */
export function takeInvite() {
  const m = /^#stanza=([a-z]{5})$/i.exec(location.hash);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return m[1].toUpperCase();
}

export class Online {
  /** `getBuild()`: il kart scelto; `onStart(griglia)`: si corre; `onLobby()`: si torna alla stanza; `onLeave()`: stanza chiusa; `onColor(colore)`: il proprio colore nella stanza. */
  constructor({ getBuild, onStart, onLobby, onLeave, onColor }) {
    Object.assign(this, { getBuild, onStart, onLobby, onLeave, onColor, color: COLORS[0], room: null, line: null, busy: false });
    $('#nick').value = store.name;
    $('#nick').addEventListener('change', () => { store.name = $('#nick').value.trim().slice(0, 12); });
    $('#create').addEventListener('click', () => this.create());
    $('#join-form').addEventListener('submit', (e) => { e.preventDefault(); this.join($('#code').value); });
    $('#code').addEventListener('input', () => { $('#code').value = $('#code').value.toUpperCase().replace(/[^A-Z]/g, ''); });
    $('#cancel').addEventListener('click', () => this.leave());
    $('#invite').addEventListener('click', () => this.invite());
    $('#go-online').addEventListener('click', () => { if (this.room?.host) this.room.start(); });
    for (const b of document.querySelectorAll('[data-track-step]')) b.addEventListener('click', () => this.stepTrack(Number(b.dataset.trackStep)));
    for (const b of document.querySelectorAll('#cpu button')) {
      b.addEventListener('click', () => { store.cpu = b.value; this.room?.set({ cpu: b.value }); });
    }
    document.addEventListener('visibilitychange', () => this.stayAwake());
    this.paint();
  }

  me() {
    return { pid: myId(), name: cleanName($('#nick').value), build: this.getBuild() };
  }

  async create() {
    if (this.busy || this.room) return;
    const ticket = this.begin('Apro la stanza…');
    let line;
    try {
      const { openRoom } = await import('../net/peer.js');
      line = await openRoom((link) => this.room?.addLink(link));
    } catch (err) {
      if (ticket === this.ticket) this.fail(REASONS[err?.kind] ?? REASONS.network);
      return;
    }
    if (ticket !== this.ticket) return line.close();
    this.line = line;
    this.busy = false;
    this.status('');
    this.room = new HostRoom({
      code: line.code, me: this.me(), settings: { track: store.track, cpu: store.cpu },
      on: { change: () => this.paint(), start: this.onStart, notice: (text) => toast(text) },
    });
    this.paint();
    this.stayAwake();
  }

  async join(raw) {
    if (this.busy || this.room) return;
    const code = String(raw).toUpperCase().replace(/[^A-Z]/g, '');
    if (code.length !== 5) return this.status('Il codice è di cinque lettere');
    $('#code').value = code;
    $('#code').blur();
    const ticket = this.begin('Cerco la stanza…');
    let line;
    try {
      const { createJoiner } = await import('../net/peer.js');
      line = createJoiner();
    } catch {
      if (ticket === this.ticket) this.fail(REASONS.network);
      return;
    }
    if (ticket !== this.ticket) return line.close();
    this.line = line;
    this.room = new GuestRoom({
      code, me: this.me(), connect: (c) => line.connect(c),
      on: {
        change: () => { this.busy = false; this.paint(); },
        status: (text) => { this.status(text); if (text && this.room?.state) toast(text); },
        start: this.onStart,
        lobby: this.onLobby,
        end: (why) => { this.leave(); this.status(why); toast(why); this.onLeave(); },
      },
    });
    this.room.join();
    this.stayAwake();
  }

  begin(text) {
    store.name = $('#nick').value.trim().slice(0, 12);
    this.busy = true;
    this.status(text);
    this.paint();
    return (this.ticket = {});
  }

  fail(text) {
    this.busy = false;
    this.status(text);
    this.paint();
  }

  leave() {
    const { room, line } = this;
    this.ticket = this.room = this.line = null;
    this.busy = false;
    room?.close();
    if (line) setTimeout(() => line.close(), 600); // prima parte il saluto agli altri
    this.status('');
    this.paint();
    this.stayAwake();
  }

  /** Nome o kart cambiati: gli altri lo vedono subito. */
  refresh() {
    this.room?.profile(this.me());
    this.paint();
  }

  stepTrack(d) {
    if (!this.room?.host) return;
    const i = TRACKS.findIndex((t) => t.id === this.room.settings.track);
    const { id } = TRACKS[(i + d + TRACKS.length) % TRACKS.length];
    store.track = id;
    this.room.set({ track: id });
  }

  async invite() {
    const { code } = this.room.state;
    const url = `${location.origin}${location.pathname}#stanza=${code}`;
    const text = `Corriamo insieme a Kart! Codice della stanza: ${code}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: 'Kart', text, url });
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast('Invito copiato: incollalo in chat');
    } catch (err) {
      if (err?.name !== 'AbortError') toast(`Detta il codice: ${code}`);
    }
  }

  /** Nella stanza lo schermo non si spegne: il telefono addormentato farebbe cadere tutti. */
  async stayAwake() {
    if (!this.room) {
      this.lock?.release().catch(() => {});
      this.lock = null;
    } else if (!document.hidden && (!this.lock || this.lock.released)) {
      this.lock = await navigator.wakeLock?.request('screen').catch(() => null);
    }
  }

  status(text) {
    $('#net-status').textContent = text;
  }

  paint() {
    const state = this.room?.state;
    const color = COLORS[state ? this.room.slot : 0] ?? COLORS[0];
    if (color !== this.color) this.onColor((this.color = color));
    $('#online').dataset.view = state ? 'lobby' : this.busy ? 'busy' : 'join';
    if (!state) return;
    const { host } = this.room;
    const mine = this.room.slot;
    $('#online').classList.toggle('hosting', host);
    $('#room-code').textContent = state.code;
    $('#players').replaceChildren(...COLORS.map((color, slot) => {
      const li = document.createElement('li');
      const p = state.players.find((x) => x.slot === slot);
      li.style.setProperty('--c', color);
      li.className = !p ? 'free' : p.away ? 'away' : slot === mine ? 'me' : '';
      const name = document.createElement('span');
      name.textContent = p?.name ?? 'Libero';
      li.append(document.createElement('i'), name);
      const tag = !p ? '' : p.away ? 'assente' : p.host ? 'ospita' : slot === mine ? 'tu' : '';
      if (tag) li.append(Object.assign(document.createElement('em'), { textContent: tag }));
      return li;
    }));
    const track = TRACKS.find((t) => t.id === state.track) ?? TRACKS[0];
    $('#room-track-icon').innerHTML = trackIcon(track);
    $('#room-track-name').textContent = track.name;
    $('#room-cpu').textContent = CPU_LABEL[state.cpu] ?? '';
    for (const b of document.querySelectorAll('#cpu button')) b.setAttribute('aria-pressed', b.value === state.cpu);
    const here = state.players.filter((p) => !p.away).length;
    const alone = here < 2;
    $('#go-online').disabled = alone;
    $('#room-hint').textContent = host
      ? (alone ? 'Manda il codice agli amici: appena entra qualcuno si può partire' : `${here} piloti pronti`)
      : state.phase === 'race' ? 'Gara in corso: entri alla prossima' : 'Si parte quando lo decide chi ospita';
  }
}
