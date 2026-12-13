/**
 * Run state machine (RUN-001…, TECH-003 floor loop, QA RUN-01..03).
 *
 *   elevator ──enterFloor──▶ (incident?) ──▶ encounter | event | shop | agency | maintenance | policyVendor
 *   encounter ──fight──▶ report ──continueRun──▶ [optional elite offer] ──▶ boss? payday → act clear : next floor
 *   any mandatory shortfall ──▶ emergency (restricted) ──▶ resumes the phase it interrupted
 *   defeat / bankruptcy / default / staff lost ──▶ game over;  floor 50 boss win ──▶ victory
 *
 * Every transition is a pure function RunState → RunState. Battles are simulated here
 * (presentation replays the same BattleSetup); the committed result is keyed by the
 * encounter so rewards, XP and discipline can never be applied twice.
 */
import { BP } from '../core/fixed';
import { Rng, hashString, withStream } from '../core/rng';
import { simulate } from '../combat/battle';
import type { BattleResult, BattleSetup, Modifier, StatKey, UnitSpec } from '../combat/types';
import { GEAR } from '../company/content';
import { buildPlayerSide, type Company } from '../company/company';
import { companyMeta } from '../company/corporate';
import type { Employee } from '../company/employee';
import {
  commitFloor, completeFloor, emergencySell, inEmergency, payMandatory, payday, postBattleReward, resolveEmergency, treatmentLiability,
} from '../company/finance';
import { addGear, duplicateCompensation } from '../company/gear';
import { isAvailable } from '../company/availability';
import { afterVictory, hire, generateCandidate } from '../company/recruit';
import { grantAsset, grantPolicy, openAgency, openPolicyVendor, openShop, rarityWeights } from '../company/shop';
import { post } from '../economy/ledger';
import { BOSSES, RUN, buildEnemy, type EnemyKind } from './enemies';
import { applyEffects, incidentChanceBp, pickEvent, resolveEventChoice, rollIncident, type Delayed, type TempBuff } from './events';
import { generateAct, type ActPlan, type FloorPlan } from './generator';
import { noRules, type RunRules } from '../meta/rules';
import { META } from '../meta/catalog';

export const RUN_SAVE_VERSION = 1;
export const STANDARD_FLOORS = 50;

export type Phase =
  | 'elevator' // between floors: management allowed, next floor previewed with incident risk
  | 'incident' // incident report (acknowledge)
  | 'encounter' // pre-battle: formation/preview, then fight
  | 'report' // post-battle report
  | 'rewards' // elite/boss reward choice
  | 'event'
  | 'eventResult'
  | 'shop'
  | 'agency'
  | 'maintenance'
  | 'policyVendor'
  | 'eliteOffer'
  | 'payday'
  | 'emergency'
  | 'gameOver'
  | 'victory';

export interface PendingBattle { key: string; floor: number; kind: EnemyKind; archetypeId: string; bossId: string | null; seed: number; optional: boolean; repeat?: number; comboBossId?: string | null }
export interface RewardChoice { awardId: string; kind: 'gear' | 'asset' | 'policy' | 'cash'; id: string | null; amount?: number }
export interface LogEntry { floor: number; text: string }

export interface RunState {
  version: number;
  seed: number;
  difficulty: number;
  company: Company;
  phase: Phase;
  resumePhase: Phase | null; // where an emergency returns to
  plan: ActPlan | null;
  seenBosses: string[];
  usedMajorEvents: string[];
  battle: PendingBattle | null;
  lastResult: BattleResult | null;
  lastBattleKind: EnemyKind | null;
  rewardChoices: RewardChoice[];
  eventId: string | null;
  eventOutcome: { text: string; log: string[] } | null;
  eventCandidate: Employee | null;
  incidentText: string | null;
  eliteOfferArchetype: string | null;
  eliteOfferResolved: string[]; // floors whose optional elite was accepted/declined
  buffs: TempBuff[];
  delayed: Delayed[];
  completedEncounters: string[];
  claimedAwards: string[];
  log: LogEntry[];
  stats: { battlesWon: number; elitesWon: number; bossesWon: number; incidents: number; events: number; peakStaff?: number; startStaff?: number };
  outcome: null | { result: 'victory' | 'defeat'; reason: string; floor: number };
  /** M7: stable run identity for idempotent profile awards; difficulty/challenge rules; endless state. */
  runId?: string;
  rules?: RunRules;
  endless?: boolean;
  standardVictory?: boolean;
}

