import { createCompany, type Company } from '../../src/sim/company/company';
import { generateCandidate, hire } from '../../src/sim/company/recruit';
import { addGear, equip } from '../../src/sim/company/gear';
import type { BattleResult, Department, UnitReport } from '../../src/sim/combat/types';

export function company(seed = 1, funds = 100_000, cap = 8, plan = 'HPLAN-STARTUP-HEALTH-PLAN'): Company {
  return createCompany({ name: 'Test Co', management: 'SPEC-ENTREPRENEUR', healthPlan: plan, seed, startFunds: funds, workforceCap: cap });
}

export function withStaff(c: Company, depts: Department[]): Company {
  let next = c;
  for (const d of depts) {
    const g = generateCandidate(next, { department: d });
    const h = hire(g.company, g.candidate, { free: true });
    if (!h.ok) throw new Error(h.reason);
    next = h.company;
  }
  return next;
}

export function give(c: Company, defId: string, employeeId?: string): { company: Company; instanceId: string } {
  const a = addGear(c, defId, 'test', null);
  if (!a.ok || !a.instanceId) throw new Error(a.ok ? 'no id' : a.reason);
  if (!employeeId) return { company: a.company, instanceId: a.instanceId };
  const e = equip(a.company, a.instanceId, employeeId);
  if (!e.ok) throw new Error(e.reason);
  return { company: e.company, instanceId: a.instanceId };
}

export function fakeResult(c: Company, over: Partial<Record<string, Partial<UnitReport>>> = {}, outcome: 'victory' | 'defeat' = 'victory'): BattleResult {
  return {
    outcome,
    reason: outcome === 'victory' ? 'enemies_defeated' : 'player_defeated',
    timeMs: 30000,
    ticks: 3000,
    units: c.employees.map((e, i) => ({
      id: e.id, name: e.name, side: 'player', department: e.department, startHp: 600, endHp: 300, maxHp: 600,
      knockedOut: false, koCount: 0, revived: false, damageDealt: 100 * (i + 1), damageTaken: 300, healingDone: 0,
      prevented: 0, disruptionMs: 0, statusesApplied: 0, abilityUses: 0, kills: 0, contribution: 100 * (i + 1),
      ...(over[e.id] ?? {}),
    })),
    entitlements: [],
    traceHash: 'test',
    rngDraws: 0,
    eventCount: 0,
  };
}
