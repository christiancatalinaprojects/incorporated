# Changelog

Rows are appended in the same column order. Versions are internal engineering builds, not releases.

| Version | Date | Milestone | Change | Requirement IDs | Tests |
|---|---|---|---|---|---|
| 0.1.0 | 2026-12-11 | M0 | Repo skeleton: TypeScript, Vite, Vitest, fast-check, Zod; spec copied to `docs/spec/` | TECH-001 | architecture.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Seeded RNG streams (sfc32, 10 independent streams, golden fixture) | TECH-008, GEN-08, SAV-02 | core/rng.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Integer fixed-point math, mitigation and attack-interval helpers with bounds | TECH-004, COM-06 | core/fixed.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Idempotent append-only cash ledger (no negative funds, conservation) | TECH-006, ECO-04, ECO-10, SAV-01 | economy/ledger.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Payroll accrual with exact five-floor split and snapshot surcharges | ECO-001, ECO-01, ECO-02, ECO-07 | economy/payroll.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Content schema registry, 1,117 seed entries from register/bible, validator with locked counts and references | TECH-002, QA §3 | content/catalog.test.ts |
| 0.1.0 | 2026-12-11 | M0 | Traceability generator, decision log, architecture doc, rename proposals batch 1 | CLAUDE.md §3 | — |
| 0.1.0 | 2026-12-11 | M0 | Placeholder app shell with landscape-only rotate screen | D-004 | — |
| 0.1.1 | 2026-12-11 | M0 | Applied approved rename batch 1 (18 names, IDs unchanged); tier 4 "Crunch Time"; 0 name collisions remain | D-019, D-020 | content/catalog.test.ts |
