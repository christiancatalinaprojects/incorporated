/**
 * Full-run simulation with REAL combat (BALANCE_GUIDELINES simulation program §1–3).
 *   npx tsx tools/sim/run.ts [seeds=20] [policy=reasonable]
 * Every management start × N seeds through the real run state machine. Reports how far
 * runs get, win rate per encounter kind and act, fight length, and the knockout rate per
 * employee per won fight (D-052 target ≈ 5%). Writes reports/run-sim-<policy>.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { MANAGEMENT_SPECS, quickStart } from '../../src/sim/company/start';
import { newRun, type RunState } from '../../src/sim/run/run';
import { botStep, type BotPolicy } from '../../src/sim/run/bot';

const N = Number(process.argv[2] ?? 20);
const POLICY = (process.argv[3] ?? 'reasonable') as BotPolicy;
const t0 = performance.now();

interface Fight { act: number; kind: string; won: boolean; timeMs: number; ko: number; staff: number }
const fights: Fight[] = [];
const runs: Array<{ spec: string; seed: number; floor: number; outcome: string; reason: string; staff: number; cash: number; fired: number; incidents: number; simMs: number }> = [];

for (const spec of MANAGEMENT_SPECS) {
  for (let i = 0; i < N; i++) {
    const seed = 5000 + i;
    let run: RunState = newRun(quickStart(spec, seed), seed);
    const ts = performance.now();
    for (let step = 0; step < 6000 && run.phase !== 'gameOver' && run.phase !== 'victory'; step++) {
      const before = run.completedEncounters.length;
      const staff = run.company.employees.length;
      run = botStep(run, POLICY);
      if (run.completedEncounters.length > before && run.lastResult) {
        const r = run.lastResult;
        fights.push({ act: Math.ceil(run.company.floor / 5), kind: run.lastBattleKind!, won: r.outcome === 'victory', timeMs: r.timeMs, ko: r.units.filter((u) => u.side === 'player' && u.knockedOut).length, staff });
      }
    }
    runs.push({
      spec, seed, floor: run.company.floor, outcome: run.phase, reason: run.outcome?.reason ?? 'unfinished', staff: run.company.employees.length,
      cash: Math.floor(run.company.ledger.balance / 100), fired: run.company.alumni.filter((a) => a.status === 'fired').length, incidents: run.stats.incidents, simMs: Math.round(performance.now() - ts),
    });
  }
}

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((xs.length * p) / 100))] ?? 0;
console.log(`policy=${POLICY} seeds/start=${N} runs=${runs.length}  wall=${((performance.now() - t0) / 1000).toFixed(1)}s`);
console.log('\nact  kind      fights  win%   KO/emp/won-fight  median s  p90 s');
const byAct: unknown[] = [];
for (let a = 1; a <= 10; a++) {
  for (const kind of ['standard', 'elite', 'boss']) {
    const fs = fights.filter((f) => f.act === a && f.kind === kind);
    if (!fs.length) continue;
    const won = fs.filter((f) => f.won);
    const koRate = won.reduce((s, f) => s + f.ko, 0) / Math.max(1, won.reduce((s, f) => s + f.staff, 0));
    const row = { act: a, kind, fights: fs.length, winPct: (100 * won.length) / fs.length, koRatePct: 100 * koRate, medianS: pct(fs.map((f) => f.timeMs), 50) / 1000, p90S: pct(fs.map((f) => f.timeMs), 90) / 1000 };
    byAct.push(row);
    console.log(`${String(a).padStart(3)}  ${kind.padEnd(8)} ${String(fs.length).padStart(7)} ${row.winPct.toFixed(0).padStart(5)} ${row.koRatePct.toFixed(1).padStart(17)} ${row.medianS.toFixed(1).padStart(9)} ${row.p90S.toFixed(1).padStart(6)}`);
  }
}
console.log('\nstart                    reach-act(p50)  victory%  reasons');
const bySpec: unknown[] = [];
for (const spec of MANAGEMENT_SPECS) {
  const rs = runs.filter((r) => r.spec === spec);
  const reasons: Record<string, number> = {};
  for (const r of rs) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
  const row = { spec, reachActP50: Math.ceil(pct(rs.map((r) => r.floor), 50) / 5), victoryPct: (100 * rs.filter((r) => r.outcome === 'victory').length) / rs.length, reasons, firedPerRun: rs.reduce((s, r) => s + r.fired, 0) / rs.length, incidentsPerRun: rs.reduce((s, r) => s + r.incidents, 0) / rs.length };
  bySpec.push(row);
  console.log(`${spec.replace('SPEC-', '').padEnd(24)} ${String(row.reachActP50).padStart(14)} ${row.victoryPct.toFixed(0).padStart(9)}  ${JSON.stringify(reasons)}`);
}
const all = fights.filter((f) => f.won);
console.log(`\nKO per employee per won fight (all): ${((100 * all.reduce((s, f) => s + f.ko, 0)) / Math.max(1, all.reduce((s, f) => s + f.staff, 0))).toFixed(1)}%  (D-052 target ≈5%)`);
console.log(`fired/run ${(runs.reduce((s, r) => s + r.fired, 0) / runs.length).toFixed(2)}  incidents/run ${(runs.reduce((s, r) => s + r.incidents, 0) / runs.length).toFixed(2)}  sim ms/run p50 ${pct(runs.map((r) => r.simMs), 50)}`);
mkdirSync('reports', { recursive: true });
writeFileSync(`reports/run-sim-${POLICY}.json`, JSON.stringify({ seedsPerStart: N, policy: POLICY, byAct, bySpec, runs }, null, 2));
