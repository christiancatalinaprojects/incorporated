/**
 * Append-only cash ledger (TECH-006, ECO-04/07/10, SAV-05).
 *
 * Rules enforced here:
 *  - Funds are never negative. Debt lives in explicit liabilities, never in funds.
 *  - Every mutation is a single entry with a monotonic id; the balance equals the
 *    sum of entries (conservation invariant, tested).
 *  - Operations are pure: they return a new ledger or a rejection, never a
 *    half-applied state.
 *  - A transaction key makes posting idempotent, so a reload or double-click can
 *    never pay out an encounter reward twice.
 */
import { assertSafe } from '../core/fixed';
import type { Money } from './money';

export type LedgerKind =
  | 'start_funds'
  | 'battle_reward'
  | 'elite_reward'
  | 'boss_reward'
  | 'event'
  | 'sale'
  | 'duplicate_compensation'
  | 'payroll'
  | 'treatment'
  | 'hire'
  | 'severance'
  | 'purchase'
  | 'reroll'
  | 'transfer_fee'
  | 'upgrade'
  | 'loan_principal'
  | 'loan_repayment'
  | 'passive_income'
  | 'other';

export interface LedgerEntry {
  id: number;
  /** Idempotency key, e.g. `enc:F12:reward`. Unique per ledger. */
  txKey: string;
  kind: LedgerKind;
  /** Signed: positive = cash in, negative = cash out. */
  amount: Money;
  balanceAfter: Money;
  floor: number;
  refs?: Record<string, string>;
  note?: string;
}

export interface Ledger {
  balance: Money;
  nextId: number;
  entries: readonly LedgerEntry[];
  keys: ReadonlySet<string>;
}

export type LedgerResult =
  | { ok: true; ledger: Ledger; entry: LedgerEntry; duplicate: false }
  | { ok: true; ledger: Ledger; entry: LedgerEntry; duplicate: true }
  | { ok: false; ledger: Ledger; reason: 'insufficient_funds' | 'invalid_amount' };

export function createLedger(): Ledger {
  return { balance: 0, nextId: 1, entries: [], keys: new Set() };
}

export interface PostInput {
  txKey: string;
  kind: LedgerKind;
  amount: Money;
  floor: number;
  refs?: Record<string, string>;
  note?: string;
}

/**
 * Post one cash movement. Debits that would make funds negative are rejected
 * with no change; mandatory shortfalls must go through the financial-emergency
 * flow instead of overdrawing.
 */
export function post(ledger: Ledger, input: PostInput): LedgerResult {
  if (!Number.isSafeInteger(input.amount)) {
    return { ok: false, ledger, reason: 'invalid_amount' };
  }
  if (ledger.keys.has(input.txKey)) {
    const existing = ledger.entries.find((e) => e.txKey === input.txKey)!;
    return { ok: true, ledger, entry: existing, duplicate: true };
  }
  const balanceAfter = assertSafe(ledger.balance + input.amount, 'balance');
  if (balanceAfter < 0) {
    return { ok: false, ledger, reason: 'insufficient_funds' };
  }
  const entry: LedgerEntry = {
    id: ledger.nextId,
    txKey: input.txKey,
    kind: input.kind,
    amount: input.amount,
    balanceAfter,
    floor: input.floor,
    ...(input.refs ? { refs: input.refs } : {}),
    ...(input.note ? { note: input.note } : {}),
  };
  const keys = new Set(ledger.keys);
  keys.add(input.txKey);
  return {
    ok: true,
    duplicate: false,
    entry,
    ledger: {
      balance: balanceAfter,
      nextId: ledger.nextId + 1,
      entries: [...ledger.entries, entry],
      keys,
    },
  };
}

/** Recompute the balance from entries; must always equal ledger.balance. */
export function auditBalance(ledger: Ledger): Money {
  let sum = 0;
  for (const e of ledger.entries) sum += e.amount;
  return sum;
}

/** Ledger as plain JSON for saves (Set → array). */
export function serializeLedger(ledger: Ledger): {
  balance: Money;
  nextId: number;
  entries: LedgerEntry[];
} {
  return { balance: ledger.balance, nextId: ledger.nextId, entries: [...ledger.entries] };
}

export function deserializeLedger(raw: {
  balance: Money;
  nextId: number;
  entries: LedgerEntry[];
}): Ledger {
  const keys = new Set(raw.entries.map((e) => e.txKey));
  if (keys.size !== raw.entries.length) throw new Error('ledger: duplicate txKey in save');
  const ledger: Ledger = { balance: raw.balance, nextId: raw.nextId, entries: raw.entries, keys };
  if (auditBalance(ledger) !== raw.balance) throw new Error('ledger: balance does not match entries');
  return ledger;
}
