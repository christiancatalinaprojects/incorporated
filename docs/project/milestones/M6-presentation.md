# Milestone report — M6 Presentation

| Field | Value |
|---|---|
| Milestone | M6 — Presentation |
| Status | Done as an internal checkpoint. The systems for art, sound, tips, accessibility and offline play are in place. Finished art (director-made, D-007) and music (D-008) are still to come. |
| Date | 2026-12-12 |
| Version | 0.7.0 |
| Environment | Linux, Node 22.23.5, TypeScript 5, Vitest 2.1.9, Vite 5, Playwright + Chrome |

## Requirement IDs implemented (partial unless stated)

- **PRE-001:** modular body-part art pipeline; distinct boss sizes from M5.
- **PRE-002:** accessible settings; skippable, replayable contextual tutorial (Janet); detailed defeat explanation; optional numbers.
- **COM-001:** manual formation override, retained between fights.
- **SAV-06:** offline cold reload verified; export/import of saves is still M7.

## What changed for the player

- **Settings (⚙ in the title bar or menu, D-083):**
  - interface size 100/115/130%;
  - high contrast and reduced motion;
  - show every damage number;
  - master and effects volume, mute;
  - Janet's tips on/off, plus "show all tips again".
- **Formation (D-082):** every employee has Auto/Front/Mid/Back on the pre-fight screen, and the choice sticks for later fights.
- **Janet (D-079):** 17 one-time tips, each appearing the first time that thing happens (setup, elevator, agency, first fight, report, level-ups, shop, events, payday, boss reveal, boss fight, elites, maintenance, emergency, strikes, incidents). Each has "Got it" and "Skip all tips".
- **Defeat screen:** says what happened (fight length, damage dealt, top performer, who was left standing) and Janet's notes for next time (entry health, timeouts, small teams, elites, bosses, cash).
- **Sound (D-080):** original synthesized effects for hits, crits, knockouts, healing, red telegraphs, gold phases, reinforcements, clicks, purchases, payday, level-ups, victory and defeat. Music is still undecided.
- **Offline (D-081):** after one visit, the game works with no network. Tested: cold reload offline → menu → Continue → ride the elevator.

Screenshots: `m6/screens.png` (settings, high contrast at 115%, formation picker, Janet).

## Art pipeline (D-078) — what you need to do

`art-kit/ART_SPEC.md` explains everything. In short:
- Draw over the PNG templates in `art-kit/templates/` (correct size, grey outline, red pivot crosshair).
- Drop the files in `public/art/`.
- Add one manifest line and one provenance line, or just send me the PNGs and I'll wire them up.

Each character switches to your art once its head, torso, arm and leg exist. Gear, hair, outfits, accessories and boss heads layer on top as they arrive, and anything missing stays stick-figure.

I proved the pipeline with throwaway test shapes in a real boss fight (`m6/art-pipeline-test.png`). That test art was removed afterwards; no third-party art is in the repo.

Content validation now rejects:
- art without a provenance record;
- an unknown part name;
- a bad file path or pivot.

## Files

| Area | Files |
|---|---|
| App | `game/settings.ts`, `game/sfx.ts`, `game/hints.ts`, `game/game.ts` (settings dialog, formation, overlays, sounds, defeat view), `game.css`, `battle/art.ts`, `battle/renderer.ts` (image rig), `main.ts` (SW registration), `index.html` |
| Sim (presentation fields only) | `combat/types.ts` (`look`, `outfitId`, `accessoryId`, never read by the sim), `company/company.ts` (`formation`, `setFormation`) |
| Build | `vite.config.ts` (service-worker generator), `public/manifest.webmanifest`, `public/icon.svg`, `public/art/` |
| Art | `content/art/manifest.v1.json`, `content/art/provenance.v1.json`, `art-kit/` (spec, templates, demo), `tools/art/make_kit.py` |
| Validation | `validateArtManifest` in `validateAuthored.ts` |
| Tests | `tests/app/presentation.test.ts` (8 tests) |

## Tests run (actual results)

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit` | 0 errors | — |
| `npx vitest run` | 14 files, **302 passed**, 0 failed | 24 s |
| `npm run content:validate` | 0 errors (art manifest empty, provenance OK) | 0.7 s |
| `npx vite build` | JS ~520 kB, sw.js 1.2 kB | 1.3 s |
| Playwright | settings, high contrast + 115% scale, formation picker, Janet card; service worker controls the page; cold offline reload → Continue → floor 1 works; image-rig test render; no page errors | — |

**Determinism:** two tests confirm formation overrides replay identically, and that the presentation-only fields (look, outfit, accessory) never change a fight's trace.

## Unresolved issues and assumptions

- **No real art or music yet** (D-007, D-008). The face is still drawn in code even in art mode, and expression art can be added later if you want.
- **Sound is basic and untuned:** quick synthesized blips. Real sound design comes with the music decision.
- **Formation is set per employee from a dropdown.** Drag-and-drop arrangement would be a later polish item.
- **Janet's tips are placeholder copy** for your review. An unacknowledged tip reappears the next time its screen shows.
- **Screen-reader support is basic** (labels, roles, live regions). The battle canvas has no text alternative beyond the report table.
- **Bundle:** ~520 kB in one chunk. Splitting it is a later optimization.

## Next milestone (M7, not started; needs your go-ahead)

Offline meta progression:
- Corporate Reputation, unlocks (~40% initial catalog), research departments and Alumni;
- the ten difficulty tiers;
- endless mode from floor 51;
- local date-seeded daily challenges and local records;
- save export/import;
- multiple save slots.
