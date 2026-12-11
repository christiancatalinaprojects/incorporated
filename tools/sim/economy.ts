/**
 * Economy cash-flow simulation (BALANCE_GUIDELINES simulation program §2, early form).
 *   npx tsx tools/sim/economy.ts [seeds=40]
 *
 * Runs every management start through 50 floors with three player policies. Combat is
 * ABSTRACTED (every fight is won; each employee is knocked out with a fixed chance)
 * because real enemy scaling arrives in M5 — this isolates money flow: rewards, payroll,
 * surcharges, treatment, shops, hiring, promotions and paydays.
 * Writes reports/economy-sim.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Rng } from '../../src/sim/core/rng';
import type { BattleResult } from '../../src/sim/combat/types';
import { findEmployee, workforceCapOf, type Company } from '../../src/sim/company/company';
import { commitFloor, completeFloor, currentPayroll, forecast, payMandatory, payday, payrollCapacityOf, postBattleReward, resolveEmergency, treatmentLiability, emergencySell } from '../../src/sim/company/finance';
import { equip, upgrade } from '../../src/sim/company/gear';
import { canPromote, promote, resolveLevelOffer } from '../../src/sim/company/progression';
import { afterVictory } from '../../src/sim/company/recruit';
import { agencyHireCost, buy, hireFromAgency, openAgency, openShop } from '../../src/sim/company/shop';
import { MANAGEMENT_SPECS, quickStart } from '../../src/sim/company/start';

type Policy = 'conservative' | 'expansion' | 'upgrade' | 'overspend';
const N = Number(process.argv[2] ?? 40);
const KO_CHANCE_BP = Number(process.argv[3] ?? 1500);

function fakeBattle(c: Company, rng: Rng): BattleResult {
  return {
    outcome: 'victory', reason: 'enemies_defeated', timeMs: 30000, ticks: 3000, entitlements: [], traceHash: '', rngDraws: 0, eventCount: 0,
    units: c.employees.map((e) => {
      const ko = rng.chanceBp(KO_CHANCE_BP);
      return {
        id: e.id, name: e.name, side: 'player' as const, department: e.department, startHp: 600, endHp: ko ? 0 : 100 + rng.int(400), maxHp: 600,
        knockedOut: ko, koCount: ko ? 1 : 0, revived: false, damageDealt: rng.int(800), damageTaken: rng.int(600), healingDone: 0, prevented: 0,
        disruptionMs: 0, statusesApplied: 0, abilityUses: 0, kills: 0, contribution: rng.int(1000),
      };
    }),
  };
}

function runOnce(spec: string, seed: number, policy: Policy) {
  let c = quickStart(spec, seed);
  const rng = Rng.fromSeed(seed, 'econ-sim');
  const cashByAct: number[] = [];
  let emergencies = 0;
  let maxUtil = 0;
  let outcome: 'won' | 'bankrupt' | 'staff_lost' = 'won';
  const fight = (floor: number, kind: 'standard' | 'boss') => {
    const res = fakeBattle(c, rng);
    c = postBattleReward(c, `enc:F${floor}`, kind, res);
    const post = afterVictory(c, res, kind);
    c = post.company;
    if (post.terminal) return false;
    const bill = treatmentLiability(c, post.treatmentCost);
    const pay = payMandatory(c, 'treatment', bill, `treat:F${floor}`);
    c = pay.company;
    if (!pay.paid) return settleEmergency();
    for (const e of c.employees) while (findEmployee(c, e.id)!.pendingLevelOffers.length) {
      const o = findEmployee(c, e.id)!.pendingLevelOffers[0]!;
      c = resolveLevelOffer(c, e.id, o.offerId, 0).company;
    }
    return true;
  };
  const settleEmergency = (): boolean => {
    emergencies++;
    for (;;) {
      const r = resolveEmergency(c);
      c = r.company;
      if (r.resolved) return true;
      if (r.bankrupt) return false;
      const s = emergencySell(c, c.gear[c.gear.length - 1]!.instanceId);
      if (!s.ok) {
        c = resolveEmergency(c, { giveUp: true }).company;
        return false;
      }
      c = s.company;
    }
  };
  // Act layout like the M4 generator: floor 1 is a fight, the shop lands on floor 2, 3 or 4, boss on 5.
  const shopSlotByAct = Array.from({ length: 10 }, () => 1 + rng.int(3));
  for (let floor = 1; floor <= 50; floor++) {
    c = commitFloor(c, floor);
    maxUtil = Math.max(maxUtil, forecast(c).utilizationBp);
    const slot = (floor - 1) % 5;
    const shopSlot = shopSlotByAct[Math.floor((floor - 1) / 5)]!;
    let ok = true;
    if (slot !== 4 && slot !== shopSlot) ok = fight(floor, 'standard');
    else if (slot === shopSlot) {
      // Shop + agency floor. Spend only what keeps the projected payday covered (per policy).
      const reserve = policy === 'overspend' ? 0 : forecast(c).accrued + forecast(c).projected + (policy === 'conservative' ? 10_000 : 0);
      c = openShop(c, `shop:F${floor}`);
      const order = c.shop!.offers.filter((o) => o.kind !== 'none').sort((a, b) => a.price - b.price);
      for (const o of order) {
        if (c.ledger.balance - o.price < reserve) continue;
        const b = buy(c, o.slot);
        if (!b.ok) continue;
        c = b.company;
        if (o.kind === 'gear') {
          const inst = c.gear.find((g) => g.defId === o.id)!;
          const target = c.employees.find((e) => Object.values(e.slots).filter(Boolean).length < 3);
          if (target) {
            const q = equip(c, inst.instanceId, target.id);
            if (q.ok && c.ledger.balance - q.fee >= reserve) c = q.company;
          }
        }
        if (policy === 'conservative') break;
      }
      if ((policy === 'expansion' || policy === 'overspend') && c.employees.length < workforceCapOf(c)) {
        c = openAgency(c, `agency:F${floor}`);
        const cand = c.agency!.candidates[0]!;
        if (c.ledger.balance - agencyHireCost(c, cand) >= reserve) {
          const h = hireFromAgency(c, cand.id);
          if (h.ok) c = h.company;
        }
      }
      if (policy === 'upgrade' || policy === 'overspend') {
        for (const g of c.gear) {
          const u = upgrade(c, g.instanceId, 'maintenance');
          if (u.ok && u.company.ledger.balance >= reserve) c = u.company;
        }
      }
    } else {
      ok = fight(floor, 'boss');
      if (ok) {
        const p = payday(c, floor);
        c = p.company;
        if (p.emergency) ok = settleEmergency();
        for (const e of c.employees) while (canPromote(findEmployee(c, e.id)!) && c.ledger.balance > currentPayroll(c)) c = promote(c, e.id).company;
        cashByAct.push(Math.floor(c.ledger.balance / 100));
      }
    }
    if (!ok || c.terminal) {
      outcome = c.employees.length === 0 ? 'staff_lost' : 'bankrupt';
      break;
    }
    c = completeFloor(c, floor, slot === 4);
  }
  const fired = c.alumni.filter((a) => a.status === 'fired').length;
  return { outcome, fired, cashByAct, emergencies, maxUtilPct: Math.round(maxUtil / 100), finalStaff: c.employees.length, capacity: Math.floor(payrollCapacityOf(c) / 100) };
}

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((xs.length * p) / 100))] ?? 0;
const rows: unknown[] = [];
console.log(`KO chance per employee per fight: ${KO_CHANCE_BP / 100}%`);
console.log(`start                  policy        bankrupt% staffLost% fired/run  cash@A1  cash@A5  cash@A10  staff  maxUtil%`);
for (const spec of MANAGEMENT_SPECS) {
  for (const policy of ['conservative', 'expansion', 'upgrade', 'overspend'] as Policy[]) {
    const runs = Array.from({ length: N }, (_, i) => runOnce(spec, 1000 + i, policy));
    const emergRuns = runs.filter((r) => r.emergencies > 0).length;
    const bankrupt = runs.filter((r) => r.outcome === 'bankrupt').length;
    const at = (a: number) => runs.filter((r) => r.cashByAct.length > a).map((r) => r.cashByAct[a]!);
    const lost = runs.filter((r) => r.outcome === 'staff_lost').length;
    const row = {
      spec, policy, n: N, bankruptPct: (100 * bankrupt) / N, staffLostPct: (100 * lost) / N, firedPerRun: runs.reduce((s, r) => s + r.fired, 0) / N, emergenciesPerRun: runs.reduce((s, r) => s + r.emergencies, 0) / N,
      cashAct1: pct(at(0), 50), cashAct5: pct(at(4), 50), cashAct10p50: pct(at(9), 50), cashAct10p90: pct(at(9), 90),
      staff: pct(runs.map((r) => r.finalStaff), 50), maxUtil: pct(runs.map((r) => r.maxUtilPct), 50), runsWithEmergencyPct: (100 * emergRuns) / N,
    };
    rows.push(row);
    console.log(`${spec.replace('SPEC-', '').padEnd(22)} ${policy.padEnd(13)} ${row.bankruptPct.toFixed(0).padStart(8)} ${row.staffLostPct.toFixed(0).padStart(10)} ${row.firedPerRun.toFixed(1).padStart(9)} ${String(row.cashAct1).padStart(8)} ${String(row.cashAct5).padStart(8)} ${String(row.cashAct10p50).padStart(9)} ${String(row.staff).padStart(6)} ${String(row.maxUtil).padStart(9)}`);
  }
}
mkdirSync('reports', { recursive: true });
writeFileSync(`reports/economy-sim-ko${KO_CHANCE_BP}.json`, JSON.stringify({ seeds: N, koChanceBp: KO_CHANCE_BP, rows }, null, 2));
