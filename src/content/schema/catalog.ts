/**
 * Content schema registry (TECH-002, TECH-010, CONTENT_BIBLE §1).
 *
 * Every catalog entry has a stable machine ID and a `stage`:
 *   - 'seed'     : concept row converted from CONTENT_REGISTER / CONTENT_BIBLE.
 *                  Name + direction only. NOT runnable, NOT approved content.
 *   - 'runnable' : mechanics authored (effects, values) and exercised by tests;
 *                  final art/audio references still pending.
 *   - 'authored' : complete definition including final art/audio refs.
 *
 * The validator enforces locked counts and references at every stage, and the
 * production gate (M5) requires every entry to be 'authored'.
 */
import { z } from 'zod';

export const Stage = z.enum(['seed', 'runnable', 'authored']);
export type Stage = z.infer<typeof Stage>;

export const Rarity = z.enum(['common', 'uncommon', 'rare', 'legendary', 'mythic']);

const id = (prefix: string) =>
  z.string().regex(new RegExp(`^${prefix}-[A-Z0-9]+(-[A-Z0-9]+)*$`), `ID must start with ${prefix}-`);

const base = {
  name: z.string().min(1),
  stage: Stage,
  /** Design direction text from the register; replaced by real effects when authored. */
  direction: z.string().min(1),
  /** Origin doc + row, for traceability. */
  source: z.string().min(1),
  /** Names flagged for originality / legal / sensitivity review (OPEN-10). */
  reviewFlags: z.array(z.string()).default([]),
};

export const DEPARTMENT_IDS = ['SALES', 'SECURITY', 'IT', 'HR', 'ACCOUNTING', 'MARKETING'] as const;
export const DepartmentKey = z.enum(DEPARTMENT_IDS);

export const Department = z.object({
  id: id('DEPT'),
  key: DepartmentKey,
  ...base,
  proficientFamilies: z.array(id('FAM')).min(1),
});

export const WeaponFamily = z.object({
  id: id('FAM'),
  ...base,
  recipient: z.enum(['users', 'company']),
});

export const Ability = z.object({
  id: id('ABL'),
  ...base,
  department: id('DEPT'),
  rank: z.enum(['intern', 'associate', 'manager', 'director']),
});

export const Personality = z.object({ id: id('PERS'), ...base });

export const Status = z.object({
  id: id('STS'),
  ...base,
  stacking: z.string().min(1),
});

export const Reaction = z.object({
  id: id('RXN'),
  ...base,
  statuses: z.tuple([id('STS'), id('STS')]),
});

export const Gear = z.object({
  id: z.string().regex(/^(WPN|OUT|ACC|MYTH)-[A-Z0-9-]+$/),
  ...base,
  slot: z.enum(['weapon', 'outfit', 'accessory']),
  family: id('FAM').nullable(),
  group: z.string().nullable(),
  rarity: Rarity.nullable(),
  bossExclusive: id('BOSS').nullable(),
});

export const Trait = z.object({
  id: id('TRT'),
  ...base,
  polarity: z.enum(['positive', 'negative', 'situational']),
  conflicts: z.array(id('TRT')).default([]),
});

export const Signature = z.object({ id: id('SIG'), ...base, unique: id('UNQ') });

export const Unique = z.object({
  id: id('UNQ'),
  ...base,
  department: id('DEPT'),
  personality: id('PERS'),
  startingTraits: z.array(id('TRT')),
  signature: id('SIG'),
  recruitmentEvent: id('EVT').nullable(),
  personalEvent: id('EVT').nullable(),
});

export const MasteryPath = z.object({ id: id('MPATH'), ...base, department: id('DEPT') });
export const MasteryUpgrade = z.object({ id: id('MAS'), ...base, path: id('MPATH') });

export const Asset = z.object({
  id: id('AST'),
  ...base,
  category: z.string().min(1),
  rarity: Rarity.exclude(['mythic']).nullable(),
});

export const Policy = z.object({
  id: id('POL'),
  ...base,
  category: z.string().min(1),
  primaryHealthPlan: z.boolean(),
});

