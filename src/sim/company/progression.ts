/**
 * XP, level-ups, promotions and mastery (EMP-004/005/006, TECH-005, QA EMP-03/05/06/07/08).
 */
import { BP, applyBp, clamp, divRound } from '../core/fixed';
import { Rng, withStream } from '../core/rng';
import type { BattleResult, Rank } from '../combat/types';
import { MASTERY_PATHS, MAX_PICKS_PER_BASE, PROGRESSION } from './content';
import { meta, RANK_ORDER, rollLevelOffer, salaryOf, type Employee, type MasteryOffer } from './employee';
import { clone, findEmployee, type Company } from './company';
import { companyMeta } from './corporate';

const P = PROGRESSION;

export type EncounterKind = 'standard' | 'elite' | 'boss';

export function battleXpBase(kind: EncounterKind, act: number): number {
  const b = P.battleXp;
  const base = b.standardBase + b.standardPerAct * act;
  return kind === 'boss' ? applyBp(base, b.bossMultBp) : kind === 'elite' ? applyBp(base, b.eliteMultBp) : base;
}

export interface XpAward { employeeId: string; xp: number; roleBonusBp: number; knockedOut: boolean }

/**
 * Shared XP for a won battle. Knocked-out survivors get 75%; a small bounded role
 * bonus (−5%…+10%) ranks effective contribution (healing/prevention/disruption count,
 * not just damage). Only employees still employed receive XP (fired ones are removed first).
 */
export function computeXp(c: Company, result: BattleResult, kind: EncounterKind, companyXpBp = 0): XpAward[] {
  if (result.outcome !== 'victory') return [];
  const base = battleXpBase(kind, c.act);
  const mine = result.units.filter((u) => u.side === 'player' && findEmployee(c, u.id));
  const ranked = [...mine].sort((a, b) => b.contribution - a.contribution || (a.id < b.id ? -1 : 1));
  const n = ranked.length;
  return mine.map((u) => {
    const e = findEmployee(c, u.id)!;
    const idx = ranked.indexOf(u);
    const maxBp = P.roleBonus.maxBp + clamp(companyMeta(c, 'roleBonusMaxBp'), 0, 1000); // Friendly Competition
    const role = n <= 1 ? 0 : P.roleBonus.minBp + divRound((maxBp - P.roleBonus.minBp) * (n - 1 - idx), n - 1);
    const koShare = clamp(P.knockedOutXpShareBp + companyMeta(c, 'koXpShareBonusBp'), 0, BP); // Mentorship Program
    let xp = applyBp(base, u.knockedOut ? koShare : BP);
    xp = applyBp(xp, BP + role);
    xp = applyBp(xp, clamp(BP + meta(e, 'xpBp') + companyXpBp, 2000, 30000));
    return { employeeId: u.id, xp: Math.max(0, xp), roleBonusBp: role, knockedOut: u.knockedOut };
  });
}

/** Apply XP: queue one 3-choice offer per level gained; past L10, XP feeds mastery and stops at the next threshold. */
export function applyXp(c: Company, awards: readonly XpAward[]): Company {
  let next = clone(c);
  for (const a of awards) {
    const e = findEmployee(next, a.employeeId);
    if (!e || e.status !== 'employed') continue;
    let remaining = a.xp;
    while (remaining > 0 && e.level < 10) {
      const need = P.levelXp[e.level + 1]! - e.xp;
      const take = Math.min(need, remaining);
      e.xp += take;
      remaining -= take;
      if (e.xp >= P.levelXp[e.level + 1]!) {
        e.level++;
        const quality = companyMeta(next, 'upgradeQualityBp');
        const r = withStream(next.rng, 'levelChoices', (rng: Rng) => rollLevelOffer(e, e.level, rng, `LVL-${next.seq.offer}`, quality));
        next.rng = r.bank;
        next.seq.offer++;
        e.pendingLevelOffers.push(r.value);
        e.history.push({ floor: next.floor, kind: 'level', text: `Reached level ${e.level}` });
      }
    }
    if (e.level >= 10 && remaining > 0 && e.mastery.rank < 5) {
      const threshold = P.masteryXp[e.mastery.rank]!;
      e.mastery.xp = Math.min(threshold, e.mastery.xp + remaining); // deferred: accumulation stops at the threshold
    }
  }
  return next;
}

export function resolveLevelOffer(c: Company, employeeId: string, offerId: string, choiceIndex: number): { ok: boolean; company: Company; reason?: string } {
  const e0 = findEmployee(c, employeeId);
  const offer = e0?.pendingLevelOffers[0];
  if (!e0 || !offer) return { ok: false, company: c, reason: 'no_pending_offer' };
  if (offer.offerId !== offerId) return { ok: false, company: c, reason: 'resolve_offers_in_order' };
  if (choiceIndex < 0 || choiceIndex >= offer.choices.length) return { ok: false, company: c, reason: 'invalid_choice' };
  const next = clone(c);
  const e = findEmployee(next, employeeId)!;
  const [first, ...rest] = e.pendingLevelOffers;
  e.levelPicks.push(first!.choices[choiceIndex]!);
  e.pendingLevelOffers = rest;
  return { ok: true, company: next };
}

