export class SpaceAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.humGain = null;
    this.windGain = null;
    this.droneGain = null;

    this.ambientEnabled = false;
    this.sfxEnabled = true;
    this.levels = {
      hum: 0.45,
      wind: 0.3,
      drone: 0.38
    };
    this.initialized = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this.initialized) {
      this._buildGraph();
      this.initialized = true;
    }
    return this.ctx;
  }

  _createNoiseBuffer(type) {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (type === "brown") {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.1;
      }
    } else {
      // Pink noise approximation
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
        b6 = white * 0.115926;
      }
    }

    // Smooth loop seam
    const fade = Math.floor(sampleRate * 0.08);
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      data[i] *= w;
      data[length - 1 - i] *= w;
    }
    return buffer;
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(ctx.destination);

    // 1. Cabin Hum (brown noise -> lowpass 115Hz + LFO)
    const humSource = ctx.createBufferSource();
    humSource.buffer = this._createNoiseBuffer("brown");
    humSource.loop = true;

    const humFilter = ctx.createBiquadFilter();
    humFilter.type = "lowpass";
    humFilter.frequency.value = 115;

    const humLfo = ctx.createOscillator();
    humLfo.frequency.value = 0.08;
    const humLfoGain = ctx.createGain();
    humLfoGain.gain.value = 18;
    humLfo.connect(humLfoGain).connect(humFilter.frequency);

    this.humGain = ctx.createGain();
    this.humGain.gain.value = this.levels.hum * 0.42;

    humSource.connect(humFilter).connect(this.humGain).connect(this.masterGain);
    humSource.start();
    humLfo.start();

    // 2. Solar Wind (pink noise -> bandpass 650Hz + slow sweep)
    const windSource = ctx.createBufferSource();
    windSource.buffer = this._createNoiseBuffer("pink");
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 650;
    windFilter.Q.value = 1.4;

    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.045;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 240;
    windLfo.connect(windLfoGain).connect(windFilter.frequency);

    this.windGain = ctx.createGain();
    this.windGain.gain.value = this.levels.wind * 0.25;

    windSource.connect(windFilter).connect(this.windGain).connect(this.masterGain);
    windSource.start();
    windLfo.start();

    // 3. Space Drone (D2, A2, E3, F#3 open Dmaj9 pad)
    const freqs = [73.42, 110.0, 164.81, 185.0];
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 300;

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = this.levels.drone * 0.16;
    droneFilter.connect(this.droneGain).connect(this.masterGain);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.value = f;
      osc.detune.value = (idx - 1.5) * 4;
      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 0.26;
      osc.connect(voiceGain).connect(droneFilter);
      osc.start();
    });
  }

  setAmbientEnabled(enabled) {
    this.ambientEnabled = Boolean(enabled);
    if (this.ambientEnabled) {
      this.ensureContext();
    }
    if (!this.ctx || !this.masterGain) return;
    const target = this.ambientEnabled ? 0.9 : 0.0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.35);
  }

  setChannelLevel(channel, value) {
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    this.levels[channel] = v;
    if (!this.ctx || !this.initialized) return;

    const now = this.ctx.currentTime;
    if (channel === "hum" && this.humGain) {
      this.humGain.gain.setTargetAtTime(v * 0.42, now, 0.08);
    } else if (channel === "wind" && this.windGain) {
      this.windGain.gain.setTargetAtTime(v * 0.25, now, 0.08);
    } else if (channel === "drone" && this.droneGain) {
      this.droneGain.gain.setTargetAtTime(v * 0.16, now, 0.08);
    }
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = Boolean(enabled);
  }

  playClick() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playIgnite() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(293.66, now + 0.75);

    overtone.type = "triangle";
    overtone.frequency.setValueAtTime(220, now);
    overtone.frequency.exponentialRampToValueAtTime(440, now + 0.75);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);

    osc.connect(gain);
    overtone.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 1.1);
    overtone.stop(now + 1.1);
  }

  playDriftAlert() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [0, 0.24].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 390, now + offset);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.075, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.22);
    });
  }

  playArrival() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes = [293.66, 369.99, 440.0, 554.37, 659.25];
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.75);

      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 1.8);
    });
  }
}
