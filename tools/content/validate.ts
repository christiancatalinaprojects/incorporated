/**
 *   npm run content:validate            (seed mode: structure/counts/refs)
 *   npm run content:validate -- --production   (also fails on any seed-stage entry)
 * Writes reports/content-validation.json and exits non-zero on errors.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadSeedCatalogs } from '../../src/content/load-seeds-node';
import { validateCatalogs } from '../../src/content/validate';

const mode = process.argv.includes('--production') ? 'production' : 'seed';
const report = validateCatalogs(loadSeedCatalogs(), mode);
import('../../src/content/validateAuthored').then(({ validateAuthored }) => {
  const authored = validateAuthored();
  for (const e of authored) console.log(`  ERROR authored: ${e}`);
  if (authored.length) process.exit(1);
  console.log('  authored mechanics: OK');
});

mkdirSync('reports', { recursive: true });
writeFileSync('reports/content-validation.json', JSON.stringify(report, null, 2) + '\n');

const totals = Object.values(report.stageSummary).reduce(
  (a, s) => ({ seed: a.seed + s.seed, runnable: a.runnable + s.runnable, authored: a.authored + s.authored }),
  { seed: 0, runnable: 0, authored: 0 },
);
console.log(`Content validation (${mode} mode)`);
console.log(`  entries: ${totals.seed + totals.runnable + totals.authored}  authored: ${totals.authored}  runnable (art pending): ${totals.runnable}  seed: ${totals.seed}`);
console.log(`  errors: ${report.errors.length}  warnings: ${report.warnings.length}`);
console.log(`  name collisions: ${report.nameCollisions.length}  review flags: ${report.reviewFlags.length}`);
for (const e of report.errors) console.log(`  ERROR ${e}`);
for (const w of report.warnings) console.log(`  warn  ${w}`);
if (report.errors.length) process.exit(1);
