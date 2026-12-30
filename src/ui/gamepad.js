// Controller (Xbox, PlayStation, Switch, da PC o telefono). In gara fa le stesse identiche cose delle dita:
//   levetta sinistra (o croce)    = freccia della curva normale
//   levetta + grilletto destro    = freccia DRIFT
//   grilletto sinistro            = pulsante dello strumento (con una levetta in giù o in su: lancio indietro o avanti)
//   uno qualsiasi tra A B X Y     = pulsante dell'acrobazia
//   Start                         = pausa
// Nei menu: levetta o croce per spostarsi, A per scegliere, B per tornare indietro.

const $ = (s) => document.querySelector(s);

// due soglie, una per entrare e una per uscire: vicino al limite il comando non deve tremare
const STICK = [0.35, 0.25];
const TRIGGER = [0.35, 0.2];
const MOVE = [0.6, 0.4]; // nei menu
const AIM = 0.5; // levetta in giù o in su per il lancio indietro o avanti
const REPEAT = [420, 150]; // menu, levetta tenuta: attesa prima di ripetere e poi tra un passo e l'altro (ms)
const RESULTS_GUARD = 900; // chi martella A all'arrivo non deve saltare la classifica (ms)

const past = (value, was, [on, off]) => value > (was ? off : on);

export const IDLE = Object.freeze({ dir: 0, drift: false, item: false, back: false, ahead: false, trick: false, start: false, ok: false, cancel: false, move: '' });

/** Traduce lo stato grezzo di un controller in comandi. `was`: i comandi della lettura precedente. */
export function readPad(gp, was = IDLE) {
  const standard = gp.mapping === 'standard';
  const button = (i) => {
    const b = gp.buttons[i];
    return b ? b.value || (b.pressed ? 1 : 0) : 0;
  };
  const axis = (i) => gp.axes[i] ?? 0;
  const cross = (i) => standard && button(i) > 0.5; // 12 su, 13 giù, 14 sinistra, 15 destra

  // la sterzata è tutto o niente come sullo schermo: quanto si inclina la levetta non conta
  const right = cross(15) || past(axis(0), was.dir > 0, STICK);
  const left = cross(14) || past(-axis(0), was.dir < 0, STICK);
  const dir = right === left ? 0 : right ? 1 : -1;

  const x = cross(15) ? 1 : cross(14) ? -1 : axis(0);
  const y = cross(13) ? 1 : cross(12) ? -1 : axis(1);
  let move = '';
  if (Math.abs(x) > Math.abs(y)) {
    if (past(Math.abs(x), was.move === 'left' || was.move === 'right', MOVE)) move = x > 0 ? 'right' : 'left';
  } else if (past(Math.abs(y), was.move === 'up' || was.move === 'down', MOVE)) move = y > 0 ? 'down' : 'up';

  // controller che il browser non riconosce: a volte i grilletti veri non sono pulsanti, allora valgono anche i dorsali
  const lt = standard ? button(6) : Math.max(button(4), button(6));
  const rt = standard ? button(7) : Math.max(button(5), button(7));
  return {
    dir,
    drift: past(rt, was.drift, TRIGGER),
    item: past(lt, was.item, TRIGGER),
    // più in giù che di lato: sterzando a fondo non si lancia indietro per sbaglio
    back: (y > AIM && y > Math.abs(x)) || (standard && axis(3) > AIM),
    ahead: (-y > AIM && -y > Math.abs(x)) || (standard && axis(3) < -AIM),
    trick: [0, 1, 2, 3].some((i) => button(i) > 0.5),
    start: button(9) > 0.5,
    ok: button(0) > 0.5,
    cancel: button(1) > 0.5,
    move,
  };
}

const active = (s) => !!(s.dir || s.drift || s.item || s.trick || s.start || s.move);

