# Architecture (M0, updated M4)

Answers CLAUDE.md "Before changing code" §2: stack and rationale, offline caching, simulation/render separation, test runner, data validation, asset pipeline and desktop path. Label: **DELEGATED** (Claude's call), reversible unless noted.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) | One language for sim, tools, tests and UI; types catch reference mistakes across ~1,100 content entries |
| Build/dev | Vite | Fast dev server, static output that works offline and inside Tauri |
| Tests | Vitest + fast-check | Same TS pipeline; property tests for invariants (ledger conservation, bounded effects, generator fallback) |
| Schemas | Zod | Runtime validation of content and save files with readable errors; the same schema runs at build, load and import |
| Rendering | PixiJS (from M1 visual build) | WebGL 2D with Canvas fallback, handles many sprites and effects on phones; reads sim events only |
| UI screens | Plain TS + DOM components (decision revisited at M6) | Corporate-software UI is forms and tables; avoids a framework until screens prove they need one |
| Persistence | IndexedDB with a transaction journal (M4) | Large structured saves, atomic writes, works offline |
| Offline | Service worker precache of the versioned app shell, content, art, fonts and audio (M6/M7) | Full play after first load with the network off; update is atomic per content version |
| Desktop | Tauri (later) | Wraps the same `dist/` build; the sim and content are reused unchanged |

## Module boundaries

```
src/sim/       pure deterministic core — no DOM, no clock, no Math.random, no float transcendental math
  core/        rng (seeded streams), fixed-point math
  economy/     money, ledger, payroll   (M3 adds shops, healthcare, loans)
  combat/      (M1) fixed-tick battle engine, effects, statuses
  company/     (M2–M3) employees, gear, progression, discipline, economy, shops, management
  run/         (M4) act generator, enemy companies, events/incidents, run state machine, saves, autoplay bot
src/content/   schemas, validation, loaders (shared by tools, tests and the game)
src/app/       presentation: renderer, UI, audio, input — consumes sim output only
tools/         node scripts: content build/validate, traceability, headless simulation
content/       seeds/ (concept rows) → authored/ (runnable definitions, from M2)
docs/spec/     the approved v1.0.1 specification (read-only)
docs/project/  implementation decisions, traceability, proposals, milestone reports
```

`tests/architecture.test.ts` fails the build if `src/sim` imports from `src/app`, touches browser APIs, reads wall-clock time, uses `Math.random` or uses engine-dependent float math.

## Determinism strategy

- **Numbers:** integers only inside the sim (see D-011). One rounding rule (`divRound`, half up).
- **Randomness:** 10 independent sfc32 streams (encounters, boss, combat, recruitment, equipment, events, levelChoices, mastery, shop, cosmetic). UI, playback speed and cosmetics can never shift gameplay draws.
- **Combat clock:** 10 ms fixed tick; rendering interpolates between sim states and never feeds back. 1×/2×/4×/instant all run the same tick loop; instant simply runs it without waiting.
- **Ordering:** every collection processed in stable ID/priority order; simultaneous last KOs resolved after the full tick (player loses ties).
- **Replays:** combat output includes an RNG trace hash, so speed/resume equality is checked by comparing hashes.

## Content pipeline

1. `docs/spec/CONTENT_REGISTER.md` + `CONTENT_BIBLE.md` → `npm run content:build` → `content/seeds/*.json` (`stage: "seed"`).
2. Authoring (M2–M5) replaces seeds with runnable definitions: declarative effects, numeric values, rarity, art refs, test IDs (`stage: "authored"`).
3. `npm run content:validate` checks schemas, LOCKED counts, global ID uniqueness, every reference, structural rules (6 weapons/family, 30/25/25 traits, 5 upgrades/path, skill graph acyclic, 1:1 boss↔Mythic, trait conflicts symmetric, unique trait caps) and display-name collisions. `--production` also fails on any remaining seed.

## Asset pipeline (placeholder-first)

Every art/audio file gets a manifest entry: stable ID, file, creator, license, dimensions, pivot/attachment points, layer, version, `placeholder: true|false`. The release gate fails while any required asset is a placeholder. Final art from the director drops in by ID without code changes. Character rig: modular layers (back gear/hair → rear limb → outfit/body → legs → head/face/front accessory → front arm/weapon → effects), anchors per body size.

## Platform: landscape only (D-004)

Layouts target 16:9 down to phone landscape (~640×360 CSS px). Portrait orientation shows a rotate prompt instead of the game. Touch targets ≥ 44 px; every hover tooltip has a tap equivalent.

## Versioned persistence design (implemented in M4)

| Record | Contents | Versioning |
|---|---|---|
| Profile | reputation ledger, unlocks, alumni, achievements, tier unlocks, settings, local records, completed run IDs | `schemaVersion` |
| Run save (one per slot) | runId, masterSeed, `RngBank` (10 stream states), contentVersion, phase, roster, ledger, payroll entries, debts, ownership indexes, pending offers/choices, scheduled consequences, combat checkpoint | `schemaVersion` + `contentVersion` pinned at run start |
| Journal | monotonic `revision`, last committed transaction key | detects stale tabs and half-written commits |

**As built in M4.** `src/sim/run/save.ts` writes `{format, version, content, checksum, savedFloor, body}`; the body is the whole `RunState` (company, RNG bank, act plan, pending battle with its fixed seed, offers, scheduled consequences, committed encounter keys, claimed award IDs). `src/app/game/store.ts` keeps `current` + `backup` in one IndexedDB store (localStorage if IndexedDB is unavailable). Profile records and the journal arrive with meta progression in M7.

**Run flow.** `src/sim/run/run.ts` is a pure state machine: elevator → (incident) → encounter | event | shop | agency | maintenance | policy vendor → report/rewards → (optional elite) → boss payday → next floor; emergencies interrupt and resume. `fight()` simulates from `battleSetup()`; the UI replays the identical setup and its trace hash must match, so presentation can't change an outcome.

- Every committed decision writes a new revision atomically (single IndexedDB transaction). On load, an incomplete journal entry is rolled back, never half-applied.
- A run resumes against the content snapshot it started with; content updates never silently change an in-progress run.
- Migrations are pure functions `vN → vN+1`, tested on fixture saves; the original save is backed up first and kept if migration fails.
- Export/import uses the same Zod schemas: size/type checks, unknown IDs rejected with a readable error, never overwrites a slot without confirmation. Award/run IDs are idempotent so a re-import cannot duplicate reputation.

## Meta keys (company and employee numbers read outside combat)

| Key | Read by | Meaning |
|---|---|---|
| xpBp, koXpShareBonusBp, roleBonusMaxBp, upgradeQualityBp | progression | XP gain, KO share, role bonus ceiling, level-offer rarity |
| salaryBp (employee), salaryCostBp, uniqueSalaryBp, promotionSalaryBp | employee / finance | personal salary, company payroll modifiers |
| payrollCapacityBp, surchargeReductionBp, workforceCap | finance / company | soft cap, surcharge, hard cap (max 8) |
| revenueBp, assetRevenueBp, passiveIncomeBp | finance | battle revenue (diminishing), passive income (diminishing, capped) |
| shopPriceBp, rerollCostBp, extraShopOffers, highRarityShopBp, tradeInBp, transferFeeBp, upgradeCostBp, gearCostBp | shop / gear | prices and fees (all clamped; never negative) |
| hireCostBp, extraCandidates, diverseCandidates, developedCandidateLevels, uniqueChanceBp | shop (agency) | recruitment |
| treatmentCostBp, koTreatmentCostBp, recoveryBp, koRecoveryBonusBp, treatmentAidMajorPerAct | discipline / finance | healthcare |
| emergencyReserveBp, overdraftMajorPerAct, overdraftRepayBp, bailoutOnce, loanCostBp | finance | emergency aid and loans |
| disciplinePreventBp, strikeWaiveChanceBp, strikePreventPerAct (policy charges), strikeReducePerAct | discipline / payday | strike prevention and reduction |
| sharedKoPrevention, sharedReviveBp, reviveOnceBp | battle setup | rare explicit prevention/revival |
| severanceBp, firstActSeveranceFree | discipline | dismissal cost |
| incidentRiskBp, misconductRiskBp, accidentRiskBp, financialIncidentRiskBp, conflictSeverityBp, resignRiskBp, recruitmentEvents, postVictoryRecruit, event:* | M4 incidents/events | recorded now, consumed in M4 |
