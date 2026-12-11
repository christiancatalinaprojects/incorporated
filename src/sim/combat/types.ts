/**
 * Combat domain types (TECH-004). Everything is integer: HP/damage in points,
 * time in ms, percentages in basis points (10000 = 100%), positions in
 * milli-arena-units (1 arena unit = 1000).
 */

export type Side = 'player' | 'enemy';
export type Department = 'SALES' | 'SECURITY' | 'IT' | 'HR' | 'ACCOUNTING' | 'MARKETING';
export type Personality =
  | 'AGGRESSOR'
  | 'OPPORTUNIST'
  | 'CHALLENGER'
  | 'ASSASSIN'
  | 'GUARDIAN'
  | 'STRATEGIST'
  | 'COWARD'
  | 'WILDCARD';
export type Rank = 'intern' | 'associate' | 'manager' | 'director';
export const RANK_ORDER: Rank[] = ['intern', 'associate', 'manager', 'director'];
export type Row = 'front' | 'mid' | 'back';
export type Family =
  | 'BLUNT' | 'BLADE' | 'UNARMED' | 'OFFICE' | 'HEAVY' | 'BALLISTIC' | 'PRECISION' | 'EXPLOSIVE'
  | 'MECHANICAL' | 'ELECTRONIC' | 'ELEMENTAL' | 'MEDICAL' | 'DEFENSIVE' | 'IMPROVISED' | 'MAGICAL' | 'ALIEN';

/** Proficient families per department (CONTENT_BIBLE §2, LOCKED assignments). */
export const PROFICIENCY: Record<Department, Family[]> = {
  SALES: ['BALLISTIC', 'PRECISION', 'BLADE'],
  SECURITY: ['BLUNT', 'HEAVY', 'DEFENSIVE', 'UNARMED'],
  IT: ['ELECTRONIC', 'MECHANICAL', 'ALIEN'],
  HR: ['MEDICAL', 'OFFICE'],
  ACCOUNTING: ['OFFICE', 'PRECISION'],
  MARKETING: ['IMPROVISED', 'MAGICAL', 'ELEMENTAL', 'EXPLOSIVE'],
};

/** Final combat stats; all integers. */
export interface Stats {
  maxHp: number;
  power: number;
  defense: number;
  intelligence: number;
  moveSpeed: number; // arena units / second
  attackSpeedBp: number; // bonus; +10000 = twice as fast
  critChanceBp: number;
  critMultBp: number; // 20000 = 2x
  penetrationBp: number;
  damageBp: number; // outgoing damage bonus
  damageTakenBp: number; // incoming modifier (negative = reduction)
  healingBp: number;
  abilityBp: number;
  cooldownBp: number; // cooldown speed bonus
  statusPowerBp: number;
  statusResistBp: number;
  knockbackBp: number;
  knockbackResistBp: number;
  areaBp: number;
  revenueBp: number; // economic; snapshot only, not used in combat
}
export type StatKey = keyof Stats;

export type ModOp = 'flat' | 'pct' | 'mult';
export type ModLayer = 'base' | 'level' | 'gear' | 'trait' | 'corporate' | 'management' | 'synergy' | 'temporary';
export const LAYER_ORDER: ModLayer[] = ['base', 'level', 'gear', 'trait', 'corporate', 'management', 'synergy', 'temporary'];

export interface Modifier {
  stat: StatKey;
  op: ModOp;
  /** flat: raw points/bp added; pct: bp added to the additive % layer; mult: factor in bp (10000 = x1). */
  value: number;
  layer: ModLayer;
  source: string;
}

export type StatusId =
  | 'burn' | 'bleed' | 'chill' | 'shock' | 'stun' | 'poison' | 'weakened' | 'exposed' | 'haste' | 'barrier';

export interface OnHitStatus {
  status: StatusId;
  chanceBp: number;
  stacks: number;
  magnitude?: number; // DOT damage per second per stack, weakened bp, barrier points
  durationMs?: number;
}

export type Behavior = 'swing' | 'combo' | 'projectile' | 'burst' | 'beam' | 'heal';

export interface WeaponProfile {
  id: string;
  family: Family;
  behavior: Behavior;
  baseDamage: number;
  intervalMs: number;
  range: number;
  scaling: 'power' | 'intelligence';
  cleave?: number;
  hits?: number;
  hitGapMs?: number;
  projectileSpeed?: number;
  splashRadius?: number;
  knockback?: number;
  staggerMs?: number;
  critChanceBp?: number;
  critMultBp?: number;
  penetrationBp?: number;
  selfBarrierOfMaxHpBp?: number;
  cooldownRefundMs?: number;
  onHit?: OnHitStatus;
}

