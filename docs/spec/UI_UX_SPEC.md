# Incorporated — UI/UX Specification

v1.0.1. LOCKED screen and interaction requirements; layout details and exact visual dimensions DELEGATED. Concept wireframes below use text, not final UI assets. Desktop-first responsive web, keyboard/mouse/touch. No online interface in initial release.

## 1. Navigation map and interaction principles
Main Menu → New Company / Continue Operations / Corporate Archives / Settings / Clock Out (browser-safe exit behavior). New Company → management selection → randomized starting company → name/logo/color → dashboard → preparation → committed encounter → results/settlement → dashboard/final report. Archives: Corporate Research, Company Alumni, milestones, local history/leaderboards, difficulty/challenge/daily modes. Contextual screens: Shop, Maintenance, Recruitment, Event, Rewards, Development, Payday, Emergency. Dashboard accessible between encounters except when mandatory choice/transaction blocks progress. No unrestricted shops/upgrades/hiring. During combat only inspect/pause/speed/audio/visual controls, never attacks/equipment changes. Retro desktop software aesthetic with modern legibility, efficient navigation, consistent terms.

## 2. Screen contracts

| Screen | Required information | Interactions / validation |
|---|---|---|
| Main menu | Logo/tagline, continue slot status, offline readiness | New Company, Continue, Archives, Settings, exit/back; no online login |
| Save slots | Active run, version, floor, management, updated date | Load, new, export, import, delete/overwrite confirm; one active company per slot, recoverable errors |
| Management selection | Six specializations, exclusive passive, starting team/capacity/funds/plan, strengths/tradeoffs | Select, compare, generate/persist team offers, inspect before commit |
| Company setup | Team options, payroll forecast, name/logo/colors | Choose team and customize; prevent invalid configuration; persist seed |
| Dashboard | Funds, payroll/utilization, accrued vs projected payday, workforce count/cap, MP, act/floor, next boss/threats, deadline/debt, roster HP/strikes | Personnel, equipment, assets, policies, management, finances, elevator, continue. Block unresolved mandatory expenses/choices; show warning before overcap/high-risk actions |
| Corporate Elevator | Visual skyscraper, 50 floors/10 acts, cleared/current/upcoming, boss markers, act reveal, endless extension | Linear progression only, no branching route implied. Scroll/zoom to current; no selecting already cleared floors |
| Personnel File | Identity/department/personality, level/XP, rank/mastery, salary, HP/strikes, traits, ability and equipment detail, career history | Overview, Equipment, Abilities, History tabs; mastery/level details accessible; compare; promote/mastery consent; dismiss with severance and last-employee guard |
| Equipment inventory | Inventory and equipped items, rarity/family/slot/upgrade/price, stat and synergy deltas | Filter/sort/compare side by side; preview fee and final owner; atomic equip/unequip/transfer/replace; sell in valid context; no automatic optimization of gear |
| Formation | Front/mid/back placement, ranges, enemy preview, durability/personality | Automatic optimization default, optional manual override, reset to suggestion; no future simulation preview; persist at commit |
| Shop | Six initial offers by sections, prices, rarity/stat tradeoffs, ownership/eligibility, funds, reroll cost | Purchase confirm with final cost, no item locking, escalating paid rerolls, persist offers; empty slots/no-stock message when exhausted |
| Maintenance | Weapon/outfit current rank and +1 preview, cost, max +3 | Upgrade eligible item only at vendor, equipped or inventory; accessories not eligible |
| Recruitment | Candidates' stats, traits, identity, level/upgrades, salary/hire cost, roster/cap, payroll effects | Inspect/compare; hire after funds/cap check; dismiss eligible workers with explicit confirmation; decline; no bench |
| Workplace event | Character/flavor, choices, exact outcomes or significant risk odds, delayed consequences, gates | Usually 2–3 choices; disabled options explain requirement; show target and irreversible risks; persist result and scheduled effects |
| Combat | Side-view battle, team/individual HP, statuses, time/overtime, abilities, damage/heal/crit indicators | Pause/resume, 1×/2×/4×/instant available immediately, toggle log/effects, no manual combat actions; instant executes full sim |
| Battle report | Victory/loss, cash/XP, damage/heal/prevention/disruption, KOs, strike and recovery outcomes, boss/elite rewards | Compact summary; optional expand employee details/log; choose eligible reward; no duplicate collection |
| Employee development | All pending level choices, employee identity/current stats and projected deltas | Consolidate multiple employees/levels; choose one of three sequentially per earned level; persist pending; promotions separate; mastery path commitment and 3 upgrades/rank with salary approval, defer clearly |
| Management Development | Six branches, 48 nodes, points, costs, prerequisites, effects | Inspect all nodes; purchase eligible; preview deltas; no regular refunds; bank unused MP |
| Corporate Assets | Owned assets, category, rarity, stat impacts | Inspect/filter; no sell or upgrade; display aggregate modifiers and tradeoffs |
| Corporate Policies | Active primary health plan, supplements, conflicts and effect priorities | Inspect; no free removal; authorized replacement confirms old/new; distinguish policy from numerical asset |
| Finance / Payday | Current cash, payroll capacity/utilization, accrued ledger, future projection, salary/fees, debt terms, surcharge, revenue | At every fifth floor after boss reward, itemize mandatory amount and post-pay balance; settle once; emergency route if allowed |
| Financial emergency | Unpaid liability, cash, eligible liquidation net proceeds/aid, consequences | Restrict unrelated transactions, normal resale rules, use eligible policies/events, settle or insolvency; loan default immediate bankruptcy without emergency extension |
| Standard victory | Boardroom defeat and settled obligations, company/employee stats, reputation, new unlocks | Record once, retire or Corporate Expansion; no victory before final settlement |
| Defeat / insolvency | Clear failure cause (KO, empty roster, unpaid liability, loan default, timeout), detailed report, milestones | Return/try again, optional inspect run record; preserve prior standard victory for endless failure |
| Corporate Research | Six research departments, unlock requirements, reputation, content previews | Unlock individual/group/cosmetic with prerequisite + cost, no permanent direct combat power |
| Company Alumni / Records | Discovered uniques, career stats, standard/endless/difficulty/challenge/daily local records | Filter/sort, compare, inspect achievements; no server/online leaderboard requirement |
| Challenges / Daily | Positive/negative modifiers, separate record mode, fixed daily company/spec/date/seed/config | Choose custom conditions; daily unlimited attempts, best local result, no login. Clearly distinguish version/date records |
| Tutorial | Janet contextual messages, interactive initial encounter, progress | Skippable/replayable, no forced repeated tutorial, progressive mechanics and practice; avoid hidden economy changes |
| Settings | Music/SFX volume/mute, effects/shake, reduced motion, text scale, color readability, controls/playback | Persist local settings; accessible defaults; no impact on RNG/outcome |

