/**
 * Payroll accrual (ECO-001, TECH-006 §payroll, QA ECO-01/02/06/07).
 *
 * Salary is quoted per act (five floors). At floor commit we snapshot each
 * employed salary and the company's utilization (payroll / capacity), then post
 * exactly one accrual entry per employee. Paydays settle the stored entries —
 * never the current roster — so firing, promoting or dropping under capacity
 * late in an act cannot change what is already owed.
 *
 * Rounding: an act salary S is split over the five floors as
 *   share(k) = floor(S*(k+1)/5) - floor(S*k/5),  k = 0..4
 * so the five shares always sum to exactly S, with no drift.
 */
import { BP, applyBp } from '../core/fixed';
import type { Money } from './money';

export const FLOORS_PER_ACT = 5;

export interface SurchargeBand {
  /** Upper bound of utilization in basis points, inclusive; null = no upper bound. */
  upperBp: number | null;
  rateBp: number;
}

export interface PayrollSnapshotEmployee {
  employeeId: string;
  salary: Money; // act-period salary at commit time
}

export interface PayrollEntry {
  floor: number;
  employeeId: string;
  salarySnapshot: Money;
  utilizationBp: number;
  surchargeRateBp: number;
  base: Money;
  surcharge: Money;
  total: Money;
  settledTx: string | null;
}

/** Floor index within its act, 0..4 (floor numbers are 1-based). */
export function floorInAct(floor: number): number {
  return (floor - 1) % FLOORS_PER_ACT;
}

/** Exact per-floor share of an act amount. */
export function actShare(amount: Money, k: number): Money {
  return (
    Math.floor((amount * (k + 1)) / FLOORS_PER_ACT) - Math.floor((amount * k) / FLOORS_PER_ACT)
  );
}

/** Utilization in basis points. Zero capacity is treated as maximal utilization. */
export function utilizationBp(totalPayroll: Money, capacity: Money): number {
  if (capacity <= 0) return totalPayroll > 0 ? Number.MAX_SAFE_INTEGER : 0;
  return Math.floor((totalPayroll * BP) / capacity);
}

export function surchargeRate(utilBp: number, bands: readonly SurchargeBand[]): number {
  for (const band of bands) {
    if (band.upperBp === null || utilBp <= band.upperBp) return band.rateBp;
  }
  throw new Error('surchargeRate: bands must end with an unbounded band');
}

/**
 * Compute the accrual entries for one committed floor. Pure; the caller records
 * them in run state at commit time.
 */
export function accrueFloor(
  floor: number,
  employees: readonly PayrollSnapshotEmployee[],
  capacity: Money,
  bands: readonly SurchargeBand[],
): PayrollEntry[] {
  const k = floorInAct(floor);
  const total = employees.reduce((s, e) => s + e.salary, 0);
  const util = utilizationBp(total, capacity);
  const rate = surchargeRate(util, bands);
  // Stable order by employee id so results never depend on roster order.
  const sorted = [...employees].sort((a, b) => (a.employeeId < b.employeeId ? -1 : a.employeeId > b.employeeId ? 1 : 0));
  return sorted.map((e) => {
    const base = actShare(e.salary, k);
    const surcharge = actShare(applyBp(e.salary, rate), k);
    return {
      floor,
      employeeId: e.employeeId,
      salarySnapshot: e.salary,
      utilizationBp: util,
      surchargeRateBp: rate,
      base,
      surcharge,
      total: base + surcharge,
      settledTx: null,
    };
  });
}

/** Sum of unsettled entries — the exact amount due at payday. */
export function unsettledTotal(entries: readonly PayrollEntry[]): Money {
  return entries.reduce((s, e) => (e.settledTx === null ? s + e.total : s), 0);
}

/** Mark all unsettled entries as paid by one settlement transaction. */
export function settleEntries(entries: readonly PayrollEntry[], txKey: string): PayrollEntry[] {
  return entries.map((e) => (e.settledTx === null ? { ...e, settledTx: txKey } : e));
}

/**
 * Projection for the UI: what the remaining floors of this act would add if the
 * roster and capacity stayed as they are now. Always shown separately from
 * already-accrued liability (ECO-12, UX-01).
 */
export function projectRemainingAct(
  currentFloor: number,
  employees: readonly PayrollSnapshotEmployee[],
  capacity: Money,
  bands: readonly SurchargeBand[],
  includeCurrent: boolean,
): Money {
  const actStart = currentFloor - floorInAct(currentFloor);
  let sum = 0;
  for (let f = includeCurrent ? currentFloor : currentFloor + 1; f < actStart + FLOORS_PER_ACT; f++) {
    for (const entry of accrueFloor(f, employees, capacity, bands)) sum += entry.total;
  }
  return sum;
}
