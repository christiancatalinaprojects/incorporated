// @vitest-environment happy-dom
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Battle } from '../../src/sim/combat/battle';
import type { BattleEvent } from '../../src/sim/combat/battle';
import { quickStart } from '../../src/sim/company/start';
import * as R from '../../src/sim/run/run';
import { botStep } from '../../src/sim/run/bot';
import { FX_TABLE, fxFor } from '../../src/app/battle/fx';
import { Interpolator, lerp } from '../../src/app/battle/interp';
import { morph } from '../../src/app/core/morph';
import { BINDINGS, resolveKey } from '../../src/app/core/input';
import { commandTable } from '../../src/app/game/commands';
import type { Game } from '../../src/app/game/game';
import { autoRideOk, planEquipBest, suggestPick } from '../../src/app/game/helpers';
import { paydayInfo } from '../../src/app/game/qol';

const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : n.endsWith('.ts') ? [join(dir, n)] : []));

function firstBattle() {
  let run = R.newRun(quickStart('SPEC-ENTREPRENEUR', 31), 31, 1, { runId: 'L' });
  for (let i = 0; i < 200 && run.phase !== 'encounter'; i++) run = botStep(run, 'reasonable');
  return { run, setup: R.battleSetup(run) };
}

describe('battle presentation layers (D-105)', () => {
  it('the FX table has an entry for every event type a real fight produces, and never throws', () => {
    const { setup } = firstBattle();
    const b = new Battle(setup);
    const seen = new Set<string>();
    const opts = { showAllNumbers: true, reducedMotion: false };
    while (b.step()) {
      const evs = b.drainEvents();
      evs.forEach((e) => seen.add(e.type));
      const fx = fxFor(evs, { battle: b, opts, unit: (k) => b.byKey.get(k), throttle: () => true });
      expect(new Set(fx.sfx).size).toBe(fx.sfx.length);
    }
    for (const t of seen) expect(t in FX_TABLE).toBe(true);
  });

  it('interpolation never changes the simulation (capture every step = same trace)', () => {
    const { setup } = firstBattle();
    const plain = new Battle(setup);
    while (plain.step()) plain.drainEvents();
    const watched = new Battle(setup);
    const ip = new Interpolator();
    while (true) {
      ip.capture(watched);
      if (!watched.step()) break;
      watched.drainEvents();
    }
    expect(watched.result().traceHash).toBe(plain.result().traceHash);
  });

  it('lerp: 0 = previous, 1 = current, big jumps snap', () => {
    expect(lerp({ x: 0, y: 0 }, 1000, 500, 0)).toEqual({ x: 0, y: 0 });
    expect(lerp({ x: 0, y: 0 }, 1000, 500, 1)).toEqual({ x: 1000, y: 500 });
    expect(lerp({ x: 0, y: 0 }, 1000, 500, 0.5)).toEqual({ x: 500, y: 250 });
    expect(lerp({ x: 0, y: 0 }, 90000, 0, 0.5)).toEqual({ x: 90000, y: 0 });
    expect(lerp(undefined, 7, 8, 0.2)).toEqual({ x: 7, y: 8 });
  });

  it('every renderer event type is a real BattleEvent type', () => {
    const types: BattleEvent['type'][] = ['attack', 'hit', 'heal', 'barrier', 'ko', 'prevented_ko', 'revive', 'ability', 'status', 'reaction', 'knockback', 'intercept', 'overtime', 'announce', 'summon', 'end'];
    expect(Object.keys(FX_TABLE).sort()).toEqual([...types].sort());
  });
});

