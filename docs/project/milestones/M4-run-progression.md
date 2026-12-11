# Milestone report — M4 Run progression

| Field | Value |
|---|---|
| Milestone | M4 — Run progression internal slice |
| Status | Done as an internal checkpoint. A whole 50-floor run is playable in the browser with placeholder art. Exclusive boss/elite mechanics, rematch enhancements, the remaining 75 events, endless mode, meta progression and final presentation are later milestones. |
| Date | 2026-12-12 |
| Version | 0.5.0 |
| Environment | Linux, Node 22.23.5, TypeScript 5, Vitest 2.1.9, Vite 5, Playwright + Chrome for UI checks |

## Requirement IDs implemented (partial unless stated)

RUN-001 (50 floors, 10 acts, boss every fifth floor, Board fixed at 50), RUN-002 (constructive act layouts: ≥2 combat incl. mandatory elites, ≥1 shop, flexible slots, optional elites that don't count toward required combats), RUN-004 (all failure states; victory recorded only after the final payday settles), RUN-005 (reward choices, mythic chance, duplicate compensation), ECO-004 (events with disclosed odds, gates, delayed consequences; incidents with disclosed risk), TECH-003 (floor loop order), TECH-005 (versioned, checksummed saves with backup; IndexedDB), TECH-008 (seeded generation, enemies with real gear and shared mechanics, act scaling, major-event no-repeat with generic fallback, delayed targets revalidated), PRE-002 (first-pass dashboard, personnel, inventory, corporate, battle controls).

QA tests referenced this milestone: GEN-01, GEN-04, GEN-05, GEN-06, RUN-01, RUN-02, RUN-03, ECO-05, SAV-01, SAV-03, SAV-04, SAV-05, SAV-07. Full map: `TRACEABILITY.md` (**66 / 84** QA regression IDs referenced, up from 57).

## What you can do in the build

`npm run dev` → **New run** → name the company, pick a management style and one of three founding teams → ride the elevator floor by floor:

- **Floor types:** Staffing Agency (always floor 1), fights, Office Supply Store, workplace events, Maintenance Closet (upgrades), Policy Consultant, mandatory elites, the act boss.
- **Before each floor:** see the next floor, the act's boss (revealed at act start), the opponents' firm and the incident risk.
- **Fights:** preview both rosters, then watch with pause, 1×, 2×, 4× or Instant. Results always match the simulation, which checks a trace hash.
- **After a fight:** a report, then healthcare, XP and strikes are applied. Elites and bosses offer a reward choice.
- **Optional elites:** offered about every other act. You can always decline; losing one ends the run.
- **Payday:** after each boss. An unpaid bill triggers a restricted emergency where you can only sell gear or declare bankruptcy.
- **Management:** between floors you can handle level-ups, promotions, mastery, equip and sell, dismiss, and buy skills.
- **Saving:** the run autosaves after every action. **Continue** resumes it, and a damaged save falls back to the backup.
- The Combat Lab is still under the menu.

Screenshots: `m4/` (setup, elevator, encounter, report, shop, personnel, phone battle).

## Files

| Area | Files |
|---|---|
| Run layer (pure) | `src/sim/run/{generator,enemies,events,run,save,bot}.ts` |
| Data | `content/config/run.v1.json` (layout, enemy curves, rewards, incidents), `content/authored/events.v1.json` (25 events) |
| Company changes | `start.ts` (D-062 team guarantee), `corporate.v1.json` (D-063 Micromanager) |
| Validation | `validateAuthored.ts` validates events (schema, odds = 100%, known IDs and traits) and boss mythics; seed build marks authored events runnable |
| App | `src/app/main.ts` (router), `src/app/game/{game,panels,fmt,store}.ts`, `game.css`, `src/app/lab.ts` (Combat Lab moved) |
| Tools | `tools/sim/run.ts` (full runs with real combat), `tools/sim/tune-enemies.ts` (sequential calibration); npm scripts `sim:run`, `sim:tune`, `sim:economy` |
| Tests | `tests/run/run.test.ts` (23 tests) |
| Docs | `DECISIONS.md` D-061…D-067, `ARCHITECTURE.md` (run flow, saves as built), `CHANGELOG.md` 0.5.0, README status, this report, `m4/` |

## Tests run (actual results)

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit` | 0 errors | — |
| `npx vitest run` | 12 files, **267 passed**, 0 failed | 17.9 s |
| `npm run content:validate` | 1,117 entries: **923 runnable** (art pending), 194 seed, 0 errors; authored mechanics OK | 0.7 s |
| `npx vite build` | built; JS 494 kB (109 kB gzip), CSS 10 kB | 2.4 s |
| Playwright click-through | new run → floors 1–7 until a run-ending elite on desktop 1280×760; agency, battle, report and all tabs on phone 844×390; no page errors (favicon 404 only) | — |

## Balance: full runs with real combat

`npx tsx tools/sim/run.ts 16`: 6 starts × 16 seeds, played by the "reasonable" bot. The bot takes the first level-up option, buys cheap gear, hires up to 3+ within capacity, and accepts optional elites when its team is healthy. It has no formation or build strategy, so it is weaker than a human.

| Act | Standard win % | Elite win % | Boss win % | Median fight (standard) |
|---|---|---|---|---|
| 1 | 97 | 94 | 97 | 19.5 s |
| 2 | 96 | 92 | 100 | 21.5 s |
| 3–7 | 95–99 | 87–97 | 90–100 | 22–30 s |
| 8–10 | 90–95 | 69–100 | 82–100 | 26–37 s |

Full table: `m4/run-sim-summary.txt`.

- **Knockouts:** 1.9% per employee per won fight. Firings average 0.04 per run, which meets "firings rare" (D-038 / D-052). This is below the 5% ceiling because the win-rate floor binds first.
- **Incidents:** 0.8 per run (D-059 "rare").
- **Bot victories:** 11% overall. By start: Entrepreneur 31%, Micromanager 19%, Capitalist 13%, Nepotist 6%, Innovator 0%, People Person 0%.
- **Performance:** a full simulated run takes 0.28 s (p50), including every battle.

Findings for M5/M8, not hidden:
1. **Elite and boss tuning is provisional.**
   - Acts 1–4 were calibrated from real run snapshots. Acts 5–10 had too few surviving bot runs, so those curves are extrapolated and hand-adjusted (`m4/tune.log`).
   - Boss numbers will change once M5 adds real boss mechanics.
2. **The six starts are far apart.** Innovator and People Person never won with the bot. Their identities are economic (cheaper upgrades, more XP) and the bot doesn't exploit them. This is a start-balance item for M8.
3. **Enemy damage multipliers are low (27–50%).** Generated enemies level, promote and gear up faster than the bot. Before M8 I'd rather slow enemy level and gear growth so the curves sit near 100%, which is easier to reason about. The current result is the same; only the numbers look odd.
4. **Late acts get harder for the bot** (act 8 elites 69%). This matches the economy sim: the bot's power growth flattens.

## Unresolved issues and assumptions

- **Boss and elite mechanics are placeholders.** Bosses are a named champion (higher HP, power and defense) with escorts. Exclusive mechanics, phases and rematch enhancements are M5 (GEN-05/06 partial).
- **Events:** 25 of 100 are authored. The rest stay seed.
- **Formation:** automatic only. Manual override arrives with the M6 UI.
- **Tutorial and Janet** are M6 (PRE-002 partial).
- **Endless (floor 51+), difficulty tiers, daily challenge, profile and export/import** are M7.
- **Saves:**
  - One run slot. The profile record and the journal (stale-tab detection) arrive with M7.
  - The integrity checksum catches corruption, not determined tampering, which is acceptable offline.
- **Copy:** all player-facing text is first-pass placeholder written to the "go hard" humor direction (D-006) and still needs your review. Event names come from the content register.

## Performance

- **Simulation:** about 280 ms for a full 50-floor run with real battles (p50, headless).
- **Save size:** grows with the ledger. A late-run save is roughly 100–300 kB of JSON.
- **UI:** placeholder; not profiled yet (M6).

## Content coverage

- **Content entries:** 923 / 1,117 runnable (+25 events).
- **Archetypes and bosses:** all 60 enemy archetypes and all 13 boss concepts appear through generation. Archetype behavior comes from their department/family hints until M5 authors them properly.

## Next milestone (M5, not started; needs your go-ahead)

Full content and bosses:
- 13 boss concepts with exclusive mechanics and rematch enhancements.
- Elite archetype mechanics.
- The remaining 75 events.
- Unique recruits through events and vendors.
- Re-calibrating all ten acts once bosses are real.
