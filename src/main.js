import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';
import { RACERS, TICK } from './sim/config.js';
import { createAi } from './sim/ai.js';
import { createKart } from './sim/kart.js';
import { createRace, stepRace } from './sim/race.js';
import { buildTrack } from './sim/track.js';
import { sanitizeBuild } from './sim/stats.js';
import { trackById } from './sim/tracks.js';
import { makeRng } from './sim/util.js';
import { applyInput, GuestNet, HostNet } from './net/netplay.js';
import { cleanName, COLORS, LEVEL, rivalBuild } from './net/room.js';
import { loadKartModel } from './render/kartModel.js';
import { GarageView, RaceView, Stage } from './render/stage.js';
import { Garage, toast } from './ui/garage.js';
import { GamepadControls } from './ui/gamepad.js';
import { formatTime, Hud } from './ui/hud.js';
import { UI } from './ui/icons.js';
import { bindItemButton, Input } from './ui/input.js';
import { canThrowBack } from './sim/items.js';
import { setupInstall } from './ui/install.js';
import { Online, takeInvite } from './ui/online.js';
import { store } from './ui/store.js';

const $ = (s) => document.querySelector(s);
const MY_COLOR = COLORS[0];
const RIVALS = [
  ['Pistacchio', '#1fc98b'], ['Zaffiro', '#2f8bff'], ['Limone', '#ffc31f'], ['Mirtillo', '#a03cff'],
  ['Mango', '#ff7a1f'], ['Menta', '#22d3ee'], ['Lampone', '#ff5fb0'],
];

const stage = new Stage($('#view'));
// i circuiti si costruiscono alla prima gara e restano pronti per le successive
const built = new Map();
const trackFor = (id) => {
  if (!built.has(id)) built.set(id, buildTrack(trackById(id)));
  return built.get(id);
};
const input = new Input($('#pad'), {
  onItem: () => fire(false),
  onItemBack: () => fire(true),
  onTrick: doTrick,
  onPause: () => pause(!game?.paused),
  zones: { turnL: $('#arrow-l'), driftL: $('#drift-l'), turnR: $('#arrow-r'), driftR: $('#drift-r') },
});
let game = null; // gara in corso, null = home o garage
const pad = new GamepadControls({
  input,
  racing: () => !!game && !game.paused && !game.over,
  onItem: fire,
  onTrick: doTrick,
  onPause: () => pause(true),
  onConnect: () => toast('Controller collegato'),
  onLost: () => {
    toast('Controller scollegato');
    if (game && !game.net) pause(true); // in rete la gara non si ferma: si può continuare con le dita
  },
});
let showroom = null;
let mode = 'race'; // 'race' = partita veloce, 'time' = prova a tempo, 'online' = stanza con gli amici: lo sceglie la home, lo seguono garage e gara

for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = UI[el.dataset.icon];
for (const [id, icon] of [
  ['#arrow-l .arrow-icon', UI.left],
  ['#arrow-r .arrow-icon', UI.right],
  ['#drift-l .arrow-icon', UI.driftLeft],
  ['#drift-r .arrow-icon', UI.driftRight],
  ['#trick-icon', UI.trick],
  ['#pause', UI.pause],
  ['#turn-icon', UI.rotate],
]) $(id).innerHTML = icon;

// nel Multiplayer il garage serve solo a scegliere il kart: il suo pulsante riporta alla stanza
const garage = new Garage({
  onChange: (b) => showroom?.setBuild(b),
  onStart: () => (mode === 'online' ? openOnline() : startRace()),
  onStep: (step) => {
    showroom?.focus(step === 'driver');
    $('#back').textContent = step !== 'driver' ? '‹ Indietro' : mode === 'online' ? '‹ Stanza' : '‹ Menu';
  },
  portraits: () => portraitsOf(online.color),
  isOnline: () => mode === 'online',
  isTime: () => mode === 'time',
});
const online = new Online({ getBuild: () => garage.build, onStart: startOnline, onLobby: () => { if (game) openOnline(); }, onLeave: openOnline, onColor: repaintKart });

function show(name) {
  document.body.dataset.screen = name;
}

/** Le foto delle schede si scattano una volta per colore. */
const portraits = new Map();
function portraitsOf(color) {
  if (!portraits.has(color)) portraits.set(color, showroom.portraits());
  return portraits.get(color);
}

