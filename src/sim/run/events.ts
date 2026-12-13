/**
 * Workplace events and incidents (ECO-004, TECH-008 events, QA GEN-04).
 * Outcomes and their odds are always disclosed before choosing. Optional costs can't
 * overdraw; negative outcomes (fines, late fees) are mandatory and may trigger the
 * restricted emergency. Delayed consequences are persisted and previewed, and their
 * targets are re-validated when they fire.
 */
import { BP, applyBp, clamp } from '../core/fixed';
import { withStream, type Rng } from '../core/rng';
import { post } from '../economy/ledger';
import eventSeeds from '../../../content/seeds/events.json';
import eventData from '../../../content/authored/events.v1.json';
import { GEAR, PROGRESSION, TRAITS, UNIQUES } from '../company/content';
import { clone, findEmployee, type Company } from '../company/company';
import { POLICIES, SKILLS, companyMeta } from '../company/corporate';
import { acquireTrait, removeEmployee, severanceFor, strikeLabel } from '../company/discipline';
import { meta, salaryOf } from '../company/employee';
import { acceptLoan, actScaleBp, forecast, payMandatory } from '../company/finance';
import { addGear, duplicateCompensation } from '../company/gear';
import { isAvailable } from '../company/availability';
import { applyXp } from '../company/progression';
import { grantAsset, grantPolicy, replacePrimaryPlan } from '../company/shop';
import { RUN } from './enemies';

export type EventEffect =
  | { type: 'cash'; major: number }
  | { type: 'buffNextBattles'; stat: string; value: number; battles: number }
  | { type: 'hp'; bp: number; target: string }
  | { type: 'strike'; target: string }
  | { type: 'removeStrike'; target: string }
  | { type: 'xp'; amount: number; target: string }
  | { type: 'trait'; traitId: string; target: string }
  | { type: 'replaceNegativeTrait'; target: string }
  | { type: 'gear'; rarity: string }
  | { type: 'asset'; rarity: string }
  | { type: 'policy' }
  | { type: 'candidate'; developed: number; unique?: boolean }
  | { type: 'upgradeGear' }
  | { type: 'capacity'; bp: number }
  | { type: 'replacePlan' }
  | { type: 'replacePolicy' }
  | { type: 'mp'; amount: number }
  | { type: 'refundSkills' }
  | { type: 'dismissTopSalary'; severanceBp: number }
  | { type: 'delayed'; inFloors: number; text: string; effects: EventEffect[] }
  | { type: 'loanOffer' }
  | { type: 'eliteOffer' };

export interface EventOutcome { chanceBp: number; text: string; effects: EventEffect[] }
export interface EventChoice { id: string; label: string; costMajor: number; outcomes: EventOutcome[]; gate?: { department?: string; trait?: string } }
export interface EventDef { id: string; name: string; pool: string; environment: string | null; repetition: 'generic' | 'major'; choices: EventChoice[] }

export const EVENTS: ReadonlyMap<string, EventDef> = new Map(
  (eventSeeds as Array<{ id: string; name: string; pool: string; environment: string | null; repetition: 'generic' | 'major' }>)
    .filter((e) => (eventData.events as Record<string, unknown>)[e.id])
    .map((e) => [e.id, { ...e, choices: (eventData.events as Record<string, EventChoice[]>)[e.id]! }]),
);

export interface TempBuff { stat: string; value: number; battles: number; source: string }
export interface Delayed { id: string; dueFloor: number; text: string; effects: EventEffect[]; source: string }

export interface EventSideEffects {
  buffs: TempBuff[];
  delayed: Delayed[];
  candidateDeveloped: number | null;
  candidateUnique: string | null;
  eliteOffer: boolean;
  log: string[];
}

/** Choose an event for a floor: environment pool + universal (the shared 'Penthouse / Boardroom' pool serves both), unused majors only, generic fallback. */
export function pickEvent(rng: Rng, environment: string, usedMajor: readonly string[]): string | null {
  const eligible = [...EVENTS.values()]
    .filter((e) => (e.environment === null || e.environment === environment || (e.environment === 'ENV-PENTHOUSE' && environment === 'ENV-BOARDROOM')) && !(e.repetition === 'major' && usedMajor.includes(e.id)))
    .map((e) => e.id)
    .sort();
  if (eligible.length) return rng.pick(eligible);
  const generic = [...EVENTS.values()].filter((e) => e.repetition === 'generic').map((e) => e.id).sort();
  return generic.length ? rng.pick(generic) : null;
}

