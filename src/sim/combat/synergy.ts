/**
 * Battle-start synergy snapshot (COM-004, COM-11, COM-12).
 * Counts are taken once from the committed roster; knockouts never change them.
 * Only the highest reached tier of each synergy applies. Mixed pairs need 2+2.
 */
import combatConfig from '../../../content/config/combat.v1.json';
import type { Department, Family, Modifier, StatKey, UnitSpec, WeaponProfile } from './types';

export interface ActiveSynergy {
  id: string;
  kind: 'department' | 'family' | 'pair';
  key: string;
  count: number;
  tier: 1 | 2 | 3 | null; // null for pairs
  economic: boolean;
}

export interface SynergySnapshot {
  modsByUnit: Map<string, Modifier[]>;
  active: ActiveSynergy[];
  /** Explicitly dynamic conditions (declared, recalculated during battle). */
  dynamic: {
    aggressiveExpansion: boolean; // Sales damage while any Security ally is alive
    damageControl: boolean; // Security damage vs Exposed targets
  };
  healReceivedBpByUnit: Map<string, number>;
}

const THRESHOLDS = [2, 4, 6] as const;
const tierFor = (n: number): 1 | 2 | 3 | null => (n >= 6 ? 3 : n >= 4 ? 2 : n >= 2 ? 1 : null);

export function familyOf(spec: UnitSpec, weapons: ReadonlyMap<string, WeaponProfile>): Family {
  if (!spec.weaponId) return 'UNARMED';
  const w = weapons.get(spec.weaponId);
  if (!w) throw new Error(`unknown weapon ${spec.weaponId}`);
  return w.family;
}

const PAIR_ORDER: Department[] = ['SALES', 'SECURITY', 'IT', 'HR', 'ACCOUNTING', 'MARKETING'];

export function snapshotSynergies(team: readonly UnitSpec[], weapons: ReadonlyMap<string, WeaponProfile>): SynergySnapshot {
  const mods = new Map<string, Modifier[]>(team.map((u) => [u.id, []]));
  const add = (unitId: string, stat: StatKey, value: number, source: string) => {
    if (value === 0) return;
    mods.get(unitId)!.push({ stat, op: 'flat', value, layer: 'synergy', source });
  };
  const active: ActiveSynergy[] = [];
  const healReceived = new Map<string, number>();
  void THRESHOLDS;

  // Department synergies — recipients: matching department (Accounting revenue → company, economic).
  const deptCount = new Map<Department, number>();
  for (const u of team) deptCount.set(u.department, (deptCount.get(u.department) ?? 0) + 1);
  for (const dept of PAIR_ORDER) {
    const n = deptCount.get(dept) ?? 0;
    const tier = tierFor(n);
    if (!tier) continue;
    const cfg = combatConfig.departmentSynergy[dept];
    const value = cfg.tiers[tier - 1]!;
    const economic = 'economic' in cfg && cfg.economic === true;
    active.push({ id: `SYN-DEPT-${dept}`, kind: 'department', key: dept, count: n, tier, economic });
    if (economic) continue; // revenue snapshot handled by the economy layer (M3)
    for (const u of team) if (u.department === dept) add(u.id, cfg.stat as StatKey, value, `SYN-DEPT-${dept}`);
  }

  // Weapon family synergies.
  const famCount = new Map<Family, number>();
  for (const u of team) {
    const f = familyOf(u, weapons);
    famCount.set(f, (famCount.get(f) ?? 0) + 1);
  }
  for (const [fam, n] of [...famCount.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const tier = tierFor(n);
    if (!tier) continue;
    const cfg = combatConfig.familySynergy[fam];
    const economic = 'economic' in cfg && cfg.economic === true;
    active.push({ id: `SYN-FAM-${fam}`, kind: 'family', key: fam, count: n, tier, economic });
    for (const m of cfg.mods) {
      const value = m.tiers[tier - 1]!;
      for (const u of team) {
        if (cfg.recipient === 'company' || familyOf(u, weapons) === fam) add(u.id, m.stat as StatKey, value, `SYN-FAM-${fam}`);
      }
    }
  }

  // Mixed-department pairs: at least two of each.
  const bp = combatConfig.pairSynergyBp;
  const dyn = { aggressiveExpansion: false, damageControl: false };
  const of = (d: Department) => team.filter((u) => u.department === d);
  for (let i = 0; i < PAIR_ORDER.length; i++) {
    for (let j = i + 1; j < PAIR_ORDER.length; j++) {
      const a = PAIR_ORDER[i]!;
      const b = PAIR_ORDER[j]!;
      const na = deptCount.get(a) ?? 0;
      const nb = deptCount.get(b) ?? 0;
      if (na < 2 || nb < 2) continue;
      const id = `SYN-PAIR-${a}-${b}`;
      let economic = false;
      const both = [...of(a), ...of(b)];
      switch (`${a}+${b}`) {
        case 'SALES+SECURITY': dyn.aggressiveExpansion = true; break;
        case 'SALES+IT': of('SALES').forEach((u) => add(u.id, 'cooldownBp', bp * 2, id)); break;
        case 'SALES+HR': of('SALES').forEach((u) => healReceived.set(u.id, (healReceived.get(u.id) ?? 0) + bp * 3)); break;
        case 'SALES+ACCOUNTING': economic = true; break;
        case 'SALES+MARKETING': both.forEach((u) => add(u.id, 'critMultBp', bp * 2, id)); break;
        case 'SECURITY+IT': both.forEach((u) => add(u.id, 'statusResistBp', bp * 2, id)); break;
        case 'SECURITY+HR':
          of('SECURITY').forEach((u) => mods.get(u.id)!.push({ stat: 'maxHp', op: 'pct', value: bp, layer: 'synergy', source: id }));
          of('HR').forEach((u) => add(u.id, 'healingBp', bp, id));
          break;
        case 'SECURITY+ACCOUNTING': team.forEach((u) => add(u.id, 'damageTakenBp', -(bp * 3) / 5, id)); break;
        case 'SECURITY+MARKETING': dyn.damageControl = true; break;
        case 'IT+HR':
          of('HR').forEach((u) => add(u.id, 'cooldownBp', bp * 2, id));
          of('IT').forEach((u) => add(u.id, 'abilityBp', bp, id));
          break;
        case 'IT+ACCOUNTING': both.forEach((u) => add(u.id, 'intelligence', 5, id)); break;
        case 'IT+MARKETING': both.forEach((u) => add(u.id, 'abilityBp', bp, id)); break;
        case 'HR+ACCOUNTING': economic = true; break;
        case 'HR+MARKETING': both.forEach((u) => add(u.id, 'abilityBp', bp, id)); break;
        case 'ACCOUNTING+MARKETING': economic = true; break;
      }
      active.push({ id, kind: 'pair', key: `${a}+${b}`, count: Math.min(na, nb), tier: null, economic });
    }
  }

  return { modsByUnit: mods, active, dynamic: dyn, healReceivedBpByUnit: healReceived };
}
