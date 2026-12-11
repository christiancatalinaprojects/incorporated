import fc from 'fast-check';
import {
  accrueFloor,
  actShare,
  settleEntries,
  surchargeRate,
  unsettledTotal,
  utilizationBp,
  type SurchargeBand,
} from '../../src/sim/economy/payroll';

// Starting hypothesis from BALANCE_CONFIG.json (TUNABLE).
const BANDS: SurchargeBand[] = [
  { upperBp: 10000, rateBp: 0 },
  { upperBp: 12000, rateBp: 1000 },
  { upperBp: 15000, rateBp: 2500 },
  { upperBp: null, rateBp: 5000 },
];

describe('payroll accrual', () => {
  it('five floor shares sum exactly to the act salary for any amount (ECO-07, property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000 }), (salary) => {
        let sum = 0;
        for (let k = 0; k < 5; k++) sum += actShare(salary, k);
        return sum === salary;
      }),
    );
    // A salary not divisible by five, e.g. $10.03:
    expect([0, 1, 2, 3, 4].map((k) => actShare(1003, k))).toEqual([200, 201, 200, 201, 201]);
  });

  it('surcharge bands are inclusive at the upper bound', () => {
    expect(surchargeRate(10000, BANDS)).toBe(0);
    expect(surchargeRate(10001, BANDS)).toBe(1000);
    expect(surchargeRate(12000, BANDS)).toBe(1000);
    expect(surchargeRate(15001, BANDS)).toBe(5000);
    expect(surchargeRate(utilizationBp(100, 0), BANDS)).toBe(5000);
  });

  it('accrued entries are kept after the employee leaves (ECO-01)', () => {
    const roster = [
      { employeeId: 'E1', salary: 1000 },
      { employeeId: 'E2', salary: 500 },
    ];
    const entries = [1, 2, 3, 4].flatMap((f) => accrueFloor(f, roster, 2000, BANDS));
    // E2 fired before floor 5: floor 5 accrues only E1, earlier E2 entries remain owed.
    entries.push(...accrueFloor(5, [roster[0]!], 2000, BANDS));
    expect(unsettledTotal(entries)).toBe(1000 + 4 * 100);
  });

  it('over-cap surcharges are kept even if the company drops under cap later (ECO-02)', () => {
    const big = [{ employeeId: 'E1', salary: 1500 }];
    const entries = [1, 2, 3, 4].flatMap((f) => accrueFloor(f, big, 1000, BANDS)); // 150% → 25%
    entries.push(...accrueFloor(5, [{ employeeId: 'E1', salary: 900 }], 1000, BANDS)); // under cap
    const surcharge = entries.reduce((s, e) => s + e.surcharge, 0);
    expect(surcharge).toBe([0, 1, 2, 3].reduce((s, k) => s + actShare(375, k), 0));
  });

  it('settles exactly once (ECO-07)', () => {
    const e = accrueFloor(1, [{ employeeId: 'E1', salary: 777 }], 1000, BANDS);
    const paid = settleEntries(e, 'payday:A1');
    expect(unsettledTotal(paid)).toBe(0);
    expect(settleEntries(paid, 'payday:A1-again')[0]!.settledTx).toBe('payday:A1');
  });

  it('output order does not depend on roster order', () => {
    const a = accrueFloor(2, [{ employeeId: 'B', salary: 5 }, { employeeId: 'A', salary: 9 }], 100, BANDS);
    const b = accrueFloor(2, [{ employeeId: 'A', salary: 9 }, { employeeId: 'B', salary: 5 }], 100, BANDS);
    expect(a).toEqual(b);
  });
});
