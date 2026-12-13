/**
 * Candidate generation and hiring (EMP-002/003, ECO-003, QA EMP-10/11, ECO-10),
 * plus the post-battle employee pipeline (TECH-003 steps 4–7 for the employee side).
 */
import { TRAITS } from './content';
import { isAvailable } from './availability';
import { withStream } from '../core/rng';
import { post } from '../economy/ledger';
import type { BattleResult, Department } from '../combat/types';
import { UNIQUES } from './content';
import { generateProcedural, generateUnique, hireCost, type Employee } from './employee';
import { clone, workforceCapOf, type Company } from './company';
import { companyMeta } from './corporate';
import { applyBattleDiscipline, applyRecovery, recordCareer } from './discipline';
import { applyXp, computeXp, type EncounterKind } from './progression';

/** Regular traits this run may roll (locked traits excluded; never empty). */
export function availableTraits(c: Company): string[] {
  const all = [...TRAITS.keys()].sort();
  const open = all.filter((t) => isAvailable(c, t));
  return open.length ? open : all;
}

export function generateCandidate(c: Company, opts: { department?: Department; uniqueId?: string } = {}): { company: Company; candidate: Employee } {
  let next = clone(c);
  const seq = next.seq.employee;
  let candidate: Employee | null = null;
  const r = withStream(next.rng, 'recruitment', (rng) => {
    const cos = withStream(next.rng, 'cosmetic', (cosmetic) => {
      const ctx = { rng, cosmetic, act: next.act, floor: next.floor, idSeq: seq, traitPool: availableTraits(next), ...(opts.department ? { department: opts.department } : {}) };
      const eligibleUnique = opts.uniqueId && UNIQUES.has(opts.uniqueId) && !next.uniquesConsumed.includes(opts.uniqueId) && isAvailable(next, opts.uniqueId);
      // Unique already recruited this run → explicit procedural fallback (GEN-02).
      return eligibleUnique ? generateUnique(opts.uniqueId!, ctx) : generateProcedural(ctx);
    });
    next.rng = cos.bank;
    return cos.value;
  });
  candidate = r.value;
  next = { ...next, rng: { ...next.rng, recruitment: r.bank.recruitment }, seq: { ...next.seq, employee: seq + 1 } };
  return { company: next, candidate };
}

export type HireResult = { ok: true; company: Company; cost: number } | { ok: false; company: Company; reason: string };

/** Hire at confirmation: capacity and funds validated; rejected hires cost nothing and change nothing. */
export function hire(c: Company, candidate: Employee, opts: { free?: boolean } = {}): HireResult {
  if (c.employees.length >= workforceCapOf(c)) return { ok: false, company: c, reason: 'workforce_cap' };
  if (candidate.uniqueId && c.uniquesConsumed.includes(candidate.uniqueId)) return { ok: false, company: c, reason: 'unique_already_recruited' };
  if (c.employees.some((e) => e.id === candidate.id)) return { ok: false, company: c, reason: 'duplicate_id' };
  const cost = opts.free ? 0 : hireCost(candidate);
  let ledger = c.ledger;
  if (cost > 0) {
    const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'hire', amount: -cost, floor: c.floor, refs: { employee: candidate.id } });
    if (!r.ok) return { ok: false, company: c, reason: 'insufficient_funds' };
    ledger = r.ledger;
  }
  const next = clone({ ...c, ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } });
  const e = clone(candidate);
  e.hireFloor = next.floor;
  e.status = 'employed';
  e.history.push({ floor: next.floor, kind: 'hired', text: `Hired by ${next.name}` });
  next.employees.push(e);
  if (e.uniqueId) next.uniquesConsumed.push(e.uniqueId);
  return { ok: true, company: next, cost };
}

export interface PostBattle {
  company: Company;
  fired: string[];
  terminal: boolean;
  treatmentCost: number;
  xp: ReturnType<typeof computeXp>;
}

/**
 * Employee-side settlement of a won battle, in spec order:
 * career stats → discipline (strikes, firing, free gear return) → healthcare for the
 * still-employed → XP and level-up offers. Defeat never reaches this pipeline.
 */
export function afterVictory(c: Company, result: BattleResult, kind: EncounterKind, companyXpBp = companyMeta(c, 'xpBp')): PostBattle {
  if (result.outcome !== 'victory') throw new Error('afterVictory called for a lost battle');
  let next = recordCareer(c, result);
  const d = applyBattleDiscipline(next, result);
  next = d.company;
  if (d.terminal) return { company: next, fired: d.fired, terminal: true, treatmentCost: 0, xp: [] };
  const rec = applyRecovery(next, result);
  next = rec.company;
  const xp = computeXp(next, result, kind, companyXpBp);
  next = applyXp(next, xp);
  return { company: next, fired: d.fired, terminal: false, treatmentCost: rec.treatmentCost, xp };
}
