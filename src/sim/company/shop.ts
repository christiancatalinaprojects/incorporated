/**
 * Shops, policy vendors and recruitment agencies (ECO-003, TECH-008 shop rules,
 * QA GEN-03, ITM-05/06, POL-01/04, ECO-03/10).
 *
 * Offers are generated with the 'shop'/'recruitment' streams and persisted; viewing
 * never draws randomness. No item locking; rerolls escalate; exhausted pools show
 * "no stock" slots instead of duplicates.
 */
import { BP, applyBp, clamp } from '../core/fixed';
import { withStream, type Rng } from '../core/rng';
import { post } from '../economy/ledger';
import { GEAR, UNIQUES } from './content';
import { clone, workforceCapOf, type Company, type ShopOffer, type ShopState } from './company';
import { ASSETS, companyMeta, ECONOMY, POLICIES, policyConflicts, assetTags } from './corporate';
import { addGear } from './gear';
import { actScaleBp, canSpendOptional } from './finance';
import { generateProcedural, generateUnique, hireCost, type Employee } from './employee';
import { isAvailable } from './availability';
import { availableTraits } from './recruit';
import { hire } from './recruit';
import { DEPARTMENTS } from './employee';

const S = ECONOMY.shop;
const RARITIES = ['common', 'uncommon', 'rare', 'legendary'] as const;
type R4 = (typeof RARITIES)[number];

export interface UnlockFilter {
  gear?: (id: string) => boolean;
  assets?: (id: string) => boolean;
  policies?: (id: string) => boolean;
}

const roundTo = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);

export function rarityWeights(c: Company): Record<R4, number> {
  const t = clamp((Math.min(c.act, 10) - 1) / 9, 0, 1);
  const shift = companyMeta(c, 'highRarityShopBp');
  const out = {} as Record<R4, number>;
  for (const r of RARITIES) {
    const a = (S.rarityWeightsAct1 as Record<R4, number>)[r];
    const b = (S.rarityWeightsAct10 as Record<R4, number>)[r];
    let w = Math.round(a + (b - a) * t);
    if (r === 'rare' || r === 'legendary') w = applyBp(w, BP + shift);
    out[r] = Math.max(0, w);
  }
  return out;
}

export function gearPrice(c: Company, defId: string): number {
  const def = GEAR.get(defId)!;
  const raw = applyBp(applyBp(def.baseValue, S.vendorMarkupBp), actScaleBp(c.act));
  const mod = clamp(BP + companyMeta(c, 'shopPriceBp'), 5000, 15000);
  return roundTo(applyBp(raw, mod), S.roundTo * 100);
}

export function assetPrice(c: Company, assetId: string): number {
  const a = ASSETS.get(assetId)!;
  const raw = applyBp((S.assetPrice as Record<R4, number>)[a.rarity] * 100, actScaleBp(c.act));
  return roundTo(applyBp(raw, clamp(BP + companyMeta(c, 'shopPriceBp'), 5000, 15000)), S.roundTo * 100);
}

export function policyPrice(c: Company): number {
  return roundTo(applyBp(applyBp(S.policyPrice * 100, actScaleBp(c.act)), clamp(BP + companyMeta(c, 'shopPriceBp'), 5000, 15000)), S.roundTo * 100);
}

export function rerollCost(c: Company): number {
  const shop = c.shop;
  const n = shop?.rerolls ?? 0;
  const raw = applyBp((S.rerollBase + S.rerollStep * n) * 100, actScaleBp(c.act));
  return roundTo(applyBp(raw, clamp(BP + companyMeta(c, 'rerollCostBp'), 2000, 20000)), 100);
}

function pickGear(rng: Rng, c: Company, taken: Set<string>, unlock: UnlockFilter): string | null {
  const weights = rarityWeights(c);
  const owned = new Set(c.gear.map((g) => g.defId));
  const eligible = (r: R4) =>
    [...GEAR.values()]
      .filter((g) => g.rarity === r && !owned.has(g.id) && !taken.has(g.id) && (unlock.gear?.(g.id) ?? true) && isAvailable(c, g.id))
      .map((g) => g.id)
      .sort();
  const rarity = rng.weighted([...RARITIES].filter((r) => eligible(r).length > 0), (r) => weights[r]);
  if (!rarity) return null;
  return rng.pick(eligible(rarity));
}

