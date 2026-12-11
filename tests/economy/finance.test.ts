import { auditBalance } from '../../src/sim/economy/ledger';
import { unsettledTotal } from '../../src/sim/economy/payroll';
import { buildBattleTeam, buildPlayerSide, payrollCapacityOf, workforceCapOf } from '../../src/sim/company/company';
import { ASSETS, POLICIES, SKILLS, diminish } from '../../src/sim/company/corporate';
import { dismiss, applyBattleDiscipline } from '../../src/sim/company/discipline';
import { salaryOf } from '../../src/sim/company/employee';
import {
  acceptLoan, battleReward, canSpendOptional, commitFloor, completeFloor, currentPayroll, emergencySell, forecast, inEmergency,
  mpAvailable, passiveIncome, payMandatory, payday, payrollSalary, postBattleReward, resolveEmergency, treatmentLiability,
} from '../../src/sim/company/finance';
import { addGear, sell } from '../../src/sim/company/gear';
import { branchCost, buySkill, canBuySkill } from '../../src/sim/company/management';
import { generateCandidate, hire } from '../../src/sim/company/recruit';
import { agencyHireCost, buy, grantAsset, grantPolicy, hireFromAgency, openAgency, openPolicyVendor, openShop, replacePrimaryPlan, reroll, rerollCost } from '../../src/sim/company/shop';
import { MANAGEMENT_SPECS, quickStart, startConfig, startingTeamOptions } from '../../src/sim/company/start';
import { company, fakeResult, withStaff } from '../company/helpers';

const cents = (major: number) => major * 100;
const accrueAct = (c: ReturnType<typeof company>, startFloor = 1) => {
  for (let f = startFloor; f < startFloor + 5; f++) c = commitFloor(c, f);
  return c;
};

describe('management starts (MGT-001, RUN-003)', () => {
  it.each(MANAGEMENT_SPECS)('%s: three deterministic team options with the configured size; valid start', (spec) => {
    const a = startingTeamOptions(spec, 42);
    const b = startingTeamOptions(spec, 42);
    expect(a.options.map((o) => o.map((e) => e.name))).toEqual(b.options.map((o) => o.map((e) => e.name)));
    expect(a.options).toHaveLength(3);
    for (const o of a.options) expect(o).toHaveLength(startConfig(spec).employees);
    const c = quickStart(spec, 42);
    expect(c.employees).toHaveLength(startConfig(spec).employees);
    expect(c.ledger.balance).toBe(cents(startConfig(spec).funds)); // starter kit is free
    expect(c.gear.every((g) => g.location.kind === 'slot')).toBe(true);
    expect(workforceCapOf(c)).toBe(startConfig(spec).workforceCap);
  });

  it.each(MANAGEMENT_SPECS)('%s: starting payroll fits under capacity, and an Act-1 of plain wins pays payday (tight but recoverable)', (spec) => {
    let c = quickStart(spec, 7);
    expect(currentPayroll(c)).toBeLessThanOrEqual(payrollCapacityOf(c) * 1.2);
    c = accrueAct(c);
    for (const [i, kind] of (['standard', 'standard', 'boss'] as const).entries()) c = postBattleReward(c, `enc:A1:${i}`, kind, fakeResult(c));
    const p = payday(c, 5);
    expect(p.emergency).toBe(false);
    expect(p.company.ledger.balance).toBeGreaterThan(0);
  });
});

