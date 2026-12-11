/**
 * Placeholder team builders for tests, the headless bench and the M1 fight
 * picker. These are NOT enemy archetypes (those are authored in M5); they use
 * department base stats plus a simple level bonus.
 */
import type { BattleSetup, Department, Personality, Rank, Row, UnitSpec } from './types';

export interface UnitOpts {
  weapon?: string | null;
  personality?: Personality;
  rank?: Rank;
  level?: number;
  row?: Row;
  name?: string;
}

const DEPT_NAMES: Record<Department, string[]> = {
  SALES: ['Brad', 'Tiff', 'Kyle', 'Dana'],
  SECURITY: ['Moose', 'Rhonda', 'Tank', 'Lou'],
  IT: ['Raj', 'Pixel', 'Neil', 'Bits'],
  HR: ['Carol', 'Deb', 'Gail', 'Sue'],
  ACCOUNTING: ['Stan', 'Marge', 'Ledger', 'Penny'],
  MARKETING: ['Skye', 'Jaxon', 'Brie', 'Zed'],
};

/** Level bonus (placeholder for M2's level-up choices): +4% HP and +1 power/int per level above 1. */
export function unit(id: string, department: Department, o: UnitOpts = {}): UnitSpec {
  const level = o.level ?? 1;
  const names = DEPT_NAMES[department];
  const idx = Math.abs(id.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % names.length;
  return {
    id,
    name: o.name ?? names[idx]!,
    department,
    personality: o.personality ?? 'AGGRESSOR',
    rank: o.rank ?? 'intern',
    level,
    base: {},
    modifiers:
      level > 1
        ? [
            { stat: 'maxHp', op: 'pct', value: (level - 1) * 400, layer: 'level', source: `level-${level}` },
            { stat: 'power', op: 'flat', value: level - 1, layer: 'level', source: `level-${level}` },
            { stat: 'intelligence', op: 'flat', value: level - 1, layer: 'level', source: `level-${level}` },
          ]
        : [],
    weaponId: o.weapon === undefined ? null : o.weapon,
    ...(o.row ? { row: o.row } : {}),
  };
}

export interface Preset {
  id: string;
  label: string;
  description: string;
  build: (seed: number) => BattleSetup;
}

const p = (prefix: string, specs: Array<[Department, UnitOpts]>) =>
  specs.map(([d, o], i) => unit(`${prefix}${i + 1}`, d, o));

export const PRESETS: Preset[] = [
  {
    id: 'starter',
    label: 'Act 1 brawl (4 v 4)',
    description: 'Mixed starter crews with basic office gear.',
    build: (seed) => ({
      seed,
      label: 'Act 1 brawl',
      player: p('P', [
        ['SECURITY', { weapon: 'WPN-001', personality: 'GUARDIAN' }],
        ['SALES', { weapon: 'WPN-010', personality: 'OPPORTUNIST' }],
        ['HR', { weapon: 'WPN-068', personality: 'GUARDIAN' }],
        ['IT', { weapon: 'WPN-057', personality: 'STRATEGIST' }],
      ]),
      enemy: p('E', [
        ['SECURITY', { weapon: 'WPN-080' }],
        ['SALES', { weapon: 'WPN-032', personality: 'ASSASSIN' }],
        ['MARKETING', { weapon: null, personality: 'WILDCARD' }],
        ['ACCOUNTING', { weapon: 'WPN-019', personality: 'COWARD' }],
      ]),
    }),
  },
  {
    id: 'mirror',
    label: 'Mirror match (5 v 5)',
    description: 'Identical teams; checks fairness and determinism.',
    build: (seed) => {
      const team = (pre: string) =>
        p(pre, [
          ['SECURITY', { weapon: 'WPN-027', personality: 'GUARDIAN', rank: 'associate', level: 3 }],
          ['SALES', { weapon: 'WPN-010', rank: 'associate', level: 3 }],
          ['IT', { weapon: 'WPN-093', personality: 'STRATEGIST', rank: 'associate', level: 3 }],
          ['HR', { weapon: 'WPN-068', rank: 'associate', level: 3 }],
          ['MARKETING', { weapon: 'WPN-046', personality: 'ASSASSIN', rank: 'associate', level: 3 }],
        ]);
      return { seed, label: 'Mirror match', player: team('P'), enemy: team('E') };
    },
  },
  {
    id: 'melee-vs-ranged',
    label: 'Melee vs Ranged (4 v 4)',
    description: 'Frontline bruisers against a backline firing squad.',
    build: (seed) => ({
      seed,
      label: 'Melee vs Ranged',
      player: p('P', [
        ['SECURITY', { weapon: 'WPN-027', level: 4, rank: 'associate' }],
        ['SECURITY', { weapon: 'WPN-001', level: 4, rank: 'associate' }],
        ['SALES', { weapon: 'WPN-010', level: 4, rank: 'associate' }],
        ['SALES', { weapon: 'WPN-013', level: 4, rank: 'associate' }],
      ]),
      enemy: p('E', [
        ['SALES', { weapon: 'WPN-032', level: 4, rank: 'associate' }],
        ['SALES', { weapon: 'WPN-041', level: 4, rank: 'associate' }],
        ['IT', { weapon: 'WPN-051', level: 4, rank: 'associate' }],
        ['MARKETING', { weapon: 'WPN-046', level: 4, rank: 'associate' }],
      ]),
    }),
  },
  {
    id: 'statuses',
    label: 'Status showcase (4 v 4)',
    description: 'Burn, shock, chill, exposed and reactions.',
    build: (seed) => ({
      seed,
      label: 'Status showcase',
      player: p('P', [
        ['MARKETING', { weapon: 'WPN-063', rank: 'manager', level: 6 }],
        ['IT', { weapon: 'WPN-057', rank: 'manager', level: 6 }],
        ['IT', { weapon: null, rank: 'manager', level: 6 }],
        ['MARKETING', { weapon: 'WPN-085', rank: 'manager', level: 6 }],
      ]),
      enemy: p('E', [
        ['SECURITY', { weapon: 'WPN-076', rank: 'manager', level: 6 }],
        ['HR', { weapon: 'WPN-068', rank: 'manager', level: 6 }],
        ['SALES', { weapon: 'WPN-010', rank: 'manager', level: 6 }],
        ['ACCOUNTING', { weapon: 'WPN-019', rank: 'manager', level: 6 }],
      ]),
    }),
  },
  {
    id: 'swarm',
    label: 'Intern Army (3 v 8)',
    description: 'Small veteran crew against a swarm of interns.',
    build: (seed) => ({
      seed,
      label: 'Intern Army',
      player: p('P', [
        ['SECURITY', { weapon: 'WPN-001', rank: 'manager', level: 7, personality: 'GUARDIAN' }],
        ['SALES', { weapon: 'WPN-010', rank: 'manager', level: 7 }],
        ['HR', { weapon: 'WPN-068', rank: 'manager', level: 7 }],
      ]),
      enemy: p(
        'E',
        (['SALES', 'SECURITY', 'IT', 'HR', 'ACCOUNTING', 'MARKETING', 'SALES', 'IT'] as Department[]).map(
          (d) => [d, { weapon: null, personality: 'AGGRESSOR' as Personality }] as [Department, UnitOpts],
        ),
      ),
    }),
  },
  {
    id: 'directors',
    label: 'Directors (8 v 8)',
    description: 'Late-game full rosters with every ability unlocked.',
    build: (seed) => {
      const team = (pre: string, flip: boolean) =>
        p(pre, [
          ['SECURITY', { weapon: 'WPN-027', personality: 'GUARDIAN', rank: 'director', level: 10 }],
          ['SECURITY', { weapon: 'WPN-076', personality: 'GUARDIAN', rank: 'director', level: 10 }],
          ['SALES', { weapon: flip ? 'WPN-041' : 'WPN-010', personality: 'OPPORTUNIST', rank: 'director', level: 10 }],
          ['SALES', { weapon: 'WPN-032', rank: 'director', level: 10 }],
          ['IT', { weapon: 'WPN-057', personality: 'STRATEGIST', rank: 'director', level: 10 }],
          ['HR', { weapon: 'WPN-068', rank: 'director', level: 10 }],
          ['ACCOUNTING', { weapon: 'WPN-019', personality: 'COWARD', rank: 'director', level: 10 }],
          ['MARKETING', { weapon: 'WPN-046', personality: 'ASSASSIN', rank: 'director', level: 10 }],
        ]);
      return { seed, label: 'Directors', player: team('P', false), enemy: team('E', true), playerCash: 50_000, enemyCash: 50_000 };
    },
  },
];