function floorPlan(run: RunState): FloorPlan | null {
  const f = run.company.floor;
  return run.plan?.floors.find((x) => x.floor === f) ?? null;
}
const addLog = (run: RunState, text: string): RunState => ({ ...run, log: [...run.log, { floor: run.company.floor, text }].slice(-200) });

export function newRun(company: Company, seed: number, difficulty = 1, opts: { rules?: RunRules; runId?: string } = {}): RunState {
  return {
    runId: opts.runId ?? `run-${seed}`,
    rules: opts.rules ?? noRules(),
    endless: false,
    standardVictory: false,
    version: RUN_SAVE_VERSION, seed, difficulty, company: { ...company, floor: 0, act: 1 }, phase: 'elevator', resumePhase: null, plan: null,
    seenBosses: [], usedMajorEvents: [], battle: null, lastResult: null, lastBattleKind: null, rewardChoices: [], eventId: null, eventOutcome: null,
    eventCandidate: null, incidentText: null, eliteOfferArchetype: null, eliteOfferResolved: [], buffs: [], delayed: [], completedEncounters: [],
    claimedAwards: [], log: [], stats: { battlesWon: 0, elitesWon: 0, bossesWon: 0, incidents: 0, events: 0, peakStaff: company.employees.length, startStaff: company.employees.length }, outcome: null,
  };
}

/** The floor the elevator will go to next, with its act plan (generated lazily, deterministically). */
export function nextFloorPreview(run: RunState): { floor: number; plan: FloorPlan | null; incidentRiskBp: number; bossName: string | null; bossId: string | null; environment: string | null } {
  const floor = run.company.floor + 1;
  const withPlan = ensurePlan(run, floor);
  const p = withPlan.plan?.floors.find((x) => x.floor === floor) ?? null;
  const boss = BOSSES.find((b) => b.id === withPlan.plan?.bossId);
  return { floor, plan: p, incidentRiskBp: incidentChanceBp(run.company), bossName: boss?.name ?? null, bossId: boss?.id ?? null, environment: withPlan.plan?.environment ?? null };
}

function ensurePlan(run: RunState, floor: number): RunState {
  const act = Math.ceil(floor / 5);
  if (run.plan?.act === act) return run;
  const r = withStream(run.company.rng, 'encounters', (rng) => generateAct(rng, act, run.seenBosses, run.rules?.enemy.eliteChanceBp ?? 0));
  return { ...run, plan: r.value, seenBosses: [...run.seenBosses, r.value.bossId], company: { ...run.company, rng: r.bank } };
}

function terminal(run: RunState, reason: string): RunState {
  return addLog({ ...run, phase: 'gameOver', outcome: { result: 'defeat', reason, floor: run.company.floor } }, `Run over: ${reason}`);
}

/**
 * Corporate Expansion (META-003): after a recorded standard victory, keep the whole company
 * and continue from floor 51. Caps don't change; there is no endpoint.
 */
export function continueEndless(run: RunState): RunState {
  if (run.phase !== 'victory' || !run.standardVictory) throw new Error('endless requires a standard victory');
  return addLog({ ...run, endless: true, outcome: null, phase: 'elevator' }, 'Corporate Expansion: the tower keeps going.');
}

