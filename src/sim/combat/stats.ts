/**
 * Modifier pipeline (BALANCE_GUIDELINES §Candidate combat model):
 *   base → level → flat gear/traits → flat corporate/management → synergy
 *   → additive percentages (summed per stat) → explicit multiplicative
 *   → temporary combat → final clamps.
 *
 * Percent units are basis points. +50% and +50% add to +100% (not +125%).
 * Multiplicative modifiers are applied in stable (source, value) order.
 */
import { BP, applyBp, clamp } from '../core/fixed';
import combatConfig from '../../../content/config/combat.v1.json';
import { LAYER_ORDER, type Modifier, type StatKey, type Stats } from './types';

export const STAT_KEYS: StatKey[] = [
  'maxHp', 'power', 'defense', 'intelligence', 'moveSpeed', 'attackSpeedBp', 'critChanceBp', 'critMultBp',
  'penetrationBp', 'damageBp', 'damageTakenBp', 'healingBp', 'abilityBp', 'cooldownBp', 'statusPowerBp',
  'statusResistBp', 'knockbackBp', 'knockbackResistBp', 'areaBp', 'revenueBp',
];

export function defaultStats(): Stats {
  const f = combatConfig.formulas;
  return {
    maxHp: 1, power: 0, defense: 0, intelligence: 0, moveSpeed: 100, attackSpeedBp: 0,
    critChanceBp: f.baseCritChanceBp, critMultBp: f.baseCritMultBp, penetrationBp: 0, damageBp: 0,
    damageTakenBp: 0, healingBp: 0, abilityBp: 0, cooldownBp: 0, statusPowerBp: 0, statusResistBp: 0,
    knockbackBp: 0, knockbackResistBp: 0, areaBp: 0, revenueBp: 0,
  };
}

/** Final clamps (COM-06). Every stat ends finite, integer and in a valid range. */
export const STAT_BOUNDS: Record<StatKey, [number, number]> = {
  maxHp: [1, 10_000_000],
  power: [0, 100_000],
  defense: [0, 1_000_000],
  intelligence: [0, 100_000],
  moveSpeed: [10, 1000],
  attackSpeedBp: [-9000, 90_000],
  critChanceBp: [0, 10000],
  critMultBp: [10000, 100_000],
  penetrationBp: [0, 10000],
  damageBp: [-9000, 100_000],
  damageTakenBp: [-9000, 100_000],
  healingBp: [-10000, 100_000],
  abilityBp: [-9000, 100_000],
  cooldownBp: [-9000, 40_000],
  statusPowerBp: [-9000, 100_000],
  statusResistBp: [0, 7500],
  knockbackBp: [-10000, 100_000],
  knockbackResistBp: [0, 9000],
  areaBp: [-9000, 30_000],
  revenueBp: [-9000, 100_000],
};

/** Stats whose value is itself a bp quantity: 'pct' adds directly instead of scaling. */
const BP_STATS = new Set<StatKey>(STAT_KEYS.filter((k) => k.endsWith('Bp')));

export interface StatBreakdown {
  stat: StatKey;
  base: number;
  flat: number;
  pctBp: number;
  multBp: number;
  final: number;
  sources: string[];
}

export function computeStats(base: Partial<Stats>, mods: readonly Modifier[]): { stats: Stats; breakdown: StatBreakdown[] } {
  const start = { ...defaultStats(), ...base };
  const stats = { ...start };
  const breakdown: StatBreakdown[] = [];
  const ordered = [...mods].sort(
    (a, b) =>
      LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer) ||
      (a.source < b.source ? -1 : a.source > b.source ? 1 : 0) ||
      a.value - b.value,
  );
  for (const key of STAT_KEYS) {
    const mine = ordered.filter((m) => m.stat === key);
    let flat = 0;
    let pct = 0;
    let mult = BP;
    for (const m of mine) {
      if (!Number.isSafeInteger(m.value)) throw new RangeError(`modifier ${m.source}.${m.stat} not an integer`);
      if (m.op === 'flat') flat += m.value;
      else if (m.op === 'pct') pct += m.value;
      else mult = applyBp(mult, Math.max(0, m.value));
    }
    let v = start[key] + flat;
    v = BP_STATS.has(key) ? v + pct : applyBp(v, BP + pct);
    v = BP_STATS.has(key) ? v + (mult - BP) : applyBp(v, mult);
    const [lo, hi] = STAT_BOUNDS[key];
    const final = clamp(v, lo, hi);
    stats[key] = final;
    if (mine.length) {
      breakdown.push({ stat: key, base: start[key], flat, pctBp: pct, multBp: mult, final, sources: mine.map((m) => m.source) });
    }
  }
  return { stats, breakdown };
}
