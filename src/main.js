import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';
import { finishOrder, GrandPrix, STAR_GAPS } from './gp.js';
import { RACERS, START, TICK } from './sim/config.js';
import { createAi } from './sim/ai.js';
import { createKart } from './sim/kart.js';
import { createRace, stepRace } from './sim/race.js';
import { stepRev } from './sim/start.js';
import { buildTrack } from './sim/track.js';
import { sanitizeBuild } from './sim/stats.js';
import { trackById } from './sim/tracks.js';
import { makeRng } from './sim/util.js';
import { applyInput, GuestNet, HostNet } from './net/netplay.js';
import { cleanName, COLORS, LEVEL, rivalBuild } from './net/room.js';
import { CupView, takeCupPhotos } from './render/cupView.js';
import { loadKartModel } from './render/kartModel.js';
import { PodiumView } from './render/podiumView.js';
import { GarageView, RaceView, Stage } from './render/stage.js';
import { Garage, toast } from './ui/garage.js';
import { GamepadControls } from './ui/gamepad.js';
import { GpBoard } from './ui/gpBoard.js';
import { GpMenu, starRow } from './ui/gpMenu.js';
import { formatTime, Hud } from './ui/hud.js';
import { medalIcon, UI } from './ui/icons.js';
import { bindItemButton, Input } from './ui/input.js';
import { canThrowAhead, canThrowBack } from './sim/items.js';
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
  onItem: () => fire(),
  onItemBack: () => fire('back'),
  onItemAhead: () => fire('ahead'),
  onTrick: doTrick,
  onPause: () => pause(!game?.paused),
  zones: { turnL: $('#arrow-l'), driftL: $('#drift-l'), turnR: $('#arrow-r'), driftR: $('#drift-r') },
});
let game = null; // gara in corso, null = home o garage
const pad = new GamepadControls({
  input,
  racing: () => !!game && !game.paused && !game.over,
  onItem: (back, ahead) => fire(back ? 'back' : ahead ? 'ahead' : ''),
  onTrick: doTrick,
  onPause: () => pause(true),
  onConnect: () => toast('Controller collegato'),
  onLost: () => {
    toast('Controller scollegato');
    if (game && !game.net) pause(true); // in rete la gara non si ferma: si può continuare con le dita
  },
});
let showroom = null;
let cups = null; // vetrina delle coppe, solo nella scelta del Gran premio
let podium = null; // premiazione in corso
let gp = null; // Gran premio in corso: resta tra una gara e l'altra
let mode = 'race'; // 'race' = partita veloce, 'gp' = Gran premio, 'time' = prova a tempo, 'online' = stanza con gli amici: lo sceglie la home, lo seguono garage e gara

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

// nel Multiplayer e nel Gran premio il garage serve solo a scegliere il kart: il suo pulsante riporta alla stanza, o dà il via
const garage = new Garage({
  onChange: (b) => showroom?.setBuild(b),
  onStart: () => (mode === 'online' ? openOnline() : mode === 'gp' ? startGp() : startRace()),
  onStep: (step) => {
    showroom?.focus(step === 'driver');
    $('#back').textContent = step !== 'driver' ? '‹ Indietro' : { online: '‹ Stanza', gp: '‹ Coppe' }[mode] ?? '‹ Menu';
  },
  portraits: () => portraitsOf(online.color),
  kartOnly: () => mode === 'online' || mode === 'gp',
  doneLabel,
  isTime: () => mode === 'time',
});
const online = new Online({ getBuild: () => garage.build, onStart: startOnline, onLobby: () => { if (game) openOnline(); }, onLeave: openOnline, onColor: repaintKart });

const gpMenu = new GpMenu({
  onView: (i) => cups?.select(i),
  onGo: () => openGarage(),
  photos: () => (cupPhotos ??= takeCupPhotos(stage)),
});
let cupPhotos = null;
const gpBoard = new GpBoard({ onNext: nextRound, onQuit: quitGp });