/** After any company mutation: detect terminal states and restricted emergencies. */
function settle(run0: RunState, next: Phase): RunState {
  let run = run0;
  const c = run.company;
  if (c.terminal) return terminal(run, c.terminal.reason);
  if (!c.employees.length) return terminal({ ...run, company: { ...c, terminal: { reason: 'all_employees_removed' } } }, 'all_employees_removed');
  const peak = Math.max(run.stats.peakStaff ?? 0, c.employees.length);
  if (peak !== run.stats.peakStaff) run = { ...run, stats: { ...run.stats, peakStaff: peak } };
  if (inEmergency(c)) return { ...run, phase: 'emergency', resumePhase: next };
  return { ...run, phase: next };
}

// ---------------------------------------------------------------- floor entry

export function enterFloor(run0: RunState): RunState {
  if (run0.phase !== 'elevator') throw new Error(`enterFloor from ${run0.phase}`);
  const floor = run0.company.floor + 1;
  let run = ensurePlan(run0, floor);
  const act = Math.ceil(floor / 5);
  let c: Company = { ...run.company, floor, act };
  c = commitFloor(c, floor); // payroll accrual snapshot (idempotent)
  run = { ...run, company: c, battle: null, lastResult: null, rewardChoices: [], eventId: null, eventOutcome: null, eventCandidate: null, incidentText: null };
  // Delayed consequences due now (targets re-validated inside applyEffects).
  const due = run.delayed.filter((d) => d.dueFloor <= floor);
  if (due.length) {
    for (const d of due) {
      let side!: ReturnType<typeof applyEffects>['side'];
      const r = withStream(run.company.rng, 'events', (rng) => {
        const out = applyEffects(run.company, d.effects, rng, d.source);
        side = out.side;
        return out.company;
      });
      run = addLog({ ...run, company: { ...r.value, rng: { ...r.value.rng, events: r.bank.events } }, buffs: [...run.buffs, ...side.buffs] }, `${d.text}. ${side.log.join(' ')}`.trim());
    }
    run = { ...run, delayed: run.delayed.filter((d) => d.dueFloor > floor) };
  }
  // Rare incident (D-059), disclosed in the elevator before committing.
  const inc = rollIncident(run.company);
  run = { ...run, company: inc.company };
  if (inc.incident) {
    run = addLog({ ...run, incidentText: inc.incident.text, stats: { ...run.stats, incidents: run.stats.incidents + 1 } }, inc.incident.text);
    return settle(run, 'incident');
  }
  const next = floorPhase(run);
  return settle(next, next.phase);
}

/** Set up the current floor's primary activity. */
function floorPhase(run: RunState): RunState {
  const p = floorPlan(run)!;
  const c = run.company;
  switch (p.type) {
    case 'combat':
    case 'elite':
    case 'boss': {
      const kind: EnemyKind = p.type === 'combat' ? 'standard' : p.type;
      const battle = pendingBattle(run, p.floor, kind, p.archetypeId!, kind === 'boss' ? run.plan!.bossId : null, false);
      return { ...run, phase: 'encounter', battle: kind === 'boss' ? { ...battle, repeat: run.plan!.repeat, comboBossId: run.plan!.comboBossId ?? null } : battle };
    }
    case 'shop':
      return { ...run, phase: 'shop', company: openShop(c, `shop:F${p.floor}`) };
    case 'policyVendor':
      return { ...run, phase: 'policyVendor', company: openPolicyVendor(c, `policy:F${p.floor}`) };
    case 'agency':
      return { ...run, phase: 'agency', company: openAgency(c, `agency:F${p.floor}`) };
    case 'maintenance':
      return { ...run, phase: 'maintenance' };
    case 'event': {
      const r = withStream(c.rng, 'events', (rng) => pickEvent(rng, run.plan!.environment, run.usedMajorEvents));
      if (!r.value) return { ...run, company: { ...c, rng: r.bank }, phase: 'shop' };
      return { ...run, company: { ...c, rng: r.bank }, phase: 'event', eventId: r.value, usedMajorEvents: [...run.usedMajorEvents, r.value], stats: { ...run.stats, events: run.stats.events + 1 } };
    }
  }
}

