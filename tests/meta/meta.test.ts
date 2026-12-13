import { describe, expect, it } from 'vitest';
import { GEAR, TRAITS, UNIQUES } from '../../src/sim/company/content';
import { ASSETS, POLICIES, companyMeta } from '../../src/sim/company/corporate';
import { quickStart } from '../../src/sim/company/start';
import { openShop, openAgency } from '../../src/sim/company/shop';
import { generateCandidate } from '../../src/sim/company/recruit';
import { workforceCapOf } from '../../src/sim/company/company';
import { RESEARCH_NODES, SPLITS, catalogStats, lockedContent } from '../../src/sim/meta/catalog';
import { MAX_TIER, MODIFIERS, TIERS, buildRules, describeRules, tierAdds } from '../../src/sim/meta/rules';
import { dailyConfig } from '../../src/sim/meta/daily';
import { ACHIEVEMENTS, buyResearch, deserializeProfile, newProfile, nodeState, reputationAvailable, serializeProfile, syncRun, validateProfile } from '../../src/sim/meta/profile';
import { buildEnemy } from '../../src/sim/run/enemies';
import { generateAct, validateAct } from '../../src/sim/run/generator';
import { Rng } from '../../src/sim/core/rng';
import * as R from '../../src/sim/run/run';
import { autoplay, botStep } from '../../src/sim/run/bot';
import { serializeRun, deserializeRun } from '../../src/sim/run/save';

describe('catalog (META-001: ~40% initial, coverage, research batches)', () => {
  it('starts near 40% per category with all departments, 16 families, both trait signs and core plans', () => {
    const st = catalogStats();
    for (const [k, v] of Object.entries(st)) if (k !== 'cosmetics') expect(v.initial / v.total).toBeGreaterThan(0.33), expect(v.initial / v.total).toBeLessThan(0.47);
    expect(new Set(SPLITS.weapons.initial.map((w) => GEAR.get(w)!.family)).size).toBe(16);
    expect(new Set(SPLITS.uniques.initial.map((u) => UNIQUES.get(u)!.department)).size).toBe(6);
    expect(SPLITS.traits.initial.some((t) => TRAITS.get(t)!.polarity === 'positive')).toBe(true);
    expect(SPLITS.traits.initial.some((t) => TRAITS.get(t)!.polarity === 'negative')).toBe(true);
    for (const p of POLICIES.values()) if (p.primaryHealthPlan) expect(SPLITS.policies.initial).toContain(p.id);
    expect(SPLITS.weapons.initial.some((w) => GEAR.get(w)!.rarity === 'common')).toBe(true);
  });
  it('every locked item is unlocked by exactly one research project; nothing is lost', () => {
    const all = RESEARCH_NODES.flatMap((n) => n.unlocks);
    expect(new Set(all).size).toBe(all.length);
    for (const k of Object.keys(SPLITS) as Array<keyof typeof SPLITS>) for (const id of SPLITS[k].locked) expect(all).toContain(id);
    expect(lockedContent(all)).toEqual([]);
    expect(RESEARCH_NODES).toHaveLength(34);
  });
});

