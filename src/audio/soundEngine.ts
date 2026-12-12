const STORAGE_MUTED_KEY = 'sequence.sound.muted';
const STORAGE_HAPTICS_KEY = 'sequence.sound.haptics';

// Warm D-major pentatonic steps (D4, F#4, A4, B4, D5) for 5-chip sequence domino wave
const SEQUENCE_SCALE_HZ = [293.66, 369.99, 440.0, 493.88, 587.33] as const;

export interface SoundEngine {
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  isHapticsEnabled(): boolean;
  setHapticsEnabled(enabled: boolean): void;
  unlock(): void;
  playCardSelect(): void;
  playCardSnap(): void;
  playChipClack(): void;
  playJackRemove(): void;
  playDeadSwap(): void;
  playSequenceNote(index: number): void;
  playSequenceComplete(): void;
  playVictoryFanfare(): void;
  playTurnAlert(): void;
  playTickWarning(): void;
  playBanterPop(): void;
  playNudge(): void;
  playSoundboard(id: string): void;
}

type AudioContextConstructor = typeof AudioContext;

function readBoolStorage(key: string, fallback: boolean): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function writeBoolStorage(key: string, value: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

function getAudioContextClass(): AudioContextConstructor | null {
  if (typeof globalThis === 'undefined') return null;
  const scope = globalThis as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function triggerHaptic(ms: number | number[], enabled: boolean): void {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported or blocked vibration
  }
}

class TabletopSoundEngine implements SoundEngine {
  private muted: boolean = readBoolStorage(STORAGE_MUTED_KEY, false);
  private hapticsEnabled: boolean = readBoolStorage(STORAGE_HAPTICS_KEY, true);
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private ensureContext(): { ctx: AudioContext; out: AudioNode } | null {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        const gain = this.ctx.createGain();
        gain.gain.value = 0.78;

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 12;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.16;

        gain.connect(compressor);
        compressor.connect(this.ctx.destination);
        this.masterGain = gain;
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    return this.masterGain ? { ctx: this.ctx, out: this.masterGain } : null;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playFilteredNoise(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      startTime: number;
      duration: number;
      filterType: BiquadFilterType;
      freqStart: number;
      freqEnd?: number;
      q?: number;
      peakGain: number;
    },
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(opts.freqStart, opts.startTime);
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.freqEnd),
        opts.startTime + opts.duration,
      );
    }
    filter.Q.value = opts.q ?? 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    src.start(opts.startTime);
    src.stop(opts.startTime + opts.duration + 0.01);
  }

  private playTone(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      startTime: number;
      duration: number;
      type: OscillatorType;
      freqStart: number;
      freqEnd?: number;
      peakGain: number;
      attack?: number;
      lowpassHz?: number;
    },
  ): void {
    const osc = ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freqStart, opts.startTime);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd),
        opts.startTime + opts.duration,
      );
    }

    const gain = ctx.createGain();
    const attack = opts.attack ?? 0.005;
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    if (opts.lowpassHz) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(opts.lowpassHz, opts.startTime);
      osc.connect(lp);
      lp.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(out);
    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.duration + 0.015);
  }

  private playMarimbaVoice(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    volume: number,
  ): void {
    // Warm wooden fundamental
    this.playTone(ctx, out, {
      startTime,
      duration,
      type: 'sine',
      freqStart: freq,
      peakGain: volume,
      attack: 0.006,
    });
    // Marimba 4x mallet overtone transient
    this.playTone(ctx, out, {
      startTime,
      duration: Math.min(0.065, duration * 0.25),
      type: 'sine',
      freqStart: freq * 3.98,
      peakGain: volume * 0.22,
      attack: 0.002,
    });
    // Mellow brass/wood body fifth-filtered warmth
    this.playTone(ctx, out, {
      startTime,
      duration: duration * 0.85,
      type: 'triangle',
      freqStart: freq,
      peakGain: volume * 0.28,
      attack: 0.012,
      lowpassHz: Math.min(1800, freq * 2.4),
    });
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    writeBoolStorage(STORAGE_MUTED_KEY, muted);
  }

  isHapticsEnabled(): boolean {
    return this.hapticsEnabled;
  }

  setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled;
    writeBoolStorage(STORAGE_HAPTICS_KEY, enabled);
  }

  unlock(): void {
    const ready = this.ensureContext();
    if (!ready) return;
    try {
      const silent = ready.ctx.createBuffer(1, 1, ready.ctx.sampleRate);
      const src = ready.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ready.out);
      src.start(0);
    } catch {
      // Safe no-op
    }
  }

  playCardSelect(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Smooth, subtle luxury card lift: soft warm sine pop + gentle paper brush
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.048,
      type: 'sine',
      freqStart: 460,
      freqEnd: 590,
      peakGain: 0.065,
      attack: 0.005,
    });
    this.playFilteredNoise(ctx, out, {
      startTime: now,
      duration: 0.036,
      filterType: 'lowpass',
      freqStart: 1050,
      freqEnd: 720,
      peakGain: 0.038,
    });
  }

  playCardSnap(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Crisp linen snap onto baize felt
    this.playFilteredNoise(ctx, out, {
      startTime: now,
      duration: 0.026,
      filterType: 'bandpass',
      freqStart: 3200,
      freqEnd: 2200,
      q: 1.6,
      peakGain: 0.22,
    });
    this.playFilteredNoise(ctx, out, {
      startTime: now + 0.012,
      duration: 0.045,
      filterType: 'lowpass',
      freqStart: 950,
      q: 0.9,
      peakGain: 0.16,
    });
    this.playTone(ctx, out, {
      startTime: now + 0.01,
      duration: 0.055,
      type: 'sine',
      freqStart: 195,
      freqEnd: 105,
      peakGain: 0.11,
      attack: 0.002,
    });
  }

  playChipClack(): void {
    triggerHaptic(10, this.hapticsEnabled);
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;
    // Slight natural pitch variation (±4%) so consecutive plastic chips feel physical
    const jitter = 0.96 + Math.random() * 0.08;

    // Subtle molded ABS plastic chip landing onto a laminated Sequence board:
    // 1. Crisp, dry plastic-edge contact transient
    this.playFilteredNoise(ctx, out, {
      startTime: now,
      duration: 0.014,
      filterType: 'bandpass',
      freqStart: 3650 * jitter,
      freqEnd: 2350 * jitter,
      q: 2.4,
      peakGain: 0.11,
    });
    // 2. Short hollow plastic shell resonance (two damped inharmonic modes)
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.022,
      type: 'triangle',
      freqStart: 1920 * jitter,
      freqEnd: 1710 * jitter,
      peakGain: 0.068,
      attack: 0.001,
    });
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.015,
      type: 'sine',
      freqStart: 3380 * jitter,
      freqEnd: 3120 * jitter,
      peakGain: 0.038,
      attack: 0.001,
    });
    // 3. Soft laminated board tap (light, never boomy)
    this.playTone(ctx, out, {
      startTime: now + 0.001,
      duration: 0.03,
      type: 'sine',
      freqStart: 270 * jitter,
      freqEnd: 138 * jitter,
      peakGain: 0.065,
      attack: 0.001,
    });
    // 4. Tiny secondary plastic micro-settle tick as chip lies flat
    this.playFilteredNoise(ctx, out, {
      startTime: now + 0.024,
      duration: 0.012,
      filterType: 'bandpass',
      freqStart: 2550 * jitter,
      freqEnd: 1950 * jitter,
      q: 2.2,
      peakGain: 0.048,
    });
    this.playTone(ctx, out, {
      startTime: now + 0.024,
      duration: 0.014,
      type: 'sine',
      freqStart: 2180 * jitter,
      freqEnd: 1980 * jitter,
      peakGain: 0.03,
      attack: 0.001,
    });
  }

  playJackRemove(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Sharp metallic brass/blade pluck for One-Eyed Jack chip capture
    this.playFilteredNoise(ctx, out, {
      startTime: now,
      duration: 0.028,
      filterType: 'highpass',
      freqStart: 3600,
      q: 1.3,
      peakGain: 0.16,
    });
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.13,
      type: 'triangle',
      freqStart: 780,
      freqEnd: 740,
      peakGain: 0.13,
      attack: 0.002,
      lowpassHz: 3200,
    });
    this.playTone(ctx, out, {
      startTime: now + 0.008,
      duration: 0.11,
      type: 'sine',
      freqStart: 1560,
      peakGain: 0.09,
      attack: 0.002,
    });
    this.playTone(ctx, out, {
      startTime: now + 0.012,
      duration: 0.09,
      type: 'sine',
      freqStart: 2340,
      peakGain: 0.055,
      attack: 0.002,
    });
  }

  playDeadSwap(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Crisp double-slide: discard dead card, then draw fresh card
    this.playFilteredNoise(ctx, out, {
      startTime: now,
      duration: 0.075,
      filterType: 'bandpass',
      freqStart: 1700,
      freqEnd: 2600,
      q: 1.5,
      peakGain: 0.17,
    });
    this.playFilteredNoise(ctx, out, {
      startTime: now + 0.095,
      duration: 0.068,
      filterType: 'bandpass',
      freqStart: 2300,
      freqEnd: 3300,
      q: 1.7,
      peakGain: 0.2,
    });
    this.playTone(ctx, out, {
      startTime: now + 0.1,
      duration: 0.048,
      type: 'sine',
      freqStart: 220,
      freqEnd: 135,
      peakGain: 0.09,
      attack: 0.002,
    });
  }

  playSequenceNote(index: number): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const clamped = Math.max(0, Math.min(SEQUENCE_SCALE_HZ.length - 1, Math.floor(index)));
    const freq = SEQUENCE_SCALE_HZ[clamped];
    this.playMarimbaVoice(ctx, out, freq, ctx.currentTime, 0.34, 0.22);
  }

  playSequenceComplete(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Warm D-major9 brass/marimba harmonic flourish
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, i) => {
      this.playMarimbaVoice(ctx, out, freq, now + i * 0.06, 0.56, 0.16);
    });
    // Gentle warm low root pad
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.65,
      type: 'triangle',
      freqStart: 146.83,
      peakGain: 0.11,
      attack: 0.025,
      lowpassHz: 460,
    });
  }

  playVictoryFanfare(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Triumphant Monte Carlo brass & marimba fanfare
    const motif: readonly [number, number, number][] = [
      [293.66, 0.0, 0.22],
      [440.0, 0.11, 0.22],
      [587.33, 0.22, 0.26],
      [739.99, 0.36, 0.95],
      [880.0, 0.42, 0.95],
      [1174.66, 0.48, 1.05],
    ];

    for (const [freq, offset, dur] of motif) {
      this.playMarimbaVoice(ctx, out, freq, now + offset, dur, 0.17);
    }

    // Warm sustained bass chord anchor (D3 + A3)
    this.playTone(ctx, out, {
      startTime: now + 0.35,
      duration: 1.15,
      type: 'triangle',
      freqStart: 146.83,
      peakGain: 0.13,
      attack: 0.035,
      lowpassHz: 520,
    });
    this.playTone(ctx, out, {
      startTime: now + 0.38,
      duration: 1.1,
      type: 'triangle',
      freqStart: 220.0,
      peakGain: 0.09,
      attack: 0.04,
      lowpassHz: 680,
    });
  }

  playTurnAlert(): void {
    // Distinct double-pulse so you can feel it is your turn
    triggerHaptic([70, 60, 110], this.hapticsEnabled);
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Gentle warm dual-note chime (F#5 -> A5)
    this.playMarimbaVoice(ctx, out, 739.99, now, 0.22, 0.11);
    this.playMarimbaVoice(ctx, out, 880.0, now + 0.09, 0.32, 0.12);
  }

  playTickWarning(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Quiet mechanical watch-escapement tick
    this.playFilteredNoise(ctx, out, {
      startTime: now,
      duration: 0.014,
      filterType: 'bandpass',
      freqStart: 2400,
      q: 3.0,
      peakGain: 0.08,
    });
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.018,
      type: 'sine',
      freqStart: 1180,
      peakGain: 0.04,
      attack: 0.001,
    });
  }

  playBanterPop(): void {
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Warm organic cork/bubble tap
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.052,
      type: 'sine',
      freqStart: 370,
      freqEnd: 510,
      peakGain: 0.1,
      attack: 0.004,
    });
  }

  playNudge(): void {
    triggerHaptic(14, this.hapticsEnabled);
    if (this.muted) return;
    const ready = this.ensureContext();
    if (!ready) return;
    const { ctx, out } = ready;
    const now = ctx.currentTime;

    // Polite double felt-table knock
    this.playTone(ctx, out, {
      startTime: now,
      duration: 0.065,
      type: 'sine',
      freqStart: 195,
      freqEnd: 115,
      peakGain: 0.16,
      attack: 0.002,
    });
    this.playTone(ctx, out, {
      startTime: now + 0.115,
      duration: 0.068,
      type: 'sine',
      freqStart: 215,
      freqEnd: 120,
      peakGain: 0.18,
      attack: 0.002,
    });
  }

  private readonly soundboardCache = new Map<string, HTMLAudioElement>();

  playSoundboard(id: string): void {
    if (this.muted) return;
    const allowed = new Set([
      'airhorn',
      'bruh',
      'sad-trombone',
      'vine-boom',
      'rimshot',
      'dramatic',
      'evil-laugh',
      'applause',
      'chicken-scream',
    ]);
    if (!allowed.has(id)) {
      this.playBanterPop();
      return;
    }

    if (typeof Audio === 'undefined') {
      return;
    }

    try {
      const base = (import.meta.env?.BASE_URL ?? './').replace(/\/+$/, '');
      const src = `${base}/sounds/${id}.mp3`;
      let baseEl = this.soundboardCache.get(id);
      if (!baseEl) {
        baseEl = new Audio(src);
        baseEl.preload = 'auto';
        this.soundboardCache.set(id, baseEl);
      }
      const clip = baseEl.cloneNode(true) as HTMLAudioElement;
      clip.volume = 0.72;
      void clip.play().catch(() => {
        // Autoplay may be blocked until first user tap; ignore silently
      });
    } catch {
      this.playBanterPop();
    }
  }
}

export const soundEngine: SoundEngine = new TabletopSoundEngine();