export function acknowledgeIncident(run: RunState): RunState {
  if (run.phase !== 'incident') throw new Error('no incident');
  const next = floorPhase({ ...run, incidentText: null });
  return settle(next, next.phase);
}

function pendingBattle(run: RunState, floor: number, kind: EnemyKind, archetypeId: string, bossId: string | null, optional: boolean): PendingBattle {
  const key = `enc:F${floor}${optional ? ':elite' : ''}`;
  return { key, floor, kind, archetypeId, bossId, optional, seed: hashString(`${run.seed}|${key}|${archetypeId}`) };
}

// ---------------------------------------------------------------- combat

const BUFF_STATS: ReadonlySet<string> = new Set(['attackSpeedBp', 'damageBp', 'cooldownBp', 'damageTakenBp', 'critChanceBp', 'healingBp']);

export function enemyFor(run: RunState, b: PendingBattle): UnitSpec[] {
  return buildEnemy({ seed: b.seed, act: Math.ceil(b.floor / 5), archetypeId: b.archetypeId, kind: b.kind, bossId: b.bossId ?? undefined, difficulty: run.difficulty, prefix: b.kind === 'boss' ? 'B' : 'E', floorInAct: ((b.floor - 1) % 5) + 1, repeat: b.repeat ?? 0, rules: run.rules?.enemy, comboBossId: b.kind === 'boss' ? (b.comboBossId ?? null) : null });
}

/** Battle setup for the pending encounter. The UI replays exactly this; the sim commits it. */
export function battleSetup(run: RunState): BattleSetup {
  const b = run.battle;
  if (!b) throw new Error('no pending battle');
  const side = buildPlayerSide(run.company);
  const mods: Modifier[] = run.buffs
    .filter((x) => BUFF_STATS.has(x.stat))
    .map((x) => ({ stat: x.stat as StatKey, op: 'flat' as const, value: x.value, layer: 'temporary' as const, source: x.source }));
  return {
    seed: b.seed,
    label: b.key,
    player: side.player.map((u) => ({ ...u, modifiers: [...u.modifiers, ...mods] })),
    enemy: enemyFor(run, b),
    playerCash: side.playerCash,
    playerSharedKoPrevention: side.playerSharedKoPrevention,
    playerSharedReviveBp: side.playerSharedReviveBp,
  };
}

/**
 * Commit the pending battle. The outcome is always computed here from the setup; if the
 * presentation passes its own replay result, it must match (QA DET: playback modes agree).
 */
export function fight(run0: RunState, replayed?: BattleResult): RunState {
  if (run0.phase !== 'encounter' || !run0.battle) throw new Error(`fight from ${run0.phase}`);
  const b = run0.battle;
  if (run0.completedEncounters.includes(b.key)) return run0; // idempotent
  const result = simulate(battleSetup(run0));
  if (replayed && replayed.traceHash !== result.traceHash) throw new Error('presentation replay diverged from simulation');
  let run: RunState = { ...run0, lastResult: result, lastBattleKind: b.kind, completedEncounters: [...run0.completedEncounters, b.key] };
  run = { ...run, buffs: run.buffs.map((x) => ({ ...x, battles: x.battles - 1 })).filter((x) => x.battles > 0) };
  if (result.outcome !== 'victory') {
    const reason = b.kind === 'boss' ? 'boss_defeat' : b.kind === 'elite' ? 'elite_defeat' : 'combat_defeat';
    return terminal({ ...run, company: { ...run.company, terminal: { reason: 'combat_defeat' } } }, reason);
  }
  let c = postBattleReward(run.company, b.key, b.kind, result);
  const after = afterVictory(c, result, b.kind);
  c = after.company;
  for (const id of after.fired) run = addLog(run, `${run0.company.employees.find((e) => e.id === id)?.name ?? id} was fired (fourth strike).`);
  if (!after.terminal && after.treatmentCost > 0) c = payMandatory(c, 'treatment', treatmentLiability(c, after.treatmentCost), `treat:${b.key}`).company;
  const stats = { ...run.stats, battlesWon: run.stats.battlesWon + 1, elitesWon: run.stats.elitesWon + (b.kind === 'elite' ? 1 : 0), bossesWon: run.stats.bossesWon + (b.kind === 'boss' ? 1 : 0) };
  run = { ...run, company: c, stats };
  // Rewards.
  if (b.kind === 'standard') {
    const drop = withStream(run.company.rng, 'equipment', (rng) => (rng.chanceBp(RUN.rewards.standardGearDropBp) ? randomGear(rng, run.company) : null));
    run = { ...run, company: { ...run.company, rng: drop.bank } };
    if (drop.value) run = grantGear(run, drop.value, `${b.key}:drop`);
    run = { ...run, rewardChoices: [] };
  } else {
    run = { ...run, rewardChoices: rollRewardChoices(run, b) };
  }
  return settle(run, 'report');
}

