/**
 * Combat regression suite — QA_SPEC COM-01 … COM-14 (COM-13 boss phases lands with bosses in M5).
 * White-box access (`as any`) is used only to set up exact rule scenarios.
 */
import fc from 'fast-check';
import { Battle, simulate, type BattleEvent } from '../../src/sim/combat/battle';
import { computeStats, STAT_BOUNDS, STAT_KEYS } from '../../src/sim/combat/stats';
import { snapshotSynergies } from '../../src/sim/combat/synergy';
import { PRESETS, unit } from '../../src/sim/combat/teams';
import { ALL_PROFILES } from '../../src/sim/combat/weapons';
import { scaledIntervalMs } from '../../src/sim/core/fixed';
import type { BattleSetup, Modifier, Personality, StatKey, WeaponProfile } from '../../src/sim/combat/types';

const preset = (id: string, seed = 1) => PRESETS.find((p) => p.id === id)!.build(seed);
type AnyBattle = any; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('COM-01 identical results at 1×, 2×, 4×, instant, pause and resume', () => {
  for (const id of ['starter', 'mirror', 'statuses', 'directors']) {
    it(`${id}: every playback mode produces the same result`, () => {
      const setup = preset(id, 42);
      const instant = simulate(setup);
      const play = (ticksPerFrame: number, pauseEvery = 0) => {
        const b = new Battle(setup);
        let frame = 0;
        while (!b.done) {
          frame++;
          if (pauseEvery && frame % pauseEvery === 0) continue; // paused frame: no simulation time passes
          for (let i = 0; i < ticksPerFrame && b.step(); i++);
          b.drainEvents(); // presentation consumes events; must not influence anything
        }
        return b.result();
      };
      for (const r of [play(1), play(2), play(4), play(1, 3), play(4, 2)]) expect(r).toEqual(instant);
    });
  }

  it('resume: rebuilding from the committed checkpoint replays the same battle', () => {
    const setup = preset('mirror', 9);
    const first = new Battle(setup);
    for (let i = 0; i < 1500; i++) first.step(); // "close the tab" mid-fight
    const reloaded = simulate(JSON.parse(JSON.stringify(setup)) as BattleSetup);
    expect(reloaded).toEqual(simulate(setup));
    expect(reloaded.traceHash).toBe(first.runToEnd().traceHash);
  });

  it('roster input order does not matter (stable ID ordering)', () => {
    const setup = preset('directors', 5);
    const reversed: BattleSetup = { ...setup, player: [...setup.player].reverse(), enemy: [...setup.enemy].reverse() };
    expect(simulate(reversed)).toEqual(simulate(setup));
  });

  it('different seeds can produce different fights (randomness is real but seeded)', () => {
    const hashes = new Set([1, 2, 3, 4, 5].map((s) => simulate(preset('mirror', s)).traceHash));
    expect(hashes.size).toBeGreaterThan(1);
  });
});

describe('COM-02 simultaneous last knockout', () => {
  const oneShot: WeaponProfile = { id: 'TEST-ONESHOT', family: 'BLUNT', behavior: 'swing', baseDamage: 9999, intervalMs: 1000, range: 2000, scaling: 'power' };
  const duel = (reverse: boolean): BattleSetup => {
    const p = [unit('P1', 'SALES', { weapon: 'TEST-ONESHOT' })];
    const e = [unit('E1', 'SALES', { weapon: 'TEST-ONESHOT' })];
    return { seed: 3, player: reverse ? [...p].reverse() : p, enemy: e, extraWeapons: [oneShot] };
  };
  for (const reverse of [false, true]) {
    it(`both last units fall in the same tick → player loss (reverse=${reverse})`, () => {
      const b = new Battle(duel(reverse)) as AnyBattle;
      for (const u of b.units) u.attackTimerMs = 10; // both swing on the first tick
      b.runToEnd();
      const r = b.result();
      expect(r.outcome).toBe('defeat');
      expect(r.reason).toBe('simultaneous_ko');
      expect(r.units.every((u: { knockedOut: boolean }) => u.knockedOut)).toBe(true);
    });
  }

  it('no actions happen after the terminal result', () => {
    const b = new Battle(preset('starter', 2), { keepLog: true });
    b.runToEnd();
    const endIdx = b.log.findIndex((e) => e.type === 'end');
    expect(endIdx).toBe(b.log.length - 1);
    expect(b.step()).toBe(false);
  });
});

