// Comandi: lato sinistro e destro, ciascuno con freccia curva normale in basso
// e freccia derapata sopra. Vale l'ultimo dito appoggiato.

const DRIFT_MODS = new Set(['ShiftLeft', 'ShiftRight', 'ArrowDown', 'KeyS']);
const KEYS = {
  ArrowLeft: { dir: -1, drift: false },
  KeyA: { dir: -1, drift: false },
  ArrowRight: { dir: 1, drift: false },
  KeyD: { dir: 1, drift: false },
  KeyQ: { dir: -1, drift: true },
  KeyE: { dir: 1, drift: true },
};

/** Quanto va trascinato il pulsante (px) perché lo strumento venga lanciato invece che usato. */
const PULL_MIN = 30;

/**
 * Pulsante dello strumento: un tocco lo usa; trascinato (e rilasciato) lo lancia nell'altro verso, se si può:
 * in basso all'indietro (i laser), in alto in avanti (la macchia d'olio).
 * Gli strumenti che non si lanciano partono subito al tocco, senza aspettare il rilascio.
 * `canPull()`: 'back', 'ahead' oppure '' per lo strumento in mano. `onFire(aim)`: usalo, con lo stesso codice.
 */
export function bindItemButton(btn, { canPull, onFire }) {
  let g = null; // trascinamento in corso: { id, y0, aim, pulled }
  const setPull = (dy, pulled) => {
    btn.style.setProperty('--pull', `${dy.toFixed(1)}px`);
    btn.classList.toggle('pulling', Math.abs(dy) > 4);
    btn.classList.toggle('pulled', pulled);
    btn.classList.toggle('ahead', pulled && g?.aim === 'ahead');
  };
  const end = (fire) => {
    if (!g) return;
    const { pulled, aim } = g;
    g = null;
    setPull(0, false);
    if (fire) onFire(pulled ? aim : '');
  };

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const aim = canPull();
    if (!aim) return onFire('');
    end(false);
    g = { id: e.pointerId, y0: e.clientY, aim, pulled: false };
    try { btn.setPointerCapture(e.pointerId); } catch { /* il dito è già altrove: pazienza */ }
  });
  btn.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const sign = g.aim === 'back' ? 1 : -1;
    const d = Math.max(0, (e.clientY - g.y0) * sign);
    // una volta tirato non basta tornare un po' indietro: serve tornare quasi del tutto per annullare
    g.pulled = d >= PULL_MIN || (g.pulled && d >= PULL_MIN * 0.5);
    setPull(Math.min(d, PULL_MIN * 1.3) * 0.5 * sign, g.pulled); // il pulsante si sposta solo un po': deve restare tutto sullo schermo
  });
  btn.addEventListener('pointerup', (e) => { if (g && e.pointerId === g.id) end(true); });
  btn.addEventListener('pointercancel', (e) => { if (g && e.pointerId === g.id) end(false); });
  btn.addEventListener('lostpointercapture', (e) => { if (g && e.pointerId === g.id) end(false); }); // dopo un rilascio normale `g` è già vuoto
}

export class Input {
  constructor(pad, { onItem, onItemBack, onItemAhead, onTrick, onPause, zones } = {}) {
    this.fingers = []; // [{ id, dir, drift, key }], l'ultimo comanda
    this.driftMods = new Set();
    this.onItem = onItem;
    this.onItemBack = onItemBack;
    this.onItemAhead = onItemAhead;
    this.onTrick = onTrick;
    this.onPause = onPause;
    this.zones = zones;
    this.enabled = false;
    this.gasKeys = new Set(); // cosa sta premendo sul gas prima del via
    this.onGrid = false;

    // sulla griglia tutto lo schermo è l'acceleratore, pulsanti compresi (tranne la pausa)
    window.addEventListener('pointerdown', (e) => {
      if (this.enabled && this.onGrid && !e.target.closest?.('#pause, .sheet')) this.gasKeys.add(`p${e.pointerId}`);
    }, true);
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const { dir, drift } = this.classify(e.clientX, e.clientY);
      this.press(`p${e.pointerId}`, dir, drift, false);
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      const f = this.fingers.find((x) => x.id === `p${e.pointerId}`);
      if (!f) return;
      const { dir, drift } = this.classify(e.clientX, e.clientY);
      f.dir = dir;
      f.drift = drift;
    });
    const up = (e) => this.release(`p${e.pointerId}`);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => this.reset());

    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      if (this.onGrid && (KEYS[e.code] || DRIFT_MODS.has(e.code) || ['Space', 'ArrowUp', 'KeyW', 'Enter'].includes(e.code))) this.gasKeys.add(e.code);
      else if (KEYS[e.code]) this.press(e.code, KEYS[e.code].dir, KEYS[e.code].drift, true);
      else if (DRIFT_MODS.has(e.code)) this.driftMods.add(e.code);
      else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') this.onItem();
      else if (e.code === 'KeyB') this.onItemBack?.();
      else if (e.code === 'KeyV') this.onItemAhead?.();
      else if (e.code === 'KeyF' || e.code === 'KeyR' || e.code === 'KeyX') this.onTrick?.();
      else if (e.code === 'Escape' || e.code === 'KeyP') this.onPause();
      else return;
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.driftMods.delete(e.code);
      this.release(e.code);
    });
  }

  classify(x, y) {
    const dir = x < window.innerWidth / 2 ? -1 : 1;
    const turn = dir < 0 ? this.zones?.turnL : this.zones?.turnR;
    const drift = dir < 0 ? this.zones?.driftL : this.zones?.driftR;
    if (!turn || !drift) return { dir, drift: false };
    const tr = turn.getBoundingClientRect();
    const dr = drift.getBoundingClientRect();
    const splitY = tr.height && dr.height ? (tr.top + dr.bottom) / 2 : window.innerHeight * 0.65;
    return { dir, drift: y < splitY };
  }

  press(id, dir, drift = false, key = false) {
    if (!this.enabled || this.onGrid) return;
    this.release(id);
    this.fingers.push({ id, dir, drift, key });
  }

  /** Levetta del controller: vale come un dito che sta sulla freccia corrispondente finché resta inclinata. */
  stick(dir, drift = false) {
    const f = this.fingers.find((x) => x.id === 'stick');
    if (!dir) { if (f) this.release('stick'); }
    else if (f) Object.assign(f, { dir, drift });
    else this.press('stick', dir, drift);
  }

  release(id) {
    this.gasKeys.delete(id);
    this.fingers = this.fingers.filter((f) => f.id !== id);
  }

  reset() {
    this.fingers = [];
    this.driftMods.clear();
    this.gasKeys.clear();
  }

  /**
   * In griglia (prima del via) premere dà gas e non sterza. Al via chi sta ancora premendo parte dritto:
   * quel dito torna a guidare solo quando si rialza e si riappoggia.
   */
  set grid(on) {
    if (on === this.onGrid) return;
    this.onGrid = on;
    this.reset();
  }

  /** Il controller in griglia: grilletti e tasti A B X Y sono il gas. */
  padGas(on) {
    if (on && this.enabled && this.onGrid) this.gasKeys.add('pad');
    else this.gasKeys.delete('pad');
  }

  get gas() {
    return this.gasKeys.size > 0;
  }

  get dir() {
    return this.fingers.at(-1)?.dir ?? 0;
  }

  get drift() {
    const f = this.fingers.at(-1);
    return !!f && (f.drift || (f.key && this.driftMods.size > 0));
  }
}
