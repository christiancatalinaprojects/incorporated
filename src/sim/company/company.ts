/**
 * Company state and the company → combat builder (TECH-002 ownership indexes,
 * COM-004 snapshot semantics). All operations elsewhere are pure: they take a
 * Company and return a new Company or a rejection, never a half-applied state.
 */
import { salaryOf } from './employee';
import type { RunRulesOnCompany } from './availability';
import { BP } from '../core/fixed';
import { createRngBank, type RngBank } from '../core/rng';
import { createLedger, post, type Ledger } from '../economy/ledger';
import { compileCombat, type EffectSpec, type SnapContext } from './effects';
import { GEAR, PROGRESSION, type GearSlot, type Rarity } from './content';
import { gearEffects, personalEffects, meta, type Employee } from './employee';
import { PROFICIENCY, type Department, type Family, type UnitSpec } from '../combat/types';
import type { PayrollEntry } from '../economy/payroll';
import { assetTags, companyMeta, corporateEffectLists, ECONOMY } from './corporate';

export interface Debt {
  debtId: string;
  source: string;
  principal: number;
  repayment: number;
  dueFloor: number;
  status: 'active' | 'repaid' | 'defaulted';
}

export interface Liability {
  id: string;
  kind: 'payroll' | 'treatment';
  amount: number;
  floor: number;
}

export interface ShopOffer { slot: number; section: 'gear' | 'assets' | 'policies'; kind: 'gear' | 'asset' | 'policy' | 'none'; id: string | null; price: number; sold: boolean }
export interface ShopState { shopId: string; vendor: 'general' | 'policy'; floor: number; offers: ShopOffer[]; rerolls: number }
export interface AgencyState { agencyId: string; floor: number; candidates: Employee[]; hired: string[] }

export interface GearInstance {
  instanceId: string;
  defId: string;
  upgrade: number; // 0..3 (accessories always 0)
  source: string;
  paidCost: number | null; // minor units actually paid; null = reward/start gear
  location: { kind: 'inventory' } | { kind: 'slot'; employeeId: string; slot: GearSlot };
}

export interface Company {
  name: string;
  management: string; // SPEC-…
  healthPlan: string; // HPLAN-…
  floor: number;
  act: number;
  employees: Employee[]; // employed only, stable order
  alumni: Employee[]; // removed this run (history kept, EMP-007)
  gear: GearInstance[];
  ledger: Ledger;
  rng: RngBank;
  seq: { employee: number; gear: number; offer: number; tx: number };
  uniquesConsumed: string[]; // recruited this run, even if later removed (EMP-003)
  workforceCap: number; // base hard cap from the start config (D-022: effective max 8)
  assetTags: Record<string, number>; // derived from owned assets
  terminal: null | { reason: 'all_employees_removed' | 'bankrupt' | 'loan_default' | 'combat_defeat' };
  // ---- economy (M3)
  payroll: PayrollEntry[];
  payrollCapacityBase: number; // minor units per act, before act growth and modifiers
  assets: string[];
  policies: string[]; // collectible policies (incl. primary-plan policies once adopted)
  skills: string[];
  mp: { earned: number; spent: number; awarded: string[] };
  debts: Debt[];
  liabilities: Liability[]; // unresolved mandatory expenses → restricted emergency state
  policyUses: Record<string, number>; // per-act / per-run limited charges, keyed `${id}:${scope}`
  shop: ShopState | null;
  agency: AgencyState | null;
  workforceActBonus: number;
  /** Manual formation override per employee (COM-001); absent = automatic. Retained between fights. */
  formation?: Record<string, 'front' | 'mid' | 'back'>;
  /** Run rules: locked content and difficulty/challenge effects (M7). Absent = everything available, no modifiers. */
  rules?: RunRulesOnCompany;
}

export const MAX_WORKFORCE = 8;

export function createCompany(opts: {
  name: string;
  management: string;
  healthPlan: string;
  seed: number;
  startFunds: number; // minor units
  workforceCap: number;
  payrollCapacity?: number; // minor units per act
}): Company {
  const ledger = post(createLedger(), { txKey: 'start', kind: 'start_funds', amount: opts.startFunds, floor: 0 });
  if (!ledger.ok) throw new Error('invalid start funds');
  return {
    name: opts.name, management: opts.management, healthPlan: opts.healthPlan, floor: 1, act: 1, employees: [], alumni: [],
    gear: [], ledger: ledger.ledger, rng: createRngBank(opts.seed), seq: { employee: 1, gear: 1, offer: 1, tx: 1 },
    uniquesConsumed: [], workforceCap: Math.min(MAX_WORKFORCE, opts.workforceCap), assetTags: {}, terminal: null,
    payroll: [], payrollCapacityBase: opts.payrollCapacity ?? 100_000, assets: [], policies: [], skills: [],
    mp: { earned: 0, spent: 0, awarded: [] }, debts: [], liabilities: [], policyUses: {}, shop: null, agency: null,
    workforceActBonus: 0,
  };
}