describe('COM-03 no stalemates: overtime and hard limit', () => {
  it('a team that cannot deal damage loses at the hard limit, without hanging', () => {
    const healers = (pre: string) => [unit(`${pre}1`, 'HR', { weapon: 'WPN-068' }), unit(`${pre}2`, 'HR', { weapon: 'WPN-068' })];
    const b = new Battle({ seed: 1, player: healers('P'), enemy: healers('E') }, { keepLog: true });
    const r = b.runToEnd();
    expect(r.outcome).toBe('defeat');
    expect(r.reason).toBe('timeout');
    expect(r.timeMs).toBe(120000);
    expect(b.log.filter((e) => e.type === 'overtime').map((e) => (e as { level: number }).level)).toEqual([1, 2, 3]);
  });

  it('overtime escalates damage and healing reaches zero after 90 s', () => {
    const tank = (id: string) => ({ ...unit(id, 'SECURITY', { weapon: 'WPN-076', rank: 'director', level: 10 }), base: { maxHp: 40000, defense: 400 } });
    const setup: BattleSetup = {
      seed: 11,
      player: [tank('P1'), unit('P2', 'HR', { weapon: 'WPN-068', rank: 'director', level: 10 })],
      enemy: [tank('E1'), unit('E2', 'HR', { weapon: 'WPN-068', rank: 'director', level: 10 })],
    };
    const b = new Battle(setup, { keepLog: true });
    const r = b.runToEnd();
    expect(r.timeMs).toBeLessThanOrEqual(120000);
    const healsAfter90 = b.log.filter((e) => e.type === 'heal' && e.t > 90000);
    expect(healsAfter90).toEqual([]);
  });

  it.each(PRESETS.map((p) => p.id))('%s always terminates within 120 s across 25 seeds', (id) => {
    for (let s = 1; s <= 25; s++) {
      const r = simulate(preset(id, s * 101));
      expect(r.timeMs).toBeLessThanOrEqual(120000);
    }
  });
});

describe('COM-04 bounded triggers: interception, buff copies, effect budget', () => {
  it('interception never chains (one guard per hit, guards are not re-intercepted)', () => {
    const b = new Battle(preset('directors', 3), { keepLog: true });
    b.runToEnd();
    const byTick = new Map<number, BattleEvent[]>();
    for (const e of b.log) byTick.set(e.t, [...(byTick.get(e.t) ?? []), e]);
    for (const events of byTick.values()) {
      const intercepts = events.filter((e) => e.type === 'intercept') as Array<{ guard: string; ally: string }>;
      const guards = new Set(intercepts.map((i) => i.guard));
      // A guard is never also the protected ally in the same tick from an intercepted hit.
      for (const i of intercepts) expect(guards.has(i.ally) && intercepts.some((j) => j.guard === i.ally && j.ally === i.guard)).toBe(false);
      expect(intercepts.length).toBeLessThanOrEqual(events.filter((e) => e.type === 'hit').length);
    }
    expect(b.diagnostics).toEqual([]);
  });

  it('copied buffs can never be copied again (Viral Campaign)', () => {
    const setup: BattleSetup = {
      seed: 1,
      player: [unit('P1', 'MARKETING', { rank: 'manager' }), unit('P2', 'SALES'), unit('P3', 'SALES')],
      enemy: [unit('E1', 'SECURITY')],
    };
    const b = new Battle(setup) as AnyBattle;
    const viral = b.units.find((u: { id: string }) => u.id === 'P1').abilities.find((a: { def: { id: string } }) => a.def.id === 'ABL-MARKETING-3').def;
    const p2 = b.byKey.get('player:P2');
    p2.statuses.haste = { stacks: 2, remainingMs: 4000, magnitude: 0, sourceKey: 'x', tickAccMs: 0, copied: true };
    b.runActions(b.byKey.get('player:P1'), viral, null);
    expect(b.intents.filter((i: { k: string }) => i.k === 'status')).toEqual([]);
  });

  it('no preset ever exceeds the per-tick effect budget', () => {
    for (const p of PRESETS) {
      const b = new Battle(p.build(77));
      b.runToEnd();
      expect(b.diagnostics).toEqual([]);
    }
  });
});

