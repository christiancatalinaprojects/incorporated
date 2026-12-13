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
import bossData from '../../../content/authored/bosses.v1.json';
import bossTuning from '../../../content/config/boss-tuning.v1.json';
import eliteData from '../../../content/authored/elites.v1.json';
import eliteSeeds from '../../../content/seeds/elites.json';
import type { AbilityDef } from '../combat/abilities';
import type { EnemyRules } from '../meta/rules';
import { META } from '../meta/catalog';
import type { Department, Family, Modifier, UnitSpec } from '../combat/types';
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
export function buildEnemy(opts: { seed: number; act: number; archetypeId: string; kind: EnemyKind; bossId?: string; difficulty?: number; prefix: string; floorInAct?: number; repeat?: number; rules?: EnemyRules; comboBossId?: string | null }): UnitSpec[] {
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
  // Difficulty tier / challenge modifiers (META-002/004).
  if (opts.rules) {
    hpBp = applyBp(hpBp, BP + opts.rules.hpBp);
    dmgBp = applyBp(dmgBp, BP + opts.rules.dmgBp);
  }
  let rarityCap = EN.gearRarityByAct[a] ?? 4;
  if (opts.kind === 'elite') {
    size += EN.elite.extraSize;
    level += EN.elite.extraLevels;
    hpBp = applyBp(hpBp, EN.elite.hpBpByAct[a] ?? BP);
    dmgBp = applyBp(dmgBp, EN.elite.dmgBp);
    rarityCap += EN.elite.gearRarityBonus;
  }
  if (opts.kind === 'boss') {
    size = BOSS_DEFS[opts.bossId ?? '']?.members ? 6 : Math.min(7, (EN.boss.escortsByAct[a] ?? 4) + 1 + (opts.rules?.extraEscorts ?? 0));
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
  if (opts.kind === 'elite') team = eliteTeam(team, eliteFor(opts.archetypeId, opts.seed));
  if (opts.kind === 'boss') {
    team = bossTeam(team, opts.bossId ?? BOSSES[0]!.id, a, opts.prefix, opts.repeat ?? 0, endlessActs);
    if (opts.comboBossId) {
      // Endless combination: a second concept's champion joins at reduced HP (META-003).
      const second = bossTeam([team[team.length - 1]!], opts.comboBossId, a, `${opts.prefix}C`, opts.repeat ?? 0, endlessActs)[0]!;
      const combo: UnitSpec = { ...second, modifiers: [...second.modifiers, { stat: 'maxHp', op: 'mult', value: META.endless.comboHpBp, layer: 'base', source: 'boss' }], tags: [...(second.tags ?? []), 'combo'] };
      team = [...team.slice(0, -1), combo];
    }
  }
  if (opts.rules?.stats.length) {
    team = team.map((u) => ({ ...u, modifiers: [...u.modifiers, ...opts.rules!.stats.map((s) => ({ stat: s.stat, op: 'flat' as const, value: s.value, layer: 'base' as const, source: 'difficulty' }))] }));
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

// ---------------------------------------------------------------- bosses (M5, D-068)

export interface BossMember { name: string; department: Department; personality: UnitSpec['personality']; weaponId: string | null; abilities: AbilityDef[] }
export interface BossDef {
  champion: { department: Department; personality: UnitSpec['personality']; weaponId: string | null; name?: string };
  members?: BossMember[];
  threats: string[];
  abilities: AbilityDef[];
  rematch: AbilityDef[];
}
export const BOSS_DEFS = bossData.bosses as unknown as Record<string, BossDef>;
const REMATCH = bossData.rematch;

/** The boss's champion (and, for the Board, its five directors) built on top of real generated units. */
function bossTeam(team0: UnitSpec[], bossId: string, a: number, prefix: string, repeat: number, endlessActs = 0): UnitSpec[] {
  let team = team0;
  const seed = BOSSES.find((b) => b.id === bossId) ?? BOSSES[0]!;
  const def = BOSS_DEFS[seed.id]!;
  const r = clamp(repeat, 0, REMATCH.maxRepeat);
  const tune = (bossTuning.bosses as Record<string, { hpBp: number; dmgBp: number }>)[seed.id] ?? { hpBp: BP, dmgBp: BP };
  // Endless bosses scale from the Act 9 curve (Act 10's is sized for the six-person Board) by +10% per act.
  const actHp = endlessActs > 0 ? applyBp(EN.boss.hpBpByAct[9] ?? 100000, BP + endlessActs * 1000) : (EN.boss.hpBpByAct[a] ?? 30000);
  const hpMult = applyBp(applyBp(actHp, BP + r * REMATCH.hpBpPerRepeat), tune.hpBp);
  const bossMods = (hp: number): Modifier[] => [
    { stat: 'maxHp', op: 'mult', value: hp, layer: 'base', source: 'boss' },
    { stat: 'power', op: 'flat', value: EN.boss.powerBonus, layer: 'base', source: 'boss' },
    { stat: 'defense', op: 'flat', value: EN.boss.defenseBonus, layer: 'base', source: 'boss' },
    { stat: 'knockbackResistBp', op: 'flat', value: 5000, layer: 'base', source: 'boss' },
    { stat: 'damageBp', op: 'flat', value: r * REMATCH.damageBpPerRepeat, layer: 'base', source: 'boss' },
  ];
  // Per-boss damage tuning applies to the whole boss side, summons included (they inherit 'boss-tuning').
  const tuneMod: Modifier = { stat: 'damageBp', op: 'flat', value: tune.dmgBp - BP, layer: 'base', source: 'boss-tuning' };
  team = team.map((u) => ({ ...u, modifiers: [...u.modifiers, tuneMod] }));
  const champ: UnitSpec = {
    ...team[0]!,
    id: `${prefix}BOSS`,
    name: def.champion.name ?? seed.name,
    department: def.champion.department,
    personality: def.champion.personality,
    weaponId: def.champion.weaponId,
    rank: 'director',
    tags: ['boss', seed.id, `repeat:${r}`],
    triggered: [...(team[0]!.triggered ?? []), ...def.abilities, ...(r > 0 ? def.rematch : [])],
    modifiers: [...team[0]!.modifiers, ...bossMods(hpMult)],
  };
  if (!def.members) return [champ, ...team.slice(1)];
  const members = def.members.map((m, i): UnitSpec => {
    const baseUnit = team[i + 1] ?? team[0]!;
    return {
      ...baseUnit,
      id: `${prefix}DIR${i + 1}`,
      name: m.name,
      department: m.department,
      personality: m.personality,
      weaponId: m.weaponId,
      rank: 'director',
      tags: ['boss', 'board', seed.id],
      triggered: [...(baseUnit.triggered ?? []), ...m.abilities],
      modifiers: [...baseUnit.modifiers, ...bossMods(applyBp(hpMult, EN.boss.boardMemberHpBp))],
    };
  });
  return [champ, ...members];
}

// ---------------------------------------------------------------- elites (M5)

export interface EliteDef { threats: string[]; leader: AbilityDef[]; members: AbilityDef[] }
export const ELITE_DEFS = eliteData.elites as unknown as Record<string, EliteDef>;
const ELITE_SEEDS = eliteSeeds as Array<{ id: string; name: string; environment: string }>;

/** The elite concept for an elite squad: one of its environment's two concepts, fixed by the encounter seed. */
export function eliteFor(archetypeId: string, seed: number): string {
  const env = ARCHETYPES.get(archetypeId)?.environment;
  const pool = ELITE_SEEDS.filter((e) => e.environment === env).map((e) => e.id).sort();
  const all = pool.length ? pool : ELITE_SEEDS.map((e) => e.id).sort();
  return all[(seed >>> 0) % all.length]!;
}
export const eliteName = (id: string) => ELITE_SEEDS.find((e) => e.id === id)?.name ?? id;

function eliteTeam(team: UnitSpec[], eliteId: string): UnitSpec[] {
  const def = ELITE_DEFS[eliteId];
  if (!def) return team;
  return team.map((u, i) => ({
    ...u,
    tags: [...(u.tags ?? []), 'elite', eliteId, ...(i === 0 ? ['elite-leader'] : [])],
    triggered: [...(u.triggered ?? []), ...(i === 0 ? def.leader : []), ...def.members],
  }));
}
