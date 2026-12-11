/**
 * Converts the spec's concept tables (CONTENT_REGISTER.md + CONTENT_BIBLE.md)
 * into stage:'seed' catalog JSON under content/seeds/.
 *
 * Seeds are traceable concept rows, NOT approved or runnable content. Authoring
 * (exact effects, values, rarity, art) replaces them entry by entry later.
 *
 *   npm run content:build
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SPEC = 'docs/spec';
const OUT = 'content/seeds';
const register = readFileSync(join(SPEC, 'CONTENT_REGISTER.md'), 'utf8');
const bible = readFileSync(join(SPEC, 'CONTENT_BIBLE.md'), 'utf8');

// ---------- markdown table helpers ----------
type Row = string[];
function tables(md: string): Row[][] {
  const out: Row[][] = [];
  let cur: Row[] | null = null;
  for (const line of md.split('\n')) {
    if (line.startsWith('|')) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue; // separator
      if (!cur) {
        cur = [];
        out.push(cur);
      }
      cur.push(cells);
    } else {
      cur = null;
    }
  }
  return out;
}
/** Find a table whose header row starts with the given cells; returns body rows. */
function table(md: string, ...header: string[]): Row[] {
  const t = tables(md).find((rows) => header.every((h, i) => rows[0]?.[i] === h));
  if (!t) throw new Error(`table not found: ${header.join(' | ')}`);
  return t.slice(1);
}
const key = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '')
    .replace(/&/g, 'AND')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toUpperCase();
const cell = (r: Row, i: number) => {
  const v = r[i];
  if (v === undefined) throw new Error(`missing cell ${i} in ${r.join('|')}`);
  return v;
};

// ---------- review flags (OPEN-10 + sensitivity) ----------
const REVIEW: Record<string, string> = {
  'Mjölnir Knockoff': 'evokes Marvel/mythology IP; clearance review',
  'Energy Sword': 'term strongly associated with Halo; clearance review',
  'Fists of Fury': 'film title; clearance review',
  'Pressure Cooker': 'real-world bombing association; rename recommended',
  'Enron Eric — The Creative Accountant': 'real company name; clearance review (flagged in register)',
  'Banksy Bob — The Creative Genius': 'real artist name; clearance review (flagged in register)',
  'Karen Jr. — The PR Disaster': 'meme name; keep per humor direction, confirm',
  Karen: 'meme name; keep per humor direction, confirm',
  'Nepo Baby': 'meme term; keep per humor direction, confirm',
};
const flags = (name: string) => (REVIEW[name] ? [REVIEW[name]!] : []);

// ---------- departments, families ----------
const DEPTS = ['Sales', 'Security', 'IT', 'HR', 'Accounting', 'Marketing'];
const deptId = (d: string) => `DEPT-${key(d)}`;
const famId = (f: string) => `FAM-${key(f)}`;

const familyRows = table(bible, 'Family', 'Direction', 'Recipient');
const weaponFamilies = familyRows.map((r) => ({
  id: famId(cell(r, 0)),
  name: cell(r, 0),
  stage: 'seed',
  direction: cell(r, 1),
  source: 'CONTENT_BIBLE §4',
  reviewFlags: [],
  recipient: cell(r, 2).toLowerCase().startsWith('company') ? 'company' : 'users',
}));

const departments = table(bible, 'Department', 'Natural role / attributes').map((r) => ({
  id: deptId(cell(r, 0)),
  key: key(cell(r, 0)),
  name: cell(r, 0),
  stage: 'seed',
  direction: cell(r, 1),
  source: 'CONTENT_BIBLE §2',
  reviewFlags: [],
  proficientFamilies: cell(r, 2).split(',').map((f) => famId(f.trim())),
}));

const RANKS = ['intern', 'associate', 'manager', 'director'] as const;
const abilities = table(bible, 'Dept', 'Intern (L1)').flatMap((r) =>
  RANKS.map((rank, i) => {
    const [name, dir] = cell(r, i + 1).split(' — ');
    return {
      id: `ABL-${key(cell(r, 0))}-${i + 1}`,
      name: name!.trim(),
      stage: 'seed',
      direction: (dir ?? name)!.trim(),
      source: 'CONTENT_BIBLE §2',
      reviewFlags: [],
      department: deptId(cell(r, 0)),
      rank,
    };
  }),
);