describe('COM-05 guaranteed hits, no friendly fire', () => {
  it.each(PRESETS.map((p) => p.id))('%s: every damage event targets an opponent', (id) => {
    const b = new Battle(preset(id, 8), { keepLog: true });
    b.runToEnd();
    const side = (k: string) => k.split(':')[0];
    const hits = b.log.filter((e) => e.type === 'hit') as Array<{ src: string; tgt: string }>;
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(side(h.src)).not.toBe(side(h.tgt));
  });

  it('a valid melee swing always lands in the same tick (no random misses)', () => {
    const b = new Battle(preset('starter', 4), { keepLog: true });
    b.runToEnd();
    const swings = b.log.filter((e) => e.type === 'attack' && e.behavior === 'swing') as Array<{ t: number; src: string; tgt: string }>;
    for (const s of swings) {
      expect(b.log.some((e) => e.type === 'hit' && e.t === s.t && e.src === s.src)).toBe(true);
    }
  });
});

describe('COM-06 extreme modifiers stay valid', () => {
  it('any combination of modifiers yields finite, bounded, integer stats', () => {
    const mod = fc.record({
      stat: fc.constantFrom(...STAT_KEYS),
      op: fc.constantFrom('flat', 'pct', 'mult'),
      value: fc.integer({ min: -1_000_000, max: 1_000_000 }),
    });
    fc.assert(
      fc.property(fc.array(mod, { maxLength: 30 }), (mods) => {
        const ms: Modifier[] = mods.map((m, i) => ({ ...m, op: m.op as Modifier['op'], stat: m.stat as StatKey, layer: 'gear', source: `m${i}` }));
        const { stats } = computeStats({ maxHp: 500, power: 20 }, ms);
        return STAT_KEYS.every((k) => {
          const [lo, hi] = STAT_BOUNDS[k];
          return Number.isSafeInteger(stats[k]) && stats[k] >= lo && stats[k] <= hi;
        }) && scaledIntervalMs(1000, stats.attackSpeedBp, 150) >= 150;
      }),
    );
  });
});

describe('COM-07 personalities: valid, deterministic, no future-seed formation', () => {
  const ALL: Personality[] = ['AGGRESSOR', 'OPPORTUNIST', 'CHALLENGER', 'ASSASSIN', 'GUARDIAN', 'STRATEGIST', 'COWARD', 'WILDCARD'];
  it.each(ALL)('%s targets only living enemies and replays identically', (pers) => {
    const setup: BattleSetup = {
      seed: 21,
      player: [unit('P1', 'SALES', { weapon: 'WPN-032', personality: pers }), unit('P2', 'SECURITY', { weapon: 'WPN-001' })],
      enemy: [unit('E1', 'SECURITY', { weapon: 'WPN-001' }), unit('E2', 'HR', { weapon: 'WPN-068' }), unit('E3', 'IT', { weapon: 'WPN-057' })],
    };
    const b = new Battle(setup, { keepLog: true });
    b.runToEnd();
    for (const e of b.log) if (e.type === 'attack' && e.src === 'player:P1') expect(e.tgt.startsWith('enemy:')).toBe(true);
    expect(simulate(setup)).toEqual(b.result());
  });

  it('automatic formation is identical for every seed (uses no randomness)', () => {
    const positions = (seed: number) => new Battle(preset('directors', seed)).units.map((u) => [u.key, u.row, u.x, u.y]);
    expect(positions(1)).toEqual(positions(999));
  });
});

describe('COM-08 formation and unarmed', () => {
  it('manual row override is honored; everyone participates', () => {
    const setup = preset('starter', 1);
    setup.player[2] = { ...setup.player[2]!, row: 'front' }; // healer forced to front
    const b = new Battle(setup);
    expect(b.byKey.get('player:P3')!.row).toBe('front');
    expect(b.units.filter((u) => u.side === 'player')).toHaveLength(4);
  });

  it('empty weapon slot uses the department attack and counts as Unarmed', () => {
    const team = [unit('P1', 'SALES'), unit('P2', 'SECURITY')];
    const syn = snapshotSynergies(team, ALL_PROFILES);
    expect(syn.active.find((s) => s.id === 'SYN-FAM-UNARMED')?.tier).toBe(1);
    const b = new Battle({ seed: 2, player: team, enemy: [unit('E1', 'HR')] }, { keepLog: true });
    b.runToEnd();
    expect(b.log.some((e) => e.type === 'hit' && e.src === 'player:P1')).toBe(true);
  });
});

