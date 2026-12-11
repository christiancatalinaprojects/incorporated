/**
 * Headless combat bench (BALANCE_GUIDELINES simulation program §1).
 *   npx tsx tools/sim/bench.ts [seeds=200]
 * Prints per-preset duration percentiles, win rate, timeouts and sim speed.
 * Writes reports/combat-bench.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { simulate } from '../../src/sim/combat/battle';
import { PRESETS as BASE } from '../../src/sim/combat/teams';
import { GENERATED_PRESETS } from '../../src/sim/company/presets';
const PRESETS = [...BASE, ...GENERATED_PRESETS];

const N = Number(process.argv[2] ?? 200);
const pct = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor((xs.length * p) / 100))]!;
const rows: unknown[] = [];
console.log(`preset              n    p10s  med s  p90s  win%  timeout%  overtime%  ms/battle`);
for (const preset of PRESETS) {
  const durations: number[] = [];
  let wins = 0;
  let timeouts = 0;
  let overtime = 0;
  const t0 = performance.now();
  for (let s = 1; s <= N; s++) {
    const r = simulate(preset.build(s * 7919));
    durations.push(r.timeMs / 1000);
    if (r.outcome === 'victory') wins++;
    if (r.reason === 'timeout') timeouts++;
    if (r.timeMs > 45000) overtime++;
  }
  const ms = (performance.now() - t0) / N;
  durations.sort((a, b) => a - b);
  const row = {
    preset: preset.id, n: N, p10: pct(durations, 10), median: pct(durations, 50), p90: pct(durations, 90),
    winPct: (100 * wins) / N, timeoutPct: (100 * timeouts) / N, overtimePct: (100 * overtime) / N, msPerBattle: ms,
  };
  rows.push(row);
  console.log(
    `${preset.id.padEnd(18)} ${String(N).padStart(4)} ${row.p10.toFixed(1).padStart(6)} ${row.median.toFixed(1).padStart(6)} ${row.p90.toFixed(1).padStart(6)} ${row.winPct.toFixed(0).padStart(5)} ${row.timeoutPct.toFixed(1).padStart(9)} ${row.overtimePct.toFixed(1).padStart(10)} ${ms.toFixed(1).padStart(10)}`,
  );
}
mkdirSync('reports', { recursive: true });
writeFileSync('reports/combat-bench.json', JSON.stringify({ seeds: N, rows }, null, 2));
