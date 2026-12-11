# Incorporated — Decision Register & Reconciliation

v1.0.1. This register records the latest available explicit approvals and distinguishes older proposals, numeric hypotheses and unresolved scope. Source is the available design conversation and its earlier-session summaries; it is not a verbatim transcript of all 36 sessions. The canonical GDD governs. If a previously unavailable earlier approval is recovered, compare it against later explicit decisions rather than silently overriding the freeze.

## 1. Superseded decisions

| Earlier architecture | Final v1.0.1 rule | Authority |
|---|---|---|
| 25 floors, 5 acts, finale 25, endless 26 | 50 floors, ten five-floor acts, finale 50, endless 51 | LOCKED v0.32+ |
| 13 boss concepts in five-act pools, proposal 28 | Retain 13 reusable concepts, enhanced repeats; fixed final Board | LOCKED v0.32–0.33 |
| Five-floor final prototype / reduced catalog | Internal incremental builds and subsystem testing, full 50-floor prototype with complete catalogs, finished art/audio; full catalogs before formal whole-game balance testing | LOCKED later questionnaire |
| Manual starting formations | Automatically optimized default with optional manual override | LOCKED v0.33 |
| Pause, 1×/2×/4× only | Add instant resolution immediately available, no simulation skipping | LOCKED v0.32–0.33 |
| Standard Level 10 and endless-only advancement proposal | Level 10 plus five mastery ranks; no additional endless-only levels/upgrades; standard +3 gear cap remains | LOCKED v0.33–0.36 |
| 180 proposed mastery base definitions | 90 definitions (five/path), bounded repeats and capstone variants | LOCKED v0.36 |
| Mastery salary no increase proposal | Salary increase per mastery rank; player approves advancement; XP stops at next threshold when deferred | LOCKED v0.35–0.36 |
| Management costs 1/2/3/5, 35 MP | 70 standard MP; increased costs for previous relative pacing, exact costs Claude tunes | LOCKED progression intent; TUNABLE costs |
| Mandatory expense emergency generally | Emergency for eligible mandatory costs; loan default specifically immediate bankruptcy | LOCKED v0.33 |
| 21 backgrounds in five acts | Ten distinct environments; 41-background expansion proposal not separately locked | LOCKED environments; DELEGATED count |
| 50 policies including possible starter plans | 50 collectibles plus six separate starting health plans | LOCKED final logic audit |
| Online shared daily leaderboard and verification | Offline-first, local daily best and records only in initial scope; backend/accounts/verification deferred optional post-release | LOCKED v1.0.1 |
| Detailed manual numerical audits | Claude independently tunes config, records major changes and simulation evidence; technical stack delegated | LOCKED authority |

## 2. Requirement traceability index

| Requirement group | Approval origin | Normative detail / tests |
|---|---|---|
| GDD-001–003 identity, design pillars | Early Office Wars design, v0.26–0.27 identity, v0.32 platform, v1.0.1 | GDD, ART/AUDIO, SAV-06, ART-03 |
| RUN-001–005 linear progression, boss/reward rules | Early run/boss sessions; final design/logic audits; v0.31–0.33 expansion | GDD, TECH-003/008, GEN-01/05/06, RUN-01–03, ECO-05 |
| COM-001–004 combat, stats, synergies | Early combat/weapon design; v0.23 departments; final logic; v0.32–0.36 | GDD, TECH-004, CONTENT_BIBLE, COM-01–14, EMP-12 |
| EMP-001–003 departments, personalities, traits, uniques | v0.21–0.23 approvals | GDD, CONTENT_BIBLE/REGISTER, TECH-005, EMP-09–12 |
| EMP-004–006 XP, rank, mastery | v0.23 promotion, final logic, v0.32–0.36 mastery | GDD, TECH-005, EMP-03/05–08/10 |
| EMP-007 discipline/removal | Early discipline; final design/logic audits | GDD, TECH-005, EMP-01/02/04, POL-02/03 |
| ITM-001–003 equipment, uniqueness, upgrades, families | Early equipment sessions, final design/logic, v0.23 proficiency | GDD, CONTENT_BIBLE/REGISTER, TECH-007, ITM-01–05, COM-08/12, EMP-12 |
| COR-001 assets | Early corporate asset approvals | GDD, CONTENT_BIBLE/REGISTER, ITM-06 |
| COR-002–003 policies/healthcare | Early policy session, v0.24 plans, logic audit | GDD, TECH-007, POL-01–04 |
| MGT-001–002 management | v0.24 approved, v0.32–0.35 cost authority | GDD, CONTENT_BIBLE, MGT-01–03 |
| ECO-001–004 economy, shops, events | Early shops/events, v0.25, final audits, v0.32–0.33 loans and counts | GDD, TECH-006/008, ECO-01–12, GEN-03/04 |
| META-001–004 meta, difficulty, endless, challenges | Early meta design, v0.32–0.36, offline amendment | GDD, TECH-009, META-01–04, END-01/02, SAV-06 |
| PRE-001–003 art/UI/audio/persistence/production | v0.27–0.28, final logic, v0.32–0.36, offline amendment | ART, UI, AUDIO, ROADMAP, QA, SAV-01–07, UX, ART, AUD |
| TECH-001–009 implementation contracts | Final design and logic audits; delegated engineering decisions | TECHNICAL_SPEC, QA |

