/**
 * Effects layers: projectiles, particles (sparks, puffs, plus signs, rings) and floating text.
 * Particles use a cosmetic random stream, never the gameplay RNG. Reduced Motion keeps the
 * information (numbers, KO text) and drops the motion (drift, particles).
 */
import type { UnitState } from '../../../sim/combat/battle';
import type { FloaterSpec, ParticleSpec } from '../fx';
import { cosmeticRng, sx, sy, type Frame, type Layer } from '../view';
import { familyColor } from './actors';

export class ProjectileLayer implements Layer {
  draw(f: Frame): void {
    const c = f.ctx;
    for (const p of f.battle.projectiles) {
      const q = f.projPos(p);
      c.fillStyle = familyColor(p.family);
      c.beginPath();
      c.arc(sx(q.x), sy(q.y) - 60, p.splash ? 7 : 4, 0, Math.PI * 2);
      c.fill();
    }
  }
}

interface Particle { x: number; y: number; vx: number; vy: number; born: number; life: number; kind: ParticleSpec['kind']; color: string; size: number }
const MAX_PARTICLES = 220;

export class ParticleLayer implements Layer {
  private items: Particle[] = [];
  private readonly rnd = cosmeticRng(0x51ab);

  spawn(spec: ParticleSpec, at: { x: number; y: number }, wall: number, reduced: boolean): void {
    if (reduced) return;
    const x = sx(at.x);
    const y = sy(at.y) - 70;
    for (let i = 0; i < spec.n; i++) {
      const a = this.rnd() * Math.PI * 2;
      const v = spec.kind === 'spark' ? 0.25 + this.rnd() * 0.35 : spec.kind === 'puff' ? 0.05 + this.rnd() * 0.12 : 0.04;
      this.items.push({
        x: x + (spec.kind === 'puff' ? (this.rnd() - 0.5) * 30 : 0),
        y: y + (spec.kind === 'puff' ? 40 + (this.rnd() - 0.5) * 20 : 0),
        vx: Math.cos(a) * v,
        vy: spec.kind === 'plus' ? -0.06 : Math.sin(a) * v - (spec.kind === 'puff' ? 0.05 : 0),
        born: wall,
        life: spec.kind === 'spark' ? 260 : spec.kind === 'ring' ? 420 : 600,
        kind: spec.kind,
        color: spec.color,
        size: spec.kind === 'puff' ? 8 + this.rnd() * 8 : spec.kind === 'plus' ? 7 : 3,
      });
    }
    if (this.items.length > MAX_PARTICLES) this.items.splice(0, this.items.length - MAX_PARTICLES);
  }

  draw(f: Frame): void {
    const c = f.ctx;
    this.items = this.items.filter((p) => f.wall - p.born < p.life);
    for (const p of this.items) {
      const age = f.wall - p.born;
      const k = age / p.life;
      const x = p.x + p.vx * age;
      const y = p.y + p.vy * age;
      c.globalAlpha = 1 - k;
      c.fillStyle = p.color;
      c.strokeStyle = p.color;
      if (p.kind === 'spark') {
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x - p.vx * 40, y - p.vy * 40);
        c.stroke();
      } else if (p.kind === 'puff') {
        c.beginPath();
        c.arc(x, y, p.size * (0.6 + k), 0, Math.PI * 2);
        c.fill();
      } else if (p.kind === 'plus') {
        c.fillRect(x - p.size / 2, y - 1.5, p.size, 3);
        c.fillRect(x - 1.5, y - p.size / 2, 3, p.size);
      } else {
        c.lineWidth = 3;
        c.beginPath();
        c.arc(x, y + 30, 20 + k * 30, 0, Math.PI * 2);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  }

  reset(): void {
    this.items = [];
  }
}

interface Floater { x: number; y: number; text: string; color: string; born: number; size: number }
const FLOAT_LIFE = 1100;

export class FloaterLayer implements Layer {
  private items: Floater[] = [];

  add(spec: FloaterSpec, u: UnitState, at: { x: number; y: number }, wall: number): void {
    void u;
    const x = sx(at.x);
    let y = sy(at.y) - 120 + (spec.dy ?? 0);
    // Stack upward instead of overlapping recent text nearby (cosmetic only).
    for (let guard = 0; guard < 8; guard++) {
      if (!this.items.some((f) => wall - f.born < 450 && Math.abs(f.x - x) < 90 && Math.abs(f.y - y) < f.size)) break;
      y -= spec.size + 2;
    }
    this.items.push({ x, y, text: spec.text, color: spec.color, born: wall, size: spec.size });
    if (this.items.length > 60) this.items.shift();
  }

  draw(f: Frame): void {
    const c = f.ctx;
    this.items = this.items.filter((i) => f.wall - i.born < FLOAT_LIFE);
    c.textAlign = 'center';
    c.lineWidth = 4;
    c.strokeStyle = '#111';
    for (const i of this.items) {
      const age = (f.wall - i.born) / FLOAT_LIFE;
      // Pop in, then drift up and fade.
      const pop = f.opts.reducedMotion ? 1 : Math.min(1, 0.6 + age * 6);
      c.globalAlpha = 1 - age * age;
      c.font = `bold ${Math.round(i.size * pop)}px system-ui, sans-serif`;
      const y = i.y - (f.opts.reducedMotion ? 0 : age * 40);
      c.strokeText(i.text, i.x, y);
      c.fillStyle = i.color;
      c.fillText(i.text, i.x, y);
    }
    c.globalAlpha = 1;
  }

  reset(): void {
    this.items = [];
  }
}
