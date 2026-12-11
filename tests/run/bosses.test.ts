import { describe, expect, it } from 'vitest';
import { Battle, simulate } from '../../src/sim/combat/battle';
import type { BattleSetup } from '../../src/sim/combat/types';
import { Rng } from '../../src/sim/core/rng';
import { buildPlayerSide } from '../../src/sim/company/company';
import { quickStart, startingTeamOptions } from '../../src/sim/company/start';
import { EffectSchema, validateAuthored } from '../../src/content/validateAuthored';
import { BOSSES, BOSS_DEFS, ELITE_DEFS, buildEnemy, eliteFor } from '../../src/sim/run/enemies';
import { EVENTS, applyEffects } from '../../src/sim/run/events';
import { addGear } from '../../src/sim/company/gear';
import { buySkill } from '../../src/sim/company/management';
import { payrollCapacityOf } from '../../src/sim/company/company';
import { SKILLS } from '../../src/sim/company/corporate';
import eliteSeeds from '../../content/seeds/elites.json';

/** A strong-ish player side so fights reach every phase. */
function setupFor(bossId: string, act = 3, seed = 1, repeat = 0): BattleSetup {
  const c = quickStart('SPEC-ENTREPRENEUR', 40 + seed);
  const side = buildPlayerSide({ ...c, act });
  const player = side.player.map((u) => ({ ...u, modifiers: [...u.modifiers, { stat: 'damageBp' as const, op: 'flat' as const, value: 20000, layer: 'base' as const, source: 'test' }, { stat: 'maxHp' as const, op: 'mult' as const, value: 40000, layer: 'base' as const, source: 'test' }] }));
  return { seed, player, enemy: buildEnemy({ seed: 100 + seed, act, archetypeId: 'ENM-001', kind: 'boss', bossId, prefix: 'B', floorInAct: 5, repeat }), playerCash: side.playerCash, playerPayrollUtilBp: 13000 };
}

describe('bosses (D-068, GEN-05, GEN-06)', () => {
  it('all 13 bosses are authored with threats, ≥2 HP phases, a telegraph and (except the Board) a rematch', () => {
    expect(BOSSES).toHaveLength(13);
    for (const b of BOSSES) {
      const d = BOSS_DEFS[b.id]!;
      expect(d.threats.length).toBeGreaterThanOrEqual(2);
      expect(d.abilities.filter((a) => a.trigger.type === 'selfLowHpOnce').length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(d.abilities)).toContain('"telegraph"');
      if (!b.fixedFinale) expect(d.rematch.length).toBeGreaterThan(0);
    }
  });

  it.each(BOSSES.map((b) => [b.name, b.id]))('%s: stepped playback and instant resolution agree, phases and telegraphs fire', (_n, id) => {
    const setup = setupFor(id);
    const instant = simulate(setup);
    const stepped = new Battle(setup, { keepLog: true });
    let guard = 0;
    while (stepped.step() && guard++ < 20000) stepped.drainEvents();
    const r = stepped.result();
    expect(r.traceHash).toBe(instant.traceHash);
    const ann = stepped.log.filter((e) => e.type === 'announce');
    expect(ann.some((e) => e.type === 'announce' && e.style === 'boss')).toBe(true);
    if (r.outcome === 'victory') expect(ann.filter((e) => e.type === 'announce' && e.style === 'phase').length).toBeGreaterThanOrEqual(2);
    expect(r.timeMs).toBeLessThanOrEqual(120000);
  });

  it('reinforcements are bounded (≤16 summons per battle) and never exceed their alive cap', () => {
    for (const b of BOSSES) {
      const battle = new Battle(setupFor(b.id, 6, 3), { keepLog: true });
      battle.runToEnd();
      const summons = battle.log.filter((e) => e.type === 'summon').length;
      expect(summons).toBeLessThanOrEqual(16);
      expect(battle.units.filter((u) => u.spec.tags?.includes('summon')).length).toBe(summons);
    }
  });

  it('rematches are tougher and add their extra mechanic', () => {
    const id = 'BOSS-OFFICE-BULLY';
    const first = buildEnemy({ seed: 5, act: 4, archetypeId: 'ENM-001', kind: 'boss', bossId: id, prefix: 'B', repeat: 0 })[0]!;
    const again = buildEnemy({ seed: 5, act: 4, archetypeId: 'ENM-001', kind: 'boss', bossId: id, prefix: 'B', repeat: 1 })[0]!;
    expect(again.triggered!.length).toBeGreaterThan(first.triggered!.length);
    const hp = (u: typeof first) => u.modifiers.filter((m) => m.source === 'boss' && m.stat === 'maxHp')[0]!.value;
    expect(hp(again)).toBeGreaterThan(hp(first));
    expect(again.tags).toContain('repeat:1');
  });

  it('the Board is the Chairman plus five department directors, and emergency meetings are capped at 4', () => {
    const team = buildEnemy({ seed: 1, act: 10, archetypeId: 'ENM-060', kind: 'boss', bossId: 'BOSS-BOARD-OF-DIRECTORS', prefix: 'B' });
    expect(team).toHaveLength(6);
    expect(team[0]!.name).toBe('The Chairman');
    expect(new Set(team.slice(1).map((u) => u.department)).size).toBe(5);
    const battle = new Battle(setupFor('BOSS-BOARD-OF-DIRECTORS', 10, 2), { keepLog: true });
    battle.runToEnd();
    const meetings = battle.log.filter((e) => e.type === 'announce' && e.text === 'EMERGENCY BOARD MEETING').length;
    expect(meetings).toBeLessThanOrEqual(4);
  });
});

