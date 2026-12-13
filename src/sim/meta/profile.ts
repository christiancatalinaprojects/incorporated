/**
 * Offline profile (META-001…004). Pure functions: Profile → Profile.
 *  - Corporate Reputation is awarded from a run's progress as *deltas* against what that
 *    run (by runId) already paid out, so reloading, re-syncing or re-importing a save can
 *    never pay twice (idempotent per eligible event and run).
 *  - Research spends reputation on ordered nodes that unlock content batches (horizontal
 *    only — no permanent stat bonuses).
 *  - Achievements, alumni, records and tier unlocks update when a run is synced/finalized.
 */
import { hashString } from '../core/rng';
import { GEAR, UNIQUES } from '../company/content';
import type { RunState } from '../run/run';
import achievementData from '../../../content/authored/achievements.v1.json';
import { META, RESEARCH_NODES, type ResearchNode } from './catalog';
import { MAX_TIER } from './rules';

export const PROFILE_VERSION = 1;

export interface RunPayout { floors: number; elites: number; bosses: number; victory: boolean; endlessFloors: number; daily: boolean; finalized: boolean }
export interface RunRecord {
  runId: string; date: string; spec: string; tier: number; modifiers: string[]; daily: string | null;
  floor: number; victory: boolean; endlessFloor: number; reason: string; bosses: number; elites: number;
}
export interface AlumniEntry { uniqueId: string; name: string; timesRecruited: number; bestLevel: number; bestRank: string; bestFloor: number }
export interface Bests { bestFloor: number; wins: number; runs: number }

/** Playtest data (M8, D-095/D-097): notes written during runs and a compact log of every fight. Local only. */
export interface PlaytestNote { runId: string; date: string; floor: number; phase: string; tier: number; spec: string; text: string }
export interface FightLog { key: string; runId: string; floor: number; kind: string; outcome: string; reason: string; timeMs: number; staff: number; kos: number; cash: number; tier: number; spec: string }

export interface Profile {
  playtest?: { notes: PlaytestNote[]; fights: FightLog[] };
  version: number;
  reputation: { earned: number; spent: number };
  payouts: Record<string, RunPayout>;
  research: string[];
  unlocked: string[];
  achievements: string[];
  cosmetics: { owned: string[]; equipped: { color: string; nameplate: string; office: string } };
  alumni: Record<string, AlumniEntry>;
  totals: { runs: number; victories: number; bosses: number; elites: number; floors: number };
  tierUnlocked: number;
  records: {
    bestFloor: number;
    bestEndlessFloor: number;
    highestTierWon: number;
    byTier: Record<string, Bests>;
    modified: Bests;
    daily: Record<string, { bestFloor: number; victory: boolean; attempts: number }>;
    history: RunRecord[];
  };
}

export interface Achievement { id: string; name: string; text: string; when: Array<{ field: string; op: 'gte' | 'lte' | 'eq'; value: number | string }>; reputation: number; hidden: boolean; cosmetic?: string }
export const ACHIEVEMENTS = achievementData.achievements as Achievement[];

const R = META.reputation;
const RANKS = ['intern', 'associate', 'manager', 'director'];

export function newProfile(): Profile {
  const bests = (): Bests => ({ bestFloor: 0, wins: 0, runs: 0 });
  return {
    version: PROFILE_VERSION,
    reputation: { earned: 0, spent: 0 },
    payouts: {},
    research: [],
    unlocked: [],
    achievements: [],
    cosmetics: { owned: [...META.initialCosmetics], equipped: { color: 'COS-COLOR-01', nameplate: 'COS-PLATE-01', office: 'COS-OFFICE-01' } },
    alumni: {},
    totals: { runs: 0, victories: 0, bosses: 0, elites: 0, floors: 0 },
    tierUnlocked: 1,
    records: { bestFloor: 0, bestEndlessFloor: 0, highestTierWon: 0, byTier: {}, modified: bests(), daily: {}, history: [] },
  };
}

export const reputationAvailable = (p: Profile) => p.reputation.earned - p.reputation.spent;

// ---------------------------------------------------------------- run summary

export type RunSummary = Record<string, number | string>;