/** Effective hard workforce cap: start + act bonuses + skill/asset bonuses, never above 8. */
export function workforceCapOf(c: Company): number {
  // Never below 2 (Skeleton Crew modifier, D-088), never above the hard cap.
  return Math.max(2, Math.min(MAX_WORKFORCE, c.workforceCap + c.workforceActBonus + companyMeta(c, 'workforceCap')));
}

/** Payroll capacity soft cap for the current act (minor units per act). */
export function payrollCapacityOf(c: Company): number {
  const growth = ECONOMY.payrollCapacityGrowthByAct[Math.min(c.act, 10)] ?? ECONOMY.payrollCapacityGrowthByAct[10]!;
  const mod = Math.max(2000, 10000 + companyMeta(c, 'payrollCapacityBp'));
  return Math.floor((Math.floor((c.payrollCapacityBase * growth) / 10000) * mod) / 10000);
}

export const clone = <T>(x: T): T => structuredClone(x);

export function findEmployee(c: Company, id: string): Employee | undefined {
  return c.employees.find((e) => e.id === id);
}
export function gearById(c: Company, instanceId: string): GearInstance | undefined {
  return c.gear.find((g) => g.instanceId === instanceId);
}
export function cashMajor(c: Company): number {
  return Math.floor(c.ledger.balance / 100);
}

/** Invariant audit (ITM-01): every instance in exactly one place, one owned copy per definition, slot refs consistent. */
export function auditOwnership(c: Company): string[] {
  const errors: string[] = [];
  const defs = new Map<string, string>();
  for (const g of c.gear) {
    const prev = defs.get(g.defId);
    if (prev) errors.push(`definition ${g.defId} owned twice (${prev}, ${g.instanceId})`);
    defs.set(g.defId, g.instanceId);
    const def = GEAR.get(g.defId);
    if (!def) errors.push(`${g.instanceId}: unknown definition ${g.defId}`);
    if (def && (g.upgrade < 0 || g.upgrade > (def.slot === 'accessory' ? 0 : 3))) errors.push(`${g.instanceId}: invalid upgrade ${g.upgrade}`);
    if (g.location.kind === 'slot') {
      const loc = g.location;
      const e = findEmployee(c, loc.employeeId);
      if (!e) errors.push(`${g.instanceId}: equipped by missing employee ${loc.employeeId}`);
      else if (e.slots[loc.slot] !== g.instanceId) errors.push(`${g.instanceId}: slot mismatch on ${e.id}.${loc.slot}`);
      if (def && def.slot !== loc.slot) errors.push(`${g.instanceId}: ${def.slot} item in ${loc.slot} slot`);
    }
  }
  for (const e of c.employees) {
    for (const slot of ['weapon', 'outfit', 'accessory'] as GearSlot[]) {
      const id = e.slots[slot];
      if (!id) continue;
      const g = gearById(c, id);
      if (!g || g.location.kind !== 'slot' || g.location.employeeId !== e.id || g.location.slot !== slot) {
        errors.push(`${e.id}.${slot} references ${id} which is not located there`);
      }
    }
  }
  return errors;
}

// ---------------------------------------------------------------- builder

const RARITY_RANK: Record<string, number> = { none: 0, common: 1, uncommon: 2, rare: 3, legendary: 4, mythic: 5 };

export function employeeGear(c: Company, e: Employee) {
  const get = (slot: GearSlot) => {
    const id = e.slots[slot];
    const g = id ? gearById(c, id) : undefined;
    return g ? { inst: g, def: GEAR.get(g.defId)! } : null;
  };
  return { weapon: get('weapon'), outfit: get('outfit'), accessory: get('accessory') };
}

export function snapContextFor(c: Company, e: Employee): SnapContext {
  const g = employeeGear(c, e);
  const family = (g.weapon?.def.family ?? 'UNARMED') as Family;
  const deptCounts = new Map<Department, number>();
  for (const x of c.employees) deptCounts.set(x.department, (deptCounts.get(x.department) ?? 0) + 1);
  const maxCount = Math.max(...deptCounts.values());
  let best: SnapContext['bestGearRarity'] = 'none';
  for (const it of [g.weapon, g.outfit, g.accessory]) {
    if (it && RARITY_RANK[it.def.rarity]! > RARITY_RANK[best]!) best = it.def.rarity as Rarity;
  }
  return {
    companySize: c.employees.length,
    emptySlots: [g.weapon, g.outfit, g.accessory].filter((x) => !x).length,
    weaponFamily: family,
    weaponUpgrade: g.weapon?.inst.upgrade ?? 0,
    bestGearRarity: best,
    proficient: PROFICIENCY[e.department].includes(family),
    leadingDepartment: (deptCounts.get(e.department) ?? 0) === maxCount,
    assetTags: { ...assetTags(c.assets), any: c.assets.length },
    cashMajor: cashMajor(c),
    rank: e.rank,
    distinctDepartments: deptCounts.size,
    ownDeptCount: deptCounts.get(e.department) ?? 0,
    topEmployee: topEmployeeId(c) === e.id,
  };
}

