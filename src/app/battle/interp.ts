/**
 * Render interpolation (D-105). The simulation moves in fixed 10 ms steps; screens refresh at
 * 60–144 Hz. We remember where everything was before the last step of the frame and draw it
 * `alpha` of the way to where it is now, so motion is smooth at any refresh rate and speed.
 * Purely visual: the simulation never sees these numbers.
 */
import type { Battle } from '../../sim/combat/battle';

export class Interpolator {
  private units = new Map<string, { x: number; y: number }>();
  private projs = new Map<number, { x: number; y: number }>();
  private alpha = 1;

  /** Snapshot positions before a simulation step. */
  capture(b: Battle): void {
    this.units.clear();
    this.projs.clear();
    for (const u of b.units) this.units.set(u.key, { x: u.x, y: u.y });
    for (const p of b.projectiles) this.projs.set(p.id, { x: p.x, y: p.y });
  }

  setAlpha(a: number): void {
    this.alpha = Math.max(0, Math.min(1, a));
  }

  unit(key: string, x: number, y: number): { x: number; y: number } {
    return lerp(this.units.get(key), x, y, this.alpha);
  }

  projectile(id: number, x: number, y: number): { x: number; y: number } {
    return lerp(this.projs.get(id), x, y, this.alpha);
  }

  reset(): void {
    this.units.clear();
    this.projs.clear();
    this.alpha = 1;
  }
}

/** Large jumps (spawns, teleports) snap instead of sliding across the arena. */
const SNAP = 4000;
export function lerp(prev: { x: number; y: number } | undefined, x: number, y: number, a: number): { x: number; y: number } {
  if (!prev || Math.abs(prev.x - x) > SNAP || Math.abs(prev.y - y) > SNAP) return { x, y };
  return { x: prev.x + (x - prev.x) * a, y: prev.y + (y - prev.y) * a };
}
