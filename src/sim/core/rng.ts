/**
 * Deterministic seeded random streams (TECH-008, GEN-08, SAV-02).
 *
 * Generator: sfc32 (Small Fast Counting, 128-bit state). Chosen because it uses
 * only 32-bit integer ops (Math.imul, shifts, adds), which are bit-identical in
 * every JS engine — unlike BigInt-heavy PCG (slow) or float math (engine-dependent
 * for transcendental functions).
 *
 * Each gameplay system owns an independent stream derived from the run's master
 * seed + stream name. Drawing from one stream never shifts another, so opening a
 * menu, playback speed or cosmetic randomness can never change combat, shop or
 * reward outcomes.
 */

export const RNG_STREAMS = [
  'encounters',
  'boss',
  'combat',
  'recruitment',
  'equipment',
  'events',
  'levelChoices',
  'mastery',
  'shop',
  'cosmetic',
] as const;

export type RngStreamId = (typeof RNG_STREAMS)[number];

/** Serializable generator state: four uint32 words plus a draw counter. */
export interface RngState {
  a: number;
  b: number;
  c: number;
  d: number;
  /** Number of 32-bit draws taken; for diagnostics and replay traces. */
  draws: number;
}

/** FNV-1a 32-bit hash of a string; stable across platforms. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** splitmix32: expands one 32-bit seed into a well-mixed sequence. */
function splitmix32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
}

/** Derive the initial state for a named stream from a master seed. */
export function deriveStreamState(masterSeed: number, streamId: string): RngState {
  const mix = splitmix32((masterSeed >>> 0) ^ hashString(streamId));
  const state: RngState = { a: mix(), b: mix(), c: mix(), d: mix(), draws: 0 };
  // Warm up so closely related seeds diverge fully.
  const rng = new Rng(state);
  for (let i = 0; i < 12; i++) rng.nextU32();
  return { ...rng.snapshot(), draws: 0 };
}

export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  private draws: number;

  constructor(state: RngState) {
    this.a = state.a >>> 0;
    this.b = state.b >>> 0;
    this.c = state.c >>> 0;
    this.d = state.d >>> 0;
    this.draws = state.draws;
  }

  static fromSeed(masterSeed: number, streamId: string): Rng {
    return new Rng(deriveStreamState(masterSeed, streamId));
  }

  snapshot(): RngState {
    return { a: this.a, b: this.b, c: this.c, d: this.d, draws: this.draws };
  }

  get drawCount(): number {
    return this.draws;
  }

  /** Uniform uint32 in [0, 2^32). */
  nextU32(): number {
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) >>> 0;
    this.c = (this.c + t) >>> 0;
    this.draws++;
    return t;
  }

  /** Unbiased integer in [0, n). n must be a positive safe integer <= 2^32. */
  int(n: number): number {
    if (!Number.isInteger(n) || n <= 0 || n > 0x100000000) {
      throw new RangeError(`Rng.int: invalid bound ${n}`);
    }
    if (n === 1) return 0;
    // Rejection sampling; expected < 2 iterations, each draw independent.
    const limit = 0x100000000 - (0x100000000 % n);
    for (;;) {
      const x = this.nextU32();
      if (x < limit) return x % n;
    }
  }

  /** Integer in [min, max] inclusive. */
  range(min: number, max: number): number {
    if (max < min) throw new RangeError(`Rng.range: max ${max} < min ${min}`);
    return min + this.int(max - min + 1);
  }

  /** True with probability bp / 10000 (basis points). */
  chanceBp(bp: number): boolean {
    if (bp <= 0) return false;
    if (bp >= 10000) return true;
    return this.int(10000) < bp;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('Rng.pick: empty list');
    return items[this.int(items.length)] as T;
  }

  /**
   * Weighted pick with non-negative integer weights. Items are expected in a
   * stable (ID-sorted) order so results do not depend on insertion order.
   * Returns undefined if every weight is zero — callers apply explicit fallbacks.
   */
  weighted<T>(items: readonly T[], weightOf: (item: T) => number): T | undefined {
    let total = 0;
    for (const it of items) {
      const w = weightOf(it);
      if (!Number.isInteger(w) || w < 0) throw new RangeError(`Rng.weighted: bad weight ${w}`);
      total += w;
    }
    if (total === 0) return undefined;
    let roll = this.int(total);
    for (const it of items) {
      roll -= weightOf(it);
      if (roll < 0) return it;
    }
    return undefined; // unreachable
  }

  /** Fisher–Yates shuffle returning a new array. */
  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const tmp = out[i] as T;
      out[i] = out[j] as T;
      out[j] = tmp;
    }
    return out;
  }

  /** Pick k distinct items without replacement (k clamped to length). */
  sample<T>(items: readonly T[], k: number): T[] {
    return this.shuffle(items).slice(0, Math.max(0, Math.min(k, items.length)));
  }
}

/** All gameplay streams for one run; serializable as a plain object. */
export type RngBank = Record<RngStreamId, RngState>;

export function createRngBank(masterSeed: number): RngBank {
  const bank = {} as RngBank;
  for (const id of RNG_STREAMS) bank[id] = deriveStreamState(masterSeed, id);
  return bank;
}

/**
 * Draw from one stream of a bank immutably: runs `fn` with a live Rng and
 * returns the result plus the updated bank. Other streams are untouched.
 */
export function withStream<T>(
  bank: RngBank,
  id: RngStreamId,
  fn: (rng: Rng) => T,
): { value: T; bank: RngBank } {
  const rng = new Rng(bank[id]);
  const value = fn(rng);
  return { value, bank: { ...bank, [id]: rng.snapshot() } };
}
