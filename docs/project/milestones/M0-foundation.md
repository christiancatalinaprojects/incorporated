# Milestone report — M0 Foundation

| Field | Value |
|---|---|
| Milestone | M0 — Foundation |
| Status | Engineering deliverables done; **awaiting rename approval** (batch 1). Not a playable build. |
| Date | 2026-12-11 |
| Version | 0.1.0 |
| Environment | Linux, Node 22.23.5, npm 10.9.9, TypeScript 5, Vitest 2.1.9, Vite 5 |

## Requirement IDs implemented (partial unless stated)

TECH-001 (boundaries, purity guard), TECH-002 (stable IDs, schema registry), TECH-006 (integer money, ledger, payroll accrual), TECH-008 (seeded streams), TECH-010 (content validation). QA tests referenced: COM-06, ECO-01, ECO-02, ECO-04, ECO-07, ECO-10, GEN-08, SAV-01, SAV-02, SAV-04, META-01 (ledger-level only). Full map: `docs/project/TRACEABILITY.md`.

## Files

| Area | Files |
|---|---|
| Spec | `docs/spec/*` (14 files, unchanged copies) |
| Sim core | `src/sim/core/rng.ts`, `src/sim/core/fixed.ts`, `src/sim/economy/{money,ledger,payroll}.ts` |
| Content | `src/content/schema/catalog.ts`, `src/content/validate.ts`, `src/content/load-seeds-node.ts`, `content/seeds/*.json` (31 catalogs), `content/config/balance.v1.json` |
| Tools | `tools/content/build-seeds.ts`, `tools/content/validate.ts`, `tools/trace/report.ts` |
| App | `index.html`, `src/app/main.ts`, `src/app/shell.css` (placeholder, landscape-only) |
| Docs | `CLAUDE.md`, `README.md`, `CHANGELOG.md`, `docs/project/{ARCHITECTURE,DECISIONS,RENAME_PROPOSALS,TRACEABILITY}.md` |

## Tests run (actual results)

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit` | 0 errors | 2.8 s |
| `npx vitest run` | 6 files, **69 passed**, 0 failed | 2.4 s wall |
| `npx tsx tools/content/validate.ts` | 1,117 entries, 0 errors, 1 warning (10 name collisions) | 1.1 s |
| `npx vite build` | built, JS 278.9 kB (50.9 kB gzip) | 1.5 s |

Property tests use fast-check defaults (100 runs per property). RNG golden fixture seed: 12345 / stream `combat`.

## Content coverage

All 31 catalogs present at their LOCKED counts (1,117 entries). **0 authored, 1,117 seed.** Seeds are concept rows, not runnable content and not approved items. Production gate (`--production`) correctly fails.

## Balance changes

None. `content/config/balance.v1.json` is an unchanged copy of the spec hypotheses.

## Performance

Not measured yet (no combat or renderer). Budgets set in M1 after the first combat benchmark.

## Unresolved issues and assumptions

| # | Item | Label | Next step |
|---|---|---|---|
| 1 | Rename batch 1 (10 collisions, 2 system-term clashes, 6 legal/sensitivity) | Needs approval | Director reviews `RENAME_PROPOSALS.md` |
| 2 | Music production source | OPEN (D-008) | Placeholder audio until decided |
| 3 | Mythic weapon families not yet assigned | DELEGATED | Assign during M2 authoring |
| 4 | Full trait conflict matrix (only 8 minimum pairs seeded) | DELEGATED | Author in M2 |
| 5 | OPEN-01…OPEN-12 from DECISION_REGISTER | OPEN | Safe defaults per register; none blocks M1 |
| 6 | Service worker / offline cache not wired yet | Planned M6/M7 | — |

## Next milestone

**M1 — Combat kernel:** headless fixed-tick battle engine (stats, modifier pipeline, range/movement, personalities, weapon behaviors, statuses + reactions, department abilities, KO/prevention, overtime), then a watchable placeholder battle in the browser at 1×/2×/4×/instant. Plan and questions to be presented before starting.
