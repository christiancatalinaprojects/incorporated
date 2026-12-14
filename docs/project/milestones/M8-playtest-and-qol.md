# M8 — Playtest build and QoL pass (in progress)

| Item | Status | Requirement / decision | Evidence |
|---|---|---|---|
| Private playtest link, notes, fight log, export | Done (build 1, then build 2) | D-095, D-096, D-097 | meta.test.ts playtest test; viewer check, no errors |
| QoL pass (HUD, battle, shop/gear, roster/help, run flow) | Done (build 2) | D-098 … D-101 | app/qol.test.ts; Playwright screenshots (desktop, phone); full suite 333 passed in 28 s |
| Smoothness + engine layering (build 3) | Done | D-102 … D-105 | app/layers.test.ts; architecture tests; 347 passed; fight check 60 fps, draw 0.71 ms at 2× pixel density |
| Baseline balance simulation | Done | Tuning input | m8/baseline-run-sim.txt (40 seeds × 6 starts, 86 s) |
| Tuning round 1 | Waiting on the director's exported playtest file | D-096 target | — |

## Baseline (before any tuning)
Elites 73–93% won by act (target ~80%); boss medians 45–63 s in acts 1–9, Board ~104 s (target 60–90 s); KO per employee per won fight 1.6% (D-052 target ~5%); bot victory by start: Entrepreneur 18%, Capitalist 10%, Innovator 8%, Nepotist 8%, People Person 5%, Micromanager 3%.

## Known limits
- Weapon comparison uses base damage per second with proficiency; it ignores the wielder's Power/Int and weapon upgrades, and says "base damage" to be clear.
- Hosted link has no offline mode (service workers are not allowed there); the standalone build keeps it.
- Glossary rule text and tooltip copy are first-pass and need the director's review.