const persId = (p: string) => `PERS-${key(p)}`;
const personalities = table(bible, 'Personality', 'Targeting / behavior preference').map((r) => ({
  id: persId(cell(r, 0)),
  name: cell(r, 0),
  stage: 'seed',
  direction: cell(r, 1),
  source: 'CONTENT_BIBLE §3',
  reviewFlags: [],
}));

const stsId = (s: string) => `STS-${key(s)}`;
const statuses = table(bible, 'Status', 'Function', 'Stacking direction').map((r) => ({
  id: stsId(cell(r, 0)),
  name: cell(r, 0),
  stage: 'seed',
  direction: cell(r, 1),
  source: 'CONTENT_BIBLE §5',
  reviewFlags: [],
  stacking: cell(r, 2),
}));
const reactions = [
  ['Thermal Shock', 'Burn', 'Chill', 'Burst on Burn+Chill'],
  ['Electrical Disruption', 'Shock', 'Chill', 'Disruption on Shock+Chill'],
  ['Toxic Combustion', 'Burn', 'Poison', 'Bounded area damage on Burn+Poison'],
  ['Heavy-Impact Vulnerability', 'Stun', 'Exposed', 'Increased heavy-impact vulnerability on Stun+Exposed'],
].map(([name, a, b, dir]) => ({
  id: `RXN-${key(name!)}`,
  name,
  stage: 'seed',
  direction: dir,
  source: 'CONTENT_BIBLE §5',
  reviewFlags: [],
  statuses: [stsId(a!), stsId(b!)],
}));

// ---------- synergies ----------
const DEPT_SYN: Record<string, string> = {
  Sales: 'Power +8/18/30% (hypothesis)',
  Security: 'Defense +5/12/20 flat (hypothesis)',
  IT: 'Intelligence +8/18/30 flat (hypothesis)',
  HR: 'Healing output +10/25/40% (hypothesis)',
  Accounting: 'Company revenue +8/18/30% (hypothesis)',
  Marketing: 'Attack speed +8/18/30% (hypothesis)',
};
const deptSynergies = DEPTS.map((d) => ({
  id: `SYN-DEPT-${key(d)}`,
  name: `${d} Department`,
  stage: 'seed',
  direction: DEPT_SYN[d]!,
  source: 'CONTENT_BIBLE §4',
  reviewFlags: [],
  department: deptId(d),
}));
const pairSynergies = table(bible, 'Pair', 'Name', 'Direction').map((r) => {
  const [a, b] = cell(r, 0).split(' + ').map((s) => s.trim());
  return {
    id: `SYN-PAIR-${key(a!)}-${key(b!)}`,
    name: cell(r, 1),
    stage: 'seed',
    direction: cell(r, 2),
    source: 'CONTENT_BIBLE §4',
    reviewFlags: [],
    departments: [deptId(a!), deptId(b!)],
  };
});
const familySynergies = weaponFamilies.map((f) => ({
  id: `SYN-FAM-${f.id.slice(4)}`,
  name: `${f.name} Family`,
  stage: 'seed',
  direction: `${f.direction} (${f.recipient})`,
  source: 'CONTENT_BIBLE §4',
  reviewFlags: [],
  family: f.id,
}));

// ---------- environments ----------
const ENVS = [
  'Startup Incubator',
  'Commercial Offices',
  'Customer Service Center',
  'Financial District',
  'Corporate Headquarters',
  'Research & Development',
  'Legal Department',
  'Executive Suites',
  'Penthouse',
  'Boardroom',
];
const envId = (e: string) => `ENV-${key(e)}`;
const environments = ENVS.map((e, i) => ({
  id: envId(e),
  name: e,
  stage: 'seed',
  direction: 'Suggested act mapping (DELEGATED)',
  source: 'GDD RUN-002 / ART_DIRECTION',
  reviewFlags: [],
  act: i + 1,
}));
const ENV_ALIAS: Record<string, string> = {
  Startup: 'Startup Incubator',
  Commercial: 'Commercial Offices',
  'Customer Service': 'Customer Service Center',
  Financial: 'Financial District',
  Headquarters: 'Corporate Headquarters',
  'R&D': 'Research & Development',
  Legal: 'Legal Department',
  Executive: 'Executive Suites',
  Penthouse: 'Penthouse',
  'Penthouse / Boardroom': 'Penthouse',
  Boardroom: 'Boardroom',
};

