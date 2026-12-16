import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';
import { RACERS, STAT_POINTS, STEER, TICK } from './sim/config.js';
import { createAi } from './sim/ai.js';
import { createKart, requestTrick } from './sim/kart.js';
import { createRace, stepRace, useItem } from './sim/race.js';
import { buildTrack } from './sim/track.js';
import { trackById } from './sim/tracks.js';
import { makeRng } from './sim/util.js';
import { loadKartModel } from './render/kartModel.js';
import { GarageView, RaceView, Stage } from './render/stage.js';
import { Garage, toast } from './ui/garage.js';
import { formatTime, Hud } from './ui/hud.js';
import { UI } from './ui/icons.js';
import { bindItemButton, Input } from './ui/input.js';
import { canThrowBack } from './sim/items.js';
import { setupInstall } from './ui/install.js';
import { store } from './ui/store.js';

const $ = (s) => document.querySelector(s);
const MY_COLOR = '#ff3d55';
const RIVALS = [
  ['Pistacchio', '#1fc98b'], ['Zaffiro', '#2f8bff'], ['Limone', '#ffc31f'], ['Mirtillo', '#a03cff'],
  ['Mango', '#ff7a1f'], ['Menta', '#22d3ee'], ['Lampone', '#ff5fb0'],
];
// bravura e passo degli avversari
const LEVEL = { easy: [0.3, 0.9], normal: [0.65, 0.955], hard: [0.95, 1] };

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
let showroom = null;
let mode = 'race'; // 'race' = partita veloce, 'time' = prova a tempo: lo sceglie la home, lo seguono garage e gara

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

const garage = new Garage({ onChange: (b) => showroom?.setBuild(b), onStart: startRace });

function show(name) {
  document.body.dataset.screen = name;
}

/** Il kart sulla pedana è lo stesso per home e garage: si cambia solo schermata. */
function openScreen(name) {
  endRace();
  showroom ??= new GarageView(stage, garage.build, MY_COLOR);
  document.body.dataset.mode = mode;
  $('#garage-title').textContent = mode === 'time' ? 'Prova a tempo' : 'Garage';
  show(name);
}
const openHome = () => openScreen('home');
const openGarage = () => openScreen('garage');

// "Partita veloce" e "Prova a tempo" sono pronte: le altre modalità avvisano che arriveranno
const MODES = {
  quick: () => { mode = 'race'; openGarage(); },
  gp: () => soon('Gran premio'),
  online: () => soon('Multiplayer'),
  time: () => { mode = 'time'; openGarage(); },
};
function soon(name) {
  toast(`${name}: disponibile a breve`);
}

/** Build casuale da 20 punti per un avversario. */
function rivalBuild(rng) {
  const b = { weight: 2, speed: 2, accel: 2, drift: 2 };
  const keys = Object.keys(b);
  for (let left = STAT_POINTS - 8; left > 0;) {
    const k = keys[Math.floor(rng() * 4)];
    if (b[k] < 10) { b[k]++; left--; }
  }
  return b;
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
  const best = trial ? store.bestTime(store.track) : null;
  game = {
    race, me, trial, view: new RaceView(stage, race, me), hud: new Hud(race, me, { tutorial: !store.taught, best }),
    acc: 0, paused: false, over: false, listT: 0, result: null,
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
  game = null;
  input.enabled = false;
}

function pause(on) {
  if (!game || game.over) return;
  game.paused = on;
  input.reset();
  $('#paused').classList.toggle('on', on);
}

/** `back`: lancia lo strumento all'indietro (solo quelli che si possono lanciare così). */
function fire(back = false) {
  if (game && !game.paused && game.race.time > 0) useItem(game.race, game.me, back);
}

function doTrick() {
  if (game && !game.paused && game.race.time > 0 && !game.me.ai) requestTrick(game.me);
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

function paintResults() {
  const { race, me } = game;
  $('#ranking').classList.toggle('trial', game.trial);
  if (game.trial) return paintTrialResults();
  $('#ranking').innerHTML = race.order.map((k) => `<li class="${k === me ? 'me' : ''}" style="--c:${k.color}"><b>${k.rank}</b><i></i><span>${k.name}</span><time>${k.finish ? formatTime(k.finish) : 'in corsa'}</time></li>`).join('');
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
  if (!game) return showroom?.update(dt);

  const { race, me, view, hud } = game;
  if (!game.paused) {
    if (raw < 0.2) stage.watch(raw);
    game.acc += dt;
    while (game.acc >= TICK) {
      view.savePrev();
      if (!me.ai) {
        me.dir = input.dir;
        me.driftCmd = input.drift;
      }
      if (race.time < 0) aimBeforeStart(me);
      stepRace(race);
      game.acc -= TICK;
      for (const e of race.events) {
        view.onEvent(e);
        hud.onEvent(e);
        if (e.type === 'finish' && e.kart === me.id) finishRace();
      }
      race.events.length = 0;
    }
    hud.update(dt, me.ai ? 0 : input.dir, me.ai ? false : input.drift);
    if (game.over && (game.listT += dt) > 0.5) {
      game.listT = 0;
      paintResults();
    }
  }
  view.update(game.acc / TICK, dt, game.paused);
}

/** Durante il conto alla rovescia le ruote si possono già girare. */
function aimBeforeStart(me) {
  if (me.dir) me.steer += (me.dir * 0.6 - me.steer) * (1 - Math.exp(-STEER.pressRate * TICK));
  else {
    me.steer *= Math.exp(-STEER.returnRate * TICK);
    if (Math.abs(me.steer) < 0.004) me.steer = 0;
  }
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
for (const b of document.querySelectorAll('[data-go=restart]')) b.addEventListener('click', startRace);
for (const b of document.querySelectorAll('[data-go=garage]')) b.addEventListener('click', openGarage);
for (const b of document.querySelectorAll('[data-go=home]')) b.addEventListener('click', openHome);
$('#back').addEventListener('click', openHome);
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
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

// in home e nel garage il kart si gira trascinando
for (const t of document.querySelectorAll('.turntable')) t.addEventListener('pointermove', (e) => { if (showroom && e.buttons) showroom.drag = e.movementX * 0.004; });

setupInstall();
loadKartModel().then(() => {
  openHome();
  requestAnimationFrame(frame);
}, (err) => {
  console.error(err);
  $('#loading').innerHTML = '<p>Non riesco a caricare il kart.</p><button class="main" onclick="location.reload()">Riprova</button>';
});

if (import.meta.env.DEV) {
  window.kart = {
    get game() { return game; }, input, stage, garage, fire, trick: doTrick, start: startRace,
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
