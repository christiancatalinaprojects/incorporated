import fc from 'fast-check';
import { Rng, createRngBank, deriveStreamState, hashString, withStream, RNG_STREAMS } from '../../src/sim/core/rng';

describe('Rng (sfc32) — determinism fixtures', () => {
  it('produces a fixed sequence for a fixed seed/stream (golden fixture)', () => {
    const rng = Rng.fromSeed(12345, 'combat');
    const seq = Array.from({ length: 6 }, () => rng.nextU32());
    // Golden values: if these change, every saved run and replay breaks.
    expect(seq).toMatchInlineSnapshot(`
      [
        3447796387,
        1600878473,
        2910357480,
        1098206476,
        4024442053,
        2329370497,
      ]
    `);
  });

  it('hashString is stable', () => {
    expect(hashString('combat')).toBe(hashString('combat'));
    expect(hashString('combat')).not.toBe(hashString('shop'));
  });

  it('snapshot/restore resumes the exact sequence', () => {
    const a = Rng.fromSeed(7, 'shop');
    for (let i = 0; i < 50; i++) a.nextU32();
    const b = new Rng(a.snapshot());
    for (let i = 0; i < 100; i++) expect(b.nextU32()).toBe(a.nextU32());
  });

  it('streams are independent: drawing cosmetic never shifts combat (GEN-08, SAV-02)', () => {
    const bank = createRngBank(99);
    const quiet = withStream(bank, 'combat', (r) => [r.nextU32(), r.nextU32()]).value;
    let noisy = bank;
    for (let i = 0; i < 500; i++) noisy = withStream(noisy, 'cosmetic', (r) => r.nextU32()).bank;
    const afterNoise = withStream(noisy, 'combat', (r) => [r.nextU32(), r.nextU32()]).value;
    expect(afterNoise).toEqual(quiet);
  });

  it('every declared stream has distinct initial state', () => {
    const states = RNG_STREAMS.map((s) => JSON.stringify(deriveStreamState(1, s)));
    expect(new Set(states).size).toBe(RNG_STREAMS.length);
  });
});

describe('Rng — property tests', () => {
  it('int(n) is always in [0, n)', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 1, max: 2 ** 31 }), (seed, n) => {
        const rng = Rng.fromSeed(seed >>> 0, 'p');
        for (let i = 0; i < 20; i++) {
          const v = rng.int(n);
          if (v < 0 || v >= n || !Number.isInteger(v)) return false;
        }
        return true;
      }),
    );
  });

  it('weighted never picks a zero-weight item and returns undefined when all are zero', () => {
    fc.assert(
      fc.property(fc.integer(), fc.array(fc.nat({ max: 5 }), { minLength: 1, maxLength: 12 }), (seed, ws) => {
        const rng = Rng.fromSeed(seed >>> 0, 'w');
        const items = ws.map((w, i) => ({ i, w }));
        const pick = rng.weighted(items, (x) => x.w);
        if (ws.every((w) => w === 0)) return pick === undefined;
        return pick !== undefined && pick.w > 0;
      }),
    );
  });

  it('shuffle is a permutation', () => {
    fc.assert(
      fc.property(fc.integer(), fc.array(fc.integer(), { maxLength: 40 }), (seed, arr) => {
        const out = Rng.fromSeed(seed >>> 0, 's').shuffle(arr);
        return JSON.stringify([...out].sort()) === JSON.stringify([...arr].sort());
      }),
    );
  });

  it('distribution is roughly uniform (chi-square sanity, fixed seed)', () => {
    const rng = Rng.fromSeed(2026, 'dist');
    const buckets = new Array(10).fill(0);
    const N = 100_000;
    for (let i = 0; i < N; i++) buckets[rng.int(10)]++;
    const expected = N / 10;
    const chi = buckets.reduce((s, o) => s + (o - expected) ** 2 / expected, 0);
    // df=9, p=0.001 critical value ≈ 27.88
    expect(chi).toBeLessThan(27.88);
  });

  it('chanceBp respects bounds', () => {
    const rng = Rng.fromSeed(5, 'c');
    for (let i = 0; i < 100; i++) {
      expect(rng.chanceBp(0)).toBe(false);
      expect(rng.chanceBp(10000)).toBe(true);
    }
  });
});
