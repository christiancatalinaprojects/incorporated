/**
 * Typed registries over seed + authored content used by the company layer.
 * Pure data; no I/O at runtime (JSON is bundled).
 */
import traitSeeds from '../../../content/seeds/traits.json';
import uniqueSeeds from '../../../content/seeds/uniques.json';
import signatureSeeds from '../../../content/seeds/signatures.json';
import pathSeeds from '../../../content/seeds/masteryPaths.json';
import upgradeSeeds from '../../../content/seeds/masteryUpgrades.json';
import weaponSeeds from '../../../content/seeds/weapons.json';
import outfitSeeds from '../../../content/seeds/outfits.json';
import accessorySeeds from '../../../content/seeds/accessories.json';
import mythicSeeds from '../../../content/seeds/mythics.json';
import traitData from '../../../content/authored/traits.v1.json';
import uniqueData from '../../../content/authored/uniques.v1.json';
import masteryData from '../../../content/authored/mastery.v1.json';
import levelData from '../../../content/authored/levelups.v1.json';
import gearData from '../../../content/authored/gear.v1.json';
import progression from '../../../content/config/progression.v1.json';
import type { Department, Personality, Stats } from '../combat/types';
import type { EffectSpec } from './effects';

export const PROGRESSION = progression;

export interface TraitDef {
  id: string;
  name: string;
  polarity: 'positive' | 'negative' | 'situational';
  conflicts: string[];
  effects: EffectSpec[];
}
export const TRAITS: ReadonlyMap<string, TraitDef> = new Map(
  (traitSeeds as Array<{ id: string; name: string; polarity: TraitDef['polarity']; conflicts: string[] }>).map((t) => [
    t.id,
    { ...t, effects: ((traitData.traits as Record<string, EffectSpec[]>)[t.id] ?? []) as EffectSpec[] },
  ]),
);

export interface SignatureDef { id: string; name: string; unique: string; effects: EffectSpec[] }
export const SIGNATURES: ReadonlyMap<string, SignatureDef> = new Map(
  (signatureSeeds as Array<{ id: string; name: string; unique: string }>).map((s) => [
    s.id,
    { ...s, effects: ((uniqueData.signatures as Record<string, EffectSpec[]>)[s.id] ?? []) as EffectSpec[] },
  ]),
);

export interface UniqueDef {
  id: string;
  name: string;
  department: Department;
  personality: Personality;
  traits: string[]; // regular trait IDs
  signature: string;
  base: Partial<Stats>;
  salaryMajor: number;
  look: { skin: number; hair: string; hairColor: string };
}
const deptKey = (id: string) => id.replace('DEPT-', '') as Department;
const persKey = (id: string) => id.replace('PERS-', '') as Personality;
export const UNIQUES: ReadonlyMap<string, UniqueDef> = new Map(
  (uniqueSeeds as Array<{ id: string; name: string; department: string; personality: string; startingTraits: string[]; signature: string }>).map(
    (u) => {
      const a = (uniqueData.uniques as Record<string, { base: Partial<Stats>; salary: number; look: UniqueDef['look'] }>)[u.id]!;
      return [
        u.id,
        {
          id: u.id, name: u.name, department: deptKey(u.department), personality: persKey(u.personality),
          traits: u.startingTraits, signature: u.signature, base: a.base, salaryMajor: a.salary, look: a.look,
        },
      ];
    },
  ),
);

export interface MasteryPathDef { id: string; name: string; department: Department; upgrades: string[] }
export interface MasteryUpgradeDef { id: string; name: string; path: string; pick: EffectSpec[]; capstone: EffectSpec[] }
export const MASTERY_UPGRADES: ReadonlyMap<string, MasteryUpgradeDef> = new Map(
  (upgradeSeeds as Array<{ id: string; name: string; path: string }>).map((m) => {
    const a = (masteryData.upgrades as Record<string, { pick: EffectSpec[]; capstone: EffectSpec[] }>)[m.id]!;
    return [m.id, { ...m, pick: a.pick, capstone: a.capstone }];
  }),
);
export const MASTERY_PATHS: ReadonlyMap<string, MasteryPathDef> = new Map(
  (pathSeeds as Array<{ id: string; name: string; department: string }>).map((p) => [
    p.id,
    {
      id: p.id, name: p.name, department: deptKey(p.department),
      upgrades: [...MASTERY_UPGRADES.values()].filter((u) => u.path === p.id).map((u) => u.id).sort(),
    },
  ]),
);
export const MAX_PICKS_PER_BASE = masteryData.maxPicksPerBase;

export interface LevelTemplate { id: string; label: string; stat: string; op: 'flat' | 'pct'; values: number[]; weight: number; deptBonus: string[] }
export interface PerkDef { id: string; label: string; rarity: string[]; effects: EffectSpec[] }
export const LEVEL_TEMPLATES = levelData.stats as LevelTemplate[];
export const PERKS = levelData.perks as unknown as PerkDef[];
export const LEVEL_RARITY_WEIGHTS = levelData.rarityWeights as Record<string, number>;
export const PERK_CHANCE_BP = levelData.perkChanceBp as Record<string, number>;

export type GearSlot = 'weapon' | 'outfit' | 'accessory';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary' | 'mythic';
export interface GearDef {
  id: string;
  name: string;
  slot: GearSlot;
  rarity: Rarity;
  family: string | null;
  mods: EffectSpec[];
  bossExclusive: string | null;
  baseValue: number; // minor units
}
const valueOf = (r: Rarity) => (progression.gear.baseValueMajor as Record<string, number>)[r]! * 100;
type GearSeed = { id: string; name: string; slot: GearSlot; family: string | null; bossExclusive: string | null };
const gearTable = (seeds: GearSeed[], data: Record<string, { rarity: string; mods: EffectSpec[] }>) =>
  seeds.map((g): [string, GearDef] => {
    const a = data[g.id]!;
    const rarity = a.rarity as Rarity;
    return [g.id, { id: g.id, name: g.name, slot: g.slot, rarity, family: g.family?.replace('FAM-', '') ?? null, mods: a.mods, bossExclusive: g.bossExclusive, baseValue: valueOf(rarity) }];
  });
export const GEAR: ReadonlyMap<string, GearDef> = new Map([
  ...gearTable(weaponSeeds as GearSeed[], gearData.weapons as never),
  ...gearTable(outfitSeeds as GearSeed[], gearData.outfits as never),
  ...gearTable(accessorySeeds as GearSeed[], gearData.accessories as never),
  ...gearTable(mythicSeeds as GearSeed[], gearData.mythics as never),
]);