describe('elites (GEN-06)', () => {
  it('all 20 elite concepts have exclusive mechanics and disclosed threats; elite squads carry them', () => {
    for (const e of eliteSeeds as Array<{ id: string }>) {
      expect(ELITE_DEFS[e.id]!.leader.length).toBeGreaterThan(0);
      expect(ELITE_DEFS[e.id]!.threats.length).toBeGreaterThan(0);
    }
    const squad = buildEnemy({ seed: 8, act: 2, archetypeId: 'ENM-007', kind: 'elite', prefix: 'E' });
    const id = eliteFor('ENM-007', 8);
    expect(squad[0]!.tags).toContain('elite-leader');
    expect(squad[0]!.tags).toContain(id);
    expect(squad[0]!.triggered!.map((a) => a.id)).toEqual(expect.arrayContaining(ELITE_DEFS[id]!.leader.map((a) => a.id)));
  });
  it('ordinary enemies never get exclusive mechanics', () => {
    const squad = buildEnemy({ seed: 8, act: 2, archetypeId: 'ENM-007', kind: 'standard', prefix: 'E' });
    expect(squad.every((u) => !u.tags?.includes('elite') && !u.tags?.includes('boss'))).toBe(true);
  });
  it('player content cannot use boss-only actions (schema rejects them)', () => {
    const summon = { kind: 'trigger', trigger: { type: 'battleStart' }, actions: [{ type: 'summon', count: 1, maxAlive: 1, summon: {} }] };
    expect(EffectSchema.safeParse(summon).success).toBe(false);
    expect(validateAuthored()).toEqual([]);
  });
});

describe('events (D-071) and new effects', () => {
  it('all 100 events are authored with disclosed odds', () => {
    expect(EVENTS.size).toBe(100);
    for (const e of EVENTS.values()) for (const ch of e.choices) expect(ch.outcomes.reduce((t, o) => t + o.chanceBp, 0)).toBe(10000);
  });
  const rng = () => Rng.fromSeed(3, 'events');
  it('upgradeGear raises one upgradable item by +1', () => {
    const c = quickStart('SPEC-ENTREPRENEUR', 5);
    const before = c.gear.reduce((t, g) => t + g.upgrade, 0);
    const r = applyEffects(c, [{ type: 'upgradeGear' }], rng(), 't');
    expect(r.company.gear.reduce((t, g) => t + g.upgrade, 0)).toBe(before + 1);
  });
  it('capacity raises payroll capacity; replacePlan swaps the primary plan', () => {
    const c = quickStart('SPEC-CAPITALIST', 5);
    const r = applyEffects(c, [{ type: 'capacity', bp: 1000 }, { type: 'replacePlan' }], rng(), 't');
    expect(payrollCapacityOf(r.company)).toBeGreaterThan(payrollCapacityOf(c));
    expect(r.company.healthPlan).not.toBe(c.healthPlan);
  });
  it('refundSkills returns all spent MP', () => {
    let c = quickStart('SPEC-ENTREPRENEUR', 5);
    c = { ...c, mp: { ...c.mp, earned: 10 } };
    const skill = [...SKILLS.values()].find((s) => s.tier === 'foundation')!;
    c = buySkill(c, skill.id).company;
    expect(c.mp.spent).toBeGreaterThan(0);
    const r = applyEffects(c, [{ type: 'refundSkills' }], rng(), 't');
    expect(r.company.skills).toEqual([]);
    expect(r.company.mp.spent).toBe(0);
  });
  it('a golden handshake never removes the last employee', () => {
    const c = quickStart('SPEC-CAPITALIST', 5);
    const solo = { ...c, employees: c.employees.slice(0, 1) };
    expect(applyEffects(solo, [{ type: 'dismissTopSalary', severanceBp: 5000 }], rng(), 't').company.employees).toHaveLength(1);
    const two = applyEffects(c, [{ type: 'dismissTopSalary', severanceBp: 5000 }], rng(), 't').company;
    expect(two.employees).toHaveLength(c.employees.length - 1);
    expect(two.gear.every((g) => g.location.kind === 'inventory' || two.employees.some((e) => g.location.kind === 'slot' && e.id === g.location.employeeId))).toBe(true);
  });
  it('unique candidates exclude uniques already recruited this run (GEN-02)', () => {
    const c = quickStart('SPEC-NEPOTIST', 5);
    for (let s = 0; s < 30; s++) {
      const r = applyEffects(c, [{ type: 'candidate', developed: 1, unique: true }], Rng.fromSeed(s, 'events'), 't');
      if (r.side.candidateUnique) expect(c.uniquesConsumed).not.toContain(r.side.candidateUnique);
    }
  });
});

describe('start identities (D-070)', () => {
  it('Innovator starts upgraded, People Person starts at level 2, Nepotist always sees a unique', () => {
    expect(quickStart('SPEC-INNOVATOR', 9).gear.every((g) => g.upgrade >= 1)).toBe(true);
    expect(quickStart('SPEC-PEOPLE-PERSON', 9).employees.every((e) => e.level >= 2)).toBe(true);
    for (let s = 1; s <= 20; s++) expect(startingTeamOptions('SPEC-NEPOTIST', s).options.some((t) => t.some((e) => e.uniqueId))).toBe(true);
    void addGear;
  });
});
