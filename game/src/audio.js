// audio.js — procedural WebAudio: a puttering radial engine, slipstream
// wind, lantern chimes, and a slow dusk pad underneath. No audio files;
// everything is oscillators and filtered noise, started on first gesture.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws + a sub sine through a lowpass, putter LFO.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineFilter = engineFilter;
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth'; this.oscA.frequency.value = 52;
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square'; this.oscB.frequency.value = 26;
    this.oscC = ctx.createOscillator(); this.oscC.type = 'sine'; this.oscC.frequency.value = 104;
    const gA = ctx.createGain(); gA.gain.value = 0.5;
    const gB = ctx.createGain(); gB.gain.value = 0.34;
    const gC = ctx.createGain(); gC.gain.value = 0.22;
    this.oscA.connect(gA).connect(engineFilter);
    this.oscB.connect(gB).connect(engineFilter);
    this.oscC.connect(gC).connect(engineFilter);
    engineFilter.connect(this.engineGain).connect(this.master);
    this.putter = ctx.createOscillator();
    this.putter.type = 'sine'; this.putter.frequency.value = 13;
    this.putterGain = ctx.createGain(); this.putterGain.gain.value = 0.012;
    this.putter.connect(this.putterGain).connect(this.engineGain.gain);
    this.oscA.start(); this.oscB.start(); this.oscC.start(); this.putter.start();

    // Wind: looping noise through a bandpass that opens with speed.
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    this.noiseBuf = noiseBuf;
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuf; wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 480;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    this.startPad();
    this.started = true;
  }

  // Slow two-chord pad, very low in the mix: dusk over the water.
  startPad() {
    const ctx = this.ctx;
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0.028;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900;
    this.padGain.connect(filter).connect(this.master);
    this.padFilter = filter;
    const chords = [
      [220.0, 261.63, 329.63, 392.0],   // Am7
      [174.61, 220.0, 261.63, 329.63],  // Fmaj7
      [196.0, 246.94, 293.66, 349.23],  // G7 colour
      [164.81, 196.0, 246.94, 293.66],  // Em7
    ];
    this.padOsc = chords[0].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = 0.25;
      o.connect(g).connect(this.padGain);
      o.start();
      return o;
    });
    let step = 0;
    this.padTimer = setInterval(() => {
      if (!this.ctx) return;
      step = (step + 1) % chords.length;
      const t = this.ctx.currentTime;
      this.padOsc.forEach((o, i) => {
        o.frequency.cancelScheduledValues(t);
        o.frequency.setValueAtTime(o.frequency.value, t);
        o.frequency.exponentialRampToValueAtTime(chords[step][i], t + 2.4);
      });
    }, 7200);
  }

  // Called every frame with the plane state.
  update(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 0.24 + plane.throttle * 0.95 + plane.speed / 320 : 0.16;
    const base = 44 + rpm * 62;
    this.oscA.frequency.setTargetAtTime(base, t, 0.08);
    this.oscB.frequency.setTargetAtTime(base / 2, t, 0.08);
    this.oscC.frequency.setTargetAtTime(base * 2.01, t, 0.08);
    this.putter.frequency.setTargetAtTime(9 + rpm * 17, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(320 + rpm * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + plane.throttle * 0.075 : 0.028, t, 0.12);
    const windAmt = flying ? Math.min(0.16, Math.max(0, (plane.speed - 16) / 420)) : 0;
    this.windGain.gain.setTargetAtTime(windAmt, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(380 + plane.speed * 11, t, 0.15);
  }

  tone(freq, dur, type = 'sine', gain = 0.14, when = 0, glideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  ringChime(centred) {
    // Lantern bell: a bright ping with a harmonic tail; centre hits sparkle.
    this.tone(centred ? 1318.5 : 1046.5, 0.85, 'sine', 0.16);
    this.tone(centred ? 1975.5 : 1568, 0.6, 'sine', 0.07, 0.02);
    if (centred) {
      this.tone(2637, 0.7, 'sine', 0.06, 0.07);
      this.tone(1760, 0.9, 'triangle', 0.08, 0.13);
    }
  }

  nearMiss() { this.tone(392, 0.28, 'triangle', 0.09, 0, 330); }
  touchdown(firm) {
    this.tone(firm ? 82 : 64, 0.32, 'sine', firm ? 0.3 : 0.18, 0, 40);
    this.noiseBurst(0.18, firm ? 0.16 : 0.07, 500);
  }
  liftoff() { this.tone(523.25, 0.4, 'triangle', 0.07, 0, 784); }
  stallHorn(on) {
    if (on && !this._hornAt) {
      this._hornAt = setInterval(() => this.tone(880, 0.16, 'square', 0.035), 420);
    } else if (!on && this._hornAt) {
      clearInterval(this._hornAt); this._hornAt = null;
    }
  }
  crash() {
    this.noiseBurst(0.9, 0.5, 900);
    this.tone(58, 1.1, 'sine', 0.42, 0, 30);
    this.tone(220, 0.7, 'sawtooth', 0.1, 0.05, 55);
  }
  fanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.85, 'triangle', 0.13, i * 0.14);
      this.tone(f * 2, 0.5, 'sine', 0.045, i * 0.14);
    });
  }
  click() { this.tone(740, 0.07, 'triangle', 0.07); }

  noiseBurst(dur, gain, cutoff) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
