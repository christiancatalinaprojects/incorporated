/**
 * Company finance (ECO-001/002, COR-003 payment, TECH-003 steps 2/4/6/9/10, TECH-006,
 * QA ECO-01…12).
 *
 * Mandatory obligations (payroll at payday, treatment after victory) never overdraw:
 * if funds fall short the company enters a restricted emergency state, can apply
 * eligible policy aid and sell gear at normal resale, and is bankrupt if still short.
 * Loans are different: a due loan that can't be repaid is immediate bankruptcy.
 *
 * Simultaneous obligations at a payday settle in a fixed order (OPEN-07 default):
 *   1) due loans  2) treatment liabilities  3) payroll.
 */
import { BP, applyBp, clamp } from '../core/fixed';
import { post } from '../economy/ledger';
import { accrueFloor, floorInAct, projectRemainingAct, settleEntries, unsettledTotal, type SurchargeBand } from '../economy/payroll';
import { snapshotSynergies } from '../combat/synergy';
import { ALL_PROFILES } from '../combat/weapons';
import combatConfig from '../../../content/config/combat.v1.json';
import type { BattleResult } from '../combat/types';
import { buildBattleTeam, clone, payrollCapacityOf, workforceCapOf, type Company, type Debt } from './company';
import { companyMeta, diminish, ECONOMY } from './corporate';
import { salaryOf, type Employee } from './employee';
import { UNIQUES } from './content';
import { sell } from './gear';

const E = ECONOMY;
type Ok = { ok: true; company: Company };
type Fail = { ok: false; company: Company; reason: string };

const tx = (c: Company) => `tx:${c.seq.tx}`;
const bumpTx = (c: Company): Company => ({ ...c, seq: { ...c.seq, tx: c.seq.tx + 1 } });

export function actScaleBp(act: number): number {
  return BP + E.actPriceStepBp * Math.max(0, act - 1);
}

// ---------------------------------------------------------------- payroll

/** Salary actually accrued per act for an employee: personal salary × company salary modifiers. */
export function payrollSalary(c: Company, e: Employee): number {
  let mod = BP + companyMeta(c, 'salaryCostBp');
  if (e.uniqueId) mod += companyMeta(c, 'uniqueSalaryBp');
  return Math.max(100, applyBp(salaryOf(e), clamp(mod, 3000, 20000)));
}

export function surchargeBands(c: Company): SurchargeBand[] {
  const red = clamp(companyMeta(c, 'surchargeReductionBp'), 0, BP);
  return (E.surchargeBands as SurchargeBand[]).map((b) => ({ ...b, rateBp: applyBp(b.rateBp, BP - red) }));
}

export function currentPayroll(c: Company): number {
  return c.employees.reduce((s, e) => s + payrollSalary(c, e), 0);
}

/**
 * Commit a floor (TECH-003 step 2): snapshot salaries, capacity and surcharge tier and
 * post exactly one accrual per employed employee. Idempotent per floor; hires made
 * later in the floor start accruing next floor; optional encounters never call this.
 */
export function commitFloor(c: Company, floor: number): Company {
  if (c.payroll.some((p) => p.floor === floor)) return c;
  const roster = c.employees.map((e) => ({ employeeId: e.id, salary: payrollSalary(c, e) }));
  const entries = accrueFloor(floor, roster, payrollCapacityOf(c), surchargeBands(c));
  return { ...clone(c), floor, act: Math.ceil(floor / 5), payroll: [...c.payroll, ...entries] };
}

export interface Forecast {
  accrued: number; // already owed this act (exact)
  projected: number; // estimate for the remaining floors of this act at today's roster
  utilizationBp: number;
  capacity: number;
  dueLoans: Array<{ debtId: string; amount: number; dueFloor: number }>;
  nextPaydayFloor: number;
}

