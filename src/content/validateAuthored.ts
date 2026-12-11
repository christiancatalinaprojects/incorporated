/**
 * Validates authored mechanics (traits, signatures, uniques, mastery, level-ups, gear,
 * weapon combat profiles). Fails on any unknown stat, status, trigger, action,
 * selector or family, any non-finite number, and any missing coverage.
 */
import { z } from 'zod';
import { STAT_KEYS } from '../sim/combat/stats';
import { WEAPONS, UNARMED } from '../sim/combat/weapons';
import { GEAR, LEVEL_TEMPLATES, MASTERY_UPGRADES, PERKS, SIGNATURES, TRAITS, UNIQUES, MASTERY_PATHS } from '../sim/company/content';
import type { EffectSpec } from '../sim/company/effects';
import { ASSETS, PASSIVES, POLICIES, SKILLS } from '../sim/company/corporate';

const STATUS = z.enum(['burn', 'bleed', 'chill', 'shock', 'stun', 'poison', 'weakened', 'exposed', 'haste', 'barrier']);
const FAMILY = z.enum(['BLUNT', 'BLADE', 'UNARMED', 'OFFICE', 'HEAVY', 'BALLISTIC', 'PRECISION', 'EXPLOSIVE', 'MECHANICAL', 'ELECTRONIC', 'ELEMENTAL', 'MEDICAL', 'DEFENSIVE', 'IMPROVISED', 'MAGICAL', 'ALIEN']);
const STAT = z.enum(STAT_KEYS as [string, ...string[]]);
const DYNSTAT = z.enum(['damageBp', 'critChanceBp', 'critMultBp', 'attackSpeedBp', 'moveSpeed', 'damageTakenBp', 'healingBp', 'defense']);
const SELECTOR = z.enum(['self', 'currentTarget', 'mostInjuredAlly', 'mostAfflictedAlly', 'triggerAlly', 'highestPowerAlly', 'deptAllies', 'allAllies', 'otherAllies2', 'enemiesNearSelf', 'allEnemies']);
const int = z.number().int().finite();
const pos = int.positive();