## 3. Locked structural constants vs tunable numeric values

Structural locks: 50 floors, 10 acts, five-floor boss/payday interval, >=2 pre-boss combats and >=1 shop per act, 13 boss concepts, six departments/management starts, eight personalities, 80 regular traits split 30/25/25 plus30 signatures, 30 unique employees, 1–3 initial procedural traits and cap five, four discipline strikes, Level 10, rank thresholds 3/6/9, five mastery ranks/three paths per department/five base definitions per path/three upgrade options, 16 weapon families/six regular weapons each, three gear slots, +3 weapon/outfit cap, no accessory upgrade, 60 outfits/60 accessories/13 Mythic, 200 assets/50 policies/six starting plans, six same-department and 16 family synergies at 2/4/6, 15 mixed pairs at 2+2, 48 management skills, MP 1/floor +2/boss, six initial shop offers, 100 events/60 regular enemy archetypes/20 elites, ten statuses/difficulty tiers/environments, 1×/2×/4×/instant playback, no bench, offline core. These counts/caps/cadences cannot be casually tuned away.

Numeric defaults/targets are approved starting direction and TUNABLE under later Claude authority: trait-count distribution 75/20/5, proficiency primary output 10%, rank salary multipliers, 50% severance and resale, recruitment ~2× base, surcharge bands/rates, initial funds/capacity/team examples, all damage/HP/defense/XP/reward/price/cooldown/stack/magnitude probabilities, 60–90-minute pacing target, ordinary 20–40s battle target, ~40% initially unlocked eligible content. Preserve structure and meaning (e.g. traits still 1–3 with rarer multi-trait employees; fixed proficiency bonus not level-scaled; mastery always raises salary; no extra promotion fee). A major balance change affecting intended experience should be reported, and mechanical change requires approval.

## 4. Delegated content and implementation assumptions

- Stack, language, render framework, storage, offline packaging, exact schemas, event simulation strategy, numeric precision, performance budgets and future desktop pathway: Claude selects, documents and tests.
- Catalog row names/effects, values, rarity assignments, candidate appearance, full trait conflict matrix, exact mastery variants, event scripting, unlock gates/costs, boss rematch enhancements, enemy templates, drop weights, reward amounts, act environment assignments, skill costs, art/audio details and achievement definitions: Claude completes within locks. CONTENT_REGISTER is a seed, not immutable final database. Preserve the approved roster/identity direction and disclose material replacements.
- Candidate management mastery prerequisite: all four advanced nodes; earlier UI prototype used that dependency. Adopt as reversible implementation assumption unless changed by director. Starting unique authored traits include signature within five-cap; suggested two ordinary + one signature for most unique concepts, rather than random distribution. Regular 75/20/5 applies procedural employees.
- Primary policy healthcare plan candidates can be acquired only through explicit authorized replacement; no conflicting ordinary reward. Secondary supplements compatible as declared. All starting plans permit KO recovery. Determine exact treatment formula, settlement rounding, health plan eligibility and cost disclosures.
- Daily challenge date convention, scoring, tie-break, seed derivation: use stable versioned local date or UTC convention documented in UI; recommend UTC date key for shared future compatibility, no external clock dependency. Fixed canonical challenge content/starting roster avoids personal unlock differences; no online fairness requirement. Score can be floors cleared, then standard/endless outcome and deterministic secondary measure; exact ranking method delegated. Personal records only; user may edit local saves, no anti-cheat server.
- Proposed 41 backgrounds, asset resolution, exact music count, logo and palette are production options, not binding counts. Ten distinct acts and finished art/audio required.
- Exact standard reward counts, crafting recipes, unique recruitment odds, shop section distribution, incident scheduling/probabilities, late recruit level/rank/starting gear, passive financial diminishing returns, stat formulas, loan terms, difficulty tuning all require concrete config before production. No claim of balance yet.