function pickAsset(rng: Rng, c: Company, taken: Set<string>, unlock: UnlockFilter): string | null {
  const weights = rarityWeights(c);
  const eligible = (r: R4) =>
    [...ASSETS.values()].filter((a) => a.rarity === r && !c.assets.includes(a.id) && !taken.has(a.id) && (unlock.assets?.(a.id) ?? true) && isAvailable(c, a.id)).map((a) => a.id).sort();
  const rarity = rng.weighted([...RARITIES].filter((r) => eligible(r).length > 0), (r) => weights[r]);
  return rarity ? rng.pick(eligible(rarity)) : null;
}

function generateOffers(rng: Rng, c: Company, unlock: UnlockFilter): ShopOffer[] {
  const gearSlots = S.sections.gear + companyMeta(c, 'extraShopOffers');
  const taken = new Set<string>();
  const offers: ShopOffer[] = [];
  for (let i = 0; i < gearSlots; i++) {
    const id = pickGear(rng, c, taken, unlock);
    if (id) taken.add(id);
    offers.push({ slot: offers.length, section: 'gear', kind: id ? 'gear' : 'none', id, price: id ? gearPrice(c, id) : 0, sold: false });
  }
  for (let i = 0; i < S.sections.assets; i++) {
    const id = pickAsset(rng, c, taken, unlock);
    if (id) taken.add(id);
    offers.push({ slot: offers.length, section: 'assets', kind: id ? 'asset' : 'none', id, price: id ? assetPrice(c, id) : 0, sold: false });
  }
  return offers;
}

/** Open a shop on this floor: offers generated once and persisted (reopening returns the same offers). */
export function openShop(c: Company, shopId: string, unlock: UnlockFilter = {}): Company {
  if (c.shop?.shopId === shopId) return c;
  const r = withStream(c.rng, 'shop', (rng) => generateOffers(rng, c, unlock));
  const shop: ShopState = { shopId, vendor: 'general', floor: c.floor, offers: r.value, rerolls: 0 };
  return { ...c, rng: r.bank, shop };
}

export function openPolicyVendor(c: Company, shopId: string, unlock: UnlockFilter = {}): Company {
  if (c.shop?.shopId === shopId) return c;
  const r = withStream(c.rng, 'shop', (rng) => {
    const eligible = [...POLICIES.values()]
      .filter((p) => !p.primaryHealthPlan && !policyConflicts(c.policies, p.id) && (unlock.policies?.(p.id) ?? true) && isAvailable(c, p.id))
      .map((p) => p.id)
      .sort();
    return rng.sample(eligible, 2);
  });
  const offers: ShopOffer[] = [0, 1].map((i) => {
    const id = r.value[i] ?? null;
    return { slot: i, section: 'policies', kind: id ? 'policy' : 'none', id, price: id ? policyPrice(c) : 0, sold: false };
  });
  return { ...c, rng: r.bank, shop: { shopId, vendor: 'policy', floor: c.floor, offers, rerolls: 0 } };
}

export type ShopResult = { ok: true; company: Company; cost: number } | { ok: false; company: Company; reason: string };

/** Paid escalating reroll: replaces every offer (no locking). */
export function reroll(c: Company, unlock: UnlockFilter = {}): ShopResult {
  if (!c.shop || c.shop.vendor !== 'general') return { ok: false, company: c, reason: 'no_shop' };
  if (!canSpendOptional(c)) return { ok: false, company: c, reason: 'financial_emergency' };
  const cost = rerollCost(c);
  const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'reroll', amount: -cost, floor: c.floor });
  if (!r.ok) return { ok: false, company: c, reason: 'insufficient_funds' };
  const paid = { ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } };
  const g = withStream(paid.rng, 'shop', (rng) => generateOffers(rng, paid, unlock));
  return { ok: true, company: { ...paid, rng: g.bank, shop: { ...c.shop, offers: g.value, rerolls: c.shop.rerolls + 1 } }, cost };
}

