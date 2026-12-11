# Incorporated — Quality Assurance & Acceptance Specification

v1.0.1. This is a test plan, not test results. Implement automated regression tests alongside every milestone; record commands, content/config version, seeds, environment and actual pass/fail. Human gameplay, visual and accessibility testing is required in addition to automation. Test all locked requirements, not only this minimum suite.

## 1. Test layers and fixtures

- Unit: modifier math, integer currency/rounding, RNG, compatibility, stat caps, selectors, price and salary calculations, schema validation.
- Property: bounded effects and termination, generator eligibility/fallback, ownership uniqueness, ledger conservation, mastery selection reachability, unlock graph, deterministic replay; fixed seeds plus reproducible randomized stress tests.
- Integration: complete encounter and floor pipeline, transactions, debts, recovery, progression, boss rewards, save/reload and migration.
- End-to-end: full standard run (50 floors), all six starts, ten difficulty tiers, endless and challenge/daily, offline and import/export, accessibility and production art/audio.
- Headless simulation: statistical tuning scenarios in BALANCE_GUIDELINES. Separate measured distributions from subjective playtest feedback. Do not invent pass/fail metrics or claim equal win rates.

Use small deterministic fixtures with controlled stats and outcomes for invariants; real content fixtures for integration; seed sweeps for balance. Every failure includes initial state, seed/config, input actions, expected/actual and replay log. For fixed tick tests intentionally reverse roster and effect insertion ordering; outcome should obey specified simultaneous resolution, not accidental order.

## 2. Regression suite