/** Facts about a run used for records and achievements (computed, never stored on the run). */
export function summarize(run: RunState, p?: Profile): RunSummary {
  const c = run.company;
  const terminal = run.phase === 'gameOver' || run.phase === 'victory';
  const cleared = run.phase === 'elevator' || run.phase === 'victory' ? c.floor : Math.max(0, c.floor - 1);
  const depts = new Set(c.employees.map((e) => e.department));
  const counts: Record<string, number> = {};
  for (const e of c.employees) counts[e.department] = (counts[e.department] ?? 0) + 1;
  const s: RunSummary = {
    floor: c.floor,
    cleared,
    victory: run.standardVictory ? 1 : 0,
    endlessFloor: run.endless ? c.floor : 0,
    tier: run.rules?.tier ?? 1,
    modifiers: run.rules?.modifiers.length ?? 0,
    daily: run.rules?.daily ? 1 : 0,
    spec: c.management,
    bossesWon: run.stats.bossesWon,
    elitesWon: run.stats.elitesWon,
    battlesWon: run.stats.battlesWon,
    incidents: run.stats.incidents,
    staffEnd: c.employees.length,
    peakStaff: Math.max(run.stats.peakStaff ?? 0, c.employees.length),
    hires: Math.max(0, c.employees.length + c.alumni.length - (run.stats.startStaff ?? c.employees.length)),
    uniquesRecruited: c.uniquesConsumed.length,
    fired: c.alumni.filter((a) => a.status === 'fired').length,
    loans: c.debts.length,
    directors: c.employees.filter((e) => e.rank === 'director').length,
    masteryV: c.employees.filter((e) => e.mastery.rank >= 5).length,
    mythics: c.gear.filter((g) => GEAR.get(g.defId)?.rarity === 'mythic').length,
    departmentsEnd: depts.size,
    cash: Math.floor(c.ledger.balance / 100),
    skills: c.skills.length,
    policies: c.policies.length,
    assets: c.assets.length,
    maxedItems: c.gear.filter((g) => g.upgrade >= 3).length,
    terminal: terminal ? 1 : 0,
  };
  if (p) {
    s['profile.runs'] = p.totals.runs;
    s['profile.bosses'] = p.totals.bosses;
    s['profile.alumni'] = Object.keys(p.alumni).length;
    s['profile.research'] = p.research.length;
  }
  return s;
}

function holds(a: Achievement, s: RunSummary): boolean {
  return a.when.every((w) => {
    const v = s[w.field];
    if (v === undefined) return false;
    if (w.op === 'eq') return v === w.value;
    if (typeof v !== 'number' || typeof w.value !== 'number') return false;
    return w.op === 'gte' ? v >= w.value : v <= w.value;
  });
}

function grantAchievements(p: Profile, s: RunSummary): { profile: Profile; earned: string[] } {
  const earned: string[] = [];
  let next = p;
  for (const a of ACHIEVEMENTS) {
    if (next.achievements.includes(a.id) || !holds(a, s)) continue;
    earned.push(a.id);
    next = {
      ...next,
      achievements: [...next.achievements, a.id],
      reputation: { ...next.reputation, earned: next.reputation.earned + a.reputation },
      cosmetics: a.cosmetic && !next.cosmetics.owned.includes(a.cosmetic) ? { ...next.cosmetics, owned: [...next.cosmetics.owned, a.cosmetic] } : next.cosmetics,
    };
  }
  return { profile: next, earned };
}

// ---------------------------------------------------------------- syncing a run

export interface SyncResult { profile: Profile; reputation: number; achievements: string[]; tierUnlocked: number | null; finalized: boolean }

/**
 * Bring the profile up to date with a run. Safe to call after every transition: pays only
 * the difference against what this runId was already paid; finalizes records exactly once
 * when the run ends (an endless defeat after a recorded victory keeps the victory).
 */