/** Il kart sulla pedana è lo stesso per home e garage: si cambia solo schermata. */
function openScreen(name) {
  endRace();
  showroom ??= new GarageView(stage, garage.build, online.color);
  document.body.dataset.mode = mode;
  showroom.focus(false);
  $('#garage-title').textContent = { time: 'Prova a tempo', online: 'Il mio kart' }[mode] ?? 'Garage';
  $('#setup-next').textContent = mode === 'online' ? 'Fatto' : 'Avanti';
  $('#start').textContent = 'Corri';
  show(name);
}
function openHome() {
  online.leave();
  openScreen('home');
}
function openOnline() {
  mode = 'online';
  openScreen('online');
  online.refresh();
}
/** Nella stanza ognuno ha il suo colore: il kart sulla pedana si vede già com'è in gara. */
function repaintKart(color) {
  if (!showroom) return;
  const { angle, wantClose } = showroom;
  showroom.dispose();
  showroom = new GarageView(stage, garage.build, color);
  showroom.angle = angle;
  showroom.focus(wantClose);
  if (document.body.dataset.screen === 'garage') garage.goTo(garage.step); // anche le schede cambiano colore
}
/** `step`: da quale scelta si parte. Ogni ingresso nel garage azzera i punti dell'assetto. */
function openGarage(step = 'driver') {
  garage.resetPoints();
  openScreen('garage');
  garage.goTo(step);
}

// il Gran premio non è ancora pronto: avvisa che arriverà
const MODES = {
  quick: () => { mode = 'race'; openGarage(); },
  gp: () => soon('Gran premio'),
  online: openOnline,
  time: () => { mode = 'time'; openGarage(); },
};
function soon(name) {
  toast(`${name}: disponibile a breve`);
}

function startRace() {
  goFullscreen();
  showroom?.dispose();
  showroom = null;
  endRace();

  const seed = (Math.random() * 2 ** 31) | 0;
  const rng = makeRng(seed);
  const [skill, pace] = LEVEL[store.level];
  const trial = mode === 'time';
  // prova a tempo: sei solo in pista, senza cubi strumento e con tre scatti in mano
  const karts = trial ? [] : RIVALS.slice(0, RACERS - 1).map(([name, color]) => {
    const k = createKart(0, rivalBuild(rng), { name, color, ai: createAi(rng, Math.min(1, skill + (rng() - 0.5) * 0.2)) });
    k.p.vmax *= pace * (0.985 + rng() * 0.03);
    return k;
  }).sort(() => rng() - 0.5);
  const me = createKart(0, garage.build, { name: 'Tu', color: MY_COLOR, isPlayer: true });
  karts.splice(trial ? 0 : 5, 0, me);

  const race = createRace({ track: trackFor(store.track), karts, seed, trial });
  beginRace({ race, me, trial, best: trial ? store.bestTime(store.track) : null });
}

/** Gara con gli amici: la griglia arriva da chi ospita ed è uguale per tutti. */
function startOnline(grid) {
  goFullscreen();
  showroom?.dispose();
  showroom = null;
  endRace();
  if ($('#name-dialog').open) $('#name-dialog').close();

  const { room } = online;
  const rng = makeRng(grid.seed);
  const karts = grid.karts.map((g) => {
    const k = createKart(0, sanitizeBuild(g.build), { name: cleanName(g.name), color: COLORS[g.slot], slot: g.slot, human: g.human, isPlayer: g.slot === room.slot });
    if (!g.human) {
      k.p.vmax *= g.pace;
      if (room.host) k.ai = createAi(rng, g.skill);
    }
    return k;
  });
  const me = karts.find((k) => k.isPlayer);
  const race = createRace({ track: trackFor(grid.track), karts, seed: grid.seed });
  const net = room.host ? new HostNet(race, me, grid.raceId) : new GuestNet(race, me, grid.raceId, { sendFast: (buf) => room.link?.sendFast(buf) });
  document.body.dataset.role = room.host ? 'host' : 'guest';
  beginRace({ race, me, net });
  game.hud.hint('Aspetto gli altri piloti…', 60);
  if (room.host) keepRunning(true);
  // prima si disegna un fotogramma: così il circuito è davvero pronto quando si dà il via
  setTimeout(() => { if (game?.net === net) room.attach(net); }, 100);
}

function beginRace({ race, me, trial = false, best = null, net = null }) {
  game = {
    race, me, trial, net, view: new RaceView(stage, race, me), hud: new Hud(race, me, { tutorial: !store.taught && !net, best }),
    acc: 0, paused: false, over: false, listT: 0, result: null, item: 0, trick: false, waiting: !!net, stalled: 0,
  };
  input.reset();
  input.enabled = true;
  show('race');
  $('#results').classList.remove('on');
  $('#paused').classList.remove('on');
}

function endRace() {
  if (!game) return;
  game.view.dispose();
  if (game.net && online.room?.net === game.net) online.room.net = null; // chi è già uscito dalla gara non la segue più
  game = null;
  input.enabled = false;
  keepRunning(false);
}

function pause(on) {
  if (!game || game.over) return;
  game.paused = on;
  input.reset();
  $('#paused-title').textContent = game.net ? 'La gara continua' : 'Pausa';
  $('#paused').classList.toggle('on', on);
}