/** Conditions re-checked during battle (explicitly dynamic effects, COM-004). */
export type DynCondition =
  | { type: 'selfHpBelowBp'; bp: number }
  | { type: 'selfHpAboveBp'; bp: number }
  | { type: 'targetHpBelowBp'; bp: number }
  | { type: 'targetHasStatus'; status: StatusId }
  | { type: 'overtime' }
  | { type: 'injured' };

export type DynStat = 'damageBp' | 'critChanceBp' | 'critMultBp' | 'attackSpeedBp' | 'moveSpeed' | 'damageTakenBp' | 'healingBp' | 'defense';

export interface DynamicMod {
  when: DynCondition;
  stat: DynStat;
  value: number;
  source: string;
}

/** Everything the battle needs about one unit, prepared before battle start. */
export interface UnitSpec {
  id: string;
  name: string;
  department: Department;
  personality: Personality;
  rank: Rank;
  level: number;
  /** Base attributes before modifiers (procedural roll or authored). */
  base: Partial<Stats>;
  modifiers: Modifier[];
  /** null = unarmed (department attack, counts as UNARMED family). */
  weaponId: string | null;
  /** Explicit rare effects (policies/gear) — bounded. */
  koPreventionCharges?: number;
  reviveOnce?: { hpBp: number } | null;
  row?: Row; // manual formation override
  /** Extra healing received (bp), e.g. Workaholic −, Employee Incentives +. */
  healReceivedBp?: number;
  /** Persistent HP carried between battles; omitted = full. Clamped to [1, max]. */
  startHp?: number;
  /** Persistent HP as a share of max HP (basis points); used by the company layer. */
  startHpBp?: number;
  /** Weapon upgrade level 0..3 (+10% weapon output per level, TUNABLE). */
  weaponUpgrade?: number;
  /** Effects whose conditions are checked during battle. */
  dynamicMods?: DynamicMod[];
  /** Triggered effects from traits, signatures, mastery, level perks and gear. */
  triggered?: import('./abilities').AbilityDef[];
  /** 'boss', 'elite', boss concept id, 'summon' … (presentation and exclusive mechanics). */
  tags?: string[];
  /** Salary per act (minor units); boss mechanics may target high earners. */
  salary?: number;
  /** Presentation only (never read by the simulation): appearance and visible gear for the art rig. */
  look?: { skin: number; hair: string; hairColor: string };
  outfitId?: string | null;
  accessoryId?: string | null;
}

export interface BattleSetup {
  seed: number;
  player: UnitSpec[];
  enemy: UnitSpec[];
  /** Company cash snapshot for bounded cash-derived effects (Financial Leverage). */
  playerCash?: number;
  enemyCash?: number;
  label?: string;
  /** Company-wide KO prevention charges for the player side (policies, e.g. Emergency Protocol). */
  playerSharedKoPrevention?: number;
  /** Company-wide one-time revival for the first player unit knocked out (e.g. Emergency Evacuation), share of max HP. */
  playerSharedReviveBp?: number;
  /** Test fixtures / future authored content: extra weapon profiles by id. */
  extraWeapons?: WeaponProfile[];
  /** Player payroll utilization at battle start (bp; 10000 = at capacity), for bounded boss pressure. */
  playerPayrollUtilBp?: number;
}

export type BattleOutcome = 'victory' | 'defeat';
export type EndReason = 'enemies_defeated' | 'player_defeated' | 'simultaneous_ko' | 'timeout';

export interface UnitReport {
  id: string;
  name: string;
  side: Side;
  department: Department;
  startHp: number;
  endHp: number;
  maxHp: number;
  knockedOut: boolean;
  koCount: number;
  revived: boolean;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  prevented: number;
  disruptionMs: number;
  statusesApplied: number;
  abilityUses: number;
  kills: number;
  /** Bounded role contribution score used for XP weighting (M2). */
  contribution: number;
}

export interface BattleResult {
  outcome: BattleOutcome;
  reason: EndReason;
  timeMs: number;
  ticks: number;
  units: UnitReport[];
  /** Economic entitlements flagged by abilities (Profit Margin) — settled by M3 economy. */
  entitlements: Array<{ unitId: string; kind: string; amountBp: number }>;
  traceHash: string;
  rngDraws: number;
  eventCount: number;
}
