/**
 * Pleasant, soothing ambient soundscape for the Connected Name Cloud:
 *   - NO harsh continuous oscillator drone!
 *   - Soft filtered warm breeze whisper (pink-noise low-pass at 240 Hz)
 *   - Sparse, dreamy C-Major-9 / Pentatonic kalimba & harp plucks through a warm echo tail
 *   - Gentle marimba / water-drop pluck when clicking a name node
 */

const CALM_PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25]; // C4 D4 E4 G4 A4 C5 D5 E5

class CalmSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.delayNode = null;
    this.breezeNode = null;
    this.enabled = true;
    this.isAmbientActive = false;
    this.noteTimer = null;
    this.noteIdx = 0;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      // Warm soft echo loop for dreamy harp/kalimba tail
      this.delayNode = this.ctx.createDelay(1.0);
      this.delayNode.delayTime.setValueAtTime(0.42, this.ctx.currentTime);

      const feedback = this.ctx.createGain();
      feedback.gain.setValueAtTime(0.26, this.ctx.currentTime);

      const echoFilter = this.ctx.createBiquadFilter();
      echoFilter.type = "lowpass";
      echoFilter.frequency.setValueAtTime(750, this.ctx.currentTime);

      this.delayNode.connect(echoFilter);
      echoFilter.connect(feedback);
      feedback.connect(this.delayNode);
      echoFilter.connect(this.masterGain);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _startSoftBreeze(ctx) {
    if (this.breezeNode) return;
    // Generate 3 seconds of smooth pink noise looped through a deep warm low-pass filter
    const len = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.14;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(240, ctx.currentTime);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, ctx.currentTime);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start();
    this.breezeNode = src;
  }

  startAmbient() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (!this.isAmbientActive) {
      this.isAmbientActive = true;
      this._startSoftBreeze(ctx);
      this._startGentlePlucks();
    }
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.32, now, 0.6);
    this.playLensSwell();
  }

  stopAmbient() {
    if (!this.ctx || !this.isAmbientActive) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.35);
    if (this.noteTimer) {
      clearInterval(this.noteTimer);
      this.noteTimer = null;
    }
    const oldBreeze = this.breezeNode;
    this.breezeNode = null;
    this.isAmbientActive = false;
    setTimeout(() => {
      try { if (oldBreeze) oldBreeze.stop(); } catch (_) {}
    }, 900);
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (!this.enabled) this.stopAmbient();
    return this.enabled;
  }

  _playKalimbaNote(freq, peakGain = 0.09, decaySec = 1.8) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    // Subtle warm low-pass so there is zero harshness
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1100, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + 0.045);
    g.gain.exponentialRampToValueAtTime(0.0001, now + decaySec);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    if (this.delayNode) g.connect(this.delayNode);

    osc.start(now);
    osc.stop(now + decaySec + 0.06);
  }

  _startGentlePlucks() {
    if (this.noteTimer) clearInterval(this.noteTimer);
    // Pleasant peaceful arpeggio pattern (C4 -> G4 -> E5 -> D5 -> A4 -> C5)
    const pattern = [0, 3, 7, 6, 4, 5, 2, 3];
    this.noteTimer = setInterval(() => {
      if (!this.enabled || !this.isAmbientActive || !this.ctx || this.ctx.state !== "running") return;
      const freq = CALM_PENTATONIC[pattern[this.noteIdx % pattern.length]];
      this.noteIdx++;
      this._playKalimbaNote(freq, 0.075, 2.2);
    }, 3600);
  }

  playLensSwell() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    // Soft warm C-Major-9 harp arpeggio (C4, E4, G4, D5)
    [261.63, 329.63, 392.0, 587.33].forEach((f, idx) => {
      setTimeout(() => {
        if (this.enabled && this.isAmbientActive) this._playKalimbaNote(f, 0.07, 1.8);
      }, idx * 150);
    });
  }

  playNodeClick(rank = 10) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    // Soft single wooden marimba / water-drop pluck
    const idx = Math.abs(Number(rank) || 0) % CALM_PENTATONIC.length;
    this._playKalimbaNote(CALM_PENTATONIC[idx], 0.085, 0.65);
  }
}

export const mysteryAudio = new CalmSoundEngine();