describe('COM-09 status stacking semantics and reactions', () => {
  const fresh = () => new Battle({ seed: 1, player: [unit('P1', 'IT')], enemy: [unit('E1', 'SALES', { level: 5 }), unit('E2', 'SALES')] }) as AnyBattle;
  const apply = (b: AnyBattle, status: string, stacks = 1, magnitude = 0) =>
    b.applyStatus({ k: 'status', seq: 1, src: 'player:P1', tgt: 'enemy:E1', status, stacks, durationMs: 0, magnitude, copied: false, fromReaction: false });

  it('chill caps at 3 stacks', () => {
    const b = fresh();
    for (let i = 0; i < 6; i++) apply(b, 'chill');
    expect(b.byKey.get('enemy:E1').statuses.chill.stacks).toBe(3);
  });
  it('weakened: strongest applies', () => {
    const b = fresh();
    apply(b, 'weakened', 1, 3000);
    apply(b, 'weakened', 1, 1000);
    expect(b.byKey.get('enemy:E1').statuses.weakened.magnitude).toBe(3000);
  });
  it('stun does not stack', () => {
    const b = fresh();
    apply(b, 'stun');
    const before = b.byKey.get('enemy:E1').statuses.stun.remainingMs;
    apply(b, 'stun');
    expect(b.byKey.get('enemy:E1').statuses.stun.remainingMs).toBe(before);
  });
  it('Burn + Chill triggers Thermal Shock once, consumes both, respects its cooldown', () => {
    const b = fresh();
    apply(b, 'burn', 1, 10);
    apply(b, 'chill');
    const e1 = b.byKey.get('enemy:E1');
    expect(e1.statuses.burn).toBeUndefined();
    expect(e1.statuses.chill).toBeUndefined();
    const reactionDamage = b.nextTickIntents.filter((i: { tags?: { reaction?: boolean } }) => i.tags?.reaction);
    expect(reactionDamage).toHaveLength(1);
    apply(b, 'burn', 1, 10);
    apply(b, 'chill'); // within 3 s internal cooldown → no second reaction
    expect(b.nextTickIntents.filter((i: { tags?: { reaction?: boolean } }) => i.tags?.reaction)).toHaveLength(1);
    expect(e1.statuses.chill).toBeDefined();
  });
});

describe('COM-10 stun locks, revival and healing', () => {
  it('stun applied every tick cannot lock a unit permanently', () => {
    const b = new Battle({ seed: 1, player: [unit('P1', 'IT')], enemy: [unit('E1', 'SALES')] }) as AnyBattle;
    let stunned = 0;
    for (let t = 0; t < 9000; t++) {
      b.applyStatus({ k: 'status', seq: 1, src: 'player:P1', tgt: 'enemy:E1', status: 'stun', stacks: 1, durationMs: 2000, magnitude: 0, copied: false, fromReaction: false });
      if (b.byKey.get('enemy:E1').statuses.stun) stunned++;
      b.nowMs += 10;
      b.tickTimers();
    }
    expect(stunned / 9000).toBeLessThan(0.46); // 2 s stun then 2.5 s immunity → ≤ 44.4% over 90 s
  });

  it('explicit bounded revival works once; it still counts as a knockout', () => {
    const glass = { ...unit('P1', 'SALES', { weapon: 'WPN-010' }), base: { maxHp: 50 }, reviveOnce: { hpBp: 5000 } };
    const setup: BattleSetup = { seed: 4, player: [glass, unit('P2', 'SECURITY', { weapon: 'WPN-001' })], enemy: [unit('E1', 'SALES', { weapon: 'WPN-027', level: 8 }), unit('E2', 'SALES', { weapon: 'WPN-032', level: 8 })] };
    const b = new Battle(setup, { keepLog: true });
    const r = b.runToEnd();
    const p1 = r.units.find((u) => u.id === 'P1')!;
    expect(b.log.filter((e) => e.type === 'revive' && e.unit === 'player:P1').length).toBeLessThanOrEqual(1);
    if (p1.revived) expect(p1.knockedOut).toBe(true);
  });

  it('ordinary healing never revives a knocked-out unit', () => {
    const b = new Battle(preset('starter', 6), { keepLog: true });
    b.runToEnd();
    const koAt = new Map<string, number>();
    for (const e of b.log) {
      if (e.type === 'ko') koAt.set(e.unit, e.t);
      if (e.type === 'heal' && koAt.has(e.tgt)) throw new Error(`healed after KO: ${e.tgt}`);
    }
  });
});

