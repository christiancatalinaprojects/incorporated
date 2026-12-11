import fc from 'fast-check';
import { BP, divRound, mitigationBp, scaledIntervalMs, toBp, applyBp } from '../../src/sim/core/fixed';

describe('fixed-point math', () => {
  it('divRound rounds half up consistently', () => {
    expect(divRound(5, 2)).toBe(3);
    expect(divRound(4, 2)).toBe(2);
    expect(divRound(-5, 2)).toBe(-2);
    expect(divRound(7, 3)).toBe(2);
  });

  it('toBp converts config decimals exactly', () => {
    expect(toBp(0.1)).toBe(1000);
    expect(toBp(0.25)).toBe(2500);
    expect(toBp(1.25)).toBe(12500);
  });

  it('additive percent example from BALANCE_GUIDELINES: +50% +50% = +100%, not +125%', () => {
    const base = 1000;
    const additive = toBp(0.5) + toBp(0.5);
    expect(applyBp(base, BP + additive)).toBe(2000);
  });

  it('mitigation is diminishing, never negative, never above the cap (COM-06)', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e6, max: 1e9 }), (def) => {
        const m = mitigationBp(def, 100_000, 9000);
        return m >= 0 && m <= 9000 && Number.isInteger(m);
      }),
    );
    // K = defense gives 50%.
    expect(mitigationBp(100_000, 100_000, 9000)).toBe(5000);
  });

  it('attack interval is finite, positive and respects the minimum for any bonus (COM-06)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10_000 }),
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        (baseMs, bonusBp) => {
          const ms = scaledIntervalMs(baseMs, bonusBp, 150);
          return Number.isInteger(ms) && ms >= 150 && ms <= Math.max(150, baseMs * 10);
        },
      ),
    );
    expect(scaledIntervalMs(1000, 10000, 150)).toBe(500); // +100% speed halves interval
  });
});
