# Milestone report — M2 Employee and item lifecycle

| Field | Value |
|---|---|
| Milestone | M2 — Employee and item lifecycle |
| Status | Systems and authored mechanics done; payroll settlement, shops and treatment payment are M3 (economy). |
| Date | 2026-12-11 |
| Version | 0.3.0 |
| Environment | Linux, Node 22.23.5, TypeScript 5, Vitest 2.1.9, Vite 5, Chrome (headless) |

## Requirement IDs implemented (partial unless stated)

EMP-001 (department abilities by rank), EMP-002 (procedural employees, 80 traits with 1–3 starting traits, cap 5, symmetric conflicts, acquisition/replacement), EMP-003 (30 uniques, signatures, once per run), EMP-004 (shared XP, KO share, role bonus, 3-choice level-ups, L10 cap, late recruits), EMP-005 (ranks 3/6/9, consent, salary, no fee), EMP-006 (mastery: permanent path, five ranks, 3 choices, capstones, deferred XP cap, salary), EMP-007 (strikes, firing, dismissal, last-employee guard, free gear return), ITM-001/002/003 (slots, uniqueness, upgrades +3, accessories fixed, resale cap, transfer fees, atomicity, 16 families), COR-003 (post-victory recovery for all six plans; payment in M3), TECH-005, TECH-007.

QA tests referenced: EMP-01 … EMP-12, ITM-01 … ITM-05, POL-03, ECO-03 (resale), plus all M1 COM tests. Full map: `TRACEABILITY.md`.

## Files

| Area | Files |
|---|---|
| Company layer | `src/sim/company/{effects,content,names,employee,company,gear,progression,discipline,recruit,presets}.ts` |
| Engine | `src/sim/combat/{battle,abilities,types}.ts` (effects, triggers, persistent HP, weapon upgrades) |
| Authored data | `content/authored/{traits,uniques,mastery,levelups,gear,combat-weapons}.v1.json`, `content/config/progression.v1.json` |
| Validation | `src/content/validateAuthored.ts`, stage `runnable` in schema/validator |
| Tests | `tests/company/{employees,gear}.test.ts`, `tests/content/authored.test.ts` |
| Docs | `DECISIONS.md` D-037…D-048, `CHANGELOG.md`, this report, `m2/` screenshot + bench |

## Tests run (actual results)

| Command | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx vitest run` | 10 files, **189 passed**, 0 failed (≈12 s) |
| `npx tsx tools/content/validate.ts` | 1,117 entries: 582 runnable (art pending), 535 seed, 0 errors, 0 warnings; authored mechanics OK |
| `npx vite build` | built, JS 260 kB (54.7 kB gzip; now bundles all content data) |
| Exhaustive mastery check (EMP-08) | every legal pick history for all 18 paths has ≥3 choices at ranks I–V; repeats bounded at 2 |
| Ownership property test (ITM-01) | 200 random sequences of add/equip/unequip/upgrade/sell/dismiss: invariants and ledger conservation hold |

## Combat bench with generated companies (100 seeds each)

| Preset | Median | p90 | Player win | Timeouts | Overtime |
|---|---|---|---|---|---|
| Generated Act 1 (4v4) | 30.9 s | 43.6 s | 41% | 0% | 6% |
| Generated Act 4 (5v5) | 30.7 s | 51.8 s | 46% | 0% | 17% |
| Generated Act 7 (6v6) | 31.7 s | 45.4 s | 49% | 0% | 10% |
| Generated Act 10 (8v8) | 33.7 s | 49.3 s | 44% | 0% | 22% |

Both sides are generated the same way, so ~45–50% player wins is the fairness signal. Real enemy archetypes and act scaling (M5) will set actual difficulty.

## Content coverage

| Catalog | Mechanics authored | Notes |
|---|---|---|
| Regular traits | 80 / 80 | + 42-pair symmetric conflict matrix |
| Signature traits | 30 / 30 | |
| Unique employees | 30 / 30 | handcrafted stats, salary, look |
| Mastery upgrades | 90 / 90 | each with a repeatable pick and a capstone variant |
| Weapons | 96 / 96 + 7 Mythic weapons | every weapon has a distinct combat profile |
| Outfits / accessories | 60 / 60 each | |
| Mythic gear | 13 / 13 | one per boss concept |
| Department abilities | 24 / 24 | |

Still seed-only (M3–M5): assets, policies, events, enemies, elites, bosses, skills, difficulty, research, environments, health plans' policy integration.

## Balance changes

None to existing M1 values. New TUNABLE values: D-042 (XP), D-044 (salaries), D-045 (gear economy).

## Unresolved issues and assumptions

| # | Item | Label | Next step |
|---|---|---|---|
| 1 | "Firings should be rare" (D-038) needs measuring once full runs exist; strikes never decay in the spec. A between-act strike decay could help but would be a mechanical change. | Needs director decision if data shows too many firings | Measure in M4/M5 |
| 2 | Treatment fees are computed but paid in M3 (ledger + emergency flow). | Planned | M3 |
| 3 | Economic effects (revenue, payroll capacity, incident risk, event options) are recorded as meta values; consumers arrive in M3/M4. | Planned | M3/M4 |
| 4 | Weather Machine "alternating elements" and Minigun "ramp" are simplified to a single status / fixed burst. | DELEGATED simplification | Revisit with weapon polish |
| 5 | Melee crowds still cluster in the middle of the arena; first names only on tags now. | Presentation | M6 |
| 6 | OPEN-05 safe default adopted (D-046). | OPEN default | Director may override |

## Next milestone

**M3 — Company economy and management:** payroll accrual/payday wiring, capacity and surcharges, treatment payment and emergency liquidation, rare loans with immediate default bankruptcy, recruitment offers, shops (6 offers, rerolls) and maintenance vendors, 200 corporate assets, 50 policies + 6 health plans, all 48 management skills with costs. Plan and questions to be presented before starting.