describe('run availability (pools respect locks)', () => {
  const rules = buildRules({ tier: 1, unlocked: [] });
  const locked = new Set(rules.company.locked);
  it('shops, agencies and candidates only offer unlocked content', () => {
    for (let s = 1; s <= 25; s++) {
      let c = quickStart('SPEC-NEPOTIST', s, 0, rules);
      for (const e of c.employees) {
        // Unique recruits keep their fixed starting traits (EMP-003); procedural rolls must respect locks.
        if (!e.uniqueId) for (const t of e.traits) if (TRAITS.has(t)) expect(locked.has(t)).toBe(false);
        if (e.uniqueId) expect(locked.has(e.uniqueId)).toBe(false);
      }
      for (const g of c.gear) expect(locked.has(g.defId)).toBe(false);
      c = { ...c, act: 1 + (s % 10) };
      const shop = openShop(c, `t${s}`).shop!;
      for (const o of shop.offers) if (o.id) expect(locked.has(o.id)).toBe(false);
      const ag = openAgency(c, `a${s}`).agency!;
      for (const cand of ag.candidates) {
        if (cand.uniqueId) expect(locked.has(cand.uniqueId)).toBe(false);
        else for (const t of cand.traits) if (TRAITS.has(t)) expect(locked.has(t)).toBe(false);
      }
      const g = generateCandidate(c).candidate;
      for (const t of g.traits) if (TRAITS.has(t)) expect(locked.has(t)).toBe(false);
    }
    expect(ASSETS.size).toBeGreaterThan(0);
  });
  it('a company without rules sees the full catalog (old saves, tests)', () => {
    const c = quickStart('SPEC-ENTREPRENEUR', 3);
    expect(c.rules).toBeUndefined();
  });
});

describe('difficulty tiers and modifiers (META-002/004)', () => {
  it('ten named tiers, cumulative, with a readable list', () => {
    expect(TIERS.map((t) => t.name)).toEqual(['Orientation', 'Probation', 'Performance Review', 'Overtime', 'Corporate Restructuring', 'Budget Cuts', 'Hostile Environment', 'Hostile Takeover', 'Corporate Crisis', 'Maximum Liability']);
    for (let t = 2; t <= MAX_TIER; t++) expect(tierAdds(t).length).toBeGreaterThanOrEqual(tierAdds(t - 1).length);
    expect(describeRules(buildRules({ tier: 5 }))).toHaveLength(4);
    expect(buildRules({ tier: 99 }).tier).toBe(10);
  });
  it('tiers make enemies tougher and the economy harsher', () => {
    const a = buildEnemy({ seed: 4, act: 3, archetypeId: 'ENM-011', kind: 'standard', prefix: 'E' });
    const b = buildEnemy({ seed: 4, act: 3, archetypeId: 'ENM-011', kind: 'standard', prefix: 'E', rules: buildRules({ tier: 10 }).enemy });
    const hp = (u: (typeof a)[0]) => u.modifiers.find((m) => m.source === 'act-scaling' && m.stat === 'maxHp')!.value;
    expect(hp(b[0]!)).toBeGreaterThan(hp(a[0]!));
    const hard = quickStart('SPEC-ENTREPRENEUR', 2, 0, buildRules({ tier: 9 }));
    const easy = quickStart('SPEC-ENTREPRENEUR', 2, 0, buildRules({ tier: 1 }));
    expect(hard.ledger.balance).toBeLessThan(easy.ledger.balance);
    expect(companyMeta(hard, 'shopPriceBp')).toBeGreaterThan(companyMeta(easy, 'shopPriceBp'));
  });
  it('modifiers mark the run as modified and apply their effects', () => {
    const r = buildRules({ tier: 1, modifiers: ['MOD-SKELETON-CREW', 'MOD-NOPE'] });
    expect(r.modified).toBe(true);
    expect(r.modifiers).toEqual(['MOD-SKELETON-CREW']);
    const c = quickStart('SPEC-ENTREPRENEUR', 2, 0, r);
    expect(workforceCapOf(c)).toBeLessThan(workforceCapOf(quickStart('SPEC-ENTREPRENEUR', 2)));
    expect(MODIFIERS.length).toBeGreaterThanOrEqual(12);
  });
});

describe('daily challenge (META-004)', () => {
  it('is fixed by the date alone', () => {
    expect(dailyConfig('2026-12-12')).toEqual(dailyConfig('2026-12-12'));
    expect(dailyConfig('2026-12-12').seed).not.toBe(dailyConfig('2026-12-13').seed);
    const d = dailyConfig('2027-01-01');
    expect(d.modifiers).toHaveLength(2);
    expect(new Set(d.modifiers).size).toBe(2);
    expect(() => dailyConfig('12/12/2026')).toThrow();
  });
});

