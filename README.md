# Incorporated

*Climb the corporate ladder. Literally.* (working title, not yet cleared)

An offline-first browser corporate-management auto-battler roguelite: 50 floors, 10 acts, fully automatic deterministic combat. Your company is the build.

**Status: M7 (Offline meta progression) complete.** Internal engineering build: a playable run with placeholder art (`npm run dev`), menu → company setup → floors, fights, shops, agency, events, elites, bosses, payday and autosave. All 13 bosses (with phases, telegraphs and reinforcements), 20 elites and 100 events are in. The Combat Lab (with every boss) is under the menu. M6 adds settings/accessibility, manual formation, Janet's tips, generated sound effects, the body-part art pipeline (`art-kit/ART_SPEC.md`) and offline play. M7 adds save slots, Corporate HQ (Reputation, 34 research projects, 53 achievements, cosmetics, Alumni, records), ten difficulty tiers, challenge modifiers, a daily challenge, Corporate Expansion (floor 51+) and export/import. See `docs/project/milestones/` for what actually exists and what was tested.

## Quick start

```bash
nvm use            # Node 22
npm install
npm test           # unit + property + content validation tests
npm run content:validate
npm run dev        # placeholder app shell
```

## Layout

| Path | What |
|---|---|
| `docs/spec/` | Approved v1.0.1 design specification (14 files; read-only) |
| `docs/project/` | Decisions, architecture, traceability, rename proposals, milestone reports |
| `src/sim/` | Pure deterministic simulation core (RNG, fixed-point, economy; combat from M1) |
| `src/content/` | Content schemas and validation |
| `src/app/` | Presentation layer (renderer, UI, audio) |
| `content/seeds/` | 1,117 concept entries converted from the spec, `stage: "seed"` (not runnable content) |
| `content/config/` | Balance configuration (TUNABLE starting hypotheses) |
| `tools/` | Content build/validation and traceability scripts |
| `tests/` | Vitest suites |

No backend, accounts, telemetry or online features are in scope.
