/**
 * The 24 department abilities as declarative data (CONTENT_BIBLE §2, EMP-001).
 * One small interpreter in battle.ts runs every ability; no per-ability code.
 * Values are TUNABLE first-pass numbers (M1).
 */
import type { Department, Rank, StatKey, StatusId } from './types';

export type Selector =
  | 'self'
  | 'currentTarget'
  | 'mostInjuredAlly'
  | 'mostAfflictedAlly'
  | 'triggerAlly'
  | 'highestPowerAlly'
  | 'deptAllies'
  | 'allAllies'
  | 'otherAllies2'
  | 'enemiesNearSelf'
  | 'allEnemies'
  // Boss/elite selectors (M5)
  | 'otherAllies'
  | 'weakestOtherAlly'
  | 'highestSalaryEnemy'
  | 'highestThreatEnemy'
  | 'lowestHpEnemy'
  | 'backlineEnemies';

/** A unit a boss can call in mid-battle (bounded reinforcements). Stats scale from the summoner's base. */
export interface SummonTemplate {
  name: string;
  department: Department;
  personality: import('./types').Personality;
  weaponId: string | null;
  rank: Rank;
  /** Share of the summoner's base stats (maxHp, power, defense, intelligence). */
  statBp: number;
}

export type Action =
  | { type: 'damage'; target: Selector; baseDamage: number; scaling: 'power' | 'intelligence'; staggerMs?: number; knockback?: number }
  | { type: 'heal'; target: Selector; ofMaxHpBp: number; scaling: 'intelligence' }
  | { type: 'barrier'; target: Selector; ofMaxHpBp: number }
  | { type: 'status'; target: Selector; status: StatusId; stacks: number; durationMs?: number; magnitude?: number }
  | { type: 'buff'; target: Selector; stat: StatKey; value: number; durationMs: number }
  | { type: 'cleanse'; target: Selector; count: number }
  | { type: 'interrupt'; target: Selector; delayMs: number }
  | { type: 'spreadPositive'; count: number }
  | { type: 'entitlement'; kind: string; amountBp: number }
  | { type: 'chargeAbilities'; fractionBp: number }
  | { type: 'delayAbilities'; delayMs: number }
  // ---- Boss/elite exclusive actions (M5, D-068). All bounded and deterministic.
  | { type: 'announce'; text: string; style: 'phase' | 'telegraph' | 'arena' | 'boss' }
  | { type: 'telegraph'; text: string; delayMs: number; actions: Action[] }
  | { type: 'summon'; summon: SummonTemplate; count: number; maxAlive: number }
  | { type: 'sacrifice'; healOfVictimMaxHpBp: number; buffs: Array<{ stat: StatKey; value: number; durationMs: number }> }
  | { type: 'debuffTopStat'; target: Selector; stats: StatKey[]; fractionBp: number; maxValue: number; durationMs: number }
  | { type: 'suppressSynergy'; target: Selector; fractionBp: number; durationMs: number }
  | { type: 'adapt'; resistBp: number; durationMs: number }
  | { type: 'healCut'; target: Selector; bp: number; durationMs: number }
  | { type: 'payrollPressure'; stat: StatKey; perPctOverBp: number; maxBp: number; durationMs: number }
  | { type: 'scaleWithAllies'; stat: StatKey; perAllyValue: number; durationMs: number };

export type Trigger =
  | { type: 'periodic'; cooldownMs: number; initialMs: number }
  | { type: 'battleStart' }
  | { type: 'onKill' }
  | { type: 'allyLowHp'; thresholdBp: number; cooldownMs: number }
  | { type: 'victory' }
  | { type: 'passive' }
  | { type: 'onCrit'; cooldownMs: number }
  | { type: 'selfLowHpOnce'; thresholdBp: number }
  | { type: 'allyKnockedOut'; maxUses: number };

/** Passive keys are read directly by the damage pipeline. */
export type PassiveKey = 'closeTheDeal' | 'bodyguard' | 'costReduction';

export interface AbilityDef {
  id: string;
  name: string;
  /** Department abilities only; trait/signature/mastery/gear effects leave these undefined. */
  department?: Department;
  rank?: Rank;
  trigger: Trigger;
  actions: Action[];
  passive?: PassiveKey;
  /** Radius for 'enemiesNearSelf' / aura passives (arena units). */
  radius?: number;
  /** Ability-specific numbers for passives. */
  params?: Record<string, number>;
}