describe('ECO-01 / ECO-02 / ECO-06 / ECO-07 payroll accrual and payday', () => {
  it('dismissal before payday keeps accrued wages; severance is separate', () => {
    let c = withStaff(company(), ['SALES', 'IT']);
    const leaver = c.employees[1]!;
    for (let f = 1; f <= 4; f++) c = commitFloor(c, f);
    const owedBefore = unsettledTotal(c.payroll);
    const d = dismiss(c, leaver.id);
    expect(unsettledTotal(d.company.payroll)).toBe(owedBefore);
    c = commitFloor(d.company, 5);
    const p = payday(c, 5);
    expect(p.paid).toBe(owedBefore + unsettledTotal(c.payroll.filter((e) => e.floor === 5)));
  });

  it('disciplinary firing pays no severance; accrued wages remain owed', () => {
    let c = withStaff(company(), ['SALES', 'HR']);
    c = commitFloor(c, 1);
    const owed = unsettledTotal(c.payroll);
    c = { ...c, employees: c.employees.map((e, i) => (i === 0 ? { ...e, strikes: 3, traits: [] } : e)) };
    const before = c.ledger.balance;
    const d = applyBattleDiscipline(c, fakeResult(c, { [c.employees[0]!.id]: { knockedOut: true } }));
    expect(d.fired).toHaveLength(1);
    expect(d.company.ledger.balance).toBe(before);
    expect(unsettledTotal(d.company.payroll)).toBe(owed);
  });

  it('over capacity on floors 1–4 keeps those surcharges even if under on floor 5', () => {
    let c = withStaff({ ...company(), payrollCapacityBase: cents(20) }, ['SALES', 'SALES']);
    for (let f = 1; f <= 4; f++) c = commitFloor(c, f);
    const surch = c.payroll.reduce((s, e) => s + e.surcharge, 0);
    expect(surch).toBeGreaterThan(0);
    c = { ...c, payrollCapacityBase: cents(100_000) };
    c = commitFloor(c, 5);
    expect(c.payroll.filter((e) => e.floor === 5).every((e) => e.surcharge === 0)).toBe(true);
    expect(c.payroll.reduce((s, e) => s + e.surcharge, 0)).toBe(surch);
  });

  it('floor commit is idempotent; mid-floor hires start accruing next floor; optional encounters add nothing', () => {
    let c = withStaff(company(), ['SALES']);
    c = commitFloor(c, 1);
    const once = c.payroll.length;
    c = commitFloor(c, 1); // optional extra elite on the same floor
    expect(c.payroll).toHaveLength(once);
    const g = generateCandidate(c);
    c = (hire(g.company, g.candidate, { free: true }) as { company: typeof c }).company;
    expect(c.payroll.filter((e) => e.employeeId === g.candidate.id)).toHaveLength(0);
    c = commitFloor(c, 2);
    expect(c.payroll.filter((e) => e.employeeId === g.candidate.id)).toHaveLength(1);
  });

  it('a full act settles exactly the act salaries; second payday call is a no-op', () => {
    let c = withStaff(company(), ['SALES', 'SECURITY', 'IT']);
    const expected = c.employees.reduce((s, e) => s + payrollSalary(c, e), 0);
    c = accrueAct(c);
    const p = payday(c, 5);
    expect(p.paid).toBe(expected);
    const again = payday(p.company, 5);
    expect(again.company.ledger.balance).toBe(p.company.ledger.balance);
    expect(auditBalance(p.company.ledger)).toBe(p.company.ledger.balance);
  });

  it('promotion raises future accrual only', () => {
    let c = withStaff(company(), ['SALES']);
    c = commitFloor(c, 1);
    const first = c.payroll[0]!.salarySnapshot;
    c = { ...c, employees: [{ ...c.employees[0]!, rank: 'manager' }] };
    c = commitFloor(c, 2);
    expect(c.payroll[0]!.salarySnapshot).toBe(first);
    expect(c.payroll[1]!.salarySnapshot).toBeGreaterThan(first);
  });
});

