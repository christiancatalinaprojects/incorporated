/**
 * Validates authored mechanics (traits, signatures, uniques, mastery, level-ups, gear,
 * weapon combat profiles). Fails on any unknown stat, status, trigger, action,
 * selector or family, any non-finite number, and any missing coverage.
 */
import eventSeeds from '../../content/seeds/events.json';
import eventData from '../../content/authored/events.v1.json';
import { BOSSES } from '../sim/run/enemies';
import bossData from '../../content/authored/bosses.v1.json';
import eliteData from '../../content/authored/elites.v1.json';
import eliteSeeds from '../../content/seeds/elites.json';
import artManifest from '../../content/art/manifest.v1.json';
import artProvenance from '../../content/art/provenance.v1.json';
import metaConfig from '../../content/config/meta.v1.json';
import achievementList from '../../content/authored/achievements.v1.json';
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
  errors.push(...validateEvents());
  errors.push(...validateBossesAndElites());
  errors.push(...validateArtManifest());
  errors.push(...validateMeta());
  for (const b of BOSSES) if (!GEAR.get(b.mythic) || GEAR.get(b.mythic)!.rarity !== 'mythic') errors.push(`${b.id}: mythic ${b.mythic} missing`);
  return errors;
}

const EventEffectSchema: z.ZodType<unknown> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('cash'), major: z.number().int() }),
    z.object({ type: z.literal('buffNextBattles'), stat: z.enum(['attackSpeedBp', 'damageBp', 'cooldownBp', 'damageTakenBp', 'critChanceBp', 'healingBp']), value: z.number().int().min(-3000).max(3000), battles: z.number().int().min(1).max(3) }),
    z.object({ type: z.literal('hp'), bp: z.number().int().min(-5000).max(5000), target: z.string() }),
    z.object({ type: z.literal('strike'), target: z.string() }),
    z.object({ type: z.literal('removeStrike'), target: z.string() }),
    z.object({ type: z.literal('xp'), amount: z.number().int().positive(), target: z.string() }),
    z.object({ type: z.literal('trait'), traitId: z.string(), target: z.string() }),
    z.object({ type: z.literal('replaceNegativeTrait'), target: z.string() }),
    z.object({ type: z.literal('gear'), rarity: z.enum(['any', 'common', 'uncommon', 'rare', 'legendary']) }),
    z.object({ type: z.literal('asset'), rarity: z.string() }),
    z.object({ type: z.literal('policy') }),
    z.object({ type: z.literal('candidate'), developed: z.number().int().min(0).max(1), unique: z.boolean().optional() }),
    z.object({ type: z.literal('upgradeGear') }),
    z.object({ type: z.literal('capacity'), bp: z.number().int().min(1).max(3000) }),
    z.object({ type: z.literal('replacePlan') }),
    z.object({ type: z.literal('replacePolicy') }),
    z.object({ type: z.literal('mp'), amount: z.number().int().min(1).max(3) }),
    z.object({ type: z.literal('refundSkills') }),
    z.object({ type: z.literal('dismissTopSalary'), severanceBp: z.number().int().min(0).max(10000) }),
    z.object({ type: z.literal('delayed'), inFloors: z.number().int().min(1).max(10), text: z.string().min(1), effects: z.array(EventEffectSchema).min(1) }),
    z.object({ type: z.literal('loanOffer') }),
    z.object({ type: z.literal('eliteOffer') }),
  ]),
);

