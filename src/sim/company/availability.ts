/**
 * Run-level content availability (META-001). A run carries the list of content its profile
 * hasn't unlocked yet (snapshotted at run start, so offers stay deterministic and saved).
 * Every player-facing pool (shops, rewards, recruits, traits, events) filters through here;
 * enemies always use the full catalog.
 */
import type { EffectSpec } from './effects';

export interface RunRulesOnCompany {
  /** Content IDs not available this run. */
  locked: string[];
  /** Difficulty/challenge effects applied like a corporate effect source. */
  effects: EffectSpec[];
  label: string;
}

const cache = new WeakMap<readonly string[], Set<string>>();

export function isAvailable(c: { rules?: RunRulesOnCompany }, id: string): boolean {
  const locked = c.rules?.locked;
  if (!locked || locked.length === 0) return true;
  let set = cache.get(locked);
  if (!set) {
    set = new Set(locked);
    cache.set(locked, set);
  }
  return !set.has(id);
}