describe('ECO-04 / ECO-08 / ECO-05 mandatory obligations and the financial emergency', () => {
  it('zero cash after an optional purchase is not bankruptcy', () => {
    let c = withStaff(company(1, 0), ['SALES']);
    expect(c.ledger.balance).toBe(0);
    expect(c.terminal).toBeNull();
    expect(canSpendOptional(c)).toBe(true);
  });

  it('treatment shortfall: reward posts first, then liquidation, optional spending blocked, bankruptcy if unresolved', () => {
    let c = withStaff(company(1, 0), ['SALES', 'HR']);
    c = postBattleReward(c, 'enc:F1', 'standard', fakeResult(c));
    const reward = c.ledger.balance;
    expect(reward).toBeGreaterThan(0);
    const bill = reward + cents(30);
    const owed = payMandatory(c, 'treatment', bill, 'treat:F1');
    expect(owed.paid).toBe(false);
    expect(inEmergency(owed.company)).toBe(true);
    c = openShop(owed.company, 'S1');
    expect(buy(c, 0)).toMatchObject({ ok: false, reason: 'financial_emergency' });
    const withGear = addGear(c, 'WPN-012', 'reward', null).company; // legendary: resale covers it
    const sold = emergencySell(withGear, withGear.gear[0]!.instanceId);
    expect(sold.ok).toBe(true);
    const res = resolveEmergency((sold as { company: typeof c }).company);
    expect(res.resolved).toBe(true);
    expect(res.company.terminal).toBeNull();
    // Without anything to sell, the same shortfall is insolvency.
    const broke = resolveEmergency(owed.company);
    expect(broke.bankrupt).toBe(true);
    expect(broke.company.terminal?.reason).toBe('bankrupt');
  });

  it('unpaid final payroll leaves the company insolvent rather than victorious', () => {
    let c = withStaff({ ...company(1, 0), floor: 50, act: 10 }, ['SALES', 'SALES', 'SALES']);
    for (let f = 46; f <= 50; f++) c = commitFloor(c, f);
    const p = payday(c, 50);
    expect(p.emergency).toBe(true);
    expect(resolveEmergency(p.company).bankrupt).toBe(true);
  });

  it('emergency aid is consumed in priority order and only as needed (POL-02)', () => {
    let c = withStaff(company(1, 0), ['SALES']);
    c = { ...c, policies: ['POL-013', 'POL-015'] };
    const r = payMandatory(c, 'payroll', cents(100), 'pay:test');
    expect(r.paid).toBe(true);
    expect(r.notes).toEqual(['Emergency Reserve', 'Too Big to Fail bailout']);
    expect(r.company.policyUses['POL-015:run']).toBe(1);
    const small = payMandatory({ ...c, ledger: postBattleReward(c, 'enc:x', 'boss', fakeResult(c)).ledger }, 'payroll', cents(20), 'pay:small');
    expect(small.notes).toEqual([]); // enough cash: no charges consumed
  });
});

describe('ECO-09 loans', () => {
  it('terms are explicit; repayment on time; default is immediate bankruptcy with no emergency extension', () => {
    let c = withStaff(company(1, 0), ['SALES']);
    const l = acceptLoan(c, 'EVT-043');
    expect(l.ok).toBe(true);
    c = (l as { company: typeof c }).company;
    const debt = c.debts[0]!;
    expect(debt.repayment).toBeGreaterThan(debt.principal);
    expect(acceptLoan(c, 'EVT-098').ok).toBe(false); // one active loan at a time
    const spent = { ...c, ledger: { ...c.ledger, balance: 0, entries: [], keys: new Set<string>() } };
    const p = payday({ ...spent, payroll: [] }, debt.dueFloor);
    expect(p.terminal).toBe(true);
    expect(p.company.terminal?.reason).toBe('loan_default');
    expect(inEmergency(p.company)).toBe(false);
    let solvent = withStaff(company(1, cents(1000)), ['SALES']);
    solvent = (acceptLoan(solvent, 'EVT-043') as { company: typeof c }).company;
    const ok = payday({ ...solvent, payroll: [] }, solvent.debts[0]!.dueFloor);
    expect(ok.terminal).toBe(false);
    expect(ok.company.debts[0]!.status).toBe('repaid');
    expect(ok.company.ledger.balance).toBe(cents(1000) + solvent.debts[0]!.principal - solvent.debts[0]!.repayment);
  });
});

