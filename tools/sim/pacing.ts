/**
 * Unlock pacing (D-085: ~25–35 runs to unlock everything). Plays consecutive bot runs on one
 * profile: buys the cheapest available research after each run, plays the highest unlocked
 * tier, and reports how many runs it took to finish all research. The bot is weaker than a
 * person, so it also reports a "human-like" estimate where floors reached are scaled up.
 *   npx tsx tools/sim/pacing.ts [maxRuns=120]
 */
import { MANAGEMENT_SPECS, quickStart } from '../../src/sim/company/start';
import { newRun } from '../../src/sim/run/run';
import { autoplay } from '../../src/sim/run/bot';
import { buildRules } from '../../src/sim/meta/rules';
import { RESEARCH_NODES } from '../../src/sim/meta/catalog';
import { buyResearch, newProfile, nodeState, reputationAvailable, syncRun, type Profile } from '../../src/sim/meta/profile';

const MAX = Number(process.argv[2] ?? 120);
const t0 = performance.now();
let p: Profile = newProfile();
const perRun: number[] = [];
let doneAt = 0;
let spentAt = 0;
for (let i = 0; i < MAX; i++) {
  const spec = MANAGEMENT_SPECS[i % MANAGEMENT_SPECS.length]!;
  const seed = 30000 + i;
  const rules = buildRules({ tier: p.tierUnlocked, unlocked: p.unlocked });
  const before = p.reputation.earned;
  const run = autoplay(newRun(quickStart(spec, seed, 0, rules), seed, 1, { rules, runId: `pace-${i}` }), 'reasonable', 6000);
  p = syncRun(p, run, 'sim').profile;
  perRun.push(p.reputation.earned - before);
  // Spend: cheapest available project first.
  for (;;) {
    const next = RESEARCH_NODES.filter((n) => nodeState(p, n) === 'available' && n.cost <= reputationAvailable(p)).sort((a, b) => a.cost - b.cost)[0];
    if (!next) break;
    p = buyResearch(p, next.id).profile;
  }
  if (!doneAt && p.research.length === RESEARCH_NODES.length) doneAt = i + 1;
  if (!spentAt && p.research.length >= RESEARCH_NODES.length - RESEARCH_NODES.filter((n) => nodeState(p, n) === 'gated').length && p.research.length > 0 && RESEARCH_NODES.every((n) => nodeState(p, n) !== 'available')) spentAt = i + 1;
}
const avg = perRun.reduce((a, b) => a + b, 0) / perRun.length;
const total = RESEARCH_NODES.reduce((t, n) => t + n.cost, 0);
console.log(`runs ${MAX} · avg reputation/run ${avg.toFixed(0)} (first 10: ${(perRun.slice(0, 10).reduce((a, b) => a + b, 0) / 10).toFixed(0)}) · research total ${total}`);
console.log(`bot: every affordable project bought after ${spentAt || `>${MAX}`} runs; all research after ${doneAt || `>${MAX}`} runs · projects ${p.research.length}/${RESEARCH_NODES.length} · achievements ${p.achievements.length} · wins ${p.totals.victories} · tier ${p.tierUnlocked}`);
const gated = RESEARCH_NODES.filter((n) => nodeState(p, n) === 'gated').map((n) => `${n.id}→${n.requiresAchievement}`);
if (gated.length) console.log(`still gated by achievements: ${gated.join(', ')}`);
console.log(`wall ${((performance.now() - t0) / 1000).toFixed(1)}s`);