export function forecast(c: Company): Forecast {
  const nextPayday = c.floor + (4 - floorInAct(c.floor));
  const roster = c.employees.map((e) => ({ employeeId: e.id, salary: payrollSalary(c, e) }));
  const committed = c.payroll.some((p) => p.floor === c.floor);
  const total = currentPayroll(c);
  const cap = payrollCapacityOf(c);
  return {
    accrued: unsettledTotal(c.payroll),
    projected: projectRemainingAct(c.floor, roster, cap, surchargeBands(c), !committed),
    utilizationBp: cap > 0 ? Math.floor((total * BP) / cap) : Number.MAX_SAFE_INTEGER,
    capacity: cap,
    dueLoans: c.debts.filter((d) => d.status === 'active').map((d) => ({ debtId: d.debtId, amount: d.repayment, dueFloor: d.dueFloor })),
    nextPaydayFloor: nextPayday,
  };
}

// ---------------------------------------------------------------- revenue

export type EncounterKind = 'standard' | 'elite' | 'boss';

export function revenueBonusBp(c: Company, result?: BattleResult): number {
  let r = companyMeta(c, 'revenueBp');
  // Accounting department synergy (economic, battle-start snapshot of the committed roster).
  const syn = snapshotSynergies(buildBattleTeam(c), ALL_PROFILES).active.find((s) => s.id === 'SYN-DEPT-ACCOUNTING');
  if (syn?.tier) r += combatConfig.departmentSynergy.ACCOUNTING.tiers[syn.tier - 1]!;
  if (snapshotSynergies(buildBattleTeam(c), ALL_PROFILES).active.some((s) => s.id === 'SYN-PAIR-SALES-ACCOUNTING')) r += combatConfig.pairSynergyBp;
  // Asset-linked economy (Market Monopoly): +1% per 4 assets per point, bounded.
  r += Math.min(1000, Math.floor(c.assets.length / 4) * companyMeta(c, 'assetRevenueBp'));
  // Victory entitlements from surviving employees (Profit Margin, Negotiator, Commission…).
  for (const e of result?.entitlements ?? []) {
    const unit = result!.units.find((u) => u.id === e.unitId && u.side === 'player');
    if (unit && !unit.knockedOut) r += e.amountBp;
  }
  return r;
}

export function battleReward(c: Company, kind: EncounterKind, result?: BattleResult): number {
  const act = Math.min(c.act, 10);
  let base = (E.rewards.standardByAct[act] ?? 0) * 100;
  if (c.act > 10) base = applyBp(base, BP + E.rewards.endlessGrowthPerActBp * (c.act - 10));
  if (kind === 'elite') base = applyBp(base, E.rewards.eliteMultBp);
  if (kind === 'boss') base = applyBp(base, E.rewards.bossMultBp);
  return Math.max(0, applyBp(base, BP + diminish(revenueBonusBp(c, result))));
}

/** Post the cash reward for a won encounter once (idempotent by encounter key), before mandatory costs. */
export function postBattleReward(c: Company, encounterKey: string, kind: EncounterKind, result: BattleResult): Company {
  if (result.outcome !== 'victory') return c;
  const amount = battleReward(c, kind, result);
  const r = post(c.ledger, { txKey: `${encounterKey}:reward`, kind: kind === 'boss' ? 'boss_reward' : kind === 'elite' ? 'elite_reward' : 'battle_reward', amount, floor: c.floor });
  return r.ok ? { ...c, ledger: r.ledger } : c;
}

// ---------------------------------------------------------------- mandatory obligations

/** Treatment cost scaled by act and company modifiers, as a liability to settle. */
export function treatmentLiability(c: Company, baseCost: number): number {
  const scaled = applyBp(baseCost, BP + E.treatmentActStepBp * Math.max(0, c.act - 1));
  return applyBp(scaled, clamp(BP + companyMeta(c, 'treatmentCostBp'), 2000, 20000));
}

function useCharge(c: Company, key: string, limit: number): { ok: boolean; company: Company } {
  const used = c.policyUses[key] ?? 0;
  if (used >= limit) return { ok: false, company: c };
  return { ok: true, company: { ...c, policyUses: { ...c.policyUses, [key]: used + 1 } } };
}