/** Buy one offer atomically. Gear records the price actually paid (resale cap); assets are permanent. */
export function buy(c: Company, slot: number): ShopResult {
  const shop = c.shop;
  const offer = shop?.offers[slot];
  if (!shop || !offer) return { ok: false, company: c, reason: 'no_offer' };
  if (offer.sold || offer.kind === 'none' || !offer.id) return { ok: false, company: c, reason: offer.sold ? 'sold_out' : 'no_stock' };
  if (!canSpendOptional(c)) return { ok: false, company: c, reason: 'financial_emergency' };
  if (c.ledger.balance < offer.price) return { ok: false, company: c, reason: 'insufficient_funds' };
  if (offer.kind === 'gear' && c.gear.some((g) => g.defId === offer.id)) return { ok: false, company: c, reason: 'already_owned' };
  if (offer.kind === 'asset' && c.assets.includes(offer.id)) return { ok: false, company: c, reason: 'already_owned' };
  if (offer.kind === 'policy' && policyConflicts(c.policies, offer.id)) return { ok: false, company: c, reason: 'policy_conflict' };
  const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'purchase', amount: -offer.price, floor: c.floor, refs: { item: offer.id } });
  if (!r.ok) return { ok: false, company: c, reason: 'insufficient_funds' };
  let next: Company = { ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } };
  if (offer.kind === 'gear') {
    const a = addGear(next, offer.id, `shop:${shop.shopId}`, offer.price);
    if (!a.ok) return { ok: false, company: c, reason: a.reason };
    next = a.company;
  } else if (offer.kind === 'asset') {
    next = clone(next);
    next.assets.push(offer.id);
    next.assetTags = assetTags(next.assets);
  } else {
    next = clone(next);
    next.policies.push(offer.id);
  }
  next.shop = { ...shop, offers: shop.offers.map((o) => (o.slot === slot ? { ...o, sold: true } : o)) };
  return { ok: true, company: next, cost: offer.price };
}

// ---------------------------------------------------------------- reward grants (not purchases)

/** Asset reward: duplicates reroll into an eligible unowned asset; exhausted pool → cash (COR-001, ITM-06). */
export function grantAsset(c: Company, assetId: string, unlock: UnlockFilter = {}): { company: Company; granted: string | null; cash: number } {
  let id: string | null = assetId;
  let next = c;
  if (c.assets.includes(assetId) || !ASSETS.has(assetId)) {
    const r = withStream(c.rng, 'equipment', (rng) => pickAsset(rng, c, new Set(), unlock));
    next = { ...c, rng: r.bank };
    id = r.value;
  }
  if (!id) {
    const cash = applyBp(4000, actScaleBp(c.act));
    const p = post(next.ledger, { txKey: `tx:${next.seq.tx}`, kind: 'duplicate_compensation', amount: cash, floor: next.floor });
    return { company: { ...next, ledger: p.ok ? p.ledger : next.ledger, seq: { ...next.seq, tx: next.seq.tx + 1 } }, granted: null, cash };
  }
  next = clone(next);
  next.assets.push(id);
  next.assetTags = assetTags(next.assets);
  return { company: next, granted: id, cash: 0 };
}

/** Policy reward: incompatible or owned choices are replaced by an eligible one; none left → cash (POL-01, POL-04). */
export function grantPolicy(c: Company, policyId: string, unlock: UnlockFilter = {}): { company: Company; granted: string | null; cash: number } {
  let id: string | null = policyId;
  let next = c;
  const def = POLICIES.get(policyId);
  if (!def || def.primaryHealthPlan || policyConflicts(c.policies, policyId)) {
    const r = withStream(c.rng, 'events', (rng) => {
      const pool = [...POLICIES.values()].filter((p) => !p.primaryHealthPlan && !policyConflicts(c.policies, p.id) && (unlock.policies?.(p.id) ?? true) && isAvailable(c, p.id)).map((p) => p.id).sort();
      return pool.length ? rng.pick(pool) : null;
    });
    next = { ...c, rng: r.bank };
    id = r.value;
  }
  if (!id) {
    const cash = applyBp(10000, actScaleBp(c.act));
    const p = post(next.ledger, { txKey: `tx:${next.seq.tx}`, kind: 'duplicate_compensation', amount: cash, floor: next.floor });
    return { company: { ...next, ledger: p.ok ? p.ledger : next.ledger, seq: { ...next.seq, tx: next.seq.tx + 1 } }, granted: null, cash };
  }
  next = clone(next);
  next.policies.push(id);
  return { company: next, granted: id, cash: 0 };
}

