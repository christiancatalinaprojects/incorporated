# Milestone report — M7 Offline meta progression

| Field | Value |
|---|---|
| Milestone | M7 — Offline meta progression |
| Status | Done as an internal checkpoint. Everything runs locally with no server, account or network. |
| Date | 2026-12-12 |
| Version | 0.8.0 |
| Environment | Linux, Node 22.23.5, TypeScript 5, Vitest 2.1.9, Vite 5, Playwright + Chrome |

## Requirement IDs implemented (partial unless stated)

- **META-001:** Reputation, research, ~40% initial catalog, achievements, cosmetics, Alumni.
- **META-002:** ten cumulative tiers with a visible modifier list.
- **META-003:** Corporate Expansion from floor 51.
- **META-004:** challenge modifiers with separate records, local daily challenge, local records.
- **SAV-02/06:** slots, backups, export/import, offline.

Scope set by you: no alternative towers (D-084), 25–35 runs to unlock everything (D-085), about 50 achievements with light cosmetics (D-086), no crafting (D-087). Implementation decisions D-088…D-094.

## What changed for the player

- **Main menu:**
  - three save slots, each with Continue, New and Delete;
  - today's daily challenge (management style, tier and two modifiers, with your best result);
  - **Corporate HQ**, showing your Reputation.
- **New run setup:**
  - **difficulty tier** picker; locked tiers show 🔒, and the cumulative changes are listed;
  - optional **challenge modifiers** (12);
  - the share of the catalog you currently have unlocked.
- **During runs:**
  - Reputation and achievements are paid as you go, with a toast when you earn one.
  - Only unlocked content shows up in shops, rewards, the agency, events and new hires.
- **Victory screen:** choose **Retire** or **Corporate Expansion**. Expansion means floor 51 onward, the company keeps everything, caps stay the same, bosses return, and from act 12 two bosses can team up. Your win stays recorded even if Expansion ends badly.
- **Corporate HQ:**
  - **Research:** six departments, 34 projects, each showing what it unlocks.
  - **Achievements:** 53 total; hidden ones show as ??? until earned.
  - **Alumni:** every unique employee you've discovered and their best career.
  - **Records:** career totals, by tier, modified runs (kept separately), recent runs and dailies.
  - **Cosmetics:** company colors, nameplates and office themes (the battle backdrop).
  - **Data:** export and import.

Screens: `m7/screens.png` (menu with slots and daily, setup with tiers and modifiers, research, achievements, records, cosmetics).

## Files

| Area | Files |
|---|---|
| Meta sim (pure) | `src/sim/meta/catalog.ts` (initial split, research batches), `rules.ts` (tiers, modifiers), `daily.ts`, `profile.ts` (reputation, research, achievements, alumni, records, export validation) |
| Integration | `company/availability.ts` (locked list + run-rule effects), `corporate.ts` (rules as an effect source), `shop.ts`, `recruit.ts`, `start.ts`, `run/run.ts`, `run/events.ts` (all pools filtered), `company.ts` (workforce cap ≥ 2), `run/generator.ts` (elite chance, endless roster and combos), `run/enemies.ts` (tier scaling, extra escorts, endless/combo bosses) |
| Data | `content/config/meta.v1.json`, `content/authored/achievements.v1.json` |
| App | `game/hq.ts`, `game/store.ts` (slots, profile, backups, migration of the old single save), `game/game.ts`, `game.css`, `battle/renderer.ts` (office theme) |
| Validation | `validateMeta` (achievement fields, cosmetics, gates, tiers) |
| Tools | `tools/sim/pacing.ts` |
| Tests | `tests/meta/meta.test.ts` (16 tests) |

## Tests run (actual results)

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit` | 0 errors | — |
| `npx vitest run` | 15 files, **323 passed**, 0 failed | 22 s |
| `npm run content:validate` | 0 errors | 0.7 s |
| `npx vite build` | JS 649 kB (152 kB gzip) | 0.9 s |
| Playwright | new run in slot 1 with a modifier → played to floor 15 → Corporate HQ (all tabs) → export → import of that file accepted; no page errors | — |

Key guarantees tested:
- **No double pay:** reputation is never paid twice, whether through double syncs, a save reload or a re-import.
- **One finish per run:** a finished run is recorded once.
- **Locks respected:** every pool respects locks across 25 seeds and all acts.
- **Coverage:** the initial catalog includes all 16 weapon families and all six departments.
- **Research completeness:** every locked item belongs to exactly one project.
- **Tiers:** they stack and toughen enemies and the economy; modified wins don't unlock tiers.
- **Daily challenge:** fixed by the date alone.
- **Endless:** needs a win, starts at floor 51, combos appear, and the win is kept.
- **Imports:** tampered or inconsistent imports are rejected whole.

## Pacing (D-085)

`npx tsx tools/sim/pacing.ts 80` played 80 consecutive bot runs on one profile, buying the cheapest project after each run. Output is in `m7/pacing.txt`.
- **Earnings:** the bot earned about 160 Reputation per run.
- **Affordable projects:** every project it could buy without a gate was bought after **36 runs**.
- **Gated projects:** the achievement-gated final projects took 54 runs, because the bot rarely wins (one win in 80 runs).

People reach more floors, win, climb tiers (+10% Reputation per tier) and earn more of the 53 achievements, so I expect about **25–30 runs** for a regular player. That's in your target; it needs confirming in human playtests (M8).

## Unresolved issues and assumptions

- **Copy:** achievement names, cosmetics and modifier text are placeholder for your review.
- **Board in Expansion:** it can return as a rematch boss; I used the safe default of 2 MP per extra boss (OPEN-04) for combos.
- **Daily dates:** the daily challenge uses the device's local date. That's fine for offline personal records; no date-spoofing protection, as the spec allows.
- **Bundle size:** grew to 649 kB. Code-splitting the lab and HQ is a later optimization.
- **Challenge modifiers:** combined they can be brutal. Their balance is M8 work.

## Next milestone (M8, not started; needs your go-ahead)

Whole-game balance:
- tune with all content in, on human playtests plus simulation;
- difficulty across the ten tiers;
- start styles and boss length;
- elite odds;
- economy, unlock pace and Expansion scaling.

That will need **your playtest sessions**.