export function choiceCost(c: Company, ch: EventChoice): number {
  return applyBp(ch.costMajor * 100, actScaleBp(c.act));
}

export function choiceAvailable(c: Company, ch: EventChoice): { ok: boolean; reason?: string } {
  if (ch.gate?.department && !c.employees.some((e) => e.department === ch.gate!.department)) return { ok: false, reason: `Requires a ${ch.gate.department} employee` };
  if (ch.gate?.trait && !c.employees.some((e) => e.traits.includes(ch.gate!.trait!))) return { ok: false, reason: 'Requires a specific trait' };
  if (choiceCost(c, ch) > c.ledger.balance) return { ok: false, reason: 'Not enough funds' };
  return { ok: true };
}

function pickTarget(c: Company, rng: Rng, target: string): string | null {
  const roster = c.employees;
  if (!roster.length) return null;
  if (target.startsWith('id:')) return roster.some((e) => e.id === target.slice(3)) ? target.slice(3) : null;
  if (target === 'mostStrikes') return [...roster].sort((a, b) => b.strikes - a.strikes || (a.id < b.id ? -1 : 1))[0]!.id;
  if (target === 'mostInjured') return [...roster].sort((a, b) => a.hpBp - b.hpBp || (a.id < b.id ? -1 : 1))[0]!.id;
  if (target.startsWith('dept:')) {
    const inDept = roster.filter((e) => e.department === target.slice(5));
    return inDept.length ? rng.pick(inDept).id : null;
  }
  return rng.pick(roster).id;
}

