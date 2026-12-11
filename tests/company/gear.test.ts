import fc from 'fast-check';
import { auditBalance } from '../../src/sim/economy/ledger';
import { GEAR, PROGRESSION } from '../../src/sim/company/content';
import { auditOwnership, findEmployee, gearById } from '../../src/sim/company/company';
import { addGear, duplicateCompensation, equip, feeFor, previewEquip, resaleValue, sell, unequip, upgrade } from '../../src/sim/company/gear';
import { dismiss } from '../../src/sim/company/discipline';
import { company, give, withStaff } from './helpers';

describe('ITM-01 ownership invariants under random operation sequences (property)', () => {
  const defs = ['WPN-001', 'WPN-010', 'WPN-032', 'OUT-001', 'OUT-024', 'ACC-001', 'ACC-009', 'MYTH-SHARKSKIN-SUIT'];
  it('every item has exactly one location; one owned copy per definition; ledger conserved', () => {
    const op = fc.record({ kind: fc.integer({ min: 0, max: 5 }), a: fc.nat(20), b: fc.nat(20) });
    fc.assert(
      fc.property(fc.array(op, { maxLength: 60 }), (ops) => {
        let c = withStaff(company(5, 5_000), ['SALES', 'SECURITY', 'IT']);
        for (const o of ops) {
          const inst = c.gear[o.a % Math.max(1, c.gear.length)];
          const emp = c.employees[o.b % c.employees.length]!;
          switch (o.kind) {
            case 0: c = addGear(c, defs[o.a % defs.length]!, 'p', o.b * 100).company; break;
            case 1: if (inst) c = equip(c, inst.instanceId, emp.id).company; break;
            case 2: if (inst) c = unequip(c, inst.instanceId).company; break;
            case 3: if (inst) c = upgrade(c, inst.instanceId, 'maintenance').company; break;
            case 4: if (inst) c = sell(c, inst.instanceId).company; break;
            case 5: if (c.employees.length > 1) c = dismiss(c, emp.id).company; break;
          }
        }
        return auditOwnership(c).length === 0 && auditBalance(c.ledger) === c.ledger.balance && c.ledger.balance >= 0;
      }),
      { numRuns: 200 },
    );
  });

  it('an upgraded copy still counts as the same definition', () => {
    let c = withStaff(company(), ['SALES']);
    const { company: c2, instanceId } = give(c, 'WPN-001');
    c = upgrade(c2, instanceId, 'maintenance').company;
    expect(addGear(c, 'WPN-001', 'reward', null)).toMatchObject({ ok: false, reason: 'already_owned' });
  });
});

describe('ITM-02 atomic transfers and fees', () => {
  it('failed equip for lack of funds changes nothing', () => {
    let c = withStaff(company(1, 0), ['SALES']);
    const a = addGear(c, 'WPN-012', 'reward', null);
    c = a.company;
    const r = equip(c, a.instanceId!, c.employees[0]!.id);
    expect(r.ok).toBe(false);
    expect(r.company).toBe(c);
  });
  it('direct transfer between employees charges exactly one fee', () => {
    let c = withStaff(company(), ['SALES', 'IT']);
    const [a, b] = c.employees;
    const g = give(c, 'WPN-010', a!.id);
    c = g.company;
    const before = c.ledger.balance;
    const r = equip(c, g.instanceId, b!.id);
    expect(r.ok).toBe(true);
    expect(before - r.company.ledger.balance).toBe(feeFor('WPN-010', b));
    expect(findEmployee(r.company, a!.id)!.slots.weapon).toBeNull();
    expect(findEmployee(r.company, b!.id)!.slots.weapon).toBe(g.instanceId);
  });
  it('displacement returns the old item to inventory with a combined disclosed fee', () => {
    let c = withStaff(company(), ['SALES']);
    const e = c.employees[0]!;
    const old = give(c, 'WPN-001', e.id);
    c = old.company;
    const neu = give(c, 'WPN-010');
    c = neu.company;
    const preview = previewEquip(c, neu.instanceId, e.id);
    expect(preview.displaced).toBe(old.instanceId);
    expect(preview.fee).toBe(feeFor('WPN-010', e) + feeFor('WPN-001', e));
    const r = equip(c, neu.instanceId, e.id);
    expect(gearById(r.company, old.instanceId)!.location).toEqual({ kind: 'inventory' });
    expect(auditOwnership(r.company)).toEqual([]);
  });
  it('wrong slot type is impossible: an outfit always goes to the outfit slot', () => {
    let c = withStaff(company(), ['HR']);
    const g = give(c, 'OUT-012', c.employees[0]!.id);
    expect(findEmployee(g.company, c.employees[0]!.id)!.slots.outfit).toBe(g.instanceId);
  });
});

