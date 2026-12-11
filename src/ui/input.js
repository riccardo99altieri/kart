// Comandi: metà sinistra e metà destra dello schermo. Vale l'ultimo dito appoggiato,
// così si può passare da un lato all'altro anche se il primo dito è ancora giù.

export class Input {
  constructor(pad, { onItem, onPause }) {
    this.fingers = []; // [{ id, dir }], l'ultimo comanda
    this.onItem = onItem;
    this.onPause = onPause;
    this.enabled = false;

    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.press(`p${e.pointerId}`, e.clientX < window.innerWidth / 2 ? -1 : 1);
    });
    const up = (e) => this.release(`p${e.pointerId}`);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => this.reset());

    const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      if (KEYS[e.code]) this.press(e.code, KEYS[e.code]);
      else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') this.onItem();
      else if (e.code === 'Escape' || e.code === 'KeyP') this.onPause();
      else return;
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.release(e.code));
  }

  press(id, dir) {
    if (!this.enabled) return;
    this.release(id);
    this.fingers.push({ id, dir });
  }

  release(id) {
    this.fingers = this.fingers.filter((f) => f.id !== id);
  }

  reset() {
    this.fingers = [];
  }

  get dir() {
    return this.fingers.at(-1)?.dir ?? 0;
  }
}
