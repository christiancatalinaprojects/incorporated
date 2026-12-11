# Milestone report — M5 Content and bosses

| Field | Value |
|---|---|
| Milestone | M5 — Full content and bosses |
| Status | Done as an internal checkpoint. All 13 bosses, 20 elites and 100 events are playable. Art, audio and final balance (human playtests) remain M6/M8. |
| Date | 2026-12-12 |
| Version | 0.6.0 |
| Environment | Linux, Node 22.23.5, TypeScript 5, Vitest 2.1.9, Vite 5, Playwright + Chrome |

## Requirement IDs implemented (partial unless stated)

RUN-002 (boss roster, act reveal with abilities and major threats, enhanced rematches, fixed Board), RUN-005 (boss/elite rewards and mythic chance from M4), COM-001 (exclusive elite/boss mechanics, threats inspectable before combat), COM-003 (boss overtime schedule under the same 120 s hard limit), GEN-05/06, ECO-004 (all 100 events), MGT-002 (rare explicit restructuring refund), D-068…D-077.

QA tests referenced this milestone: GEN-02, GEN-05, GEN-06 (plus everything earlier). `TRACEABILITY.md`: **67 / 84** QA regression IDs referenced.

## What changed for the player

- **Bosses (D-068).** Each boss has:
  - an intro line;
  - 2–3 timed mechanics;
  - a telegraphed signature move (a red warning banner, then the hit about two seconds later);
  - two HP phases with gold banners;
  - most also call in reinforcements.

  The Board of Directors is the Chairman plus five department directors. Every director who falls triggers an Emergency Board Meeting, up to four times.
- **Rematches.** A boss you already met this run returns tougher, with an extra trick, and the preview says "Rematch".
- **Elites (D-075).** All 20 elite concepts have their own mechanic, and the preview lists its threats.
- **Act reveal.** The elevator shows the act's boss and its threats when the act begins.
- **Events (D-071).** All 100 are written; the new 75 are in the go-hard tone. `docs/project/EVENT_REVIEW.md` lists every choice, cost, odds and outcome for your one review pass.
- **Starts (D-070/D-076).** Innovator weapons start at +1 and its upgrades cost 40% less. People Person starts at level 2 with +40% XP. Nepotist always sees a unique in its first team option.
- **Combat Lab.** Every boss is selectable in the Lab (menu → Combat Lab) for quick viewing.

Screenshot: `m5/boss-fights.png` (Franchisee with reinforcements, the Board's opening, Hustle Bro).

## Files

| Area | Files |
|---|---|
| Engine | `combat/abilities.ts` (boss selectors, triggers, actions), `combat/battle.ts` (boss actions, telegraph scheduler, summons, adaptation, healing cuts, ally-KO trigger, boss overtime), `combat/types.ts` |
| Data | `content/authored/bosses.v1.json`, `elites.v1.json`, `events.v1.json` (100), `content/config/boss-tuning.v1.json`, `combat.v1.json` (bossOvertime), `run.v1.json` (boss curve), `corporate.v1.json` (start passives) |
| Run layer | `run/enemies.ts` (boss/elite teams, rematch), `run/events.ts` (new effects, shared Penthouse/Boardroom pool), `run/run.ts`, `run/bot.ts` (maintenance upgrades) |
| Company | `company/start.ts` (start identities) |
| Validation | `validateAuthored.ts`: boss-only action schema (player content can't use it), ≥2 phases, telegraph, rematch, threats, summon weapons, 20 elites, 100 events |
| App | `battle/renderer.ts` (banners, boss HP bar, larger bosses/leaders, reinforcements), `game/game.ts` (threat lists), `lab.ts` (boss presets) |
| Tools | `tools/sim/tune-bosses.ts`, `tools/content/event-review.ts` |
| Tests | `tests/run/bosses.test.ts` (27 tests); payday test decoupled from boss balance |

## Tests run (actual results)

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit` | 0 errors | — |
| `npx vitest run` | 13 files, **294 passed**, 0 failed | ~22 s |
| `npm run content:validate` | 1,117 entries: **956 runnable** (art pending), 161 seed, 0 errors; authored mechanics OK | 0.7 s |
| `npx vite build` | built | 1.2 s |
| Playwright | Combat Lab boss fights (Franchisee, Board, Hustle Bro): banners, HP bar and reinforcements render; no page errors | — |

## Balance: full runs with real bosses and elites

`npx tsx tools/sim/run.ts 16`: 96 runs, using the bot. The bot accepts every optional elite when it's healthy, takes the first level-up option, and now upgrades gear at maintenance.

| Act | Standard win % | Elite win % (target ≈80%) | Boss win % | Boss median length |
|---|---|---|---|---|
| 1–3 | 98–99 | 84–86 | 88–94 | 42–53 s |
| 4–7 | 93–100 | 73–100 | 93–97 | 50–59 s |
| 8–9 | 91–100 | 75–100 | 87–94 | 59–66 s |
| 10 (Board) | 88 | 83 | 67 (9 fights) | 91 s |

- **Firings:** knockouts hit 1.6% of employees per won fight; firings average 0.05 per run.
- **Bot victories:** 6% (6 of 96). That's lower than M4's 11% because bosses and elites now have real mechanics. By start: Entrepreneur 19%; Capitalist, Innovator and Micromanager 6% each; Nepotist and People Person 0%. Optional elites cause most of the deaths, because the bot accepts every one.

Boss tuning (`m5/tune-bosses.log`):
- Eleven bosses were calibrated per boss from real bot companies at acts 2, 4 and 6. The targets were about 90% wins, about 62 s winning fights, and at most 2% timeouts.
- Union Buster and the Board kept timing out. I fixed their mechanics (Union Buster had a self-shielding Mythic weapon; the Board had too much healing and shielding) and set their numbers by hand.
- The act boss curve was then reshaped from the full-run results.

**Honest caveats:**
1. Many bosses landed at the bottom of the damage range (10%). Their mechanics, not raw damage, are what beat weak bot teams, while strong companies melt them. In the Combat Lab, a generated company beat Hustle Bro in 17 s.
2. Expect real players to find bosses shorter and easier than the bot does. Final targets need human playtests (M8).
3. Bosses run 42–66 s for acts 1–9, a little under your 60–90 s target. Raising HP further caused timeouts for weaker companies. Proper length tuning belongs in M8 with real players.
4. The Board sample is small (9 fights), because few bot runs reach floor 50.

## Unresolved issues and assumptions

- **Copy and art:** all boss lines, threat text and the 75 new events are placeholder copy for your review. Bosses are bigger stick figures; distinctive boss art is M6.
- **Mythic items:** they keep their M2 effects. Bosses now wield their own Mythic weapon where its slot is a weapon.
- **Starts:** still far apart for the bot. People Person and Nepotist rely on choices the bot makes poorly; this needs human playtests.
- **HP bar:** the boss HP bar marks 60/50/25% for every boss, while actual phase thresholds vary by boss. It will be fixed with the M6 UI.
- **Endless boss combinations** are M7.

## Next milestone (M6, not started; needs your go-ahead)

Presentation:
- final UI pass;
- the tutorial with Janet;
- manual formation override;
- accessibility settings;
- the art pipeline for your director-made art (D-007);
- placeholder audio hooks (music is still open, D-008);
- service-worker offline caching.
