/**
 * Company setup (RUN-003, MGT-001): six management starts with distinct workforce,
 * capacity, funds, health plan and passive; randomized starting team options; common
 * starter weapons. Deterministic per seed.
 */
import { Rng, withStream } from '../core/rng';
import { GEAR } from './content';
import { createCompany, type Company } from './company';
import { ECONOMY, companyMeta } from './corporate';
import { isAvailable, type RunRulesOnCompany } from './availability';
import { workforceCapOf } from './company';
import { applyBp } from '../core/fixed';
import { PROGRESSION } from './content';
import { applyXp } from './progression';
import { addGear, equip } from './gear';
import { generateCandidate, hire } from './recruit';
import { uniqueChanceBp } from './shop';
import { UNIQUES } from './content';
import { DEPARTMENTS, generateUnique, type Employee } from './employee';
import type { Department } from '../combat/types';

const FRONTLINE: Department[] = ['SALES', 'SECURITY', 'MARKETING'];

export const MANAGEMENT_SPECS = Object.keys(ECONOMY.starts).sort();

type StartCfg = { employees: number; workforceCap: number; funds: number; healthPlan: string; payrollCapacity: number };

export function startConfig(spec: string): StartCfg {
  const cfg = (ECONOMY.starts as Record<string, StartCfg>)[spec];
  if (!cfg) throw new Error(`unknown management spec ${spec}`);
  return cfg;
}

export function emptyStart(spec: string, seed: number, name = 'New Company', rules?: { company: RunRulesOnCompany; startFundsBp: number }): Company {
  const cfg = startConfig(spec);
  const funds = rules ? Math.max(0, applyBp(cfg.funds * 100, 10000 + rules.startFundsBp)) : cfg.funds * 100;
  const c = createCompany({
    name, management: spec, healthPlan: cfg.healthPlan, seed, startFunds: funds,
    workforceCap: cfg.workforceCap, payrollCapacity: cfg.payrollCapacity * 100,
  });
  return rules ? { ...c, rules: rules.company } : c;
}

/** Three randomized starting team options (each a list of candidates); a unique can rarely appear. */
export function startingTeamOptions(spec: string, seed: number, rules?: { company: RunRulesOnCompany; startFundsBp: number }): { company: Company; options: Employee[][] } {
  let c = emptyStart(spec, seed, 'New Company', rules);
  const cfg = startConfig(spec);
  const options: Employee[][] = [];
  for (let o = 0; o < ECONOMY.startingTeamOptions; o++) {
    const team: Employee[] = [];
    // D-062: every option has distinct departments (up to six) and at least one frontline
    // department (Sales/Security/Marketing), so no starting choice is unplayable on floor 1.
    const plan = withStream(c.rng, 'recruitment', (rng) => {
      const order = rng.shuffle([...DEPARTMENTS]);
      const front = order.findIndex((d) => FRONTLINE.includes(d));
      const target = cfg.employees > 1 ? 1 : 0;
      if (front !== target) [order[target], order[front]] = [order[front]!, order[target]!]; // slot 0 may become a unique
      return order;
    });
    c = { ...c, rng: plan.bank };
    // A start never exceeds the run's workforce cap (challenge modifiers can lower it).
    const teamSize = Math.min(cfg.employees, workforceCapOf(c));
    for (let i = 0; i < teamSize; i++) {
      const roll = withStream(c.rng, 'recruitment', (rng) => rng.chanceBp(Math.floor(uniqueChanceBp(c) / 2)));
      c = { ...c, rng: roll.bank };
      const taken = new Set([...options.flat(), ...team].map((e) => e.uniqueId).filter(Boolean));
      const uniques = [...UNIQUES.keys()].filter((u) => !taken.has(u) && isAvailable(c, u)).sort();
      // D-070 Nepotist: one starting option always includes a unique (option A's first seat).
      const guaranteed = o === 0 && i === 0 && companyMeta(c, 'startUniqueGuaranteed') > 0;
      if ((roll.value || guaranteed) && uniques.length && i === 0) {
        const pick = withStream(c.rng, 'recruitment', (rng) => rng.pick(uniques));
        c = { ...c, rng: pick.bank };
        const seq = c.seq.employee;
        const e = generateUnique(pick.value, { rng: Rng.fromSeed(seed + seq, 'recruitment'), cosmetic: Rng.fromSeed(seed + seq, 'cosmetic'), act: 1, floor: 1, idSeq: seq });
        c = { ...c, seq: { ...c.seq, employee: seq + 1 } };
        team.push(e);
      } else {
        const g = generateCandidate(c, { department: plan.value[i % plan.value.length] });
        c = g.company;
        team.push(g.candidate);
      }
    }
    options.push(team);
  }
  return { company: c, options };
}

/** Commit a starting team: hire for free and give each employee a common starter weapon. */
export function commitStart(c: Company, team: Employee[]): Company {
  let next = c;
  const commons = [...GEAR.values()].filter((g) => g.slot === 'weapon' && g.rarity === ECONOMY.starterWeaponRarity && isAvailable(c, g.id)).map((g) => g.id).sort();
  for (const e of team) {
    const h = hire(next, e, { free: true });
    if (!h.ok) throw new Error(`starting hire failed: ${h.reason}`);
    next = h.company;
    const pick = withStream(next.rng, 'equipment', (rng) => rng.pick(commons.filter((id) => !next.gear.some((g) => g.defId === id))));
    next = { ...next, rng: pick.bank };
    const a = addGear(next, pick.value, 'starter', null);
    if (a.ok && a.instanceId) {
      next = a.company;
      const eq = equip(next, a.instanceId, e.id, { free: true }); // starter kit is issued free
      if (eq.ok) next = eq.company;
      // D-070 Innovator: starter weapons arrive pre-upgraded.
      const ups = Math.min(3, companyMeta(next, 'startWeaponUpgrades'));
      if (ups > 0) next = { ...next, gear: next.gear.map((g) => (g.instanceId === a.instanceId ? { ...g, upgrade: ups } : g)) };
    }
  }
  // D-070 People Person: the founding team starts one level up (normal level-up choices are offered).
  const lv = companyMeta(next, 'startLevelBonus');
  if (lv > 0) {
    const need = (PROGRESSION.levelXp as number[])[2] ?? 100; // cumulative XP for level 2
    next = applyXp(next, next.employees.map((e) => ({ employeeId: e.id, xp: need * lv, roleBonusBp: 0, knockedOut: false })));
  }
  return next;
}

export function quickStart(spec: string, seed: number, option = 0, rules?: { company: RunRulesOnCompany; startFundsBp: number }): Company {
  const { company, options } = startingTeamOptions(spec, seed, rules);
  return commitStart(company, options[option]!);
}