describe('endless (META-003)', () => {
  it('acts past 10 are valid, any concept can return, combos appear, caps unchanged', () => {
    let combos = 0;
    for (let s = 0; s < 200; s++) {
      const act = 11 + (s % 10);
      const p = generateAct(Rng.fromSeed(s, 'encounters'), act, []);
      expect(validateAct({ ...p, act: act > 10 ? 11 : act })).toEqual([]);
      if (p.comboBossId) {
        combos++;
        expect(p.comboBossId).not.toBe(p.bossId);
      }
    }
    expect(combos).toBeGreaterThan(0);
    const team = buildEnemy({ seed: 3, act: 12, archetypeId: 'ENM-001', kind: 'boss', bossId: 'BOSS-KAREN', comboBossId: 'BOSS-AUDITOR', prefix: 'B' });
    expect(team.filter((u) => u.tags?.includes('boss')).length).toBe(2);
    expect(team.some((u) => u.tags?.includes('combo'))).toBe(true);
  });
  it('continuing after a standard victory keeps the win; endless requires it', () => {
    const run = R.newRun(quickStart('SPEC-ENTREPRENEUR', 3), 3);
    expect(() => R.continueEndless(run)).toThrow();
    const won: R.RunState = { ...run, phase: 'victory', standardVictory: true, outcome: { result: 'victory', reason: 'board_defeated', floor: 50 }, company: { ...run.company, floor: 50 } };
    const e = R.continueEndless(won);
    expect(e.endless).toBe(true);
    expect(e.standardVictory).toBe(true);
    expect(e.phase).toBe('elevator');
    expect(R.nextFloorPreview(e).floor).toBe(51);
  });
});