export function syncRun(p0: Profile, run: RunState, date: string): SyncResult {
  const id = run.runId ?? `run-${run.seed}`;
  const prev: RunPayout = p0.payouts[id] ?? { floors: 0, elites: 0, bosses: 0, victory: false, endlessFloors: 0, daily: false, finalized: false };
  const s = summarize(run);
  const tierBp = 10000 + ((run.rules?.tier ?? 1) - 1) * R.tierBonusBpPerTier;
  const standardCleared = Math.min(50, s.cleared as number);
  const endlessCleared = Math.max(0, (s.cleared as number) - 50);
  const now: RunPayout = {
    floors: Math.max(prev.floors, standardCleared),
    elites: Math.max(prev.elites, run.stats.elitesWon),
    bosses: Math.max(prev.bosses, run.stats.bossesWon),
    victory: prev.victory || !!run.standardVictory,
    endlessFloors: Math.max(prev.endlessFloors, endlessCleared),
    daily: prev.daily || (!!run.rules?.daily && (run.phase === 'gameOver' || run.phase === 'victory')),
    finalized: prev.finalized,
  };
  const raw =
    (now.floors - prev.floors) * R.perFloor +
    (now.elites - prev.elites) * R.perElite +
    (now.bosses - prev.bosses) * R.perBoss +
    (now.victory && !prev.victory ? R.victory : 0) +
    (now.endlessFloors - prev.endlessFloors) * R.perEndlessFloor;
  let rep = Math.floor((raw * tierBp) / 10000) + (now.daily && !prev.daily ? R.dailyCompletion : 0);
  let p: Profile = { ...p0, payouts: { ...p0.payouts, [id]: now }, reputation: { ...p0.reputation, earned: p0.reputation.earned + rep } };

  // Tier unlock on a recorded standard victory (unmodified, non-daily runs only: normal progression isn't bypassed).
  let tierUnlocked: number | null = null;
  const rules = run.rules;
  if (now.victory && !prev.victory && rules && !rules.modified && !rules.daily) {
    const t = Math.min(MAX_TIER, rules.tier + 1);
    if (t > p.tierUnlocked) {
      p = { ...p, tierUnlocked: t };
      tierUnlocked = t;
    }
    p = { ...p, records: { ...p.records, highestTierWon: Math.max(p.records.highestTierWon, rules.tier) } };
  }

  // Finalize once when the run is over.
  const ended = run.phase === 'gameOver' || (run.phase === 'victory' && !run.endless);
  let finalized = false;
  if (ended && !prev.finalized && run.phase === 'gameOver') {
    p = finalize(p, run, id, date);
    p = { ...p, payouts: { ...p.payouts, [id]: { ...p.payouts[id]!, finalized: true } } };
    finalized = true;
  }
  // Victory screen (before choosing Retire or Expansion) also records the win once.
  if (run.phase === 'victory' && !prev.finalized && !run.endless) {
    p = finalize(p, run, id, date);
    p = { ...p, payouts: { ...p.payouts, [id]: { ...p.payouts[id]!, finalized: true } } };
    finalized = true;
  } else if (run.endless && run.phase === 'gameOver' && prev.finalized) {
    // Endless ended after the win was already recorded: update the endless record only.
    p = { ...p, records: { ...p.records, bestEndlessFloor: Math.max(p.records.bestEndlessFloor, run.company.floor) } };
    p = updateHistoryEndless(p, id, run.company.floor);
  }

  p = logFight(p, run, id);
  const ach = grantAchievements(p, summarize(run, p));
  rep += ach.profile.reputation.earned - p.reputation.earned;
  return { profile: ach.profile, reputation: rep, achievements: ach.earned, tierUnlocked, finalized };
}

