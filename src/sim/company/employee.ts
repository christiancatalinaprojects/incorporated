/**
 * Employee instances: procedural + unique generation, salary, effect gathering
 * (EMP-002, EMP-003, EMP-004 late recruits, TECH-005 generation order).
 */
import { BP, applyBp, clamp } from '../core/fixed';
import type { Rng } from '../core/rng';
import combatConfig from '../../../content/config/combat.v1.json';
import type { Department, Personality, Rank, Stats } from '../combat/types';
import {
  GEAR, LEVEL_RARITY_WEIGHTS, LEVEL_TEMPLATES, MASTERY_UPGRADES, PERKS, PERK_CHANCE_BP, PROGRESSION, SIGNATURES, TRAITS,
  UNIQUES, type GearSlot,
} from './content';
import { metaSum, type EffectSpec } from './effects';
import { FIRST_NAMES, HAIR_COLORS, HAIR_STYLES, LAST_NAMES, SKIN_TONES } from './names';

export const DEPARTMENTS: Department[] = ['SALES', 'SECURITY', 'IT', 'HR', 'ACCOUNTING', 'MARKETING'];
export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'] as const;
export type LevelRarity = (typeof RARITIES)[number];

export interface Look { skin: number; hair: string; hairColor: string; seed: number }

export interface LevelPick {
  templateId: string;
  rarity: LevelRarity;
  label: string;
  effects: EffectSpec[];
}
export interface LevelOffer { offerId: string; level: number; choices: LevelPick[] }

export interface MasteryOffer { offerId: string; rank: number; choices: string[] } // upgrade IDs or `${id}-V`
export interface MasteryState {
  path: string | null;
  rank: number; // 0..5
  picks: string[];
  xp: number;
  pendingOffer: MasteryOffer | null;
}

export interface HistoryEntry { floor: number; kind: string; text: string }
export interface CareerStats { battles: number; knockouts: number; damage: number; healing: number; kills: number; prevented: number }

export interface Employee {
  id: string;
  uniqueId: string | null;
  name: string;
  look: Look;
  department: Department;
  personality: Personality;
  base: Partial<Stats>;
  traits: string[]; // TRT-… and SIG-…
  level: number;
  xp: number;
  rank: Rank;
  levelPicks: LevelPick[];
  pendingLevelOffers: LevelOffer[];
  mastery: MasteryState;
  hpBp: number; // persistent HP as share of max (1..10000 while employed)
  strikes: number;
  baseSalary: number; // minor units per act, before rank/mastery/trait modifiers
  hireFloor: number;
  slots: Record<GearSlot, string | null>; // gear instance IDs
  history: HistoryEntry[];
  career: CareerStats;
  status: 'employed' | 'dismissed' | 'fired';
}

export const RANK_ORDER: Rank[] = ['intern', 'associate', 'manager', 'director'];

// ---------------------------------------------------------------- effects & salary

/** All effect lists that apply to this employee (traits, signature, level picks, mastery). Gear added by the company builder. */
export function personalEffects(e: Employee): EffectSpec[][] {
  const lists: EffectSpec[][] = [];
  for (const t of e.traits) {
    const def = TRAITS.get(t) ?? SIGNATURES.get(t);
    if (def) lists.push(def.effects);
  }
  for (const p of e.levelPicks) lists.push(p.effects);
  for (const m of e.mastery.picks) {
    const capstone = m.endsWith('-V');
    const def = MASTERY_UPGRADES.get(capstone ? m.slice(0, -2) : m);
    if (def) lists.push(capstone ? def.capstone : def.pick);
  }
  return lists;
}

export function gearEffects(e: Employee, gearDefOf: (instanceId: string) => { defId: string; upgrade: number } | undefined): EffectSpec[][] {
  const out: EffectSpec[][] = [];
  for (const slot of ['weapon', 'outfit', 'accessory'] as GearSlot[]) {
    const id = e.slots[slot];
    const inst = id ? gearDefOf(id) : undefined;
    const def = inst ? GEAR.get(inst.defId) : undefined;
    if (def) out.push(def.mods);
  }
  return out;
}

export function meta(e: Employee, key: string, extra: EffectSpec[][] = []): number {
  return metaSum([...personalEffects(e), ...extra], key);
}

