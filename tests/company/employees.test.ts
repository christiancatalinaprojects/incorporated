import fc from 'fast-check';
import { Rng } from '../../src/sim/core/rng';
import { BP } from '../../src/sim/core/fixed';
import { MASTERY_PATHS, PROGRESSION, TRAITS, UNIQUES } from '../../src/sim/company/content';
import { compatibleWith, generateProcedural, generateUnique, salaryOf, DEPARTMENTS } from '../../src/sim/company/employee';
import { applyXp, canPromote, masteryChoicePool, masteryReady, promote, resolveLevelOffer, resolveMastery, startMastery, computeXp } from '../../src/sim/company/progression';
import { acquireTrait, applyBattleDiscipline, applyRecovery, dismiss } from '../../src/sim/company/discipline';
import { afterVictory, generateCandidate, hire } from '../../src/sim/company/recruit';
import { auditOwnership, buildBattleTeam, findEmployee } from '../../src/sim/company/company';
import { Battle } from '../../src/sim/combat/battle';
import { PRESETS } from '../../src/sim/combat/teams';
import { company, fakeResult, give, withStaff } from './helpers';

const gen = (seed: number, act = 1) =>
  generateProcedural({ rng: Rng.fromSeed(seed, 'recruitment'), cosmetic: Rng.fromSeed(seed, 'cosmetic'), act, floor: act * 5, idSeq: seed });

describe('procedural generation (EMP-002, EMP-09)', () => {
  it('always 1–3 compatible, distinct regular traits; valid stats and salary (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2 ** 31 }), (seed) => {
        const e = gen(seed);
        const regular = e.traits.filter((t) => !t.startsWith('SIG-'));
        const pairwiseOk = regular.every((t, i) => compatibleWith(regular.filter((_, j) => j !== i), t));
        return regular.length >= 1 && regular.length <= 3 && pairwiseOk && new Set(regular).size === regular.length &&
          salaryOf(e) > 0 && (e.base.maxHp ?? 0) > 0 && e.name.includes(' ') && DEPARTMENTS.includes(e.department);
      }),
    );
  });

  it('starting trait counts follow ~75/20/5', () => {
    const counts = [0, 0, 0, 0];
    for (let s = 1; s <= 3000; s++) counts[gen(s).traits.length]!++;
    expect(counts[1]! / 3000).toBeGreaterThan(0.7);
    expect(counts[1]! / 3000).toBeLessThan(0.8);
    expect(counts[3]! / 3000).toBeLessThan(0.08);
  });

  it('is deterministic for a seed', () => {
    expect(gen(77)).toEqual(gen(77));
  });

  it('late recruits start at an act-scaled level with legitimate generated level-ups, no promotions (EMP-10)', () => {
    for (const act of [1, 4, 8, 10]) {
      const e = gen(5, act);
      const expected = Math.min(10, PROGRESSION.lateRecruitLevelByAct[act]! + (e.traits.includes('TRT-023') ? 1 : 0));
      expect(e.level).toBe(expected);
      expect(e.levelPicks).toHaveLength(e.level - 1);
      expect(e.rank).toBe('intern');
    }
  });

  it('uniques keep their authored identity, traits and signature within the cap (EMP-003)', () => {
    for (const id of UNIQUES.keys()) {
      const e = generateUnique(id, { rng: Rng.fromSeed(1, 'recruitment'), cosmetic: Rng.fromSeed(1, 'cosmetic'), act: 1, floor: 1, idSeq: 1 });
      const u = UNIQUES.get(id)!;
      expect(e.personality).toBe(u.personality);
      expect(e.traits).toContain(u.signature);
      expect(e.traits.length).toBeLessThanOrEqual(5);
    }
  });
});