function finalize(p0: Profile, run: RunState, id: string, date: string): Profile {
  const c = run.company;
  const rules = run.rules;
  const tierKey = String(rules?.tier ?? 1);
  const victory = !!run.standardVictory;
  const floor = c.floor;
  const record: RunRecord = {
    runId: id, date, spec: c.management, tier: rules?.tier ?? 1, modifiers: rules?.modifiers ?? [], daily: rules?.daily ?? null,
    floor, victory, endlessFloor: run.endless ? floor : 0, reason: run.outcome?.reason ?? '', bosses: run.stats.bossesWon, elites: run.stats.elitesWon,
  };
  const bump = (b: Bests | undefined): Bests => ({ bestFloor: Math.max(b?.bestFloor ?? 0, floor), wins: (b?.wins ?? 0) + (victory ? 1 : 0), runs: (b?.runs ?? 0) + 1 });
  const records = { ...p0.records, history: [record, ...p0.records.history].slice(0, 50) };
  if (rules?.daily) {
    const d = records.daily[rules.daily];
    records.daily = { ...records.daily, [rules.daily]: { bestFloor: Math.max(d?.bestFloor ?? 0, floor), victory: (d?.victory ?? false) || victory, attempts: (d?.attempts ?? 0) + 1 } };
  } else if (rules?.modified) {
    records.modified = bump(records.modified);
  } else {
    records.byTier = { ...records.byTier, [tierKey]: bump(records.byTier[tierKey]) };
    records.bestFloor = Math.max(records.bestFloor, floor);
  }
  if (run.endless) records.bestEndlessFloor = Math.max(records.bestEndlessFloor, floor);
  // Alumni: every unique recruited this run, with their best career result (META-001, EMP-003).
  const alumni = { ...p0.alumni };
  const people = [...c.employees.map((e) => ({ id: e.uniqueId, name: e.name, level: e.level, rank: e.rank })), ...c.alumni.map((a) => ({ id: a.uniqueId, name: a.name, level: a.level, rank: a.rank }))];
  for (const u of c.uniquesConsumed) {
    const who = people.find((x) => x.id === u);
    const prev = alumni[u];
    const rank = who?.rank ?? 'intern';
    alumni[u] = {
      uniqueId: u,
      name: who?.name ?? UNIQUES.get(u)?.name ?? u,
      timesRecruited: (prev?.timesRecruited ?? 0) + 1,
      bestLevel: Math.max(prev?.bestLevel ?? 0, who?.level ?? 1),
      bestRank: RANKS.indexOf(rank) > RANKS.indexOf(prev?.bestRank ?? 'intern') ? rank : (prev?.bestRank ?? rank),
      bestFloor: Math.max(prev?.bestFloor ?? 0, floor),
    };
  }
  return {
    ...p0,
    records,
    alumni,
    totals: {
      runs: p0.totals.runs + 1,
      victories: p0.totals.victories + (victory ? 1 : 0),
      bosses: p0.totals.bosses + run.stats.bossesWon,
      elites: p0.totals.elites + run.stats.elitesWon,
      floors: p0.totals.floors + floor,
    },
  };
}

function updateHistoryEndless(p: Profile, id: string, floor: number): Profile {
  return { ...p, records: { ...p.records, history: p.records.history.map((h) => (h.runId === id ? { ...h, endlessFloor: Math.max(h.endlessFloor, floor) } : h)) } };
}

// ---------------------------------------------------------------- research and cosmetics

export function nodeState(p: Profile, n: ResearchNode): 'done' | 'available' | 'locked' | 'gated' {
  if (p.research.includes(n.id)) return 'done';
  const prev = RESEARCH_NODES.find((x) => x.dept === n.dept && x.index === n.index - 1);
  if (prev && !p.research.includes(prev.id)) return 'locked';
  if (n.requiresAchievement && !p.achievements.includes(n.requiresAchievement)) return 'gated';
  return 'available';
}

export function buyResearch(p: Profile, nodeId: string): { ok: boolean; profile: Profile; reason?: string } {
  const n = RESEARCH_NODES.find((x) => x.id === nodeId);
  if (!n) return { ok: false, profile: p, reason: 'unknown_research' };
  const st = nodeState(p, n);
  if (st === 'done') return { ok: false, profile: p, reason: 'already_done' };
  if (st === 'locked') return { ok: false, profile: p, reason: 'previous_project_first' };
  if (st === 'gated') return { ok: false, profile: p, reason: 'achievement_required' };
  if (reputationAvailable(p) < n.cost) return { ok: false, profile: p, reason: 'not_enough_reputation' };
  const cosmetics = n.unlocks.filter((u) => u.startsWith('COS-'));
  const content = n.unlocks.filter((u) => !u.startsWith('COS-'));
  return {
    ok: true,
    profile: {
      ...p,
      research: [...p.research, n.id],
      unlocked: [...new Set([...p.unlocked, ...content])],
      reputation: { ...p.reputation, spent: p.reputation.spent + n.cost },
      cosmetics: { ...p.cosmetics, owned: [...new Set([...p.cosmetics.owned, ...cosmetics])] },
    },
  };
}

export function equipCosmetic(p: Profile, id: string): Profile {
  const def = (META.cosmetics as Array<{ id: string; type: 'color' | 'nameplate' | 'office' }>).find((c) => c.id === id);
  if (!def || !p.cosmetics.owned.includes(id)) return p;
  return { ...p, cosmetics: { ...p.cosmetics, equipped: { ...p.cosmetics.equipped, [def.type]: id } } };
}

// ---------------------------------------------------------------- persistence

interface Envelope { format: 'incorporated-profile'; version: number; checksum: number; body: string }