## 3. Dashboard layout concept
```
[Incorporated.exe]  [Act / Floor]  [Upcoming Executive]
[Funds] [Payroll % / Accrued] [Workforce / Cap] [MP] [Payday / Debt due]
[Active workforce cards: department | rank | mastery | HP | strikes | salary | gear]
[Personnel] [Equipment] [Assets] [Policies] [Management] [Finances]
[Upcoming encounter preview / warnings] [Corporate Elevator]
[Proceed to next floor]
```
Personnel tabs maintain selection; compare displays before/after stat, fee, synergy, payroll and salary effects. Distinguish health/strikes visually. Persistent status bar or responsive equivalent. All numbers exact enough to understand consequences, not hidden in nested menus. Tooltip expand to exact calculation and source modifiers. Probability and outcomes for major risks visible before confirmation. Forecast actual accrued liability separately from estimates, no guarantee of unknown future treatment/reward. Use explicit disabled-state reasons.

## 4. Onboarding sequence (DELEGATED detailed script)
Janet welcomes user with dry corporate humor, choose management and company, explain first roster/gear/range and automatic formation; guided first battle with readable health/status, pause/speed/instant; first reward and KO/discipline distinction; gear/fees comparison; first shop/recruitment, payroll forecast and over-cap warnings; level-up and promotion only when eligible; policies/management/boss reveal progressively; mastery when level 10; final payday and endless/archives when reached. Teach mechanic at its relevant first moment, avoid frontloading 50 rules. Tutorial skippable/replayable; hints contextual, no mandatory repeated instructions. Explain why lost through performance report. Keep default first-run rules same as ordinary gameplay; tutorial scaffolding not undisclosed advantage.

## 5. Accessibility and responsiveness
Keyboard focus order, visible focus, accessible names/roles, touch targets, no hover-only critical information; popovers dismissible and mobile-friendly; text scaling without clipping, scrollable panels, high contrast and status icons/labels in addition to color, reduced motion/flash/shake, independent sound levels, subtitles/text for important cues, pause and instant. On narrow screens stack panes, maintain pinned compact financial/floor bar, avoid horizontally overflowing tables, comparison can collapse to before/after rows. Preserve usability in portrait/landscape as practical; combat camera scales without hiding roster or controls. Responsive keyboard/touch, no controller launch requirement. Validate with human playtests and screen-reader/keyboard checks. Corporate humor must not obscure critical cost, risk or failure information.
