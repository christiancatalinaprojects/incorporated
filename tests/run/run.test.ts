import { describe, expect, it } from 'vitest';
import { Rng, hashString } from '../../src/sim/core/rng';
import { quickStart, MANAGEMENT_SPECS } from '../../src/sim/company/start';
import { generateAct, validateAct, chooseBoss } from '../../src/sim/run/generator';
import { ARCHETYPES, BOSSES, buildEnemy } from '../../src/sim/run/enemies';
import { EVENTS, applyEffects, pickEvent, resolveEventChoice, incidentChanceBp } from '../../src/sim/run/events';
import * as R from '../../src/sim/run/run';
import { botStep, autoplay } from '../../src/sim/run/bot';
import { serializeRun, deserializeRun } from '../../src/sim/run/save';
import { auditBalance } from '../../src/sim/economy/ledger';
import { auditOwnership } from '../../src/sim/company/company';
import { simulate } from '../../src/sim/combat/battle';

const start = (seed = 11, spec = 'SPEC-ENTREPRENEUR') => R.newRun(quickStart(spec, seed), seed);

function advanceTo(run: R.RunState, pred: (r: R.RunState) => boolean, max = 3000): R.RunState {
  let r = run;
  for (let i = 0; i < max && !pred(r) && r.phase !== 'gameOver' && r.phase !== 'victory'; i++) r = botStep(r, 'reasonable');
  return r;
}

describe('act generator (GEN-01, GEN-05)', () => {
  it('act 1 always opens at the Staffing Agency (D-061)', () => {
    for (let s = 0; s < 300; s++) expect(generateAct(Rng.fromSeed(s, 'encounters'), 1, []).floors[0]!.type).toBe('agency');
  });
  it('every sampled layout is valid: 4 non-boss floors, ≥2 combat, ≥1 shop, boss on the fifth', () => {
    for (let s = 0; s < 3000; s++) {
      const act = 1 + (s % 10);
      const p = generateAct(Rng.fromSeed(s, 'encounters'), act, []);
      expect(validateAct(p)).toEqual([]);
      expect(p.floors.map((f) => f.floor)).toEqual([1, 2, 3, 4, 5].map((k) => (act - 1) * 5 + k));
    }
  });
  it('Board of Directors is fixed at act 10 and only there', () => {
    const board = BOSSES.find((b) => b.fixedFinale)!.id;
    for (let s = 0; s < 200; s++) {
      expect(generateAct(Rng.fromSeed(s, 'encounters'), 10, []).bossId).toBe(board);
      expect(generateAct(Rng.fromSeed(s, 'encounters'), 1 + (s % 9), []).bossId).not.toBe(board);
    }
  });
  it('boss concepts prefer unseen ones; repeats are reported for rematch enhancement', () => {
    const regular = BOSSES.filter((b) => !b.fixedFinale).map((b) => b.id);
    const fresh = chooseBoss(Rng.fromSeed(3, 'boss'), 4, regular.slice(1));
    expect(fresh.bossId).toBe(regular[0]);
    expect(fresh.repeat).toBe(0);
    const rep = chooseBoss(Rng.fromSeed(3, 'boss'), 4, regular);
    expect(rep.repeat).toBe(1);
  });
  it('generation is deterministic per seed', () => {
    expect(generateAct(Rng.fromSeed(9, 'encounters'), 3, [])).toEqual(generateAct(Rng.fromSeed(9, 'encounters'), 3, []));
  });
});

describe('enemies (GEN-06)', () => {
  it('builds real companies with real gear, scaled by act; bosses carry the boss tag', () => {
    const a1 = buildEnemy({ seed: 1, act: 1, archetypeId: 'ENM-001', kind: 'standard', prefix: 'E' });
    const a9 = buildEnemy({ seed: 1, act: 9, archetypeId: [...ARCHETYPES.values()].find((x) => x.environment === 'ENV-SECRET-LABS')?.id ?? 'ENM-050', kind: 'standard', prefix: 'E' });
    expect(a1.length).toBeGreaterThan(0);
    expect(a9.length).toBeGreaterThan(a1.length);
    expect(a1.every((u) => u.weaponId)).toBe(true);
    expect(Math.max(...a9.map((u) => u.level))).toBeGreaterThan(Math.max(...a1.map((u) => u.level)));
    const boss = buildEnemy({ seed: 1, act: 2, archetypeId: 'ENM-007', kind: 'boss', bossId: BOSSES[1]!.id, prefix: 'B' });
    expect(boss[0]!.tags).toContain('boss');
    expect(boss[0]!.name).toBe(BOSSES[1]!.name);
  });
  it('is deterministic per seed', () => {
    const f = () => buildEnemy({ seed: 77, act: 4, archetypeId: 'ENM-020', kind: 'elite', prefix: 'E' });
    expect(f()).toEqual(f());
  });
});

