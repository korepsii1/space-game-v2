// audio.js — tiny WebAudio synth for EMBERLINE. No audio files, no
// network: every sound is an oscillator or a filtered noise buffer.
// Everything is guarded so the game still runs with audio unavailable.

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.thrustGain = null;
    this.thrustSrc = null;
  }

  ensure() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.35;
        this.master.connect(this.ctx.destination);
        // Looping filtered noise for the engine hum.
        const len = this.ctx.sampleRate * 1;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filt = this.ctx.createBiquadFilter();
        filt.type = "lowpass";
        filt.frequency.value = 320;
        this.thrustGain = this.ctx.createGain();
        this.thrustGain.gain.value = 0;
        src.connect(filt);
        filt.connect(this.thrustGain);
        this.thrustGain.connect(this.master);
        src.start();
        this.thrustSrc = src;
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
    } catch (e) {
      this.ctx = null;
    }
  }

  setThrust(on) {
    try {
      if (!this.ctx || !this.thrustGain) return;
      const t = this.ctx.currentTime;
      this.thrustGain.gain.cancelScheduledValues(t);
      this.thrustGain.gain.linearRampToValueAtTime(on ? 0.5 : 0, t + 0.12);
    } catch (e) { /* audio is best-effort */ }
  }

  tone(freqA, freqB, dur, type, vol, delay) {
    try {
      if (!this.ctx) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freqA, t0);
      if (freqB && freqB !== freqA) {
        o.frequency.exponentialRampToValueAtTime(freqB, t0 + dur);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.4, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    } catch (e) { /* audio is best-effort */ }
  }

  // Sonar ping: high sine falling away.
  ping() {
    this.tone(920, 210, 0.7, "sine", 0.5);
  }

  // Pickup blip.
  blip() {
    this.tone(660, 990, 0.12, "square", 0.18);
  }

  // Beacon relit: warm rising arpeggio.
  chime() {
    const notes = [523, 659, 784, 1046];
    for (let i = 0; i < notes.length; i++) {
      this.tone(notes[i], notes[i], 0.5, "sine", 0.35, i * 0.09);
    }
  }

  // Landing thud.
  thud() {
    this.tone(120, 45, 0.25, "sine", 0.5);
  }

  // Win / lose stingers.
  fanfare() {
    const notes = [392, 523, 659, 784, 1046, 1318];
    for (let i = 0; i < notes.length; i++) {
      this.tone(notes[i], notes[i], 0.7, "triangle", 0.3, i * 0.11);
    }
  }

  dirge() {
    const notes = [330, 262, 196, 131];
    for (let i = 0; i < notes.length; i++) {
      this.tone(notes[i], notes[i] * 0.94, 0.9, "sawtooth", 0.16, i * 0.22);
    }
  }
}