/** `back`: lancia lo strumento all'indietro (solo quelli che si possono lanciare così). */
function fire(back = false) {
  if (game && !game.paused && game.race.time > 0) game.item = back ? 2 : 1;
}

function doTrick() {
  if (game && !game.paused && game.race.time > 0 && !game.me.ai) game.trick = true;
}

function finishRace() {
  const { me } = game;
  game.over = true;
  store.taught = true;
  input.enabled = false;
  // dopo il traguardo il kart prosegue da solo
  me.ai = createAi(game.race.rng, 0.7);
  if (game.trial) {
    // il record si controlla una volta sola, al traguardo: `previous` è quello da battere
    const previous = store.bestTime(store.track);
    game.result = { previous, record: store.saveBestTime(store.track, me.finish) };
  }
  const id = game;
  setTimeout(() => {
    if (game !== id) return;
    $('#results-title').textContent = game.trial ? (game.result.record ? 'Nuovo record!' : 'Prova completata') : me.rank === 1 ? 'Hai vinto!' : `${me.rank}º posto`;
    paintResults();
    $('#results').classList.add('on');
  }, 1600);
}

/** I nomi del Multiplayer li scrivono gli altri: mai metterli così come sono nella pagina. */
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function paintResults() {
  const { race, me } = game;
  $('#ranking').classList.toggle('trial', game.trial);
  if (game.trial) return paintTrialResults();
  $('#ranking').innerHTML = race.order.map((k) => `<li class="${k === me ? 'me' : ''}" style="--c:${k.color}"><b>${k.rank}</b><i></i><span>${escapeHtml(k.name)}</span><time>${k.finish ? formatTime(k.finish) : 'in corsa'}</time></li>`).join('');
}

/** Prova a tempo: un tempo per ogni giro (o sezione), poi il totale e il confronto con il record. */
function paintTrialResults() {
  const { race, me, result } = game;
  const word = race.sections > 1 ? 'Sezione' : 'Giro';
  const row = (cls, n, label, time) => `<li class="${cls}" style="--c:${me.color}"><b>${n}</b><i></i><span>${label}</span><time>${formatTime(time)}</time></li>`;
  const rows = me.splits.map((t, i) => row('', i + 1, `${word} ${i + 1}`, t - (me.splits[i - 1] ?? 0)));
  rows.push(row('me', '', 'Totale', me.finish));
  if (result.previous !== null) {
    rows.push(result.record
      ? row('rec', '', 'Record precedente', result.previous)
      : row('rec', '', `Record (+${(me.finish - result.previous).toFixed(2)})`, result.previous));
  }
  $('#ranking').innerHTML = rows.join('');
}

// --- ciclo principale: fisica a passo fisso, disegno alla velocità dello schermo ---
let last = performance.now();
let manual = false; // solo nei test: il tempo avanza a comando
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  if (!manual) tick(raw);
}

function tick(raw) {
  const dt = Math.min(0.1, raw);
  pad.poll(performance.now());
  if (!game) return showroom?.update(dt);

  const { race, me, view, hud, net } = game;
  // in rete la gara non si ferma per nessuno, nemmeno con la pausa aperta
  if (!game.paused || net) {
    if (raw < 0.2 && !document.hidden) stage.watch(raw);
    if (net) watchNet(dt);
    game.acc += dt;
    while (game.acc >= TICK) {
      view.savePrev();
      const cmd = { dir: me.ai ? 0 : input.dir, drift: !me.ai && input.drift, item: me.ai ? 0 : game.item, trick: !me.ai && game.trick };
      game.item = 0;
      game.trick = false;
      let events = race.events;
      if (net) events = net.step(cmd);
      else {
        if (!me.ai) applyInput(race, me, cmd);
        stepRace(race);
      }
      game.acc -= TICK;
      for (const e of events) {
        view.onEvent(e);
        hud.onEvent(e);
        if (e.type === 'finish' && e.kart === me.id) finishRace();
      }
      events.length = 0;
    }
    net?.flush();
    hud.update(dt, me.ai ? 0 : input.dir, me.ai ? false : input.drift);
    if (game.over && (game.listT += dt) > 0.5) {
      game.listT = 0;
      paintResults();
    }
  }
  if (!document.hidden || manual) view.update(game.acc / TICK, dt, game.paused && !net);
}

/** Attesa della partenza e connessione ferma: si dice cosa sta succedendo. */
function watchNet(dt) {
  const { net, hud } = game;
  if (game.waiting && net.running) {
    game.waiting = false;
    hud.hint('', 0.01);
  }
  if (net.stalled) {
    if ((game.stalled += dt) > 0.4) hud.hint('Connessione lenta: aspetto chi ospita…', 0.5);
  } else game.stalled = 0;
}

