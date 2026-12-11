/**
 * Equipment transactions (ITM-001/002, TECH-007, QA ITM-01…05).
 * Every operation is atomic: it returns a new Company plus the disclosed fee, or a
 * rejection with the original Company untouched. Inspecting costs nothing.
 */
import { applyBp, clamp, BP } from '../core/fixed';
import { post } from '../economy/ledger';
import { GEAR, PROGRESSION, type GearSlot, type Rarity } from './content';
import { meta, type Employee } from './employee';
import { clone, findEmployee, gearById, type Company, type GearInstance } from './company';
import { companyMeta } from './corporate';

export type GearResult =
  | { ok: true; company: Company; fee: number; note?: string; instanceId?: string }
  | { ok: false; company: Company; reason: string; instanceId?: undefined };

const G = PROGRESSION.gear;
const reject = (company: Company, reason: string): GearResult => ({ ok: false, company, reason });

type CorpLike = Parameters<typeof companyMeta>[0];

export function feeFor(defId: string, employee?: Employee, company?: CorpLike): number {
  const def = GEAR.get(defId)!;
  const base = applyBp(def.baseValue, (G.transferFeeBp as Record<Rarity, number>)[def.rarity]);
  const personal = employee ? meta(employee, 'gearCostBp') : 0;
  const corp = company ? companyMeta(company, 'transferFeeBp') : 0;
  return applyBp(base, clamp(BP + personal + corp, 2000, 15000));
}

export function upgradeCost(inst: GearInstance, employee?: Employee, company?: CorpLike): number | null {
  const def = GEAR.get(inst.defId)!;
  if (def.slot === 'accessory' || inst.upgrade >= 3) return null;
  const cost = applyBp(def.baseValue, G.upgradeCostBp[inst.upgrade]!);
  const personal = employee ? meta(employee, 'gearCostBp') : 0;
  const corp = company ? companyMeta(company, 'upgradeCostBp') : 0;
  return applyBp(cost, clamp(BP + personal + corp, 3000, 15000));
}

/**
 * Resale: 50% of base value (+ Trade-In Program bonus), always capped by what was actually
 * paid; upgrades never add value. No ordinary buy-then-sell profit (ECO-03).
 */
export function resaleValue(inst: GearInstance, company?: CorpLike): number {
  const def = GEAR.get(inst.defId)!;
  const tradeIn = company ? clamp(companyMeta(company, 'tradeInBp'), 0, 3000) : 0;
  const v = applyBp(def.baseValue, G.resaleBp + tradeIn);
  return inst.paidCost === null ? v : Math.min(v, inst.paidCost);
}

function charge(c: Company, amount: number, kind: 'transfer_fee' | 'upgrade', note: string): { ok: boolean; company: Company } {
  if (amount <= 0) return { ok: true, company: c };
  const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind, amount: -amount, floor: c.floor, note });
  if (!r.ok) return { ok: false, company: c };
  return { ok: true, company: { ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } } };
}

/** Add an owned item (reward, purchase, start gear). Duplicate definitions are refused (caller converts to compensation). */
export function addGear(c: Company, defId: string, source: string, paidCost: number | null): GearResult {
  if (!GEAR.has(defId)) return reject(c, `unknown gear ${defId}`);
  if (c.gear.some((g) => g.defId === defId)) return reject(c, 'already_owned');
  const next = clone(c);
  const instanceId = `GI-${String(next.seq.gear).padStart(4, '0')}`;
  next.seq.gear++;
  next.gear.push({ instanceId, defId, upgrade: 0, source, paidCost, location: { kind: 'inventory' } });
  return { ok: true, company: next, fee: 0, instanceId };
}

/** Disclosed preview of an equip/transfer: total fee and what moves where. */
export function previewEquip(c: Company, instanceId: string, employeeId: string): { ok: boolean; fee: number; displaced: string | null; reason?: string } {
  const g = gearById(c, instanceId);
  const e = findEmployee(c, employeeId);
  if (!g || !e) return { ok: false, fee: 0, displaced: null, reason: 'not_found' };
  const def = GEAR.get(g.defId)!;
  const slot = def.slot;
  if (g.location.kind === 'slot' && g.location.employeeId === employeeId) return { ok: false, fee: 0, displaced: null, reason: 'already_equipped_here' };
  const displaced = e.slots[slot];
  let fee = feeFor(g.defId, e, c); // equip from inventory, or one fee for a direct transfer
  if (displaced) fee += feeFor(gearById(c, displaced)!.defId, e, c); // displaced item returns to inventory
  return { ok: true, fee, displaced };
}