/** Current salary per act (minor units). Rank and mastery raise it; level-ups never do (EMP-004/005/006). */
export function salaryOf(e: Employee): number {
  const rankMult = (PROGRESSION.rankSalaryMultBp as Record<Rank, number>)[e.rank];
  const promo = meta(e, 'promotionSalaryBp');
  const rankFactor = BP + applyBp(rankMult - BP, BP + promo);
  const masteryFactor = BP + e.mastery.rank * PROGRESSION.masterySalaryStepBp;
  const traitFactor = clamp(BP + meta(e, 'salaryBp'), 2000, 30000);
  return Math.max(100, applyBp(applyBp(applyBp(e.baseSalary, rankFactor), masteryFactor), traitFactor));
}

/** Salary if promoted / advanced, for the consent preview (UX-05). */
export function salaryPreview(e: Employee, change: { rank?: Rank; masteryRank?: number }): number {
  return salaryOf({ ...e, rank: change.rank ?? e.rank, mastery: { ...e.mastery, rank: change.masteryRank ?? e.mastery.rank } });
}

export function hireCost(e: Employee): number {
  return Math.max(0, applyBp(applyBp(e.baseSalary, PROGRESSION.recruitmentSalaryFactorBp), clamp(BP + meta(e, 'hireCostBp'), 0, 30000)));
}

// ---------------------------------------------------------------- level-up offers

export function rollLevelOffer(e: Employee, level: number, rng: Rng, offerId: string, companyQualityBp = 0): LevelOffer {
  const q = meta(e, 'upgradeQualityBp') + companyQualityBp;
  const weights = { ...LEVEL_RARITY_WEIGHTS };
  // Quality shifts weight from common to rare/legendary (bounded).
  const shift = clamp(q, -5000, 10000);
  weights.rare = Math.max(1, applyBp(weights.rare!, BP + shift));
  weights.legendary = Math.max(1, applyBp(weights.legendary!, BP + shift));
  weights.uncommon = Math.max(1, applyBp(weights.uncommon!, BP + Math.trunc(shift / 2)));
  const ownedPerks = new Set(e.levelPicks.map((p) => p.templateId));
  const pool = [...LEVEL_TEMPLATES];
  const choices: LevelPick[] = [];
  const usedTemplates = new Set<string>();
  const usedPerks = new Set<string>();
  while (choices.length < 3) {
    const rarity = rng.weighted([...RARITIES], (r) => weights[r]!) ?? 'common';
    if ((rarity === 'rare' || rarity === 'legendary') && rng.chanceBp(PERK_CHANCE_BP[rarity] ?? 0)) {
      const perks = PERKS.filter((p) => p.rarity.includes(rarity) && !ownedPerks.has(p.id) && !usedPerks.has(p.id));
      if (perks.length) {
        const perk = rng.pick(perks);
        usedPerks.add(perk.id);
        choices.push({ templateId: perk.id, rarity, label: perk.label, effects: perk.effects });
        continue;
      }
    }
    const avail = pool.filter((t) => !usedTemplates.has(t.id));
    const t = rng.weighted(avail, (x) => x.weight * (x.deptBonus.includes(e.department) ? 2 : 1))!;
    usedTemplates.add(t.id);
    const value = t.values[RARITIES.indexOf(rarity)]!;
    const shown = t.op === 'pct' || t.stat.endsWith('Bp') ? `${value > 0 ? '+' : ''}${(value / 100).toFixed(value % 100 ? 1 : 0)}%` : `${value > 0 ? '+' : ''}${value}`;
    choices.push({
      templateId: t.id,
      rarity,
      label: `${t.label} ${shown}`,
      effects: [{ kind: 'stat', stat: t.stat as never, op: t.op, value }],
    });
  }
  return { offerId, level, choices };
}

// ---------------------------------------------------------------- generation

export interface GenContext {
  rng: Rng; // recruitment stream
  cosmetic: Rng; // appearance only
  act: number;
  floor: number;
  idSeq: number;
  /** Trait IDs eligible (unlocked); defaults to all regular traits. */
  traitPool?: string[];
  department?: Department;
}

function rollStat(rng: Rng, base: number): number {
  const spread = applyBp(base, PROGRESSION.statRollBp);
  return Math.max(1, base - spread + rng.int(2 * spread + 1));
}

export function compatibleWith(traits: readonly string[], candidate: string): boolean {
  if (traits.includes(candidate)) return false;
  const def = TRAITS.get(candidate);
  if (!def) return false;
  return !traits.some((t) => def.conflicts.includes(t));
}

function pickTraits(rng: Rng, count: number, pool: string[]): string[] {
  const out: string[] = [];
  const w = PROGRESSION.traitPolarityWeights as Record<string, number>;
  for (let i = 0; i < count; i++) {
    const options = pool.filter((t) => compatibleWith(out, t)).sort();
    if (!options.length) break; // explicit fallback: fewer traits, never an infinite reroll
    const pick = rng.weighted(options, (t) => w[TRAITS.get(t)!.polarity]!);
    if (!pick) break;
    out.push(pick);
  }
  return out;
}