// ---------- gear ----------
const weapons = table(register, 'ID', 'Family', 'Name', 'Behavior').map((r) => ({
  id: cell(r, 0),
  name: cell(r, 2),
  stage: 'seed',
  direction: cell(r, 3),
  source: `CONTENT_REGISTER ${cell(r, 0)}`,
  reviewFlags: flags(cell(r, 2)),
  slot: 'weapon',
  family: famId(cell(r, 1)),
  group: null,
  rarity: null,
  bossExclusive: null,
}));
// Outfit and accessory tables share a header; pull both and split by prefix.
const allGroupTables = tables(register).filter((t) => t[0]?.[0] === 'ID' && t[0]?.[1] === 'Group');
const groupRows = allGroupTables.flatMap((t) => t.slice(1));
const toGear = (r: Row, slot: 'outfit' | 'accessory') => ({
  id: cell(r, 0),
  name: cell(r, 2),
  stage: 'seed',
  direction: cell(r, 3),
  source: `CONTENT_REGISTER ${cell(r, 0)}`,
  reviewFlags: flags(cell(r, 2)),
  slot,
  family: null,
  group: cell(r, 1),
  rarity: null,
  bossExclusive: null,
});
const outfits = groupRows.filter((r) => cell(r, 0).startsWith('OUT-')).map((r) => toGear(r, 'outfit'));
const accessories = groupRows.filter((r) => cell(r, 0).startsWith('ACC-')).map((r) => toGear(r, 'accessory'));

// ---------- bosses + mythics ----------
const bossRows = table(bible, 'Boss', 'Core direction', 'Candidate exclusive Mythic (slot)');
const bosses: unknown[] = [];
const mythics: unknown[] = [];
for (const r of bossRows) {
  const bossName = cell(r, 0);
  const bid = `BOSS-${key(bossName)}`;
  const m = /^(.+?) \((weapon|outfit|accessory)\): (.+)$/.exec(cell(r, 2));
  if (!m) throw new Error(`bad mythic cell: ${cell(r, 2)}`);
  const mid = `MYTH-${key(m[1]!)}`;
  bosses.push({
    id: bid,
    name: bossName,
    stage: 'seed',
    direction: cell(r, 1),
    source: 'CONTENT_BIBLE §7',
    reviewFlags: flags(bossName),
    mythic: mid,
    fixedFinale: bossName === 'Board of Directors',
  });
  mythics.push({
    id: mid,
    name: m[1],
    stage: 'seed',
    direction: m[3],
    source: 'CONTENT_BIBLE §7',
    reviewFlags: flags(m[1]!),
    slot: m[2],
    // Family for Mythic weapons is DELEGATED; assigned during authoring.
    family: null,
    group: null,
    rarity: 'mythic',
    bossExclusive: bid,
  });
}

// ---------- traits ----------
const traitRows = table(register, 'ID', 'Type', 'Name', 'Mechanical direction');
const traitByName = new Map(traitRows.map((r) => [cell(r, 2), cell(r, 0)]));
const CONFLICTS: Array<[string, string]> = [
  ['Hardworking', 'Lazy'],
  ['Quick Learner', 'Slow Learner'],
  ['Loyal', 'Paper Hands'],
  ['Technophile', 'Technophobe'],
  ['Independent', 'Social Butterfly'],
  ['Lucky', 'Unlucky'],
  ['Resilient', 'Fragile'],
  ['Experienced', 'Inexperienced'],
];
const conflictMap = new Map<string, string[]>();
for (const [a, b] of CONFLICTS) {
  const ia = traitByName.get(a)!;
  const ib = traitByName.get(b)!;
  conflictMap.set(ia, [...(conflictMap.get(ia) ?? []), ib]);
  conflictMap.set(ib, [...(conflictMap.get(ib) ?? []), ia]);
}
const traits = traitRows.map((r) => ({
  id: cell(r, 0),
  name: cell(r, 2),
  stage: 'seed',
  direction: cell(r, 3),
  source: `CONTENT_REGISTER ${cell(r, 0)}`,
  reviewFlags: [],
  polarity: cell(r, 1).toLowerCase(),
  conflicts: conflictMap.get(cell(r, 0)) ?? [],
}));