function randomGear(rng: Rng, c: Company): string | null {
  const w = rarityWeights(c);
  const rarity = rng.weighted(Object.keys(w).sort() as Array<keyof typeof w>, (r) => w[r])!;
  const pool = [...GEAR.values()].filter((g) => g.rarity === rarity && isAvailable(c, g.id)).map((g) => g.id).sort();
  return pool.length ? rng.pick(pool) : null;
}

function grantGear(run: RunState, defId: string, awardId: string): RunState {
  const a = addGear(run.company, defId, awardId, null);
  if (a.ok) return addLog({ ...run, company: a.company }, `Found ${GEAR.get(defId)!.name}.`);
  const comp = duplicateCompensation(defId);
  const p = post(run.company.ledger, { txKey: `${awardId}:dup`, kind: 'duplicate_compensation', amount: comp, floor: run.company.floor });
  return p.ok ? addLog({ ...run, company: { ...run.company, ledger: p.ledger } }, `Duplicate ${GEAR.get(defId)!.name} converted to $${(comp / 100).toFixed(2)}.`) : run;
}

function rollRewardChoices(run: RunState, b: PendingBattle): RewardChoice[] {
  const r = withStream(run.company.rng, 'equipment', (rng) => {
    const owned = new Set(run.company.gear.map((g) => g.defId));
    const choices: RewardChoice[] = [];
    const minRarity = b.kind === 'boss' ? ['legendary', 'rare'] : ['rare', 'uncommon'];
    const gearPool = [...GEAR.values()].filter((g) => minRarity.includes(g.rarity) && !owned.has(g.id) && isAvailable(run.company, g.id)).map((g) => g.id).sort();
    if (gearPool.length) choices.push({ awardId: `${b.key}:r0`, kind: 'gear', id: rng.pick(gearPool) });
    choices.push({ awardId: `${b.key}:r1`, kind: 'asset', id: null });
    choices.push({ awardId: `${b.key}:r2`, kind: 'policy', id: null });
    if (b.kind === 'boss') {
      const boss = BOSSES.find((x) => x.id === b.bossId);
      if (boss && GEAR.has(boss.mythic) && !owned.has(boss.mythic) && rng.chanceBp(RUN.rewards.mythicDropBp)) {
        choices.unshift({ awardId: `${b.key}:mythic`, kind: 'gear', id: boss.mythic });
      }
    }
    return choices;
  });
  return r.value;
}

