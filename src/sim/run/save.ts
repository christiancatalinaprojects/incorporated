/**
 * Versioned run saves (TECH-005, QA SAV-01/03/05/07). Pure: produces/consumes strings.
 * The app stores them in IndexedDB (src/app/save). Loading validates structure,
 * version, checksum, ledger arithmetic and gear ownership; a bad save is rejected
 * with reasons and never partially applied (no silent data loss).
 */
import { hashString } from '../core/rng';
import { deserializeLedger, serializeLedger } from '../economy/ledger';
import { auditOwnership } from '../company/company';
import { RUN_SAVE_VERSION, type RunState } from './run';

export const CONTENT_SNAPSHOT = 'content-m4';

interface Envelope { format: 'incorporated-run'; version: number; content: string; checksum: number; savedFloor: number; body: string }

export function serializeRun(run: RunState): string {
  const plain = { ...run, company: { ...run.company, ledger: serializeLedger(run.company.ledger) } };
  const body = JSON.stringify(plain);
  const env: Envelope = { format: 'incorporated-run', version: RUN_SAVE_VERSION, content: CONTENT_SNAPSHOT, checksum: hashString(body), savedFloor: run.company.floor, body };
  return JSON.stringify(env);
}

export type LoadResult = { ok: true; run: RunState } | { ok: false; errors: string[] };

/** Migration hook: version N → N+1 transforms run here (none yet). */
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

export function deserializeRun(text: string): LoadResult {
  let env: Envelope;
  try {
    env = JSON.parse(text) as Envelope;
  } catch {
    return { ok: false, errors: ['save is not valid JSON'] };
  }
  if (env?.format !== 'incorporated-run' || typeof env.body !== 'string') return { ok: false, errors: ['not an Incorporated run save'] };
  if (typeof env.version !== 'number' || env.version > RUN_SAVE_VERSION) return { ok: false, errors: [`unsupported save version ${String(env.version)}`] };
  if (hashString(env.body) !== env.checksum) return { ok: false, errors: ['checksum mismatch (save is corrupted or was edited)'] };
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(env.body) as Record<string, unknown>;
  } catch {
    return { ok: false, errors: ['save body is not valid JSON'] };
  }
  for (let v = env.version; v < RUN_SAVE_VERSION; v++) {
    const m = MIGRATIONS[v];
    if (!m) return { ok: false, errors: [`no migration from version ${v}`] };
    raw = m(raw);
  }
  const errors: string[] = [];
  const required = ['seed', 'company', 'phase', 'completedEncounters', 'claimedAwards', 'log', 'stats'];
  for (const k of required) if (!(k in raw)) errors.push(`missing field ${k}`);
  if (errors.length) return { ok: false, errors };
  const run = raw as unknown as RunState;
  try {
    run.company = { ...run.company, ledger: deserializeLedger(run.company.ledger as never) };
  } catch (e) {
    return { ok: false, errors: [(e as Error).message] };
  }
  errors.push(...auditOwnership(run.company));
  if (new Set(run.completedEncounters).size !== run.completedEncounters.length) errors.push('duplicate committed encounter');
  if (new Set(run.claimedAwards).size !== run.claimedAwards.length) errors.push('duplicate claimed award');
  if (run.company.floor !== env.savedFloor) errors.push('floor does not match envelope');
  if (errors.length) return { ok: false, errors };
  return { ok: true, run };
}
