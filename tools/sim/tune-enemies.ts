/**
 * Sequential enemy calibration (D-052, BALANCE_GUIDELINES §1/§4). For act a = 1..10:
 *   1. Play the 'reasonable' bot through acts < a (already tuned) to collect real player
 *      companies at the start of act a (snapshots).
 *   2. Head-to-head those snapshots against generated act-a enemies and binary-search:
 *        standard damage → ≈ target KO% per employee per won fight AND ≥ minWin% wins;
 *        standard HP     → median fight ≈ target seconds;
 *        elite HP / boss HP → target win rates.
 * Prints the tuned curves; write them into content/config/run.v1.json by hand (logged).
 *   npx tsx tools/sim/tune-enemies.ts [seeds=10]
 */
import { MANAGEMENT_SPECS, quickStart } from '../../src/sim/company/start';
import { buildPlayerSide, type Company } from '../../src/sim/company/company';
import { simulate } from '../../src/sim/combat/battle';
import { newRun } from '../../src/sim/run/run';
import { botStep } from '../../src/sim/run/bot';
import { ARCHETYPES, BOSSES, RUN, buildEnemy } from '../../src/sim/run/enemies';
import { environmentForAct } from '../../src/sim/run/generator';

const N = Number(process.argv[2] ?? 10);
const KO_TARGET = 0.05, MIN_WIN = 0.97, MIN_START_WIN = 0.9, FIGHT_S = 28, ELITE_WIN = 0.8, BOSS_WIN = 0.9;
const EN = RUN.enemies as typeof RUN.enemies;
const hp = EN.hpBpByAct as number[], dmg = EN.dmgBpByAct as number[], bossHp = EN.boss.hpBpByAct as number[];
const eliteHpByAct = EN.elite.hpBpByAct as number[];
const snapSpec: string[] = [];

function snapshots(act: number): Company[] {
  const out: Company[] = [];
  snapSpec.length = 0;
  for (const spec of MANAGEMENT_SPECS) for (let i = 0; i < N; i++) {
    let run = newRun(quickStart(spec, 9000 + i), 9000 + i);
    const startFloor = (act - 1) * 5 + (act === 1 ? 1 : 0); // act 1 opens at the agency
    for (let s = 0; s < 6000 && run.phase !== 'gameOver' && run.phase !== 'victory'; s++) {
      if (run.phase === 'elevator' && run.company.floor === startFloor) break;
      run = botStep(run, 'reasonable');
    }
    if (run.phase === 'elevator' && run.company.floor === startFloor) {
      out.push({ ...run.company, act });
      snapSpec.push(spec);
    }
  }
  return out;
}

function evalKind(snaps: Company[], act: number, kind: 'standard' | 'elite' | 'boss', eliteHp?: number) {
  if (eliteHp) eliteHpByAct[act] = eliteHp;
  const archs = [...ARCHETYPES.values()].filter((a) => a.environment === environmentForAct(act)).map((a) => a.id).sort();
  const bosses = BOSSES.filter((b) => (act === 10 ? b.fixedFinale : !b.fixedFinale)).map((b) => b.id);
  let n = 0, w = 0, ko = 0, staff = 0;
  const times: number[] = [];
  const perSpec: Record<string, { n: number; w: number }> = {};
  snaps.forEach((c, si) => {
    const side = buildPlayerSide(c);
    for (let k = 0; k < (kind === 'standard' ? 4 : 2); k++) {
      const arch = archs[(si + k) % archs.length]!;
      const enemy = buildEnemy({ seed: 31 * si + 7 * k + act, act, archetypeId: arch, kind, bossId: bosses[(si + k) % bosses.length], prefix: 'E', floorInAct: kind === 'boss' ? 5 : (act === 1 ? 2 : 1) + (k % (act === 1 ? 3 : 4)) });
      const r = simulate({ seed: 1000 + si * 13 + k, player: side.player, enemy, playerCash: side.playerCash, playerSharedKoPrevention: side.playerSharedKoPrevention, playerSharedReviveBp: side.playerSharedReviveBp });
      n++;
      times.push(r.timeMs);
      const ps = (perSpec[snapSpec[si]!] ??= { n: 0, w: 0 });
      ps.n++;
      if (r.outcome === 'victory') ps.w++;
      if (r.outcome === 'victory') { w++; staff += side.player.length; ko += r.units.filter((u) => u.side === 'player' && u.knockedOut).length; }
    }
  });
  times.sort((a, b) => a - b);
  const minWin = Math.min(...Object.values(perSpec).map((p) => p.w / p.n));
  return { win: w / Math.max(1, n), minWin, ko: ko / Math.max(1, staff), medianS: (times[times.length >> 1] ?? 0) / 1000, n };
}

function search(lo: number, hi: number, tooHard: (v: number) => boolean, iters = 8): number {
  for (let i = 0; i < iters; i++) {
    const mid = Math.round((lo + hi) / 2 / 50) * 50;
    if (tooHard(mid)) hi = mid; else lo = mid;
  }
  return lo;
}

for (let act = 1; act <= 10; act++) {
  const snaps = snapshots(act);
  if (!snaps.length) { console.log(`act ${act}: no surviving snapshots`); break; }
  for (let round = 0; round < 2; round++) {
    dmg[act] = search(3000, 25000, (v) => { dmg[act] = v; const m = evalKind(snaps, act, 'standard'); return m.ko > KO_TARGET || m.win < MIN_WIN || m.minWin < MIN_START_WIN; });
    // HP: longer fights are not "too hard" per se; search for median ≈ FIGHT_S without breaking the win floor.
    hp[act] = search(6000, 40000, (v) => { hp[act] = v; const m = evalKind(snaps, act, 'standard'); return m.medianS > FIGHT_S || m.win < MIN_WIN || m.minWin < MIN_START_WIN; });
  }
  const std = evalKind(snaps, act, 'standard');
  eliteHpByAct[act] = search(3000, 40000, (v) => evalKind(snaps, act, 'elite', v).win < ELITE_WIN);
  const el = evalKind(snaps, act, 'elite', eliteHpByAct[act]);
  bossHp[act] = search(5000, 80000, (v) => { bossHp[act] = v; return evalKind(snaps, act, 'boss').win < BOSS_WIN; });
  const bo = evalKind(snaps, act, 'boss');
  console.log(`act ${act} snaps ${snaps.length}: hp ${hp[act]} dmg ${dmg[act]} | std win ${(std.win * 100).toFixed(1)}% (min start ${(std.minWin * 100).toFixed(0)}%) KO ${(std.ko * 100).toFixed(1)}% ${std.medianS.toFixed(1)}s | elite hp ${eliteHpByAct[act]} win ${(el.win * 100).toFixed(0)}% ${el.medianS.toFixed(1)}s | boss hp ${bossHp[act]} win ${(bo.win * 100).toFixed(0)}% ${bo.medianS.toFixed(1)}s`);
}
console.log(JSON.stringify({ hpBpByAct: hp, dmgBpByAct: dmg, eliteHpBpByAct: eliteHpByAct, bossHpBpByAct: bossHp }));