// ---------- uniques + signatures + event linkage ----------
const linkRows = table(register, 'Unique', 'Recruitment event', 'Personal event', 'Personal hook');
const linkByShort = new Map(linkRows.map((r) => [cell(r, 0), r]));
const evtRef = (s: string) => /^(EVT-\d+)/.exec(s)?.[1] ?? null;
const uniques: unknown[] = [];
const signatures: unknown[] = [];
for (const r of table(register, 'ID', 'Dept', 'Name', 'Personality', 'Regular starting traits', 'Signature')) {
  const uid = cell(r, 0);
  const full = cell(r, 2);
  const short = full.split(' — ')[0]!.trim();
  const sm = /^(SIG-\d+): ([^:]+): (.+)$/.exec(cell(r, 5));
  if (!sm) throw new Error(`bad signature: ${cell(r, 5)}`);
  const link = linkByShort.get(short);
  const traitIds = cell(r, 4)
    .split(',')
    .map((t) => t.trim())
    .map((t) => traitByName.get(t) ?? `TRT-UNKNOWN-${key(t)}`);
  uniques.push({
    id: uid,
    name: full,
    stage: 'seed',
    direction: `Fixed identity; signature ${sm[2]}`,
    source: `CONTENT_REGISTER ${uid}`,
    reviewFlags: flags(full),
    department: deptId(cell(r, 1)),
    personality: persId(cell(r, 3)),
    startingTraits: traitIds,
    signature: sm[1],
    recruitmentEvent: link ? evtRef(cell(link, 1)) : null,
    personalEvent: link ? evtRef(cell(link, 2)) : null,
  });
  signatures.push({
    id: sm[1],
    name: sm[2]!.trim(),
    stage: 'seed',
    direction: sm[3]!.trim(),
    source: `CONTENT_REGISTER ${uid}`,
    reviewFlags: [],
    unique: uid,
  });
}

// ---------- mastery ----------
const PATHS: Record<string, string[]> = {
  Sales: ['Closer', 'Hustler', 'Rainmaker'],
  Security: ['Guardian', 'Enforcer', 'Survivor'],
  IT: ['Hacker', 'Engineer', 'Systems Administrator'],
  HR: ['Medic', 'Counselor', 'Motivator'],
  Accounting: ['Investor', 'Auditor', 'Financial Analyst'],
  Marketing: ['Influencer', 'Publicist', 'Creative Director'],
};
const pathId = (d: string, p: string) => `MPATH-${key(d)}-${key(p)}`;
const masteryPaths = Object.entries(PATHS).flatMap(([d, ps]) =>
  ps.map((p) => ({
    id: pathId(d, p),
    name: p,
    stage: 'seed',
    direction: `${d} mastery path`,
    source: 'CONTENT_BIBLE §6',
    reviewFlags: [],
    department: deptId(d),
  })),
);
const masteryUpgrades = table(register, 'ID', 'Path', 'Name', 'Mechanical direction').map((r) => {
  const [d, p] = cell(r, 1).split(' / ').map((s) => s.trim());
  return {
    id: cell(r, 0),
    name: cell(r, 2),
    stage: 'seed',
    direction: cell(r, 3),
    source: `CONTENT_REGISTER ${cell(r, 0)}`,
    reviewFlags: [],
    path: pathId(d!, p!),
  };
});

// ---------- assets, policies ----------
const assets = table(register, 'ID', 'Category', 'Name', 'Numerical modifier direction').map((r) => ({
  id: cell(r, 0),
  name: cell(r, 2),
  stage: 'seed',
  direction: cell(r, 3),
  source: `CONTENT_REGISTER ${cell(r, 0)}`,
  reviewFlags: [],
  category: cell(r, 1),
  rarity: null,
}));
const policies = table(register, 'ID', 'Category', 'Name', 'Passive rule direction').map((r) => ({
  id: cell(r, 0),
  name: cell(r, 2),
  stage: 'seed',
  direction: cell(r, 3),
  source: `CONTENT_REGISTER ${cell(r, 0)}`,
  reviewFlags: [],
  category: cell(r, 1),
  primaryHealthPlan: cell(r, 3).startsWith('Primary plan'),
}));

