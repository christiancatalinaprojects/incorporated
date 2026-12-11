/**
 * Code-generated sound effects (D-080): original synthesized blips, no audio files and no
 * third-party assets. Presentation only — never reads or advances gameplay RNG (noise uses
 * its own Math.random buffer, created once). Music remains undecided (D-008).
 */
import type { Settings } from './settings';

export type Sfx = 'hit' | 'crit' | 'ko' | 'heal' | 'telegraph' | 'phase' | 'summon' | 'click' | 'buy' | 'payday' | 'victory' | 'defeat' | 'levelup' | 'error';

const MIN_GAP_MS: Partial<Record<Sfx, number>> = { hit: 55, heal: 120, crit: 90, click: 40, summon: 200 };

export class SoundBoard {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last = new Map<Sfx, number>();

  constructor(private settings: () => Settings) {}

  /** Browsers only allow audio after a user gesture; call from any click handler. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 0.4);
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1; // cosmetic only
  }

  play(kind: Sfx): void {
    const s = this.settings();
    if (!this.ctx || !this.master || s.muted) return;
    const vol = (s.masterVolume / 100) * (s.sfxVolume / 100);
    if (vol <= 0) return;
    const now = performance.now();
    const gap = MIN_GAP_MS[kind] ?? 0;
    if (now - (this.last.get(kind) ?? -1e9) < gap) return;
    this.last.set(kind, now);
    this.master.gain.value = vol * 0.5;
    const t = this.ctx.currentTime;
    switch (kind) {
      case 'hit': return this.thump(t, 140, 0.07, 0.5), this.burst(t, 0.04, 0.25, 1800);
      case 'crit': return this.thump(t, 110, 0.12, 0.8), this.burst(t, 0.08, 0.5, 2600), this.tone(t + 0.02, 880, 0.08, 'square', 0.15);
      case 'ko': return this.slide(t, 520, 90, 0.45, 'sawtooth', 0.35);
      case 'heal': return this.tone(t, 660, 0.08, 'sine', 0.25), this.tone(t + 0.07, 990, 0.12, 'sine', 0.2);
      case 'telegraph': return this.tone(t, 440, 0.12, 'square', 0.3), this.tone(t + 0.18, 440, 0.12, 'square', 0.3), this.tone(t + 0.36, 330, 0.25, 'square', 0.3);
      case 'phase': return this.slide(t, 180, 720, 0.5, 'sawtooth', 0.35), this.thump(t + 0.45, 90, 0.25, 0.9);
      case 'summon': return this.tone(t, 523, 0.07, 'triangle', 0.25), this.tone(t + 0.08, 659, 0.07, 'triangle', 0.25), this.tone(t + 0.16, 784, 0.1, 'triangle', 0.25);
      case 'click': return this.tone(t, 1200, 0.025, 'square', 0.08);
      case 'buy': return this.tone(t, 988, 0.06, 'square', 0.18), this.tone(t + 0.07, 1319, 0.12, 'square', 0.18);
      case 'payday': return [0, 0.08, 0.16, 0.3].forEach((d, i) => this.tone(t + d, [784, 988, 1175, 1568][i]!, 0.12, 'triangle', 0.25)), this.burst(t + 0.3, 0.25, 0.15, 6000);
      case 'levelup': return [0, 0.07, 0.14].forEach((d, i) => this.tone(t + d, [523, 784, 1047][i]!, 0.1, 'square', 0.18));
      case 'victory': return [0, 0.12, 0.24, 0.42].forEach((d, i) => this.tone(t + d, [523, 659, 784, 1047][i]!, i === 3 ? 0.4 : 0.12, 'square', 0.22));
      case 'defeat': return [0, 0.2, 0.4].forEach((d, i) => this.tone(t + d, [392, 349, 262][i]!, i === 2 ? 0.6 : 0.18, 'sawtooth', 0.22));
      case 'error': return this.tone(t, 160, 0.15, 'square', 0.25);
    }
  }

  private env(t: number, dur: number, peak: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master!);
    return g;
  }

  private tone(t: number, freq: number, dur: number, type: OscillatorType, peak: number): void {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(this.env(t, dur, peak));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private slide(t: number, from: number, to: number, dur: number, type: OscillatorType, peak: number): void {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.connect(this.env(t, dur, peak));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private thump(t: number, freq: number, dur: number, peak: number): void {
    this.slide(t, freq, Math.max(30, freq / 3), dur, 'sine', peak);
  }

  private burst(t: number, dur: number, peak: number, cutoff: number): void {
    if (!this.noise) return;
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx!.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    src.connect(f);
    f.connect(this.env(t, dur, peak));
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}

/** Map battle events to sounds (cosmetic). Bosses' telegraphs and phases get their own cues. */
export function sfxForEvent(e: { type: string; crit?: boolean; big?: boolean; style?: string; outcome?: string }, isPlayerUnitKo: boolean): Sfx | null {
  switch (e.type) {
    case 'hit': return e.crit ? 'crit' : 'hit';
    case 'heal': return e.big ? 'heal' : null;
    case 'ko': return isPlayerUnitKo ? 'ko' : 'ko';
    case 'announce': return e.style === 'telegraph' ? 'telegraph' : e.style === 'phase' ? 'phase' : null;
    case 'summon': return 'summon';
    case 'end': return e.outcome === 'victory' ? 'victory' : 'defeat';
    default: return null;
  }
}