describe('ECO-10 invalid hires and purchases change nothing', () => {
  it('agency hire without funds or capacity is rejected at confirmation, free of charge', () => {
    let c = withStaff(company(3, 0, 2), ['SALES']);
    c = openAgency(c, 'AG1');
    const cand = c.agency!.candidates[0]!;
    expect(hireFromAgency(c, cand.id)).toMatchObject({ ok: false, reason: 'insufficient_funds', company: c });
    const rich = { ...withStaff(company(3, 1_000_000, 2), ['SALES', 'IT']), agency: c.agency };
    expect(hireFromAgency(rich, cand.id)).toMatchObject({ ok: false, reason: 'workforce_cap' });
  });
  it('agency hire cost ≈ 2× base salary, reduced by hire-cost effects', () => {
    let c = withStaff(company(), ['SALES']);
    c = openAgency(c, 'AG2');
    const cand = c.agency!.candidates[0]!;
    const base = agencyHireCost(c, cand);
    const cheap = agencyHireCost({ ...c, management: 'SPEC-ENTREPRENEUR' }, cand);
    expect(base).toBeGreaterThan(cand.baseSalary);
    expect(cheap).toBeLessThanOrEqual(base);
  });
});

describe('ECO-03 / ECO-11 no arbitrage, no runaway passive income', () => {
  it('max discounts never make buy-then-sell profitable', () => {
    let c = withStaff(company(5, 1_000_000), ['SALES']);
    c = { ...c, policies: ['POL-026', 'POL-028'], skills: ['SKL-CAPITALIST-1', 'SKL-CAPITALIST-2'] };
    c = openShop(c, 'S1');
    for (const o of c.shop!.offers.filter((x) => x.kind === 'gear')) {
      const before = c.ledger.balance;
      const b = buy(c, o.slot);
      if (!b.ok) continue;
      const inst = b.company.gear.find((g) => g.defId === o.id)!;
      const s = sell(b.company, inst.instanceId);
      expect(s.company.ledger.balance).toBeLessThanOrEqual(before);
    }
  });
  it('passive income comes only from explicit effects, diminishes and is capped per floor', () => {
    const c = withStaff(company(1, 1_000_000), ['SALES']);
    expect(passiveIncome(c)).toBe(0);
    const rich = { ...c, assets: ['AST-084', 'AST-092', 'AST-099'], skills: ['SKL-CAPITALIST-5'] };
    expect(passiveIncome(rich)).toBeGreaterThan(0);
    expect(passiveIncome(rich)).toBeLessThanOrEqual(cents(10) * rich.act);
    expect(diminish(10000)).toBe(5000);
    expect(diminish(5000)).toBeLessThan(5000);
  });
  it('prices never go below the rounding step or negative', () => {
    let c = withStaff(company(), ['SALES']);
    c = { ...c, policies: ['POL-026'], skills: ['SKL-CAPITALIST-2'], assets: [...ASSETS.values()].filter((a) => a.effects.some((e) => e.kind === 'meta' && e.key === 'shopPriceBp' && e.value < 0)).map((a) => a.id) };
    c = openShop(c, 'S2');
    for (const o of c.shop!.offers) if (o.kind !== 'none') expect(o.price).toBeGreaterThanOrEqual(500);
    expect(rerollCost(c)).toBeGreaterThan(0);
  });
});

describe('ECO-12 forecast vs ledger', () => {
  it('accrued and projected are separate; settlement equals accrued exactly', () => {
    let c = withStaff(company(), ['SALES', 'HR']);
    c = commitFloor(c, 1);
    c = commitFloor(c, 2);
    const f = forecast(c);
    expect(f.accrued).toBe(unsettledTotal(c.payroll));
    expect(f.projected).toBeGreaterThan(0);
    for (let fl = 3; fl <= 5; fl++) c = commitFloor(c, fl);
    const total = forecast(c).accrued;
    expect(f.accrued + f.projected).toBe(total);
    expect(payday(c, 5).paid).toBe(total);
  });
});