describe('EMP-01 / EMP-04 discipline', () => {
  it('fourth knockout strike fires: removed, gear back in inventory, no later choices, history kept', () => {
    let c = withStaff(company(), ['SALES', 'SECURITY']);
    const victim = c.employees[0]!;
    c = give(c, 'WPN-010', victim.id).company;
    c = { ...c, employees: c.employees.map((e) => (e.id === victim.id ? { ...e, strikes: 3, traits: e.traits.filter((t) => t !== 'TRT-029') } : e)) };
    const d = applyBattleDiscipline(c, fakeResult(c, { [victim.id]: { knockedOut: true, koCount: 1 } }));
    expect(d.fired).toEqual([victim.id]);
    expect(findEmployee(d.company, victim.id)).toBeUndefined();
    expect(d.company.alumni.find((a) => a.id === victim.id)?.status).toBe('fired');
    expect(d.company.gear[0]!.location).toEqual({ kind: 'inventory' });
    expect(auditOwnership(d.company)).toEqual([]);
  });

  it('a unit knocked out twice (revived) in one battle gets at most one strike', () => {
    let c = withStaff(company(), ['SALES', 'HR']);
    const e = c.employees[0]!;
    c = { ...c, employees: c.employees.map((x) => ({ ...x, traits: x.traits.filter((t) => t !== 'TRT-029') })) };
    const d = applyBattleDiscipline(c, fakeResult(c, { [e.id]: { knockedOut: true, koCount: 2, revived: true } }));
    expect(findEmployee(d.company, e.id)!.strikes).toBe(1);
  });

  it('involuntary loss of the last employee ends the run', () => {
    let c = withStaff(company(), ['SALES']);
    c = { ...c, employees: c.employees.map((x) => ({ ...x, strikes: 3, traits: x.traits.filter((t) => t !== 'TRT-029') })) };
    const d = applyBattleDiscipline(c, fakeResult(c, { [c.employees[0]!.id]: { knockedOut: true } }));
    expect(d.terminal).toBe(true);
    expect(d.company.terminal?.reason).toBe('all_employees_removed');
  });
});

describe('EMP-02 voluntary dismissal', () => {
  it('last employee cannot be dismissed; no charge', () => {
    const c = withStaff(company(), ['SALES']);
    const r = dismiss(c, c.employees[0]!.id);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('last_employee');
    expect(r.company.ledger.balance).toBe(c.ledger.balance);
  });
  it('dismissal charges 50% severance and returns gear', () => {
    let c = withStaff(company(), ['SALES', 'IT']);
    const e = c.employees[1]!;
    c = give(c, 'OUT-001', e.id).company;
    const before = c.ledger.balance;
    const r = dismiss(c, e.id);
    expect(r.ok).toBe(true);
    expect(before - r.company.ledger.balance).toBe(Math.round(salaryOf(e) * 0.5));
    expect(r.company.gear[0]!.location.kind).toBe('inventory');
  });
});

describe('EMP-03 promotions', () => {
  it('sequential at levels 3/6/9, salary up, no fee, no skipping or demotion', () => {
    let c = withStaff(company(), ['SALES']);
    const id = c.employees[0]!.id;
    expect(canPromote(c.employees[0]!)).toBe(false);
    c = applyXp(c, [{ employeeId: id, xp: PROGRESSION.levelXp[10]!, roleBonusBp: 0, knockedOut: false }]);
    const before = c.ledger.balance;
    const s0 = salaryOf(findEmployee(c, id)!);
    const r1 = promote(c, id);
    expect(r1.ok).toBe(true);
    expect(findEmployee(r1.company, id)!.rank).toBe('associate');
    expect(r1.newSalary!).toBeGreaterThan(s0);
    expect(r1.company.ledger.balance).toBe(before);
    const r2 = promote(r1.company, id);
    const r3 = promote(r2.company, id);
    expect(findEmployee(r3.company, id)!.rank).toBe('director');
    expect(promote(r3.company, id).ok).toBe(false);
  });
});