export class GamepadControls {
  /** `racing()`: si sta guidando? (altrimenti il controller muove i menu) · `onLost()`: controller scollegato. */
  constructor({ input, racing, onItem, onTrick, onPause, onLost, onConnect }) {
    Object.assign(this, { input, racing, onItem, onTrick, onPause });
    this.index = -1; // il controller in uso: l'ultimo toccato
    this.state = IDLE;
    this.menu = new PadMenu();
    this.lock = null;
    this.lockAt = -Infinity;
    window.addEventListener('gamepadconnected', () => onConnect());
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index !== this.index) return;
      this.index = -1;
      this.state = IDLE;
      this.input.stick(0);
      this.using = false;
      onLost();
    });
    // si torna a usare le dita o il mouse: ricompaiono le frecce e sparisce il riquadro nei menu
    window.addEventListener('pointerdown', () => { this.using = false; }, true);
  }

  /** Chi gioca sta usando il controller? Lo sa anche la pagina (`data-pad`), per lo stile e i suggerimenti. */
  get using() { return 'pad' in document.body.dataset; }
  set using(on) {
    if (on) document.body.dataset.pad = '';
    else delete document.body.dataset.pad;
  }

  /** Il controller in uso, letto adesso; passa a un altro solo quando quell'altro viene toccato. */
  pick() {
    // con la pagina nascosta i valori restano fermi all'ultimo letto: meglio lasciare lo sterzo
    const pads = document.hidden ? [] : [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
    const current = pads.find((p) => p.index === this.index);
    if (current && active(readPad(current))) return current;
    // un dispositivo sconosciuto può avere assi storti a riposo: per lui contano solo i pulsanti
    const other = pads.find((p) => p !== current && (p.mapping === 'standard' ? active(readPad(p)) : p.buttons.some((b) => b.pressed)));
    if (!other) return current;
    this.index = other.index;
    this.state = IDLE;
    return other;
  }

  /** Da chiamare a ogni fotogramma, prima della fisica. */
  poll(now) {
    const gp = this.pick();
    const was = this.state;
    const s = (this.state = gp ? readPad(gp, was) : IDLE);
    const pressed = (k) => s[k] && !was[k];
    const woke = !this.using && active(s);
    if (woke) this.using = true;

    const racing = this.racing();
    this.input.stick(racing ? s.dir : 0, s.drift);
    this.input.padGas(racing && (s.drift || s.item || s.trick));
    this.stayAwake(racing && this.using, now);
    if (racing) {
      this.menu.scope = null;
      if (pressed('item')) this.onItem(s.back, s.ahead);
      if (pressed('trick')) this.onTrick();
      if (pressed('start')) this.onPause();
    } else if (this.using) {
      this.menu.update(now, { move: s.move, ok: pressed('ok'), cancel: pressed('cancel'), start: pressed('start') }, woke);
    }
  }

  /** Senza dita sullo schermo il telefono si spegnerebbe a metà gara. */
  async stayAwake(on, now) {
    if (!on) {
      this.lock?.release().catch(() => {});
      this.lock = null;
    } else if ((!this.lock || this.lock.released) && now - this.lockAt > 5000) {
      this.lockAt = now;
      const lock = await navigator.wakeLock?.request('screen').catch(() => null);
      if (this.racing()) this.lock = lock;
      else lock?.release().catch(() => {});
    }
  }
}

const BACK = { garage: '#back', gp: '#gp-back', online: '#online-back', paused: '#resume' };
const LISTS = '#tracks, #builds'; // elenchi che scorrono

/** Muove il riquadro di selezione tra i pulsanti della schermata aperta. */
class PadMenu {
  constructor() {
    this.scope = null; // schermata, finestra o foglio aperto
    this.openAt = 0;
    this.spot = null; // dov'era la selezione: alcuni elenchi si ridisegnano quando si sceglie
    this.held = '';
    this.nextAt = 0;
  }

  static scope() {
    const dialog = $('dialog[open]');
    if (dialog) return dialog;
    const name = document.body.dataset.screen;
    return name === 'race' ? $('.sheet.on') : document.getElementById(name);
  }