describe('UI layers (D-102)', () => {
  it('morph keeps unchanged nodes, typed text, scroll and open <details>', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    morph(root, `<div class="pane" data-key="p1"><input id="q" value="a"><details><summary>x</summary>y</details><p>one</p></div>`);
    const pane = root.querySelector('.pane') as HTMLElement;
    const input = root.querySelector('#q') as HTMLInputElement;
    const det = root.querySelector('details') as HTMLDetailsElement;
    det.open = true;
    input.focus();
    input.value = 'typed';
    morph(root, `<div class="pane" data-key="p1"><input id="q" value="a"><details><summary>x</summary>y</details><p>two</p></div>`);
    expect(root.querySelector('.pane')).toBe(pane);
    expect(root.querySelector('#q')).toBe(input);
    expect(input.value).toBe('typed');
    expect(det.open).toBe(true);
    expect(root.querySelector('p')!.textContent).toBe('two');
    morph(root, `<div class="pane" data-key="p2"></div>`);
    expect(root.querySelector('.pane')).not.toBe(pane);
  });

  it('morph syncs checkbox and select state from markup', () => {
    const root = document.createElement('div');
    morph(root, `<input type="checkbox" id="c"><select id="s"><option value="a">a</option><option value="b">b</option></select>`);
    morph(root, `<input type="checkbox" id="c" checked><select id="s"><option value="a">a</option><option value="b" selected>b</option></select>`);
    expect((root.querySelector('#c') as HTMLInputElement).checked).toBe(true);
    expect((root.querySelector('#s') as HTMLSelectElement).value).toBe('b');
  });

  it('morph never touches data-morph="skip" (the battle canvas survives re-renders)', () => {
    const root = document.createElement('div');
    morph(root, `<div data-key="w" data-morph="skip"><canvas id="arena"></canvas></div>`);
    const canvas = root.querySelector('canvas');
    morph(root, `<div data-key="w" data-morph="skip"></div>`);
    expect(root.querySelector('canvas')).toBe(canvas);
  });

  it('every key binding and every button in the screens maps to a command', () => {
    const cmds = new Set(Object.keys(commandTable({} as Game)));
    for (const b of BINDINGS) expect(cmds.has(b.cmd), b.cmd).toBe(true);
    const files = walk('src/app/game');
    const acts = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/data-act="([a-z@-][\w-]*)"/gi)) acts.add(m[1]!);
    for (const a of acts) expect(cmds.has(a), `button data-act="${a}" has no command`).toBe(true);
    expect(resolveKey('battle', ' ')?.cmd).toBe('pause-toggle');
    expect(resolveKey('run', 'Enter')?.cmd).toBe('primary');
  });
});

describe('one-click helpers (D-104)', () => {
  it('suggested level-up prefers the rarer choice', () => {
    const { run } = firstBattle();
    const c = run.company;
    const e = c.employees[0]!;
    const offer = { offerId: 'o', level: 2, choices: [
      { templateId: 'a', rarity: 'common' as const, label: 'A', effects: [{ kind: 'stat', stat: 'damageBp', value: 500 }] as never },
      { templateId: 'b', rarity: 'rare' as const, label: 'B', effects: [{ kind: 'stat', stat: 'maxHp', value: 10 }] as never },
    ] };
    expect(suggestPick(c, e, offer)).toBe(1);
  });

  it('equip-best never spends into the next payday', () => {
    let run = R.newRun(quickStart('SPEC-ENTREPRENEUR', 44), 44, 1, { runId: 'E' });
    for (let i = 0; i < 300 && run.phase !== 'gameOver' && run.company.floor < 9; i++) {
      run = botStep(run, 'passive');
      const plan = planEquipBest(run);
      if (plan.moves.length) expect(plan.company.ledger.balance).toBeGreaterThanOrEqual(Math.min(run.company.ledger.balance, paydayInfo(run).amount));
    }
  });

  it('auto-ride never skips a boss floor or a new act', () => {
    let run = R.newRun(quickStart('SPEC-ENTREPRENEUR', 52), 52, 1, { runId: 'A' });
    for (let i = 0; i < 800 && run.phase !== 'gameOver' && run.company.floor < 16; i++) {
      if (run.phase === 'elevator' && autoRideOk(run)) {
        const p = R.nextFloorPreview(run);
        expect(p.floor % 5).not.toBe(1);
        expect(p.plan?.type).not.toBe('boss');
      }
      run = botStep(run, 'reasonable');
    }
  });
});
