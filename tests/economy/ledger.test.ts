import fc from 'fast-check';
import { auditBalance, createLedger, deserializeLedger, post, serializeLedger } from '../../src/sim/economy/ledger';

describe('ledger', () => {
  it('rejects an overdraft with no state change (ECO-04, ECO-10)', () => {
    let l = createLedger();
    const r1 = post(l, { txKey: 'start', kind: 'start_funds', amount: 500, floor: 0 });
    expect(r1.ok).toBe(true);
    l = r1.ledger;
    const r2 = post(l, { txKey: 'buy', kind: 'purchase', amount: -600, floor: 1 });
    expect(r2.ok).toBe(false);
    expect(r2.ledger).toBe(l);
    expect(l.balance).toBe(500);
  });

  it('allows spending to exactly zero; zero funds is not a failure (ECO-04)', () => {
    let l = post(createLedger(), { txKey: 's', kind: 'start_funds', amount: 300, floor: 0 }).ledger;
    const r = post(l, { txKey: 'b', kind: 'purchase', amount: -300, floor: 1 });
    expect(r.ok).toBe(true);
    l = r.ledger;
    expect(l.balance).toBe(0);
  });

  it('is idempotent per transaction key — no duplicate payouts on reload (SAV-01, META-01)', () => {
    let l = createLedger();
    l = post(l, { txKey: 'enc:F3:reward', kind: 'battle_reward', amount: 1200, floor: 3 }).ledger;
    const again = post(l, { txKey: 'enc:F3:reward', kind: 'battle_reward', amount: 1200, floor: 3 });
    expect(again.ok && again.duplicate).toBe(true);
    expect(again.ledger.balance).toBe(1200);
    expect(again.ledger.entries).toHaveLength(1);
  });

  it('conservation: balance always equals the sum of entries, never negative (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -5000, max: 5000 }), { maxLength: 200 }), (amounts) => {
        let l = createLedger();
        amounts.forEach((a, i) => {
          l = post(l, { txKey: `t${i}`, kind: 'other', amount: a, floor: 1 }).ledger;
        });
        return auditBalance(l) === l.balance && l.balance >= 0 && l.entries.every((e) => e.balanceAfter >= 0);
      }),
    );
  });

  it('round-trips through save JSON and detects tampering (SAV-04)', () => {
    let l = createLedger();
    l = post(l, { txKey: 'a', kind: 'start_funds', amount: 1000, floor: 0 }).ledger;
    l = post(l, { txKey: 'b', kind: 'hire', amount: -400, floor: 1 }).ledger;
    const raw = JSON.parse(JSON.stringify(serializeLedger(l)));
    expect(deserializeLedger(raw).balance).toBe(600);
    raw.balance = 99999;
    expect(() => deserializeLedger(raw)).toThrow(/balance/);
  });
});
