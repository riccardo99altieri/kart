// Controlla la versione pubblicabile in un Chrome vero: installabilità, gara in tempo reale, avvio senza rete.
//   npm run build && node tools/check-app.mjs [cartella per le immagini]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from 'vite';

const out = process.argv[2];
const server = await preview({ preview: { port: 5301, strictPort: true, host: 'localhost' }, logLevel: 'error' });
const url = 'http://localhost:5301/';
const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=9377', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'kart-'))}`, '--window-size=844,390', '--no-first-run', 'about:blank',
], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 50 && !page; i++) {
  await wait(200);
  page = await fetch('http://127.0.0.1:9377/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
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
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
};
const cdp = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (name) => out && writeFileSync(join(out, name), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
const touch = (type, x, y) => cdp('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

try {
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await cdp(`${d}.enable`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  await cdp('Page.navigate', { url });
  await wait(2500);
  console.log('service worker attivo:', await js('navigator.serviceWorker.ready.then(r => !!r.active)'));
  console.log('problemi di installazione:', JSON.stringify((await cdp('Page.getInstallabilityErrors')).installabilityErrors));
  await shot('home.png');
  console.log('parte dalla home:', await js('document.body.dataset.screen === "home"'));
  await js('document.querySelector("[data-mode=gp]").click()'); await wait(900);
  await shot('gp-difficolta.png');
  await js('document.querySelector("#gp-levels [value=normal]").click()'); await wait(1200);
  await shot('gp-coppe.png');
  console.log('Gran premi:', await js('[...document.querySelectorAll("#gp-tabs strong")].map((e) => e.textContent).join(", ")'), '| circuiti:', await js('document.querySelectorAll("#gp-tracks li").length'));
  await js('document.querySelector("#gp-back").click(); document.querySelector("#gp-back").click()'); await wait(300);
  await js('document.querySelector("[data-mode=quick]").click()'); await wait(700);
  await shot('garage-1-personaggio.png');
  await js('document.querySelector("[data-id=nonna]").click(); document.querySelector("#next").click()'); await wait(700);
  await js('document.querySelector("[data-id=nuvola]").click()'); await wait(200);
  await shot('garage-2-kart.png');
  await js('document.querySelector("#next").click()'); await wait(700);
  await shot('garage-3-assetto.png');
  console.log('scelti:', await js('(() => { const b = JSON.parse(localStorage.getItem("kart.current")); return b.driver + " su " + b.kart; })()'));

  // l'assetto parte da zero: senza tutti i punti assegnati non si prosegue
  await js('for (let i = 0; i < 5; i++) for (const b of document.querySelectorAll("#garage button")) if (b.offsetParent && b.textContent.trim() === "+" && !b.disabled) b.click()');
  await js('document.querySelector("#setup-next").click()'); await wait(700);
  await shot('garage-4-circuito.png');

  // gara vera, con tocchi veri
  const b = await js('(() => { const r = document.querySelector("#start").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()');
  await touch('touchStart', ...b); await touch('touchEnd');
  await wait(3600);
  await js('window.__f = []; (function l(t) { __f.push(t); requestAnimationFrame(l); })(performance.now())');
  const x0 = await js('document.querySelector("#needle").style.getPropertyValue("--x")');
  await touch('touchStart', 120, 330); await wait(160); await touch('touchEnd'); await wait(300);
  const x1 = await js('document.querySelector("#needle").style.getPropertyValue("--x")');
  await wait(400);
  const x2 = await js('document.querySelector("#needle").style.getPropertyValue("--x")');
  console.log(`ruote: prima ${x0 || 0}, dopo un tocco a sinistra ${x1}, 0,4 s dopo il rilascio ${x2}`);
  await touch('touchStart', 120, 330); await wait(700);
  await shot('gara.png');
  await touch('touchEnd'); await wait(4000);
  console.log('fotogrammi:', JSON.stringify(await js('(() => { const d = __f.slice(1).map((t, i) => t - __f[i]).sort((a, b) => a - b); return { medio: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1), peggiore5: +d[Math.floor(d.length * .95)].toFixed(1), fps: Math.round(1000 / (d.reduce((a, b) => a + b, 0) / d.length)) }; })()')));

  // altri formati: telefono piccolo nel browser, in verticale, schermo largo
  const size = (width, height, mobile = true) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile });
  const outside = `(() => [...document.querySelectorAll('button, .stat, #points, #place, #lap, #steer, .arrow, #map')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) && !e.closest('#builds, #tracks'); }).map((e) => e.id || e.className))()`;
  for (const [w, h] of [[667, 331], [750, 342], [932, 430], [1280, 720], [1024, 768]]) {
    await size(w, h, w < 1000); await wait(350);
    const race = await js(outside);
    await shot(`gara-${w}.png`);
    await js('document.querySelector("#paused [data-go=garage]").click()'); await wait(350);
    console.log(`${w}x${h} fuori schermo: gara`, JSON.stringify(race), 'garage', JSON.stringify(await js(outside)));
    await shot(`garage-${w}.png`);
    for (const step of ['driver', 'kart']) {
      await js(`document.querySelector("[data-step=${step}]").click()`); await wait(700);
      const out = await js(outside);
      if (out.length) console.log(`  ${step}: fuori schermo`, JSON.stringify(out));
      await shot(`garage-${w}-${step}.png`);
    }
    await js('document.querySelector("#start").click()');
  }
  await size(390, 844); await wait(300); await shot('verticale.png');

  // senza rete: server spento davvero
  await server.close();
  server.httpServer.closeAllConnections?.();
  await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  errors.length = 0;
  await cdp('Page.navigate', { url });
  await wait(2000);
  console.log('senza rete si apre:', await js('document.body.dataset.screen === "home"'));
  await shot('offline.png');
  console.log('errori:', errors.length ? errors : 'nessuno');
} finally {
  chrome.kill();
  process.exit();
}
