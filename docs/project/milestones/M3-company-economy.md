# Milestone report — M3 Company economy and management

| Field | Value |
|---|---|
| Milestone | M3 — Company economy and management |
| Status | Systems, content mechanics and cash-flow simulation done. Floor/act sequencing, events, incidents and the playable run loop are M4. |
| Date | 2026-12-12 |
| Version | 0.4.0 |
| Environment | Linux, Node 22.23.5, TypeScript 5, Vitest 2.1.9, Vite 5 |

## Requirement IDs implemented (partial unless stated)

ECO-001 (four variables, hybrid payroll, snapshot accrual, surcharges, forecast), ECO-002 (encounter revenue, ~2× hiring, severance, no negative costs, no arbitrage, passive income only from explicit effects with diminishing returns, mandatory-first settlement, restricted emergency, loans with immediate default), ECO-003 (six offers, sections, escalating rerolls, no locking, persisted offers, policy vendor, maintenance, recruitment agency, exhaustion fallback), COR-001 (200 assets, numeric only, duplicates reroll, cash fallback), COR-002 (50 policies, conflicts, primary plan slot, authorized replacement, stable prevention priority), COR-003 (treatment payment and aid), MGT-001/002 (six starts with passives, 48 skills, prerequisites, MP 1/floor +2/boss, banking, no refunds), TECH-006.

QA tests referenced this milestone: ECO-01 … ECO-12, POL-01, POL-02, POL-04, MGT-01 … MGT-03, ITM-06, GEN-03 (plus all M1/M2 tests). Full map: `TRACEABILITY.md` (57 / 84 QA regression IDs referenced).

## Files

| Area | Files |
|---|---|
| Company layer | `src/sim/company/{corporate,finance,shop,management,start}.ts`; updates to `company`, `gear`, `discipline`, `progression`, `recruit`, `effects`, `employee` |
| Engine | shared KO prevention / revival for the player side (`battle.ts`, `types.ts`) |
| Data | `content/config/economy.v1.json`, `content/authored/corporate.v1.json` |
| Tools | `tools/sim/economy.ts` (50-floor cash-flow simulation) |
| Tests | `tests/economy/finance.test.ts` (44 tests) |
| Docs | `DECISIONS.md` D-049…D-057, `ARCHITECTURE.md` meta-key table, `CHANGELOG.md`, this report, `m3/` simulation outputs |

## Tests run (actual results)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx vitest run` | 11 files, **238 passed**, 0 failed |
| `npx tsx tools/content/validate.ts` | 1,117 entries: **898 runnable** (art pending), 219 seed, 0 errors; authored mechanics OK |
| `npx vite build` | built |

## Economy simulation (abstract combat: every fight won; 6 starts × 4 policies × 30 seeds × 50 floors; shop on a random floor 2–4 each act)

Knockout chance per employee per won fight = 5%:

| Policy | Bankrupt | Runs with a payday emergency | Firings / run | Cash after Act 10 (median) | Staff at end |
|---|---|---|---|---|---|
| Conservative | 0% | 0% | 0.4–0.7 | $3.4k–6.2k | 2–3 |
| Expansion | 0% | 0% | 0.4–0.8 | $0.8k–1.0k | 4–6 |
| Upgrade-focused | 0% | 0% | 0.4–0.7 | $0.8k–0.9k | 2–3 |
| Overspend (no reserve) | 0% | 0–73% by start | 0.4–0.7 | $0.4k–0.5k | 4–6 |

At 10% knockout chance, firings rise to 1.4–2.9 per run and 25–40% of companies that never hire lose everyone (`m3/economy-sim-ko10pct.txt`). → Balance target D-052: ≈5% knockout chance per employee per won fight, to be met by enemy scaling in M5.

Limits of this simulation: no elites, events, incidents or losses yet; enemies abstracted. It validates money flow and exploit resistance, not difficulty.

## Balance changes

| Change | Before → after | Evidence |
|---|---|---|
| Standard battle rewards (D-053) | Act 1 $70 … Act 10 $270 → $60 … $230 | economy sim: hoarding reduced; overspending now creates recoverable crunches |
| Shop markup (D-053) | ×1.10 → ×1.20 | same |

## Content coverage

Mechanics authored this milestone: 200 / 200 assets, 50 / 50 policies, 6 / 6 starting health plans (+3 primary-plan policies), 48 / 48 skills, 6 / 6 starting passives. Overall: 898 / 1,117 catalog entries runnable. Still seed-only: 100 events, 60 enemy archetypes, 20 elites, 13 bosses (Mythic gear done), 10 difficulty tiers, 10 environments, 6 research departments.

## Unresolved issues and assumptions

| # | Item | Label | Next step |
|---|---|---|---|
| 1 | Firing rarity depends on combat difficulty (D-052 target 5% KO per won fight). | Tuning target | M5 enemy scaling + full-run sims |
| 2 | OPEN-07 settlement order adopted as default (D-054). | OPEN default | Director may change |
| 3 | Incident/resignation/event meta values recorded but not yet consumed. | Planned | M4 |
| 4 | "Tight" money verified only in abstract sims; real tuning needs elites, events and losses. | Planned | M4/M8 |
| 5 | Workforce cap after Act 2/4/6/8 (+1 each) is a DELEGATED choice; skills/assets may also raise it (max 8). | DELEGATED | Revisit with playtests |
| 6 | No economy UI yet (dashboard, payday, emergency screens). | Planned | M6 |

## Next milestone

**M4 — Run progression internal slice:** act generator (≥2 combats, ≥1 shop, boss on 5), primary encounters, optional elites, events with delayed consequences, incidents, boss reveal, rewards, terminal states, save/resume with committed checkpoints — ending in one playable five-floor act (internal checkpoint, not the final prototype). Plan and questions to be presented before starting.
