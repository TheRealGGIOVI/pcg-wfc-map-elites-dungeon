/**
 * Zero-dependency procedural Web Audio API synthesizer for WFC collapse ticks,
 * MAP-Elites discoveries, arcane combat, and roguelike feedback.
 */
class SynthAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playCollapseTick(entropyNormalized: number): void {
    const freq = 320 + (1 - Math.min(1, entropyNormalized)) * 560;
    this.tone(freq, freq * 1.15, 0.045, 'triangle', 0.04);
  }

  playEliteFound(): void {
    this.tone(520, 880, 0.14, 'sine', 0.07);
  }

  playBolt(): void {
    this.tone(760, 260, 0.11, 'sawtooth', 0.07);
  }

  playDash(): void {
    this.tone(240, 620, 0.12, 'triangle', 0.09);
  }

  playHit(): void {
    this.tone(180, 65, 0.18, 'square', 0.10);
  }

  playPickup(): void {
    this.tone(660, 1100, 0.13, 'sine', 0.08);
  }

  playKey(): void {
    this.tone(523, 784, 0.16, 'triangle', 0.11);
    setTimeout(() => this.tone(784, 1046, 0.22, 'sine', 0.11), 90);
  }

  playWin(): void {
    [523, 659, 784, 1046].forEach((f, idx) => {
      setTimeout(() => this.tone(f, f * 1.05, 0.22, 'triangle', 0.10), idx * 90);
    });
  }

  playFail(): void {
    [320, 250, 170].forEach((f, idx) => {
      setTimeout(() => this.tone(f, f * 0.85, 0.24, 'sawtooth', 0.09), idx * 110);
    });
  }
}

export const synthAudio = new SynthAudio();
