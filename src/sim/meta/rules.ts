/**
 * Run rules (META-002 tiers, META-004 challenge modifiers, daily challenge). Built once at
 * run start from the profile and choices, then stored on the run (deterministic, saved).
 * Company-side effects reuse the corporate effect pipeline; enemy-side scaling is applied
 * by the enemy builder. Normal and modified runs are recorded separately.
 */
import type { EffectSpec } from '../company/effects';
import type { RunRulesOnCompany } from '../company/availability';
import type { StatKey } from '../combat/types';
import { META, lockedContent } from './catalog';

type Add =
  | { kind: 'enemy'; hpBp: number; dmgBp: number }
  | { kind: 'meta'; key: string; value: number }
  | { kind: 'stat'; stat: string; op: string; value: number }
  | { kind: 'eliteChance'; bp: number }
  | { kind: 'escorts'; n: number }
  | { kind: 'startFunds'; bp: number }
  | { kind: 'enemyStat'; stat: string; value: number };

export interface TierDef { tier: number; id: string; name: string; text: string; adds: Add[] }
export interface ModifierDef { id: string; name: string; sign: 'positive' | 'negative' | 'mixed'; text: string; adds: Add[] }
export const TIERS = META.tiers as TierDef[];
export const MODIFIERS = META.modifiers as ModifierDef[];
export const MAX_TIER = TIERS.length;

export interface EnemyRules { hpBp: number; dmgBp: number; stats: Array<{ stat: StatKey; value: number }>; extraEscorts: number; eliteChanceBp: number }

export interface RunRules {
  tier: number;
  modifiers: string[];
  daily: string | null;
  enemy: EnemyRules;
  startFundsBp: number;
  company: RunRulesOnCompany;
  /** Modified runs (challenge modifiers) keep separate records (META-004). Daily has its own records. */
  modified: boolean;
}

export function noRules(): RunRules {
  return { tier: 1, modifiers: [], daily: null, enemy: { hpBp: 0, dmgBp: 0, stats: [], extraEscorts: 0, eliteChanceBp: 0 }, startFundsBp: 0, company: { locked: [], effects: [], label: 'Orientation' }, modified: false };
}

/** Cumulative tier adds (tier N includes everything from tiers 1..N). */
export function tierAdds(tier: number): Add[] {
  return TIERS.filter((t) => t.tier <= tier).flatMap((t) => t.adds);
}

export function buildRules(opts: { tier: number; modifiers?: string[]; daily?: string | null; unlocked?: readonly string[] }): RunRules {
  const tier = Math.max(1, Math.min(MAX_TIER, Math.floor(opts.tier)));
  const mods = [...new Set(opts.modifiers ?? [])].filter((m) => MODIFIERS.some((d) => d.id === m)).sort();
  const adds = [...tierAdds(tier), ...mods.flatMap((m) => MODIFIERS.find((d) => d.id === m)!.adds)];
  const r = noRules();
  r.tier = tier;
  r.modifiers = mods;
  r.daily = opts.daily ?? null;
  r.modified = mods.length > 0;
  const effects: EffectSpec[] = [];
  for (const a of adds) {
    switch (a.kind) {
      case 'enemy': r.enemy.hpBp += a.hpBp; r.enemy.dmgBp += a.dmgBp; break;
      case 'enemyStat': r.enemy.stats.push({ stat: a.stat as StatKey, value: a.value }); break;
      case 'eliteChance': r.enemy.eliteChanceBp += a.bp; break;
      case 'escorts': r.enemy.extraEscorts += a.n; break;
      case 'startFunds': r.startFundsBp += a.bp; break;
      case 'meta': effects.push({ kind: 'meta', key: a.key, value: a.value } as EffectSpec); break;
      case 'stat': effects.push({ kind: 'stat', stat: a.stat, op: a.op, value: a.value } as EffectSpec); break;
    }
  }
  const tierName = TIERS.find((t) => t.tier === tier)!.name;
  r.company = {
    locked: opts.unlocked === undefined ? [] : lockedContent(opts.unlocked),
    effects,
    label: [tierName, ...mods.map((m) => MODIFIERS.find((d) => d.id === m)!.name)].join(' + '),
  };
  return r;
}

/** Human-readable cumulative list for the setup screen (META-002 "show cumulative modifier list"). */
export function describeRules(r: RunRules): string[] {
  const lines = TIERS.filter((t) => t.tier > 1 && t.tier <= r.tier).map((t) => `${t.name}: ${t.text}`);
  for (const m of r.modifiers) {
    const d = MODIFIERS.find((x) => x.id === m)!;
    lines.push(`${d.name}: ${d.text}`);
  }
  return lines;
}