// ---------- management ----------
const SPECS = ['Entrepreneur', 'People Person', 'Capitalist', 'Micromanager', 'Nepotist', 'Innovator'];
const PASSIVES: Record<string, string> = {
  Entrepreneur: 'Reduced expansion cost',
  'People Person': 'XP bonus',
  Capitalist: 'Revenue bonus',
  Micromanager: 'Small-team weapon/ability effectiveness',
  Nepotist: 'Unique discovery',
  Innovator: 'Upgrade cost reduction',
};
const managementBranches = SPECS.map((s) => ({
  id: `BRANCH-${key(s)}`,
  name: s,
  stage: 'seed',
  direction: `${s} skill branch`,
  source: 'CONTENT_BIBLE §9',
  reviewFlags: [],
}));
const managementSpecs = SPECS.map((s) => ({
  id: `SPEC-${key(s)}`,
  name: s,
  stage: 'seed',
  direction: PASSIVES[s]!,
  source: 'GDD MGT-001 / CONTENT_BIBLE §9',
  reviewFlags: [],
  branch: `BRANCH-${key(s)}`,
}));
const TIER = (i: number) => (i === 1 ? 'foundation' : i <= 3 ? 'specialization' : i <= 7 ? 'advanced' : 'mastery');
const PREREQ: Record<number, number[]> = { 1: [], 2: [1], 3: [1], 4: [2], 5: [2], 6: [3], 7: [3], 8: [4, 5, 6, 7] };
const skills = table(bible, 'Branch', '1', '2', '3', '4', '5', '6', '7', '8').flatMap((r) => {
  const b = key(cell(r, 0));
  return [1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
    const [name, dir] = cell(r, i).split(':').map((s) => s.trim());
    return {
      id: `SKL-${b}-${i}`,
      name: name!,
      stage: 'seed',
      direction: dir ?? name!,
      source: 'CONTENT_BIBLE §9',
      reviewFlags: [],
      branch: `BRANCH-${b}`,
      index: i,
      tier: TIER(i),
      prerequisites: PREREQ[i]!.map((p) => `SKL-${b}-${p}`),
    };
  });
});

const pct = (s: string) => Math.round(Number(s) * 100);
const healthPlans = table(bible, 'Specialization', 'Plan', 'Proposed routine / KO recovery (% max HP)', 'Cost direction').map(
  (r) => {
    const [routine, ko] = cell(r, 2).split('/').map((s) => s.trim());
    const [lo, hi] = routine!.includes('–') ? routine!.split('–') : [routine!, routine!];
    return {
      id: `HPLAN-${key(cell(r, 1))}`,
      name: cell(r, 1),
      stage: 'seed',
      direction: `Routine ${routine}% / KO ${ko}% of max HP (hypothesis)`,
      source: 'CONTENT_BIBLE §8',
      reviewFlags: [],
      management: `SPEC-${key(cell(r, 0))}`,
      routineBp: [pct(lo!), pct(hi!)],
      koBp: pct(ko!),
      costDirection: cell(r, 3),
    };
  },
);

// ---------- enemies, elites, events ----------
const enemies = table(register, 'ID', 'Environment', 'Archetype', 'Composition direction').map((r) => ({
  id: cell(r, 0),
  name: cell(r, 2),
  stage: 'seed',
  direction: cell(r, 3),
  source: `CONTENT_REGISTER ${cell(r, 0)}`,
  reviewFlags: [],
  environment: envId(cell(r, 1)),
}));
const elites = table(register, 'ID', 'Name', 'Mechanical direction').map((r) => {
  const [envShort, dir] = cell(r, 2).split(': ');
  return {
    id: cell(r, 0),
    name: cell(r, 1),
    stage: 'seed',
    direction: dir!.trim(),
    source: `CONTENT_REGISTER ${cell(r, 0)}`,
    reviewFlags: [],
    environment: envId(ENV_ALIAS[envShort!.trim()] ?? envShort!.trim()),
  };
});
const events = table(register, 'ID', 'Pool', 'Event', 'Choice directions', 'Repetition').map((r) => {
  const pool = cell(r, 1);
  return {
    id: cell(r, 0),
    name: cell(r, 2),
    stage: 'seed',
    direction: cell(r, 3),
    source: `CONTENT_REGISTER ${cell(r, 0)}`,
    reviewFlags: [],
    pool,
    environment: pool === 'Universal' ? null : envId(ENV_ALIAS[pool] ?? pool),
    repetition: cell(r, 4).toLowerCase(),
  };
});

