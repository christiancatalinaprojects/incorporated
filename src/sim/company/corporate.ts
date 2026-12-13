/**
 * Corporate assets, policies, management skills and starting passives (COR-001/002, MGT-001/002).
 * Company-wide effects use the same declarative format as traits; numeric meta keys
 * are summed here and read by finance, shops, recruitment, discipline and progression.
 */
import assetSeeds from '../../../content/seeds/assets.json';
import policySeeds from '../../../content/seeds/policies.json';
import skillSeeds from '../../../content/seeds/skills.json';
import corporate from '../../../content/authored/corporate.v1.json';
import economy from '../../../content/config/economy.v1.json';
import type { EffectSpec } from './effects';
import { metaSum } from './effects';
import { personalEffects, type Employee } from './employee';

export const ECONOMY = economy;
type Rarity4 = 'common' | 'uncommon' | 'rare' | 'legendary';

export interface AssetDef { id: string; name: string; category: string; rarity: Rarity4; effects: EffectSpec[]; tags: Record<string, number> }
export const ASSETS: ReadonlyMap<string, AssetDef> = new Map(
  (assetSeeds as Array<{ id: string; name: string; category: string }>).map((a) => {
    const d = (corporate.assets as Record<string, { rarity: Rarity4; effects: EffectSpec[]; tags: Record<string, number> }>)[a.id]!;
    return [a.id, { ...a, rarity: d.rarity, effects: d.effects, tags: d.tags }];
  }),
);

export interface PolicyDef { id: string; name: string; category: string; primaryHealthPlan: boolean; effects: EffectSpec[]; conflicts: string[] }
const conflictMap = new Map<string, string[]>();
for (const [a, b] of corporate.policyConflicts as Array<[string, string]>) {
  conflictMap.set(a, [...(conflictMap.get(a) ?? []), b]);
  conflictMap.set(b, [...(conflictMap.get(b) ?? []), a]);
}
export const POLICIES: ReadonlyMap<string, PolicyDef> = new Map(
  (policySeeds as Array<{ id: string; name: string; category: string; primaryHealthPlan: boolean }>).map((p) => [
    p.id,
    { ...p, effects: (corporate.policies as Record<string, { effects: EffectSpec[] }>)[p.id]!.effects, conflicts: (conflictMap.get(p.id) ?? []).sort() },
  ]),
);

export interface SkillDef { id: string; name: string; branch: string; index: number; tier: 'foundation' | 'specialization' | 'advanced' | 'mastery'; prerequisites: string[]; effects: EffectSpec[]; cost: number }
export const SKILLS: ReadonlyMap<string, SkillDef> = new Map(
  (skillSeeds as Array<Omit<SkillDef, 'effects' | 'cost'>>).map((s) => [
    s.id,
    { ...s, effects: (corporate.skills as Record<string, EffectSpec[]>)[s.id]!, cost: (economy.mp.tierCost as Record<string, number>)[s.tier]! },
  ]),
);

export const PASSIVES = corporate.passives as Record<string, EffectSpec[]>;

/** Keys that an individual employee contributes to the whole company (e.g. Felix's revenue). */
const COMPANY_SCOPE_FROM_EMPLOYEES = new Set([
  'revenueBp', 'payrollCapacityBp', 'treatmentCostBp', 'incidentRiskBp', 'financialIncidentRiskBp', 'severanceBp', 'passiveIncomeBp',
]);

export interface CorporateHolder {
  rules?: import('./availability').RunRulesOnCompany;
  management: string;
  assets: readonly string[];
  policies: readonly string[];
  skills: readonly string[];
  employees: readonly Employee[];
}

/** Company-wide effect lists (combat + meta) in a stable order: passive, skills, policies, assets. */
export function corporateEffectLists(c: CorporateHolder): Array<{ source: string; layer: 'corporate' | 'management'; effects: EffectSpec[] }> {
  const out: Array<{ source: string; layer: 'corporate' | 'management'; effects: EffectSpec[] }> = [];
  // Difficulty tier and challenge modifiers (META-002/004) act like one more corporate source.
  if (c.rules?.effects.length) out.push({ source: 'run-rules', layer: 'corporate', effects: c.rules.effects });
  if (PASSIVES[c.management]) out.push({ source: c.management, layer: 'management', effects: PASSIVES[c.management]! });
  for (const s of [...c.skills].sort()) out.push({ source: s, layer: 'management', effects: SKILLS.get(s)!.effects });
  for (const p of [...c.policies].sort()) out.push({ source: p, layer: 'corporate', effects: POLICIES.get(p)!.effects });
  for (const a of [...c.assets].sort()) out.push({ source: a, layer: 'corporate', effects: ASSETS.get(a)!.effects });
  return out;
}

export function companyMeta(c: CorporateHolder, key: string): number {
  let sum = metaSum(corporateEffectLists(c).map((x) => x.effects), key);
  if (COMPANY_SCOPE_FROM_EMPLOYEES.has(key)) {
    for (const e of c.employees) sum += metaSum(personalEffects(e), key);
  }
  return sum;
}

export function assetTags(assets: readonly string[]): Record<string, number> {
  const tags: Record<string, number> = {};
  for (const a of assets) for (const [t, n] of Object.entries(ASSETS.get(a)!.tags)) tags[t] = (tags[t] ?? 0) + n;
  return tags;
}

/** Diminishing returns for summed bonuses (D-017): +50% → +33%, +100% → +50%, never above +100%. */
export function diminish(bp: number): number {
  if (bp <= 0) return bp;
  return Math.floor((bp * 10000) / (10000 + bp));
}

export function policyConflicts(owned: readonly string[], candidate: string): boolean {
  const def = POLICIES.get(candidate);
  if (!def) return true;
  if (owned.includes(candidate)) return true;
  return owned.some((o) => def.conflicts.includes(o));
}