export function serializeProfile(p: Profile): string {
  const body = JSON.stringify(p);
  const env: Envelope = { format: 'incorporated-profile', version: PROFILE_VERSION, checksum: hashString(body), body };
  return JSON.stringify(env);
}

export function deserializeProfile(text: string): { ok: true; profile: Profile } | { ok: false; errors: string[] } {
  let env: Envelope;
  try {
    env = JSON.parse(text) as Envelope;
  } catch {
    return { ok: false, errors: ['profile is not valid JSON'] };
  }
  if (env?.format !== 'incorporated-profile' || typeof env.body !== 'string') return { ok: false, errors: ['not an Incorporated profile'] };
  if (env.version > PROFILE_VERSION) return { ok: false, errors: [`unsupported profile version ${env.version}`] };
  if (hashString(env.body) !== env.checksum) return { ok: false, errors: ['checksum mismatch (profile is corrupted or was edited)'] };
  let p: Profile;
  try {
    p = JSON.parse(env.body) as Profile;
  } catch {
    return { ok: false, errors: ['profile body is not valid JSON'] };
  }
  const errors = validateProfile(p);
  return errors.length ? { ok: false, errors } : { ok: true, profile: p };
}

/** Structural and economic sanity: never trust an imported file to be consistent. */
export function validateProfile(p: Profile): string[] {
  const e: string[] = [];
  if (!p || typeof p !== 'object') return ['profile missing'];
  if (!Number.isInteger(p.reputation?.earned) || !Number.isInteger(p.reputation?.spent) || p.reputation.spent < 0 || p.reputation.spent > p.reputation.earned) e.push('reputation is inconsistent');
  const spent = (p.research ?? []).reduce((t, id) => t + (RESEARCH_NODES.find((n) => n.id === id)?.cost ?? NaN), 0);
  if (Number.isNaN(spent)) e.push('unknown research project');
  else if (spent !== p.reputation?.spent) e.push('research does not match reputation spent');
  const allowed = new Set(RESEARCH_NODES.filter((n) => p.research?.includes(n.id)).flatMap((n) => n.unlocks));
  if ((p.unlocked ?? []).some((u) => !allowed.has(u))) e.push('unlocked content without its research');
  if (!Number.isInteger(p.tierUnlocked) || p.tierUnlocked < 1 || p.tierUnlocked > MAX_TIER) e.push('bad difficulty tier');
  if ((p.achievements ?? []).some((a) => !ACHIEVEMENTS.some((x) => x.id === a))) e.push('unknown achievement');
  if (!p.records || !Array.isArray(p.records.history)) e.push('records missing');
  return e;
}

// ---------------------------------------------------------------- playtest log (M8)

const MAX_FIGHTS = 2000;
const MAX_NOTES = 500;

/** Record the run's latest committed fight once (keyed by run + encounter). */
function logFight(p: Profile, run: RunState, runId: string): Profile {
  const r = run.lastResult;
  const enc = run.completedEncounters[run.completedEncounters.length - 1];
  if (!r || !enc) return p;
  const key = `${runId}:${enc}`;
  const log = p.playtest ?? { notes: [], fights: [] };
  if (log.fights.some((f) => f.key === key)) return p;
  const mine = r.units.filter((u) => u.side === 'player');
  const entry: FightLog = {
    key, runId, floor: run.company.floor, kind: run.lastBattleKind ?? 'standard', outcome: r.outcome, reason: r.reason, timeMs: r.timeMs,
    staff: mine.length, kos: mine.filter((u) => u.knockedOut).length, cash: Math.floor(run.company.ledger.balance / 100), tier: run.rules?.tier ?? 1, spec: run.company.management,
  };
  return { ...p, playtest: { ...log, fights: [...log.fights, entry].slice(-MAX_FIGHTS) } };
}

export function addNote(p: Profile, run: RunState, text: string, date: string): Profile {
  const t = text.trim().slice(0, 500);
  if (!t) return p;
  const log = p.playtest ?? { notes: [], fights: [] };
  const note: PlaytestNote = { runId: run.runId ?? `run-${run.seed}`, date, floor: run.company.floor, phase: run.phase, tier: run.rules?.tier ?? 1, spec: run.company.management, text: t };
  return { ...p, playtest: { ...log, notes: [...log.notes, note].slice(-MAX_NOTES) } };
}
