# INCORPORATED — Game Design Bible & Claude Developer Handoff

**Version:** 1.0.1 | **Status:** Creative design freeze; implementation pending | **Date:** 2026-12-10

*Climb the corporate ladder. Literally.*

This package consolidates the available approved design record through v0.36 and the subsequent v1.0.1 offline-first amendment. It is a specification, not source code, completed artwork, or evidence of a tested game. Numerical balance and software architecture are delegated to Claude; the creative director retains authority over mechanical changes.

## Reading order

| File | Purpose |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Persistent instructions and authority boundaries |
| [INCORPORATED_GDD.md](INCORPORATED_GDD.md) | Canonical product and gameplay design |
| [TECHNICAL_SPEC.md](TECHNICAL_SPEC.md) | State machine, simulation, transactions, persistence, generation, schemas |
| [CONTENT_BIBLE.md](CONTENT_BIBLE.md) | Content requirements, preserved concepts, catalog completion workflow |
| [CONTENT_REGISTER.md](CONTENT_REGISTER.md) | Detailed candidate content seeds, including remaining catalog work |
| [ART_DIRECTION.md](ART_DIRECTION.md) | Visual asset construction and production standards |
| [UI_UX_SPEC.md](UI_UX_SPEC.md) | Screens, navigation, feedback, accessibility |
| [AUDIO_DIRECTION.md](AUDIO_DIRECTION.md) | Music, SFX, adaptive presentation |
| [BALANCE_GUIDELINES.md](BALANCE_GUIDELINES.md) | Formulas, tunable starting hypotheses, simulations and tuning targets |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | Incremental delivery, dependencies, completion gates |
| [QA_SPEC.md](QA_SPEC.md) | Automated regression and manual acceptance tests |
| [DECISION_REGISTER.md](DECISION_REGISTER.md) | Requirement traceability, supersession, unresolved questions |
| [BALANCE_CONFIG.json](BALANCE_CONFIG.json) | Machine-readable starting values and explicit unfilled parameters |

## Classification conventions

- **LOCKED:** Approved requirement; implement faithfully. Do not change without creative director approval.
- **TUNABLE:** Numeric or probability starting hypothesis; Claude can adjust with documented rationale and tests. A locked count, cap, cadence, or threshold is not automatically tunable merely because it is numeric.
- **DELEGATED:** Technical choice or content detail Claude can complete within locked constraints; proposals in this package are not falsely represented as individually approved.
- **OPEN:** Material design decision not established by the available approval record. Use a documented temporary assumption only if necessary for a reversible internal build; ask for approval before shipping a material change.

**Precedence:** newest explicit user approval wins over earlier defaults. This package reconciles 25 floors → 50; five-floor vertical slice → incremental internal builds leading to complete 50-floor prototype with finished original/licensed artwork and audio; manual formations → automatic with override; visual playback only → instant resolution with full simulation; endless-only upgrades → no extra caps; global leaderboard → deferred, optional post-release. The decision register explains these changes. Earlier illustrative numbers and sample wireframes are not binding.

## Start here, Claude

Read `CLAUDE.md`, the GDD, technical specification, decision register and QA specification before choosing a stack or creating the repository. Create an implementation plan with milestones and a requirements/test traceability map. Make the first internal build small and deterministic; do not confuse that build with the full approved prototype. Complete every required catalog before formal whole-game balance testing. Implement single-player offline-first; **do not build online accounts, leaderboard infrastructure or server verification now**.

The design record contains many approved catalog sizes and concept lists but not all final item-by-item effects, art assets, or exact equations. This package provides preserved names and concept seeds; Claude must complete delegated content and validate it against the required schemas before declaring the catalogs complete. The commercial title remains unverified. No playtest, implementation or licensing clearance is claimed.