describe('GEN-03 shops', () => {
  it('six persisted offers; reopening the same shop draws nothing; rerolls escalate; no locking', () => {
    let c = withStaff(company(9), ['SALES']);
    c = openShop(c, 'F2-shop');
    expect(c.shop!.offers).toHaveLength(6);
    expect(openShop(c, 'F2-shop')).toBe(c);
    const r1 = rerollCost(c);
    const a = reroll(c);
    expect(a.ok).toBe(true);
    const c2 = (a as { company: typeof c }).company;
    expect(rerollCost(c2)).toBeGreaterThan(r1);
    expect(c2.shop!.offers.map((o) => o.id)).not.toEqual(c.shop!.offers.map((o) => o.id));
  });
  it('owned items never appear; an exhausted pool yields no-stock slots, never duplicates', () => {
    let c = withStaff(company(), ['SALES']);
    c = { ...c, assets: [...ASSETS.keys()] };
    c = openShop(c, 'S-full');
    const assetSlots = c.shop!.offers.filter((o) => o.section === 'assets');
    expect(assetSlots.every((o) => o.kind === 'none')).toBe(true);
    expect(buy(c, assetSlots[0]!.slot)).toMatchObject({ ok: false, reason: 'no_stock' });
  });
  it('a purchase is atomic and records the price paid', () => {
    let c = withStaff(company(4, 1_000_000), ['SALES']);
    c = openShop(c, 'S3');
    const slot = c.shop!.offers.find((o) => o.kind === 'gear')!;
    const b = buy(c, slot.slot);
    expect(b.ok).toBe(true);
    const bought = (b as { company: typeof c }).company;
    expect(bought.gear.find((g) => g.defId === slot.id)!.paidCost).toBe(slot.price);
    expect(buy(bought, slot.slot)).toMatchObject({ ok: false, reason: 'sold_out' });
  });
});

describe('ITM-06 / POL-01 / POL-04 assets and policies', () => {
  it('duplicate asset rewards reroll into an unowned asset; exhausted pool pays cash', () => {
    let c = withStaff(company(), ['SALES']);
    c = grantAsset(c, 'AST-001').company;
    const dup = grantAsset(c, 'AST-001');
    expect(dup.granted).not.toBe('AST-001');
    expect(dup.company.assets).toHaveLength(2);
    const full = grantAsset({ ...c, assets: [...ASSETS.keys()] }, 'AST-001');
    expect(full.granted).toBeNull();
    expect(full.cash).toBeGreaterThan(0);
  });
  it('incompatible policy rewards are excluded; exhaustion pays cash', () => {
    let c = withStaff(company(), ['SALES']);
    c = grantPolicy(c, 'POL-041').company;
    const g = grantPolicy(c, 'POL-042'); // conflicts with Team Building
    expect(g.granted).not.toBe('POL-042');
    expect(g.company.policies).not.toContain('POL-042');
    const all = [...POLICIES.values()].filter((p) => !p.primaryHealthPlan).map((p) => p.id);
    const ex = grantPolicy({ ...c, policies: all }, 'POL-006');
    expect(ex.granted).toBeNull();
    expect(ex.cash).toBeGreaterThan(0);
  });
  it('only an authorized replacement changes the primary plan, atomically, keeping one primary', () => {
    let c = withStaff(company(), ['SALES']);
    const r = replacePrimaryPlan(c, 'POL-002');
    expect(r.ok).toBe(true);
    expect(r.company.healthPlan).toBe('POL-002');
    const r2 = replacePrimaryPlan(r.company, 'POL-005');
    expect(r2.company.policies.filter((p) => POLICIES.get(p)!.primaryHealthPlan)).toEqual(['POL-005']);
    expect(grantPolicy(c, 'POL-001').granted).not.toBe('POL-001'); // primaries never come as ordinary rewards
  });
  it('the policy vendor only offers compatible, unowned, non-primary policies', () => {
    let c = withStaff(company(), ['SALES']);
    c = { ...c, policies: ['POL-041'] };
    c = openPolicyVendor(c, 'PV1');
    for (const o of c.shop!.offers) if (o.id) expect(['POL-041', 'POL-042', 'POL-001', 'POL-002', 'POL-005']).not.toContain(o.id);
  });
});