/** Apply a list of effects. Returns the new company plus side effects the run layer must persist. */
export function applyEffects(c0: Company, effects: readonly EventEffect[], rng: Rng, source: string): { company: Company; side: EventSideEffects } {
  let c = c0;
  const side: EventSideEffects = { buffs: [], delayed: [], candidateDeveloped: null, candidateUnique: null, eliteOffer: false, log: [] };
  const scale = (major: number) => applyBp(major * 100, actScaleBp(c.act));
  for (const fx of effects) {
    if (c.terminal) break;
    switch (fx.type) {
      case 'cash': {
        const amt = scale(Math.abs(fx.major));
        if (fx.major >= 0) {
          const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'event', amount: amt, floor: c.floor, note: source });
          if (r.ok) c = { ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } };
        } else {
          c = payMandatory(c, 'treatment', amt, `evt:${source}:${c.seq.tx}`).company; // mandatory charge → emergency if short
          c = { ...c, seq: { ...c.seq, tx: c.seq.tx + 1 } };
        }
        side.log.push(`${fx.major >= 0 ? '+' : '−'}$${(amt / 100).toFixed(2)}`);
        break;
      }
      case 'buffNextBattles':
        side.buffs.push({ stat: fx.stat, value: fx.value, battles: fx.battles, source });
        break;
      case 'hp': {
        const ids = fx.target === 'all' ? c.employees.map((e) => e.id) : [pickTarget(c, rng, fx.target)].filter(Boolean) as string[];
        c = clone(c);
        for (const id of ids) {
          const e = findEmployee(c, id)!;
          e.hpBp = clamp(e.hpBp + fx.bp, 1, BP);
        }
        break;
      }
      case 'strike': {
        const id = pickTarget(c, rng, fx.target);
        if (!id) break;
        c = clone(c);
        const e = findEmployee(c, id)!;
        e.strikes++;
        e.history.push({ floor: c.floor, kind: 'discipline', text: `${source}: ${strikeLabel(e.strikes)}` });
        side.log.push(`${e.name}: ${strikeLabel(e.strikes)}`);
        if (e.strikes >= 4) {
          c = removeEmployee(c, id, 'fired');
          if (!c.employees.length) c = { ...c, terminal: { reason: 'all_employees_removed' } };
        }
        break;
      }
      case 'removeStrike': {
        const id = pickTarget(c, rng, fx.target);
        if (!id) break;
        c = clone(c);
        const e = findEmployee(c, id)!;
        if (e.strikes > 0) e.strikes--;
        break;
      }
      case 'xp': {
        const ids = fx.target === 'all' ? c.employees.map((e) => e.id) : [pickTarget(c, rng, fx.target)].filter(Boolean) as string[];
        c = applyXp(c, ids.map((employeeId) => ({ employeeId, xp: fx.amount, roleBonusBp: 0, knockedOut: false })));
        break;
      }
      case 'trait': {
        const id = pickTarget(c, rng, fx.target);
        if (id) c = acquireTrait(c, id, fx.traitId).company;
        break;
      }
      case 'replaceNegativeTrait': {
        const withNeg = c.employees.filter((e) => e.traits.some((t) => TRAITS.get(t)?.polarity === 'negative'));
        if (!withNeg.length) break;
        const e = rng.pick(withNeg);
        const neg = e.traits.find((t) => TRAITS.get(t)?.polarity === 'negative')!;
        const positives = [...TRAITS.values()].filter((t) => t.polarity === 'positive' && isAvailable(c, t.id)).map((t) => t.id).sort();
        for (const p of rng.shuffle(positives)) {
          const r = acquireTrait(c, e.id, p, neg);
          if (r.ok) {
            c = r.company;
            side.log.push(`${e.name} replaced ${TRAITS.get(neg)!.name} with ${TRAITS.get(p)!.name}`);
            break;
          }
        }
        break;
      }
      case 'gear': {
        const rarities = fx.rarity === 'any' ? ['common', 'uncommon', 'rare'] : [fx.rarity];
        const pool = [...GEAR.values()].filter((g) => rarities.includes(g.rarity) && isAvailable(c, g.id)).map((g) => g.id).sort();
        const id = rng.pick(pool);
        const a = addGear(c, id, source, null);
        if (a.ok) {
          c = a.company;
          side.log.push(`Received ${GEAR.get(id)!.name}`);
        } else {
          const comp = duplicateCompensation(id);
          const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'duplicate_compensation', amount: comp, floor: c.floor });
          if (r.ok) c = { ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } };
        }
        break;
      }
      case 'asset':
        c = grantAsset(c, '').company; // empty id → random eligible asset (duplicate → cash)
        break;
      case 'policy':
        c = grantPolicy(c, '').company;
        break;
      case 'candidate': {
        side.candidateDeveloped = fx.developed;
        if (fx.unique) {
          const open = [...UNIQUES.keys()].filter((u) => !c.uniquesConsumed.includes(u) && isAvailable(c, u)).sort();
          side.candidateUnique = open.length ? rng.pick(open) : null; // exhausted → procedural fallback (GEN-02)
        }
        break;
      }
      case 'upgradeGear': {
        const upgradable = c.gear
          .filter((g) => GEAR.get(g.defId)!.slot !== 'accessory' && GEAR.get(g.defId)!.rarity !== 'mythic' && g.upgrade < 3)
          .sort((a, b) => a.upgrade - b.upgrade || GEAR.get(b.defId)!.baseValue - GEAR.get(a.defId)!.baseValue || (a.instanceId < b.instanceId ? -1 : 1));
        const g = upgradable[0];
        if (!g) {
          side.log.push('Nothing left to upgrade.');
          break;
        }
        c = clone(c);
        c.gear.find((x) => x.instanceId === g.instanceId)!.upgrade++;
        side.log.push(`${GEAR.get(g.defId)!.name} upgraded to +${g.upgrade + 1}.`);
        break;
      }
      case 'capacity':
        c = { ...c, payrollCapacityBase: c.payrollCapacityBase + applyBp(c.payrollCapacityBase, clamp(fx.bp, 0, 3000)) };
        side.log.push(`Payroll capacity +${fx.bp / 100}%.`);
        break;
      case 'replacePlan': {
        const ko = (id: string) => (PROGRESSION.recovery.plans as Record<string, { koBp: number }>)[id]?.koBp ?? 0;
        const all = Object.keys(PROGRESSION.recovery.plans).filter((id) => id !== c.healthPlan).sort();
        const better = all.filter((id) => ko(id) > ko(c.healthPlan));
        const pick = rng.pick(better.length ? better : all);
        const r = replacePrimaryPlan(c, pick);
        if (r.ok) {
          c = r.company;
          side.log.push(`Primary health plan replaced by ${pick}.`);
        }
        break;
      }
      case 'replacePolicy': {
        const owned = c.policies.filter((p) => !POLICIES.get(p)?.primaryHealthPlan).sort();
        if (!owned.length) {
          const g = grantPolicy(c, '');
          c = g.company;
          side.log.push(g.granted ? `No policy to replace; adopted ${g.granted}.` : 'No eligible policy.');
          break;
        }
        const out = rng.pick(owned);
        const g = grantPolicy({ ...c, policies: c.policies.filter((p) => p !== out) }, '');
        if (g.granted) {
          c = g.company;
          side.log.push(`Replaced ${out} with ${g.granted}.`);
        }
        break;
      }
      case 'mp':
        c = { ...c, mp: { ...c.mp, earned: c.mp.earned + clamp(fx.amount, 0, 3) } };
        side.log.push(`+${fx.amount} MP.`);
        break;
      case 'refundSkills': {
        const refund = c.skills.reduce((t, id) => t + (SKILLS.get(id)?.cost ?? 0), 0);
        c = { ...c, skills: [], mp: { ...c.mp, spent: Math.max(0, c.mp.spent - refund) } };
        side.log.push(`Management restructured: ${refund} MP refunded.`);
        break;
      }
      case 'dismissTopSalary': {
        if (c.employees.length <= 1) {
          side.log.push('Your last employee stays (they can never be dismissed).');
          break;
        }
        const top = [...c.employees].sort((a, b) => salaryOf(b) - salaryOf(a) || (a.id < b.id ? -1 : 1))[0]!;
        const sev = applyBp(severanceFor(c, top), clamp(fx.severanceBp, 0, BP));
        if (sev > c.ledger.balance) {
          side.log.push(`${top.name} would take the deal, but the severance isn't affordable.`);
          break;
        }
        const pay = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'severance', amount: -sev, floor: c.floor, refs: { employee: top.id } });
        if (pay.ok) c = removeEmployee({ ...c, ledger: pay.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } }, top.id, 'dismissed');
        side.log.push(`${top.name} took the golden handshake (${'$'}${(sev / 100).toFixed(2)}).`);
        break;
      }
      case 'loanOffer': {
        const r = acceptLoan(c, source);
        if (r.ok) c = r.company;
        else side.log.push('Loan unavailable (one active loan at a time)');
        break;
      }
      case 'eliteOffer':
        side.eliteOffer = true;
        break;
      case 'delayed':
        side.delayed.push({ id: `${source}:${c.floor}:${side.delayed.length}`, dueFloor: c.floor + fx.inFloors, text: fx.text, effects: fx.effects, source });
        break;
    }
  }
  return { company: c, side };
}

