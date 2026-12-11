/** Node-only loader for content/seeds/*.json (tools and tests). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATALOG_SCHEMAS } from './schema/catalog';

export function loadSeedCatalogs(dir = 'content/seeds'): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(CATALOG_SCHEMAS)) {
    try {
      out[name] = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
    } catch {
      out[name] = undefined;
    }
  }
  return out;
}