describe('MGT-01 / MGT-02 / MGT-03 management points and skills', () => {
  it('50 cleared floors with 10 bosses earn exactly 70 MP; replays award nothing extra', () => {
    let c = withStaff(company(), ['SALES']);
    for (let f = 1; f <= 50; f++) {
      c = completeFloor(c, f, f % 5 === 0);
      c = completeFloor(c, f, f % 5 === 0); // reload / double-claim
      if (f === 49) expect(c.mp.earned).toBe(67);
    }
    expect(c.mp.earned).toBe(70);
  });
  it('all branches open to every start; prerequisites enforced; no refunds; passive persists', () => {
    let c = { ...withStaff(company(), ['SALES']), management: 'SPEC-CAPITALIST', mp: { earned: 70, spent: 0, awarded: [] as string[] } };
    expect(canBuySkill(c, 'SKL-INNOVATOR-2').ok).toBe(false); // needs foundation
    c = buySkill(c, 'SKL-INNOVATOR-1').company;
    c = buySkill(c, 'SKL-INNOVATOR-2').company;
    expect(canBuySkill(c, 'SKL-INNOVATOR-6').reason).toMatch(/requires SKL-INNOVATOR-3/);
    expect(canBuySkill(c, 'SKL-INNOVATOR-8').reason).toMatch(/requires/);
    expect(buySkill(c, 'SKL-INNOVATOR-1').reason).toBe('owned');
    expect(mpAvailable(c)).toBe(70 - 2 - 4);
    expect(battleReward(c, 'standard')).toBeGreaterThan(battleReward({ ...c, management: 'SPEC-INNOVATOR' }, 'standard'));
  });
  it('a full branch costs 44; 70 MP buys one branch with 26 left for others (no guaranteed full trees)', () => {
    for (const b of ['BRANCH-ENTREPRENEUR', 'BRANCH-CAPITALIST', 'BRANCH-INNOVATOR']) expect(branchCost(b)).toBe(44);
    const all = [...SKILLS.values()].reduce((s, x) => s + x.cost, 0);
    expect(all).toBe(264);
  });
  it('excess MP simply banks once every tree is complete', () => {
    const c = { ...withStaff(company(), ['SALES']), skills: [...SKILLS.keys()], mp: { earned: 300, spent: 264, awarded: [] as string[] } };
    expect(mpAvailable(c)).toBe(36);
    for (const s of SKILLS.keys()) expect(canBuySkill(c, s).ok).toBe(false);
  });
});

describe('company-wide effects reach combat', () => {
  it('assets apply to every employee; cash-derived combat bonuses share one cap', () => {
    let c = withStaff(company(1, 10_000_000), ['SALES', 'IT']);
    c = { ...c, assets: ['AST-020'] }; // Gold-Plated Stationery: +power
    const team = buildBattleTeam(c);
    for (const u of team) expect(u.modifiers.some((m) => m.source.startsWith('AST-020') && m.stat === 'power')).toBe(true);
    c = { ...c, employees: c.employees.map((e) => ({ ...e, traits: ['SIG-022'] })), assets: ['AST-096'], skills: [], policies: [] };
    const capped = buildBattleTeam(c)[0]!.modifiers.filter((m) => m.source.endsWith(':snap:cash')).reduce((s, m) => s + m.value, 0);
    expect(capped).toBeLessThanOrEqual(3000);
  });
  it('policy combat hooks flow into the battle setup', () => {
    const c = { ...withStaff(company(), ['SALES']), policies: ['POL-031', 'POL-038'] };
    const side = buildPlayerSide(c);
    expect(side.playerSharedKoPrevention).toBe(1);
    expect(side.playerSharedReviveBp).toBe(2000);
  });
  it('treatment liability scales with act and company modifiers', () => {
    const c = withStaff(company(), ['SALES']);
    expect(treatmentLiability({ ...c, act: 5 }, cents(10))).toBeGreaterThan(treatmentLiability(c, cents(10)));
    expect(treatmentLiability({ ...c, policies: [], assets: ['AST-090'] }, cents(10))).toBeLessThan(treatmentLiability(c, cents(10)));
  });
  it('salary follows rank; company salary modifiers apply to payroll, not to personal salary', () => {
    const c = withStaff(company(), ['SALES']);
    const e = c.employees[0]!;
    const withPolicy = { ...c, policies: ['POL-012'] };
    expect(payrollSalary(withPolicy, e)).toBeLessThan(payrollSalary(c, e));
    expect(salaryOf(e)).toBe(salaryOf(withPolicy.employees[0]!));
  });
});
