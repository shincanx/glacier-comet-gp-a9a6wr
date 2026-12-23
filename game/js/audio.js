// GLACIER COMET GP — synthesized audio. No samples, no network: a small
// WebAudio rig with an engine hum that tracks speed, a chiptune arpeggio
// loop whose root note changes per circuit, and one-shot effects built
// from oscillators and filtered noise. Everything is created lazily on
// the first user gesture so browsers never block an AudioContext, and the
// whole module is a no-op when muted or when WebAudio is unavailable.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.step = 0;
    this.root = 220; // A3; per-track roots set by setTrack()
    this.playing = false;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a lowpass, gain follows throttle.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 30;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
  }

  setTrack(index) {
    this.root = [220, 196, 261.63][index % 3];
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  // Called every frame while racing; speedPercent is 0..1.15 with boosts.
  engine(speedPercent, drifting, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedPercent * 165 + (drifting ? 18 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    if (this.engineSub) this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.05);
    const gain = racing ? 0.035 + speedPercent * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(gain, t, 0.08);
  }

  tone(freq, dur, type = 'square', vol = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.15, freqFrom = 1200, freqTo = 200, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqFrom, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  countBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.45 : 0.18, 'square', 0.16);
  }

  pickup() {
    this.tone(660, 0.09, 'square', 0.1);
    this.tone(990, 0.12, 'square', 0.1, null, 0.07);
  }

  rouletteTick() {
    this.tone(1200 + Math.random() * 400, 0.03, 'square', 0.04);
  }

  itemReady() {
    this.tone(784, 0.1, 'triangle', 0.14);
    this.tone(1175, 0.16, 'triangle', 0.14, null, 0.09);
  }

  boost() {
    this.noise(0.5, 0.16, 500, 2400);
    this.tone(300, 0.45, 'sawtooth', 0.06, 900);
  }

  rocket() {
    this.noise(0.7, 0.14, 900, 3000);
  }

  explosion() {
    this.noise(0.45, 0.22, 900, 90);
    this.tone(140, 0.4, 'sine', 0.2, 45);
  }

  spin() {
    this.tone(700, 0.5, 'square', 0.1, 180);
  }

  shieldPop() {
    this.tone(520, 0.18, 'sine', 0.16, 1040);
    this.noise(0.15, 0.08, 2000, 800);
  }

  thunder() {
    this.noise(0.6, 0.24, 3000, 120);
    this.tone(90, 0.55, 'sine', 0.22, 40, 0.05);
  }

  star() {
    for (let i = 0; i < 6; i++) this.tone(880 * Math.pow(1.335, i), 0.14, 'triangle', 0.1, null, i * 0.07);
  }

  bump() {
    this.noise(0.12, 0.14, 500, 150);
    this.tone(110, 0.12, 'sine', 0.14, 70);
  }

  lap(finalLap) {
    this.tone(finalLap ? 1047 : 784, 0.16, 'triangle', 0.15);
    this.tone(finalLap ? 1319 : 1047, 0.22, 'triangle', 0.15, null, 0.13);
  }

  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((n, i) => this.tone(n, 0.28, 'triangle', 0.16, null, i * 0.16));
  }

  click() {
    this.tone(900, 0.05, 'square', 0.07);
  }

  // Sixteen-step arpeggio over a minor groove; called with frame dt.
  music(dt, racing) {
    if (!this.ctx || this.muted) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = racing ? 0.155 : 0.21;
    const scale = [0, 3, 7, 10, 12, 10, 7, 3, 0, 3, 7, 12, 15, 12, 10, 7];
    const semi = scale[this.step % scale.length];
    const freq = this.root * Math.pow(2, semi / 12);
    this.tone(freq * 2, 0.14, 'triangle', racing ? 0.055 : 0.04);
    if (this.step % 4 === 0) this.tone(this.root / 2, 0.3, 'sine', 0.09);
    if (this.step % 8 === 4) this.noise(0.05, 0.025, 6000, 5000);
    this.step++;
  }
}
