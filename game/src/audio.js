// Synthesised sound: engine hum tied to throttle, wind with speed, chimes
// for rings and lanterns. No audio files, everything is WebAudio.

export class SoundDeck {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, gain follows throttle.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.oscA = ctx.createOscillator();
    this.oscB = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscB.type = 'square';
    this.oscA.frequency.value = 62;
    this.oscB.frequency.value = 93;
    this.oscA.connect(filter);
    this.oscB.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.oscA.start();
    this.oscB.start();

    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.wind = ctx.createBufferSource();
    this.wind.buffer = buffer;
    this.wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.wind.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    this.wind.start();
  }

  update(state) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const flying = state.phase === 'flying';
    const engine = flying && !this.muted ? 0.05 + state.throttle * 0.11 : 0;
    this.engineGain.gain.setTargetAtTime(engine, t, 0.12);
    this.oscA.frequency.setTargetAtTime(52 + state.throttle * 74, t, 0.1);
    this.oscB.frequency.setTargetAtTime(78 + state.throttle * 112, t, 0.1);
    const wind = flying && !this.muted ? Math.min(0.16, state.speed / 620) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.2);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  event(name) {
    if (!this.ctx) return;
    if (name === 'ring') { this.tone(880, 0.35); this.tone(1318, 0.45, 'sine', 0.14, 0.07); }
    else if (name === 'ringCentre') { [880, 1108, 1318, 1760].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.15, i * 0.07)); }
    else if (name === 'lantern') this.tone(1567, 0.3, 'triangle', 0.13);
    else if (name === 'miss') this.tone(220, 0.35, 'triangle', 0.14);
    else if (name === 'landed') { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.16, i * 0.13)); }
    else if (name === 'crash') { this.tone(96, 0.8, 'sawtooth', 0.22); this.tone(64, 1.0, 'square', 0.16, 0.08); }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