const DynCond = z.discriminatedUnion('type', [
  z.object({ type: z.literal('selfHpBelowBp'), bp: pos }),
  z.object({ type: z.literal('selfHpAboveBp'), bp: pos }),
  z.object({ type: z.literal('targetHpBelowBp'), bp: pos }),
  z.object({ type: z.literal('targetHasStatus'), status: STATUS }),
  z.object({ type: z.literal('overtime') }),
  z.object({ type: z.literal('injured') }),
]);
const SnapCond = z.discriminatedUnion('type', [
  z.object({ type: z.literal('emptySlotsAtLeast'), n: pos }),
  z.object({ type: z.literal('companySizeAtMost'), n: pos }),
  z.object({ type: z.literal('companySizeAtLeast'), n: pos }),
  z.object({ type: z.literal('weaponFamilyIn'), families: z.array(FAMILY).min(1) }),
  z.object({ type: z.literal('weaponUpgradedAtLeast'), n: pos }),
  z.object({ type: z.literal('gearRarityAtLeast'), rarity: z.enum(['uncommon', 'rare', 'legendary', 'mythic']) }),
  z.object({ type: z.literal('notProficient') }),
  z.object({ type: z.literal('leadingDepartment') }),
  z.object({ type: z.literal('ownsAssetTag'), tag: z.string().min(1), n: pos }),
  z.object({ type: z.literal('cashAtLeast'), major: pos }),
  z.object({ type: z.literal('rankAtLeast'), rank: z.enum(['intern', 'associate', 'manager', 'director']) }),
  z.object({ type: z.literal('distinctDepartmentsAtLeast'), n: pos }),
  z.object({ type: z.literal('deptCountAtLeast'), n: pos }),
  z.object({ type: z.literal('topEmployee') }),
]);
const Trigger = z.discriminatedUnion('type', [
  z.object({ type: z.literal('periodic'), cooldownMs: z.number().int().min(250), initialMs: int.nonnegative() }),
  z.object({ type: z.literal('battleStart') }),
  z.object({ type: z.literal('onKill') }),
  z.object({ type: z.literal('allyLowHp'), thresholdBp: pos, cooldownMs: z.number().int().min(250) }),
  z.object({ type: z.literal('victory') }),
  z.object({ type: z.literal('passive') }),
  z.object({ type: z.literal('onCrit'), cooldownMs: int.nonnegative() }),
  z.object({ type: z.literal('selfLowHpOnce'), thresholdBp: pos }),
]);
const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('damage'), target: SELECTOR, baseDamage: pos, scaling: z.enum(['power', 'intelligence']), staggerMs: int.optional(), knockback: int.optional() }),
  z.object({ type: z.literal('heal'), target: SELECTOR, ofMaxHpBp: pos, scaling: z.literal('intelligence') }),
  z.object({ type: z.literal('barrier'), target: SELECTOR, ofMaxHpBp: pos }),
  z.object({ type: z.literal('status'), target: SELECTOR, status: STATUS, stacks: pos, durationMs: pos.optional(), magnitude: pos.optional() }),
  z.object({ type: z.literal('buff'), target: SELECTOR, stat: STAT, value: int, durationMs: pos }),
  z.object({ type: z.literal('cleanse'), target: SELECTOR, count: pos }),
  z.object({ type: z.literal('interrupt'), target: SELECTOR, delayMs: pos }),
  z.object({ type: z.literal('spreadPositive'), count: pos }),
  z.object({ type: z.literal('entitlement'), kind: z.string().min(1), amountBp: pos }),
  z.object({ type: z.literal('chargeAbilities'), fractionBp: pos }),
  z.object({ type: z.literal('delayAbilities'), delayMs: pos }),
]);
export const EffectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('stat'), stat: z.union([STAT, z.literal('healReceivedBp')]), op: z.enum(['flat', 'pct']).optional(), value: int }),
  z.object({ kind: z.literal('dyn'), when: DynCond, stat: DYNSTAT, value: int }),
  z.object({ kind: z.literal('snap'), when: SnapCond, stat: STAT, op: z.enum(['flat', 'pct']).optional(), value: int }),
  z.object({ kind: z.literal('trigger'), name: z.string().optional(), trigger: Trigger, actions: z.array(Action), radius: pos.optional(), passive: z.enum(['closeTheDeal', 'bodyguard', 'costReduction']).optional() }),
  z.object({ kind: z.literal('meta'), key: z.string().regex(/^(event:[a-z_]+|[a-zA-Z]+)$/), value: int }),
]);

const WeaponProfileSchema = z.object({
  id: z.string(), family: FAMILY, behavior: z.enum(['swing', 'combo', 'projectile', 'burst', 'beam', 'heal']),
  baseDamage: pos, intervalMs: z.number().int().min(150), range: pos, scaling: z.enum(['power', 'intelligence']),
  cleave: pos.optional(), hits: pos.optional(), hitGapMs: pos.optional(), projectileSpeed: pos.optional(), splashRadius: pos.optional(),
  knockback: pos.optional(), staggerMs: pos.optional(), critChanceBp: pos.optional(), critMultBp: pos.optional(), penetrationBp: pos.optional(),
  selfBarrierOfMaxHpBp: pos.optional(), cooldownRefundMs: pos.optional(),
  onHit: z.object({ status: STATUS, chanceBp: pos, stacks: pos, magnitude: pos.optional(), durationMs: pos.optional() }).optional(),
}).strict();