## 5. Open decisions and recommended safe handling

| ID | Issue | Safe internal assumption / action | Ship impact |
|---|---|---|---|
| OPEN-01 | Crafting acquisition mentioned earlier; no final recipe/resource/UI architecture | Implement generic data-driven acquisition hook; do not invent resource grind; propose simple contextual crafting or seek approval | Resolve before declaring all approved acquisition routes complete |
| OPEN-02 | Alternative skyscrapers unique enemies/bosses/mechanics approved but count/extent not specified | Build extensible skyscraper definitions; deliver main 50-floor skyscraper first; ask for count/content scope before claiming full alternate-world implementation | Material scope decision |
| OPEN-03 | Final boss director identities/phase behavior details | Chairman finance + five other department directors is earlier proposal; bounded buffs/phases, no hard counter; author and review exact mechanics | Boss content completion |
| OPEN-04 | Extra boss/combined endless boss MP handling | Two points per mandatory boss encounter as safe default; no duplicate floor awards; report exact rule | Clarify before endless tuning |
| OPEN-05 | Emergency sale of equipped gear and transfer fee | Show net proceeds, atomic unequip/removal, normal sale and disclosed applicable fee; do not bypass costs | UI/finance contract |
| OPEN-06 | Capacity reduction below current headcount | Avoid such reductions or retain existing roster and block new hires; no forced firing without explicit rule | Prevent softlock |
| OPEN-07 | Timing of simultaneous due loan and other mandatory liabilities | Define and disclose deterministic order; preserve immediate default and no ordinary unrelated spending | Finance test gate |
| OPEN-08 | Exact research unlock graph, cosmetics list, achievement and challenge modifier counts | Author within horizontal progression/initial coverage; no extra permanent stats; propose content sizes if scope materially expands | Content completion |
| OPEN-09 | Boss eligibility distribution and rematch frequency across ten acts | Suggested mapping in GDD and content bible; validate variety and all 13 reachable across seeds; Board only finale during standard run | Generator/content gate |
| OPEN-10 | Commercial title and working names clearance | Creative title approved, not legally cleared; use original/cleared names and assets before commercial release | Commercial release, not engine development |
| OPEN-11 | Exact stat registry, formula order, role XP, status durations/reactions, effect priority implementation | Claude selects/tunes within guardrails, records definitions and tests; not an approval blocker unless changing locked rules | System implementation gate |
| OPEN-12 | Actual usability, win rates, performance, run duration | Measure after implementation, tune, document; no theoretical guarantee | QA/release gate |

## 6. Offline-first amendment (highest precedence)

No shared online leaderboard priority at all. Initial delivery is single-player fully offline after installation/cache, local saves/export/import, date-seeded daily challenges and local best results. No accounts, authentication, backend, cloud databases, server-side score verification, mandatory connection or online acceptance tests. Preserve future extensibility through versioned seed/records only; no speculative infrastructure. If a future post-release phase is authorized, revisit shared ranking/verification independently. This supersedes earlier explicit online ranking approval.

## 7. Audit status

Creative architecture frozen through v0.36 and amendment. Design logic reviewed prospectively. Individual item-by-item definitions, actual art/audio, code, numerical balance, legal clearance and runtime tests are not completed by this documentation. The handoff is exhaustive to the available approved record; earlier exact source turns are summarized where not in current context. Report any missing or conflicting requirement before implementation. No feature expansion without creative direction approval.