/** Authored events: known seed IDs, disclosed odds summing to 100%, valid effects and gates. */
function validateEvents(): string[] {
  const errors: string[] = [];
  const seedIds = new Set((eventSeeds as Array<{ id: string }>).map((e) => e.id));
  for (const [id, choices] of Object.entries(eventData.events as Record<string, Array<{ id: string; label: string; costMajor: number; outcomes: Array<{ chanceBp: number; text: string; effects: unknown[] }>; gate?: { department?: string } }>>)) {
    if (!seedIds.has(id)) errors.push(`event ${id}: not in the content register`);
    if (choices.length < 2) errors.push(`event ${id}: needs at least two choices`);
    for (const ch of choices) {
      const sum = ch.outcomes.reduce((t, o) => t + o.chanceBp, 0);
      if (sum !== 10000) errors.push(`event ${id}/${ch.id}: outcome odds sum to ${sum}, not 10000`);
      if (ch.costMajor < 0) errors.push(`event ${id}/${ch.id}: negative cost`);
      if (ch.gate?.department && !['SALES', 'SECURITY', 'IT', 'HR', 'ACCOUNTING', 'MARKETING'].includes(ch.gate.department)) errors.push(`event ${id}/${ch.id}: bad gate`);
      for (const o of ch.outcomes) {
        if (!o.text) errors.push(`event ${id}/${ch.id}: outcome without disclosed text`);
        for (const e of o.effects) {
          const r = EventEffectSchema.safeParse(e);
          if (!r.success) errors.push(`event ${id}/${ch.id}: ${r.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; ')}`);
          const t = e as { type: string; traitId?: string };
          if (t.type === 'trait' && !TRAITS.has(t.traitId!)) errors.push(`event ${id}/${ch.id}: unknown trait ${t.traitId}`);
        }
      }
    }
  }
  return errors;
}

// ---------------------------------------------------------------- bosses and elites (M5)
// Exclusive mechanics: their action vocabulary is a superset of the player one and is
// only accepted here, so player content can never use boss-only actions (GEN-06).
const BOSS_SELECTOR = z.enum([...SELECTOR.options, 'otherAllies', 'weakestOtherAlly', 'highestSalaryEnemy', 'highestThreatEnemy', 'lowestHpEnemy', 'backlineEnemies'] as [string, ...string[]]);
const DEPT = z.enum(['SALES', 'SECURITY', 'IT', 'HR', 'ACCOUNTING', 'MARKETING']);
const PERS = z.enum(['AGGRESSOR', 'OPPORTUNIST', 'CHALLENGER', 'ASSASSIN', 'GUARDIAN', 'STRATEGIST', 'COWARD', 'WILDCARD']);
const BossTrigger = z.union([Trigger, z.object({ type: z.literal('allyKnockedOut'), maxUses: z.number().int().min(1).max(6) })]);
const BossAction: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.object({ type: z.enum(['damage', 'heal', 'barrier', 'status', 'buff', 'cleanse', 'interrupt']), target: BOSS_SELECTOR }).passthrough(),
    Action,
    z.object({ type: z.literal('announce'), text: z.string().min(1).max(60), style: z.enum(['phase', 'telegraph', 'arena', 'boss']) }),
    z.object({ type: z.literal('telegraph'), text: z.string().min(1).max(60), delayMs: z.number().int().min(500).max(5000), actions: z.array(BossAction).min(1) }),
    z.object({ type: z.literal('summon'), count: z.number().int().min(1).max(3), maxAlive: z.number().int().min(1).max(6), summon: z.object({ name: z.string().min(1), department: DEPT, personality: PERS, weaponId: z.string().nullable(), rank: z.literal('intern'), statBp: z.number().int().min(1000).max(9000) }) }),
    z.object({ type: z.literal('sacrifice'), healOfVictimMaxHpBp: z.number().int().min(0).max(10000), buffs: z.array(z.object({ stat: STAT, value: int, durationMs: pos })) }),
    z.object({ type: z.literal('debuffTopStat'), target: BOSS_SELECTOR, stats: z.array(STAT).min(1), fractionBp: z.number().int().min(1).max(5000), maxValue: pos, durationMs: z.number().int().min(500).max(10000) }),
    z.object({ type: z.literal('suppressSynergy'), target: BOSS_SELECTOR, fractionBp: z.number().int().min(1).max(5000), durationMs: z.number().int().min(500).max(10000) }),
    z.object({ type: z.literal('adapt'), resistBp: z.number().int().min(1).max(6000), durationMs: pos }),
    z.object({ type: z.literal('healCut'), target: BOSS_SELECTOR, bp: z.number().int().min(1).max(7000), durationMs: z.number().int().min(500).max(10000) }),
    z.object({ type: z.literal('payrollPressure'), stat: STAT, perPctOverBp: pos, maxBp: z.number().int().min(1).max(3000), durationMs: pos }),
    z.object({ type: z.literal('scaleWithAllies'), stat: STAT, perAllyValue: int, durationMs: pos }),
  ]),
);
const BossAbility = z.object({ id: z.string().min(1), name: z.string().min(1), trigger: BossTrigger, actions: z.array(BossAction).min(1), radius: pos.optional() });