/** Claim one elite/boss reward. Award IDs are unique, so a reward can't be claimed twice. */
export function claimReward(run0: RunState, awardId: string): RunState {
  if (run0.phase !== 'rewards') throw new Error('no rewards pending');
  const choice = run0.rewardChoices.find((x) => x.awardId === awardId);
  if (!choice || run0.claimedAwards.includes(awardId)) return run0;
  let run: RunState = { ...run0, claimedAwards: [...run0.claimedAwards, ...run0.rewardChoices.map((x) => x.awardId)], rewardChoices: [] };
  if (choice.kind === 'gear' && choice.id) run = grantGear(run, choice.id, awardId);
  if (choice.kind === 'asset') {
    const g = grantAsset(run.company, '');
    run = addLog({ ...run, company: g.company }, g.granted ? `Acquired asset ${g.granted}.` : 'Asset converted to cash.');
  }
  if (choice.kind === 'policy') {
    const g = grantPolicy(run.company, '');
    run = addLog({ ...run, company: g.company }, g.granted ? `Adopted policy ${g.granted}.` : 'Policy converted to cash.');
  }
  return afterEncounter(run);
}

/** Continue from the battle report. */
export function continueFromReport(run: RunState): RunState {
  if (run.phase !== 'report') throw new Error('not on report');
  if (run.rewardChoices.length) return { ...run, phase: 'rewards' };
  return afterEncounter(run);
}

/** Leave the current floor activity (shop/agency/event result/maintenance/policy vendor). */
export function leaveActivity(run: RunState): RunState {
  const allowed: Phase[] = ['shop', 'agency', 'maintenance', 'policyVendor', 'eventResult'];
  if (!allowed.includes(run.phase)) throw new Error(`leave from ${run.phase}`);
  return afterEncounter({ ...run, company: { ...run.company, shop: null, agency: null }, eventCandidate: null });
}

/** After the floor's primary activity: optional elite → boss payday → next floor. */
function afterEncounter(run: RunState): RunState {
  const p = floorPlan(run)!;
  const floorKey = String(p.floor);
  const optionalDone = run.battle?.optional === true;
  if (p.optionalElite && !optionalDone && !run.eliteOfferResolved.includes(floorKey)) {
    return settle({ ...run, eliteOfferArchetype: p.optionalElite }, 'eliteOffer');
  }
  if (p.type === 'boss') return settle(run, 'payday');
  return finishFloor(run);
}

/** The exact battle an elite offer leads to (previewed before accepting; same seed). */
export function eliteOfferBattle(run: RunState): PendingBattle | null {
  return run.eliteOfferArchetype ? pendingBattle(run, run.company.floor, 'elite', run.eliteOfferArchetype, null, true) : null;
}

export function answerEliteOffer(run: RunState, accept: boolean): RunState {
  if (run.phase !== 'eliteOffer' || !run.eliteOfferArchetype) throw new Error('no elite offer');
  const floor = run.company.floor;
  const next = { ...run, eliteOfferResolved: [...run.eliteOfferResolved, String(floor)], eliteOfferArchetype: null };
  if (!accept) return finishFloor(addLog(next, 'Declined the elite challenge.'));
  return { ...next, phase: 'encounter', battle: eliteOfferBattle(run) };
}

/** Payday after the boss: settles exactly once, then the act is clear. */
export function settlePayday(run0: RunState): RunState {
  if (run0.phase !== 'payday') throw new Error('not payday');
  const r = payday(run0.company, run0.company.floor);
  let run = addLog({ ...run0, company: r.company }, r.paid ? `Payday: $${(r.paid / 100).toFixed(2)} paid.` : 'Payday could not be covered.');
  if (r.terminal) return terminal(run, r.company.terminal?.reason ?? 'loan_default');
  if (r.company.terminal) return terminal(run, r.company.terminal.reason);
  if (inEmergency(run.company)) return { ...run, phase: 'emergency', resumePhase: 'payday' };
  return finishFloor(run);
}