export function validateAuthored(): string[] {
  const errors: string[] = [];
  const check = (where: string, effects: readonly EffectSpec[]) => {
    effects.forEach((e, i) => {
      const r = EffectSchema.safeParse(e);
      if (!r.success) errors.push(`${where}[${i}]: ${r.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; ')}`);
    });
  };
  for (const t of TRAITS.values()) {
    if (!t.effects.length) errors.push(`${t.id}: no authored effects`);
    check(t.id, t.effects);
  }
  for (const s of SIGNATURES.values()) {
    if (!s.effects.length) errors.push(`${s.id}: no authored effects`);
    check(s.id, s.effects);
  }
  for (const u of UNIQUES.values()) {
    if (!u.base.maxHp || !u.salaryMajor) errors.push(`${u.id}: missing base stats or salary`);
    if (u.traits.length + 1 > 5) errors.push(`${u.id}: trait cap`);
  }
  for (const m of MASTERY_UPGRADES.values()) {
    if (!m.pick.length || !m.capstone.length) errors.push(`${m.id}: pick and capstone required`);
    check(`${m.id}.pick`, m.pick);
    check(`${m.id}.capstone`, m.capstone);
  }
  for (const p of MASTERY_PATHS.values()) if (p.upgrades.length !== 5) errors.push(`${p.id}: needs 5 base upgrades`);
  for (const p of PERKS) check(p.id, p.effects);
  for (const t of LEVEL_TEMPLATES) {
    if (!(STAT_KEYS as string[]).includes(t.stat)) errors.push(`${t.id}: unknown stat ${t.stat}`);
    if (t.values.length !== 4) errors.push(`${t.id}: needs 4 rarity values`);
  }
  for (const g of GEAR.values()) {
    check(g.id, g.mods);
    if (g.slot === 'weapon') {
      const w = WEAPONS.get(g.id);
      if (!w) errors.push(`${g.id}: weapon has no combat profile`);
      else {
        const r = WeaponProfileSchema.safeParse(w);
        if (!r.success) errors.push(`${g.id} profile: ${r.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; ')}`);
        if (g.family && w.family !== g.family) errors.push(`${g.id}: family mismatch ${w.family} vs ${g.family}`);
      }
    }
    if (g.rarity === 'mythic' && !g.bossExclusive) errors.push(`${g.id}: mythic must be boss-exclusive`);
  }
  for (const u of Object.values(UNARMED)) {
    const r = WeaponProfileSchema.safeParse(u);
    if (!r.success) errors.push(`${u.id}: ${r.error.message}`);
  }
  for (const a of ASSETS.values()) {
    if (!a.effects.length) errors.push(`${a.id}: no authored effects`);
    check(a.id, a.effects);
    // Assets are numeric modifiers only — no rule-changing triggers (COR-001).
    if (a.effects.some((e) => e.kind === 'trigger')) errors.push(`${a.id}: assets may not change rules (no triggers)`);
  }
  if (ASSETS.size !== 200) errors.push(`assets: ${ASSETS.size} != 200`);
  for (const p of POLICIES.values()) {
    if (!p.effects.length) errors.push(`${p.id}: no authored effects`);
    check(p.id, p.effects);
    for (const x of p.conflicts) if (!POLICIES.get(x)?.conflicts.includes(p.id)) errors.push(`${p.id}: conflict with ${x} not symmetric`);
  }
  if (POLICIES.size !== 50) errors.push(`policies: ${POLICIES.size} != 50`);
  for (const s of SKILLS.values()) {
    if (!s.effects.length) errors.push(`${s.id}: no authored effects`);
    if (!(s.cost > 0)) errors.push(`${s.id}: cost must be positive`);
    check(s.id, s.effects);
  }
  if (SKILLS.size !== 48) errors.push(`skills: ${SKILLS.size} != 48`);
  for (const [k, v] of Object.entries(PASSIVES)) check(`passive ${k}`, v);
  const counts = { weapon: 0, outfit: 0, accessory: 0, mythic: 0 };
  for (const g of GEAR.values()) {
    if (g.rarity === 'mythic') counts.mythic++;
    else counts[g.slot]++;
  }
  if (counts.weapon !== 96 || counts.outfit !== 60 || counts.accessory !== 60 || counts.mythic !== 13) {
    errors.push(`gear counts ${JSON.stringify(counts)} must be 96/60/60/13`);
  }
  return errors;
}
