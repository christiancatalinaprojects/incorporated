/**
 * Enemy companies (TECH-008: real gear, shared mechanics, act-scaled levels/composition).
 * M4 builds enemies from the 60 archetype seeds' composition directions; M5 authors
 * full archetype definitions, elite and boss exclusive mechanics.
 */
import { BP, applyBp, clamp } from '../core/fixed';
import { Rng } from '../core/rng';
import enemySeeds from '../../../content/seeds/enemies.json';
import bossSeeds from '../../../content/seeds/bosses.json';
import runConfig from '../../../content/config/run.v1.json';
import type { Department, Family, UnitSpec } from '../combat/types';
import { GEAR, type GearSlot } from '../company/content';
import { buildBattleTeam, createCompany, type Company } from '../company/company';
import { addGear, equip } from '../company/gear';
import { canPromote, promote } from '../company/progression';
import { generateProcedural } from '../company/employee';
import { hire } from '../company/recruit';

export const RUN = runConfig;
const EN = runConfig.enemies;

export interface ArchetypeDef { id: string; name: string; environment: string; departments: Department[]; families: Family[]; sizeMod: number; levelMod: number }
const DEPT_WORDS: Record<string, Department> = { sales: 'SALES', security: 'SECURITY', it: 'IT', hr: 'HR', accounting: 'ACCOUNTING', marketing: 'MARKETING' };
const FAMILY_WORDS: Record<string, Family> = {
  office: 'OFFICE', blunt: 'BLUNT', defensive: 'DEFENSIVE', electronic: 'ELECTRONIC', mechanical: 'MECHANICAL', precision: 'PRECISION',
  ballistic: 'BALLISTIC', heavy: 'HEAVY', improvised: 'IMPROVISED', magical: 'MAGICAL', alien: 'ALIEN', medical: 'MEDICAL',
};

function parseArchetype(row: { id: string; name: string; environment: string; direction: string }): ArchetypeDef {
  const words = row.direction.toLowerCase().replace(/[^a-z/ ]/g, ' ').split(/[\s/]+/);
  const depts = [...new Set(words.map((w) => DEPT_WORDS[w]).filter(Boolean) as Department[])];
  const fams = [...new Set(words.map((w) => FAMILY_WORDS[w]).filter(Boolean) as Family[])];
  const text = row.direction.toLowerCase() + ' ' + row.name.toLowerCase();
  const sizeMod = /large|army|swarm|queue|waves/.test(text) ? 1 : /efficient|senior|high rank|high-rank|private|vip/.test(text) ? -1 : 0;
  const levelMod = /large|army|intern/.test(text) ? -1 : /high rank|high-rank|senior|promoted|developed|director|chairman|executive/.test(text) ? 1 : 0;
  return {
    id: row.id, name: row.name, environment: row.environment,
    departments: depts.length && !/mixed/.test(text) ? depts : ['SALES', 'SECURITY', 'IT', 'HR', 'ACCOUNTING', 'MARKETING'],
    families: fams, sizeMod, levelMod,
  };
}

export const ARCHETYPES: ReadonlyMap<string, ArchetypeDef> = new Map(
  (enemySeeds as Array<{ id: string; name: string; environment: string; direction: string }>).map((r) => [r.id, parseArchetype(r)]),
);
export const BOSSES = bossSeeds as Array<{ id: string; name: string; direction: string; fixedFinale: boolean; mythic: string }>;

export type EnemyKind = 'standard' | 'elite' | 'boss';

const RARITY_ORDER = ['common', 'uncommon', 'rare', 'legendary'] as const;

function actIndex(act: number): number {
  return clamp(act, 1, 10);
}