function validateBossesAndElites(): string[] {
  const errors: string[] = [];
  const weaponOk = (id: string | null) => id === null || WEAPONS.has(id);
  const checkAbilities = (where: string, list: unknown[]) => {
    const ids = new Set<string>();
    for (const a of list) {
      const r = BossAbility.safeParse(a);
      if (!r.success) errors.push(`${where}: ${r.error.issues.slice(0, 3).map((x) => `${x.path.join('.')} ${x.message}`).join('; ')}`);
      const id = (a as { id: string }).id;
      if (ids.has(id)) errors.push(`${where}: duplicate ability id ${id}`);
      ids.add(id);
      JSON.stringify(a, (k, v) => {
        if (k === 'summon' && v && typeof v === 'object' && !weaponOk((v as { weaponId: string | null }).weaponId)) errors.push(`${where}: summon weapon ${(v as { weaponId: string }).weaponId} unknown`);
        return v;
      });
    }
  };
  const bosses = bossData.bosses as Record<string, { champion: { weaponId: string | null; department: string }; threats: string[]; abilities: unknown[]; rematch: unknown[]; members?: Array<{ weaponId: string | null; abilities: unknown[] }> }>;
  for (const b of BOSSES) {
    const d = bosses[b.id];
    if (!d) {
      errors.push(`${b.id}: no authored mechanics`);
      continue;
    }
    if (!weaponOk(d.champion.weaponId)) errors.push(`${b.id}: champion weapon ${d.champion.weaponId} unknown`);
    if (!DEPT.safeParse(d.champion.department).success) errors.push(`${b.id}: bad department`);
    if (d.threats.length < 2) errors.push(`${b.id}: needs at least two disclosed threats`);
    const phases = (d.abilities as Array<{ trigger: { type: string } }>).filter((a) => a.trigger.type === 'selfLowHpOnce').length;
    if (phases < 2) errors.push(`${b.id}: needs at least two HP phases (D-068)`);
    const telegraphs = JSON.stringify(d.abilities).match(/"telegraph"/g)?.length ?? 0;
    if (telegraphs < 1) errors.push(`${b.id}: needs a telegraphed signature move`);
    checkAbilities(b.id, [...d.abilities, ...d.rematch, ...(d.members ?? []).flatMap((m) => m.abilities)]);
    for (const m of d.members ?? []) if (!weaponOk(m.weaponId)) errors.push(`${b.id}: member weapon ${m.weaponId} unknown`);
    if (!b.fixedFinale && d.rematch.length < 1) errors.push(`${b.id}: needs a rematch enhancement`);
  }
  const elites = eliteData.elites as Record<string, { threats: string[]; leader: unknown[]; members: unknown[] }>;
  for (const e of eliteSeeds as Array<{ id: string }>) {
    const d = elites[e.id];
    if (!d) {
      errors.push(`${e.id}: no authored mechanics`);
      continue;
    }
    if (!d.threats.length) errors.push(`${e.id}: threats must be disclosed`);
    if (!d.leader.length) errors.push(`${e.id}: needs an exclusive mechanic`);
    checkAbilities(e.id, [...d.leader, ...d.members]);
  }
  return errors;
}

// ---------------------------------------------------------------- art (M6, D-078)