| Test ID | Scenario | Required result |
|---|---|---|
| COM-01 | Same committed battle replay at 1×,2×,4×,instant; pause/resume | Identical outcome, HP, rewards, statistics, effects/RNG trace; pause consumes no simulation time |
| COM-02 | Last player and enemy KO same tick | Complete eligible tick resolution, player loss if both zero; not order-dependent |
| COM-03 | High sustain vs high mitigation, no damage stalemate | Overtime increases damage/decreases healing, hard limit loss if unresolved, no hang |
| COM-04 | Two guards intercept, buff-copy chain and cooldown loops | Bounded triggers, no recursive re-entry, finite effect budget |
| COM-05 | Valid attack at range; invalid target; ally adjacent | Valid hits guaranteed, invalid targets not hit, no friendly fire |
| COM-06 | Extreme additive/multiplicative modifiers and negative bonuses | Valid finite stats, caps/floors, no negative interval/damage/HP max or >100% crit probability |
| COM-07 | Every personality with target ties and weapon ranges | Valid deterministic biased targeting, legal movement, no future-seed formation optimization |
| COM-08 | Compare manual vs automatic formation and empty weapon slots | All employees participate, optional override honored, unarmed attacks valid, bare hands count family |
| COM-09 | Apply status twice/with alternate magnitude, reaction chain | Declared stack/refresh/strongest/cap semantics, internal cooldown, no recursive elemental reaction |
| COM-10 | Stun chain, revive and healing | Stun cannot permanently lock via unlimited stacking; normal heal never revives, rare explicit bounded revival works |
| COM-11 | Team synergy count decreases after knockout | Snapshot bonuses unchanged; only explicit dynamic conditions recalc; small-team bonus not newly unlocked |
| COM-12 | Equip 2/4/6 same-family or department, mixed 2+2 | Highest tier only, correct recipient scope; 1+1 mixed inactive; no outfit/accessory/trait synergies |
| COM-13 | Boss phase condition crossed multiple times | Phase triggers once as declared, bounded reinforcements, no actions after terminal result |
| COM-14 | Healing/protection/disruption contributions | Report actual effective output, not overheal or allied damage farming |
| EMP-01 | Employee receives fourth strike after victory | Removed, equipment returned free, no later recovery/XP choices; wage liability retained |
| EMP-02 | Voluntary dismissal of only employee; involuntary last loss | Voluntary blocked with no charge, involuntary terminal unless explicit prevention |
| EMP-03 | Promotion on level thresholds 3/6/9, skipped ranks attempted | Sequential approval, cumulative abilities, salary changes future accrual only, no fee/demotion/reset |
| EMP-04 | Revived employee KO twice in same battle | At most one knockout-related strike; event strikes separately eligible |
| EMP-05 | Winning battle with KO survivor and terminated employee | Shared XP with reduced KO share, bounded role modifier; terminated no actionable level-up |
| EMP-06 | Multi-level XP and multiple employees | Every level gets three persisted choices, sequential resolution, level 10 cap |
| EMP-07 | Level 10 Intern mastery and declined advancement | Eligible independently of rank, permanent one of three paths, salary consent, XP stops at next threshold |
| EMP-08 | Enumerate every legal mastery history through rank V | Exactly three legal choices each rank, bounded repeats, three powerful capstone variants, no rank VI |
| EMP-09 | Trait creation/acquisition at cap and conflicting pair | 1–3 initial regular procedural traits, compatible only, max five; replacement authorized, signature immutable |
| EMP-10 | Late-game recruit starts at higher level | Matching generated improvements, no free rank skipping; offer persisted and salary visible |
| EMP-11 | Unique recruit removed, attempt reappearance | Never offered again that run; new run eligible; alumni discovery persisted once |
| EMP-12 | All six departments with each weapon family | Universal equipment eligibility, correct approved proficiency, department unarmed attack |
| ECO-01 | Dismiss employee just before payday | Previous salary accrual retained; severance separate; disciplinary dismissal zero severance |
| ECO-02 | Overcap first four floors, undercap fifth | Surcharges retained per snapshot, no retroactive avoidance |
| ECO-03 | Heavy shop discounts, purchase then sell | No ordinary positive arbitrage; resale cap paid cost; reward item normal resale |
| ECO-04 | Cash zero after optional expense; later revenue | Zero cash alone not bankruptcy; no negative optional costs |
| ECO-05 | Final boss defeated, final wage/treatment unpaid | Victory not recorded before settlement; insolvency if unresolved |
| ECO-06 | Hire/promote during floor, optional extra elite | Salary starts next commitment, no double accrual for extra encounter; noncombat floors accrue |
| ECO-07 | Decimal salary across five floors | Exact rounding/ledger consistency, no drift or duplicate settlement |
| ECO-08 | Mandatory treatment shortfall after victory | Cash rewards post first, restricted liquidation/eligible aid, no unrelated purchases, terminal if unresolved |
| ECO-09 | Rare loan due, insufficient payment | Terms disclosed before acceptance, due persists; immediate bankruptcy on default, no generic recovery extension |
| ECO-10 | Invalid hire/fee/purchase with insufficient cash or capacity | Reject atomically, no offer consumption/ownership/funds change |
| ECO-11 | Repeated passive income and stacking discounts | Only explicit event-based income, diminishing/bounded compounding, no idle wall-clock income or negative costs |
| ECO-12 | Forecast displayed at commitment/payday | Accrued and projected values separated, settled amounts exact and liability visible |
| ITM-01 | Gear simultaneously in inventory and equipped or two slots | Invariant rejects duplicate owner; one definition currently owned including upgraded copy |
| ITM-02 | Failed transfer/replacement fee | No partial mutation or cost; direct transfer fee once; displaced item handled atomically |
| ITM-03 | Upgrade at shop vs maintenance, accessory/+4 | Only vendor, weapon/outfit <=+3, accessories unchanged; no extra transfer fee |
| ITM-04 | Removed employee and sold gear | Auto return free; sale removes ownership; sold definition eligible later |
| ITM-05 | Duplicate item reward/exhausted gear pool | Compensation by rarity, no duplicate instance; asset/policy fallbacks separate |
| ITM-06 | Asset duplicate, sell/upgrade attempted | Reroll into eligible unowned asset or funds; no sale/upgrade |
| POL-01 | Incompatible health/policy ordinary reward | Excluded; authorized replacement previews and atomically replaces; one primary |
| POL-02 | Multiple strike-prevention policies | Only necessary eligible prevention charges consumed, stable priority |
| POL-03 | All starting healthcare plans and KO recovery | Post-win positive KO recovery for eligible remaining employees, costs settled, no revival after defeat |
| POL-04 | All eligible policies exhausted | Funds fallback, no infinite reroll |
| GEN-01 | Sweep many act seeds | Four nonboss slots, >=2 combat and >=1 shop, boss at fifth, valid 50-floor plan |
| GEN-02 | Unique recruited earlier and locked content | Excluded from offers; procedural fallback, compatible traits, no infinite reroll |
| GEN-03 | Shop six offers and repeated rerolls | Initial six where eligible, escalating cost, no locking, persist offers, finite fallback if pool depleted |
| GEN-04 | Major event repeat, delayed target removed | Major not repeated, generic fallback, disclosed delayed consequence resolves validly |
| GEN-05 | Boss repeats in later act | Same concept with enhanced mechanics and scaled rewards; fixed Board at 50 |
| GEN-06 | Ordinary enemies vs elites/bosses | Real shared gear/mechanics, exclusive mechanics only elite/boss, stronger elite rewards and inspectable threats |
| GEN-07 | Initial unlock profile | ~40% eligible content target, all six departments/management, all 16 families represented, core health/abilities reachable |
| GEN-08 | Randomness streams inspected via UI | Inspection/cosmetics/playback do not affect boss/gear/recruit/combat RNG |
| MGT-01 | Cross-branch purchases, missing prereq, refund | All branches accessible, prerequisites and costs enforced, no ordinary refunds, starting passive persists |
| MGT-02 | Clear 50 floors and ten bosses | Standard income 70 MP absent explicit extras; no duplicate floor/boss award; points bank |
| MGT-03 | Management tree exhausted in endless | Excess points banked, no new ordinary skill tree/cap expansion |
| RUN-01 | Clear all 50 with successful obligations | Record standard victory once, retire or endless from 51, all state carries forward |
| RUN-02 | Combat defeat or empty roster mid-resolution | Terminal immediately, no ordinary rewards/next floor actions afterward |
| RUN-03 | Optional extra encounter after primary | Separate encounter consequences/rewards, no double floor accrual or floor MP |
| END-01 | Standard win then endless defeat | Standard win/difficulty unlock retained, highest floor updated |
| END-02 | Long endless run, max employee/gear progress | L10/Mastery V/Director/+3 remain caps, finite pools fallback, enemy escalation and combined bosses, no overflow/hang |
| META-01 | Reload/reimport completed run or enter endless repeatedly | Reputation/victory award exactly once per eligible event/run ID |
| META-02 | Complete tier N | Next tier unlocks, cumulative modifiers exactly once, modified records separate |
| META-03 | Purchase research unlock | Valid achievement + reputation, content/cosmetics only, no direct persistent stats; unlocked enters pool |
| META-04 | Same date/version/config daily on offline devices | Same fixed management/team/seed/modifiers, unlimited attempts, best local result, no online dependency |
| SAV-01 | Reload purchase/reward/level choice after commit | No duplicated item/cash/XP, persisted offers/choices, transaction IDs |
| SAV-02 | Cosmetic randomness and 4× playback | Gameplay RNG unaffected |
| SAV-03 | Close mid-combat/reload | Same committed battle outcome, no reopened preparation or seed reroll |
| SAV-04 | Import corrupt/unknown IDs/version mismatch | Recoverable error, no silent substitution or overwritten valid save; backup/migration tested |
| SAV-05 | Interrupt atomic transaction or use stale tab | No half-applied ledger/ownership mutation or duplicate settlement; recover or reject safely |
| SAV-06 | Cold offline reload after initial caching, network disabled | Full required gameplay, content/audio/settings/save/export/import accessible; no server required |
| SAV-07 | Multiple pending choices and scheduled event across reload | Same offers, choices, due conditions, no duplicate trigger |
| UX-01 | Dashboard and payroll warning with overcap/debt | Critical info persistent, exact accrued/estimated distinction, visible costs and failure reason |
| UX-02 | Keyboard/touch/narrow screen/text scaling | All critical actions reachable, focus visible, no hover-only requirements or clipping |
| UX-03 | Reduced motion, shake off, color accessibility | Settings persist, status/team identified without color, critical cues readable without sound |
| UX-04 | Tutorial skipped/replayed, instant immediately | Core features accessible, progressive teaching, no hidden disadvantage or mandatory repeat |
| UX-05 | Gear/employee comparison and irreversible action | Accurate preview, fee/salary changes, confirmation and disabled reasons, no accidental dismissal |
| ART-01 | Modular gear matrix across bodies and unique employees | All equipped items visible, no major clipping, recognizable identity, no graphic gore |
| ART-02 | Boss/signature/status/overcrowded combat | Readable effects and health, distinct boss phases, renderer does not affect sim |
| ART-03 | Asset provenance and final content | All required art/audio finished, original/licensed, no untracked placeholders |
| AUD-01 | 4×/instant, mute, pause, browser autoplay restrictions | Rate-limited feedback, no spam, independent volume, no simulation dependence |

