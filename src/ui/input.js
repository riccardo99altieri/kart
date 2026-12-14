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

export class Input {
  constructor(pad, { onItem, onTrick, onPause, zones } = {}) {
    this.fingers = []; // [{ id, dir, drift, key }], l'ultimo comanda
    this.driftMods = new Set();
    this.onItem = onItem;
    this.onTrick = onTrick;
    this.onPause = onPause;
    this.zones = zones;
    this.enabled = false;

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
      if (KEYS[e.code]) this.press(e.code, KEYS[e.code].dir, KEYS[e.code].drift, true);
      else if (DRIFT_MODS.has(e.code)) this.driftMods.add(e.code);
      else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') this.onItem();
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
    if (!this.enabled) return;
    this.release(id);
    this.fingers.push({ id, dir, drift, key });
  }

  release(id) {
    this.fingers = this.fingers.filter((f) => f.id !== id);
  }

  reset() {
    this.fingers = [];
    this.driftMods.clear();
  }

  get dir() {
    return this.fingers.at(-1)?.dir ?? 0;
  }

  get drift() {
    const f = this.fingers.at(-1);
    return !!f && (f.drift || (f.key && this.driftMods.size > 0));
  }
}
