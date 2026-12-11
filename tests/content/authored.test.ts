import { validateAuthored } from '../../src/content/validateAuthored';
import { GEAR, TRAITS, SIGNATURES, MASTERY_UPGRADES } from '../../src/sim/company/content';

describe('authored mechanics (QA §3: concrete values, no placeholders, every effect exercised by schema)', () => {
  const errors = validateAuthored();
  it('has no invalid or missing authored effects', () => {
    expect(errors).toEqual([]);
  });
  it('covers every trait, signature, mastery upgrade and gear item', () => {
    expect([...TRAITS.values()].filter((t) => t.effects.length).length).toBe(80);
    expect([...SIGNATURES.values()].filter((s) => s.effects.length).length).toBe(30);
    expect(MASTERY_UPGRADES.size).toBe(90);
    expect(GEAR.size).toBe(229);
  });
  it('rejects a broken effect', async () => {
    const { EffectSchema } = await import('../../src/content/validateAuthored');
    expect(EffectSchema.safeParse({ kind: 'stat', stat: 'luck', value: 5 }).success).toBe(false);
    expect(EffectSchema.safeParse({ kind: 'dyn', when: { type: 'selfHpBelowBp', bp: 3000 }, stat: 'damageBp', value: 1.5 }).success).toBe(false);
  });
});