  /** `woke`: il controller è stato appena preso in mano, il primo comando mostra soltanto la selezione. */
  update(now, { move, ok, cancel, start }, woke) {
    const scope = PadMenu.scope();
    const opened = scope !== this.scope;
    if (opened) {
      this.scope = scope;
      this.openAt = now;
      this.spot = null;
      this.held = move; // la levetta già inclinata non sposta subito la selezione
      this.nextAt = now + REPEAT[0];
    }
    if (!scope) return;
    if (opened || !this.current()) this.recover(); // una schermata nuova parte sempre dal pulsante principale
    if (move !== this.held || (move && now >= this.nextAt)) {
      this.nextAt = now + REPEAT[move === this.held ? 1 : 0];
      this.held = move;
      if (move && !woke) this.go(move);
    }
    if (woke) return;
    if (start && scope.id === 'paused') return $('#resume').click();
    if (cancel) return this.back();
    if (ok && !(['results', 'gp-board', 'podium'].includes(scope.id) && now - this.openAt < RESULTS_GUARD)) this.choose();
  }

  items() {
    return [...this.scope.querySelectorAll('button, input')].filter((e) => !e.disabled && e.getClientRects().length);
  }

  current() {
    const e = document.activeElement;
    return e && this.scope.contains(e) && e.matches('button, input') && !e.disabled && e.getClientRects().length ? e : null;
  }

  /** Nessuna selezione: riparte da dov'era, oppure dal pulsante principale. */
  recover() {
    const list = this.items();
    const { spot } = this;
    const far = (e) => {
      const r = e.getBoundingClientRect();
      return Math.hypot(r.x + r.width / 2 - spot.x, r.y + r.height / 2 - spot.y);
    };
    const best = spot
      ? list.reduce((a, b) => (a && far(a) <= far(b) ? a : b), null)
      : list.find((e) => e.matches('.main, .mode.go')) ?? list[0];
    if (best) this.select(best);
  }

  select(e) {
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    this.spot = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }

  go(move) {
    const from = this.current();
    if (!from) return;
    const a = from.getBoundingClientRect();
    const side = move === 'left' || move === 'right';
    const sign = move === 'right' || move === 'down' ? 1 : -1;
    // [inizio, fine] lungo la direzione del movimento e di traverso
    const along = (r) => (side ? [r.left, r.right] : [r.top, r.bottom]);
    const across = (r) => (side ? [r.top, r.bottom] : [r.left, r.right]);
    const mid = ([p, q]) => (p + q) / 2;
    const gap = ([p, q], [u, v]) => Math.max(0, u - q, p - v);
    let best = null;
    let bestCost = Infinity;
    for (const e of this.items()) {
      if (e === from) continue;
      const b = e.getBoundingClientRect();
      if ((mid(along(b)) - mid(along(a))) * sign < 4) continue;
      const list = e.closest(LISTS);
      if (list && !list.contains(from)) { // voci fuori vista di un elenco che scorre
        const l = list.getBoundingClientRect();
        if (mid([b.left, b.right]) < l.left || mid([b.left, b.right]) > l.right) continue;
      }
      const ahead = gap(along(a), along(b));
      const aside = gap(across(a), across(b));
      if (side && aside * 2 > ahead) continue; // di lato si resta sulla riga: meglio fermi che un salto su un'altra
      const cost = ahead + 3 * aside + 0.3 * Math.abs(mid(across(a)) - mid(across(b)));
      if (cost < bestCost) { best = e; bestCost = cost; }
    }
    if (best) this.select(best);
  }

  choose() {
    const e = this.current();
    if (!e) return;
    if (e.matches('dialog input')) e.form.requestSubmit(e.form.querySelector('.main')); // il nome proposto va bene così
    else if (e.matches('button')) e.click();
  }

  back() {
    const { scope } = this;
    if (scope.matches('dialog')) return scope.close();
    // dalla stanza non si esce con un tasto solo: per chi ospita vorrebbe dire chiuderla a tutti
    if (scope.dataset.view === 'lobby') return;
    if (BACK[scope.id]) $(BACK[scope.id]).click();
  }
}