const difficultyTiers = [
  ['Orientation', 'Base rules'],
  ['Probation', 'Stronger enemies'],
  ['Performance Review', 'Economic pressure'],
  ['Overtime', 'Stricter combat'],
  ['Corporate Restructuring', 'More incidents'],
  ['Budget Cuts', 'Reduced financial flexibility'],
  ['Hostile Environment', 'Stronger elites'],
  ['Hostile Takeover', 'More sophisticated enemy compositions'],
  ['Corporate Crisis', 'Enhanced bosses'],
  ['Maximum Liability', 'Cumulative culmination'],
].map(([name, dir], i) => ({
  id: `DIFF-${String(i + 1).padStart(2, '0')}`,
  name,
  stage: 'seed',
  direction: dir,
  source: 'GDD META-002 / CONTENT_BIBLE §10',
  reviewFlags: [],
  tier: i + 1,
}));
const researchDepts = [
  ['Talent Acquisition', 'Uniques and recruit content'],
  ['R&D', 'Weapons'],
  ['Procurement', 'Outfits, accessories, assets'],
  ['Corporate Governance', 'Policies'],
  ['Business Expansion', 'Alternate skyscrapers and challenges'],
  ['Brand Management', 'Cosmetics'],
].map(([name, dir]) => ({
  id: `RES-${key(name!)}`,
  name,
  stage: 'seed',
  direction: dir,
  source: 'CONTENT_BIBLE §10',
  reviewFlags: [],
}));

// ---------- write ----------
const catalogs = {
  departments,
  weaponFamilies,
  abilities,
  personalities,
  statuses,
  reactions,
  weapons,
  outfits,
  accessories,
  mythics,
  traits,
  signatures,
  uniques,
  masteryPaths,
  masteryUpgrades,
  assets,
  policies,
  healthPlans,
  managementSpecs,
  managementBranches,
  skills,
  deptSynergies,
  pairSynergies,
  familySynergies,
  environments,
  enemies,
  elites,
  bosses,
  events,
  difficultyTiers,
  researchDepts,
};
// ---------- approved renames (RENAME_PROPOSALS batch 1, approved 2026-12-11, D-019) ----------
// IDs never change; only display names. Spec names are kept in `source` notes.
const RENAMES: Record<string, string> = {
  'MPATH-ACCOUNTING-AUDITOR': 'Controller',
  'MPATH-MARKETING-INFLUENCER': 'Trendsetter',
  'BOSS-MICROMANAGER': 'The Taskmaster',
  'MPATH-SECURITY-GUARDIAN': 'Protector',
  'SIG-022': 'War Chest',
  'POL-009': 'Mediation Program',
  'ENM-059': 'Governance Committee',
  'ELT-010': 'Mandatory Team-Building Offsite',
  'SIG-012': 'Overengineered',
  'AST-112': 'Catered Lunch Program',
  'DIFF-04': 'Crunch Time',
  'SYN-PAIR-HR-ACCOUNTING': 'Total Rewards Package',
  'WPN-044': 'Shaken Soda Can',
  'UNQ-025': 'Off-Books Eric — The Creative Accountant',
  'UNQ-027': 'Graffiti Bob — The Creative Genius',
  'WPN-011': 'Plasma Blade',
  'WPN-018': 'Fists of Fiscal Fury',
  'WPN-006': 'Bargain-Bin Thunder Hammer',
};
const KEPT_ON_PURPOSE = 'kept on purpose (D-006 go-hard humor, approved 2026-12-11)';
type Named = { id: string; name: string; source: string; reviewFlags: string[]; direction: string };
const applied = new Set<string>();
for (const rows of Object.values({
  departments, weaponFamilies, abilities, personalities, statuses, reactions, weapons, outfits, accessories,
  mythics, traits, signatures, uniques, masteryPaths, masteryUpgrades, assets, policies, healthPlans,
  managementSpecs, managementBranches, skills, deptSynergies, pairSynergies, familySynergies, environments,
  enemies, elites, bosses, events, difficultyTiers, researchDepts,
}) as Named[][]) {
  for (const r of rows) {
    const to = RENAMES[r.id];
    if (to) {
      r.source = `${r.source}; renamed from "${r.name}" (D-019)`;
      r.name = to;
      r.reviewFlags = [];
      applied.add(r.id);
    } else if (r.reviewFlags.some((f) => f.includes('keep per humor direction'))) {
      r.reviewFlags = [KEPT_ON_PURPOSE];
    }
  }
}
const missing = Object.keys(RENAMES).filter((id) => !applied.has(id));
if (missing.length) throw new Error(`renames target unknown IDs: ${missing.join(', ')}`);
// Unique directions mention their signature's name; refresh after renames.
const sigName = new Map((signatures as Named[]).map((s) => [s.id, s.name]));
for (const u of uniques as Array<Named & { signature: string }>) {
  u.direction = `Fixed identity; signature ${sigName.get(u.signature)}`;
}