/**
 * Apply eligible policy aid to a shortfall, in a stable priority order, consuming only
 * what is needed (POL-02): treatment aid → Emergency Reserve → Overdraft → Too Big to Fail.
 */
function applyAid(c: Company, kind: 'payroll' | 'treatment', shortfall: number): { company: Company; covered: number; notes: string[] } {
  let next = c;
  let remaining = shortfall;
  const notes: string[] = [];
  const credit = (amount: number, note: string, ledgerKind: 'event' | 'loan_principal' = 'event') => {
    if (amount <= 0) return;
    const r = post(next.ledger, { txKey: tx(next), kind: ledgerKind, amount, floor: next.floor, note });
    if (r.ok) next = bumpTx({ ...next, ledger: r.ledger });
    remaining -= amount;
    notes.push(note);
  };
  const aid = companyMeta(next, 'treatmentAidMajorPerAct') * 100;
  if (kind === 'treatment' && aid > 0 && remaining > 0) {
    const u = useCharge(next, `POL-003:${next.act}`, 1);
    if (u.ok) {
      next = u.company;
      credit(Math.min(remaining, applyBp(aid, actScaleBp(next.act))), 'Emergency Medical Coverage');
    }
  }
  const reserveBp = companyMeta(next, 'emergencyReserveBp');
  if (reserveBp > 0 && remaining > 0) {
    const u = useCharge(next, `POL-013:${next.act}`, 1);
    if (u.ok) {
      next = u.company;
      credit(applyBp(remaining, reserveBp), 'Emergency Reserve');
    }
  }
  const overdraft = companyMeta(next, 'overdraftMajorPerAct') * 100;
  if (overdraft > 0 && remaining > 0) {
    const u = useCharge(next, `POL-011:${next.act}`, 1);
    if (u.ok) {
      next = u.company;
      const amount = Math.min(remaining, applyBp(overdraft, actScaleBp(next.act)));
      const repay = applyBp(amount, companyMeta(next, 'overdraftRepayBp') || 12500);
      const debt: Debt = { debtId: `DEBT-${next.seq.tx}`, source: 'POL-011', principal: amount, repayment: repay, dueFloor: next.floor + 5, status: 'active' };
      next = { ...next, debts: [...next.debts, debt] };
      credit(amount, 'Overdraft Protection (disclosed loan)', 'loan_principal');
    }
  }
  if (companyMeta(next, 'bailoutOnce') > 0 && remaining > 0) {
    const u = useCharge(next, 'POL-015:run', 1);
    if (u.ok) {
      next = u.company;
      credit(remaining, 'Too Big to Fail bailout');
    }
  }
  return { company: next, covered: shortfall - Math.max(0, remaining), notes };
}

/** Pay a mandatory expense. Shortfall → aid → restricted emergency liability (never negative funds). */
export function payMandatory(c: Company, kind: 'payroll' | 'treatment', amount: number, key: string): { company: Company; paid: boolean; notes: string[] } {
  if (amount <= 0) return { company: c, paid: true, notes: [] };
  let next = c;
  let notes: string[] = [];
  if (next.ledger.balance < amount) {
    const aid = applyAid(next, kind, amount - next.ledger.balance);
    next = aid.company;
    notes = aid.notes;
  }
  if (next.ledger.balance >= amount) {
    const r = post(next.ledger, { txKey: key, kind: kind === 'payroll' ? 'payroll' : 'treatment', amount: -amount, floor: next.floor });
    if (!r.ok) throw new Error('mandatory payment failed after balance check');
    return { company: { ...next, ledger: r.ledger }, paid: true, notes };
  }
  // Financial emergency: liability recorded; only liquidation/aid allowed until resolved.
  const liability = { id: key, kind, amount, floor: next.floor };
  return { company: { ...next, liabilities: [...next.liabilities, liability] }, paid: false, notes };
}

export function inEmergency(c: Company): boolean {
  return c.liabilities.length > 0;
}