export const ABILITIES: AbilityDef[] = [
  // ---- Sales ----
  { id: 'ABL-SALES-1', name: 'Cold Call', department: 'SALES', rank: 'intern',
    trigger: { type: 'periodic', cooldownMs: 6000, initialMs: 3000 },
    actions: [{ type: 'damage', target: 'currentTarget', baseDamage: 55, scaling: 'power' }] },
  { id: 'ABL-SALES-2', name: 'Close the Deal', department: 'SALES', rank: 'associate',
    trigger: { type: 'passive' }, actions: [], passive: 'closeTheDeal', params: { belowHpBp: 3000, bonusBp: 3000 } },
  { id: 'ABL-SALES-3', name: 'Sales Momentum', department: 'SALES', rank: 'manager',
    trigger: { type: 'onKill' }, actions: [{ type: 'status', target: 'self', status: 'haste', stacks: 2, durationMs: 4000 }] },
  { id: 'ABL-SALES-4', name: 'Record-Breaking Quarter', department: 'SALES', rank: 'director',
    trigger: { type: 'periodic', cooldownMs: 14000, initialMs: 7000 },
    actions: [{ type: 'buff', target: 'deptAllies', stat: 'damageBp', value: 2000, durationMs: 5000 }] },

  // ---- Security ----
  { id: 'ABL-SECURITY-1', name: 'Security Check', department: 'SECURITY', rank: 'intern',
    trigger: { type: 'periodic', cooldownMs: 5000, initialMs: 2500 },
    actions: [{ type: 'damage', target: 'currentTarget', baseDamage: 35, scaling: 'power', staggerMs: 350, knockback: 60 }] },
  { id: 'ABL-SECURITY-2', name: 'Bodyguard', department: 'SECURITY', rank: 'associate',
    trigger: { type: 'passive' }, actions: [], passive: 'bodyguard', radius: 150, params: { allyBelowHpBp: 5000, shareBp: 3000 } },
  { id: 'ABL-SECURITY-3', name: 'Lockdown', department: 'SECURITY', rank: 'manager',
    trigger: { type: 'periodic', cooldownMs: 10000, initialMs: 5000 }, radius: 160,
    actions: [{ type: 'status', target: 'enemiesNearSelf', status: 'chill', stacks: 2, durationMs: 3000 }] },
  { id: 'ABL-SECURITY-4', name: 'Emergency Response', department: 'SECURITY', rank: 'director',
    trigger: { type: 'allyLowHp', thresholdBp: 3000, cooldownMs: 10000 },
    actions: [{ type: 'barrier', target: 'triggerAlly', ofMaxHpBp: 2000 }] },

  // ---- IT ----
  { id: 'ABL-IT-1', name: 'Technical Difficulties', department: 'IT', rank: 'intern',
    trigger: { type: 'periodic', cooldownMs: 6000, initialMs: 2000 },
    actions: [{ type: 'status', target: 'currentTarget', status: 'chill', stacks: 1, durationMs: 4000 }] },
  { id: 'ABL-IT-2', name: 'System Crash', department: 'IT', rank: 'associate',
    trigger: { type: 'periodic', cooldownMs: 9000, initialMs: 4500 },
    actions: [
      { type: 'interrupt', target: 'currentTarget', delayMs: 2000 },
      { type: 'status', target: 'currentTarget', status: 'shock', stacks: 1, durationMs: 3000 },
    ] },
  { id: 'ABL-IT-3', name: 'Overclock', department: 'IT', rank: 'manager',
    trigger: { type: 'periodic', cooldownMs: 12000, initialMs: 6000 },
    actions: [{ type: 'status', target: 'otherAllies2', status: 'haste', stacks: 2, durationMs: 4000 }] },
  { id: 'ABL-IT-4', name: 'Total Shutdown', department: 'IT', rank: 'director',
    trigger: { type: 'periodic', cooldownMs: 18000, initialMs: 9000 },
    actions: [
      { type: 'status', target: 'allEnemies', status: 'shock', stacks: 1, durationMs: 3000 },
      { type: 'interrupt', target: 'allEnemies', delayMs: 1500 },
    ] },

  // ---- HR ----
  { id: 'ABL-HR-1', name: 'Wellness Check', department: 'HR', rank: 'intern',
    trigger: { type: 'periodic', cooldownMs: 5000, initialMs: 2500 },
    actions: [{ type: 'heal', target: 'mostInjuredAlly', ofMaxHpBp: 700, scaling: 'intelligence' }] },
  { id: 'ABL-HR-2', name: 'Conflict Resolution', department: 'HR', rank: 'associate',
    trigger: { type: 'periodic', cooldownMs: 8000, initialMs: 4000 },
    actions: [{ type: 'cleanse', target: 'mostAfflictedAlly', count: 1 }] },
  { id: 'ABL-HR-3', name: 'Employee Assistance', department: 'HR', rank: 'manager',
    trigger: { type: 'allyLowHp', thresholdBp: 2500, cooldownMs: 12000 },
    actions: [{ type: 'heal', target: 'triggerAlly', ofMaxHpBp: 1400, scaling: 'intelligence' }] },
  { id: 'ABL-HR-4', name: 'Mandatory Wellness Seminar', department: 'HR', rank: 'director',
    trigger: { type: 'periodic', cooldownMs: 20000, initialMs: 10000 },
    actions: [
      { type: 'heal', target: 'allAllies', ofMaxHpBp: 500, scaling: 'intelligence' },
      { type: 'barrier', target: 'allAllies', ofMaxHpBp: 500 },
    ] },

  // ---- Accounting ----
  { id: 'ABL-ACCOUNTING-1', name: 'Calculate Risk', department: 'ACCOUNTING', rank: 'intern',
    trigger: { type: 'battleStart' }, actions: [], params: { defensePerIntBp: 4000 } },
  { id: 'ABL-ACCOUNTING-2', name: 'Cost Reduction', department: 'ACCOUNTING', rank: 'associate',
    trigger: { type: 'passive' }, actions: [], passive: 'costReduction', radius: 220, params: { reductionBp: 600 } },
  { id: 'ABL-ACCOUNTING-3', name: 'Profit Margin', department: 'ACCOUNTING', rank: 'manager',
    trigger: { type: 'victory' }, actions: [{ type: 'entitlement', kind: 'profit_margin', amountBp: 1000 }] },
  { id: 'ABL-ACCOUNTING-4', name: 'Financial Leverage', department: 'ACCOUNTING', rank: 'director',
    trigger: { type: 'battleStart' }, actions: [], params: { cashPerBp: 10, maxBp: 1500 } },

  // ---- Marketing ----
  { id: 'ABL-MARKETING-1', name: 'Brand Awareness', department: 'MARKETING', rank: 'intern',
    trigger: { type: 'periodic', cooldownMs: 8000, initialMs: 3000 },
    actions: [{ type: 'buff', target: 'highestPowerAlly', stat: 'damageBp', value: 1500, durationMs: 4000 }] },
  { id: 'ABL-MARKETING-2', name: 'Negative Publicity', department: 'MARKETING', rank: 'associate',
    trigger: { type: 'periodic', cooldownMs: 7000, initialMs: 3500 },
    actions: [{ type: 'status', target: 'currentTarget', status: 'exposed', stacks: 1, durationMs: 5000 }] },
  { id: 'ABL-MARKETING-3', name: 'Viral Campaign', department: 'MARKETING', rank: 'manager',
    trigger: { type: 'periodic', cooldownMs: 12000, initialMs: 6000 },
    actions: [{ type: 'spreadPositive', count: 2 }] },
  { id: 'ABL-MARKETING-4', name: 'Market Domination', department: 'MARKETING', rank: 'director',
    trigger: { type: 'periodic', cooldownMs: 20000, initialMs: 10000 },
    actions: [{ type: 'buff', target: 'allAllies', stat: 'damageBp', value: 1200, durationMs: 5000 }] },
];

export const ABILITY_BY_ID = new Map(ABILITIES.map((a) => [a.id, a]));
export const ABILITY_BASE_HEAL = 0; // heals are % of max HP scaled by intelligence