// ---------- stage marking: entries with authored mechanics become 'runnable' (art still pending) ----------
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const gearData = readJson('content/authored/gear.v1.json');
const combatW = readJson('content/authored/combat-weapons.v1.json');
const traitData = readJson('content/authored/traits.v1.json');
const uniqueData = readJson('content/authored/uniques.v1.json');
const masteryData = readJson('content/authored/mastery.v1.json');
const profiled = new Set((combatW.weapons as Array<{ id: string }>).map((w) => w.id));
const markRunnable = (rows: Array<{ id: string; stage: string }>, has: (id: string) => boolean) => {
  for (const r of rows) if (has(r.id)) r.stage = 'runnable';
};
for (const m of mythics as Array<{ id: string; slot: string; family: string | null }>) {
  if (m.slot === 'weapon') m.family = gearData.mythicWeaponFamily[m.id] ? `FAM-${gearData.mythicWeaponFamily[m.id]}` : null;
}
markRunnable(weapons as never, (id) => profiled.has(id) && !!gearData.weapons[id]);
markRunnable(outfits as never, (id) => !!gearData.outfits[id]);
markRunnable(accessories as never, (id) => !!gearData.accessories[id]);
markRunnable(mythics as never, (id) => !!gearData.mythics[id]);
markRunnable(traits as never, (id) => !!traitData.traits[id]);
markRunnable(signatures as never, (id) => !!uniqueData.signatures[id]);
markRunnable(uniques as never, (id) => !!uniqueData.uniques[id]);
markRunnable(masteryUpgrades as never, (id) => !!masteryData.upgrades[id]);
markRunnable(abilities as never, () => true); // 24 declarative definitions in src/sim/combat/abilities.ts
markRunnable(statuses as never, () => true);
markRunnable(reactions as never, () => true);
markRunnable(weaponFamilies as never, () => true);
markRunnable(deptSynergies as never, () => true);
markRunnable(familySynergies as never, () => true);
const eventData = readJson('content/authored/events.v1.json');
markRunnable(events as never, (id) => !!eventData.events[id]);
const bossDataM5 = readJson('content/authored/bosses.v1.json');
const eliteDataM5 = readJson('content/authored/elites.v1.json');
markRunnable(bosses as never, (id) => !!bossDataM5.bosses[id]);
markRunnable(elites as never, (id) => !!eliteDataM5.elites[id]); // M4 starter set; the rest stay seed until M5
markRunnable(pairSynergies as never, () => true);
markRunnable(personalities as never, () => true);
markRunnable(departments as never, () => true);
markRunnable(masteryPaths as never, () => true);
const corporateData = readJson('content/authored/corporate.v1.json');
const progressionCfg = readJson('content/config/progression.v1.json');
markRunnable(assets as never, (id) => !!corporateData.assets[id]);
markRunnable(policies as never, (id) => !!corporateData.policies[id]);
markRunnable(skills as never, (id) => !!corporateData.skills[id]);
markRunnable(managementSpecs as never, (id) => !!corporateData.passives[id]);
markRunnable(managementBranches as never, () => true);
markRunnable(healthPlans as never, (id) => !!progressionCfg.recovery.plans[id]);
// Trait conflicts: full authored matrix replaces the 8-pair seed minimum.
const nameToId = new Map((traits as Array<{ id: string; name: string }>).map((t) => [t.name, t.id]));
const full = new Map<string, Set<string>>();
for (const [a, b] of traitData.conflictPairs as Array<[string, string]>) {
  const ia = nameToId.get(a);
  const ib = nameToId.get(b);
  if (!ia || !ib) throw new Error(`conflict pair references unknown trait: ${a} / ${b}`);
  full.set(ia, (full.get(ia) ?? new Set()).add(ib));
  full.set(ib, (full.get(ib) ?? new Set()).add(ia));
}
for (const t of traits as Array<{ id: string; conflicts: string[] }>) t.conflicts = [...(full.get(t.id) ?? [])].sort();

mkdirSync(OUT, { recursive: true });
for (const [name, rows] of Object.entries(catalogs)) {
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(rows, null, 2) + '\n');
}
console.log(
  Object.entries(catalogs)
    .map(([n, r]) => `${n.padEnd(20)} ${String(r.length).padStart(4)}`)
    .join('\n'),
);