/** Build an enemy squad as a real company (procedural employees, gear, ranks) and convert to combat units. */
export function buildEnemy(opts: { seed: number; act: number; archetypeId: string; kind: EnemyKind; bossId?: string; difficulty?: number; prefix: string; floorInAct?: number }): UnitSpec[] {
  const arch = ARCHETYPES.get(opts.archetypeId)!;
  const a = actIndex(opts.act);
  const endlessActs = Math.max(0, opts.act - 10);
  const rng = Rng.fromSeed(opts.seed, 'enemy');
  const diff = opts.difficulty ?? 1;
  const sizeMod = a < EN.largeSquadsFromAct ? Math.min(0, arch.sizeMod) : arch.sizeMod;
  let size = (EN.sizeByAct[a] ?? 7) + sizeMod + Math.floor(endlessActs / EN.endlessExtraSizeEveryActs);
  const ramp = (EN.floorRampBp as number[])[clamp(opts.floorInAct ?? 3, 1, 5)] ?? BP;
  let level = (EN.levelByAct[a] ?? 10) + arch.levelMod;
  // Bigger squads are individually weaker, smaller elite squads individually stronger.
  let hpBp = (EN.hpBpByAct[a] ?? BP) + endlessActs * EN.endlessHpStepBp + (diff - 1) * 300 - sizeMod * EN.archetypeSizeStatBp;
  let dmgBp = (EN.dmgBpByAct[a] ?? BP) + endlessActs * EN.endlessDmgStepBp + (diff - 1) * 300 - sizeMod * EN.archetypeSizeStatBp;
  hpBp = applyBp(hpBp, ramp);
  dmgBp = applyBp(dmgBp, ramp);
  let rarityCap = EN.gearRarityByAct[a] ?? 4;
  if (opts.kind === 'elite') {
    size += EN.elite.extraSize;
    level += EN.elite.extraLevels;
    hpBp = applyBp(hpBp, EN.elite.hpBpByAct[a] ?? BP);
    dmgBp = applyBp(dmgBp, EN.elite.dmgBp);
    rarityCap += EN.elite.gearRarityBonus;
  }
  if (opts.kind === 'boss') {
    size = (EN.boss.escortsByAct[a] ?? 4) + 1;
    dmgBp = applyBp(dmgBp, EN.boss.dmgBp);
    rarityCap += EN.boss.gearRarityBonus;
  }
  size = clamp(size, 1, 8);
  level = clamp(level, 1, 10);
  rarityCap = clamp(rarityCap, 1, 4);

  let c: Company = createCompany({ name: arch.name, management: 'SPEC-ENTREPRENEUR', healthPlan: 'HPLAN-STARTUP-HEALTH-PLAN', seed: opts.seed, startFunds: 0, workforceCap: 8 });
  c = { ...c, act: Math.min(10, Math.max(1, Math.ceil(level))) };
  for (let i = 0; i < size; i++) {
    const dept = arch.departments[rng.int(arch.departments.length)]!;
    const e = generateProcedural({ rng, cosmetic: Rng.fromSeed(opts.seed + i, 'cosmetic'), act: 1, floor: 1, idSeq: i + 1, department: dept });
    // Act-scaled levels with legitimate generated level-ups (same rules as late recruits).
    const leveled = generateProcedural({ rng: Rng.fromSeed(opts.seed * 31 + i, 'recruitment'), cosmetic: Rng.fromSeed(opts.seed + i, 'cosmetic'), act: levelToAct(level), floor: 1, idSeq: i + 1, department: dept });
    const h = hire(c, { ...leveled, name: e.name, personality: e.personality }, { free: true });
    if (h.ok) c = h.company;
  }
  for (const e of c.employees) while (canPromote(c.employees.find((x) => x.id === e.id)!)) c = promote(c, e.id).company;
  // Gear: weapons from the archetype's family hints when possible, rarity capped by act.
  const allowed = RARITY_ORDER.slice(0, rarityCap);
  for (const e of c.employees) {
    for (const slot of ['weapon', 'outfit', 'accessory'] as GearSlot[]) {
      if (slot !== 'weapon' && rng.chanceBp(EN.emptySlotChanceBp)) continue;
      let pool = [...GEAR.values()].filter((g) => g.slot === slot && g.rarity !== 'mythic' && (allowed as readonly string[]).includes(g.rarity) && !c.gear.some((x) => x.defId === g.id));
      if (slot === 'weapon' && arch.families.length && rng.chanceBp(7000)) {
        const fam = pool.filter((g) => g.family && arch.families.includes(g.family as Family));
        if (fam.length) pool = fam;
      }
      if (!pool.length) continue;
      const pick = pool.sort((x, y) => (x.id < y.id ? -1 : 1))[rng.int(pool.length)]!;
      const add = addGear(c, pick.id, 'enemy', null);
      if (!add.ok || !add.instanceId) continue;
      const q = equip(add.company, add.instanceId, e.id, { free: true });
      c = q.ok ? q.company : add.company;
    }
  }
  let team = buildBattleTeam(c).map((u) => ({
    ...u,
    id: `${opts.prefix}${u.id.replace('EMP-', '')}`,
    modifiers: [...u.modifiers, { stat: 'maxHp' as const, op: 'mult' as const, value: Math.max(1000, hpBp), layer: 'base' as const, source: 'act-scaling' }, { stat: 'damageBp' as const, op: 'flat' as const, value: Math.max(1000, dmgBp) - BP, layer: 'base' as const, source: 'act-scaling' }],
  }));
  if (opts.kind === 'boss') {
    const boss = BOSSES.find((b) => b.id === opts.bossId) ?? BOSSES[0]!;
    const champ: UnitSpec = {
      ...team[0]!,
      id: `${opts.prefix}BOSS`,
      name: boss.name,
      personality: 'STRATEGIST',
      rank: 'director',
      tags: ['boss', boss.id],
      modifiers: [
        ...team[0]!.modifiers,
        { stat: 'maxHp', op: 'mult', value: EN.boss.hpBpByAct[a] ?? 30000, layer: 'base', source: 'boss' },
        { stat: 'power', op: 'flat', value: EN.boss.powerBonus, layer: 'base', source: 'boss' },
        { stat: 'defense', op: 'flat', value: EN.boss.defenseBonus, layer: 'base', source: 'boss' },
        { stat: 'knockbackResistBp', op: 'flat', value: 5000, layer: 'base', source: 'boss' },
      ],
    };
    team = [champ, ...team.slice(1)];
  }
  return team;
}

/** Inverse of lateRecruitLevelByAct: the act whose recruits start at this level. */
function levelToAct(level: number): number {
  const table = [1, 1, 2, 3, 4, 5, 6, 7, 8, 8, 9];
  let act = 1;
  for (let i = 1; i < table.length; i++) if (table[i]! <= level) act = i;
  return act;
}
