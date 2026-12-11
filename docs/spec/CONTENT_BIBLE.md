# Incorporated — Content Bible

v1.0.1. **LOCKED:** counts, named families/departments, approved category architecture, core roster concepts and mechanics. **DELEGATED:** exact individual effects, descriptions, rarity allocation, art, numeric values and final names unless specifically approved. `CONTENT_REGISTER.md` contains preserved concepts and newly drafted candidate seeds; do not treat every seed as a fully approved or implementation-complete item. Complete runnable definitions before formal full-game balance testing. Numbers in examples are tunable.

## 1. Catalog requirements and schema gates

| Catalog | Target | Notes |
|---|---:|---|
| Departments | 6 | All initially available |
| Department abilities | 24 | Four per department; rank unlocks cumulative |
| Personalities | 8 | Independent from traits |
| Regular traits | 80 | 30 positive,25 negative,25 situational |
| Signature traits | 30 | One per unique; immutable; count toward 5 |
| Unique employees | 30 | Five per department |
| Mastery paths | 18 | Three per department; choose permanently |
| Mastery base upgrades | 90 | Five per path; variants and bounded repeats |
| Weapon families | 16 | Six regular weapons each |
| Regular weapons | 96 | Single family; all represented initially |
| Outfits / accessories | 60 each | No family synergies; only outfits upgradable |
| Mythic gear | 13 | One boss-exclusive definition per boss concept |
| Corporate assets | 200 | Ten categories ×20 |
| Corporate policies | 50 | Ten categories ×5; no rarity |
| Starting healthcare plans | 6 | Separate from 50 policies |
| Same-department synergies | 6 | Three tiers 2/4/6 |
| Mixed-department synergies | 15 | Two employees from each department |
| Management skills | 48 | Six branches ×8 |
| Status effects | 10 | Effect-specific stacking |
| Workplace events | 100 | Major unique; generic repeatable |
| Regular enemy archetypes | 60 | Shared player-compatible combat mechanics |
| Elite concepts | 20 | Exclusive mechanics, better rewards |
| Boss concepts | 13 | Rematches enhanced; fixed final Board |
| Difficulty tiers | 10 | Cumulative modifiers |
| Standard environments | 10 | Increasing absurdity; 41 backgrounds candidate, not locked |
| Research departments | 6 | Horizontal meta unlocks |

Definition fields: stable ID, display name, description, tags/categories, eligibility (act, unlock requirements, mode, conflict rules), rarity where applicable, value/cost if relevant, effect descriptors, triggers, selectors, magnitude/units, duration/cooldown/charges/stack limits, source provenance, interaction priority, visual/audio refs, tooltip with exact calculation, test IDs. For enemies define roster generation ranges, real gear, levels/ranks, personality/traits, reward and mechanics; for events define condition, choices, probability/outcomes, timing and target fallbacks; for unlocks prerequisites/cost and exact granted IDs. Validate uniqueness/references, conflicts, nonnegative prices, finite effects, no unsupported placeholders. Keep concepts separate from runnable production data.

## 2. Employee departments and abilities

| Department | Natural role / attributes | Proficient families (any weapon still legal) |
|---|---|---|
| Sales | Offense, execution / Power, attack speed | Ballistic, Precision, Blade |
| Security | Protection, control / HP, defense | Blunt, Heavy, Defensive, Unarmed |
| IT | Disruption, technology / Intelligence, cooldown | Electronic, Mechanical, Alien |
| HR | Healing, protection / Intelligence, survivability | Medical, Office |
| Accounting | Efficiency, economic utility / Intelligence, defense | Office, Precision |
| Marketing | Amplification, manipulation / Attack speed, Intelligence | Improvised, Magical, Elemental, Explosive |

Proficiency fixed primary-output bonus initial 10%; no additional family. Department abilities automatic, unlocked in order at Intern, Associate, Manager, Director. Preserve earlier abilities. Individual thresholds, scaling and target logic delegated; example abilities approved as architecture/direction.

