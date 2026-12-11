/**
 * One declarative effect format for traits, signatures, mastery, level-up perks
 * and gear (CLAUDE.md: "no giant bespoke conditionals for every item").
 *
 *   stat    – permanent stat modifier (combat)
 *   dyn     – explicitly dynamic modifier, condition re-checked during battle
 *   snap    – modifier whose condition is evaluated once at battle start
 *             (company size, gear, cash…) and never changes after knockouts
 *   trigger – triggered combat effect (same interpreter as department abilities)
 *   meta    – out-of-combat number read by progression/economy/events
 */
import type { AbilityDef, Action, Trigger } from '../combat/abilities';
import type { DynCondition, DynStat, DynamicMod, Family, Modifier, ModLayer, Rank, StatKey } from '../combat/types';

export type SnapCondition =
  | { type: 'emptySlotsAtLeast'; n: number }
  | { type: 'companySizeAtMost'; n: number }
  | { type: 'companySizeAtLeast'; n: number }
  | { type: 'weaponFamilyIn'; families: Family[] }
  | { type: 'weaponUpgradedAtLeast'; n: number }
  | { type: 'gearRarityAtLeast'; rarity: 'uncommon' | 'rare' | 'legendary' | 'mythic' }
  | { type: 'notProficient' }
  | { type: 'leadingDepartment' }
  | { type: 'ownsAssetTag'; tag: string; n: number }
  | { type: 'cashAtLeast'; major: number }
  | { type: 'rankAtLeast'; rank: Rank }
  | { type: 'distinctDepartmentsAtLeast'; n: number }
  | { type: 'deptCountAtLeast'; n: number }
  | { type: 'topEmployee' };

/**
 * Meta keys are plain strings validated by schema (camelCase or `event:tag`). Known keys
 * and their consumers are listed in docs/project/ARCHITECTURE.md § Meta keys.
 */
export type MetaKey = string;

export type EffectSpec =
  | { kind: 'stat'; stat: StatKey | 'healReceivedBp'; op?: 'flat' | 'pct'; value: number }
  | { kind: 'dyn'; when: DynCondition; stat: DynStat; value: number }
  | { kind: 'snap'; when: SnapCondition; stat: StatKey; op?: 'flat' | 'pct'; value: number }
  | { kind: 'trigger'; name?: string; trigger: Trigger; actions: Action[]; radius?: number; passive?: AbilityDef['passive'] }
  | { kind: 'meta'; key: MetaKey; value: number };

export interface SnapContext {
  companySize: number;
  emptySlots: number;
  weaponFamily: Family;
  weaponUpgrade: number;
  bestGearRarity: 'none' | 'common' | 'uncommon' | 'rare' | 'legendary' | 'mythic';
  proficient: boolean;
  leadingDepartment: boolean;
  assetTags: Record<string, number>;
  cashMajor: number;
  rank: Rank;
  distinctDepartments: number;
  ownDeptCount: number;
  topEmployee: boolean;
}

const RARITY_ORDER = ['none', 'common', 'uncommon', 'rare', 'legendary', 'mythic'] as const;
const RANKS: Rank[] = ['intern', 'associate', 'manager', 'director'];

export function snapHolds(c: SnapCondition, ctx: SnapContext): boolean {
  switch (c.type) {
    case 'emptySlotsAtLeast': return ctx.emptySlots >= c.n;
    case 'companySizeAtMost': return ctx.companySize <= c.n;
    case 'companySizeAtLeast': return ctx.companySize >= c.n;
    case 'weaponFamilyIn': return c.families.includes(ctx.weaponFamily);
    case 'weaponUpgradedAtLeast': return ctx.weaponUpgrade >= c.n;
    case 'gearRarityAtLeast': return RARITY_ORDER.indexOf(ctx.bestGearRarity) >= RARITY_ORDER.indexOf(c.rarity);
    case 'notProficient': return !ctx.proficient;
    case 'leadingDepartment': return ctx.leadingDepartment;
    case 'ownsAssetTag': return (ctx.assetTags[c.tag] ?? 0) >= c.n;
    case 'cashAtLeast': return ctx.cashMajor >= c.major;
    case 'rankAtLeast': return RANKS.indexOf(ctx.rank) >= RANKS.indexOf(c.rank);
    case 'distinctDepartmentsAtLeast': return ctx.distinctDepartments >= c.n;
    case 'deptCountAtLeast': return ctx.ownDeptCount >= c.n;
    case 'topEmployee': return ctx.topEmployee;
  }
}

export interface CompiledCombat {
  modifiers: Modifier[];
  dynamicMods: DynamicMod[];
  triggered: AbilityDef[];
  healReceivedBp: number;
}

/** Compile combat-relevant effects for one unit. `scaleBp` multiplies numeric values (gear upgrades). */
export function compileCombat(
  effects: readonly EffectSpec[],
  source: string,
  layer: ModLayer,
  ctx: SnapContext,
  scaleBp = 10000,
): CompiledCombat {
  const out: CompiledCombat = { modifiers: [], dynamicMods: [], triggered: [], healReceivedBp: 0 };
  const scale = (v: number) => Math.trunc((v * scaleBp) / 10000);
  effects.forEach((e, i) => {
    switch (e.kind) {
      case 'stat':
        if (e.stat === 'healReceivedBp') out.healReceivedBp += scale(e.value);
        else out.modifiers.push({ stat: e.stat, op: e.op ?? 'flat', value: scale(e.value), layer, source });
        break;
      case 'snap':
        if (snapHolds(e.when, ctx)) {
          // Cash-derived bonuses are tagged so the builder can apply the shared cap (D-017).
          const tag = e.when.type === 'cashAtLeast' ? ':snap:cash' : ':snap';
          out.modifiers.push({ stat: e.stat, op: e.op ?? 'flat', value: scale(e.value), layer, source: `${source}${tag}` });
        }
        break;
      case 'dyn':
        out.dynamicMods.push({ when: e.when, stat: e.stat, value: scale(e.value), source });
        break;
      case 'trigger':
        out.triggered.push({
          id: `${source}#${i}`,
          name: e.name ?? source,
          trigger: e.trigger,
          actions: e.actions,
          ...(e.radius ? { radius: e.radius } : {}),
          ...(e.passive ? { passive: e.passive } : {}),
        });
        break;
      case 'meta':
        break;
    }
  });
  return out;
}

/** Sum meta values for a key across effect lists. */
export function metaSum(effectLists: ReadonlyArray<readonly EffectSpec[]>, key: string): number {
  let sum = 0;
  for (const list of effectLists) for (const e of list) if (e.kind === 'meta' && e.key === key) sum += e.value;
  return sum;
}
