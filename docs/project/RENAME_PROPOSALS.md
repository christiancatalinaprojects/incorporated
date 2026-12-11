# Rename Proposals — Batch 1 (awaiting creative director approval)

Status: **APPROVED 2026-12-11 (approve all; tier 4 → Crunch Time) and APPLIED** via `RENAMES` in `tools/content/build-seeds.ts` (D-019, D-020). IDs unchanged; only display names moved. Mechanics unchanged.

Humor direction (2026-12-11): *go hard*. Meme names (Karen, Karen Jr., Nepo Baby) are kept. Renames are proposed only for (a) the same name meaning two different things to the player, or (b) real legal or real-tragedy risk.

## A. Display-name collisions (found by `npm run content:validate`)

| # | Current name | Used by | Proposal | Keep unchanged | Reason | Decision |
|---|---|---|---|---|---|---|
| A1 | Auditor | Boss `BOSS-AUDITOR`; Accounting mastery path `MPATH-ACCOUNTING-AUDITOR` | Rename path → **Controller** | Boss "Auditor" | Path is mitigation/control; "Controller" is a real finance role and fits || Approved, applied |
| A2 | Influencer | Boss `BOSS-INFLUENCER`; Marketing mastery path `MPATH-MARKETING-INFLUENCER` | Rename path → **Trendsetter** | Boss "Influencer" | Path is buff spread; boss keeps the meme || Approved, applied |
| A3 | Micromanager | Starting specialization + skill branch; Boss `BOSS-MICROMANAGER` | Rename boss → **The Taskmaster** | Specialization/branch | Player's own company type shouldn't share a name with a boss || Approved, applied |
| A4 | Guardian | Personality `PERS-GUARDIAN`; Security mastery path `MPATH-SECURITY-GUARDIAN` | Rename path → **Protector** | Personality | Spec already namespaces IDs; players still see two "Guardians" on one employee card || Approved, applied |
| A5 | Capital Reserve | Warren's signature `SIG-022`; asset `AST-096` | Rename signature → **War Chest** | Asset | Signature should read as unique to Warren || Approved, applied |
| A6 | Conflict Resolution | HR Associate ability `ABL-HR-2`; policy `POL-009` | Rename policy → **Mediation Program** | Ability (approved example) | Ability is the approved architecture example || Approved, applied |
| A7 | Corporate Governance | Enemy archetype `ENM-059`; research department `RES-CORPORATE-GOVERNANCE` | Rename enemy → **Governance Committee** | Research dept (approved name) | Research dept name is approved || Approved, applied |
| A8 | Corporate Retreat | Elite `ELT-010`; event `EVT-058` | Rename elite → **Mandatory Team-Building Offsite** | Event | Funnier as an elite fight anyway || Approved, applied |
| A9 | Engineer | Linus's signature `SIG-012`; IT mastery path `MPATH-IT-ENGINEER` | Rename signature → **Overengineered** | Path | Signature should be distinct || Approved, applied |
| A10 | Team Lunch | Asset `AST-112`; event `EVT-006` | Rename asset → **Catered Lunch Program** | Event | Asset is a permanent perk, event is one-off || Approved, applied |

## B. Collisions the tool can't see (system terms)

| # | Current name | Clash | Proposal | Reason | Decision |
|---|---|---|---|---|---|
| B1 | Overtime (difficulty tier 4) | Combat "overtime" phase (45s+); policy `POL-033` Overtime Authorization | Rename tier → ~~Mandatory Overtime~~ **Crunch Time** (director's pick) | Tier names are director-approved, so this needs your call; keeps the joke and removes ambiguity with the combat timer || Approved, applied |
| B2 | Employee Benefits (HR + Accounting pair synergy) | Asset category "Employee Benefits" | Rename synergy → **Total Rewards Package** | Synergy and a shop category shouldn't share a name || Approved, applied |

## C. Legal / real-world risk (OPEN-10)

| # | ID | Current name | Proposal | Reason | Decision |
|---|---|---|---|---|---|
| C1 | `WPN-044` | Pressure Cooker | **Shaken Soda Can** (same delayed-burst behavior) | Real-world bombing association; the only name I'd change regardless of humor level || Approved, applied |
| C2 | `UNQ-025` | Enron Eric — The Creative Accountant | **Off-Books Eric — The Creative Accountant** | Real company name || Approved, applied |
| C3 | `UNQ-027` | Banksy Bob — The Creative Genius | **Graffiti Bob — The Creative Genius** | Real living artist's name || Approved, applied |
| C4 | `WPN-011` | Energy Sword | **Plasma Blade** | Name strongly tied to Halo || Approved, applied |
| C5 | `WPN-018` | Fists of Fury | **Fists of Fiscal Fury** | Film title; pun keeps the reference as parody || Approved, applied |
| C6 | `WPN-006` | Mjölnir Knockoff | **Bargain-Bin Thunder Hammer** | Norse myth is public domain, but Marvel owns the look; renaming avoids art confusion. Low risk; optional || Approved, applied |

## D. Kept on purpose (go-hard humor)

| ID | Name | Note |
|---|---|---|
| `BOSS-KAREN` | Karen | Meme archetype, not a real person |
| `UNQ-030` | Karen Jr. — The PR Disaster | Same |
| `BOSS-NEPO-BABY` | Nepo Baby | Meme term |
| `WPN-012` | Excalibur | Public-domain legend |

When approved, renames are applied in one commit that updates `content/seeds/`, the review flags, and `DECISIONS.md` (before → after), with IDs unchanged so nothing else breaks.
