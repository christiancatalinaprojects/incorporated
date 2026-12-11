# Project Decision Log

Every decision is labelled **LOCKED / TUNABLE / DELEGATED / OPEN** (CLAUDE.md §Before changing code). Spec-level decisions live in `docs/spec/DECISION_REGISTER.md`; this log records decisions made during implementation. New rows are appended in the same column order.

| ID | Date | Area | Decision | Label | Source | Reversible? |
|---|---|---|---|---|---|---|
| D-001 | 2026-12-11 | Audience | Primary players: roguelite regulars (Brotato / Slay the Spire / Balatro) and the Flash-era nostalgia crowd. Brief tutorial, dense screens OK, humor first. | LOCKED | Creative director | Director only |
| D-002 | 2026-12-11 | Combat | Losing an optional elite ends the run (as written in RUN-004). Elites must preview threats clearly and pay out well. | LOCKED | Creative director | Director only |
| D-003 | 2026-12-11 | Difficulty | Orientation target: competent players win within ~3–5 runs; real challenge in tiers 2–10. | TUNABLE target | Creative director | Yes, with evidence |
| D-004 | 2026-12-11 | Platform | Desktop and phone designed as equals, **landscape only**. Portrait shows a "rotate your device" screen. | LOCKED | Creative director | Director only |
| D-005 | 2026-12-11 | Pacing | Winning run target 60–90 minutes (unchanged from spec). | TUNABLE target | Creative director | Yes |
| D-006 | 2026-12-11 | Tone | Humor "go hard": keep meme names; rename only for legal or real-tragedy risk. | LOCKED | Creative director | Director only |
| D-007 | 2026-12-11 | Process | Renames are proposed in batches for approval (`RENAME_PROPOSALS.md`), never applied silently. | LOCKED | Creative director | Director only |
| D-008 | 2026-12-11 | Production | Finished art: made or commissioned by the director. Music: undecided. Claude builds a drop-in asset pipeline with tracked placeholders and a provenance manifest. | OPEN (music) | Creative director | — |
| D-009 | 2026-12-11 | Repo | Code lives in GitHub `christiancatalinaprojects/incorporated` (private). | LOCKED | Creative director | — |
| D-010 | 2026-12-11 | Stack | TypeScript + Vite; Vitest + fast-check; Zod schemas; PixiJS renderer (M1+); IndexedDB saves (M4); service-worker precache (M6/M7); Tauri desktop path. See `ARCHITECTURE.md`. | DELEGATED | Claude | Yes |
| D-011 | 2026-12-11 | Numerics | Sim uses integers only: stats in milli units (×1000), percentages in basis points (×10000), time in ms, money in minor units (×100). Single rounding rule: half up. Transcendental Math banned in `src/sim` (enforced by test). | DELEGATED | Claude | Costly after saves exist |
| D-012 | 2026-12-11 | RNG | sfc32 generator, one independent stream per system (10 streams) derived from master seed via FNV-1a + splitmix32. Golden fixture test guards the sequence. | DELEGATED | Claude | Breaks saves if changed |
| D-013 | 2026-12-11 | Combat clock | Simulation time in integer ms with a 10 ms fixed tick (120 s hard limit = 12,000 ticks). | DELEGATED | Claude | Yes, before M1 sign-off |
| D-014 | 2026-12-11 | Payroll rounding | Act salary split per floor as `floor(S·(k+1)/5) − floor(S·k/5)`; five shares always sum to S. Surcharge split the same way. | DELEGATED | Claude | Yes |
| D-015 | 2026-12-11 | Content | Register + bible converted to 1,117 `stage: "seed"` entries. Seeds are traceable concepts, not approved or runnable content; production gate fails until every entry is `authored`. | DELEGATED | Claude | — |
| D-016 | 2026-12-11 | Content | Management mastery node requires all four advanced nodes (DECISION_REGISTER §4 assumption adopted). Unique starting sets = 2 regular traits + 1 signature. | DELEGATED (reversible assumption) | Spec | Yes |
| D-017 | 2026-12-11 | Balance | Cash-derived combat bonuses and revenue bonuses each get one shared diminishing-returns cap per group, not per-source caps. Values set in M3. | TUNABLE | Claude | Yes |
| D-018 | 2026-12-11 | Content | Trait conflict matrix seeded with the 8 minimum pairs from the register; full symmetric matrix authored in M2. | DELEGATED | Spec | Yes |
| D-019 | 2026-12-11 | Content | Rename batch 1 approved in full and applied (18 display names; IDs unchanged). See RENAME_PROPOSALS.md. | LOCKED | Creative director | Director only |
| D-020 | 2026-12-11 | Content | Difficulty tier 4 renamed "Overtime" → "Crunch Time". | LOCKED | Creative director | Director only |
| D-021 | 2026-12-11 | Combat | Combat at 1× should read clearly and hit hard (Super Auto Pets readability): fewer, bigger hits; easy to tell who did what. | LOCKED (feel) / TUNABLE (values) | Creative director | Director only |
| D-022 | 2026-12-11 | Combat | Maximum fielded company size: 8 employees. Workforce cap progression tops out at 8. | LOCKED | Creative director | Director only |
| D-023 | 2026-12-11 | Combat | Enemy team size varies by archetype (swarms like Intern Army, small elite squads like Senior Partners); not mirrored to the player. | LOCKED (direction) / TUNABLE (counts) | Creative director | Director only |
| D-024 | 2026-12-11 | Presentation | Floating feedback by default shows big moments only (crits, KOs, big heals, ability names); a toggle shows every number. Camera is a fixed full-arena view. Placeholders use simple stick rigs (big round heads, department colors), starting the real modular rig early. | LOCKED (defaults) | Creative director | Director only |