// ---------------------------------------------------------------- promotions

export function nextRank(e: Employee): Rank | null {
  const i = RANK_ORDER.indexOf(e.rank);
  return i < RANK_ORDER.length - 1 ? RANK_ORDER[i + 1]! : null;
}

export function canPromote(e: Employee, levelReduction = 0): boolean {
  const r = nextRank(e);
  if (!r) return false;
  return e.level >= (P.promotionLevels as Record<string, number>)[r]! - clamp(levelReduction, 0, 1); // Fast-Track: one level earlier, never skipping ranks
}

/** Player-approved, sequential, no fee, salary rises for future accrual only (EMP-005). */
export function promote(c: Company, employeeId: string): { ok: boolean; company: Company; newSalary?: number; reason?: string } {
  const e0 = findEmployee(c, employeeId);
  if (!e0) return { ok: false, company: c, reason: 'not_found' };
  if (!canPromote(e0, companyMeta(c, 'promotionLevelReduction'))) return { ok: false, company: c, reason: nextRank(e0) ? 'level_too_low' : 'max_rank' };
  const next = clone(c);
  const e = findEmployee(next, employeeId)!;
  e.rank = nextRank(e)!;
  e.history.push({ floor: next.floor, kind: 'promotion', text: `Promoted to ${e.rank}` });
  return { ok: true, company: next, newSalary: salaryOf(e) };
}

// ---------------------------------------------------------------- mastery

export function masteryReady(e: Employee): boolean {
  return e.level >= 10 && e.mastery.rank < 5 && e.mastery.xp >= P.masteryXp[e.mastery.rank]! && !e.mastery.pendingOffer;
}

export function pathsFor(e: Employee): string[] {
  return [...MASTERY_PATHS.values()].filter((p) => p.department === e.department).map((p) => p.id).sort();
}

/**
 * Three legal choices for the next rank. Ranks I–IV: base upgrades picked fewer than
 * MAX_PICKS times. Rank V: capstone variants (share their base ID). With 5 bases and a
 * max of 2 picks each, at least 3 bases remain open after any 4 picks — so three
 * choices always exist (validated exhaustively in tests, EMP-08).
 */
export function masteryChoicePool(path: string, picks: readonly string[], rankToReach: number): string[] {
  const bases = MASTERY_PATHS.get(path)!.upgrades;
  if (rankToReach === 5) return bases.map((b) => `${b}-V`);
  return bases.filter((b) => picks.filter((p) => p === b).length < MAX_PICKS_PER_BASE);
}

/** Begin an advancement (consent step). Choosing the path is permanent and happens on the first advancement. */
export function startMastery(c: Company, employeeId: string, path?: string): { ok: boolean; company: Company; offer?: MasteryOffer; newSalary?: number; reason?: string } {
  const e0 = findEmployee(c, employeeId);
  if (!e0) return { ok: false, company: c, reason: 'not_found' };
  if (!masteryReady(e0)) return { ok: false, company: c, reason: 'not_ready' };
  const chosenPath = e0.mastery.path ?? path;
  if (!chosenPath || !pathsFor(e0).includes(chosenPath)) return { ok: false, company: c, reason: 'choose_valid_path' };
  if (e0.mastery.path && path && path !== e0.mastery.path) return { ok: false, company: c, reason: 'path_is_permanent' };
  let next = clone(c);
  const e = findEmployee(next, employeeId)!;
  e.mastery.path = chosenPath;
  const pool = masteryChoicePool(chosenPath, e.mastery.picks, e.mastery.rank + 1);
  const r = withStream(next.rng, 'mastery', (rng) => rng.sample(pool, 3));
  next.rng = r.bank;
  const offer: MasteryOffer = { offerId: `MAS-OFFER-${next.seq.offer}`, rank: e.mastery.rank + 1, choices: r.value };
  next.seq.offer++;
  e.mastery.pendingOffer = offer;
  return { ok: true, company: next, offer, newSalary: salaryOf({ ...e, mastery: { ...e.mastery, rank: e.mastery.rank + 1 } }) };
}

export function resolveMastery(c: Company, employeeId: string, choice: string): { ok: boolean; company: Company; reason?: string } {
  const e0 = findEmployee(c, employeeId);
  const offer = e0?.mastery.pendingOffer;
  if (!e0 || !offer) return { ok: false, company: c, reason: 'no_pending_offer' };
  if (!offer.choices.includes(choice)) return { ok: false, company: c, reason: 'invalid_choice' };
  const next = clone(c);
  const e = findEmployee(next, employeeId)!;
  e.mastery.picks.push(choice);
  e.mastery.rank++;
  e.mastery.xp = 0;
  e.mastery.pendingOffer = null;
  e.history.push({ floor: next.floor, kind: 'mastery', text: `Mastery ${['I', 'II', 'III', 'IV', 'V'][e.mastery.rank - 1]} (${choice})` });
  return { ok: true, company: next };
}