describe('events and incidents (GEN-04, ECO-004)', () => {
  it('every authored choice discloses odds that sum to 100%', () => {
    expect(EVENTS.size).toBeGreaterThanOrEqual(20);
    for (const e of EVENTS.values()) for (const ch of e.choices) expect(ch.outcomes.reduce((s, o) => s + o.chanceBp, 0)).toBe(10000);
  });
  it('major events never repeat; with none eligible a generic falls back', () => {
    const majors = [...EVENTS.values()].filter((e) => e.repetition === 'major').map((e) => e.id);
    const all = [...EVENTS.keys()];
    for (let s = 0; s < 200; s++) {
      const id = pickEvent(Rng.fromSeed(s, 'events'), 'ENV-STARTUP-INCUBATOR', majors);
      expect(majors).not.toContain(id);
    }
    expect(pickEvent(Rng.fromSeed(1, 'events'), 'ENV-NOWHERE', all)).not.toBeNull();
  });
  it('optional costs never overdraw', () => {
    const c = { ...quickStart('SPEC-ENTREPRENEUR', 1) };
    const broke = { ...c, ledger: { ...c.ledger, balance: 0, entries: [], keys: new Set<string>() } };
    const r = resolveEventChoice(broke, 'EVT-006', 'lunch');
    expect(r.ok).toBe(false);
  });
  it('a delayed consequence whose target left resolves validly (no crash, no ghost strike)', () => {
    const c = quickStart('SPEC-ENTREPRENEUR', 2);
    const gone = 'EMP-999';
    const r = applyEffects(c, [{ type: 'strike', target: `id:${gone}` }], Rng.fromSeed(1, 'events'), 'test');
    expect(r.company.employees.map((e) => e.strikes)).toEqual(c.employees.map((e) => e.strikes));
  });
  it('incident risk is bounded and disclosed', () => {
    const c = quickStart('SPEC-ENTREPRENEUR', 2);
    const p = incidentChanceBp(c);
    expect(p).toBeGreaterThanOrEqual(0);
    expect(p).toBeLessThanOrEqual(2500);
  });
});

describe('run state machine (RUN-01..03, ECO-05)', () => {
  it('a bot can play floors in order; ledger and ownership stay consistent', () => {
    let run = start();
    run = advanceTo(run, (r) => r.company.floor >= 6 && r.phase === 'elevator');
    expect(auditBalance(run.company.ledger)).toBe(run.company.ledger.balance);
    expect(auditOwnership(run.company)).toEqual([]);
    if (run.phase !== 'gameOver') expect(run.company.floor).toBe(6);
  });
  it('a committed battle is idempotent and replay must match the simulation', () => {
    let run = advanceTo(start(), (r) => r.phase === 'encounter');
    const setup = R.battleSetup(run);
    const replay = simulate(setup);
    const once = R.fight(run, replay);
    expect(once.completedEncounters).toContain(run.battle!.key);
    expect(() => R.fight(run, { ...replay, traceHash: 'tampered' })).toThrow(/diverged/);
    const again = R.fight({ ...once, phase: 'encounter' }, replay);
    expect(again.company.ledger.balance).toBe(once.company.ledger.balance);
  });
  it('defeat is terminal immediately: no rewards, no further actions (RUN-02)', () => {
    let run = advanceTo(start(5, 'SPEC-CAPITALIST'), (r) => r.phase === 'encounter');
    const weak = { ...run, company: { ...run.company, employees: run.company.employees.map((e) => ({ ...e, hpBp: 1 })) } };
    const setup = R.battleSetup(weak);
    expect(simulate(setup).outcome).toBe('defeat');
    const after = R.fight(weak);
    expect(after.phase).toBe('gameOver');
    expect(after.company.ledger.balance).toBe(weak.company.ledger.balance);
    expect(after.completedEncounters.length).toBe(weak.completedEncounters.length + 1);
    expect(() => R.enterFloor(after)).toThrow();
  });
  it('an optional elite is its own encounter: no second floor accrual or floor MP (RUN-03)', () => {
    let run = advanceTo(start(21), (r) => r.phase === 'eliteOffer', 4000);
    expect(run.phase).toBe('eliteOffer');
    const accruals = run.company.payroll.length;
    const mp = run.company.mp.earned;
    const taken = R.answerEliteOffer(run, true);
    expect(taken.phase).toBe('encounter');
    expect(taken.battle!.optional).toBe(true);
    const fought = R.fight(taken);
    expect(fought.company.payroll.length).toBe(accruals);
    expect(fought.company.mp.earned).toBe(mp);
  });
  it('payday settles once before the act clears; victory only after settlement (ECO-05)', () => {
    // Payday flow is tested independently of boss balance: the boss meeting is swapped for an
    // ordinary squad on the same boss floor (the floor plan still says 'boss', so payday follows).
    let run = start(8);
    for (let i = 0; i < 3000 && run.phase !== 'payday' && run.phase !== 'gameOver'; i++) {
      if (run.phase === 'encounter' && run.battle?.kind === 'boss') run = { ...run, battle: { ...run.battle, kind: 'standard', bossId: null } };
      run = botStep(run, 'reasonable');
    }
    expect(run.phase).toBe('payday');
    const paid = R.settlePayday(run);
    expect(['elevator', 'emergency', 'gameOver']).toContain(paid.phase);
    expect(() => R.settlePayday(paid)).toThrow();
  });
  it('full autoplay terminates in a terminal state with a consistent ledger', () => {
    for (const spec of MANAGEMENT_SPECS.slice(0, 3)) {
      const run = autoplay(start(31, spec), 'reasonable', 6000);
      expect(['gameOver', 'victory']).toContain(run.phase);
      expect(auditBalance(run.company.ledger)).toBe(run.company.ledger.balance);
      expect(run.outcome).not.toBeNull();
    }
  });
});

