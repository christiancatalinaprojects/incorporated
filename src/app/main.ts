/**
 * M0 placeholder shell. Shows that the app bundles the sim core and content
 * validation. Not a game screen; replaced by the real dashboard in later milestones.
 */
import { validateCatalogs } from '../content/validate';
import { LOCKED_COUNTS, type CatalogName } from '../content/schema/catalog';
import { Rng } from '../sim/core/rng';

const modules = import.meta.glob('../../content/seeds/*.json', { eager: true, import: 'default' });
const catalogs: Record<string, unknown> = {};
for (const [path, data] of Object.entries(modules)) {
  const name = path.split('/').pop()!.replace('.json', '');
  catalogs[name] = data;
}

const report = validateCatalogs(catalogs, 'seed');
const rows = (Object.keys(LOCKED_COUNTS) as CatalogName[])
  .map((n) => `<tr><td>${n}</td><td>${(catalogs[n] as unknown[] | undefined)?.length ?? 0}</td><td>${LOCKED_COUNTS[n]}</td></tr>`)
  .join('');
const sample = Rng.fromSeed(20261211, 'cosmetic').int(1_000_000);

document.querySelector('#app')!.innerHTML = `
  <div class="win">
    <div class="titlebar">Incorporated.exe — internal build M0</div>
    <p><span class="tag">NOT THE GAME.</span> Foundation build: simulation core, content data and validation.</p>
    <p>Content validation: <strong>${report.errors.length} errors</strong>, ${report.warnings.length} warnings. All entries are concept seeds, not playable content.</p>
    <p>Deterministic RNG check (seed 20261211): ${sample}</p>
    <table><thead><tr><th>Catalog</th><th>Entries</th><th>Locked target</th></tr></thead><tbody>${rows}</tbody></table>
  </div>`;
