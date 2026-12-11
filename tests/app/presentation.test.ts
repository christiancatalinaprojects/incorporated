import { describe, expect, it } from 'vitest';
import { simulate } from '../../src/sim/combat/battle';
import { buildBattleTeam, setFormation } from '../../src/sim/company/company';
import { quickStart } from '../../src/sim/company/start';
import { buildEnemy } from '../../src/sim/run/enemies';
import { validateArtManifest } from '../../src/content/validateAuthored';
import { HINTS, defeatExplanation, hintFor } from '../../src/app/game/hints';
import { defaultSettings, loadSettings } from '../../src/app/game/settings';
import * as R from '../../src/sim/run/run';

describe('manual formation (COM-001)', () => {
  it('overrides rows, is retained on the company, and stays deterministic', () => {
    let c = quickStart('SPEC-ENTREPRENEUR', 4);
    const id = c.employees[0]!.id;
    c = setFormation(c, id, 'back');
    const team = buildBattleTeam(c);
    expect(team.find((u) => u.id === id)!.row).toBe('back');
    expect(team.filter((u) => u.id !== id).every((u) => u.row === undefined)).toBe(true);
    const enemy = buildEnemy({ seed: 3, act: 1, archetypeId: 'ENM-001', kind: 'standard', prefix: 'E' });
    expect(simulate({ seed: 9, player: team, enemy }).traceHash).toBe(simulate({ seed: 9, player: buildBattleTeam(c), enemy }).traceHash);
    c = setFormation(c, id, null);
    expect(buildBattleTeam(c).find((u) => u.id === id)!.row).toBeUndefined();
    expect(setFormation(c, 'EMP-NOPE', 'front')).toBe(c);
  });
  it('presentation-only fields (look, outfit, accessory) never change a fight', () => {
    const c = quickStart('SPEC-ENTREPRENEUR', 4);
    const team = buildBattleTeam(c);
    const plain = team.map(({ look: _l, outfitId: _o, accessoryId: _a, ...u }) => u);
    const enemy = buildEnemy({ seed: 3, act: 1, archetypeId: 'ENM-001', kind: 'standard', prefix: 'E' });
    expect(simulate({ seed: 2, player: team, enemy }).traceHash).toBe(simulate({ seed: 2, player: plain, enemy }).traceHash);
  });
});

describe('art pipeline (D-078)', () => {
  const prov = (file: string) => ({ assets: [{ file, author: 'Christian', license: 'original' }] });
  it('accepts a well-formed part with provenance', () => {
    expect(validateArtManifest({ parts: { 'head/default': { file: 'art/head__default.png', pivot: [32, 32] } } }, prov('art/head__default.png'))).toEqual([]);
  });
  it('rejects unknown keys, bad files, bad pivots and missing provenance', () => {
    const errs = validateArtManifest(
      { parts: { 'face/smile': { file: 'art/x.png', pivot: [1, 1] }, 'weapon/WPN-001': { file: '../evil.png', pivot: [-1, 900] }, 'leg/default': { file: 'art/leg.png', pivot: [10, 4] } } },
      { assets: [{ file: 'art/x.png', author: 'someone', license: 'scraped' }] },
    );
    expect(errs.some((e) => e.includes('unknown part key'))).toBe(true);
    expect(errs.some((e) => e.includes('file must be'))).toBe(true);
    expect(errs.some((e) => e.includes('bad pivot'))).toBe(true);
    expect(errs.some((e) => e.includes('no provenance'))).toBe(true);
    expect(errs.some((e) => e.includes('license'))).toBe(true);
  });
});

describe('Janet and settings (D-079, PRE-002)', () => {
  it('shows each tip once, in context, and never when already seen', () => {
    expect(hintFor(null, 'setup', [])!.id).toBe('welcome');
    expect(hintFor(null, 'setup', ['welcome'])).toBeNull();
    const run = R.newRun(quickStart('SPEC-ENTREPRENEUR', 2), 2);
    expect(hintFor(run, 'game', [])!.id).toBe('elevator');
    expect(hintFor(run, 'game', Object.keys(HINTS))).toBeNull();
  });
  it('every tip is short enough to read at a glance', () => {
    for (const h of Object.values(HINTS)) expect(h.text.length).toBeLessThanOrEqual(220);
  });
  it('explains a defeat with what happened and what to try', () => {
    let run = R.newRun(quickStart('SPEC-CAPITALIST', 5), 5);
    for (let i = 0; i < 50 && run.phase !== 'encounter'; i++) run = run.phase === 'elevator' ? R.enterFloor(run) : run.phase === 'incident' ? R.acknowledgeIncident(run) : R.leaveActivity(run);
    const weak = { ...run, company: { ...run.company, employees: run.company.employees.map((e) => ({ ...e, hpBp: 1 })) } };
    const lost = R.fight(weak);
    expect(lost.phase).toBe('gameOver');
    const x = defeatExplanation(lost);
    expect(x.headline.length).toBeGreaterThan(0);
    expect(x.details.length).toBeGreaterThan(0);
    expect(x.tips.length).toBeGreaterThan(0);
  });
  it('settings fall back to safe defaults without storage', () => {
    const s = loadSettings();
    expect(s).toEqual({ ...defaultSettings(), reducedMotion: s.reducedMotion });
    expect(s.masterVolume).toBeGreaterThanOrEqual(0);
  });
});
