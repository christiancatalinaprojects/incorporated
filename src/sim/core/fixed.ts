/**
 * Integer fixed-point math for the simulation (TECH-004 numeric strategy).
 *
 * Every value inside the sim is a safe JS integer. Floats are never stored in
 * simulation state, and transcendental Math functions (sin, exp, log, pow) are
 * banned from src/sim because engines may round them differently.
 *
 * Conventions:
 *  - Stats/damage/HP: "milli" units, 1.000 = 1000 (SCALE).
 *  - Percentages/probabilities: basis points, 100% = 10000 (BP).
 *  - Simulation time: integer milliseconds.
 *  - Money: integer minor units (see economy/money.ts).
 */

export const SCALE = 1000;
export const BP = 10000;

export function assertSafe(n: number, label = 'value'): number {
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(`${label} is not a safe integer: ${n}`);
  }
  return n;
}

/**
 * Integer division rounding half up (toward +infinity on exact halves).
 * d must be a positive integer. This is the single rounding rule used across
 * the sim and economy so results never depend on where rounding happens.
 */
export function divRound(n: number, d: number): number {
  if (!Number.isInteger(d) || d <= 0) throw new RangeError(`divRound: bad divisor ${d}`);
  assertSafe(n, 'divRound numerator');
  return Math.floor((2 * n + d) / (2 * d));
}

/** Integer division rounding toward -infinity. */
export function divFloor(n: number, d: number): number {
  if (!Number.isInteger(d) || d <= 0) throw new RangeError(`divFloor: bad divisor ${d}`);
  return Math.floor(n / d);
}

/** Multiply two milli-unit values. */
export function mulScaled(a: number, b: number): number {
  return divRound(assertSafe(a * b, 'mulScaled product'), SCALE);
}

/** Apply a basis-point multiplier: value * bp / 10000. */
export function applyBp(value: number, bp: number): number {
  return divRound(assertSafe(value * bp, 'applyBp product'), BP);
}

export function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

/** Convert a decimal from config (e.g. 0.10) to basis points (1000), exactly-rounded. */
export function toBp(decimal: number): number {
  if (!Number.isFinite(decimal)) throw new RangeError(`toBp: non-finite ${decimal}`);
  return Math.round(decimal * BP);
}

/** Convert a decimal from config (e.g. 1.25) to milli units (1250). */
export function toMilli(decimal: number): number {
  if (!Number.isFinite(decimal)) throw new RangeError(`toMilli: non-finite ${decimal}`);
  return Math.round(decimal * SCALE);
}

/** Seconds (config) to integer milliseconds (sim time). */
export function secondsToMs(seconds: number): number {
  return toMilli(seconds);
}

/**
 * Diminishing mitigation: defense / (K + defense), in basis points, clamped to
 * maxBp. defense and k are in the same units (milli). defense < 0 treated as 0.
 */
export function mitigationBp(defense: number, k: number, maxBp: number): number {
  const def = Math.max(0, defense);
  if (def === 0) return 0;
  if (k <= 0) throw new RangeError('mitigationBp: K must be positive');
  return Math.min(maxBp, divRound(def * BP, k + def));
}

/**
 * Attack/cooldown interval with a speed bonus:
 *   max(minMs, baseMs / (1 + bonus))
 * bonusBp may be negative; the denominator is floored at 10% so negative
 * bonuses can slow an attack at most 10x and never divide by zero.
 */
export function scaledIntervalMs(baseMs: number, bonusBp: number, minMs: number): number {
  const denom = Math.max(BP + bonusBp, BP / 10);
  return Math.max(minMs, divRound(baseMs * BP, denom));
}
