/**
 * Content validation (TECH-010, QA §3). Pure: takes raw catalogs, returns a
 * report. Used by the build (fails on errors), tests and the in-game loader.
 */
import { CATALOG_SCHEMAS, LOCKED_COUNTS, type CatalogName, type Catalogs } from './schema/catalog';

export interface ValidationReport {
  errors: string[];
  warnings: string[];
  stageSummary: Record<string, { seed: number; runnable: number; authored: number }>;
  nameCollisions: Array<{ name: string; ids: string[] }>;
  reviewFlags: Array<{ id: string; name: string; flag: string }>;
}

export type Mode = 'seed' | 'production';

function countBy<T>(rows: T[], keyOf: (r: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(keyOf(r), (m.get(keyOf(r)) ?? 0) + 1);
  return m;
}

export function validateCatalogs(raw: Record<string, unknown>, mode: Mode = 'seed'): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = {} as Catalogs;

  // 1. Schema + counts
  for (const name of Object.keys(CATALOG_SCHEMAS) as CatalogName[]) {
    const rows = raw[name];
    if (!Array.isArray(rows)) {
      errors.push(`${name}: missing catalog`);
      (parsed as Record<string, unknown[]>)[name] = [];
      continue;
    }
    const schema = CATALOG_SCHEMAS[name];
    const ok: unknown[] = [];
    rows.forEach((row, i) => {
      const r = schema.safeParse(row);
      if (r.success) ok.push(r.data);
      else errors.push(`${name}[${i}] ${(row as { id?: string }).id ?? '?'}: ${r.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; ')}`);
    });
    (parsed as Record<string, unknown[]>)[name] = ok;
    if (rows.length !== LOCKED_COUNTS[name]) {
      errors.push(`${name}: expected ${LOCKED_COUNTS[name]} (LOCKED), found ${rows.length}`);
    }
  }

  // 2. Global ID uniqueness
  const allIds = new Map<string, string>();
  for (const [name, rows] of Object.entries(parsed) as Array<[string, Array<{ id: string }>]>) {
    for (const r of rows) {
      const prev = allIds.get(r.id);
      if (prev) errors.push(`duplicate id ${r.id} in ${prev} and ${name}`);
      allIds.set(r.id, name);
    }
  }
  const has = (id: string) => allIds.has(id);
  const ref = (from: string, id: string | null | undefined) => {
    if (id && !has(id)) errors.push(`${from}: unresolved reference ${id}`);
  };

  const c = parsed;

  // 3. References
  c.departments.forEach((d) => d.proficientFamilies.forEach((f) => ref(d.id, f)));
  c.abilities.forEach((a) => ref(a.id, a.department));
  c.reactions.forEach((x) => x.statuses.forEach((s) => ref(x.id, s)));
  [...c.weapons, ...c.outfits, ...c.accessories, ...c.mythics].forEach((g) => {
    ref(g.id, g.family);
    ref(g.id, g.bossExclusive);
  });
  c.traits.forEach((t) => t.conflicts.forEach((x) => ref(t.id, x)));
  c.signatures.forEach((s) => ref(s.id, s.unique));
  c.uniques.forEach((u) => {
    ref(u.id, u.department);
    ref(u.id, u.personality);
    ref(u.id, u.signature);
    ref(u.id, u.recruitmentEvent);
    ref(u.id, u.personalEvent);
    u.startingTraits.forEach((t) => ref(u.id, t));
  });
  c.masteryPaths.forEach((p) => ref(p.id, p.department));
  c.masteryUpgrades.forEach((m) => ref(m.id, m.path));
  c.healthPlans.forEach((h) => ref(h.id, h.management));
  c.managementSpecs.forEach((s) => ref(s.id, s.branch));
  c.skills.forEach((s) => {
    ref(s.id, s.branch);
    s.prerequisites.forEach((p) => ref(s.id, p));
  });
  c.deptSynergies.forEach((s) => ref(s.id, s.department));
  c.pairSynergies.forEach((s) => s.departments.forEach((d) => ref(s.id, d)));
  c.familySynergies.forEach((s) => ref(s.id, s.family));
  c.enemies.forEach((e) => ref(e.id, e.environment));
  c.elites.forEach((e) => ref(e.id, e.environment));
  c.bosses.forEach((b) => ref(b.id, b.mythic));
  c.events.forEach((e) => ref(e.id, e.environment));

  // 4. Structural locks
  const expectEach = (label: string, counts: Map<string, number>, n: number, groups: number) => {
    if (counts.size !== groups) errors.push(`${label}: expected ${groups} groups, found ${counts.size}`);
    for (const [k, v] of counts) if (v !== n) errors.push(`${label}: ${k} has ${v}, expected ${n}`);
  };
  expectEach('weapons per family', countBy(c.weapons, (w) => w.family ?? 'none'), 6, 16);
  expectEach('abilities per department', countBy(c.abilities, (a) => a.department), 4, 6);
  expectEach('uniques per department', countBy(c.uniques, (u) => u.department), 5, 6);
  expectEach('mastery paths per department', countBy(c.masteryPaths, (p) => p.department), 3, 6);
  expectEach('mastery upgrades per path', countBy(c.masteryUpgrades, (m) => m.path), 5, 18);
  expectEach('assets per category', countBy(c.assets, (a) => a.category), 20, 10);
  expectEach('policies per category', countBy(c.policies, (p) => p.category), 5, 10);
  expectEach('skills per branch', countBy(c.skills, (s) => s.branch), 8, 6);

  const pol = countBy(c.traits, (t) => t.polarity);
  if (pol.get('positive') !== 30 || pol.get('negative') !== 25 || pol.get('situational') !== 25) {
    errors.push(`trait polarity split must be 30/25/25, got ${JSON.stringify(Object.fromEntries(pol))}`);
  }

  // every family proficient for at least one department; all represented
  const proficient = new Set(c.departments.flatMap((d) => d.proficientFamilies));
  c.weaponFamilies.forEach((f) => {
    if (!proficient.has(f.id)) warnings.push(`${f.id}: no department is proficient`);
  });

  // trait conflicts symmetric, uniques' traits compatible and within cap
  const traitById = new Map(c.traits.map((t) => [t.id, t]));
  c.traits.forEach((t) =>
    t.conflicts.forEach((x) => {
      if (!traitById.get(x)?.conflicts.includes(t.id)) errors.push(`trait conflict not symmetric: ${t.id} ↔ ${x}`);
    }),
  );
  c.uniques.forEach((u) => {
    if (u.startingTraits.length + 1 > 5) errors.push(`${u.id}: traits + signature exceed cap 5`);
    if (new Set(u.startingTraits).size !== u.startingTraits.length) errors.push(`${u.id}: duplicate starting trait`);
    for (const a of u.startingTraits)
      for (const b of u.startingTraits)
        if (traitById.get(a)?.conflicts.includes(b)) errors.push(`${u.id}: conflicting traits ${a} + ${b}`);
  });
  // signatures 1:1 with uniques
  const sigOwners = countBy(c.signatures, (s) => s.unique);
  c.uniques.forEach((u) => {
    if (sigOwners.get(u.id) !== 1) errors.push(`${u.id}: must own exactly one signature`);
    const sig = c.signatures.find((s) => s.id === u.signature);
    if (sig && sig.unique !== u.id) errors.push(`${u.id}: signature ${sig.id} points to ${sig.unique}`);
  });

  // bosses ↔ mythics one-to-one; exactly one fixed finale
  const mythOwners = countBy(c.mythics, (m) => m.bossExclusive ?? 'none');
  c.bosses.forEach((b) => {
    if (mythOwners.get(b.id) !== 1) errors.push(`${b.id}: must map to exactly one Mythic`);
  });
  if (c.bosses.filter((b) => b.fixedFinale).length !== 1) errors.push('exactly one boss must be the fixed finale');
  c.mythics.forEach((m) => {
    if (m.rarity !== 'mythic') errors.push(`${m.id}: Mythic gear must have mythic rarity`);
  });
  [...c.weapons, ...c.outfits, ...c.accessories].forEach((g) => {
    if (g.rarity === 'mythic') errors.push(`${g.id}: ordinary gear cannot be Mythic`);
    if (g.slot === 'weapon' && !g.family) errors.push(`${g.id}: weapon needs exactly one family`);
    if (g.slot !== 'weapon' && g.family) errors.push(`${g.id}: only weapons have a family`);
  });

  // management skill graph: same-branch prereqs, acyclic, structure 1/2/4/1
  const skillById = new Map(c.skills.map((s) => [s.id, s]));
  c.skills.forEach((s) =>
    s.prerequisites.forEach((p) => {
      if (skillById.get(p)?.branch !== s.branch) errors.push(`${s.id}: prerequisite ${p} outside branch`);
    }),
  );
  const visiting = new Set<string>();
  const done = new Set<string>();
  const dfs = (id: string): boolean => {
    if (done.has(id)) return true;
    if (visiting.has(id)) return false;
    visiting.add(id);
    const ok = (skillById.get(id)?.prerequisites ?? []).every(dfs);
    visiting.delete(id);
    done.add(id);
    return ok;
  };
  c.skills.forEach((s) => {
    if (!dfs(s.id)) errors.push(`${s.id}: prerequisite cycle`);
  });
  const tiers = countBy(c.skills, (s) => `${s.branch}:${s.tier}`);
  c.managementBranches.forEach((b) => {
    const want = { foundation: 1, specialization: 2, advanced: 4, mastery: 1 } as const;
    for (const [t, n] of Object.entries(want)) {
      if (tiers.get(`${b.id}:${t}`) !== n) errors.push(`${b.id}: expected ${n} ${t} node(s)`);
    }
  });

  // health plans: exactly one per management spec
  expectEach('health plans per management spec', countBy(c.healthPlans, (h) => h.management), 1, 6);
  // events
  const reps = countBy(c.events, (e) => e.repetition);
  if (!reps.get('generic')) errors.push('events: need at least one generic repeatable event (exhaustion fallback)');
  // unique event links must be existing, distinct roles
  c.uniques.forEach((u) => {
    if (u.recruitmentEvent && u.recruitmentEvent === u.personalEvent) warnings.push(`${u.id}: same recruitment and personal event`);
  });

  // 5. Display-name collisions across catalogs (player-facing clarity)
  const byName = new Map<string, string[]>();
  for (const rows of Object.values(c) as Array<Array<{ id: string; name: string }>>) {
    for (const r of rows) {
      const k = r.name.toLowerCase().replace(/\s+department$|\s+family$/, '').split(' — ')[0]!.trim();
      byName.set(k, [...(byName.get(k) ?? []), r.id]);
    }
  }
  const nameCollisions = [...byName.entries()]
    .filter(([, ids]) => ids.length > 1)
    // Same-name rows that are intentionally the same concept are excluded here:
    // management spec ↔ its branch, department ↔ its synergy, family ↔ its synergy.
    .filter(([, ids]) => {
      const kinds = new Set(ids.map((i) => i.split('-')[0]));
      const benign = [
        ['SPEC', 'BRANCH'],
        ['DEPT', 'SYN'],
        ['FAM', 'SYN'],
      ];
      return !benign.some((pair) => kinds.size === 2 && pair.every((p) => kinds.has(p)));
    })
    .map(([name, ids]) => ({ name, ids }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (nameCollisions.length) warnings.push(`${nameCollisions.length} display-name collision(s); see rename proposals`);

  // 6. Stage summary + production gate
  const stageSummary: ValidationReport['stageSummary'] = {};
  for (const [name, rows] of Object.entries(c) as Array<[string, Array<{ stage: string }>]>) {
    const seed = rows.filter((r) => r.stage === 'seed').length;
    const runnable = rows.filter((r) => r.stage === 'runnable').length;
    stageSummary[name] = { seed, runnable, authored: rows.length - seed - runnable };
    if (mode === 'production' && seed + runnable > 0) {
      errors.push(`${name}: ${seed} entries still at seed stage, ${runnable} awaiting final art/audio`);
    }
  }

  const reviewFlags = (Object.values(c) as Array<Array<{ id: string; name: string; reviewFlags: string[] }>>)
    .flat()
    .flatMap((r) => r.reviewFlags.map((flag) => ({ id: r.id, name: r.name, flag })));

  return { errors, warnings, stageSummary, nameCollisions, reviewFlags };
}
