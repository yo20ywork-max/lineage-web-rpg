export type SfxKind =
  | 'slash'
  | 'arrow'
  | 'fireball'
  | 'heal'
  | 'potion'
  | 'loot'
  | 'enchant_ok'
  | 'enchant_fail'
  | 'level_up'
  | 'teleport'
  | 'polymorph'
  | 'red_drop'
  | 'ui_click';

const STORAGE_MUTE_KEY = 'lineage_audio_muted';
const STORAGE_VOL_KEY = 'lineage_audio_vol';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmTimer: number | null = null;
  private muted = false;
  private volume = 0.55;
  private bgmRunning = false;
  private lastPlayed = new Map<SfxKind, number>();

  constructor() {
    try {
      this.muted = window.localStorage.getItem(STORAGE_MUTE_KEY) === '1';
      const savedVol = Number(window.localStorage.getItem(STORAGE_VOL_KEY));
      if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
        this.volume = savedVol;
      }
    } catch {
      // Ignore restricted storage
    }
    // Browsers keep AudioContext suspended until a user gesture; keep retrying on every gesture.
    const gesture = () => this.unlock();
    for (const ev of ['pointerdown', 'mousedown', 'touchend', 'keydown', 'click']) {
      window.addEventListener(ev, gesture, { capture: true, passive: true });
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(STORAGE_MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore
    }
    this.syncGain();
    if (!this.muted) this.unlock();
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    try {
      window.localStorage.setItem(STORAGE_VOL_KEY, String(this.volume));
    } catch {
      // Ignore
    }
    this.syncGain();
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.14;
      this.bgmGain.connect(this.masterGain);
      this.syncGain();
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => undefined);
    }
    if (!this.bgmRunning) {
      this.startAmbientBgm();
    }
  }

  private syncGain(): void {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
  }

  private startAmbientBgm(): void {
    if (this.bgmRunning) return;
    this.bgmRunning = true;
    // Slow dark-medieval Dorian minor ambient chord progression (D minor -> C -> Bb -> A)
    const chords = [
      [146.83, 174.61, 220.0, 293.66],
      [130.81, 164.81, 196.0, 261.63],
      [116.54, 146.83, 174.61, 233.08],
      [110.0, 138.59, 164.81, 220.0],
    ];
    let step = 0;

    const triggerPad = () => {
      if (!this.ctx || !this.bgmGain || this.muted) return;
      const now = this.ctx.currentTime;
      const chord = chords[step % chords.length];
      step++;
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const env = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.09, now + 1.8);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 5.8);
        osc.connect(filter);
        filter.connect(env);
        env.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 6.0);
      }
    };

    triggerPad();
    this.bgmTimer = window.setInterval(triggerPad, 5600);
  }

  public stop(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.bgmRunning = false;
  }

  public play(kind: SfxKind): void {
    if (this.muted) return;
    this.unlock();
    const c = this.ctx;
    if (!c) return;
    if (c.state === 'running') {
      this.playNow(kind);
      return;
    }
    // AudioContext.resume() is async: only schedule nodes after it has actually resumed.
    void c
      .resume()
      .then(() => {
        if (c.state === 'running' && !this.muted) this.playNow(kind);
      })
      .catch(() => undefined);
  }

  private playNow(kind: SfxKind): void {
    if (!this.ctx || !this.masterGain) return;

    const nowMs = performance.now();
    const minGap = kind === 'slash' || kind === 'arrow' ? 75 : 50;
    if (nowMs - (this.lastPlayed.get(kind) ?? 0) < minGap) return;
    this.lastPlayed.set(kind, nowMs);

    const ctx = this.ctx;
    const out = this.masterGain;
    const t = ctx.currentTime;

    switch (kind) {
      case 'slash': {
        // Metallic blade swish + steel ring
        this.noiseBurst(ctx, out, t, 0.11, 2200, 'bandpass', 0.22);
        this.tone(ctx, out, t, 'triangle', 680, 210, 0.1, 0.16);
        break;
      }
      case 'arrow': {
        // Bowstring twang + high air zip
        this.tone(ctx, out, t, 'sawtooth', 320, 140, 0.08, 0.14);
        this.noiseBurst(ctx, out, t + 0.02, 0.09, 3600, 'highpass', 0.16);
        break;
      }
      case 'fireball': {
        // Deep ignition whoosh + low boom
        this.noiseBurst(ctx, out, t, 0.34, 480, 'lowpass', 0.36);
        this.tone(ctx, out, t, 'sawtooth', 160, 48, 0.34, 0.28);
        break;
      }
      case 'heal': {
        // Warm sacred harp triad
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.tone(ctx, out, t + idx * 0.055, 'sine', f, f * 1.01, 0.28, 0.14);
        });
        break;
      }
      case 'potion': {
        // Crisp glass gulp chime
        this.tone(ctx, out, t, 'sine', 380, 620, 0.09, 0.18);
        this.tone(ctx, out, t + 0.07, 'sine', 540, 860, 0.11, 0.15);
        break;
      }
      case 'loot': {
        // Metallic gold coin clink
        this.tone(ctx, out, t, 'sine', 1568, 1568, 0.12, 0.18);
        this.tone(ctx, out, t + 0.06, 'sine', 2093, 2093, 0.18, 0.16);
        break;
      }
      case 'enchant_ok': {
        // Triumphant brass fanfare arpeggio
        [440, 554.37, 659.25, 880].forEach((f, idx) => {
          this.tone(ctx, out, t + idx * 0.08, 'triangle', f, f, 0.38, 0.22);
        });
        break;
      }
      case 'enchant_fail': {
        // Shattering crystal + ominous low dissonance
        this.noiseBurst(ctx, out, t, 0.28, 1800, 'highpass', 0.32);
        this.tone(ctx, out, t, 'sawtooth', 220, 72, 0.42, 0.26);
        this.tone(ctx, out, t + 0.05, 'sawtooth', 207, 64, 0.42, 0.22);
        break;
      }
      case 'level_up': {
        [392, 493.88, 587.33, 783.99, 987.77].forEach((f, idx) => {
          this.tone(ctx, out, t + idx * 0.09, 'triangle', f, f, 0.45, 0.22);
        });
        break;
      }
      case 'teleport': {
        // Shimmering spatial warp sweep
        this.tone(ctx, out, t, 'sine', 340, 1280, 0.32, 0.2);
        this.tone(ctx, out, t + 0.05, 'triangle', 510, 1520, 0.28, 0.14);
        break;
      }
      case 'polymorph': {
        // Dark arcane transformation swell
        this.tone(ctx, out, t, 'sawtooth', 180, 440, 0.35, 0.18);
        this.tone(ctx, out, t + 0.1, 'triangle', 360, 720, 0.32, 0.18);
        break;
      }
      case 'red_drop': {
        // Crimson warning bell
        this.tone(ctx, out, t, 'square', 311, 220, 0.38, 0.24);
        this.tone(ctx, out, t + 0.14, 'square', 233, 146, 0.42, 0.22);
        break;
      }
      case 'ui_click': {
        this.tone(ctx, out, t, 'triangle', 520, 340, 0.045, 0.12);
        break;
      }
    }
  }

  private tone(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private noiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType,
    peakGain: number,
  ): void {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, startTime);
    const env = ctx.createGain();
    env.gain.setValueAtTime(peakGain, startTime);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }
}

export const audio = new AudioManager();