/** Il pulsante che chiude la scelta dell'assetto: dopo c'è il circuito, la stanza o subito la gara. */
function doneLabel() {
  return { online: 'Fatto', gp: 'Via!' }[mode] ?? 'Avanti';
}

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
  closeStages();
  showroom ??= new GarageView(stage, garage.build, online.color);
  document.body.dataset.mode = mode;
  showroom.focus(false);
  $('#garage-title').textContent = { time: 'Prova a tempo', online: 'Il mio kart', gp: 'Gran premio' }[mode] ?? 'Garage';
  $('#setup-next').textContent = doneLabel();
  $('#start').textContent = 'Corri';
  show(name);
}
/** Vetrina delle coppe e podio: esistono solo finché si vedono. */
function closeStages() {
  cups?.dispose();
  podium?.dispose();
  cups = podium = null;
}
/** Scelta del Gran premio. `view`: 'level' (difficoltà) o 'cup'; `fresh`: quello appena vinto. */
function openGp(view = 'level', fresh = null) {
  mode = 'gp';
  gp = null;
  openScreen('gp');
  cups = new CupView(stage);
  gpMenu.open(view, fresh);
}
function openHome() {
  gp = null;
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

const MODES = {
  quick: () => { mode = 'race'; openGarage(); },
  gp: () => openGp(),
  online: openOnline,
  time: () => { mode = 'time'; openGarage(); },
};

/** Dai menu alla pista: via la pedana, il podio e la gara di prima. */
function clearStage() {
  goFullscreen();
  showroom?.dispose();
  showroom = null;
  closeStages();
  endRace();
}

/** Bravura e passo di un pilota della CPU, un po' diversi per ognuno. */
function rivalForm(rng, level) {
  const [skill, pace] = LEVEL[level];
  return { build: rivalBuild(rng), skill: Math.min(1, skill + (rng() - 0.5) * 0.2), pace: pace * (0.985 + rng() * 0.03) };
}
function makeRival(rng, { name, color, build, skill, pace }) {
  const k = createKart(0, build, { name, color, ai: createAi(rng, skill) });
  k.p.vmax *= pace;
  return k;
}

function startRace() {
  clearStage();
  const seed = (Math.random() * 2 ** 31) | 0;
  const rng = makeRng(seed);
  const trial = mode === 'time';
  // prova a tempo: sei solo in pista, senza cubi strumento e con tre scatti in mano
  const karts = trial ? [] : RIVALS.slice(0, RACERS - 1).map(([name, color]) => makeRival(rng, { name, color, ...rivalForm(rng, store.level) })).sort(() => rng() - 0.5);
  const me = createKart(0, garage.build, { name: 'Tu', color: MY_COLOR, isPlayer: true });
  karts.splice(trial ? 0 : 5, 0, me);

  const race = createRace({ track: trackFor(store.track), karts, seed, trial });
  beginRace({ race, me, trial, best: trial ? store.bestTime(store.track) : null });
}

/** Comincia un Gran premio: gli avversari, coi loro kart e la loro bravura, restano gli stessi per tutte e tre le gare. */
function startGp() {
  const rng = makeRng((Math.random() * 2 ** 31) | 0);
  const racers = RIVALS.slice(0, RACERS - 1).map(([name, color]) => ({ name, color, ...rivalForm(rng, gpMenu.level) })).sort(() => rng() - 0.5);
  racers.splice(5, 0, { name: 'Tu', color: MY_COLOR, build: { ...garage.build }, isPlayer: true });
  gp = new GrandPrix(gpMenu.cup, gpMenu.level, racers);
  startRound();
}

function startRound() {
  clearStage();
  const seed = (Math.random() * 2 ** 31) | 0, rng = makeRng(seed);
  const karts = gp.grid.map((r) => (r.isPlayer ? createKart(0, r.build, { name: r.name, color: r.color, isPlayer: true }) : makeRival(rng, r)));
  const me = karts.find((k) => k.isPlayer), taught = store.taught && store.revved;
  beginRace({ race: createRace({ track: trackFor(gp.track), karts, seed }), me });
  if (taught) game.hud.hint(`Gara ${gp.round + 1} di ${gp.rounds}: ${trackById(gp.track).name}`, 3.2);
}

/** Dal traguardo di chi gioca si manda avanti la gara degli altri, a pezzetti, per avere i distacchi veri. */
function settleRace() {
  const { race } = game, t0 = performance.now(), all = race.karts.length;
  game.settling ||= t0;
  while (race.finished < all && performance.now() - t0 < 14) {
    stepRace(race);
    race.events.length = 0;
  }
  // un telefono lento non deve aspettare: per chi manca il tempo si stima
  if (race.finished < all && t0 - game.settling < 1500) return;
  game.settling = 0;
  game.settled = true;
  game.view.snap = true;
  game.view.savePrev();
  const label = `Gara ${gp.round + 1} di ${gp.rounds} · ${trackById(gp.track).name}`;
  const rows = gp.score(finishOrder(race).map(({ id, time }) => ({ racer: gp.grid[id], time })));
  // il torneo è finito: il risultato si salva subito, anche se si esce senza guardare il podio
  if (gp.last) gp.record = gpMenu.save(gp.cup.id, gp.level, gp.result);
  const after = gp.last ? ['Gran premio finito', 'Tutti in piazza: si va sul podio!'] : [`Dopo ${gp.round + 1} ${gp.round ? 'gare' : 'gara'} su ${gp.rounds}`, `Prossima gara: ${trackById(gp.cup.tracks[gp.round + 1]).name}`];
  gpBoard.open({ rows, label, after, me: gp.me, level: gp.level });
}

/** "Continua" sotto la classifica: la gara dopo, o il podio. */
function nextRound() {
  gpBoard.close();
  if (gp.last) return openPodium();
  gp.next();
  startRound();
}

/** Uscire a metà fa perdere i punti: serve un secondo tocco. A torneo finito no, il risultato è già salvo. */
let quitAt = -Infinity;
function quitGp() {
  if (!(gp.last && game?.settled) && performance.now() - quitAt > 4000) {
    quitAt = performance.now();
    return toast('Perdi i punti di questo Gran premio. Tocca di nuovo per uscire');
  }
  quitAt = -Infinity;
  gpBoard.close();
  openGp('cup');
}

function openPodium() {
  clearStage();
  const { place, medal, stars } = gp.result, [first] = gp.standings;
  podium = new PodiumView(stage, gp.cup.id, gp.standings);
  $('#podium-card').classList.remove('on');
  $('#podium-cup').textContent = gp.cup.cup;
  $('#podium-medal').innerHTML = medal ? medalIcon(medal) : '';
  $('#podium-title').textContent = medal ? { 1: "Medaglia d'oro!", 2: "Medaglia d'argento!", 3: 'Medaglia di bronzo!' }[medal] : `${place}º posto`;
  $('#podium-stars').innerHTML = medal === 1 ? starRow(stars) : '';
  const [two, three] = STAR_GAPS[gp.level];
  $('#podium-text').textContent = !medal ? 'Fuori dal podio: la prossima volta tocca a te.'
    : medal > 1 ? `La coppa va a ${first.name}, con ${first.points} punti. Tu ne hai ${gp.me.points}.`
      : ['Per la prima stella vinci tutte e tre le gare.', `Per la seconda stella vinci ogni gara con ${two} s di stacco.`, `Per la terza stella vinci ogni gara con ${three} s di stacco.`, 'Tre stelle: meglio di così non si può!'][stars];
  show('podium');
}
function leavePodium() {
  openGp('cup', gp.record ? gp.cup.id : null);
}

/** Gara con gli amici: la griglia arriva da chi ospita ed è uguale per tutti. */
function startOnline(grid) {
  clearStage();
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
  const race = createRace({ track: trackFor(grid.track), karts, seed: grid.seed, countdown: START.online });
  const net = room.host ? new HostNet(race, me, grid.raceId) : new GuestNet(race, me, grid.raceId, { sendFast: (buf) => room.link?.sendFast(buf) });
  document.body.dataset.role = room.host ? 'host' : 'guest';
  beginRace({ race, me, net });
  if (room.host) keepRunning(true);
  // prima si disegna un fotogramma: così il circuito è davvero pronto quando si dà il via
  setTimeout(() => { if (game?.net === net) room.attach(net); }, 100);
}

function beginRace({ race, me, trial = false, best = null, net = null }) {
  game = {
    race, me, trial, net, view: new RaceView(stage, race, me), hud: new Hud(race, me, { tutorial: !store.taught && !net, best, rookie: !store.revved, waiting: !!net }),
    acc: 0, paused: false, over: false, listT: 0, result: null, item: 0, trick: false, waiting: !!net, stalled: 0,
  };
  input.reset();
  input.enabled = true;
  input.grid = race.time < 0;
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

/** `aim`: 'back' o 'ahead' lanciano lo strumento indietro o avanti (solo quelli che si possono lanciare così). */
function fire(aim = '') {
  if (game && !game.paused && game.race.time > 0) game.item = aim === 'back' ? 2 : aim === 'ahead' ? 3 : 1;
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
    if (gp) return settleRace();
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
  if (podium) {
    if (raw < 0.2 && !document.hidden) stage.watch(raw);
    podium.update(dt);
    if (podium.arrived) $('#podium-card').classList.add('on');
    return;
  }
  if (!game) return (cups ?? showroom)?.update(dt);
  if (game.settling) return settleRace();

  const { race, me, view, hud, net } = game;
  // in rete la gara non si ferma per nessuno, nemmeno con la pausa aperta
  if (!game.paused || net) {
    if (raw < 0.2 && !document.hidden) stage.watch(raw);
    if (net) watchNet(dt);
    input.grid = race.time < 0;
    game.acc += dt;
    while (game.acc >= TICK) {
      view.savePrev();
      const cmd = { dir: me.ai ? 0 : input.dir, drift: !me.ai && input.drift, item: me.ai ? 0 : game.item, trick: !me.ai && game.trick, gas: !me.ai && input.gas };
      game.item = 0;
      game.trick = false;
      let events = race.events;
      if (net && !net.running) stepRev(me, cmd.gas, TICK); // intanto che si aspettano gli altri si scalda il motore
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
        if (e.type === 'launch' && e.kart === me.id) store.revved = true;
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
    game.me.rev = game.me.revV = 0; // si riparte da zero per tutti, col conto alla rovescia
    hud.ready();
  }
  if (game.waiting) hud.waitFor(online.room?.missing ?? []);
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
  canPull: () => {
    if (!game || game.paused || game.me.ai || game.me.roulette > 0) return '';
    return canThrowBack(game.me.item) ? 'back' : canThrowAhead(game.me.item) ? 'ahead' : '';
  },
  onFire: fire,
});
$('#pause').addEventListener('click', () => pause(true));
$('#resume').addEventListener('click', () => pause(false));
for (const b of document.querySelectorAll('[data-go=restart]')) b.addEventListener('click', () => (mode === 'online' ? rematch() : startRace()));
for (const b of document.querySelectorAll('[data-go=leave]')) b.addEventListener('click', () => { online.leave(); openOnline(); });
for (const b of document.querySelectorAll('[data-go=lobby]')) b.addEventListener('click', backToRoom);
for (const b of document.querySelectorAll('[data-go=garage]')) b.addEventListener('click', () => openGarage('setup'));
for (const b of document.querySelectorAll('[data-go=home]')) b.addEventListener('click', openHome);
$('#back').addEventListener('click', () => garage.back() || (mode === 'online' ? openOnline() : mode === 'gp' ? openGp('cup') : openHome()));
$('#gp-back').addEventListener('click', () => gpMenu.back() || openHome());
$('[data-go=gp-quit]').addEventListener('click', quitGp);
$('#podium-next').addEventListener('click', leavePodium);
$('#podium-skip').addEventListener('click', () => podium?.skip());
$('#online-back').addEventListener('click', openHome);
$('#my-kart').addEventListener('click', () => openGarage());
for (const b of document.querySelectorAll('.mode[data-mode]')) b.addEventListener('click', () => MODES[b.dataset.mode]());
document.addEventListener('visibilitychange', () => {
  if (game?.net) game.net.setAway(document.hidden);
  else if (document.hidden) pause(true);
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

// in home e nel garage il kart si gira trascinando
for (const t of document.querySelectorAll('.turntable')) t.addEventListener('pointermove', (e) => { const v = cups ?? showroom; if (v && e.buttons) v.drag = e.movementX * 0.004; });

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
    get game() { return game; }, get gp() { return gp; }, get podium() { return podium; }, get cups() { return cups; }, openGp, startGp, openPodium, gpMenu, gpBoard, input, stage, garage, online, fire, trick: doTrick, start: startRace,
    /** Dopo `advance` il tempo è fermo: questo lo fa ripartire. */
    live() { manual = false; },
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
