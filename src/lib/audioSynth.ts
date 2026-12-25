// Procedural Web Audio API synthesizer for built-in Studio Tracks

type SynthPreset = 'lofi' | 'midnight' | 'ambient' | 'bollywood';

const PRESET_CONFIGS: Record<
  SynthPreset,
  { notes: number[]; tempoMs: number; wave: OscillatorType; bassNote: number; filterHz: number }
> = {
  bollywood: {
    notes: [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66],
    tempoMs: 420,
    wave: 'triangle',
    bassNote: 130.81,
    filterHz: 1400,
  },
  lofi: {
    notes: [220.0, 261.63, 329.63, 392.0, 349.23, 293.66, 261.63, 246.94],
    tempoMs: 650,
    wave: 'sine',
    bassNote: 110.0,
    filterHz: 900,
  },
  midnight: {
    notes: [196.0, 246.94, 293.66, 369.99, 392.0, 329.63, 293.66, 246.94],
    tempoMs: 480,
    wave: 'sawtooth',
    bassNote: 98.0,
    filterHz: 1100,
  },
  ambient: {
    notes: [261.63, 329.63, 392.0, 493.88, 440.0, 392.0, 329.63, 293.66],
    tempoMs: 850,
    wave: 'sine',
    bassNote: 130.81,
    filterHz: 800,
  },
};

export class StudioSynthPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private playing = false;

  start(preset: SynthPreset, volume = 0.5): void {
    this.stop();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.value = volume * 0.25;
    this.gainNode.connect(this.ctx.destination);

    const cfg = PRESET_CONFIGS[preset];
    this.playing = true;
    this.step = 0;

    const triggerNote = () => {
      if (!this.playing || !this.ctx || !this.gainNode) return;
      const now = this.ctx.currentTime;
      const freq = cfg.notes[this.step % cfg.notes.length];

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = cfg.wave;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cfg.filterHz, now);

      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(0.7, now + 0.04);
      env.gain.exponentialRampToValueAtTime(0.001, now + cfg.tempoMs / 1000);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.gainNode);

      osc.start(now);
      osc.stop(now + cfg.tempoMs / 1000 + 0.05);

      if (this.step % 4 === 0) {
        const bass = this.ctx.createOscillator();
        const bassEnv = this.ctx.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(cfg.bassNote, now);
        bassEnv.gain.setValueAtTime(0.001, now);
        bassEnv.gain.exponentialRampToValueAtTime(0.55, now + 0.05);
        bassEnv.gain.exponentialRampToValueAtTime(0.001, now + (cfg.tempoMs * 3.2) / 1000);
        bass.connect(bassEnv);
        bassEnv.connect(this.gainNode);
        bass.start(now);
        bass.stop(now + (cfg.tempoMs * 3.5) / 1000);
      }

      this.step += 1;
    };

    triggerNote();
    this.timer = window.setInterval(triggerNote, cfg.tempoMs);
  }

  setVolume(volume: number): void {
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(volume * 0.25, this.ctx.currentTime);
    }
  }

  stop(): void {
    this.playing = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.gainNode = null;
  }
}

export class CallTonePlayer {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;

  start(mode: 'incoming' | 'ringback'): void {
    this.stop();
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    } catch {
      return;
    }

    const playPulse = () => {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const gain = this.ctx.createGain();
      gain.connect(this.ctx.destination);

      if (mode === 'incoming') {
        // Warm pleasant two-tone phone ring
        const notes = [659.25, 880.0];
        notes.forEach((freq, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.22);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.14, now + 0.04);
          gain.gain.linearRampToValueAtTime(0.001, now + 0.55);
          osc.connect(gain);
          osc.start(now + idx * 0.22);
          osc.stop(now + idx * 0.22 + 0.24);
        });
      } else {
        // Standard soft ringback tone
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.05);
        gain.gain.linearRampToValueAtTime(0.001, now + 0.9);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + 0.95);
      }
    };

    playPulse();
    this.timer = window.setInterval(playPulse, mode === 'incoming' ? 1800 : 2500);
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

