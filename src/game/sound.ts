export class SoundFX {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('fruit-pack-muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem('fruit-pack-muted', muted ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTap(): void {
    this.tone(420, 680, 0.09, 'triangle', 0.09);
  }

  playBlocked(): void {
    this.tone(175, 110, 0.13, 'sawtooth', 0.06);
  }

  playChute(): void {
    this.tone(300, 440, 0.08, 'sine', 0.05, 0.06);
  }

  playReveal(): void {
    this.tone(320, 620, 0.11, 'triangle', 0.08, 0);
    this.tone(660, 880, 0.09, 'sine', 0.06, 0.05);
  }

  playUndo(): void {
    this.tone(540, 340, 0.11, 'triangle', 0.07, 0);
  }

  playMagnet(): void {
    this.tone(340, 740, 0.16, 'sine', 0.08, 0);
    this.tone(520, 1020, 0.16, 'triangle', 0.07, 0.06);
  }

  playPack(): void {
    this.tone(523.25, 523.25, 0.11, 'triangle', 0.09, 0);
    this.tone(659.25, 659.25, 0.12, 'triangle', 0.09, 0.06);
    this.tone(783.99, 1046.5, 0.18, 'triangle', 0.1, 0.12);
  }

  playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n, 0.18, 'triangle', 0.1, idx * 0.08);
    });
  }

  playLose(): void {
    this.tone(320, 240, 0.16, 'sawtooth', 0.06, 0);
    this.tone(240, 150, 0.24, 'sawtooth', 0.06, 0.14);
  }
}