/** Authorized primary health plan replacement (rare event only): atomic swap, never two primaries. */
export function replacePrimaryPlan(c: Company, newPlan: string): { ok: boolean; company: Company; reason?: string } {
  const isPolicyPlan = POLICIES.get(newPlan)?.primaryHealthPlan === true;
  if (!isPolicyPlan && !newPlan.startsWith('HPLAN-')) return { ok: false, company: c, reason: 'not_a_primary_plan' };
  if (c.healthPlan === newPlan) return { ok: false, company: c, reason: 'already_active' };
  const next = clone(c);
  next.policies = next.policies.filter((p) => !POLICIES.get(p)?.primaryHealthPlan);
  if (isPolicyPlan) next.policies.push(newPlan);
  next.healthPlan = newPlan;
  return { ok: true, company: next };
}

// ---------------------------------------------------------------- recruitment agency

export function uniqueChanceBp(c: Company): number {
  return applyBp(ECONOMY.recruitment.uniqueChanceBp, BP + companyMeta(c, 'uniqueChanceBp'));
}

/** Generate a persisted set of candidates (procedural plus rare eligible uniques). */
export function openAgency(c: Company, agencyId: string): Company {
  if (c.agency?.agencyId === agencyId) return c;
  const n = ECONOMY.recruitment.candidates + companyMeta(c, 'extraCandidates');
  const developed = companyMeta(c, 'developedCandidateLevels');
  const diverse = companyMeta(c, 'diverseCandidates') > 0;
  let next = c;
  const candidates: Employee[] = [];
  const usedDepts = new Set<string>();
  for (let i = 0; i < n; i++) {
    const seq = next.seq.employee;
    const r = withStream(next.rng, 'recruitment', (rng) => {
      const cos = withStream(next.rng, 'cosmetic', (cosmetic) => {
        const ctx = { rng, cosmetic, act: Math.min(10, next.act + Math.ceil(developed / 2)), floor: next.floor, idSeq: seq, traitPool: availableTraits(next) } as Parameters<typeof generateProcedural>[0];
        const uniques = [...UNIQUES.keys()].filter((u) => !next.uniquesConsumed.includes(u) && !candidates.some((x) => x.uniqueId === u) && isAvailable(next, u)).sort();
        if (uniques.length && rng.chanceBp(uniqueChanceBp(next))) return generateUnique(rng.pick(uniques), ctx);
        if (diverse) {
          const free = DEPARTMENTS.filter((d) => !usedDepts.has(d));
          if (free.length) ctx.department = rng.pick(free);
        }
        return generateProcedural(ctx);
      });
      next = { ...next, rng: cos.bank };
      return cos.value;
    });
    next = { ...next, rng: { ...next.rng, recruitment: r.bank.recruitment }, seq: { ...next.seq, employee: seq + 1 } };
    usedDepts.add(r.value.department);
    candidates.push(r.value);
  }
  return { ...next, agency: { agencyId, floor: next.floor, candidates, hired: [] } };
}

export function agencyHireCost(c: Company, e: Employee): number {
  return applyBp(hireCost(e), clamp(BP + companyMeta(c, 'hireCostBp'), 2000, 20000));
}

/** Hire from the agency: capacity and affordability validated at confirmation (ECO-003, ECO-10). */
export function hireFromAgency(c: Company, candidateId: string): ShopResult {
  const cand = c.agency?.candidates.find((x) => x.id === candidateId);
  if (!c.agency || !cand) return { ok: false, company: c, reason: 'no_candidate' };
  if (c.agency.hired.includes(candidateId)) return { ok: false, company: c, reason: 'already_hired' };
  if (!canSpendOptional(c)) return { ok: false, company: c, reason: 'financial_emergency' };
  if (c.employees.length >= workforceCapOf(c)) return { ok: false, company: c, reason: 'workforce_cap' };
  const cost = agencyHireCost(c, cand);
  const r = post(c.ledger, { txKey: `tx:${c.seq.tx}`, kind: 'hire', amount: -cost, floor: c.floor, refs: { employee: cand.id } });
  if (!r.ok) return { ok: false, company: c, reason: 'insufficient_funds' };
  const paid = { ...c, ledger: r.ledger, seq: { ...c.seq, tx: c.seq.tx + 1 } };
  const h = hire(paid, cand, { free: true });
  if (!h.ok) return { ok: false, company: c, reason: h.reason };
  const company = { ...h.company, agency: { ...c.agency, hired: [...c.agency.hired, candidateId] } };
  return { ok: true, company, cost };
}