function baseEmployee(id: string, ctx: GenContext, dept: Department): Employee {
  return {
    id, uniqueId: null, name: '', look: { skin: 0, hair: 'short', hairColor: '#111', seed: 0 }, department: dept,
    personality: 'AGGRESSOR', base: {}, traits: [], level: 1, xp: 0, rank: 'intern', levelPicks: [], pendingLevelOffers: [],
    mastery: { path: null, rank: 0, picks: [], xp: 0, pendingOffer: null }, hpBp: BP, strikes: 0, baseSalary: 0,
    hireFloor: ctx.floor, slots: { weapon: null, outfit: null, accessory: null }, history: [],
    career: { battles: 0, knockouts: 0, damage: 0, healing: 0, kills: 0, prevented: 0 }, status: 'employed',
  };
}

/** Late recruits start at an act-scaled level with legitimately generated level-ups (EMP-10). Never auto-promoted. */
function applyStartingLevel(e: Employee, ctx: GenContext): void {
  const byAct = PROGRESSION.lateRecruitLevelByAct;
  const target = clamp((byAct[ctx.act] ?? 1) + meta(e, 'startingLevelBonus'), 1, 10);
  for (let lvl = 2; lvl <= target; lvl++) {
    const offer = rollLevelOffer(e, lvl, ctx.rng, `gen:${e.id}:L${lvl}`);
    e.levelPicks.push(offer.choices[ctx.rng.int(offer.choices.length)]!);
    e.level = lvl;
  }
  e.xp = PROGRESSION.levelXp[e.level] ?? 0;
}

export function generateProcedural(ctx: GenContext): Employee {
  const { rng } = ctx;
  const dept = ctx.department ?? rng.pick(DEPARTMENTS);
  const e = baseEmployee(`EMP-${String(ctx.idSeq).padStart(4, '0')}`, ctx, dept);
  e.name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
  e.look = { skin: ctx.cosmetic.int(SKIN_TONES), hair: ctx.cosmetic.pick(HAIR_STYLES), hairColor: ctx.cosmetic.pick(HAIR_COLORS), seed: ctx.cosmetic.nextU32() };
  const pw = PROGRESSION.personalityWeights as Record<string, number>;
  e.personality = rng.weighted(Object.keys(pw).sort() as Personality[], (p) => pw[p]!)!;
  const db = combatConfig.departmentBase[dept];
  e.base = {
    maxHp: rollStat(rng, db.maxHp), power: rollStat(rng, db.power), defense: rollStat(rng, db.defense),
    intelligence: rollStat(rng, db.intelligence), moveSpeed: db.moveSpeed, attackSpeedBp: db.attackSpeedBp, cooldownBp: db.cooldownBp,
  };
  const tw = PROGRESSION.traitCountWeights as Record<string, number>;
  const count = Number(rng.weighted(['1', '2', '3'], (k) => tw[k]!) ?? '1');
  const pool = ctx.traitPool ?? [...TRAITS.keys()];
  e.traits = pickTraits(rng, count, pool);
  const baseMajor = (PROGRESSION.baseSalaryMajor as Record<Department, number>)[dept];
  const spread = applyBp(baseMajor * 100, PROGRESSION.salaryRollBp);
  e.baseSalary = baseMajor * 100 - spread + rng.int(2 * spread + 1);
  applyStartingLevel(e, ctx);
  return e;
}

export function generateUnique(uniqueId: string, ctx: GenContext): Employee {
  const u = UNIQUES.get(uniqueId);
  if (!u) throw new Error(`unknown unique ${uniqueId}`);
  const e = baseEmployee(`EMP-${String(ctx.idSeq).padStart(4, '0')}`, ctx, u.department);
  e.uniqueId = u.id;
  e.name = u.name.split(' — ')[0]!;
  e.look = { ...u.look, seed: ctx.cosmetic.nextU32() };
  e.personality = u.personality;
  const db = combatConfig.departmentBase[u.department];
  e.base = { moveSpeed: db.moveSpeed, attackSpeedBp: db.attackSpeedBp, cooldownBp: db.cooldownBp, ...u.base };
  e.traits = [...u.traits, u.signature];
  e.baseSalary = u.salaryMajor * 100;
  applyStartingLevel(e, ctx);
  return e;
}

export function isSignature(traitId: string): boolean {
  return traitId.startsWith('SIG-');
}
