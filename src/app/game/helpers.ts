/**
 * One-click helpers (D-104). Always optional: they only chain legal simulation operations the
 * player could do by hand, show a preview first, and never spend into the next payday.
 */
import { ALL_PROFILES, UNARMED } from '../../sim/combat/weapons';
import type { Department } from '../../sim/combat/types';
import { findEmployee, type Company } from '../../sim/company/company';
import { GEAR } from '../../sim/company/content';
import type { Employee, LevelOffer } from '../../sim/company/employee';
import { equip, feeFor } from '../../sim/company/gear';
import { resolveLevelOffer } from '../../sim/company/progression';
import * as R from '../../sim/run/run';
import type { RunState } from '../../sim/run/run';
import { gearDelta, leaveReminders, paydayInfo } from './qol';

// ---------------------------------------------------------------- suggested level-ups

const RARITY = ['common', 'uncommon', 'rare', 'legendary', 'mythic'];
const ROLE_STATS: Record<'power' | 'intelligence', string[]> = {
  power: ['damageBp', 'attackSpeedBp', 'power', 'critChanceBp', 'critMultBp', 'penetrationBp'],
  intelligence: ['abilityBp', 'intelligence', 'healingBp', 'statusPowerBp', 'cooldownBp', 'areaBp'],
};
const SURVIVAL = ['maxHp', 'defense', 'damageTakenBp', 'statusResistBp', 'healReceivedBp'];

function scalingOf(c: Company, e: Employee): 'power' | 'intelligence' {
  const inst = e.slots.weapon ? c.gear.find((g) => g.instanceId === e.slots.weapon) : null;
  const w = inst ? ALL_PROFILES.get(inst.defId) : UNARMED[e.department as Department];
  return w?.scaling ?? 'power';
}

/** Index of the suggested pick: highest rarity, then the one that fits how this employee fights. */
export function suggestPick(c: Company, e: Employee, offer: LevelOffer): number {
  const role = ROLE_STATS[scalingOf(c, e)];
  let best = 0;
  let bestScore = -Infinity;
  offer.choices.forEach((p, i) => {
    let score = RARITY.indexOf(p.rarity) * 10;
    for (const fx of p.effects as Array<{ kind?: string; stat?: string; value?: number }>) {
      if (fx.kind !== 'stat' || !fx.stat) continue;
      const sign = fx.stat === 'damageTakenBp' ? -Math.sign(fx.value ?? 0) : Math.sign(fx.value ?? 0);
      if (role.includes(fx.stat)) score += 3 * sign;
      else if (SURVIVAL.includes(fx.stat)) score += 2 * sign;
      else score += sign;
    }
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** Resolve every waiting level-up with its suggestion. Mastery choices are left to the player. */
export function applySuggestedLevelUps(c0: Company, onlyId?: string): { company: Company; picks: string[] } {
  let c = c0;
  const picks: string[] = [];
  for (const e0 of c0.employees) {
    if (onlyId && e0.id !== onlyId) continue;
    for (let guard = 0; guard < 20; guard++) {
      const e = findEmployee(c, e0.id)!;
      const o = e.pendingLevelOffers[0];
      if (!o) break;
      const i = suggestPick(c, e, o);
      const r = resolveLevelOffer(c, e.id, o.offerId, i);
      if (!r.ok) break;
      picks.push(`${e.name.split(' ')[0]}: ${o.choices[i]!.label}`);
      c = r.company;
    }
  }
  return { company: c, picks };
}

// ---------------------------------------------------------------- equip best spares

export interface EquipMove { instanceId: string; employeeId: string; text: string; fee: number }

/**
 * Put spare inventory gear where it helps most: empty slots first, then clear upgrades over
 * what someone has now. Stops before any fee would dip into the next payday.
 */
export function planEquipBest(run: RunState): { company: Company; moves: EquipMove[]; skipped: number } {
  let c = run.company;
  const moves: EquipMove[] = [];
  let skipped = 0;
  const reserve = paydayInfo(run).amount;
  const spares = c.gear
    .filter((g) => g.location.kind === 'inventory')
    .sort((a, b) => RARITY.indexOf(GEAR.get(b.defId)?.rarity ?? '') - RARITY.indexOf(GEAR.get(a.defId)?.rarity ?? ''));
  for (const g of spares) {
    const def = GEAR.get(g.defId);
    if (!def) continue;
    let target: { e: Employee; score: number; text: string } | null = null;
    for (const e of c.employees) {
      const d = gearDelta(c, e, g.defId);
      const empty = !e.slots[def.slot];
      const score = (empty ? 1000 : 0) + d.score;
      if ((empty || d.score > 0) && (!target || score > target.score)) target = { e, score, text: d.text };
    }
    if (!target) continue;
    const fee = feeFor(g.defId, target.e, c);
    if (c.ledger.balance - fee < reserve) {
      skipped++;
      continue;
    }
    const r = equip(c, g.instanceId, target.e.id);
    if (!r.ok) continue;
    c = r.company;
    moves.push({ instanceId: g.instanceId, employeeId: target.e.id, text: `${def.name} → ${target.e.name}: ${target.text}`, fee });
  }
  return { company: c, moves, skipped };
}

// ---------------------------------------------------------------- auto-ride

/** Auto-ride only when the elevator screen holds no decision and no big news. */
export function autoRideOk(run: RunState): boolean {
  if (run.phase !== 'elevator') return false;
  if (run.company.employees.some((e) => e.pendingLevelOffers.length || e.mastery.pendingOffer) || leaveReminders(run).length) return false;
  const p = R.nextFloorPreview(run);
  if (p.floor % 5 === 1) return false; // new act: show the act card and its boss
  if ((p.plan?.type ?? 'combat') === 'boss') return false;
  if (p.plan?.optionalElite) return false;
  return true;
}