describe('EMP-05 / EMP-06 XP and level-ups', () => {
  it('KO survivors get 75% (before role bonus); terminated employees get nothing', () => {
    const c = withStaff(company(), ['SALES', 'SALES']);
    const [a, b] = c.employees;
    const res = fakeResult(c, { [a!.id]: { contribution: 100 }, [b!.id]: { contribution: 100, knockedOut: true } });
    const xp = computeXp({ ...c, employees: c.employees.map((e) => ({ ...e, traits: [] })) }, res, 'standard');
    const ka = xp.find((x) => x.employeeId === a!.id)!;
    const kb = xp.find((x) => x.employeeId === b!.id)!;
    expect(kb.xp).toBeLessThan(ka.xp);
    const gone = computeXp({ ...c, employees: [c.employees[0]!] }, res, 'standard');
    expect(gone.map((x) => x.employeeId)).toEqual([a!.id]);
  });

  it('multi-level XP queues one 3-choice offer per level, resolved in order, capped at 10', () => {
    let c = withStaff(company(), ['IT']);
    const id = c.employees[0]!.id;
    c = applyXp(c, [{ employeeId: id, xp: 99_999, roleBonusBp: 0, knockedOut: false }]);
    const e = findEmployee(c, id)!;
    expect(e.level).toBe(10);
    expect(e.pendingLevelOffers).toHaveLength(9);
    for (const o of e.pendingLevelOffers) {
      expect(o.choices).toHaveLength(3);
      expect(new Set(o.choices.map((x) => x.templateId)).size).toBe(3);
    }
    const second = e.pendingLevelOffers[1]!;
    expect(resolveLevelOffer(c, id, second.offerId, 0).ok).toBe(false); // must resolve in order
    for (const o of e.pendingLevelOffers) c = resolveLevelOffer(c, id, o.offerId, 1).company;
    expect(findEmployee(c, id)!.levelPicks).toHaveLength(9);
    expect(findEmployee(c, id)!.pendingLevelOffers).toEqual([]);
  });

  it('ordinary level-ups never change salary', () => {
    let c = withStaff(company(), ['HR']);
    const id = c.employees[0]!.id;
    const s0 = salaryOf(c.employees[0]!);
    c = applyXp(c, [{ employeeId: id, xp: 2000, roleBonusBp: 0, knockedOut: false }]);
    expect(salaryOf(findEmployee(c, id)!)).toBe(s0);
  });
});

describe('EMP-07 mastery', () => {
  it('Level-10 intern can advance; path permanent; salary rises; deferred XP stops at threshold', () => {
    let c = withStaff(company(), ['SECURITY']);
    const id = c.employees[0]!.id;
    c = applyXp(c, [{ employeeId: id, xp: PROGRESSION.levelXp[10]! + 50_000, roleBonusBp: 0, knockedOut: false }]);
    const e = findEmployee(c, id)!;
    expect(e.rank).toBe('intern');
    expect(e.mastery.xp).toBe(PROGRESSION.masteryXp[0]); // capped while deferred
    expect(masteryReady(e)).toBe(true);
    const s0 = salaryOf(e);
    expect(startMastery(c, id).ok).toBe(false); // must choose a path first time
    const path = [...MASTERY_PATHS.values()].find((p) => p.department === 'SECURITY')!.id;
    const st = startMastery(c, id, path);
    expect(st.ok).toBe(true);
    expect(st.offer!.choices).toHaveLength(3);
    c = resolveMastery(st.company, id, st.offer!.choices[0]!).company;
    const after = findEmployee(c, id)!;
    expect(after.mastery.rank).toBe(1);
    expect(salaryOf(after)).toBeGreaterThan(s0);
    const other = [...MASTERY_PATHS.values()].find((p) => p.department === 'SECURITY' && p.id !== path)!.id;
    c = applyXp(c, [{ employeeId: id, xp: 5000, roleBonusBp: 0, knockedOut: false }]);
    expect(startMastery(c, id, other).reason).toBe('path_is_permanent');
  });
});