/** Resolve a chosen option: pay its optional cost (never overdraws), roll a disclosed outcome, apply it. */
export function resolveEventChoice(c: Company, eventId: string, choiceId: string): { ok: boolean; company: Company; outcome?: EventOutcome; side?: EventSideEffects; reason?: string } {
  const def = EVENTS.get(eventId);
  const ch = def?.choices.find((x) => x.id === choiceId);
  if (!def || !ch) return { ok: false, company: c, reason: 'unknown_choice' };
  const avail = choiceAvailable(c, ch);
  if (!avail.ok) return { ok: false, company: c, reason: avail.reason };
  let next = c;
  const cost = choiceCost(c, ch);
  if (cost > 0) {
    const r = post(next.ledger, { txKey: `tx:${next.seq.tx}`, kind: 'event', amount: -cost, floor: next.floor, note: `${eventId}:${choiceId}` });
    if (!r.ok) return { ok: false, company: c, reason: 'Not enough funds' };
    next = { ...next, ledger: r.ledger, seq: { ...next.seq, tx: next.seq.tx + 1 } };
  }
  const roll = withStream(next.rng, 'events', (rng) => rng.weighted(ch.outcomes, (o) => o.chanceBp)!);
  next = { ...next, rng: roll.bank };
  let applied!: ReturnType<typeof applyEffects>;
  const r = withStream(next.rng, 'events', (rng) => {
    applied = applyEffects(next, roll.value.effects, rng, eventId);
    return null;
  });
  return { ok: true, company: { ...applied.company, rng: { ...applied.company.rng, events: r.bank.events } }, outcome: roll.value, side: applied.side };
}

// ---------------------------------------------------------------- incidents

export interface IncidentResult { kind: string; text: string; company: Company }

/** Disclosed incident risk for the dashboard (D-059: rare; rises with payroll strain and risky traits). */
export function incidentChanceBp(c: Company): number {
  const I = RUN.incidents;
  const util = forecast(c).utilizationBp;
  const band = util <= 10000 ? 0 : util <= 12000 ? 1 : util <= 15000 ? 2 : 3;
  let traitRisk = 0;
  for (const e of c.employees) {
    traitRisk += Math.max(0, meta(e, 'incidentRiskBp')) + Math.max(0, meta(e, 'misconductRiskBp')) + Math.max(0, meta(e, 'accidentRiskBp')) + Math.max(0, meta(e, 'resignRiskBp')) / 2;
  }
  const chance = I.baseChanceBp + band * I.perSurchargeBandBp + applyBp(traitRisk, I.traitRiskFactorBp) / 10;
  return clamp(applyBp(chance, BP + companyMeta(c, 'incidentRiskBp')), 0, I.maxChanceBp);
}