| Dept | Intern (L1) | Associate (L3) | Manager (L6) | Director (L9) |
|---|---|---|---|---|
| Sales | Cold Call — periodic burst to target | Close the Deal — bonus vs low HP | Sales Momentum — temporary speed on KO | Record-Breaking Quarter — periodic offense amplification |
| Security | Security Check — hit/stagger | Bodyguard — intercept nearby ally damage | Lockdown — nearby disruption/slow | Emergency Response — protection for endangered allies |
| IT | Technical Difficulties — slow enemy attack | System Crash — interrupt/delay enemy ability | Overclock — accelerate ally attacks/cooldowns | Total Shutdown — disrupt multiple enemy abilities |
| HR | Wellness Check — heal most injured ally | Conflict Resolution — cleanse eligible status | Employee Assistance — emergency healing | Mandatory Wellness Seminar — team heal/status protection |
| Accounting | Calculate Risk — intelligence-based defense | Cost Reduction — mitigate ally incoming damage | Profit Margin — bonus funds on victory if survives | Financial Leverage — bounded cash-based combat power, no spending |
| Marketing | Brand Awareness — ally damage buff | Negative Publicity — mark enemy for increased damage | Viral Campaign — spread eligible positive effect | Market Domination — company offense amplification |

Ability triggers periodic, conditional, reactive, KO or victory as indicated; all passive/automatic. No circular interception, infinite cooldown reset, buff spreading recursion or repeated payout. At least one useful ability at Intern for every department. Explicitly distinguish healing living units from rare resurrection.

## 3. Personalities

| Personality | Targeting / behavior preference |
|---|---|
| Aggressor | Nearest valid enemy, proactive approach |
| Opportunist | Low current HP enemy |
| Challenger | High maximum HP enemy |
| Assassin | Vulnerable backline targets |
| Guardian | Protect/endangered ally, prioritize threats nearby |
| Strategist | High-impact threat based on visible battlefield |
| Coward | Keep distance while using valid attack/ability |
| Wildcard | Seeded randomized valid target |

Personality biases not exclusive target rules; range, legal movement, current conditions can override; rare events only change personality. Do not use future RNG. Guardian personality distinct from Guardian mastery path (namespaced IDs).

## 4. Synergy catalog

Same-department count at battle start; 2/4/6 thresholds, highest tier only. Recipients are matching department except Accounting revenue goes to company. Proposed initial bonuses (tunable): Sales Power +8/18/30%; Security Defense +5/12/20 flat; IT Intelligence +8/18/30 flat; HR healing output +10/25/40%; Accounting revenue +8/18/30%; Marketing attack speed +8/18/30%. Financial synergies must specify reward snapshot and cannot reward canceled/failed battle.

All 15 pair synergies need two of each; magnitude modest vs deep same-department investment. Preserve these concepts:

| Pair | Name | Direction |
|---|---|---|
| Sales + Security | Aggressive Expansion | Sales offensive benefit while Security active (explicit dynamic condition) |
| Sales + IT | Sales Automation | Sales department cooldown reduction |
| Sales + HR | Employee Incentives | Sales healing received |
| Sales + Accounting | Revenue Optimization | Company battle revenue |
| Sales + Marketing | Market Penetration | Both critical effectiveness |
| Security + IT | Cybersecurity | Ability disruption resistance |
| Security + HR | Workplace Safety | Security durability and HR healing |
| Security + Accounting | Risk Management | Company mitigation |
| Security + Marketing | Damage Control | Security vs marked enemies |
| IT + HR | Digital Healthcare | HR cooldowns and IT support |
| IT + Accounting | Financial Technology | Both Intelligence |
| IT + Marketing | Digital Marketing | Temporary buff effectiveness |
| HR + Accounting | Employee Benefits | Eligible treatment costs reduced |
| HR + Marketing | Company Culture | Allied support effectiveness |
| Accounting + Marketing | Brand Value | Equipment resale, subject anti-arbitrage |

Weapon family bonuses 2/4/6; count bare unarmed and Unarmed-class gear as appropriate, one family per weapon. All equipped items and participants at snapshot. No double counting higher tiers. Company effects apply globally, user effects matching users only. Define identical threshold behavior for financial modifiers outside combat with relevant snapshots.