## 3. Content acceptance checks

Programmatically validate all catalog counts against CONTENT_BIBLE; no duplicate IDs or unresolved references; every gear has valid slot/family/rarity and art, no Mythic ordinary drops; all 13 boss-exclusive definitions mapped one-to-one; every regular weapon family has six entries; category counts for 200 assets/50 policies and trait distribution; 30 unique signatures paired and compatible; every path exactly five base upgrades with three choices per rank; 24 abilities unlock in rank order; 48 skill nodes valid acyclic prereqs; 100 distinct events with choices/odds/conditions/delayed fallback; 60 regular and 20 elite templates; all 10 statuses and bounded reactions; 10 difficulty tiers, ten environments, all six research departments. Require concrete numeric values in runtime content, no TODO/placeholder effect. Check unlock reachability and initial coverage. Test all data-defined effects by fixture, not simply count rows.

## 4. Balance and performance acceptance

Claude selects performance budgets after stack/device assessment; document target hardware/browser/mobile and actual frame times, simulation speed, bundle size/cache, memory, save transaction latency, large-roster and endless stress. UI responsive even if instant simulation heavy (worker or chunking if appropriate without altering deterministic result). No unbounded generation or effects, no crash/overflow in stress tests. Target ordinary combat 20–40 simulated seconds, successful playthrough 60–90 minutes including decision time. Measure across seeds and management starts; tune on evidence. Track win/loss, insolvency causes, payroll ratio, cash trajectory, KOs/discipline, employee progression, pick rates and build variety. Verify meaningful late choices and manageable popups; no hard counter to otherwise legitimate build. Human tests across skill levels and accessibility settings; record feedback, major balance changes and remaining issues. Do not assert target met without data.

## 5. Release audit

No critical blockers, all mandatory systems and content gates complete, finished original/licensed art/audio, offline play and local data integrity, no online scope dependency. Resolve material OPEN items or obtain explicit deferral. Commercial title clearance and rights review separate from creative approval. Produce a traceability report with requirement IDs, tests, result and evidence. This QA specification itself is not evidence that Incorporated is implemented or tested.