export function rollIncident(c: Company): { company: Company; incident: IncidentResult | null } {
  const roll = withStream(c.rng, 'events', (rng) => rng.chanceBp(incidentChanceBp(c)));
  let next = { ...c, rng: roll.bank };
  if (!roll.value || !next.employees.length) return { company: next, incident: null };
  const r = withStream(next.rng, 'events', (rng) => {
    const weighted = next.employees.map((e) => ({
      e,
      misconduct: 1 + Math.max(0, meta(e, 'misconductRiskBp') + meta(e, 'incidentRiskBp')) / 1000,
      accident: 1 + Math.max(0, meta(e, 'accidentRiskBp')) / 1000,
      resign: Math.max(0, meta(e, 'resignRiskBp')) / 1000,
    }));
    const kinds = [
      { k: 'misconduct', w: Math.round(weighted.reduce((s, x) => s + x.misconduct, 0) * 10) },
      { k: 'accident', w: Math.round(weighted.reduce((s, x) => s + x.accident, 0) * 10) },
      { k: 'complaint', w: 20 },
      { k: 'resignation', w: next.employees.length > 1 ? Math.round(weighted.reduce((s, x) => s + x.resign, 0) * 10) : 0 },
      { k: 'financial', w: Math.max(0, Math.round(companyMeta(next, 'financialIncidentRiskBp') / 100)) },
    ];
    const kind = rng.weighted(kinds, (x) => x.w)!.k;
    const pickBy = (key: 'misconduct' | 'accident' | 'resign') => rng.weighted(weighted, (x) => Math.max(1, Math.round(x[key] * 10)))!.e;
    let text = '';
    let comp = next;
    if (kind === 'misconduct') {
      const e = pickBy('misconduct');
      if (rng.chanceBp(clamp(companyMeta(comp, 'incidentStrikePreventBp'), 0, BP))) text = `${e.name} was involved in a workplace conflict. Employee Advocacy kept it off their record.`;
      else {
        const out = applyEffects(comp, [{ type: 'strike', target: `id:${e.id}` }], rng, 'Incident');
        comp = out.company;
        text = `${e.name} was written up after a workplace conflict.`;
      }
    } else if (kind === 'accident') {
      const e = pickBy('accident');
      comp = clone(comp);
      const t = findEmployee(comp, e.id)!;
      t.hpBp = Math.max(1, t.hpBp - 2000);
      text = `${e.name} tripped over a power cable (−20% HP).`;
    } else if (kind === 'complaint') {
      const fine = applyBp(RUN.incidents.fineMajorByAct * 100, actScaleBp(comp.act));
      comp = payMandatory(comp, 'treatment', fine, `incident:${comp.floor}`).company;
      text = `A customer complaint cost $${(fine / 100).toFixed(2)} in goodwill credits.`;
    } else if (kind === 'resignation') {
      const e = pickBy('resign');
      const loyal = clamp(-companyMeta(comp, 'resignRiskBp'), 0, BP);
      if (rng.chanceBp(loyal)) text = `${e.name} considered quitting, but company loyalty won out.`;
      else {
        comp = removeEmployee(comp, e.id, 'dismissed');
        text = `${e.name} quit to "pursue other opportunities." Their gear is back in inventory.`;
      }
    } else {
      const loss = Math.min(applyBp(comp.ledger.balance, 1000), applyBp(5000, actScaleBp(comp.act)));
      if (loss > 0) {
        const p = post(comp.ledger, { txKey: `tx:${comp.seq.tx}`, kind: 'event', amount: -loss, floor: comp.floor, note: 'financial irregularity' });
        if (p.ok) comp = { ...comp, ledger: p.ledger, seq: { ...comp.seq, tx: comp.seq.tx + 1 } };
      }
      text = `An accounting "irregularity" cost $${(loss / 100).toFixed(2)}.`;
    }
    return { kind, text, company: comp };
  });
  const out = r.value;
  return { company: { ...out.company, rng: { ...out.company.rng, events: r.bank.events } }, incident: out };
}