| Family | Direction | Recipient |
|---|---|---|
| Blunt | Impact/knockback | Users |
| Blade | Critical damage | Users |
| Unarmed | Attack/movement speed | Users including bare hands |
| Office | Balanced combat | Company |
| Heavy | Raw damage/stagger resistance | Users |
| Ballistic | Ranged damage | Users |
| Precision | Critical chance | Users |
| Explosive | Area/blast radius | Users |
| Mechanical | Attack frequency | Users |
| Electronic | Intelligence/disruption | Company |
| Elemental | Status effectiveness | Users |
| Medical | Healing | Company |
| Defensive | Mitigation | Company |
| Improvised | Equipment efficiency/affordability | Company |
| Magical | Department ability effectiveness | Company |
| Alien | Defense penetration | Users |

No outfit/accessory/trait synergy or extra weapon classes. Combined effects remain bounded. Equipment family identity stays on upgrade. Distinct behavior per weapon, not separate animation for every item.

## 5. Status and reaction system

| Status | Function | Stacking direction |
|---|---|---|
| Burn | Damage over time | Limited intensity |
| Bleed | Physical damage over time | Limited intensity |
| Chill | Slow attack and movement | Capped intensity |
| Shock | Ability interference | Duration refresh |
| Stun | Temporary inability to act | Nonstacking, temporary resistance |
| Poison | DOT and healing reduction | Limited intensity |
| Weakened | Reduced offense | Strongest applies |
| Exposed | Increased incoming damage | Limited intensity |
| Haste | Attack/movement speed | Capped intensity |
| Barrier | Absorbs damage before HP | Capped absorption pool |

Approved selected combinations; exact trigger behavior delegated: Burn+Chill thermal shock burst; Shock+Chill electrical disruption; Burn+Poison toxic combustion bounded area damage; Stun+Exposed increased heavy-impact vulnerability. Declare whether reaction consumes statuses, internal cooldown, source and target, not recursively triggered by reaction output. Direct knockback/stagger, interrupt, immobilization, heal, intercept and rare resurrection are mechanics, not extra status categories. No graphic gore in status visuals.

## 6. Employee roster and mastery

30 unique concept identities in register; all five per department, handcrafted appearance/personality/starting traits/stat profile/signature, same promotion/mastery/discipline/gear rules. Names from proposals subject to originality/clearance and user approval if changed materially. Fixed trait composition must include immutable signature and total <=5. Balance rarity and salaries, not universal upgrades. Rare recruit events and personal workplace events. Maintain a signature ID per unique (30), not in 80 regular pool.

Mastery paths (locked three per department; concepts approved as design direction):
- Sales: Closer (execution/crit), Hustler (speed/momentum), Rainmaker (revenue/offense).
- Security: Guardian (interception), Enforcer (damage/stagger), Survivor (durability).
- IT: Hacker (disruption), Engineer (gear/tech), Systems Administrator (cooldown/support).
- HR: Medic (healing), Counselor (cleanse/protection), Motivator (offensive support).
- Accounting: Investor (cash scaling), Auditor (mitigation), Financial Analyst (revenue/efficiency).
- Marketing: Influencer (buff spread), Publicist (debuff), Creative Director (unconventional equipment).

Each path five base definitions, 90 total; three choices every rank, selected upgrades bounded repeatable, powerful capstone variants at V. Define at least three valid capstone options even after four earlier picks; validate every reachable history by enumeration/property tests. Upgrade variant should not become an accidental extra base definition; capstone shares base ID with variant and effect bounds. Salary increase approved per rank, deferred XP stops next threshold. See register for seed upgrades; all numeric values delegated.

## 7. Bosses and Mythic gear

13 approved boss concepts, reused across ten acts with enhanced mechanics and higher rewards; no requirement to create 28. Fixed Board of Directors on Floor 50; concept one chairman + five directors. Theme and core mechanic roster preserved, exact mechanics/scaling delegated. Old act labels reflect origins, not fixed placement under ten-act design.

