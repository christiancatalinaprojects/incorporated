# Incorporated

*Climb the corporate ladder. Literally.* (working title, not yet cleared)

An offline-first browser corporate-management auto-battler roguelite: 50 floors, 10 acts, fully automatic deterministic combat. Your company is the build.

**Status: M3 (Company economy and management) complete.** Internal engineering build with a placeholder Combat Lab (`npm run dev`), not the game. See `docs/project/milestones/` for what actually exists and what was tested.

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