/** Every manifest part needs a valid key, a pivot inside sane bounds and a provenance row (CLAUDE.md asset rule). */
export function validateArtManifest(manifest = artManifest as { parts: Record<string, { file: string; pivot: number[] }> }, provenance = artProvenance as { assets: Array<{ file: string; author: string; license: string }> }): string[] {
  const errors: string[] = [];
  const keyOk = /^(head\/default|hair\/[a-z]+|torso\/(default|SALES|SECURITY|IT|HR|ACCOUNTING|MARKETING)|outfit\/OUT-\d{3}|arm\/default|leg\/default|weapon\/(WPN-\d{3}|MYTH-[A-Z-]+|[A-Z]+)|accessory\/ACC-\d{3}|boss\/BOSS-[A-Z-]+)$/;
  const provenanceFiles = new Map(provenance.assets.map((a) => [a.file, a]));
  for (const [key, part] of Object.entries(manifest.parts)) {
    if (!keyOk.test(key)) errors.push(`art ${key}: unknown part key`);
    if (!/^art\/[A-Za-z0-9_.-]+\.png$/.test(part.file)) errors.push(`art ${key}: file must be art/<name>.png`);
    if (part.pivot.length !== 2 || part.pivot.some((v) => !Number.isInteger(v) || v < 0 || v > 512)) errors.push(`art ${key}: bad pivot`);
    const prov = provenanceFiles.get(part.file);
    if (!prov) errors.push(`art ${key}: no provenance record for ${part.file}`);
    else if (!prov.author || !['original', 'licensed', 'commissioned'].includes(prov.license)) errors.push(`art ${key}: provenance must name an author and an original/licensed/commissioned license`);
  }
  return errors;
}

// ---------------------------------------------------------------- meta (M7)

const SUMMARY_FIELDS = new Set(['floor', 'cleared', 'victory', 'endlessFloor', 'tier', 'modifiers', 'daily', 'spec', 'bossesWon', 'elitesWon', 'battlesWon', 'incidents', 'staffEnd', 'peakStaff', 'hires', 'uniquesRecruited', 'fired', 'loans', 'directors', 'masteryV', 'mythics', 'departmentsEnd', 'cash', 'skills', 'policies', 'assets', 'maxedItems', 'profile.runs', 'profile.bosses', 'profile.alumni', 'profile.research']);

/** Achievements reference real summary fields and cosmetics; research gates name real achievements; tiers are 1..10. */
export function validateMeta(): string[] {
  const errors: string[] = [];
  const cos = new Set((metaConfig.cosmetics as Array<{ id: string }>).map((c) => c.id));
  const ach = achievementList.achievements as Array<{ id: string; when: Array<{ field: string; op: string }>; cosmetic?: string; reputation: number }>;
  const ids = new Set<string>();
  for (const a of ach) {
    if (ids.has(a.id)) errors.push(`achievement ${a.id}: duplicate`);
    ids.add(a.id);
    if (!a.when.length) errors.push(`achievement ${a.id}: no condition`);
    for (const w of a.when) {
      if (!SUMMARY_FIELDS.has(w.field)) errors.push(`achievement ${a.id}: unknown field ${w.field}`);
      if (!['gte', 'lte', 'eq'].includes(w.op)) errors.push(`achievement ${a.id}: bad op ${w.op}`);
    }
    if (a.cosmetic && !cos.has(a.cosmetic)) errors.push(`achievement ${a.id}: unknown cosmetic ${a.cosmetic}`);
    if (!Number.isInteger(a.reputation) || a.reputation <= 0) errors.push(`achievement ${a.id}: reputation must be positive`);
  }
  for (const [node, a] of Object.entries(metaConfig.researchAchievementGates as Record<string, string>)) if (!ids.has(a)) errors.push(`research gate ${node}: unknown achievement ${a}`);
  const tiers = (metaConfig.tiers as Array<{ tier: number }>).map((t) => t.tier);
  if (tiers.join(',') !== '1,2,3,4,5,6,7,8,9,10') errors.push('difficulty tiers must be 1..10');
  for (const id of metaConfig.initialCosmetics) if (!cos.has(id)) errors.push(`initial cosmetic ${id} unknown`);
  return errors;
}
