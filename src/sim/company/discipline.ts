/**
 * Discipline, removal and post-victory recovery (EMP-007, COR-003, TECH-003 steps 5–6,
 * QA EMP-01/02/04, POL-03, ECO-01).
 *
 * Order after a won battle (TECH-003): rewards entitlements → discipline/strikes →
 * terminations (free gear return) → healthcare for those still employed → progression.
 */
import { BP, applyBp, clamp } from '../core/fixed';
import { withStream } from '../core/rng';
import { post } from '../economy/ledger';
import type { BattleResult } from '../combat/types';
import { PROGRESSION, TRAITS } from './content';
import { meta, salaryOf, compatibleWith, isSignature, type Employee } from './employee';
import { returnAllGear } from './gear';
import { clone, findEmployee, type Company } from './company';
import { companyMeta, ECONOMY } from './corporate';

const STRIKE_LABEL = ['Good Standing', 'Written Warning', 'Called to Office', 'PIP', 'Fired'];
export const strikeLabel = (n: number) => STRIKE_LABEL[clamp(n, 0, 4)]!;

export interface DisciplineOutcome {
  company: Company;
  strikes: Array<{ employeeId: string; strikes: number; prevented: boolean }>;
  fired: string[];
  terminal: boolean;
}

/** One knockout strike per employee per battle, even if revived (EMP-04). Fourth strike fires (EMP-01). */
export function applyBattleDiscipline(c: Company, result: BattleResult): DisciplineOutcome {
  let next = clone(c);
  const strikes: DisciplineOutcome['strikes'] = [];
  const fired: string[] = [];
  for (const u of result.units) {
    if (u.side !== 'player' || !u.knockedOut) continue;
    const e = findEmployee(next, u.id);
    if (!e) continue;
    // Prevention order (stable, POL-02): personal chance (Professional) → policy chance
    // (Progressive Discipline) → limited policy charges (Second Chances, Legal Immunity).
    // Charges are consumed only when nothing earlier already prevented the strike.
    const preventBp = clamp(meta(e, 'disciplinePreventBp'), 0, 9000);
    const r = withStream(next.rng, 'events', (rng) => rng.chanceBp(preventBp));
    next.rng = r.bank;
    let waivedBy: string | null = r.value ? 'Professional' : null;
    if (!waivedBy) {
      const policyBp = clamp(companyMeta(next, 'strikeWaiveChanceBp'), 0, 9000);
      const r2 = withStream(next.rng, 'events', (rng) => rng.chanceBp(policyBp));
      next.rng = r2.bank;
      if (r2.value) waivedBy = 'Progressive Discipline';
    }
    if (!waivedBy) {
      for (const pol of ['POL-008', 'POL-047']) {
        if (!next.policies.includes(pol)) continue;
        const key = `${pol}:${next.act}`;
        if ((next.policyUses[key] ?? 0) >= 1) continue;
        next.policyUses = { ...next.policyUses, [key]: (next.policyUses[key] ?? 0) + 1 };
        waivedBy = pol === 'POL-008' ? 'Second Chances' : 'Legal Immunity';
        break;
      }
    }
    if (waivedBy) {
      strikes.push({ employeeId: e.id, strikes: e.strikes, prevented: true });
      e.history.push({ floor: next.floor, kind: 'discipline', text: `Knocked out — strike waived (${waivedBy})` });
      continue;
    }
    e.strikes++;
    e.career.knockouts++;
    strikes.push({ employeeId: e.id, strikes: e.strikes, prevented: false });
    e.history.push({ floor: next.floor, kind: 'discipline', text: `Knocked out — ${strikeLabel(e.strikes)}` });
    if (e.strikes >= PROGRESSION.strikesToFire) fired.push(e.id);
  }
  for (const id of fired) next = removeEmployee(next, id, 'fired');
  const terminal = next.employees.length === 0;
  if (terminal) next.terminal = { reason: 'all_employees_removed' };
  return { company: next, strikes, fired, terminal };
}

/** Remove from roster: gear returns free, history kept in alumni, unique stays consumed. Accrued wages stay in the payroll ledger. */
export function removeEmployee(c: Company, employeeId: string, why: 'fired' | 'dismissed'): Company {
  const withGear = returnAllGear(c, employeeId);
  const next = clone(withGear);
  const idx = next.employees.findIndex((e) => e.id === employeeId);
  if (idx < 0) return c;
  const [e] = next.employees.splice(idx, 1);
  e!.status = why;
  e!.pendingLevelOffers = []; // no actionable upgrades after termination
  e!.mastery.pendingOffer = null;
  e!.history.push({ floor: next.floor, kind: why, text: why === 'fired' ? 'Terminated (four strikes)' : 'Dismissed' });
  next.alumni.push(e!);
  return next;
}

export function severanceFor(c: Company, e: Employee): number {
  if (companyMeta(c, 'firstActSeveranceFree') > 0 && Math.ceil(e.hireFloor / 5) === c.act) return 0; // Temp-to-Hire
  const companyMod = companyMeta(c, 'severanceBp'); // employees (Patricia) + policies (Golden Parachute)
  return applyBp(applyBp(salaryOf(e), PROGRESSION.severanceBp), clamp(BP + companyMod, 0, BP));
}