export const HealthPlan = z.object({
  id: id('HPLAN'),
  ...base,
  management: id('SPEC'),
  routineBp: z.tuple([z.number().int(), z.number().int()]),
  koBp: z.number().int(),
  costDirection: z.string(),
});

export const ManagementSpec = z.object({ id: id('SPEC'), ...base, branch: id('BRANCH') });
export const ManagementBranch = z.object({ id: id('BRANCH'), ...base });
export const Skill = z.object({
  id: id('SKL'),
  ...base,
  branch: id('BRANCH'),
  index: z.number().int().min(1).max(8),
  tier: z.enum(['foundation', 'specialization', 'advanced', 'mastery']),
  prerequisites: z.array(id('SKL')),
});

export const DeptSynergy = z.object({ id: id('SYN'), ...base, department: id('DEPT') });
export const PairSynergy = z.object({
  id: id('SYN'),
  ...base,
  departments: z.tuple([id('DEPT'), id('DEPT')]),
});
export const FamilySynergy = z.object({ id: id('SYN'), ...base, family: id('FAM') });

export const Environment = z.object({ id: id('ENV'), ...base, act: z.number().int().min(1).max(10) });

export const Enemy = z.object({ id: id('ENM'), ...base, environment: id('ENV') });
export const Elite = z.object({ id: id('ELT'), ...base, environment: id('ENV') });

export const Boss = z.object({
  id: id('BOSS'),
  ...base,
  mythic: id('MYTH'),
  fixedFinale: z.boolean(),
});

export const Event = z.object({
  id: id('EVT'),
  ...base,
  pool: z.string().min(1),
  environment: id('ENV').nullable(),
  repetition: z.enum(['generic', 'major']),
});

export const DifficultyTier = z.object({ id: id('DIFF'), ...base, tier: z.number().int().min(1).max(10) });
export const ResearchDept = z.object({ id: id('RES'), ...base });

export const CATALOG_SCHEMAS = {
  departments: Department,
  weaponFamilies: WeaponFamily,
  abilities: Ability,
  personalities: Personality,
  statuses: Status,
  reactions: Reaction,
  weapons: Gear,
  outfits: Gear,
  accessories: Gear,
  mythics: Gear,
  traits: Trait,
  signatures: Signature,
  uniques: Unique,
  masteryPaths: MasteryPath,
  masteryUpgrades: MasteryUpgrade,
  assets: Asset,
  policies: Policy,
  healthPlans: HealthPlan,
  managementSpecs: ManagementSpec,
  managementBranches: ManagementBranch,
  skills: Skill,
  deptSynergies: DeptSynergy,
  pairSynergies: PairSynergy,
  familySynergies: FamilySynergy,
  environments: Environment,
  enemies: Enemy,
  elites: Elite,
  bosses: Boss,
  events: Event,
  difficultyTiers: DifficultyTier,
  researchDepts: ResearchDept,
} as const;

export type CatalogName = keyof typeof CATALOG_SCHEMAS;
export type Catalogs = { [K in CatalogName]: z.infer<(typeof CATALOG_SCHEMAS)[K]>[] };

/** LOCKED counts (BALANCE_CONFIG.locked, CONTENT_BIBLE §1, DECISION_REGISTER §3). */
export const LOCKED_COUNTS: Record<CatalogName, number> = {
  departments: 6,
  weaponFamilies: 16,
  abilities: 24,
  personalities: 8,
  statuses: 10,
  reactions: 4,
  weapons: 96,
  outfits: 60,
  accessories: 60,
  mythics: 13,
  traits: 80,
  signatures: 30,
  uniques: 30,
  masteryPaths: 18,
  masteryUpgrades: 90,
  assets: 200,
  policies: 50,
  healthPlans: 6,
  managementSpecs: 6,
  managementBranches: 6,
  skills: 48,
  deptSynergies: 6,
  pairSynergies: 15,
  familySynergies: 16,
  environments: 10,
  enemies: 60,
  elites: 20,
  bosses: 13,
  events: 100,
  difficultyTiers: 10,
  researchDepts: 6,
};