/** Restricted emergency options: normal resale of owned gear (equipped items net of the unequip fee). */
export function emergencyOptions(c: Company): Array<{ instanceId: string; defId: string; net: number }> {
  return c.gear.flatMap((g) => {
    const r = sell(c, g.instanceId);
    return r.ok ? [{ instanceId: g.instanceId, defId: g.defId, net: r.company.ledger.balance - c.ledger.balance }] : [];
  });
}

/** Liquidate one item during an emergency (normal sale rules; no asset/policy liquidation). */
export function emergencySell(c: Company, instanceId: string): Ok | Fail {
  if (!inEmergency(c)) return { ok: false, company: c, reason: 'no_emergency' };
  const r = sell(c, instanceId);
  return r.ok ? { ok: true, company: r.company } : { ok: false, company: c, reason: r.reason };
}

/** Try to settle outstanding liabilities; if impossible and nothing is left to sell, the company is insolvent. */
export function resolveEmergency(c: Company, opts: { giveUp?: boolean } = {}): { company: Company; resolved: boolean; bankrupt: boolean } {
  let next = c;
  const still: typeof c.liabilities = [];
  for (const l of [...next.liabilities].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'treatment' ? -1 : 1))) {
    if (next.ledger.balance >= l.amount) {
      const r = post(next.ledger, { txKey: l.id, kind: l.kind === 'payroll' ? 'payroll' : 'treatment', amount: -l.amount, floor: next.floor });
      if (r.ok) next = { ...next, ledger: r.ledger };
    } else still.push(l);
  }
  next = { ...next, liabilities: still };
  if (!still.length) return { company: next, resolved: true, bankrupt: false };
  const sellable = next.gear.length > 0;
  if (!sellable || opts.giveUp) return { company: { ...next, terminal: { reason: 'bankrupt' } }, resolved: false, bankrupt: true };
  return { company: next, resolved: false, bankrupt: false };
}

/** Optional spending is blocked while a mandatory liability is unresolved (ECO-002, ECO-08). */
export function canSpendOptional(c: Company): boolean {
  return !inEmergency(c) && !c.terminal;
}

// ---------------------------------------------------------------- loans

/** Accept a rare loan with explicit terms (ECO-002). One active at a time by default. */
export function acceptLoan(c: Company, source: string, principalMajor = E.loan.principal): Ok | Fail {
  if (c.debts.filter((d) => d.status === 'active').length >= E.loan.maxActive) return { ok: false, company: c, reason: 'loan_limit' };
  const principal = applyBp(principalMajor * 100, actScaleBp(c.act));
  const repayBp = clamp(E.loan.repaymentBp + companyMeta(c, 'loanCostBp'), BP, 30000);
  const debt: Debt = { debtId: `DEBT-${c.seq.tx}`, source, principal, repayment: applyBp(principal, repayBp), dueFloor: c.floor + E.loan.dueFloors, status: 'active' };
  const r = post(c.ledger, { txKey: tx(c), kind: 'loan_principal', amount: principal, floor: c.floor, refs: { debt: debt.debtId } });
  if (!r.ok) return { ok: false, company: c, reason: 'ledger' };
  return { ok: true, company: bumpTx({ ...c, ledger: r.ledger, debts: [...c.debts, debt] }) };
}

/** Settle loans due on or before this floor. Default is immediate bankruptcy — no emergency extension. */
export function settleDueLoans(c: Company, floor: number): { company: Company; defaulted: boolean } {
  let next = c;
  for (const d of next.debts) {
    if (d.status !== 'active' || d.dueFloor > floor) continue;
    if (next.ledger.balance < d.repayment) {
      const debts = next.debts.map((x) => (x.debtId === d.debtId ? { ...x, status: 'defaulted' as const } : x));
      return { company: { ...next, debts, terminal: { reason: 'loan_default' } }, defaulted: true };
    }
    const r = post(next.ledger, { txKey: `${d.debtId}:repay`, kind: 'loan_repayment', amount: -d.repayment, floor, refs: { debt: d.debtId } });
    if (!r.ok) throw new Error('loan repayment failed after balance check');
    next = { ...next, ledger: r.ledger, debts: next.debts.map((x) => (x.debtId === d.debtId ? { ...x, status: 'repaid' as const } : x)) };
  }
  return { company: next, defaulted: false };
}