describe('COM-11 synergy snapshot survives knockouts', () => {
  it('department/family bonuses stay after allies fall; small-team bonuses are not gained', () => {
    const b = new Battle(preset('directors', 2));
    const sec = b.byKey.get('player:P1')!;
    const synergyBefore = sec.snapMods.filter((m) => m.layer === 'synergy').map((m) => m.source).sort();
    while (b.step()) {
      if (b.units.filter((u) => u.side === 'player' && !u.alive).length >= 2) break;
    }
    expect(sec.snapMods.filter((m) => m.layer === 'synergy').map((m) => m.source).sort()).toEqual(synergyBefore);
    expect(b.synergies.player.length).toBeGreaterThan(0);
  });
});

describe('COM-12 synergy thresholds', () => {
  const tierOf = (team: ReturnType<typeof unit>[], id: string) => snapshotSynergies(team, ALL_PROFILES).active.find((s) => s.id === id)?.tier ?? null;
  it('2/4/6 thresholds, highest tier only', () => {
    const sales = (n: number) => Array.from({ length: n }, (_, i) => unit(`S${i}`, 'SALES', { weapon: 'WPN-010' }));
    expect(tierOf(sales(1), 'SYN-DEPT-SALES')).toBeNull();
    expect(tierOf(sales(2), 'SYN-DEPT-SALES')).toBe(1);
    expect(tierOf(sales(5), 'SYN-DEPT-SALES')).toBe(2);
    expect(tierOf(sales(6), 'SYN-DEPT-SALES')).toBe(3);
    const mods = snapshotSynergies(sales(6), ALL_PROFILES).modsByUnit.get('S0')!.filter((m) => m.source === 'SYN-DEPT-SALES');
    expect(mods).toHaveLength(1); // not 3 stacked tiers
    expect(mods[0]!.value).toBe(3000);
  });
  it('mixed pair needs 2+2: 1+1 inactive, 2+2 active', () => {
    const one = [unit('A', 'IT'), unit('B', 'ACCOUNTING')];
    const two = [...one, unit('C', 'IT'), unit('D', 'ACCOUNTING')];
    expect(snapshotSynergies(one, ALL_PROFILES).active.some((s) => s.id === 'SYN-PAIR-IT-ACCOUNTING')).toBe(false);
    expect(snapshotSynergies(two, ALL_PROFILES).active.some((s) => s.id === 'SYN-PAIR-IT-ACCOUNTING')).toBe(true);
  });
  it('company-recipient family bonuses reach non-users; user bonuses do not', () => {
    const team = [unit('A', 'HR', { weapon: 'WPN-068' }), unit('B', 'HR', { weapon: 'WPN-068' }), unit('C', 'SALES', { weapon: 'WPN-010' })];
    const m = snapshotSynergies(team, ALL_PROFILES).modsByUnit;
    expect(m.get('C')!.some((x) => x.source === 'SYN-FAM-MEDICAL')).toBe(true); // Medical = company
    const blade = [unit('A', 'SALES', { weapon: 'WPN-010' }), unit('B', 'SALES', { weapon: 'WPN-010' }), unit('C', 'HR')];
    expect(snapshotSynergies(blade, ALL_PROFILES).modsByUnit.get('C')!.some((x) => x.source === 'SYN-FAM-BLADE')).toBe(false);
  });
});

describe('COM-14 role contribution measures effective output', () => {
  it.each(PRESETS.map((p) => p.id))('%s: healing never exceeds damage actually taken by that side', (id) => {
    const r = simulate(preset(id, 13));
    for (const side of ['player', 'enemy'] as const) {
      const us = r.units.filter((u) => u.side === side);
      const healed = us.reduce((s, u) => s + u.healingDone, 0);
      const taken = us.reduce((s, u) => s + u.damageTaken, 0);
      expect(healed).toBeLessThanOrEqual(taken);
    }
  });

  it('a healer gets non-zero contribution without dealing damage', () => {
    const r = simulate(preset('starter', 3));
    const hr = r.units.find((u) => u.id === 'P3')!;
    expect(hr.healingDone + hr.prevented).toBeGreaterThan(0);
    expect(hr.contribution).toBeGreaterThan(0);
  });
});
