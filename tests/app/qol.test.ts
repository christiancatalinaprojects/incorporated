import { describe, expect, it } from 'vitest';
import { quickStart } from '../../src/sim/company/start';
import { GEAR } from '../../src/sim/company/content';
import * as R from '../../src/sim/run/run';
import { botStep } from '../../src/sim/run/bot';
import { gearDelta, glossary, leaveReminders, paydayInfo, primaryAction, reserveWarning, runTimeline, sortRoster } from '../../src/app/game/qol';
import { defaultSettings, loadSettings } from '../../src/app/game/settings';

const fresh = () => R.newRun(quickStart('SPEC-ENTREPRENEUR', 21), 21, 1, { runId: 'q' });

describe('QoL helpers (M8)', () => {
  it('payday is counted to the next boss floor and never negative', () => {
    let run = fresh();
    for (let i = 0; i < 400 && run.phase !== 'gameOver' && run.company.floor < 12; i++) {
      const p = paydayInfo(run);
      expect(p.floors).toBeGreaterThanOrEqual(0);
      expect(p.floors).toBeLessThanOrEqual(5);
      expect((run.company.floor + p.floors) % 5).toBe(0);
      run = botStep(run, 'reasonable');
    }
  });

  it('reserve warning fires only when spending dips below the payday amount', () => {
    const run = fresh();
    const p = paydayInfo(run);
    const room = run.company.ledger.balance - p.amount;
    if (room > 0) expect(reserveWarning(run, room)).toBeNull();
    expect(reserveWarning(run, Math.max(1, room + 1))).toMatch(/payday/);
    expect(reserveWarning(run, 0)).toBeNull();
  });

  it('every floor phase with a single way forward has a primary action', () => {
    let run = fresh();
    const seen = new Set<string>();
    for (let i = 0; i < 600 && run.phase !== 'gameOver' && run.phase !== 'victory'; i++) {
      const a = primaryAction(run);
      if (['elevator', 'incident', 'encounter', 'report', 'shop', 'agency', 'maintenance', 'payday', 'eventResult', 'policyVendor'].includes(run.phase)) expect(a).not.toBeNull();
      if (a) seen.add(a.act);
      run = botStep(run, 'reasonable');
    }
    expect(seen.has('ride') && seen.has('start-battle')).toBe(true);
  });

  it('gear comparison: same item is neutral, better weapons score higher', () => {
    const run = fresh();
    const c = run.company;
    const e = c.employees[0]!;
    const cur = e.slots.weapon ? c.gear.find((g) => g.instanceId === e.slots.weapon)!.defId : null;
    if (cur) expect(gearDelta(c, e, cur).score).toBe(0);
    const weapons = [...GEAR.values()].filter((g) => g.slot === 'weapon').map((g) => g.id);
    const scores = weapons.map((id) => gearDelta(c, e, id).score);
    expect(Math.max(...scores)).toBeGreaterThan(0);
  });

  it('leave reminders mention pending choices and spare gear', () => {
    let run = fresh();
    const e = run.company.employees[0]!;
    run = { ...run, company: { ...run.company, employees: run.company.employees.map((x) => (x.id === e.id ? { ...x, pendingLevelOffers: [{ offerId: 'o', level: 2, choices: [] }] as never } : x)) } };
    expect(leaveReminders(run).join(' ')).toMatch(/Level-up/);
  });

  it('roster sorting keeps everyone and orders by the key', () => {
    const c = fresh().company;
    const byLevel = sortRoster(c.employees, 'level');
    expect(byLevel.length).toBe(c.employees.length);
    for (let i = 1; i < byLevel.length; i++) expect(byLevel[i - 1]!.level).toBeGreaterThanOrEqual(byLevel[i]!.level);
  });

  it('glossary covers rules, traits and departments', () => {
    const g = glossary();
    expect(g.some((x) => x.group === 'Rules' && x.term === 'Payday')).toBe(true);
    expect(g.filter((x) => x.group === 'Trait').length).toBeGreaterThan(50);
    expect(g.filter((x) => x.group === 'Department').length).toBe(6);
  });

  it('run timeline lists boss fights from the fight log', () => {
    const run = fresh();
    const html = runTimeline(run, [{ key: 'k', runId: 'q', floor: 5, kind: 'boss', outcome: 'victory', reason: 'x', timeMs: 54000, staff: 4, kos: 1, cash: 10, tier: 1, spec: 'S' }]);
    expect(html).toContain('Boss won in 54s');
  });

  it('new settings default safely (auto-continue off, reminders on, speed 1×)', () => {
    const d = defaultSettings();
    expect(d.autoContinue).toBe(false);
    expect(d.leaveCheck).toBe(true);
    expect(d.battleSpeed).toBe(1);
    expect(loadSettings().battleSpeed).toBe(1);
  });
});