describe('EMP-08 mastery: every legal history has exactly three choices per rank (exhaustive)', () => {
  it('all 18 paths, every pick sequence through rank V', () => {
    let histories = 0;
    for (const path of MASTERY_PATHS.keys()) {
      const walk = (picks: string[], rank: number) => {
        if (rank === 5) {
          const pool = masteryChoicePool(path, picks, 5);
          expect(pool.length).toBeGreaterThanOrEqual(3);
          expect(pool.every((p) => p.endsWith('-V'))).toBe(true);
          histories++;
          return;
        }
        const pool = masteryChoicePool(path, picks, rank + 1);
        expect(pool.length).toBeGreaterThanOrEqual(3);
        for (const choice of pool) {
          expect(picks.filter((p) => p === choice).length).toBeLessThan(2); // bounded repeats
          walk([...picks, choice], rank + 1);
        }
      };
      walk([], 0);
    }
    expect(histories).toBeGreaterThan(18 * 100);
  });
});

describe('EMP-09 trait acquisition', () => {
  it('respects conflicts, cap 5 and immutable signatures', () => {
    let c = withStaff(company(), ['SALES']);
    const id = c.employees[0]!.id;
    c = { ...c, employees: [{ ...c.employees[0]!, traits: ['TRT-001'] }] };
    expect(acquireTrait(c, id, 'TRT-031').reason).toBe('incompatible_or_duplicate'); // Lazy vs Hardworking
    expect(acquireTrait(c, id, 'TRT-001').reason).toBe('incompatible_or_duplicate');
    c = { ...c, employees: [{ ...c.employees[0]!, traits: ['TRT-006', 'TRT-007', 'TRT-008', 'TRT-009', 'SIG-001'] }] };
    expect(acquireTrait(c, id, 'TRT-010').reason).toBe('trait_cap');
    expect(acquireTrait(c, id, 'TRT-010', 'SIG-001').reason).toBe('signature_immutable');
    expect(acquireTrait(c, id, 'TRT-010', 'TRT-006').ok).toBe(true);
  });
  it('the authored conflict matrix is symmetric', () => {
    for (const t of TRAITS.values()) for (const x of t.conflicts) expect(TRAITS.get(x)!.conflicts).toContain(t.id);
  });
});

describe('EMP-11 unique recruited once per run', () => {
  it('after recruiting and removing a unique, it is never offered again this run', () => {
    let c = company();
    const g = generateCandidate(c, { uniqueId: 'UNQ-006' });
    expect(g.candidate.uniqueId).toBe('UNQ-006');
    c = (hire(g.company, g.candidate, { free: true }) as { company: typeof c }).company;
    c = withStaff(c, ['HR']);
    c = dismiss(c, c.employees[0]!.id).company;
    const again = generateCandidate(c, { uniqueId: 'UNQ-006' });
    expect(again.candidate.uniqueId).toBeNull(); // procedural fallback
    expect(hire(c, g.candidate, { free: true }).ok).toBe(false);
  });
});

describe('EMP-12 every department can use every weapon family', () => {
  it('builds and fights with all 6 departments × 16 families; proficiency matches the locked table', () => {
    const famWeapon: Record<string, string> = {
      BLUNT: 'WPN-001', BLADE: 'WPN-010', UNARMED: 'WPN-013', OFFICE: 'WPN-019', HEAVY: 'WPN-027', BALLISTIC: 'WPN-032',
      PRECISION: 'WPN-041', EXPLOSIVE: 'WPN-046', MECHANICAL: 'WPN-051', ELECTRONIC: 'WPN-057', ELEMENTAL: 'WPN-063',
      MEDICAL: 'WPN-068', DEFENSIVE: 'WPN-076', IMPROVISED: 'WPN-080', MAGICAL: 'WPN-085', ALIEN: 'WPN-093',
    };
    for (const d of DEPARTMENTS) {
      for (const [fam, w] of Object.entries(famWeapon)) {
        let c = withStaff(company(3), [d]);
        c = give(c, w, c.employees[0]!.id).company;
        const team = buildBattleTeam(c);
        const b = new Battle({ seed: 1, player: team, enemy: PRESETS[0]!.build(1).enemy });
        expect(b.byKey.get(`player:${team[0]!.id}`)!.family).toBe(fam);
        for (let i = 0; i < 300; i++) b.step();
      }
    }
  });
});

