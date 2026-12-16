// Prova il Multiplayer davvero: due Chrome separati, una stanza, una gara insieme attraverso la rete.
//   node tools/check-online.mjs [cartella per le immagini] [--ponte]
// --ponte: vieta il collegamento diretto e obbliga a passare dal server ponte, come tra due reti mobili difficili.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const relay = process.argv.includes('--ponte');
const out = process.argv.slice(2).find((a) => !a.startsWith('--'));
const server = await createServer({ server: { port: 5302, strictPort: true, host: 'localhost' }, logLevel: 'error' });
await server.listen();
const url = 'http://localhost:5302/';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chromes = [];

async function open(port) {
  const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'kart-'))}`, '--window-size=844,390', '--no-first-run', 'about:blank',
  ], { stdio: 'ignore' });
  chromes.push(chrome);
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    await wait(200);
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) pending.get(m.id)(m.result ?? m.error);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  };
  const cdp = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const until = async (expression, ms = 20_000) => {
    for (let t = 0; t < ms; t += 100) { if (await js(expression)) return; await wait(100); }
    throw new Error(`mai successo: ${expression} (stato: ${await js('document.querySelector("#net-status").textContent')})`);
  };
  const shot = async (name) => out && writeFileSync(join(out, name), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
  for (const d of ['Page', 'Runtime']) await cdp(`${d}.enable`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  if (relay) {
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `globalThis.kartPeerOptions = { config: { iceTransportPolicy: 'relay', iceServers: [{ urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }] } };` });
  }
  return { port, cdp, js, until, shot, errors, go: async (to) => { await cdp('Page.navigate', { url: to }); await until('document.body?.dataset.screen === "home" || document.body?.dataset.screen === "online"'); } };
}

const DRIVE = `(async () => {
  const { autoDrive } = await import('/src/devdrive.js');
  window.__err = [];
  setInterval(() => {
    const { game, input } = window.kart;
    if (!game) return;
    const c = autoDrive(game.me, game.race);
    const { dir, drift } = typeof c === 'object' ? c : { dir: c, drift: false };
    input.fingers = dir ? [{ id: 'prova', dir, drift, key: false }] : [];
    if (game.me.item && Math.random() < 0.02) window.kart.fire();
    if (game.net?.corrections !== undefined) window.__err.push(game.net.corrections);
  }, 16);
})()`;
const outside = `(() => [...document.querySelectorAll('button, input, li, p, .room-track')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map((e) => e.id || e.className || e.tagName))()`;
const click = (sel) => `document.querySelector('${sel}').click()`;

let failed = false;
try {
  const [anna, bea] = [await open(9381), await open(9382)];
  await anna.go(url);
  await anna.js(click('[data-mode=online]'));
  await wait(400);
  await anna.shot('online-1-ingresso.png');
  console.log('fuori schermo, ingresso:', JSON.stringify(await anna.js(outside)));
  await anna.js('document.querySelector("#nick").value = "Anna"');
  await anna.js(click('#create'));
  await anna.until('document.querySelector("#online").dataset.view === "lobby"');
  const code = await anna.js('document.querySelector("#room-code").textContent');
  console.log('stanza aperta:', code);

  await bea.go(url);
  await bea.js('localStorage.setItem("kart.name", JSON.stringify("Bea"))');
  await bea.go('about:blank').catch(() => {});
  const t0 = Date.now();
  await bea.go(`${url}#stanza=${code}`);
  await bea.until('document.querySelector("#online").dataset.view === "lobby"', 60_000);
  console.log(`amica entrata dal link in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await wait(400);
  await anna.shot('online-2-stanza-ospite.png');
  await bea.shot('online-2-stanza-amica.png');
  console.log('fuori schermo, stanza:', JSON.stringify(await anna.js(outside)));
  for (const [w, h] of [[667, 331], [1280, 720]]) {
    await anna.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 1000 });
    await wait(250);
    console.log(`  ${w}x${h}:`, JSON.stringify(await anna.js(outside)));
    await anna.shot(`online-2-stanza-${w}.png`);
  }
  await anna.cdp('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });

  await anna.js(DRIVE);
  await bea.js(DRIVE);
  await anna.js(click('#go-online'));
  await Promise.all([anna, bea].map((p) => p.until('window.kart.game?.net?.running', 30_000)));
  console.log('gara partita per tutte e due');
  await wait(9000);
  await Promise.all([anna.shot('online-3-gara-ospite.png'), bea.shot('online-3-gara-amica.png')]);
  const pos = '(() => { const { race, net } = kart.game; return { t: +race.time.toFixed(2), anticipo: net.pending?.length, kart: race.karts.map((k) => [k.name, Math.round(k.prog), k.rank]).filter((k) => k[0] === "Anna" || k[0] === "Bea") }; })()';
  const both = await Promise.all([anna.js(pos), bea.js(pos)]);
  console.log('chi ospita:', JSON.stringify(both[0]));
  console.log('amica:     ', JSON.stringify(both[1]));
  console.log('correzioni dell\'amica (m):', await bea.js('(() => { const e = __err.slice(120).sort((a, b) => a - b); return JSON.stringify({ meta: +e[e.length >> 1].toFixed(3), p95: +e[Math.floor(e.length * .95)].toFixed(2), massima: +e.at(-1).toFixed(2) }); })()'));
  console.log('collegamento:', await anna.js(`(async () => { const l = [...kart.game.net.seats.values()][0].link; return l.route ? l.route() : 'n/d'; })()`));

  // traguardo (un giro solo, per fare presto), rivincita
  await Promise.all([anna, bea].map((p) => p.js('kart.game.race.laps = 1')));
  await Promise.all([anna, bea].map((p) => p.until('document.querySelector("#results").classList.contains("on")', 90_000)));
  await wait(5000);
  const rank = '[...document.querySelectorAll("#ranking li")].map((l) => l.textContent).join(" | ")';
  console.log('classifica di chi ospita:', await anna.js(rank));
  console.log('classifica dell\'amica:   ', await bea.js(rank));
  await Promise.all([anna.shot('online-4-arrivo-ospite.png'), bea.shot('online-4-arrivo-amica.png')]);
  await anna.js(click('#results [data-go=restart]'));
  await anna.js(`${click('#results [data-go=restart]')}`);
  await Promise.all([anna, bea].map((p) => p.until('window.kart.game?.net?.running && window.kart.game.race.time < 3', 30_000)));
  console.log('rivincita partita');
  await wait(7000);
  const mid = await bea.js(pos);

  // chi ospita passa a un'altra scheda: la gara non deve fermarsi per gli altri
  await fetch(`http://127.0.0.1:${anna.port}/json/new?about:blank`, { method: 'PUT' });
  await wait(500);
  const [h0, g0] = [await anna.js('document.hidden'), await bea.js('kart.game.race.time')];
  await wait(3000);
  const gone = await bea.js('kart.game.race.time') - g0;
  console.log(`scheda di chi ospita nascosta: ${h0}; in 3 s la gara dell'amica è avanzata di ${gone.toFixed(1)} s`);
  if (h0 && gone < 2.3) throw new Error('la gara si è fermata');

  // l'amica ricarica la pagina a metà gara e ritrova il suo kart
  await bea.go(`${url}?2#stanza=${code}`);
  await bea.until('window.kart.game?.net?.running', 40_000);
  await wait(1500);
  const back = await bea.js(pos);
  console.log('amica tornata dopo aver ricaricato:', JSON.stringify(back));
  if (!(back.t > mid.t)) throw new Error('non ha ripreso la gara in corso');

  await anna.js('kart.online.room.lobby()');
  await bea.until('!window.kart.game && document.querySelector("#online").dataset.view === "lobby"');
  console.log('tutte di nuovo nella stanza');
  await anna.js(click('[data-go=leave]'));
  await bea.until('!window.kart.game && document.querySelector("#online").dataset.view === "join"', 20_000);
  console.log('stanza chiusa, l\'amica legge:', await bea.js('document.querySelector("#net-status").textContent'));
  const errors = [...anna.errors, ...bea.errors];
  console.log('errori:', errors.length ? errors : 'nessuno');
  failed = errors.length > 0;
} catch (err) {
  console.error('FALLITO:', err.message);
  failed = true;
} finally {
  for (const c of chromes) c.kill();
  process.exit(failed ? 1 : 0);
}
