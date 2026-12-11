/**
 * Per-boss calibration (D-068). Collects real bot companies at the start of acts 2, 4, 6
 * (and 8/9 for the Board), then for each boss searches its damage scalar so the bot wins
 * ≈ target, and its HP scalar so the median fight lasts ≈ target seconds.
 *   npx tsx tools/sim/tune-bosses.ts [seeds=6]
 */
import { MANAGEMENT_SPECS, quickStart } from '../../src/sim/company/start';
import { buildPlayerSide, type Company } from '../../src/sim/company/company';
import { simulate } from '../../src/sim/combat/battle';
import { forecast } from '../../src/sim/company/finance';
import { newRun } from '../../src/sim/run/run';
import { botStep } from '../../src/sim/run/bot';
import { BOSSES, buildEnemy } from '../../src/sim/run/enemies';
import tuning from '../../content/config/boss-tuning.v1.json';

const N = Number(process.argv[2] ?? 6);
const T = tuning.bosses as Record<string, { hpBp: number; dmgBp: number }>;
const WIN = tuning.target.winBp / 10000, MEDIAN = tuning.target.medianMs;

function snapshots(acts: number[]): Array<{ c: Company; act: number }> {
  const out: Array<{ c: Company; act: number }> = [];
  for (const spec of MANAGEMENT_SPECS) for (let i = 0; i < N; i++) {
    let run = newRun(quickStart(spec, 4000 + i), 4000 + i);
    const want = new Set(acts.map((a) => (a - 1) * 5));
    for (let s = 0; s < 8000 && run.phase !== 'gameOver' && run.phase !== 'victory'; s++) {
      if (run.phase === 'elevator' && want.has(run.company.floor)) {
        out.push({ c: run.company, act: run.company.floor / 5 + 1 });
        want.delete(run.company.floor);
      }
      // Boss fights are being tuned; let the bot survive them so later snapshots exist.
      run = botStep(run, 'reasonable');
      if (run.phase === 'gameOver' && run.outcome?.reason === 'boss_defeat') break;
    }
  }
  return out;
}

function evalBoss(id: string, snaps: Array<{ c: Company; act: number }>, actOverride?: number) {
  let w = 0;
  let timeouts = 0;
  const times: number[] = [];
  const winTimes: number[] = [];
  snaps.forEach(({ c, act }, i) => {
    for (let k = 0; k < 2; k++) {
      const side = buildPlayerSide(c);
      const a = actOverride ?? act;
      const enemy = buildEnemy({ seed: 77 + i * 3 + k, act: a, archetypeId: 'ENM-001', kind: 'boss', bossId: id, prefix: 'B', floorInAct: 5 });
      const r = simulate({ seed: 300 + i * 7 + k, player: side.player, enemy, playerCash: side.playerCash, playerSharedKoPrevention: side.playerSharedKoPrevention, playerSharedReviveBp: side.playerSharedReviveBp, playerPayrollUtilBp: forecast(c).utilizationBp });
      if (r.outcome === 'victory') {
        w++;
        winTimes.push(r.timeMs);
      }
      if (r.reason === 'timeout') timeouts++;
      times.push(r.timeMs);
    }
  });
  winTimes.sort((x, y) => x - y);
  // Fight length is judged on wins only (quick losses would hide long fights), plus a timeout ceiling.
  return { win: w / times.length, median: winTimes[winTimes.length >> 1] ?? 0, timeoutRate: timeouts / times.length };
}

function search(lo: number, hi: number, tooHard: (v: number) => boolean, it = 6): number {
  for (let i = 0; i < it; i++) {
    const mid = Math.round((lo + hi) / 2 / 50) * 50;
    if (tooHard(mid)) hi = mid; else lo = mid;
  }
  return lo;
}

// Collect snapshots with bosses temporarily easy, so bot runs survive long enough to sample late acts.
const saved = JSON.parse(JSON.stringify(T)) as typeof T;
for (const id of Object.keys(T)) T[id] = { hpBp: 1500, dmgBp: 2500 };
const regular = snapshots([2, 4, 6]).filter((_, i) => i % 2 === 0);
const late = snapshots([8, 9]);
for (const id of Object.keys(T)) T[id] = saved[id]!;
console.log(`snapshots: regular ${regular.length}, late ${late.length}`);
for (const b of BOSSES) {
  const board = b.fixedFinale;
  const snaps = board ? late : regular;
  const t = T[b.id]!;
  const ev = () => evalBoss(b.id, snaps, board ? 10 : undefined);
  const tooLong = () => { const m = ev(); return m.median > MEDIAN || m.timeoutRate > 0.02; };
  t.dmgBp = 5000;
  t.hpBp = search(2000, 30000, (v) => { t.hpBp = v; return tooLong(); });
  t.dmgBp = search(1000, 20000, (v) => { t.dmgBp = v; return ev().win < WIN; });
  t.hpBp = search(2000, 30000, (v) => { t.hpBp = v; return tooLong(); }, 5);
  t.dmgBp = search(Math.max(1000, t.dmgBp - 3000), t.dmgBp + 3000, (v) => { t.dmgBp = v; return ev().win < WIN; }, 5);
  const m = evalBoss(b.id, snaps, board ? 10 : undefined);
  console.log(`${b.name.padEnd(20)} hp ${t.hpBp} dmg ${t.dmgBp} → win ${(m.win * 100).toFixed(0)}% median win ${(m.median / 1000).toFixed(1)}s timeouts ${(m.timeoutRate * 100).toFixed(0)}%`);
}
console.log(JSON.stringify(T));
