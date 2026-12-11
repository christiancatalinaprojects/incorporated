# CLAUDE.md — Incorporated project operating contract

## Mission
Build Incorporated, an offline-first browser-based corporate management auto-battler roguelite, to the approved v1.0.1 creative specification. The creative director owns gameplay and creative decisions. ChatGPT serves as design lead; you are the developer with explicit authority to choose the technical architecture and balance numbers.

## Before changing code
1. Read README, GDD, TECHNICAL_SPEC, DECISION_REGISTER, CONTENT_BIBLE, CONTENT_REGISTER, ART_DIRECTION, UI_UX_SPEC, AUDIO_DIRECTION, BALANCE_GUIDELINES, DEVELOPMENT_ROADMAP, QA_SPEC and BALANCE_CONFIG.
2. Inventory repository state; do not assume an existing implementation. Choose a browser-first stack and explain rationale, offline caching, simulation/render separation, test runner, data validation, asset pipeline and future desktop packaging path. No backend needed.
3. Establish requirement IDs and traceability, a data schema registry, a reproducible test harness, and a changelog. Mark every decision LOCKED/TUNABLE/DELEGATED/OPEN. Never convert a content seed into a claim of user approval.
4. Identify dependency order and report blockers. Implement incremental internal milestones. Do not wait until all catalogs are built to test subsystems. Finish all approved content before whole-game balance testing and deliver the full 50-floor experience with finished original/licensed art/audio.

## Non-negotiable product constraints
- 50 standard floors, 10 five-floor acts, bosses on multiples of five; 13 reusable concepts, fixed Board of Directors at 50; enhanced rematches. At least two pre-boss combat encounters and one shop per act. Optional extra elites, between-floor incidents. Endless from 51 only after recorded standard victory.
- Entirely automatic deterministic side-view combat; no player-issued attacks or abilities. Automatic formations with optional manual override. Pause, 1×, 2×, 4×, instant resolution; no skipping simulation or consequences. All playback modes must agree on outcomes.
- Company is the build: six departments, eight personalities, 80 regular traits + 30 immutable signatures, 30 unique recruits, separate level/rank/mastery, meaningful costs. No bench; all employed participate. Last employee cannot be voluntarily dismissed. Loss of all employees or inability to satisfy mandatory obligations ends run; loan default immediately bankrupts. No hard counters that invalidate legitimate builds.
- Full approved item and content targets; preserve equipment uniqueness among currently owned items, one recruitment per unique per run, atomic changes, free equipment returns on removal, finite standard caps even in endless. No online leaderboard, account, server, authentication, cloud save or verification work now.
- Retro Flash-inspired modular original characters; corporate software UI, responsive desktop-first/touch-compatible, accessible settings; elevator jazz and escalating arcade combat music. Do not copy Office Wars art/code/audio or other third-party assets.
- Horizontal meta progression, all six management specializations/departments and 16 weapon families available initially, roughly 40% unlockable catalog initially available, local date-seeded daily challenges, local records/export/import, fully offline after installation/caching. Separate modified-run records; no server dependency.

## Authority
LOCKED requirements cannot be redesigned without explicit creative director approval. TUNABLE values (damage, stats, XP, prices, salary amounts/multipliers, probabilities, difficulty scaling, management costs, cooldowns, caps on numerical effects) can be adjusted autonomously if locked structural thresholds and design intent remain intact. Log important changes with before/after, why, seed/sample size, simulation and human-playtest evidence. DELEGATED details include architecture and incomplete item/event/trait effects, implementation, content production and presentation details consistent with approved concepts. OPEN decisions with material player impact must be presented rather than silently resolved permanently. Do not invent new major systems, remove approved systems for convenience, or treat a prototype shortcut as the final deliverable.

## Engineering behavior
- Pure deterministic simulation core; presentation consumes events and cannot affect outcome or RNG. Separate seeded random streams and versioned content snapshots. Test all speeds/instant/resume for equal results. Stable ordering, fixed tick or deterministic event queue, numeric precision strategy, bounded effects and runtime limits.
- Data-driven IDs, declarative effects, validated references and compatibility matrices; content schemas and migration policies. No giant bespoke conditionals for every item. Explicit effect priority, trigger source provenance, stack bounds and recursion guards.
- Transaction-safe persistent state, deterministic pending offers, unique award IDs, committed checkpoints, safe save migration/import validation. Avoid silent data loss. Offline core must survive reload and network outage.
- Test before expanding: unit, property, integration, deterministic replay, economic ledger, generation, exploit, accessibility, performance, visual and audio checks. Use fixed seeds and documented environment; do not claim tests pass unless executed.
- No real-world online economy, monetization, advertising, account service, leaderboard backend or networking scope creep. Monetization undecided. Avoid telemetry/network dependence; simulation analysis can run locally.
- Production assets must be original or licensed and recorded in asset provenance manifest. Prototype placeholders acceptable in internal builds only. Do not represent illustrative wireframes or reference images as final assets.

## Report at every milestone
Report implemented requirement IDs, files changed, tests run and results, unresolved issues/assumptions, performance measurements, balance changes, content coverage, and next milestone. If blocked by a tool/environment or asset production, state it. Do not claim the complete game is delivered until the release gate in DEVELOPMENT_ROADMAP and QA_SPEC is satisfied. The title is a creative working title until commercial availability is checked.

## Project addendum (implementation, 2026-12-11)

- The approved specification lives in `docs/spec/` (read-only). Implementation decisions: `docs/project/DECISIONS.md`. Traceability: `docs/project/TRACEABILITY.md` (regenerate with `npm run trace`). Milestone reports: `docs/project/milestones/`.
- Creative director decisions D-001…D-009 (audience, elite loss ends run, landscape-only desktop+phone, go-hard humor, batch rename approvals, director-made art, music undecided) are LOCKED; see DECISIONS.md.
- Never rename content silently: add proposals to `docs/project/RENAME_PROPOSALS.md` and wait for approval.
- Ask the creative director before building a new milestone: present the plan and open questions first, then wait for a go-ahead.
- Show timing for commands and run long test suites in the background so conversation can continue.
- Long-running logs/tables (DECISIONS, CHANGELOG, milestone reports) keep one consistent column order; every new row matches.
- `src/sim` must stay pure (enforced by `tests/architecture.test.ts`). Integers only in sim (D-011).
- Commands: `npm test`, `npm run typecheck`, `npm run content:build`, `npm run content:validate [-- --production]`, `npm run trace`, `npm run dev`, `npm run build`, `npm run sim:run [seeds]`, `npm run sim:tune [seeds]`, `npm run sim:economy [seeds]`.