export function equip(c: Company, instanceId: string, employeeId: string, opts: { free?: boolean } = {}): GearResult {
  const p = previewEquip(c, instanceId, employeeId);
  if (!p.ok) return reject(c, p.reason ?? 'invalid');
  if (opts.free) p.fee = 0; // starter/reward kit issued directly to an employee
  const paid = charge(c, p.fee, 'transfer_fee', `equip ${instanceId} → ${employeeId}`);
  if (!paid.ok) return reject(c, 'insufficient_funds');
  const next = clone(paid.company);
  const g = gearById(next, instanceId)!;
  const e = findEmployee(next, employeeId)!;
  const slot = GEAR.get(g.defId)!.slot;
  if (p.displaced) {
    const d = gearById(next, p.displaced)!;
    d.location = { kind: 'inventory' };
  }
  if (g.location.kind === 'slot') {
    const from = findEmployee(next, g.location.employeeId)!;
    from.slots[g.location.slot] = null;
  }
  e.slots[slot] = instanceId;
  g.location = { kind: 'slot', employeeId, slot };
  return { ok: true, company: next, fee: p.fee };
}

export function unequip(c: Company, instanceId: string): GearResult {
  const g = gearById(c, instanceId);
  if (!g || g.location.kind !== 'slot') return reject(c, 'not_equipped');
  const e = findEmployee(c, g.location.employeeId)!;
  const fee = feeFor(g.defId, e, c);
  const paid = charge(c, fee, 'transfer_fee', `unequip ${instanceId}`);
  if (!paid.ok) return reject(c, 'insufficient_funds');
  const next = clone(paid.company);
  const ng = gearById(next, instanceId)!;
  const loc = ng.location as { kind: 'slot'; employeeId: string; slot: GearSlot };
  findEmployee(next, loc.employeeId)!.slots[loc.slot] = null;
  ng.location = { kind: 'inventory' };
  return { ok: true, company: next, fee };
}

/** Free automatic return of everything an employee carried (termination/dismissal). */
export function returnAllGear(c: Company, employeeId: string): Company {
  const next = clone(c);
  const e = findEmployee(next, employeeId);
  for (const g of next.gear) if (g.location.kind === 'slot' && g.location.employeeId === employeeId) g.location = { kind: 'inventory' };
  if (e) e.slots = { weapon: null, outfit: null, accessory: null };
  return next;
}

/** Upgrade at a maintenance vendor only (ITM-002). Equipped items pay the upgrade cost only. */
export function upgrade(c: Company, instanceId: string, context: 'maintenance' | 'shop' | 'none'): GearResult {
  if (context !== 'maintenance') return reject(c, 'maintenance_vendor_required');
  const g = gearById(c, instanceId);
  if (!g) return reject(c, 'not_found');
  const owner = g.location.kind === 'slot' ? findEmployee(c, g.location.employeeId) : undefined;
  const cost = upgradeCost(g, owner, c);
  if (cost === null) return reject(c, GEAR.get(g.defId)!.slot === 'accessory' ? 'accessories_not_upgradeable' : 'max_upgrade');
  const paid = charge(c, cost, 'upgrade', `upgrade ${instanceId} to +${g.upgrade + 1}`);
  if (!paid.ok) return reject(c, 'insufficient_funds');
  const next = clone(paid.company);
  gearById(next, instanceId)!.upgrade++;
  return { ok: true, company: next, fee: cost };
}

/**
 * Sell an owned item. Equipped items are unequipped in the same transaction and the
 * normal unequip fee is deducted from the proceeds (OPEN-05 recommendation: transparent net).
 */
export function sell(c: Company, instanceId: string): GearResult {
  const g = gearById(c, instanceId);
  if (!g) return reject(c, 'not_found');
  const owner = g.location.kind === 'slot' ? findEmployee(c, g.location.employeeId) : undefined;
  const fee = owner ? feeFor(g.defId, owner, c) : 0;
  const net = resaleValue(g, c) - fee;
  if (c.ledger.balance + net < 0) return reject(c, 'insufficient_funds');
  const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'sale', amount: net, floor: c.floor, note: `sell ${g.defId}` });
  if (!r.ok) return reject(c, 'insufficient_funds');
  const next = clone({ ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } });
  if (owner) {
    const loc = g.location as { kind: 'slot'; employeeId: string; slot: GearSlot };
    findEmployee(next, loc.employeeId)!.slots[loc.slot] = null;
  }
  next.gear = next.gear.filter((x) => x.instanceId !== instanceId);
  return { ok: true, company: next, fee, note: `net ${net}` };
}

/** Duplicate reward → compensation by rarity (ITM-05). */
export function duplicateCompensation(defId: string): number {
  const def = GEAR.get(defId)!;
  return (G.duplicateCompensationMajor as Record<Rarity, number>)[def.rarity]! * 100;
}
