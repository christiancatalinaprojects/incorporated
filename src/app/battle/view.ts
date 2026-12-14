/**
 * Shared battle-view types (D-105). Every draw layer receives one Frame: the context, the
 * interpolated positions of things, the clock for animation, and the player's display options.
 * Layers read the Battle; none of them can write to it.
 */
import type { Battle, UnitState } from '../../sim/combat/battle';
import combatConfig from '../../../content/config/combat.v1.json';

export const VIEW_W = 1280;
export const VIEW_H = 560;
export const PAD = 70;
export const GROUND_TOP = 300;
export const GROUND_DEPTH = 170;

export interface RenderOptions {
  showAllNumbers: boolean;
  reducedMotion: boolean;
  /** Office theme cosmetic (wall, floor colours); presentation only. */
  office?: [string, string];
  /** Frame-time meter (testing aid). */
  perf?: boolean;
}

/** Arena milli-units → canvas pixels (logical 1280×560 space). */
export const sx = (xMilli: number) => PAD + (xMilli / 1000 / combatConfig.arena.width) * (VIEW_W - 2 * PAD);
export const sy = (yMilli: number) => GROUND_TOP + (yMilli / 1000 / combatConfig.arena.depth) * GROUND_DEPTH;

export interface Frame {
  ctx: CanvasRenderingContext2D;
  battle: Battle;
  opts: RenderOptions;
  /** Wall clock (ms) for cosmetic animation only. */
  wall: number;
  /** Interpolated arena position of a unit (milli-units). */
  pos(u: UnitState): { x: number; y: number };
  /** Interpolated arena position of a projectile (milli-units). */
  projPos(p: { id: number; x: number; y: number }): { x: number; y: number };
}

export interface Layer {
  /** Draw in logical coordinates. World layers are drawn inside the camera transform. */
  draw(f: Frame): void;
  reset?(): void;
}

/** Cosmetic-only random stream (never the gameplay RNG). */
export function cosmeticRng(seed = 0x9e3779b9): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