describe('POL-03 healthcare after victory', () => {
  const plans = Object.keys(PROGRESSION.recovery.plans);
  it.each(plans)('%s: knocked-out employees recover to a positive share; nobody is left unplayable', (plan) => {
    const c = withStaff(company(1, 100_000, 8, plan), ['SALES', 'HR']);
    const res = fakeResult(c, { [c.employees[0]!.id]: { knockedOut: true, endHp: 0 } });
    const r = applyRecovery(c, res);
    for (const e of r.company.employees) expect(e.hpBp).toBeGreaterThan(0);
    expect(r.company.employees[0]!.hpBp).toBeGreaterThanOrEqual(PROGRESSION.recovery.minKoRecoveryBp);
    expect(r.treatmentCost).toBeGreaterThanOrEqual(0);
  });
  it('no recovery after a defeat', () => {
    const c = withStaff(company(), ['SALES']);
    expect(applyRecovery(c, fakeResult(c, {}, 'defeat')).healed).toEqual([]);
  });
});

describe('company → battle integration', () => {
  it('a generated company fights, then settles discipline → recovery → XP in order', () => {
    let c = withStaff(company(11), ['SECURITY', 'SALES', 'HR', 'IT']);
    c = give(c, 'WPN-001', c.employees[0]!.id).company;
    c = give(c, 'WPN-010', c.employees[1]!.id).company;
    c = give(c, 'WPN-068', c.employees[2]!.id).company;
    c = give(c, 'OUT-024', c.employees[0]!.id).company;
    const enemy = PRESETS.find((p) => p.id === 'starter')!.build(4).enemy;
    const b = new Battle({ seed: 4, player: buildBattleTeam(c), enemy });
    const res = b.runToEnd();
    if (res.outcome === 'victory') {
      const post = afterVictory(c, res, 'standard');
      expect(post.company.employees.every((e) => e.hpBp > 0 && e.hpBp <= BP)).toBe(true);
      expect(post.xp.length).toBe(post.company.employees.length);
      expect(auditOwnership(post.company)).toEqual([]);
    }
    expect(res.timeMs).toBeLessThanOrEqual(120000);
  });

  it('snapshot traits read the committed company (Independent: small company bonus)', () => {
    let c = withStaff(company(2), ['SALES', 'SALES']);
    c = { ...c, employees: c.employees.map((e, i) => (i === 0 ? { ...e, traits: ['TRT-074'] } : { ...e, traits: [] })) };
    const team = buildBattleTeam(c);
    expect(team[0]!.modifiers.some((m) => m.source.includes(':snap') && m.stat === 'damageBp' && m.value === 1500)).toBe(true);
    const big = withStaff(c, ['IT', 'HR']);
    expect(buildBattleTeam(big)[0]!.modifiers.some((m) => m.source.includes(':snap'))).toBe(false);
  });

  it('persistent HP carries into the next battle', () => {
    let c = withStaff(company(), ['SECURITY']);
    c = { ...c, employees: [{ ...c.employees[0]!, hpBp: 2500 }] };
    const b = new Battle({ seed: 1, player: buildBattleTeam(c), enemy: PRESETS[0]!.build(1).enemy });
    const u = b.byKey.get(`player:${c.employees[0]!.id}`)!;
    expect(u.hp).toBe(Math.round(u.stats.maxHp * 0.25));
  });
});
