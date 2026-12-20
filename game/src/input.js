// input.js — keyboard and mouse for the mail plane.
// Arrows / A,D pitch and bank, W/S throttle, G gear, C camera, P pause,
// M mute, R restart, Enter confirm, Esc back. Holding the mouse steers
// toward the pointer; the wheel works the throttle lever.

export class Input {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.onAction = onAction;
    this.mouseDown = false;
    this.mouseX = 0.5;
    this.mouseY = 0.5;
    this.wheelDelta = 0;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === 'enter') onAction('confirm');
        else if (k === 'escape') onAction('back');
        else if (k === 'p') onAction('pause');
        else if (k === 'm') onAction('mute');
        else if (k === 'r') onAction('restart');
        else if (k === 'c') onAction('camera');
        else if (k === 'g') onAction('gear');
        else if (k === 'arrowup' || k === 'k') onAction('menu-up');
        else if (k === 'arrowdown' || k === 'j') onAction('menu-down');
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointerdown', (e) => {
      this.mouseDown = true;
      this.mouseX = e.clientX / window.innerWidth;
      this.mouseY = e.clientY / window.innerHeight;
      onAction('pointer');
    });
    window.addEventListener('pointerup', () => { this.mouseDown = false; });
    window.addEventListener('pointermove', (e) => {
      this.mouseX = e.clientX / window.innerWidth;
      this.mouseY = e.clientY / window.innerHeight;
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelDelta += -Math.sign(e.deltaY) * 0.09;
    }, { passive: false });
  }

  // Continuous flight controls for this frame.
  controls() {
    const k = this.keys;
    let pitchIn = 0, rollIn = 0, throttleIn = 0;
    if (k.has('arrowup')) pitchIn -= 1;       // push: nose down, like a stick
    if (k.has('arrowdown')) pitchIn += 1;     // pull: nose up
    if (k.has('arrowleft') || k.has('a')) rollIn -= 1;
    if (k.has('arrowright') || k.has('d')) rollIn += 1;
    if (k.has('w') || k.has('shift')) throttleIn += 1;
    if (k.has('s') || k.has('control')) throttleIn -= 1;
    if (this.mouseDown) {
      rollIn += clamp((this.mouseX - 0.5) * 2.6, -1, 1);
      pitchIn += clamp((this.mouseY - 0.5) * 2.6, -1, 1);
    }
    if (this.wheelDelta !== 0) {
      throttleIn += clamp(this.wheelDelta * 6, -1.6, 1.6);
      this.wheelDelta *= 0.55;
      if (Math.abs(this.wheelDelta) < 0.004) this.wheelDelta = 0;
    }
    return {
      pitchIn: clamp(pitchIn, -1, 1),
      rollIn: clamp(rollIn, -1, 1),
      throttleIn: clamp(throttleIn, -1.6, 1.6),
    };
  }
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
