# Milestone report — M1 Combat kernel

| Field | Value |
|---|---|
| Milestone | M1 — Combat kernel |
| Status | Engine + watchable placeholder battle done. Elite/boss mechanics, player gear/progression and economy integration are later milestones. |
| Date | 2026-12-11 |
| Version | 0.2.0 |
| Environment | Linux, Node 22.23.5, TypeScript 5, Vitest 2.1.9, Vite 5, Chrome (headless) for screenshots |

## Requirement IDs implemented (partial unless stated)

COM-001 (automatic side-view combat, auto formation + override, personalities, no friendly fire, guaranteed hits), COM-002 (stats, diminishing mitigation, crits, 10 statuses, 4 reactions), COM-003 (deterministic sim independent of renderer, pause/1×/2×/4×/instant, simultaneous KO = loss, overtime, hard limit, bounded revival), COM-004 (2/4/6 department + family synergies, 15 mixed pairs, battle-start snapshot, proficiency 10%), EMP-001 (24 department abilities by rank), TECH-004. QA tests: COM-01 … COM-12 and COM-14. **COM-13 (boss phases) deferred to M5** with bosses.

## Files

| Area | Files |
|---|---|
| Engine | `src/sim/combat/{types,stats,synergy,abilities,weapons,battle,teams}.ts` |
| Data | `content/config/combat.v1.json` (constants, department bases, synergy values), `content/authored/combat-weapons.v1.json` (16 weapons + 6 unarmed) |
| Viewer | `src/app/main.ts`, `src/app/battle/renderer.ts`, `src/app/shell.css` |
| Tools | `tools/sim/bench.ts` |
| Tests | `tests/combat/combat.test.ts` (58 tests) |
| Docs | `DECISIONS.md` D-025…D-036, `CHANGELOG.md`, this report, screenshots in `m1/` |

## Tests run (actual results)

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit` | 0 errors | — |
| `npx vitest run` | 7 files, **134 passed**, 0 failed | 13.6 s total incl. validation + build |
| `npx tsx tools/content/validate.ts` | 1,117 entries, 0 errors, 0 warnings | — |
| `npx vite build` | JS 64.3 kB (21.1 kB gzip) | 0.4 s |
| Headless screenshots | desktop 1366×768 (4v4, 8v8, report), phone landscape 844×390, phone portrait 390×844 (rotate prompt) | no page errors (one 404: missing favicon) |

## Combat bench (100 seeds per preset, seeds 7919×1…100)

| Preset | p10 | Median | p90 | Player win | Timeouts | Overtime | ms/battle |
|---|---|---|---|---|---|---|---|
| Act 1 brawl 4v4 | 25.8 s | 27.6 s | 29.2 s | 100% | 0% | 0% | 12.9 |
| Mirror 5v5 | 30.0 s | 34.2 s | 48.6 s | 59% | 0% | 13% | 20.3 |
| Melee vs Ranged 4v4 | 16.1 s | 18.1 s | 20.8 s | 42% | 0% | 0% | 8.2 |
| Status showcase 4v4 | 24.6 s | 26.2 s | 27.6 s | 0% | 0% | 0% | 16.6 |
| Intern Army 3v8 | 27.4 s | 33.9 s | 53.5 s | 21% | 0% | 24% | 21.7 |
| Directors 8v8 | 40.9 s | 46.5 s | 58.6 s | 12% | 0% | 61% | 53.0 |

Presets are deliberately unequal test matchups, not real encounters; one-sided win rates (100%/0%) reflect the matchup, not a balance verdict. The mirror match is the fairness check (59/41 over 100 seeds).

## Balance changes

| Change | Before → after | Evidence |
|---|---|---|
| Splash secondary targets no longer knocked back (D-030) | Melee vs Ranged: ranged won 88% → 42–48% | bench 50–100 seeds |
| Team approach lanes 30 units apart (D-033) | Mirror p90 62.8 s → 48.6 s; crowds no longer stack | bench + screenshots |

## Performance

Instant resolution: 8–53 ms per battle on this machine (2 CPU cores), well under one frame budget for the largest 8v8. Live playback renders at display refresh with ~1–7 sim ticks per frame.

## Content coverage

Combat profiles: 16 / 96 weapons (one per family, all 16 families represented), 6 / 6 unarmed department attacks, 24 / 24 department abilities (first-pass numbers), 10 / 10 statuses, 4 / 4 reactions, synergy values for 6 departments, 16 families, 15 pairs. Catalog entries remain `seed` stage until fully authored (M2–M5).

## Unresolved issues and assumptions

| # | Item | Label | Next step |
|---|---|---|---|
| 1 | Late-game 8v8 fights run long (median 46.5 s, 61% reach overtime). | TUNABLE | Re-tune with real enemy scaling and level-up values (M2/M5). |
| 2 | Level bonus in presets is a placeholder (+4% HP, +1 power/int per level). | Placeholder | Replaced by level-up choices in M2. |
| 3 | Economic synergies (Accounting revenue, Improvised affordability, 3 economic pairs) and Profit Margin produce entitlements only. | By design | Settled by the economy in M3. |
| 4 | Ability names and reactions can still crowd the screen in 8v8; name tags overlap in clusters. | Presentation | Final UI/art pass in M6. |
| 5 | COM-13 boss phases not testable yet. | Deferred | M5. |
| 6 | Music source still undecided (D-008). | OPEN | — |

## Next milestone

**M2 — Employee and item lifecycle:** procedural employee generation, unique identities and signatures, traits and the full compatibility matrix, levels (three-choice level-ups), ranks, mastery (with exhaustive three-choice validation), discipline/strikes, gear slots/fees/upgrades/uniqueness, and combat profiles for the remaining 80 weapons plus outfits and accessories. Plan and questions to be presented before starting.
