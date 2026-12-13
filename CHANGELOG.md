# Changelog

Rows are appended in the same column order. Versions are internal engineering builds, not releases.

| Version | Date | Milestone | Change | Requirement IDs | Tests |
|---|---|---|---|---|---|
| 0.1.0 | 2026-12-11 | M0 | Repo skeleton: TypeScript, Vite, Vitest, fast-check, Zod; spec copied to `docs/spec/` | TECH-001 | architecture.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Seeded RNG streams (sfc32, 10 independent streams, golden fixture) | TECH-008, GEN-08, SAV-02 | core/rng.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Integer fixed-point math, mitigation and attack-interval helpers with bounds | TECH-004, COM-06 | core/fixed.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Idempotent append-only cash ledger (no negative funds, conservation) | TECH-006, ECO-04, ECO-10, SAV-01 | economy/ledger.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Payroll accrual with exact five-floor split and snapshot surcharges | ECO-001, ECO-01, ECO-02, ECO-07 | economy/payroll.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Content schema registry, 1,117 seed entries from register/bible, validator with locked counts and references | TECH-002, QA §3 | content/catalog.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Traceability generator, decision log, architecture doc, rename proposals batch 1 | CLAUDE.md §3 | — |
| 0.1.0 | 2026-12-11 | M0 | Placeholder app shell with landscape-only rotate screen | D-004 | — |
| 0.1.1 | 2026-12-11 | M0 | Applied approved rename batch 1 (18 names, IDs unchanged); tier 4 "Crunch Time"; 0 name collisions remain | D-019, D-020 | content/catalog.test.ts |
| 0.2.0 | 2026-12-11 | M1 | Combat stat pipeline (layered modifiers, clamps) and battle-start synergy snapshot (department 2/4/6, family 2/4/6, 15 mixed pairs) | COM-002, COM-004, COM-06, COM-11, COM-12 | combat/combat.test.ts |
| 0.2.0 | 2026-12-11 | M1 | Deterministic 10 ms battle engine: formation, 8 personalities, movement, 6 weapon behaviors, projectiles, knockback, 10 statuses, 4 reactions, 24 abilities, interception, KO prevention/revival, overtime, hard limit | COM-001, COM-003, TECH-004, COM-01–COM-10, COM-14 | combat/combat.test.ts |
| 0.2.0 | 2026-12-11 | M1 | Headless combat bench (`npx tsx tools/sim/bench.ts`) | BALANCE §Simulation 1 | — |
| 0.2.0 | 2026-12-11 | M1 | Combat Lab viewer: stick rigs, pause/1×/2×/4×/instant, big-moment numbers + toggle, status chips with shapes, landscape phone layout | COM-003, D-021, D-024, D-004 | manual screenshots |
| 0.3.0 | 2026-12-11 | M2 | Effect system: dynamic, snapshot and triggered effects; persistent HP; weapon upgrades | COM-004, COR-001, D-040 | combat/combat.test.ts, company/employees.test.ts |
| 0.3.0 | 2026-12-11 | M2 | Authored mechanics: 80 traits + full conflict matrix, 30 signatures, 30 unique profiles, 90 mastery upgrades + capstones, level-up pool, 229 gear items, 103 weapon profiles | EMP-002/003/006, ITM-001/003, D-041 | content/authored.test.ts |
| 0.3.0 | 2026-12-11 | M2 | Employee lifecycle: generation, late recruits, XP/levels/offers, promotions, mastery, discipline/firing, dismissal, healthcare recovery, trait acquisition | EMP-001–007, COR-003, TECH-005 | company/employees.test.ts |
| 0.3.0 | 2026-12-11 | M2 | Gear lifecycle: ownership invariants, equip/transfer/displace, upgrades, resale caps, duplicate compensation, free return on removal | ITM-001/002, TECH-007 | company/gear.test.ts |
| 0.3.0 | 2026-12-11 | M2 | Generated-company presets in Combat Lab and bench | BALANCE §Simulation 1 | bench |
| 0.4.0 | 2026-12-12 | M3 | Economy config: six management starts, capacity growth, ten-act rewards, shop/reroll/asset/policy prices, loans, treatment scaling, MP costs | ECO-001/002/003, MGT-001 | economy/finance.test.ts |
| 0.4.0 | 2026-12-12 | M3 | Authored corporate content: 200 assets, 50 policies (+conflicts, 3 primary plans), 48 skills, 6 starting passives | COR-001/002, MGT-002 | content/authored.test.ts |
| 0.4.0 | 2026-12-12 | M3 | Finance: floor commit accrual, revenue with diminishing returns, payday, treatment, emergency aid/liquidation/bankruptcy, loans with immediate default, passive income, forecast, MP ledger | ECO-001/002, COR-003, TECH-003/006 | economy/finance.test.ts |
| 0.4.0 | 2026-12-12 | M3 | Shops (6 persisted offers, escalating rerolls, no-stock fallback), policy vendor, recruitment agency, asset/policy rewards, primary plan replacement, skills purchase | ECO-003, COR-001/002, MGT-002 | economy/finance.test.ts |
| 0.4.0 | 2026-12-12 | M3 | Economy cash-flow simulation (6 starts × 4 policies × 50 floors) and tuning D-052/D-053 | BALANCE §Simulation 2 | tools/sim/economy.ts |
| 0.5.0 | 2026-12-12 | M4 | Act generator (constructive layouts, Act 1 opens at the agency, optional/mandatory elites, boss selection preferring unseen concepts, Board fixed at 50) and act-scaled enemy companies built from the 60 archetypes with real gear | RUN-001/002, TECH-008 | run/run.test.ts (GEN-01, GEN-05, GEN-06) |
| 0.5.0 | 2026-12-12 | M4 | Events engine with disclosed odds, gates, optional costs, mandatory fines, delayed consequences, loan/elite/candidate outcomes; 25 authored events; rare incidents with disclosed risk | ECO-004, RUN-005 | run/run.test.ts (GEN-04) |
| 0.5.0 | 2026-12-12 | M4 | Run state machine (floor loop, rewards with unique award IDs, optional elites, payday, emergencies, terminal states, victory after settlement), autoplay bot, checksummed versioned saves with backup | RUN-001…005, TECH-005 | run/run.test.ts (RUN-01..03, ECO-05, SAV-01/03/04/05/07) |
| 0.5.0 | 2026-12-12 | M4 | Playable browser UI (menu, setup, dashboard, elevator, encounter preview, battle replay with pause/1×/2×/4×/instant, report, rewards, events, shop, agency, maintenance, policy vendor, elite offer, payday, emergency, personnel/inventory/corporate tabs, log, game over/victory, autosave/continue) | PRE-002 (partial), D-060 | Playwright click-through (desktop 1280×760, phone 844×390) |
| 0.5.0 | 2026-12-12 | M4 | Enemy calibration and full-run simulation tools; curves D-064; starts D-061/D-062/D-063 | BALANCE §Simulation 1/4 | tools/sim/tune-enemies.ts, tools/sim/run.ts |
| 0.6.0 | 2026-12-12 | M5 | Boss engine: telegraphs, HP phases, bounded summons, sacrifice, top-stat/synergy/healing suppression, adaptation, payroll pressure, ally-knockout reactions; boss overtime schedule | COM-001/003, RUN-002, D-068, D-072, D-073 | run/bosses.test.ts |
| 0.6.0 | 2026-12-12 | M5 | All 13 bosses authored (full spectacle, threats, rematch mechanics), Board = Chairman + 5 directors, per-boss tuning; 20 elite concepts with exclusive mechanics | RUN-002/005, GEN-05, GEN-06, D-074, D-075 | run/bosses.test.ts |
| 0.6.0 | 2026-12-12 | M5 | Remaining 75 events authored (all 100), new event effects, unique recruits via events, director review batch EVENT_REVIEW.md | ECO-004, D-071, D-077 | run/bosses.test.ts, content:validate |
| 0.6.0 | 2026-12-12 | M5 | Start identity buffs (Innovator, People Person, Nepotist); bot upgrades gear; boss curve re-tuned; boss/elite UI (threat lists, banners, boss HP bar, larger bosses), every boss in the Combat Lab | D-070, D-076, PRE-002 | tools/sim/run.ts, tools/sim/tune-bosses.ts |
| 0.7.0 | 2026-12-12 | M6 | Settings and accessibility (scale, high contrast, reduced motion, numbers, volumes), manual formation override kept between fights | PRE-002, COM-001, D-082, D-083 | app/presentation.test.ts |
| 0.7.0 | 2026-12-12 | M6 | Janet's light-touch tips (17 moments, skippable, replayable) and a detailed defeat explanation | PRE-002, D-079 | app/presentation.test.ts |
| 0.7.0 | 2026-12-12 | M6 | Code-generated sound effects (hits, crits, KOs, telegraphs, phases, reinforcements, shop, payday, level-ups, win/lose) | D-080 | Playwright smoke |
| 0.7.0 | 2026-12-12 | M6 | Body-part PNG art pipeline (manifest, provenance validation, image rig with vector fallback), template kit and ART_SPEC | PRE-001, D-078 | app/presentation.test.ts, pipeline-test.png |
| 0.7.0 | 2026-12-12 | M6 | Offline: generated service worker precache + web app manifest + icon | SAV-06 (partial), D-081 | Playwright offline reload |
| 0.8.0 | 2026-12-12 | M7 | Unlockable catalog (~40% initial), 34 research projects, availability filtering for every player-facing pool | META-001, D-088, D-089 | meta/meta.test.ts |
| 0.8.0 | 2026-12-12 | M7 | Corporate Reputation (idempotent per run), 53 achievements, 30 cosmetics, Company Alumni, local records | META-001, D-086, D-090 | meta/meta.test.ts |
| 0.8.0 | 2026-12-12 | M7 | Ten cumulative difficulty tiers, 12 challenge modifiers, date-seeded daily challenge | META-002, META-004, D-091, D-092 | meta/meta.test.ts |
| 0.8.0 | 2026-12-12 | M7 | Corporate Expansion endless mode from floor 51 with boss rematches and combinations | META-003, D-093 | meta/meta.test.ts |
| 0.8.0 | 2026-12-12 | M7 | Save slots, profile backup, export/import bundle; Corporate HQ screens; unlock pacing tool | SAV-02/06 (partial), D-094 | Playwright (run, HQ, export, import) |
| 0.8.1 | 2026-12-13 | M8 | Playtest build 1: 📝 notes and an automatic fight log saved in the profile and included in the export; in-page dialogs (hosted page blocks browser pop-ups); export via the hosted page's download, with clipboard fallback; published as a private link | D-095, D-096, D-097 | meta/meta.test.ts (playtest data); viewer check |
| 0.8.2 | 2026-12-13 | M8 | QoL pass: status strip with payday countdown, 3 tabs, fixed primary action + Enter, battle speed memory and shortcuts, optional auto-continue, fight recap highlights, gear comparison and proficiency in shop/rewards/equip menu, shop sort/filter and safe-to-spend, payday reserve warning, leave-floor reminders, tooltips (hover/long-press), roster sort and badges, glossary, end-of-run timeline and summary; playtest build 2 published | D-098, D-099, D-100, D-101 | app/qol.test.ts (9); full suite 333 passed; Playwright desktop 1280×720 + phone 844×390, no page errors |
