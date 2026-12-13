/**
 * Local daily challenge (META-004): everyone on the same date gets the same management
 * style, seed and modifiers, generated offline from the date alone (versioned with the
 * content snapshot). Unlimited attempts; the best result is kept locally.
 */
import { Rng, hashString } from '../core/rng';
import { MANAGEMENT_SPECS } from '../company/start';
import { META } from './catalog';
import { MODIFIERS } from './rules';

export interface DailyConfig { date: string; seed: number; spec: string; modifiers: string[]; tier: number; version: string }

/** `date` is a local calendar date, YYYY-MM-DD. */
export function dailyConfig(date: string): DailyConfig {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`bad date ${date}`);
  const seed = hashString(`incorporated-daily|${META.version}|${date}`);
  const rng = Rng.fromSeed(seed, 'daily');
  const spec = rng.pick([...MANAGEMENT_SPECS]);
  // Daily modifiers lean on the "fair" ones: never two that stack the same punishment.
  const pool = MODIFIERS.map((m) => m.id).sort();
  const picks: string[] = [];
  while (picks.length < META.daily.modifierCount && picks.length < pool.length) {
    const m = rng.pick(pool.filter((x) => !picks.includes(x)));
    picks.push(m);
  }
  return { date, seed: (seed % 1_000_000_000) + 1, spec, modifiers: picks.sort(), tier: META.daily.tier, version: META.version };
}

export function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