describe('profile (idempotent reputation, research, achievements, records)', () => {
  const play = (seed: number, tier = 1) => autoplay(R.newRun(quickStart('SPEC-ENTREPRENEUR', seed, 0, buildRules({ tier, unlocked: [] })), seed, 1, { rules: buildRules({ tier, unlocked: [] }), runId: `t-${seed}` }), 'reasonable', 6000);
  it('pays a run once no matter how often it is synced, reloaded or re-imported', () => {
    let p = newProfile();
    let run = R.newRun(quickStart('SPEC-ENTREPRENEUR', 9), 9, 1, { runId: 'r9', rules: buildRules({ tier: 1, unlocked: [] }) });
    for (let i = 0; i < 400 && run.phase !== 'gameOver'; i++) {
      run = botStep(run, 'reasonable');
      p = syncRun(p, run, '2026-12-12').profile;
      p = syncRun(p, run, '2026-12-12').profile; // double sync
    }
    const once = p.reputation.earned;
    const reloaded = (deserializeRun(serializeRun(run)) as { ok: true; run: R.RunState }).run;
    p = syncRun(p, reloaded, '2026-12-12').profile;
    expect(p.reputation.earned).toBe(once);
    expect(p.totals.runs).toBeLessThanOrEqual(1);
    expect(once).toBeGreaterThan(0);
  });
  it('finalizes a finished run into records, totals and alumni exactly once', () => {
    const run = play(21);
    let p = syncRun(newProfile(), run, '2026-12-12').profile;
    const runs = p.totals.runs;
    p = syncRun(p, run, '2026-12-12').profile;
    expect(p.totals.runs).toBe(runs);
    expect(p.totals.runs).toBe(1);
    expect(p.records.history).toHaveLength(1);
    expect(p.records.history[0]!.floor).toBe(run.company.floor);
    for (const u of run.company.uniquesConsumed) expect(p.alumni[u]).toBeDefined();
  });
  it('research spends reputation in order, respects gates, unlocks its batch', () => {
    let p = { ...newProfile(), reputation: { earned: 5000, spent: 0 } };
    const second = RESEARCH_NODES.find((n) => n.id === 'RES-RND:2')!;
    expect(buyResearch(p, second.id).reason).toBe('previous_project_first');
    const r = buyResearch(p, 'RES-RND:1');
    expect(r.ok).toBe(true);
    p = r.profile;
    expect(reputationAvailable(p)).toBe(5000 - 60);
    expect(p.unlocked).toEqual(expect.arrayContaining(RESEARCH_NODES.find((n) => n.id === 'RES-RND:1')!.unlocks));
    for (let i = 2; i <= 5; i++) p = buyResearch(p, `RES-RND:${i}`).profile;
    expect(nodeState(p, RESEARCH_NODES.find((n) => n.id === 'RES-RND:6')!)).toBe('gated');
    expect(validateProfile(p)).toEqual([]);
    const rules = buildRules({ tier: 1, unlocked: p.unlocked });
    expect(rules.company.locked.length).toBeLessThan(buildRules({ tier: 1, unlocked: [] }).company.locked.length);
  });
  it('achievements are declarative, unique and grant once', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(45);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    const run = play(7);
    const a = syncRun(newProfile(), run, 'd');
    expect(a.profile.achievements.length).toBeGreaterThan(0);
    const b = syncRun(a.profile, run, 'd');
    expect(b.achievements).toEqual([]);
  });
  it('a standard (unmodified) victory unlocks the next tier; modified wins do not', () => {
    const base = R.newRun(quickStart('SPEC-ENTREPRENEUR', 3), 3, 1, { runId: 'v1', rules: buildRules({ tier: 1 }) });
    const won: R.RunState = { ...base, phase: 'victory', standardVictory: true, outcome: { result: 'victory', reason: 'board_defeated', floor: 50 }, company: { ...base.company, floor: 50 } };
    expect(syncRun(newProfile(), won, 'd').profile.tierUnlocked).toBe(2);
    const mod = { ...won, runId: 'v2', rules: buildRules({ tier: 1, modifiers: ['MOD-OPEN-BAR'] }) };
    expect(syncRun(newProfile(), mod, 'd').profile.tierUnlocked).toBe(1);
  });
  it('profile export round-trips; tampered or inconsistent imports are rejected whole', () => {
    let p = { ...newProfile(), reputation: { earned: 500, spent: 0 } };
    p = buyResearch(p, 'RES-TALENT:1').profile;
    const text = serializeProfile(p);
    const back = deserializeProfile(text);
    expect(back.ok && back.profile).toEqual(p);
    const env = JSON.parse(text);
    expect(deserializeProfile(JSON.stringify({ ...env, body: env.body.replace('"earned":500', '"earned":99999') })).ok).toBe(false);
    const forged = { ...p, unlocked: [...p.unlocked, 'WPN-096'] };
    expect(validateProfile(forged).length).toBeGreaterThan(0);
    expect(deserializeProfile('nope').ok).toBe(false);
  });
});

describe('playtest data (M8)', () => {
  it('logs each fight once and keeps notes with the run context', async () => {
    const { addNote } = await import('../../src/sim/meta/profile');
    let p = newProfile();
    let run = R.newRun(quickStart('SPEC-ENTREPRENEUR', 12), 12, 1, { runId: 'pt', rules: buildRules({ tier: 1 }) });
    for (let i = 0; i < 300 && run.phase !== 'gameOver'; i++) {
      run = botStep(run, 'reasonable');
      p = syncRun(p, run, 'd').profile;
      p = syncRun(p, run, 'd').profile;
    }
    const fights = p.playtest!.fights;
    expect(fights.length).toBe(run.completedEncounters.length);
    expect(new Set(fights.map((f) => f.key)).size).toBe(fights.length);
    p = addNote(p, run, '  boss felt unfair  ', 'd');
    expect(p.playtest!.notes.at(-1)!.text).toBe('boss felt unfair');
    expect(addNote(p, run, '   ', 'd')).toBe(p);
    expect(validateProfile(p)).toEqual([]);
  });
});