/** Highest level, then highest rank, then stable ID (Performance Standards). */
export function topEmployeeId(c: Company): string | null {
  const ranks = ['intern', 'associate', 'manager', 'director'];
  const sorted = [...c.employees].sort((a, b) => b.level - a.level || ranks.indexOf(b.rank) - ranks.indexOf(a.rank) || (a.id < b.id ? -1 : 1));
  return sorted[0]?.id ?? null;
}

/** Company roster → combat units. Snapshot conditions are evaluated here, once (COM-11). */
export function buildBattleTeam(c: Company): UnitSpec[] {
  return c.employees.map((e) => {
    const ctx = snapContextFor(c, e);
    const g = employeeGear(c, e);
    const mods: UnitSpec['modifiers'] = [];
    const dyn: NonNullable<UnitSpec['dynamicMods']> = [];
    const triggered: NonNullable<UnitSpec['triggered']> = [];
    let healReceived = 0;
    const addAll = (lists: EffectSpec[][], source: string, layer: 'trait' | 'level' | 'gear', scaleBp = BP) => {
      lists.forEach((list, i) => {
        const out = compileCombat(list, `${source}${i}`, layer, ctx, scaleBp);
        mods.push(...out.modifiers);
        dyn.push(...out.dynamicMods);
        triggered.push(...out.triggered);
        healReceived += out.healReceivedBp;
      });
    };
    addAll(personalEffects(e), `${e.id}:p`, 'trait');
    for (const corp of corporateEffectLists(c)) {
      const out = compileCombat(corp.effects, `${corp.source}:`, corp.layer, ctx);
      mods.push(...out.modifiers);
      dyn.push(...out.dynamicMods);
      triggered.push(...out.triggered);
      healReceived += out.healReceivedBp;
    }
    const step = PROGRESSION.gear.upgradeOutputStepBp;
    if (g.weapon) addAll([g.weapon.def.mods], `${g.weapon.def.id}:`, 'gear');
    if (g.outfit) addAll([g.outfit.def.mods], `${g.outfit.def.id}:`, 'gear', BP + g.outfit.inst.upgrade * step);
    if (g.accessory) addAll([g.accessory.def.mods], `${g.accessory.def.id}:`, 'gear');
    // Shared cap on cash-derived combat bonuses (D-017): scale them down together, never per source.
    const cap = ECONOMY.cashCombatCapBp;
    const cashMods = mods.filter((m) => m.source.endsWith(':snap:cash') && m.stat === 'damageBp');
    const cashTotal = cashMods.reduce((s, m) => s + m.value, 0);
    if (cashTotal > cap) for (const m of cashMods) m.value = Math.floor((m.value * cap) / cashTotal);
    const gearLists = gearEffects(e, (id) => gearById(c, id));
    const revive = meta(e, 'reviveOnceBp', gearLists);
    return {
      id: e.id,
      name: e.name,
      department: e.department,
      personality: e.personality,
      rank: e.rank,
      level: e.level,
      base: e.base,
      modifiers: mods,
      weaponId: g.weapon?.def.id ?? null,
      weaponUpgrade: g.weapon?.inst.upgrade ?? 0,
      dynamicMods: dyn,
      triggered,
      healReceivedBp: healReceived,
      startHpBp: e.hpBp,
      reviveOnce: revive > 0 ? { hpBp: revive } : null,
      salary: salaryOf(e),
      look: { skin: e.look.skin, hair: e.look.hair, hairColor: e.look.hairColor },
      outfitId: g.outfit?.def.id ?? null,
      accessoryId: g.accessory?.def.id ?? null,
      ...(c.formation?.[e.id] ? { row: c.formation[e.id] } : {}),
    };
  });
}

/** Player side of a battle setup: team plus company-wide combat hooks (policies) and cash snapshot. */
export function buildPlayerSide(c: Company): { player: UnitSpec[]; playerCash: number; playerSharedKoPrevention: number; playerSharedReviveBp: number } {
  return {
    player: buildBattleTeam(c),
    playerCash: c.ledger.balance,
    playerSharedKoPrevention: companyMeta(c, 'sharedKoPrevention'),
    playerSharedReviveBp: companyMeta(c, 'sharedReviveBp'),
  };
}

/** Set or clear (row = null → automatic) one employee's formation row. Pure; ignores unknown employees. */
export function setFormation(c: Company, employeeId: string, row: 'front' | 'mid' | 'back' | null): Company {
  if (!c.employees.some((e) => e.id === employeeId)) return c;
  const formation = { ...(c.formation ?? {}) };
  if (row) formation[employeeId] = row;
  else delete formation[employeeId];
  return { ...c, formation };
}