/** Voluntary dismissal (EMP-007, EMP-02): last employee can't be dismissed; severance must be affordable; no change on rejection. */
export function dismiss(c: Company, employeeId: string): { ok: boolean; company: Company; severance?: number; reason?: string } {
  const e = findEmployee(c, employeeId);
  if (!e) return { ok: false, company: c, reason: 'not_found' };
  if (c.employees.length <= 1) return { ok: false, company: c, reason: 'last_employee' };
  const severance = severanceFor(c, e);
  const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'severance', amount: -severance, floor: c.floor, refs: { employee: e.id } });
  if (!r.ok) return { ok: false, company: c, reason: 'insufficient_funds' };
  const paid = { ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } };
  return { ok: true, company: removeEmployee(paid, employeeId, 'dismissed'), severance };
}

export interface RecoveryOutcome {
  company: Company;
  healed: Array<{ employeeId: string; fromBp: number; toBp: number; ko: boolean }>;
  treatmentCost: number; // mandatory liability, settled by the economy layer (M3)
}

type PlanCfg = { routineBp: number[]; koBp: number; feeMajor: { routine: number; perKo: number } };

/**
 * Post-victory healthcare (COR-003): survivors recover a routine share of max HP;
 * knocked-out employees return to a positive share (never left unplayable). Only
 * still-employed employees are treated. Never applied after a defeat.
 */
export function applyRecovery(c: Company, result: BattleResult): RecoveryOutcome {
  if (result.outcome !== 'victory') return { company: c, healed: [], treatmentCost: 0 };
  const plan = (PROGRESSION.recovery.plans as Record<string, PlanCfg>)[c.healthPlan] ?? (ECONOMY.primaryPolicyPlans as Record<string, PlanCfg>)[c.healthPlan];
  if (!plan) throw new Error(`unknown health plan ${c.healthPlan}`);
  let next = clone(c);
  const healed: RecoveryOutcome['healed'] = [];
  let cost = 0;
  const koBonus = companyMeta(next, 'koRecoveryBonusBp'); // Paid Sick Leave
  const koFeeMod = clamp(BP + companyMeta(next, 'koTreatmentCostBp'), 0, BP); // Workers' Compensation
  const companyRecovery = companyMeta(next, 'recoveryBp');
  for (const u of result.units) {
    if (u.side !== 'player') continue;
    const e = findEmployee(next, u.id);
    if (!e) continue;
    const fromBp = u.maxHp ? Math.max(0, Math.floor((u.endHp * BP) / u.maxHp)) : 0;
    const bonus = BP + meta(e, 'recoveryBp') + companyRecovery;
    const ko = u.knockedOut && !u.revived ? true : u.endHp <= 0;
    let toBp: number;
    if (ko) {
      toBp = Math.max(PROGRESSION.recovery.minKoRecoveryBp, applyBp(plan.koBp, bonus) + koBonus);
      cost += applyBp(plan.feeMajor.perKo * 100, koFeeMod);
    } else {
      let routine = plan.routineBp[0]!;
      if (plan.routineBp[1]! > plan.routineBp[0]!) {
        const r = withStream(next.rng, 'events', (rng) => rng.range(plan.routineBp[0]!, plan.routineBp[1]!));
        next.rng = r.bank;
        routine = r.value;
      }
      toBp = fromBp + applyBp(routine, bonus);
      if (fromBp < BP) cost += plan.feeMajor.routine * 100;
    }
    e.hpBp = clamp(toBp, 1, BP);
    healed.push({ employeeId: e.id, fromBp, toBp: e.hpBp, ko });
  }
  // Act scaling and company treatment modifiers are applied once, by finance.treatmentLiability.
  return { company: next, healed, treatmentCost: cost };
}

/** Record battle stats into careers (history survives dismissal). */
export function recordCareer(c: Company, result: BattleResult): Company {
  const next = clone(c);
  for (const u of result.units) {
    if (u.side !== 'player') continue;
    const e = findEmployee(next, u.id);
    if (!e) continue;
    e.career.battles++;
    e.career.damage += u.damageDealt;
    e.career.healing += u.healingDone;
    e.career.kills += u.kills;
    e.career.prevented += u.prevented;
  }
  return next;
}

/** Trait acquisition/replacement via authorized training/events (EMP-002, EMP-09). */
export function acquireTrait(c: Company, employeeId: string, traitId: string, replace?: string): { ok: boolean; company: Company; reason?: string } {
  const e0 = findEmployee(c, employeeId);
  if (!e0 || !TRAITS.has(traitId)) return { ok: false, company: c, reason: 'not_found' };
  if (replace && isSignature(replace)) return { ok: false, company: c, reason: 'signature_immutable' };
  if (replace && !e0.traits.includes(replace)) return { ok: false, company: c, reason: 'replace_target_missing' };
  const remaining = e0.traits.filter((t) => t !== replace);
  if (!compatibleWith(remaining, traitId)) return { ok: false, company: c, reason: 'incompatible_or_duplicate' };
  if (remaining.length + 1 > PROGRESSION.traitCap) return { ok: false, company: c, reason: 'trait_cap' };
  const next = clone(c);
  const e = findEmployee(next, employeeId)!;
  e.traits = [...remaining, traitId];
  return { ok: true, company: next };
}