// ---------------------------------------------------------------- payday & floor completion

export interface PaydayResult { company: Company; paid: number; emergency: boolean; terminal: boolean; notes: string[] }

/**
 * Payday after the boss (floors 5, 10, …): due loans → payroll from the pre-accrued
 * ledger (never the current roster) → act-completion bonuses. Settles exactly once.
 */
export function payday(c: Company, floor: number): PaydayResult {
  const key = `payday:F${floor}`;
  if (c.ledger.keys.has(key)) return { company: c, paid: 0, emergency: inEmergency(c), terminal: !!c.terminal, notes: ['already settled'] };
  const loans = settleDueLoans(c, floor);
  if (loans.defaulted) return { company: loans.company, paid: 0, emergency: false, terminal: true, notes: ['loan default'] };
  let next = loans.company;
  const due = unsettledTotal(next.payroll);
  const pay = payMandatory(next, 'payroll', due, key);
  next = pay.company;
  if (pay.paid) next = { ...next, payroll: settleEntries(next.payroll, key) };
  else next = { ...next, payroll: settleEntries(next.payroll, key) }; // obligation moved into the liability
  // Performance Amnesty (POL-010): one explicit strike reduction per act.
  if (next.policies.includes('POL-010')) {
    const target = [...next.employees].filter((e) => e.strikes > 0).sort((a, b) => b.strikes - a.strikes || (a.id < b.id ? -1 : 1))[0];
    if (target) {
      next = clone(next);
      const t = next.employees.find((e) => e.id === target.id)!;
      t.strikes--;
      t.history.push({ floor, kind: 'discipline', text: 'Performance Amnesty: one strike removed' });
    }
  }
  // Act completion: workforce bonus at configured acts.
  const act = Math.ceil(floor / 5);
  const bonus = (E.workforceCapBonusAtActCompletion as Record<string, number>)[String(act)] ?? 0;
  if (bonus) next = { ...next, workforceActBonus: next.workforceActBonus + bonus };
  return { company: next, paid: pay.paid ? due : 0, emergency: !pay.paid, terminal: false, notes: pay.notes };
}

/** Passive income from explicit effects only, at floor completion, with diminishing returns and a per-floor cap. */
export function passiveIncome(c: Company): number {
  const rate = diminish(companyMeta(c, 'passiveIncomeBp'));
  if (rate <= 0) return 0;
  const cap = E.passiveIncome.perFloorCapPerAct * 100 * Math.max(1, c.act);
  return Math.min(cap, applyBp(c.ledger.balance, rate));
}

/** Floor completion (TECH-003 step 10): MP once, passive income once, idempotent by floor. */
export function completeFloor(c: Company, floor: number, mandatoryBoss: boolean): Company {
  let next = c;
  const key = `floor:F${floor}`;
  if (!next.mp.awarded.includes(key)) {
    const mp = E.mp.perFloor + (mandatoryBoss ? E.mp.perMandatoryBoss : 0);
    next = { ...next, mp: { ...next.mp, earned: next.mp.earned + mp, awarded: [...next.mp.awarded, key] } };
  }
  const income = passiveIncome(next);
  if (income > 0) {
    const r = post(next.ledger, { txKey: `${key}:passive`, kind: 'passive_income', amount: income, floor });
    if (r.ok) next = { ...next, ledger: r.ledger };
  }
  return next;
}

export function mpAvailable(c: Company): number {
  return c.mp.earned - c.mp.spent;
}

export { workforceCapOf, payrollCapacityOf };
export const uniqueSalaryInfo = (id: string) => UNIQUES.get(id)?.salaryMajor ?? null;