| Boss | Core direction | Candidate exclusive Mythic (slot) |
|---|---|---|
| Hustle Bro | Ramping attack speed, low-HP frenzy | Infinite Espresso (accessory): bounded attack-speed surge |
| Franchisee | Reinforcement and matching-unit strength | Golden Spatula (weapon): coordinated attack bonus |
| Influencer | Buff followers and spread buffs | Ring Light of Fame (accessory): bounded buff amplification |
| Micromanager | Marks target, accelerates subordinates | Clipboard of Authority (weapon): target-mark control |
| Karen | Interrupts and suppresses department abilities | Manager Summoner (weapon): limited interruption |
| Office Bully | Low-HP target, offensive gain on KO | Steel-Toed Boots (accessory): finishing-hit momentum |
| Nepo Baby | Legendary equipment, emergency shield | Daddy's Credit Card (accessory): bounded purchasing advantage |
| Auditor | Suppresses largest positive asset stat, high-salary targets | Calculator of Doom (weapon): efficiency/mitigation manipulation |
| Union Buster | Temporarily weakens synergies, healing reduction | Executive Briefcase (weapon): temporary control/mitigation |
| Corporate Shark | Payroll-overcapacity pressure, high-salary targets | Sharkskin Suit (outfit): bounded financial combat synergy |
| Consultant | Adaptive resistance to frequent attack types, strategy changes | PowerPoint Clicker (weapon): adaptive attack bonus |
| Venture Capitalist | Upgrades surviving allies, sacrifices to empower self | Golden Investment Portfolio (accessory): bounded cash-based effect |
| Board of Directors | Chairman plus five department directors; phased corporate coordination | Golden Handshake (weapon): executive finisher or coordination |

Mythic mapping/effects from proposed concepts, one item per boss locked, individual effects/family/rarity values delegated. Assign one family for each Mythic weapon. Do not treat names as trademark clearance. Boss drop chance and act-scaled rewards tunable. Repeated boss still one exclusive definition; duplicate compensation/eligible reward logic. Board direction: chairman represents finance; directors Sales, Security, IT, HR, Marketing (proposed); each has distinct support/attack role, phase shifts on director loss (bounded emergency board meeting). Ensure no absolute hard counters: Auditor/Union Buster suppression temporary/partial, Shark overcap pressure bounded; player has adaptation options without required class. Reveal identity, abilities and major threats, inspect full gear/stats where appropriate. Bosses may be solo or supported; reinforcement rules bounded.

## 8. Corporate policies and starting health plans

50 collectible policies, 10×5, no rarity. Candidate category and names (effects in register): Healthcare, HR, Finance, Recruitment, Professional Development, Procurement, Operations, Workplace Safety, Corporate Culture, Executive Privileges. Rule changes automatic; no policy that creates manual combat control; context-specific passive benefits may alter choice availability. Mutually exclusive primary health plans and any other declared conflicts. Primary replacement only authorized event; supplements compatible; no ordinary removal. All eligible plans support KO recovery after victory. Policy duplicate/exhaustion cash. Special policy sources bosses, elites, rare events, vendors. Exact weight not tied to rarity.

Six separate starting healthcare plans, one per specialization:

| Specialization | Plan | Proposed routine / KO recovery (% max HP) | Cost direction |
|---|---|---|---|
| Entrepreneur | Startup Health Plan | 15 / 25 | Free |
| People Person | Comprehensive Healthcare | 30 / 50 | Moderate fees |
| Capitalist | Budget Healthcare | 10 / 20 | Free |
| Micromanager | Preventative Healthcare | 20 / 40 | Fee per injured employee |
| Nepotist | Family Coverage | 15 / 60 | Fee for KO rehab |
| Innovator | Experimental Healthcare | 10–30 / 40 | Variable seeded routine, free |

All values provisional; Claude may balance. Routine restores missing HP up to max; KO recovery returns to positive fraction after discipline/termination. No plan is an excuse to leave employed employee unplayable. Any mandatory cost previewed and can trigger restricted emergency recovery. Health plan identity/management linkage approved direction.

## 9. Management branches