describe('ITM-03 upgrades', () => {
  it('maintenance vendor only; weapons/outfits max +3; accessories never', () => {
    let c = withStaff(company(), ['SALES']);
    const w = give(c, 'WPN-001');
    c = w.company;
    expect(upgrade(c, w.instanceId, 'shop').ok).toBe(false);
    for (let i = 0; i < 3; i++) c = upgrade(c, w.instanceId, 'maintenance').company;
    expect(gearById(c, w.instanceId)!.upgrade).toBe(3);
    expect(upgrade(c, w.instanceId, 'maintenance')).toMatchObject({ ok: false, reason: 'max_upgrade' });
    const acc = give(c, 'ACC-001');
    expect(upgrade(acc.company, acc.instanceId, 'maintenance')).toMatchObject({ ok: false, reason: 'accessories_not_upgradeable' });
  });
  it('upgrade costs escalate .3/.5/.8 of base value', () => {
    let c = withStaff(company(), ['SALES']);
    const w = give(c, 'WPN-005'); // rare
    c = w.company;
    const base = GEAR.get('WPN-005')!.baseValue;
    const costs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = upgrade(c, w.instanceId, 'maintenance');
      costs.push(r.ok ? r.fee : -1);
      c = r.company;
    }
    expect(costs).toEqual(PROGRESSION.gear.upgradeCostBp.map((bp) => Math.round((base * bp) / 10000)));
  });
});

describe('ITM-04 / ITM-05 / ECO-03 removal returns, duplicates, resale', () => {
  it('sold definitions may be acquired again', () => {
    let c = withStaff(company(), ['SALES']);
    const g = give(c, 'WPN-001');
    c = sell(g.company, g.instanceId).company;
    expect(addGear(c, 'WPN-001', 'drop', null).ok).toBe(true);
  });
  it('duplicate reward converts to compensation by rarity', () => {
    expect(duplicateCompensation('WPN-001')).toBe(PROGRESSION.gear.duplicateCompensationMajor.common * 100);
    expect(duplicateCompensation('WPN-012')).toBe(PROGRESSION.gear.duplicateCompensationMajor.legendary * 100);
  });
  it('no resale arbitrage: resale capped by price paid; upgrades add no resale value', () => {
    let c = withStaff(company(), ['SALES']);
    const cheap = addGear(c, 'WPN-012', 'shop', 500); // bought at a deep discount
    c = cheap.company;
    expect(resaleValue(gearById(c, cheap.instanceId!)!)).toBe(500);
    c = upgrade(c, cheap.instanceId!, 'maintenance').company;
    expect(resaleValue(gearById(c, cheap.instanceId!)!)).toBe(500);
    const reward = addGear(c, 'WPN-001', 'reward', null);
    expect(resaleValue(gearById(reward.company, reward.instanceId!)!)).toBe(Math.round(GEAR.get('WPN-001')!.baseValue / 2));
  });
  it('selling an equipped item unequips it in the same transaction with a disclosed net', () => {
    let c = withStaff(company(), ['SALES']);
    const e = c.employees[0]!;
    const g = give(c, 'WPN-001', e.id);
    c = g.company;
    const before = c.ledger.balance;
    const r = sell(c, g.instanceId);
    expect(r.ok).toBe(true);
    expect(findEmployee(r.company, e.id)!.slots.weapon).toBeNull();
    expect(r.company.ledger.balance - before).toBe(resaleValue(gearById(c, g.instanceId)!) - feeFor('WPN-001', e));
  });
});
