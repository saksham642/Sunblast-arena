import type { WeaponId } from './shared/types';

export class ArenaAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  playShot(weapon: WeaponId, distanceScale = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const vol = Math.max(0.05, Math.min(0.42, 0.34 * distanceScale));

    if (weapon === 'pulse') {
      // Realistic tactical rifle crack: sharp supersonic transient + gunpowder body + sub punch
      this.playNoiseBurst(ctx, 0.045, vol * 1.15, 2900 * pitchJitter, 'highpass');
      this.playNoiseBurst(ctx, 0.11, vol * 0.95, 950 * pitchJitter, 'bandpass');
      this.playPunchTransient(ctx, 185 * pitchJitter, 46, 0.085, vol * 0.9);
    } else if (weapon === 'scatter') {
      // Heavy 12-gauge shotgun boom: wide explosive blast + deep chest thump + tail
      this.playNoiseBurst(ctx, 0.075, vol * 1.3, 1800 * pitchJitter, 'highpass');
      this.playNoiseBurst(ctx, 0.24, vol * 1.25, 480 * pitchJitter, 'lowpass');
      this.playPunchTransient(ctx, 135 * pitchJitter, 34, 0.18, vol * 1.25);
    } else {
      // High-caliber sniper crack: blistering muzzle report + booming sub + crisp bolt ring
      this.playNoiseBurst(ctx, 0.06, vol * 1.35, 3400 * pitchJitter, 'highpass');
      this.playNoiseBurst(ctx, 0.26, vol * 1.05, 820 * pitchJitter, 'bandpass');
      this.playPunchTransient(ctx, 210 * pitchJitter, 38, 0.22, vol * 1.15);
    }
  }

  playScope(entering: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(entering ? 520 : 410, now);
    o.frequency.exponentialRampToValueAtTime(entering ? 760 : 290, now + 0.045);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.055);
  }

  private playPunchTransient(
    ctx: AudioContext,
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
  ): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  playHitConfirm(headshot: boolean, ko: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = headshot ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(headshot ? 1320 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1760 : 1040, now + 0.065);
    gain.gain.setValueAtTime(headshot ? 0.24 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);

    if (ko) {
      // Cheerful arcade tag-out chime chord
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        const t = now + i * 0.045;
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.19);
      });
    }
  }

  playDamaged(ko: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(ko ? 190 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(ko ? 58 : 75, now + (ko ? 0.36 : 0.14));
    gain.gain.setValueAtTime(ko ? 0.25 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (ko ? 0.38 : 0.15));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (ko ? 0.4 : 0.16));
  }

  playJump(isPad = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isPad ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isPad ? 220 : 170, now);
    osc.frequency.exponentialRampToValueAtTime(isPad ? 880 : 340, now + (isPad ? 0.28 : 0.11));
    gain.gain.setValueAtTime(isPad ? 0.22 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isPad ? 0.3 : 0.12));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isPad ? 0.32 : 0.13));
  }

  playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      const t = now + idx * 0.055;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.17);
    });
  }

  playReload(done = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(done ? 720 : 380, now);
    o.frequency.exponentialRampToValueAtTime(done ? 980 : 260, now + 0.06);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.08);
  }

  playFootstep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playNoiseBurst(ctx, 0.04, 0.045, 420 + Math.random() * 140);
  }

  playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      const t = now + i * 0.09;
      o.frequency.setValueAtTime(n, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.4);
    });
  }

  private playNoiseBurst(
    ctx: AudioContext,
    duration: number,
    volume: number,
    filterHz: number,
    filterType: BiquadFilterType = 'bandpass',
  ): void {
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.5);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterHz;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  }
}