function finishFloor(run0: RunState): RunState {
  const floor = run0.company.floor;
  const isBoss = floorPlan(run0)?.type === 'boss';
  let run: RunState = { ...run0, company: completeFloor(run0.company, floor, isBoss), battle: null };
  // Endless boss combinations award the extra boss's MP too (OPEN-04 default: 2 per boss).
  if (isBoss && run.plan?.comboBossId) run = { ...run, company: { ...run.company, mp: { ...run.company.mp, earned: run.company.mp.earned + META.endless.mpPerExtraBoss } } };
  if (floor >= STANDARD_FLOORS && isBoss && !run.endless) {
    return addLog({ ...run, phase: 'victory', standardVictory: true, outcome: { result: 'victory', reason: 'board_defeated', floor } }, 'The Board of Directors has been overruled. You won!');
  }
  return settle(run, 'elevator');
}

// ---------------------------------------------------------------- events

export function chooseEvent(run0: RunState, choiceId: string): RunState {
  if (run0.phase !== 'event' || !run0.eventId) throw new Error('no event');
  const r = resolveEventChoice(run0.company, run0.eventId, choiceId);
  if (!r.ok) return run0;
  const side = r.side!;
  let run: RunState = { ...run0, company: r.company, buffs: [...run0.buffs, ...side.buffs], delayed: [...run0.delayed, ...side.delayed], eventOutcome: { text: r.outcome!.text, log: side.log } };
  if (side.candidateDeveloped !== null) {
    const g = generateCandidate(run.company, side.candidateUnique ? { uniqueId: side.candidateUnique } : {});
    run = { ...run, company: g.company, eventCandidate: g.candidate };
  }
  if (side.eliteOffer && run.plan) {
    const floor = run.company.floor;
    const pool = run.plan.floors.map((f) => f.archetypeId).filter(Boolean) as string[];
    const arch = pool[floor % pool.length]!;
    run = {
      ...run,
      plan: { ...run.plan, floors: run.plan.floors.map((f) => (f.floor === floor ? { ...f, optionalElite: arch } : f)) },
      eliteOfferResolved: run.eliteOfferResolved.filter((x) => x !== String(floor)),
      eventOutcome: { ...run.eventOutcome!, log: [...side.log, 'Elite challenge available after this floor.'] },
    };
  }
  run = addLog(run, `${r.outcome!.text}${side.log.length ? ' ' + side.log.join(' ') : ''}`);
  return settle(run, 'eventResult');
}

/** Hire the candidate an event offered (normal hiring rules and costs). */
export function hireEventCandidate(run: RunState): RunState {
  if (run.phase !== 'eventResult' || !run.eventCandidate) return run;
  const h = hire(run.company, run.eventCandidate);
  if (!h.ok) return run;
  return settle(addLog({ ...run, company: h.company, eventCandidate: null }, `Hired ${run.eventCandidate.name}.`), 'eventResult');
}

// ---------------------------------------------------------------- emergency

export function emergencySellItem(run: RunState, instanceId: string): RunState {
  if (run.phase !== 'emergency') throw new Error('not in emergency');
  const r = emergencySell(run.company, instanceId);
  if (!r.ok) return run;
  return tryResolveEmergency({ ...run, company: r.company });
}

export function tryResolveEmergency(run: RunState, giveUp = false): RunState {
  if (run.phase !== 'emergency') throw new Error('not in emergency');
  const r = resolveEmergency(run.company, { giveUp });
  run = { ...run, company: r.company };
  if (r.bankrupt) return terminal(run, 'bankrupt');
  if (!r.resolved) return run;
  const back = run.resumePhase ?? 'elevator';
  if (back === 'payday') return finishFloor({ ...run, resumePhase: null });
  return settle({ ...run, resumePhase: null }, back);
}

/** Generic wrapper for management actions in the elevator/shop/etc: apply a company op then re-check terminal/emergency. */
export function withCompany(run: RunState, op: (c: Company) => Company): RunState {
  const c = op(run.company);
  if (c === run.company) return run;
  return settle({ ...run, company: c }, run.phase);
}

export function companyXpBp(c: Company): number {
  return companyMeta(c, 'xpBp');
}

export { BP };