Eight per branch, structure: index 1 foundation; 2,3 specialization; 4,5 advanced under 2; 6,7 under 3; 8 mastery after advanced (prerequisite assumption documented). All accessible across starts. Names and effects preserved concept direction; exact values/dependencies tune without changing branch architecture.

| Branch | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Entrepreneur | Growth Mindset: capacity | Expansion Plan: payroll cap | Economies of Scale: hiring cost | New Department: capacity | Rapid Expansion: extra candidate | Regional Office: payroll cap | Corporate Infrastructure: capacity | Business Empire: capped large-team output |
| People Person | Employee First: XP | Positive Reinforcement: recovery | Talent Development: upgrade quality | Conflict Management: incident risk | Career Coaching: trait events | Employee Advocacy: incident discipline mitigation | Retention Strategy: resignation reduction | Great Place to Work: veteran output |
| Capitalist | Profit Motive: revenue | Expense Control: shop price | Financial Planning: payroll cap | Negotiated Rates: transfer cost | Investment Portfolio: bounded cash returns | Tax Optimization: net revenue | Purchasing Power: reroll/upgrade cost | Market Monopoly: bounded asset-linked economy |
| Micromanager | Attention to Detail: weapon output | Hands-On Management: ability output | Lean Operations: small teams | Quality Control: crit | Performance Standards: strongest employee | Direct Oversight: cooldowns | Precision Management: equipment bonus | Skeleton Crew: small-team output |
| Nepotist | Personal Connections: recruit rarity | Friends and Family: hire costs | Insider Network: unique chance | Professional Favors: recruitment events | Preferred Candidates: more offers | Executive Connections: developed recruits | Family Benefits: eligible unique salaries | It's Who You Know: unique opportunities |
| Innovator | Innovation Mindset: equipment output | Research and Development: upgrade cost | Modern Infrastructure: Intelligence | Prototype Testing: rare gear discovery | Advanced Engineering: upgraded gear | Experimental Technology: Electronic/Mechanical/Alien | Efficient Procurement: high-rarity shop availability | Technological Revolution: upgraded weapon/outfit bonus |

Starting passives direction: Entrepreneur reduced expansion cost; People Person XP; Capitalist revenue; Micromanager small-team weapon/ability effectiveness; Nepotist unique discovery; Innovator upgrade cost. Persist regardless of purchases in other branches. Workforce-size checks snapshot, no stacking after KOs. Salary and passive economics bounded. Costs scaled for 50 floors; Claude determines.

## 10. Difficulty and permanent research

Ten approved names; suggested cumulative mechanics: Orientation base, Probation stronger enemies, Performance Review economic pressure, Overtime stricter combat, Corporate Restructuring incidents, Budget Cuts reduced financial flexibility, Hostile Environment elites, Hostile Takeover more sophisticated enemy compositions, Corporate Crisis enhanced bosses, Maximum Liability cumulative culmination. Tune severity and ensure no duplicated stacking of earlier modifiers on next tier. Unlock next on standard completion. Research departments: Talent Acquisition (uniques/recruit content), R&D (weapons), Procurement (outfits/accessories/assets), Corporate Governance (policies), Business Expansion (alternate skyscrapers/challenges), Brand Management (cosmetics). Individual discoveries/themed packs; achievement gates + reputation; all unlocked enter pools. No permanent direct combat bonuses. Initial ~40% with all core systems and 16 families represented. Daily challenge canonical seed/local records, no online work.

## 11. Content production plan

`CONTENT_REGISTER.md` seeds all regular gear, traits, uniques, mastery upgrades, assets, policies, enemies, elites and events to the target counts. Retained earlier proposals and new seeds are DELEGATED, not final content approval. Convert each to validated definitions with exact effects, values, unlocks, art and tests; remove redundant concepts and replace within fixed counts if required. Complete all approved catalogs before formal whole-game testing. Incrementally test engine and partial catalogs. Content pipeline must verify actual effects, not just number of rows or placeholder descriptions. Open details (crafting, additional skyscraper count, daily score formula, unlock trees, achievements) documented separately. No false claims that candidate seed catalog is finished production content.