/**
 * Con la scheda nascosta il browser smette di disegnare, e la gara di chi ospita si fermerebbe per tutti:
 * la manda avanti un orologio a parte. Sul telefono in tasca non basta, ma cambiando finestra sul PC sì.
 */
let clock = null;
function keepRunning(on) {
  if (on && !clock) {
    const src = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 30)'], { type: 'text/javascript' }));
    clock = new Worker(src);
    URL.revokeObjectURL(src);
    clock.onmessage = () => {
      if (!document.hidden || manual) return;
      const now = performance.now();
      const raw = (now - last) / 1000;
      last = now;
      tick(raw);
    };
  } else if (!on && clock) {
    clock.terminate();
    clock = null;
  }
}

/** Chi ospita decide quando ripartire; se qualche amico è ancora in corsa chiede conferma con un secondo tocco. */
let warned = 0;
function othersRacing() {
  const names = online.room?.racing ?? [];
  if (!names.length || performance.now() - warned < 4000) return false;
  warned = performance.now();
  toast(`${names.join(', ')}: ancora in corsa. Tocca di nuovo per non aspettare`);
  return true;
}
function rematch() {
  if (online.room?.host && !othersRacing()) online.room.start();
}
function backToRoom() {
  if (online.room?.host) {
    if (othersRacing()) return;
    online.room.lobby();
  }
  openOnline();
}

async function goFullscreen() {
  const phone = matchMedia('(pointer: coarse)').matches;
  const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  if (!phone || installed) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch {
    // iPhone e alcuni browser non lo permettono: si gioca comunque
  }
}

$('#trick').addEventListener('pointerdown', (e) => { e.preventDefault(); doTrick(); });
bindItemButton($('#item'), {
  canPull: () => !!game && !game.paused && !game.me.ai && game.me.roulette <= 0 && canThrowBack(game.me.item),
  onFire: fire,
});
$('#pause').addEventListener('click', () => pause(true));
$('#resume').addEventListener('click', () => pause(false));
for (const b of document.querySelectorAll('[data-go=restart]')) b.addEventListener('click', () => (mode === 'online' ? rematch() : startRace()));
for (const b of document.querySelectorAll('[data-go=leave]')) b.addEventListener('click', () => { online.leave(); openOnline(); });
for (const b of document.querySelectorAll('[data-go=lobby]')) b.addEventListener('click', backToRoom);
for (const b of document.querySelectorAll('[data-go=garage]')) b.addEventListener('click', () => openGarage('setup'));
for (const b of document.querySelectorAll('[data-go=home]')) b.addEventListener('click', openHome);
$('#back').addEventListener('click', () => garage.back() || (mode === 'online' ? openOnline() : openHome()));
$('#online-back').addEventListener('click', openHome);
$('#my-kart').addEventListener('click', () => openGarage());
for (const b of document.querySelectorAll('.mode')) {
  b.addEventListener('click', () => {
    if (b.classList.contains('soon')) {
      b.classList.remove('shake');
      void b.offsetWidth;
      b.classList.add('shake');
    }
    MODES[b.dataset.mode]();
  });
}
document.addEventListener('visibilitychange', () => {
  if (game?.net) game.net.setAway(document.hidden);
  else if (document.hidden) pause(true);
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

// in home e nel garage il kart si gira trascinando
for (const t of document.querySelectorAll('.turntable')) t.addEventListener('pointermove', (e) => { if (showroom && e.buttons) showroom.drag = e.movementX * 0.004; });

/** Aperto da un link d'invito: si va dritti alla stanza. */
function openInvite() {
  const code = takeInvite();
  if (!code || online.room || game) return;
  openOnline();
  online.join(code);
}

setupInstall();
loadKartModel().then(() => {
  openHome();
  openInvite();
  window.addEventListener('hashchange', openInvite);
  requestAnimationFrame(frame);
}, (err) => {
  console.error(err);
  $('#loading').innerHTML = '<p>Non riesco a caricare il kart.</p><button class="main" onclick="location.reload()">Riprova</button>';
});

if (import.meta.env.DEV) {
  window.kart = {
    get game() { return game; }, input, stage, garage, online, fire, trick: doTrick, start: startRace,
    /** Fa scorrere il gioco di `secs` secondi; `drive(me, race)` restituisce -1, 0 o 1. */
    async advance(secs, drive = 'auto') {
      manual = true;
      if (drive === 'auto') drive = (await import('./devdrive.js')).autoDrive;
      for (let t = 0; t < secs; t += 1 / 60) {
        if (drive && game) {
          const cmd = drive(game.me, game.race);
          const dir = typeof cmd === 'object' ? cmd.dir : cmd;
          const drift = typeof cmd === 'object' ? !!cmd.drift : false;
          input.fingers = dir ? [{ id: 'test', dir, drift, key: false }] : [];
        }
        tick(1 / 60);
      }
    },
  };
}
