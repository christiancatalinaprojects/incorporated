/**
 * Deterministic autoplay bot over the real run state machine. Used by the full-run
 * simulation (tools/sim/run.ts) and integration tests. Not player-facing.
 *   'reasonable' — buys affordable gear and equips it, hires to fill seats while the
 *                  next payday stays covered, promotes, takes optional elites when healthy.
 *   'passive'    — never spends optionally; worst case for "do nothing" builds.
 */
import { findEmployee, workforceCapOf } from '../company/company';
import { GEAR } from '../company/content';
import { forecast, emergencyOptions } from '../company/finance';
import { equip, upgrade } from '../company/gear';
import { canPromote, promote, resolveLevelOffer, masteryReady, startMastery, resolveMastery } from '../company/progression';
import { agencyHireCost, buy, hireFromAgency } from '../company/shop';
import { EVENTS, choiceAvailable, choiceCost } from './events';
import * as R from './run';
import type { RunState } from './run';

export type BotPolicy = 'reasonable' | 'passive';

function reserve(run: RunState): number {
  const f = forecast(run.company);
  return f.accrued + f.projected;
}

function management(run0: RunState, policy: BotPolicy): RunState {
  let c = run0.company;
  for (const e of c.employees) {
    for (;;) {
      const cur = findEmployee(c, e.id)!;
      const o = cur.pendingLevelOffers[0];
      if (!o) break;
      c = resolveLevelOffer(c, e.id, o.offerId, 0).company;
    }
  }
  if (policy === 'passive') return { ...run0, company: c };
  // Equip unequipped inventory into empty slots (cheapest fee first).
  for (const g of c.gear) {
    if (g.location.kind !== 'inventory') continue;
    const slot = GEAR.get(g.defId)!.slot;
    const target = c.employees.find((e) => !e.slots[slot]);
    if (!target) continue;
    const q = equip(c, g.instanceId, target.id);
    if (q.ok && q.company.ledger.balance >= reserve({ ...run0, company: q.company })) c = q.company;
  }
  // Promotions when the act's payroll stays covered.
  if (run0.phase === 'elevator') {
    for (const e of c.employees) {
      if (canPromote(findEmployee(c, e.id)!)) {
        const p = promote(c, e.id);
        if (p.ok && p.company.ledger.balance >= reserve({ ...run0, company: p.company }) + 5000) c = p.company;
      }
      const cur = findEmployee(c, e.id)!;
      if (masteryReady(cur) && !cur.mastery.pendingOffer) {
        const s = startMastery(c, e.id);
        if (s.ok && s.offer && s.company.ledger.balance >= reserve({ ...run0, company: s.company }) + 5000) c = resolveMastery(s.company, e.id, s.offer.choices[0]!).company;
      }
    }
  }
  return { ...run0, company: c };
}

/** One bot step. Returns the next state. */
export function botStep(run0: RunState, policy: BotPolicy): RunState {
  let run = management(run0, policy);
  switch (run.phase) {
    case 'elevator':
      return R.enterFloor(run);
    case 'incident':
      return R.acknowledgeIncident(run);
    case 'encounter':
      return R.fight(run);
    case 'report':
      return R.continueFromReport(run);
    case 'rewards':
      return R.claimReward(run, run.rewardChoices[0]!.awardId);
    case 'event': {
      const def = EVENTS.get(run.eventId!)!;
      const ok = def.choices.filter((ch) => choiceAvailable(run.company, ch).ok);
      const free = ok.filter((ch) => choiceCost(run.company, ch) === 0);
      const pick = policy === 'passive' ? (free[free.length - 1] ?? ok[0]) : (ok.find((ch) => choiceCost(run.company, ch) > 0 && run.company.ledger.balance - choiceCost(run.company, ch) > reserve(run)) ?? free[0] ?? ok[0]);
      return pick ? R.chooseEvent(run, pick.id) : R.chooseEvent(run, def.choices[def.choices.length - 1]!.id);
    }
    case 'eventResult':
      if (policy === 'reasonable' && run.eventCandidate && run.company.employees.length < workforceCapOf(run.company)) run = R.hireEventCandidate(run);
      return R.leaveActivity(run);
    case 'shop':
    case 'policyVendor': {
      if (policy === 'reasonable') {
        const offers = run.company.shop!.offers.filter((o) => o.kind !== 'none' && !o.sold).sort((a, b) => a.price - b.price);
        for (const o of offers) {
          if (run.company.ledger.balance - o.price < reserve(run) + 3000) continue;
          const b = buy(run.company, o.slot);
          if (b.ok) run = { ...run, company: b.company };
        }
        run = management(run, policy);
      }
      return R.leaveActivity(run);
    }
    case 'agency': {
      if (policy === 'reasonable' && run.company.employees.length < workforceCapOf(run.company)) {
        const cands = [...run.company.agency!.candidates].sort((a, b) => agencyHireCost(run.company, a) - agencyHireCost(run.company, b));
        for (const cand of cands) {
          if (run.company.employees.length >= workforceCapOf(run.company)) break;
          const f = forecast(run.company);
          // Always try to field at least three; beyond that stay within payroll capacity.
          if (run.company.employees.length >= 3 && f.utilizationBp > 10000) break;
          if (run.company.ledger.balance - agencyHireCost(run.company, cand) < reserve(run) + 5000) continue;
          const h = hireFromAgency(run.company, cand.id);
          if (h.ok) run = { ...run, company: h.company };
        }
      }
      return R.leaveActivity(run);
    }
    case 'maintenance': {
      if (policy === 'reasonable') {
        // Upgrade equipped gear (cheapest first) while the act's payroll stays covered.
        const equipped = run.company.gear.filter((g) => g.location.kind === 'slot').map((g) => g.instanceId);
        for (const id of equipped) {
          const u = upgrade(run.company, id, 'maintenance');
          if (u.ok && u.company.ledger.balance >= reserve({ ...run, company: u.company }) + 3000) run = { ...run, company: u.company };
        }
      }
      return R.leaveActivity(run);
    }
    case 'eliteOffer': {
      const healthy = run.company.employees.every((e) => e.hpBp >= 7000) && run.company.employees.length >= 3;
      return R.answerEliteOffer(run, policy === 'reasonable' && healthy);
    }
    case 'payday':
      return R.settlePayday(run);
    case 'emergency': {
      const opts = emergencyOptions(run.company);
      if (opts.length) return R.emergencySellItem(run, opts[0]!.instanceId);
      return R.tryResolveEmergency(run, true);
    }
    default:
      return run;
  }
}

export function autoplay(run0: RunState, policy: BotPolicy, maxSteps = 5000, onStep?: (r: RunState) => RunState): RunState {
  let run = run0;
  for (let i = 0; i < maxSteps && run.phase !== 'gameOver' && run.phase !== 'victory'; i++) {
    run = botStep(run, policy);
    if (onStep) run = onStep(run);
  }
  return run;
}