describe('saves (SAV-01/03/04/05/07)', () => {
  it('round-trips at every step of an autoplay without divergence', () => {
    let a = start(13);
    let b = start(13);
    for (let i = 0; i < 120 && a.phase !== 'gameOver' && a.phase !== 'victory'; i++) {
      a = botStep(a, 'reasonable');
      const loaded = deserializeRun(serializeRun(botStep(b, 'reasonable')));
      expect(loaded.ok).toBe(true);
      b = (loaded as { ok: true; run: R.RunState }).run;
      expect(b.company.ledger.balance).toBe(a.company.ledger.balance);
      expect(b.phase).toBe(a.phase);
      expect(b.company.floor).toBe(a.company.floor);
    }
  });
  it('closing mid-encounter and reloading gives the same committed outcome (SAV-03)', () => {
    const run = advanceTo(start(17), (r) => r.phase === 'encounter');
    const direct = R.fight(run);
    const reloaded = deserializeRun(serializeRun(run));
    expect(reloaded.ok).toBe(true);
    const after = R.fight((reloaded as { ok: true; run: R.RunState }).run);
    expect(after.lastResult!.traceHash).toBe(direct.lastResult!.traceHash);
    expect(after.company.ledger.balance).toBe(direct.company.ledger.balance);
  });
  it('pending choices and scheduled consequences survive reload unchanged (SAV-07)', () => {
    let run = advanceTo(start(19), (r) => r.phase === 'shop' || r.phase === 'event');
    run = { ...run, delayed: [...run.delayed, { id: 'd1', dueFloor: run.company.floor + 2, text: 'later', effects: [{ type: 'cash', major: 5 }], source: 'test' }] };
    const back = (deserializeRun(serializeRun(run)) as { ok: true; run: R.RunState }).run;
    expect(back.company.shop).toEqual(run.company.shop);
    expect(back.eventId).toBe(run.eventId);
    expect(back.delayed).toEqual(run.delayed);
  });
  it('rejects corrupt, edited, foreign or future-version saves without partial application (SAV-04)', () => {
    const good = serializeRun(start(3));
    expect(deserializeRun('not json').ok).toBe(false);
    expect(deserializeRun('{"format":"other"}').ok).toBe(false);
    const env = JSON.parse(good);
    expect(deserializeRun(JSON.stringify({ ...env, version: 999 })).ok).toBe(false);
    expect(deserializeRun(JSON.stringify({ ...env, body: env.body.replace('"balance":', '"balance":1') })).ok).toBe(false);
    const forged = JSON.parse(env.body);
    forged.company.ledger.balance += 100000;
    const body = JSON.stringify(forged);
    const res = deserializeRun(JSON.stringify({ ...env, body, checksum: hashString(body) }));
    expect(res.ok).toBe(false);
  });
});

describe('starting teams (D-062)', () => {
  it('every option has distinct departments and a frontline department', async () => {
    const { startingTeamOptions } = await import('../../src/sim/company/start');
    for (const spec of MANAGEMENT_SPECS) for (let seed = 1; seed <= 40; seed++) {
      for (const team of startingTeamOptions(spec, seed).options) {
        const depts = team.map((e) => e.department);
        expect(depts.some((d) => d === 'SALES' || d === 'SECURITY' || d === 'MARKETING')).toBe(true);
        if (!team.some((e) => e.uniqueId)) expect(new Set(depts).size).toBe(depts.length);
      }
    }
  });
});
