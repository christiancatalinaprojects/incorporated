/**
 * Deterministic fixed-tick battle engine (TECH-004, COM-001..004, QA COM-01..14).
 *
 * Tick model (10 ms):
 *   1. Timers: statuses, DOTs, temporary buffs, knockback flight, delayed hits.
 *   2. Decide: every living unit (stable ID order) ticks abilities, picks a
 *      target, moves and, if ready, attacks. Decisions read start-of-tick state
 *      and only produce *intents*; nothing is applied yet.
 *   3. Projectiles advance; arrivals become intents.
 *   4. Resolve intents by phase, independent of roster order:
 *        support (barrier/buff/cleanse/interrupt) → damage (incl. intercept,
 *        mitigation, barrier) → KO check (prevention, explicit revival, on-kill)
 *        → reactive ally triggers → healing (living only) → statuses/reactions
 *        → knockback.
 *   5. Terminal check after the full tick: if no player unit stands, the player
 *      loses — even if the last enemy fell in the same tick (COM-02).
 *
 * Presentation reads `state()` and `drainEvents()`; it can never write.
 */
import { BP, applyBp, clamp, divRound, mitigationBp, scaledIntervalMs } from '../core/fixed';
import { Rng, hashString } from '../core/rng';
import combatConfig from '../../../content/config/combat.v1.json';
import { ABILITIES, type AbilityDef, type Action, type Selector } from './abilities';
import { computeStats } from './stats';
import { snapshotSynergies, type ActiveSynergy } from './synergy';
import { ALL_PROFILES, isRanged, weaponFor } from './weapons';
import {
  PROFICIENCY, RANK_ORDER,
  type BattleOutcome, type BattleResult, type BattleSetup, type EndReason, type Family, type Modifier,
  type OnHitStatus, type Row, type Side, type Stats, type StatusId, type UnitReport, type UnitSpec, type WeaponProfile,
} from './types';

const C = combatConfig;
const TICK = C.tickMs;
const M = 1000; // milli-units per arena unit
const MAX_INTENTS_PER_TICK = 4000; // effect budget fail-safe
const LANE_SPACING = 30; // arena units between team members' approach lanes

// ---------------------------------------------------------------- runtime types

interface StatusInst {
  stacks: number;
  remainingMs: number;
  magnitude: number;
  sourceKey: string;
  tickAccMs: number;
  copied: boolean;
}

interface AbilityRt {
  def: AbilityDef;
  cdMs: number;
  uses: number;
}

/** Bounds for boss/elite mechanics (D-068): reinforcements and delayed telegraphed effects. */
const MAX_SUMMONS_PER_BATTLE = 16;
const MAX_SCHEDULED = 64;

interface Scheduled {
  atMs: number;
  src: string;
  def: AbilityDef;
}

interface TempMod {
  mod: Modifier;
  untilMs: number;
}

export interface UnitState {
  key: string; // `${side}:${id}` — globally unique, ordering key
  id: string;
  name: string;
  side: Side;
  spec: UnitSpec;
  weapon: WeaponProfile;
  family: Family;
  proficient: boolean;
  row: Row;
  baseRaw: Partial<Stats>;
  snapMods: Modifier[];
  tempMods: TempMod[];
  stats: Stats;
  statsDirty: boolean;
  hp: number;
  alive: boolean;
  x: number; // milli
  y: number; // milli
  laneOffset: number;
  attackTimerMs: number;
  targetKey: string | null;
  retargetMs: number;
  wildcardMs: number;
  statuses: Partial<Record<StatusId, StatusInst>>;
  stunImmuneUntil: number;
  staggerUntil: number;
  airborne: { fromX: number; toX: number; startMs: number; endMs: number } | null;
  landingProtectUntil: number;
  abilities: AbilityRt[];
  dyn: import('./types').DynamicMod[];
  lowHpUsed: Set<string>;
  koPreventionCharges: number;
  reviveAvailable: { hpBp: number } | null;
  healReceivedBp: number;
  reactionCdUntil: Record<string, number>;
  lastAttackMs: number;
  /** Damage taken by attacker weapon family (Consultant adaptation). */
  damageByFamily: Partial<Record<Family, number>>;
  adapt: { family: Family; bp: number; untilMs: number } | null;
  healCuts: Array<{ bp: number; untilMs: number }>;
  report: UnitReport;
}

type Tags = { dot?: boolean; reaction?: boolean; intercepted?: boolean; ability?: boolean; family?: Family };

type Intent =
  | { k: 'damage'; seq: number; src: string; tgt: string; amount: number; crit: boolean; pen: number; tags: Tags;
      knockback?: number; staggerMs?: number; onHit?: OnHitStatus; selfBarrierBp?: number; cdRefundMs?: number }
  | { k: 'heal'; seq: number; src: string; tgt: string; amount: number }
  | { k: 'barrier'; seq: number; src: string; tgt: string; amount: number }
  | { k: 'status'; seq: number; src: string; tgt: string; status: StatusId; stacks: number; durationMs: number;
      magnitude: number; copied: boolean; fromReaction: boolean }
  | { k: 'buff'; seq: number; src: string; tgt: string; mod: Modifier; durationMs: number }
  | { k: 'cleanse'; seq: number; src: string; tgt: string; count: number }
  | { k: 'interrupt'; seq: number; src: string; tgt: string; delayMs: number };

interface Projectile {
  id: number;
  src: string;
  tgt: string;
  x: number;
  y: number;
  speed: number; // milli per ms
  intent: Extract<Intent, { k: 'damage' }>;
  splash: number; // milli radius, 0 = none
  family: Family;
}

interface DelayedHit {
  atMs: number;
  src: string;
  tgt: string;
  intent: Extract<Intent, { k: 'damage' }>;
  projectileSpeed?: number;
}

export type BattleEvent =
  | { t: number; type: 'attack'; src: string; tgt: string; behavior: string; family: Family }
  | { t: number; type: 'hit'; src: string; tgt: string; amount: number; crit: boolean; big: boolean }
  | { t: number; type: 'heal'; src: string; tgt: string; amount: number; big: boolean }
  | { t: number; type: 'barrier'; src: string; tgt: string; amount: number }
  | { t: number; type: 'ko'; unit: string; by: string | null }
  | { t: number; type: 'prevented_ko'; unit: string }
  | { t: number; type: 'revive'; unit: string }
  | { t: number; type: 'ability'; src: string; abilityId: string; name: string }
  | { t: number; type: 'status'; tgt: string; status: StatusId; stacks: number }
  | { t: number; type: 'reaction'; tgt: string; reaction: string }
  | { t: number; type: 'knockback'; tgt: string; toX: number }
  | { t: number; type: 'intercept'; guard: string; ally: string; amount: number }
  | { t: number; type: 'overtime'; level: number }
  | { t: number; type: 'announce'; src: string; text: string; style: 'phase' | 'telegraph' | 'arena' | 'boss' }
  | { t: number; type: 'summon'; unit: string; by: string }
  | { t: number; type: 'end'; outcome: BattleOutcome; reason: EndReason };

export interface BattleOptions {
  /** Keep every event for the result log (tests, battle report). */
  keepLog?: boolean;
}

// ---------------------------------------------------------------- helpers

const POSITIVE: StatusId[] = ['haste', 'barrier'];
const NEGATIVE: StatusId[] = ['burn', 'bleed', 'chill', 'shock', 'stun', 'poison', 'weakened', 'exposed'];
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};
const inRange = (a: { x: number; y: number }, b: { x: number; y: number }, rangeUnits: number) =>
  dist2(a, b) <= rangeUnits * M * (rangeUnits * M);

function emptyReport(spec: UnitSpec, side: Side, maxHp: number): UnitReport {
  return {
    id: spec.id, name: spec.name, side, department: spec.department, startHp: maxHp, endHp: maxHp, maxHp,
    knockedOut: false, koCount: 0, revived: false, damageDealt: 0, damageTaken: 0, healingDone: 0, prevented: 0,
    disruptionMs: 0, statusesApplied: 0, abilityUses: 0, kills: 0, contribution: 0,
  };
}

// ---------------------------------------------------------------- engine

export class Battle {
  readonly setup: BattleSetup;
  readonly units: UnitState[] = [];
  readonly byKey = new Map<string, UnitState>();
  readonly synergies: Record<Side, ActiveSynergy[]> = { player: [], enemy: [] };
  private readonly dynamic: Record<Side, { aggressiveExpansion: boolean; damageControl: boolean }>;
  private readonly rng: Rng;
  private readonly opts: BattleOptions;
  nowMs = 0;
  ticks = 0;
  done = false;
  outcome: BattleOutcome | null = null;
  reason: EndReason | null = null;
  projectiles: Projectile[] = [];
  private delayed: DelayedHit[] = [];
  private scheduled: Scheduled[] = [];
  private summons = 0;
  private spawnQueue: Array<{ unit: UnitState; by: string }> = [];
  private profiles!: Map<string, WeaponProfile>;
  /** Overtime schedule: boss fights use the later boss schedule (D-072); hard limit is always 120 s. */
  private ot: typeof C.overtime = C.overtime;
  private intents: Intent[] = [];
  private nextTickIntents: Intent[] = [];
  private seq = 0;
  private projSeq = 0;
  private overtimeLevel = 0;
  private sharedKoPrevention = 0;
  private sharedReviveBp = 0;
  private trace = 0x811c9dc5;
  private eventCount = 0;
  private pending: BattleEvent[] = [];
  readonly log: BattleEvent[] = [];
  readonly entitlements: BattleResult['entitlements'] = [];
  diagnostics: string[] = [];

  constructor(setup: BattleSetup, opts: BattleOptions = {}) {
    this.setup = setup;
    this.opts = opts;
    this.rng = Rng.fromSeed(setup.seed >>> 0, 'combat');
    this.sharedKoPrevention = Math.max(0, setup.playerSharedKoPrevention ?? 0);
    this.sharedReviveBp = Math.max(0, setup.playerSharedReviveBp ?? 0);
    const profiles = new Map([...ALL_PROFILES, ...(setup.extraWeapons ?? []).map((w) => [w.id, w] as const)]);
    const synP = snapshotSynergies(setup.player, profiles);
    const synE = snapshotSynergies(setup.enemy, profiles);
    this.synergies.player = synP.active;
    this.synergies.enemy = synE.active;
    this.dynamic = { player: synP.dynamic, enemy: synE.dynamic };

    this.profiles = profiles;
    if (setup.enemy.some((u) => u.tags?.includes('boss'))) this.ot = C.bossOvertime;
    const all = [
      ...setup.player.map((s) => this.buildUnit(s, 'player', synP)),
      ...setup.enemy.map((s) => this.buildUnit(s, 'enemy', synE)),
    ].sort((a, b) => cmp(a.key, b.key));
    for (const u of all) {
      if (this.byKey.has(u.key)) throw new Error(`duplicate unit id ${u.key}`);
      this.units.push(u);
      this.byKey.set(u.key, u);
    }
    if (!this.units.some((u) => u.side === 'player') || !this.units.some((u) => u.side === 'enemy')) {
      throw new Error('battle needs at least one unit per side');
    }
    this.applyBattleStart();
    this.placeFormation('player');
    this.placeFormation('enemy');
    this.runBattleStartEffects();
    // Desynchronize first swings deterministically (0–40% of interval).
    for (const u of this.units) {
      u.attackTimerMs = divRound(this.attackInterval(u) * this.rng.int(4001), BP);
    }
  }

  // ------------------------------------------------------------ setup helpers

  private buildUnit(spec: UnitSpec, side: Side, syn: { modsByUnit: Map<string, Modifier[]>; healReceivedBpByUnit: Map<string, number> } | null): UnitState {
    const profiles = this.profiles;
    const rawWeapon = spec.weaponId && profiles.has(spec.weaponId) ? profiles.get(spec.weaponId)! : weaponFor(spec.department, spec.weaponId);
    const upg = clamp(spec.weaponUpgrade ?? 0, 0, 3);
    const weapon = upg ? { ...rawWeapon, baseDamage: applyBp(rawWeapon.baseDamage, BP + upg * 1000) } : rawWeapon;
    const baseRaw: Partial<Stats> = { ...(C.departmentBase[spec.department] as Partial<Stats>), ...spec.base };
    const snapMods = [...spec.modifiers, ...(syn?.modsByUnit.get(spec.id) ?? [])];
    const { stats } = computeStats(baseRaw, snapMods);
    const rankIdx = RANK_ORDER.indexOf(spec.rank);
    const abilities = ABILITIES.filter((a) => a.department === spec.department && !!a.rank && RANK_ORDER.indexOf(a.rank) <= rankIdx)
      .concat(spec.triggered ?? [])
      .map((def) => ({ def, cdMs: def.trigger.type === 'periodic' ? def.trigger.initialMs : 0, uses: 0 }));
    return {
      key: `${side}:${spec.id}`, id: spec.id, name: spec.name, side, spec, weapon, family: weapon.family,
      proficient: PROFICIENCY[spec.department].includes(weapon.family),
      row: 'mid', baseRaw, snapMods, tempMods: [], stats, statsDirty: false, hp: stats.maxHp, alive: true,
      x: 0, y: 0, laneOffset: 0, attackTimerMs: 0, targetKey: null, retargetMs: 0, wildcardMs: 0,
      statuses: {}, stunImmuneUntil: 0, staggerUntil: 0, airborne: null, landingProtectUntil: 0, abilities,
      dyn: [...(spec.dynamicMods ?? [])], lowHpUsed: new Set(),
      koPreventionCharges: spec.koPreventionCharges ?? 0, reviveAvailable: spec.reviveOnce ?? null,
      healReceivedBp: (syn?.healReceivedBpByUnit.get(spec.id) ?? 0) + (spec.healReceivedBp ?? 0), reactionCdUntil: {}, lastAttackMs: -1,
      damageByFamily: {}, adapt: null, healCuts: [],
      report: emptyReport(spec, side, stats.maxHp),
    };
  }

  private applyBattleStart(): void {
    for (const u of this.units) {
      for (const a of u.abilities) {
        if (a.def.trigger.type !== 'battleStart') continue;
        if (a.def.id === 'ABL-ACCOUNTING-1') {
          const add = applyBp(u.stats.intelligence, a.def.params!.defensePerIntBp!);
          u.snapMods.push({ stat: 'defense', op: 'flat', value: add, layer: 'temporary', source: a.def.id });
          u.report.abilityUses++;
        } else if (a.def.id === 'ABL-ACCOUNTING-4') {
          const cash = (u.side === 'player' ? this.setup.playerCash : this.setup.enemyCash) ?? 0;
          const bp = Math.min(a.def.params!.maxBp!, Math.floor(Math.max(0, cash) / a.def.params!.cashPerBp!));
          u.snapMods.push({ stat: 'damageBp', op: 'flat', value: bp, layer: 'temporary', source: a.def.id });
          u.report.abilityUses++;
        }
        u.statsDirty = true;
      }
      this.refreshStats(u);
      u.report.maxHp = u.stats.maxHp;
      const startAbs = u.spec.startHpBp !== undefined ? applyBp(u.stats.maxHp, u.spec.startHpBp) : (u.spec.startHp ?? u.stats.maxHp);
      u.hp = clamp(startAbs, 1, u.stats.maxHp);
      u.report.startHp = u.hp;
    }
  }

  /** Generic battle-start effects (traits, signatures, gear): run once positions exist; land on tick 1. */
  private runBattleStartEffects(): void {
    for (const u of this.units) {
      for (const a of u.abilities) {
        if (a.def.trigger.type === 'battleStart' && a.def.actions.length) this.runActions(u, a.def, null);
      }
    }
  }

  /** Automatic formation (COM-001): durable melee front, ranged/support back. Manual override wins. */
  private placeFormation(side: Side): void {
    const team = this.units.filter((u) => u.side === side);
    const durability = (u: UnitState) =>
      applyBp(u.stats.maxHp, BP + mitigationBp(u.stats.defense, C.formulas.defenseK, C.formulas.maxDamageReductionBp));
    const auto: UnitState[] = [];
    for (const u of team) {
      if (u.spec.row) u.row = u.spec.row;
      else if (isRanged(u.weapon) || u.weapon.behavior === 'heal' || u.spec.personality === 'COWARD') u.row = 'back';
      else if (u.spec.personality === 'GUARDIAN') u.row = 'front';
      else auto.push(u);
    }
    auto.sort((a, b) => durability(b) - durability(a) || cmp(a.key, b.key));
    const frontN = Math.max(1, Math.ceil(auto.length / 2));
    auto.forEach((u, i) => (u.row = i < frontN ? 'front' : 'mid'));
    // Never leave the front row empty when anyone could stand there.
    if (!team.some((u) => u.row === 'front')) {
      const first = [...team].filter((u) => !u.spec.row).sort((a, b) => durability(b) - durability(a))[0];
      if (first) first.row = 'front';
    }
    const dir = side === 'player' ? -1 : 1;
    const frontX = side === 'player' ? C.arena.playerFrontX : C.arena.enemyFrontX;
    (['front', 'mid', 'back'] as Row[]).forEach((row, r) => {
      const inRow = team.filter((u) => u.row === row);
      inRow.forEach((u, i) => {
        u.x = (frontX + dir * r * C.arena.rowGap) * M;
        u.y = divRound((i + 1) * C.arena.depth * M, inRow.length + 1);
      });
    });
    // Each team member approaches its target on its own depth lane so crowds fan out
    // instead of stacking on one point (readability, D-021). Integer half-lane math.
    team.forEach((u, i) => {
      u.laneOffset = divRound((2 * i - (team.length - 1)) * LANE_SPACING * M, 2);
    });
  }

  // ------------------------------------------------------------ public API

  /** Advance one tick. Returns false once the battle has ended. */
  step(): boolean {
    if (this.done) return false;
    this.nowMs += TICK;
    this.ticks++;
    this.intents = this.nextTickIntents;
    this.nextTickIntents = [];
    this.updateOvertime();
    this.tickTimers();
    this.runScheduled();
    for (const u of this.units) if (u.alive) this.decide(u);
    this.advanceProjectiles();
    this.resolve();
    this.flushSpawns();
    this.checkTerminal();
    return !this.done;
  }

  /** Instant resolution: runs every tick of the full engine (COM-003). */
  runToEnd(): BattleResult {
    while (this.step());
    return this.result();
  }

  drainEvents(): BattleEvent[] {
    const out = this.pending;
    this.pending = [];
    return out;
  }

  result(): BattleResult {
    if (!this.done || !this.outcome || !this.reason) throw new Error('battle not finished');
    for (const u of this.units) {
      u.report.endHp = Math.max(0, u.hp);
      u.report.contribution =
        u.report.damageDealt + u.report.healingDone + u.report.prevented +
        divRound(u.report.disruptionMs, 10) + u.report.statusesApplied * 10;
    }
    return {
      outcome: this.outcome,
      reason: this.reason,
      timeMs: this.nowMs,
      ticks: this.ticks,
      units: this.units.map((u) => ({ ...u.report })),
      entitlements: [...this.entitlements],
      traceHash: (this.trace >>> 0).toString(16).padStart(8, '0') + ':' + this.rng.drawCount.toString(16),
      rngDraws: this.rng.drawCount,
      eventCount: this.eventCount,
    };
  }

  overtime(): { level: number; damageBp: number; healingBp: number } {
    return { level: this.overtimeLevel, ...this.overtimeMults() };
  }

  // ------------------------------------------------------------ events/trace

  private emit(e: BattleEvent): void {
    this.eventCount++;
    const s = JSON.stringify(e);
    this.trace = Math.imul(this.trace ^ hashString(s), 0x01000193) >>> 0;
    this.pending.push(e);
    if (this.opts.keepLog) this.log.push(e);
  }

  // ------------------------------------------------------------ stats

  private refreshStats(u: UnitState): void {
    if (!u.statsDirty) return;
    const { stats } = computeStats(u.baseRaw, [...u.snapMods, ...u.tempMods.map((t) => t.mod)]);
    // Max HP is snapshot at battle start; temporary effects never change it mid-battle.
    if (u.report.maxHp) stats.maxHp = u.report.maxHp;
    u.stats = stats;
    u.statsDirty = false;
  }

  /** Sum of explicitly dynamic modifiers whose condition holds right now. */
  private dynSum(u: UnitState, stat: import('./types').DynStat, tgt?: UnitState): number {
    let sum = 0;
    for (const d of u.dyn) {
      if (d.stat !== stat) continue;
      const w = d.when;
      let ok = false;
      switch (w.type) {
        case 'selfHpBelowBp': ok = this.hpBp(u) < w.bp; break;
        case 'selfHpAboveBp': ok = this.hpBp(u) > w.bp; break;
        case 'injured': ok = u.hp < u.stats.maxHp; break;
        case 'overtime': ok = this.overtimeLevel > 0; break;
        case 'targetHpBelowBp': ok = !!tgt && this.hpBp(tgt) < w.bp; break;
        case 'targetHasStatus': ok = !!tgt && !!tgt.statuses[w.status]; break;
      }
      if (ok) sum += d.value;
    }
    return sum;
  }

  private speedFactorBp(u: UnitState): number {
    const haste = (u.statuses.haste?.stacks ?? 0) * C.statuses.haste.perStackBp;
    const chill = (u.statuses.chill?.stacks ?? 0) * C.statuses.chill.slowPerStackBp;
    return clamp(BP + haste - chill, 2000, 30000);
  }

  private attackInterval(u: UnitState): number {
    const extra = this.speedFactorBp(u) - BP;
    return scaledIntervalMs(u.weapon.intervalMs, u.stats.attackSpeedBp + extra + this.dynSum(u, 'attackSpeedBp'), C.formulas.minAttackIntervalMs);
  }

  private overtimeMults(): { damageBp: number; healingBp: number } {
    const o = this.ot;
    let damageBp = BP;
    let healingBp = BP;
    for (const m of o.markers) if (this.nowMs >= m.atMs) ({ damageBp, healingBp } = m);
    if (this.nowMs > o.rampAfterMs) {
      damageBp += Math.floor((this.nowMs - o.rampAfterMs) / o.rampEveryMs) * o.rampDamageBp;
    }
    return { damageBp, healingBp };
  }

  private updateOvertime(): void {
    const lvl = this.ot.markers.filter((m) => this.nowMs >= m.atMs).length;
    if (lvl > this.overtimeLevel) {
      this.overtimeLevel = lvl;
      this.emit({ t: this.nowMs, type: 'overtime', level: lvl });
    }
  }

  // ------------------------------------------------------------ timers

  private tickTimers(): void {
    for (const u of this.units) {
      if (!u.alive) continue;
      // Knockback flight.
      if (u.airborne) {
        const a = u.airborne;
        if (this.nowMs >= a.endMs) {
          u.x = a.toX;
          u.airborne = null;
          u.landingProtectUntil = this.nowMs + C.knockback.landingProtectionMs;
        } else {
          u.x = a.fromX + divRound((a.toX - a.fromX) * (this.nowMs - a.startMs), a.endMs - a.startMs);
        }
      }
      // Temporary buffs.
      const before = u.tempMods.length;
      u.tempMods = u.tempMods.filter((t) => t.untilMs > this.nowMs);
      if (u.tempMods.length !== before) u.statsDirty = true;
      // Statuses + DOTs.
      for (const id of Object.keys(u.statuses).sort() as StatusId[]) {
        const s = u.statuses[id]!;
        if (id === 'burn' || id === 'bleed' || id === 'poison') {
          s.tickAccMs += TICK;
          const period = C.statuses[id].tickMs;
          if (s.tickAccMs >= period) {
            s.tickAccMs -= period;
            const amount = Math.max(1, divRound(s.magnitude * s.stacks * period, 1000));
            this.pushIntent({ k: 'damage', seq: 0, src: s.sourceKey, tgt: u.key, amount, crit: false, pen: BP, tags: { dot: true } });
          }
        }
        s.remainingMs -= TICK;
        if (s.remainingMs <= 0) {
          if (id === 'stun') u.stunImmuneUntil = this.nowMs + C.statuses.stun.immunityMs;
          delete u.statuses[id];
          u.statsDirty = true;
        }
      }
      this.refreshStats(u);
    }
    // Delayed combo/burst hits.
    const due = this.delayed.filter((d) => d.atMs <= this.nowMs);
    this.delayed = this.delayed.filter((d) => d.atMs > this.nowMs);
    for (const d of due) {
      const src = this.byKey.get(d.src)!;
      const tgt = this.byKey.get(d.tgt)!;
      if (!src.alive || !tgt.alive || this.isDisabled(src)) continue;
      if (d.projectileSpeed) this.spawnProjectile(src, tgt, d.intent, d.projectileSpeed, 0);
      else this.pushIntent({ ...d.intent });
    }
  }

  private isDisabled(u: UnitState): boolean {
    return !!u.statuses.stun || !!u.airborne;
  }

  // ------------------------------------------------------------ decisions

  private decide(u: UnitState): void {
    if (this.isDisabled(u)) return;
    this.tickAbilities(u);
    if (this.nowMs < u.staggerUntil) return;
    this.chooseTarget(u);
    const tgt = u.targetKey ? this.byKey.get(u.targetKey) : undefined;
    this.move(u, tgt);
    u.attackTimerMs -= TICK;
    if (u.attackTimerMs > 0 || !tgt || !tgt.alive) return;
    if (!inRange(u, tgt, u.weapon.range)) return;
    this.attack(u, tgt);
    u.attackTimerMs = this.attackInterval(u);
    u.lastAttackMs = this.nowMs;
  }

  private enemiesOf(u: UnitState): UnitState[] {
    return this.units.filter((o) => o.alive && o.side !== u.side);
  }
  private alliesOf(u: UnitState, includeSelf = true): UnitState[] {
    return this.units.filter((o) => o.alive && o.side === u.side && (includeSelf || o.key !== u.key));
  }
  private hpBp(u: UnitState): number {
    return divRound(Math.max(0, u.hp) * BP, u.stats.maxHp);
  }

  private chooseTarget(u: UnitState): void {
    u.retargetMs -= TICK;
    u.wildcardMs -= TICK;
    const current = u.targetKey ? this.byKey.get(u.targetKey) : undefined;
    const healer = u.weapon.behavior === 'heal';
    const currentValid = current && current.alive && (!healer || current.hp < current.stats.maxHp);
    if (currentValid && u.retargetMs > 0) return;
    u.retargetMs = C.targeting.retargetMs;

    if (healer) {
      const hurt = this.alliesOf(u).filter((a) => a.hp < a.stats.maxHp);
      hurt.sort((a, b) => this.hpBp(a) - this.hpBp(b) || dist2(u, a) - dist2(u, b) || cmp(a.key, b.key));
      u.targetKey = hurt[0]?.key ?? null;
      return;
    }
    const enemies = this.enemiesOf(u);
    if (!enemies.length) {
      u.targetKey = null;
      return;
    }
    if (u.spec.personality === 'WILDCARD') {
      if (currentValid && u.wildcardMs > 0) return;
      u.wildcardMs = C.targeting.wildcardRepickMs;
      u.targetKey = this.rng.pick(enemies).key;
      return;
    }
    const allies = this.alliesOf(u);
    const endangered = [...allies].sort((a, b) => this.hpBp(a) - this.hpBp(b) || cmp(a.key, b.key))[0];
    const score = (e: UnitState): number => {
      switch (u.spec.personality) {
        case 'OPPORTUNIST': return -e.hp;
        case 'CHALLENGER': return e.stats.maxHp;
        case 'ASSASSIN': return (e.side === 'enemy' ? e.x : -e.x) - e.stats.defense * M;
        case 'GUARDIAN': return endangered ? -Math.floor(dist2(e, endangered) / M) : 0;
        case 'STRATEGIST': return e.report.damageDealt + e.report.healingDone + e.stats.power * 5 + e.stats.intelligence * 3;
        default: return 0; // AGGRESSOR, COWARD: nearest
      }
    };
    const ranked = [...enemies].sort(
      (a, b) => score(b) - score(a) || dist2(u, a) - dist2(u, b) || cmp(a.key, b.key),
    );
    let pick = ranked[0]!;
    // Range override: if the preferred target is far and something is already in reach, hit what's in reach.
    const farLimit = applyBp(u.weapon.range, C.targeting.rangeOverrideFactorBp);
    if (!inRange(u, pick, farLimit)) {
      const reachable = ranked.find((e) => inRange(u, e, u.weapon.range));
      if (reachable) pick = reachable;
    }
    u.targetKey = pick.key;
  }

  private move(u: UnitState, tgt: UnitState | undefined): void {
    const moveSpeed = clamp(u.stats.moveSpeed + this.dynSum(u, 'moveSpeed'), 10, 1000);
    const speed = divRound(moveSpeed * TICK * this.speedFactorBp(u), BP); // milli per tick
    const minX = 0;
    const maxX = C.arena.width * M;
    if (u.spec.personality === 'COWARD') {
      const threat = this.enemiesOf(u).find((e) => inRange(u, e, 150));
      if (threat) {
        const away = u.side === 'player' ? -1 : 1;
        u.x = clamp(u.x + away * speed, minX, maxX);
        return;
      }
    }
    if (!tgt) return;
    if (inRange(u, tgt, u.weapon.range)) return;
    const dx = tgt.x - u.x;
    const step = Math.min(Math.abs(dx), speed);
    u.x = clamp(u.x + Math.sign(dx) * step, minX, maxX);
    const wantY = clamp(tgt.y + u.laneOffset, 0, C.arena.depth * M);
    const dy = wantY - u.y;
    u.y += Math.sign(dy) * Math.min(Math.abs(dy), divRound(speed, 2));
  }

  // ------------------------------------------------------------ attacks

  private scaled(u: UnitState, base: number, scaling: 'power' | 'intelligence'): number {
    const attr = scaling === 'power' ? u.stats.power : u.stats.intelligence;
    return divRound(base * (BP + divRound(attr * BP, C.formulas.attributeScale)), BP);
  }

  /** Attacker-side damage: scaling → proficiency → additive % → weakened → crit. */
  private outgoing(u: UnitState, tgt: UnitState, base: number, scaling: 'power' | 'intelligence', isAbility: boolean,
    extraCritChance = 0, extraCritMult = 0): { amount: number; crit: boolean } {
    let amount = this.scaled(u, base, scaling);
    if (u.proficient && !isAbility) amount = applyBp(amount, BP + C.formulas.proficiencyBonusBp);
    let add = u.stats.damageBp + this.dynSum(u, 'damageBp', tgt);
    if (isAbility) add += u.stats.abilityBp;
    if (this.hasPassive(u, 'closeTheDeal') && this.hpBp(tgt) < 3000) add += 3000;
    const dyn = this.dynamic[u.side];
    if (dyn.aggressiveExpansion && u.spec.department === 'SALES' && this.alliesOf(u).some((a) => a.spec.department === 'SECURITY')) {
      add += C.pairSynergyBp;
    }
    if (dyn.damageControl && u.spec.department === 'SECURITY' && tgt.statuses.exposed) add += C.pairSynergyBp * 2;
    if ((u.family === 'HEAVY' || u.family === 'BLUNT') && tgt.statuses.stun && tgt.statuses.exposed) {
      add += C.reactions.heavyImpact.bonusBp;
    }
    amount = applyBp(amount, Math.max(1000, BP + add));
    const weak = u.statuses.weakened?.magnitude ?? 0;
    if (weak) amount = applyBp(amount, BP - weak);
    const critChance = clamp(u.stats.critChanceBp + extraCritChance + this.dynSum(u, 'critChanceBp', tgt), 0, BP);
    const crit = this.rng.chanceBp(critChance);
    if (crit) amount = applyBp(amount, Math.max(BP, u.stats.critMultBp + extraCritMult + this.dynSum(u, 'critMultBp', tgt)));
    return { amount: Math.max(0, amount), crit };
  }

  private hasPassive(u: UnitState, key: string): boolean {
    return u.abilities.some((a) => a.def.passive === key);
  }

  private attack(u: UnitState, tgt: UnitState): void {
    const w = u.weapon;
    this.emit({ t: this.nowMs, type: 'attack', src: u.key, tgt: tgt.key, behavior: w.behavior, family: w.family });
    if (w.behavior === 'heal') {
      const amount = divRound(this.scaled(u, w.baseDamage, 'intelligence') * (BP + u.stats.healingBp), BP);
      this.pushIntent({ k: 'heal', seq: 0, src: u.key, tgt: tgt.key, amount });
      return;
    }
    const make = (): Extract<Intent, { k: 'damage' }> => {
      const { amount, crit } = this.outgoing(u, tgt, w.baseDamage, w.scaling, false, w.critChanceBp ?? 0, w.critMultBp ?? 0);
      if (crit) this.fireOnCrit(u);
      return {
        k: 'damage', seq: 0, src: u.key, tgt: tgt.key, amount, crit,
        pen: clamp(BP - u.stats.penetrationBp - (w.penetrationBp ?? 0), 0, BP),
        tags: { family: w.family },
        ...(w.knockback ? { knockback: applyBp(w.knockback, BP + u.stats.knockbackBp) } : {}),
        ...(w.staggerMs ? { staggerMs: w.staggerMs } : {}),
        ...(w.onHit ? { onHit: w.onHit } : {}),
        ...(w.selfBarrierOfMaxHpBp ? { selfBarrierBp: w.selfBarrierOfMaxHpBp } : {}),
        ...(w.cooldownRefundMs ? { cdRefundMs: w.cooldownRefundMs } : {}),
      };
    };
    switch (w.behavior) {
      case 'swing': {
        this.pushIntent(make());
        // Cleave: up to (cleave-1) extra enemies near the main target.
        const extra = (w.cleave ?? 1) - 1;
        if (extra > 0) {
          const near = this.enemiesOf(u)
            .filter((e) => e.key !== tgt.key && inRange(tgt, e, 60) && inRange(u, e, w.range + 30))
            .sort((a, b) => dist2(tgt, a) - dist2(tgt, b) || cmp(a.key, b.key))
            .slice(0, extra);
          for (const e of near) {
            const i = make();
            this.pushIntent({ ...i, tgt: e.key, amount: applyBp(i.amount, 6000) });
          }
        }
        break;
      }
      case 'beam':
        this.pushIntent(make());
        break;
      case 'combo': {
        this.pushIntent(make());
        for (let h = 1; h < (w.hits ?? 1); h++) {
          this.delayed.push({ atMs: this.nowMs + h * (w.hitGapMs ?? 100), src: u.key, tgt: tgt.key, intent: make() });
        }
        break;
      }
      case 'projectile':
        this.spawnProjectile(u, tgt, make(), w.projectileSpeed ?? 1000, w.splashRadius ?? 0);
        break;
      case 'burst': {
        this.spawnProjectile(u, tgt, make(), w.projectileSpeed ?? 1000, 0);
        for (let h = 1; h < (w.hits ?? 1); h++) {
          this.delayed.push({ atMs: this.nowMs + h * (w.hitGapMs ?? 100), src: u.key, tgt: tgt.key, intent: make(), projectileSpeed: w.projectileSpeed ?? 1000 });
        }
        break;
      }
    }
  }

  private fireOnCrit(u: UnitState): void {
    for (const a of u.abilities) {
      if (a.def.trigger.type !== 'onCrit' || a.cdMs > 0) continue;
      if (this.runActions(u, a.def, null)) a.cdMs = Math.max(0, a.def.trigger.cooldownMs);
    }
  }

  private spawnProjectile(u: UnitState, tgt: UnitState, intent: Extract<Intent, { k: 'damage' }>, speedUnitsPerSec: number, splash: number): void {
    this.projectiles.push({
      id: ++this.projSeq, src: u.key, tgt: tgt.key, x: u.x, y: u.y, speed: speedUnitsPerSec, intent,
      splash: splash ? applyBp(splash, BP + u.stats.areaBp) * M : 0, family: u.family,
    });
  }

  /**
   * Projectiles home on their target's position. A committed projectile still
   * lands if its shooter is knocked out mid-flight; it fizzles if the target is
   * already knocked out when it arrives (documented engine rule).
   */
  private advanceProjectiles(): void {
    const keep: Projectile[] = [];
    for (const p of this.projectiles) {
      const tgt = this.byKey.get(p.tgt)!;
      if (!tgt.alive) continue; // fizzle
      const step = p.speed * TICK; // milli per tick (units/s * ms)
      const dx = tgt.x - p.x;
      if (Math.abs(dx) <= step) {
        this.pushIntent({ ...p.intent });
        if (p.splash) {
          const src = this.byKey.get(p.src)!;
          const others = this.units
            .filter((e) => e.alive && e.side !== src.side && e.key !== tgt.key && dist2(e, tgt) <= p.splash * p.splash)
            .sort((a, b) => dist2(tgt, a) - dist2(tgt, b) || cmp(a.key, b.key))
            .slice(0, 4);
          // Splash victims take 60% and are not knocked back (only the primary target flies).
          for (const e of others) this.pushIntent({ ...p.intent, tgt: e.key, amount: applyBp(p.intent.amount, 6000), knockback: 0 });
        }
        continue;
      }
      const ticksLeft = Math.max(1, Math.ceil(Math.abs(dx) / step));
      p.x += Math.sign(dx) * step;
      p.y += divRound(tgt.y - p.y, ticksLeft);
      keep.push(p);
    }
    this.projectiles = keep;
  }

  private pushIntent(i: Intent, nextTick = false): void {
    i.seq = ++this.seq;
    (nextTick ? this.nextTickIntents : this.intents).push(i);
  }

  // ------------------------------------------------------------ abilities

  private tickAbilities(u: UnitState): void {
    const rate = divRound(TICK * (BP + u.stats.cooldownBp) * (u.statuses.shock ? C.statuses.shock.cooldownProgressBp : BP), BP * BP);
    for (const a of u.abilities) {
      const trig = a.def.trigger;
      if (trig.type === 'periodic' || trig.type === 'allyLowHp') a.cdMs = Math.max(0, a.cdMs - Math.max(1, rate));
      else if (trig.type === 'onCrit') a.cdMs = Math.max(0, a.cdMs - TICK);
      if (trig.type !== 'periodic' || a.cdMs > 0) continue;
      if (this.runActions(u, a.def, null)) {
        a.cdMs = Math.max(C.formulas.minCooldownMs, trig.cooldownMs);
      }
    }
  }

  private select(u: UnitState, sel: Selector, trigger: UnitState | null, radius = 0): UnitState[] {
    const allies = this.alliesOf(u);
    switch (sel) {
      case 'self': return [u];
      case 'currentTarget': {
        const t = u.targetKey ? this.byKey.get(u.targetKey) : undefined;
        return t && t.alive && t.side !== u.side ? [t] : [];
      }
      case 'triggerAlly': return trigger && trigger.alive ? [trigger] : [];
      case 'mostInjuredAlly': {
        const hurt = allies.filter((a) => a.hp < a.stats.maxHp).sort((a, b) => this.hpBp(a) - this.hpBp(b) || cmp(a.key, b.key));
        return hurt.slice(0, 1);
      }
      case 'mostAfflictedAlly': {
        const n = (a: UnitState) => NEGATIVE.filter((s) => a.statuses[s]).length;
        const hit = allies.filter((a) => n(a) > 0).sort((a, b) => n(b) - n(a) || cmp(a.key, b.key));
        return hit.slice(0, 1);
      }
      case 'highestPowerAlly': return [...allies].sort((a, b) => b.stats.power - a.stats.power || cmp(a.key, b.key)).slice(0, 1);
      case 'deptAllies': return allies.filter((a) => a.spec.department === u.spec.department);
      case 'allAllies': return allies;
      case 'otherAllies2': return allies.filter((a) => a.key !== u.key).sort((a, b) => b.stats.power - a.stats.power || cmp(a.key, b.key)).slice(0, 2);
      case 'enemiesNearSelf': return this.enemiesOf(u).filter((e) => inRange(u, e, radius));
      case 'allEnemies': return this.enemiesOf(u);
      case 'otherAllies': return allies.filter((a) => a.key !== u.key);
      case 'weakestOtherAlly':
        return allies.filter((a) => a.key !== u.key && a.hp > 0).sort((a, b) => this.hpBp(a) - this.hpBp(b) || cmp(a.key, b.key)).slice(0, 1);
      case 'highestSalaryEnemy':
        return this.enemiesOf(u).sort((a, b) => (b.spec.salary ?? 0) - (a.spec.salary ?? 0) || b.stats.power - a.stats.power || cmp(a.key, b.key)).slice(0, 1);
      case 'highestThreatEnemy':
        return this.enemiesOf(u).sort((a, b) => b.report.damageDealt + b.report.healingDone - (a.report.damageDealt + a.report.healingDone) || b.stats.power - a.stats.power || cmp(a.key, b.key)).slice(0, 1);
      case 'lowestHpEnemy':
        return this.enemiesOf(u).filter((e) => e.hp > 0).sort((a, b) => this.hpBp(a) - this.hpBp(b) || cmp(a.key, b.key)).slice(0, 1);
      case 'backlineEnemies':
        return this.enemiesOf(u).filter((e) => e.row === 'back');
    }
  }

  /** Runs an ability's actions. Returns false (and keeps it ready) if it had no valid target. */
  private runActions(u: UnitState, def: AbilityDef, trigger: UnitState | null): boolean {
    const plans: Array<{ action: Action; targets: UnitState[] }> = def.actions.map((action) => ({
      action,
      targets: 'target' in action ? this.select(u, action.target, trigger, def.radius ?? 0) : [],
    }));
    const anyTarget = plans.some(
      (p) =>
        p.targets.length > 0 ||
        ['spreadPositive', 'entitlement', 'chargeAbilities', 'delayAbilities', 'announce', 'telegraph', 'summon', 'adapt', 'payrollPressure', 'scaleWithAllies'].includes(p.action.type) ||
        (p.action.type === 'sacrifice' && this.alliesOf(u).some((a) => a.key !== u.key && a.hp > 0)),
    );
    if (!anyTarget) return false;
    u.report.abilityUses++;
    this.emit({ t: this.nowMs, type: 'ability', src: u.key, abilityId: def.id, name: def.name });
    const abilityMult = BP + u.stats.abilityBp;
    for (const { action, targets } of plans) {
      switch (action.type) {
        case 'damage':
          for (const t of targets) {
            const { amount, crit } = this.outgoing(u, t, action.baseDamage, action.scaling, true);
            this.pushIntent({
              k: 'damage', seq: 0, src: u.key, tgt: t.key, amount, crit, pen: clamp(BP - u.stats.penetrationBp, 0, BP),
              tags: { ability: true, family: u.family },
              ...(action.staggerMs ? { staggerMs: action.staggerMs } : {}),
              ...(action.knockback ? { knockback: applyBp(action.knockback, BP + u.stats.knockbackBp) } : {}),
            });
          }
          break;
        case 'heal':
          for (const t of targets) {
            const base = applyBp(t.stats.maxHp, action.ofMaxHpBp);
            const amount = applyBp(applyBp(this.scaled(u, base, 'intelligence'), abilityMult), BP + u.stats.healingBp);
            this.pushIntent({ k: 'heal', seq: 0, src: u.key, tgt: t.key, amount });
          }
          break;
        case 'barrier':
          for (const t of targets) {
            this.pushIntent({ k: 'barrier', seq: 0, src: u.key, tgt: t.key, amount: applyBp(applyBp(t.stats.maxHp, action.ofMaxHpBp), abilityMult) });
          }
          break;
        case 'status':
          for (const t of targets) {
            this.pushIntent({
              k: 'status', seq: 0, src: u.key, tgt: t.key, status: action.status, stacks: action.stacks,
              durationMs: action.durationMs ?? 0, magnitude: action.magnitude ?? 0, copied: false, fromReaction: false,
            });
          }
          break;
        case 'buff':
          for (const t of targets) {
            this.pushIntent({
              k: 'buff', seq: 0, src: u.key, tgt: t.key, durationMs: action.durationMs,
              mod: { stat: action.stat, op: 'flat', value: applyBp(action.value, abilityMult), layer: 'temporary', source: def.id },
            });
          }
          break;
        case 'cleanse':
          for (const t of targets) this.pushIntent({ k: 'cleanse', seq: 0, src: u.key, tgt: t.key, count: action.count });
          break;
        case 'interrupt':
          for (const t of targets) this.pushIntent({ k: 'interrupt', seq: 0, src: u.key, tgt: t.key, delayMs: action.delayMs });
          break;
        case 'spreadPositive': {
          // Copy one non-copied positive status from the best-buffed ally to others. Copies are tagged and can never be copied again.
          const allies = this.alliesOf(u);
          const holder = allies
            .flatMap((a) => POSITIVE.filter((s) => a.statuses[s] && !a.statuses[s]!.copied).map((s) => ({ a, s })))
            .sort((x, y) => cmp(x.s, y.s) || cmp(x.a.key, y.a.key))[0];
          if (!holder) break;
          const inst = holder.a.statuses[holder.s]!;
          const receivers = allies.filter((a) => a.key !== holder.a.key && !a.statuses[holder.s]).slice(0, action.count);
          for (const r of receivers) {
            this.pushIntent({
              k: 'status', seq: 0, src: u.key, tgt: r.key, status: holder.s, stacks: Math.min(inst.stacks, 2),
              durationMs: Math.min(inst.remainingMs, 4000), magnitude: inst.magnitude, copied: true, fromReaction: false,
            });
          }
          break;
        }
        case 'entitlement':
          this.entitlements.push({ unitId: u.id, kind: action.kind, amountBp: action.amountBp });
          break;
        case 'chargeAbilities':
          for (const a of u.abilities) {
            if (a.def.trigger.type === 'periodic') a.cdMs = Math.max(0, a.cdMs - applyBp(a.def.trigger.cooldownMs, action.fractionBp));
          }
          break;
        case 'delayAbilities':
          for (const a of u.abilities) if (a.def.trigger.type === 'periodic') a.cdMs += action.delayMs;
          break;
        default:
          this.runBossAction(u, def, action, targets);
      }
    }
    return true;
  }

  // ------------------------------------------------------------ boss/elite mechanics (M5, D-068)

  private runBossAction(u: UnitState, def: AbilityDef, action: Action, targets: UnitState[]): void {
    switch (action.type) {
      case 'announce':
        this.emit({ t: this.nowMs, type: 'announce', src: u.key, text: action.text, style: action.style });
        break;
      case 'telegraph':
        // The warning shows now; the effect lands after the delay if the caster is still standing.
        this.emit({ t: this.nowMs, type: 'announce', src: u.key, text: action.text, style: 'telegraph' });
        if (this.scheduled.length < MAX_SCHEDULED) {
          this.scheduled.push({ atMs: this.nowMs + Math.max(TICK, action.delayMs), src: u.key, def: { id: `${def.id}:tg`, name: action.text, trigger: { type: 'passive' }, actions: action.actions, radius: def.radius } });
        }
        break;
      case 'summon': {
        const alive = this.units.filter((x) => x.alive && x.side === u.side && x.spec.tags?.includes(`summon:${u.id}`)).length;
        const n = Math.min(action.count, action.maxAlive - alive, MAX_SUMMONS_PER_BATTLE - this.summons);
        for (let k = 0; k < n; k++) this.summon(u, action.summon);
        break;
      }
      case 'sacrifice': {
        const victim = this.alliesOf(u).filter((a) => a.key !== u.key && a.hp > 0).sort((a, b) => this.hpBp(a) - this.hpBp(b) || cmp(a.key, b.key))[0];
        if (!victim) break;
        const heal = applyBp(victim.stats.maxHp, action.healOfVictimMaxHpBp);
        victim.hp = 0;
        victim.alive = false;
        victim.airborne = null;
        victim.report.knockedOut = true;
        victim.report.koCount++;
        this.emit({ t: this.nowMs, type: 'ko', unit: victim.key, by: u.key });
        this.pushIntent({ k: 'heal', seq: 0, src: u.key, tgt: u.key, amount: heal });
        for (const b of action.buffs) {
          this.pushIntent({ k: 'buff', seq: 0, src: u.key, tgt: u.key, durationMs: b.durationMs, mod: { stat: b.stat, op: 'flat', value: b.value, layer: 'temporary', source: def.id } });
        }
        break;
      }
      case 'debuffTopStat':
        for (const t of targets) {
          const best = [...action.stats].sort((a, b) => t.stats[b] - t.stats[a] || cmp(a, b))[0];
          if (!best || t.stats[best] <= 0) continue;
          const value = -Math.min(action.maxValue, applyBp(t.stats[best], action.fractionBp));
          this.pushIntent({ k: 'buff', seq: 0, src: u.key, tgt: t.key, durationMs: action.durationMs, mod: { stat: best, op: 'flat', value, layer: 'temporary', source: def.id } });
          u.report.disruptionMs += Math.min(action.durationMs, 3000);
        }
        break;
      case 'suppressSynergy':
        for (const t of targets) {
          for (const m of t.snapMods) {
            if (m.layer !== 'synergy' || m.op === 'mult') continue;
            const value = -applyBp(m.value, action.fractionBp);
            if (value === 0) continue;
            this.pushIntent({ k: 'buff', seq: 0, src: u.key, tgt: t.key, durationMs: action.durationMs, mod: { stat: m.stat, op: m.op, value, layer: 'temporary', source: def.id } });
          }
        }
        break;
      case 'adapt': {
        const top = (Object.entries(u.damageByFamily) as Array<[Family, number]>).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0];
        if (top) {
          u.adapt = { family: top[0], bp: clamp(action.resistBp, 0, 6000), untilMs: this.nowMs + action.durationMs };
          u.damageByFamily = {};
          this.emit({ t: this.nowMs, type: 'announce', src: u.key, text: `Adapted to ${top[0].toLowerCase()} attacks`, style: 'boss' });
        }
        break;
      }
      case 'healCut':
        for (const t of targets) t.healCuts.push({ bp: clamp(action.bp, 0, 7000), untilMs: this.nowMs + action.durationMs });
        break;
      case 'payrollPressure': {
        const over = Math.max(0, (this.setup.playerPayrollUtilBp ?? 0) - BP);
        const value = Math.min(action.maxBp, divRound(over * action.perPctOverBp, 100));
        if (value > 0) {
          this.pushIntent({ k: 'buff', seq: 0, src: u.key, tgt: u.key, durationMs: action.durationMs, mod: { stat: action.stat, op: 'flat', value, layer: 'temporary', source: def.id } });
        }
        break;
      }
      case 'scaleWithAllies': {
        const n = this.alliesOf(u).filter((a) => a.key !== u.key && a.alive).length;
        if (n > 0) {
          this.pushIntent({ k: 'buff', seq: 0, src: u.key, tgt: u.key, durationMs: action.durationMs, mod: { stat: action.stat, op: 'flat', value: action.perAllyValue * n, layer: 'temporary', source: def.id } });
        }
        break;
      }
      default:
        break;
    }
  }

  /** Reinforcement: a new unit scaled from the summoner, placed beside it, inheriting act scaling. */
  private summon(u: UnitState, t: import('./abilities').SummonTemplate): void {
    this.summons++;
    const scale = (v: number | undefined) => (v === undefined ? undefined : Math.max(1, applyBp(v, t.statBp)));
    const base: Partial<Stats> = {
      ...u.spec.base,
      maxHp: scale(u.baseRaw.maxHp), power: scale(u.baseRaw.power), defense: scale(u.baseRaw.defense), intelligence: scale(u.baseRaw.intelligence),
    };
    const spec: UnitSpec = {
      id: `${u.id}-S${this.summons}`, name: t.name, department: t.department, personality: t.personality, rank: t.rank, level: u.spec.level,
      base, modifiers: u.spec.modifiers.filter((m) => m.source === 'act-scaling' || m.source === 'elite' || m.source === 'difficulty' || m.source === 'boss-tuning'),
      weaponId: t.weaponId, tags: ['summon', `summon:${u.id}`],
    };
    const nu = this.buildUnit(spec, u.side, null);
    this.refreshStats(nu);
    nu.report.maxHp = nu.stats.maxHp;
    nu.hp = nu.stats.maxHp;
    nu.report.startHp = nu.hp;
    nu.row = 'front';
    const dir = u.side === 'player' ? 1 : -1;
    nu.x = clamp(u.x + dir * 40 * M, 0, C.arena.width * M);
    nu.y = divRound(((this.summons % 4) + 1) * C.arena.depth * M, 5);
    nu.laneOffset = ((this.summons % 5) - 2) * LANE_SPACING * M;
    nu.attackTimerMs = divRound(this.attackInterval(nu) * (2000 + this.rng.int(4001)), BP);
    // Joins at the end of the tick so no loop over units is mutated mid-iteration.
    this.spawnQueue.push({ unit: nu, by: u.key });
  }

  private flushSpawns(): void {
    if (!this.spawnQueue.length) return;
    for (const { unit, by } of this.spawnQueue) {
      this.units.push(unit);
      this.byKey.set(unit.key, unit);
      this.emit({ t: this.nowMs, type: 'summon', unit: unit.key, by });
    }
    this.spawnQueue = [];
    this.units.sort((a, b) => cmp(a.key, b.key));
  }

  /** Telegraphed effects whose warning time has elapsed. Stable order: due time, then caster key. */
  private runScheduled(): void {
    if (!this.scheduled.length) return;
    const due = this.scheduled.filter((x) => x.atMs <= this.nowMs).sort((a, b) => a.atMs - b.atMs || cmp(a.src, b.src));
    if (!due.length) return;
    this.scheduled = this.scheduled.filter((x) => x.atMs > this.nowMs);
    for (const d of due) {
      const u = this.byKey.get(d.src);
      if (u && u.alive && u.hp > 0) this.runActions(u, d.def, null);
    }
  }

  // ------------------------------------------------------------ resolution

  private resolve(): void {
    let batch = this.intents;
    this.intents = []; // anything pushed during resolution is "new" this tick
    if (batch.length > MAX_INTENTS_PER_TICK) {
      this.diagnostics.push(`t=${this.nowMs}: effect budget exceeded (${batch.length}); extra intents dropped`);
      batch = [...batch].sort((a, b) => a.seq - b.seq).slice(0, MAX_INTENTS_PER_TICK);
    }
    const order = <T extends Intent>(xs: T[]) => xs.sort((a, b) => cmp(a.src, b.src) || a.seq - b.seq);
    const take = <K extends Intent['k']>(from: Intent[], k: K[]) =>
      order(from.filter((i): i is Extract<Intent, { k: K }> => (k as string[]).includes(i.k)));

    // Phase A: support that lands before damage.
    for (const i of take(batch, ['barrier', 'buff', 'cleanse', 'interrupt'])) this.applySupport(i);

    // Phase B: all damage of the tick (order-independent totals; KO decided after).
    const followups: Array<{ i: Extract<Intent, { k: 'damage' }>; tgt: UnitState }> = [];
    const firstLethal = new Map<string, string>();
    for (const i of take(batch, ['damage'])) {
      const tgt = this.byKey.get(i.tgt)!;
      if (!tgt.alive) continue;
      const wasUp = tgt.hp > 0;
      this.applyDamage(i, tgt, false);
      if (wasUp && tgt.hp <= 0 && !firstLethal.has(tgt.key)) firstLethal.set(tgt.key, i.src);
      followups.push({ i, tgt });
    }
    // Interception can drop a guard too.
    for (const g of this.units) if (g.alive && g.hp <= 0 && !firstLethal.has(g.key)) firstLethal.set(g.key, '');

    // Phase C: knockouts.
    for (const u of this.units) {
      if (!u.alive || u.hp > 0) continue;
      // Prevention priority (stable): the unit's own charge first, then a company-wide charge.
      if (u.koPreventionCharges > 0 || (u.side === 'player' && this.sharedKoPrevention > 0)) {
        if (u.koPreventionCharges > 0) u.koPreventionCharges--;
        else this.sharedKoPrevention--;
        u.hp = 1;
        this.emit({ t: this.nowMs, type: 'prevented_ko', unit: u.key });
        continue;
      }
      if (!u.reviveAvailable && u.side === 'player' && this.sharedReviveBp > 0) {
        u.reviveAvailable = { hpBp: this.sharedReviveBp };
        this.sharedReviveBp = 0;
      }
      const by = firstLethal.get(u.key) || null;
      u.report.koCount++;
      u.report.knockedOut = true;
      this.emit({ t: this.nowMs, type: 'ko', unit: u.key, by });
      if (u.reviveAvailable) {
        // Rare explicit, bounded resurrection (once per battle). Still counts as a knockout for discipline.
        u.hp = Math.max(1, applyBp(u.stats.maxHp, u.reviveAvailable.hpBp));
        u.reviveAvailable = null;
        u.report.revived = true;
        u.statuses = {};
        u.statsDirty = true;
        this.refreshStats(u);
        this.emit({ t: this.nowMs, type: 'revive', unit: u.key });
      } else {
        u.alive = false;
        u.airborne = null;
        // Bounded reactions to a fallen ally (e.g. an emergency board meeting).
        for (const ally of this.units) {
          if (!ally.alive || ally.hp <= 0 || ally.side !== u.side) continue;
          for (const a of ally.abilities) {
            const trig = a.def.trigger;
            if (trig.type !== 'allyKnockedOut' || a.uses >= trig.maxUses) continue;
            a.uses++;
            this.runActions(ally, a.def, u);
          }
        }
      }
      const killer = by ? this.byKey.get(by) : undefined;
      if (killer && killer.side !== u.side) {
        killer.report.kills++;
        if (killer.alive && killer.hp > 0) {
          for (const a of killer.abilities) if (a.def.trigger.type === 'onKill') this.runActions(killer, a.def, null);
        }
      }
    }

    // Phase D: riders on hits against still-standing targets.
    const statusQueue: Array<Extract<Intent, { k: 'status' }>> = take(batch, ['status']);
    for (const { i, tgt } of followups) {
      const src = this.byKey.get(i.src);
      if (!tgt.alive) continue;
      if (i.knockback && src) this.applyKnockback(src, tgt, i.knockback);
      if (i.staggerMs) {
        tgt.staggerUntil = Math.max(tgt.staggerUntil, this.nowMs + Math.min(i.staggerMs, C.knockback.maxStaggerMs));
        if (src) src.report.disruptionMs += i.staggerMs;
      }
      if (i.onHit && src && !i.tags.reaction && !i.tags.dot) {
        const chance = clamp(applyBp(i.onHit.chanceBp, BP + src.stats.statusPowerBp), 0, BP);
        if (this.rng.chanceBp(chance)) {
          statusQueue.push({
            k: 'status', seq: ++this.seq, src: src.key, tgt: tgt.key, status: i.onHit.status, stacks: i.onHit.stacks,
            durationMs: i.onHit.durationMs ?? 0, magnitude: i.onHit.magnitude ?? 0, copied: false, fromReaction: false,
          });
        }
      }
      if (i.selfBarrierBp && src && src.alive) this.addBarrier(src, src, applyBp(src.stats.maxHp, i.selfBarrierBp));
      if (i.cdRefundMs && src) for (const a of src.abilities) a.cdMs = Math.max(0, a.cdMs - i.cdRefundMs);
    }

    // Phase E: reactive ally triggers (Emergency Response, Employee Assistance).
    for (const u of this.units) {
      if (!u.alive || u.hp <= 0 || this.isDisabled(u)) continue;
      for (const a of u.abilities) {
        const trig = a.def.trigger;
        if (trig.type !== 'allyLowHp' || a.cdMs > 0) continue;
        const ally = this.alliesOf(u)
          .filter((x) => x.hp > 0 && this.hpBp(x) < trig.thresholdBp)
          .sort((x, y) => this.hpBp(x) - this.hpBp(y) || cmp(x.key, y.key))[0];
        if (!ally) continue;
        if (this.runActions(u, a.def, ally)) a.cdMs = trig.cooldownMs;
      }
    }

    // Phase E2: one-time low-HP self triggers (Iron Will, Second Wind, perks).
    for (const u of this.units) {
      if (!u.alive || u.hp <= 0) continue;
      for (const a of u.abilities) {
        const trig = a.def.trigger;
        if (trig.type !== 'selfLowHpOnce' || u.lowHpUsed.has(a.def.id) || this.hpBp(u) >= trig.thresholdBp) continue;
        u.lowHpUsed.add(a.def.id);
        this.runActions(u, a.def, null);
      }
    }

    // Phase F: healing (living only — can never revive) and support created this tick.
    const fresh = this.intents;
    this.intents = [];
    for (const i of order([...take(batch, ['heal']), ...take(fresh, ['heal'])])) this.applyHeal(i);
    for (const i of take(fresh, ['barrier', 'buff', 'cleanse', 'interrupt'])) this.applySupport(i);

    // Phase G: statuses and reactions.
    for (const i of order([...statusQueue, ...take(fresh, ['status'])])) this.applyStatus(i);

    // Anything else created this tick (ability damage from triggers, reaction damage) lands next tick.
    this.nextTickIntents.push(...take(fresh, ['damage']), ...this.intents);
    this.intents = [];
  }

  private applySupport(i: Intent): void {
    const tgt = this.byKey.get(i.tgt)!;
    const src = this.byKey.get(i.src);
    if (!tgt.alive) return;
    switch (i.k) {
      case 'barrier':
        if (src) this.addBarrier(src, tgt, i.amount);
        break;
      case 'buff':
        tgt.tempMods.push({ mod: i.mod, untilMs: this.nowMs + i.durationMs });
        tgt.statsDirty = true;
        this.refreshStats(tgt);
        break;
      case 'cleanse': {
        let n = i.count;
        for (const s of NEGATIVE) {
          if (n <= 0) break;
          if (tgt.statuses[s]) {
            delete tgt.statuses[s];
            tgt.statsDirty = true;
            n--;
            if (src) src.report.prevented += 25;
          }
        }
        this.refreshStats(tgt);
        break;
      }
      case 'interrupt':
        for (const a of tgt.abilities) if (a.def.trigger.type === 'periodic') a.cdMs += i.delayMs;
        if (src) src.report.disruptionMs += i.delayMs;
        break;
    }
  }

  private addBarrier(src: UnitState, tgt: UnitState, amount: number): void {
    const cap = applyBp(tgt.stats.maxHp, C.statuses.barrier.maxPoolOfMaxHpBp);
    const cur = tgt.statuses.barrier;
    const pool = Math.min(cap, (cur?.magnitude ?? 0) + amount);
    tgt.statuses.barrier = {
      stacks: 1, remainingMs: C.statuses.barrier.durationMs, magnitude: pool, sourceKey: src.key, tickAccMs: 0, copied: false,
    };
    this.emit({ t: this.nowMs, type: 'barrier', src: src.key, tgt: tgt.key, amount: pool - (cur?.magnitude ?? 0) });
  }

  private applyDamage(i: Extract<Intent, { k: 'damage' }>, tgt: UnitState, overtimeApplied: boolean): void {
    const src = this.byKey.get(i.src);
    let amount = overtimeApplied ? i.amount : applyBp(i.amount, this.overtimeMults().damageBp);

    // Interception (Bodyguard): one guard, never chained, never for DOT/reactions.
    if (!i.tags.intercepted && !i.tags.dot && !i.tags.reaction && this.hpBp(tgt) < 5000) {
      const guard = this.units
        .filter((g) => g.alive && g.hp > 0 && g.side === tgt.side && g.key !== tgt.key && this.hasPassive(g, 'bodyguard') && inRange(g, tgt, 150))
        .sort((a, b) => cmp(a.key, b.key))[0];
      if (guard) {
        const share = applyBp(amount, 3000);
        amount -= share;
        this.emit({ t: this.nowMs, type: 'intercept', guard: guard.key, ally: tgt.key, amount: share });
        guard.report.prevented += share;
        this.applyDamage({ ...i, tgt: guard.key, amount: share, tags: { ...i.tags, intercepted: true }, knockback: 0, staggerMs: 0 }, guard, true);
      }
    }

    let mult = BP;
    if (!i.tags.dot && !i.tags.reaction) {
      const effDef = divRound(Math.max(0, tgt.stats.defense + this.dynSum(tgt, 'defense')) * i.pen, BP);
      mult = BP - mitigationBp(effDef, C.formulas.defenseK, C.formulas.maxDamageReductionBp);
    }
    let taken = tgt.stats.damageTakenBp + this.dynSum(tgt, 'damageTakenBp') + (tgt.statuses.exposed?.stacks ?? 0) * C.statuses.exposed.perStackBp;
    const auraHolder = this.units.find(
      (a) => a.alive && a.side === tgt.side && this.hasPassive(a, 'costReduction') && inRange(a, tgt, 220),
    );
    if (auraHolder) taken -= 600;
    mult = applyBp(mult, Math.max(0, BP + taken));
    if (tgt.adapt && this.nowMs < tgt.adapt.untilMs && i.tags.family === tgt.adapt.family) mult = applyBp(mult, BP - tgt.adapt.bp);
    mult = Math.max(BP - C.formulas.maxDamageReductionBp, mult);
    let final = amount > 0 ? Math.max(C.formulas.minDamagePerHit, applyBp(amount, mult)) : 0;

    // Barrier absorbs first.
    const bar = tgt.statuses.barrier;
    if (bar && final > 0) {
      const absorbed = Math.min(bar.magnitude, final);
      bar.magnitude -= absorbed;
      final -= absorbed;
      const provider = this.byKey.get(bar.sourceKey);
      if (provider) provider.report.prevented += absorbed;
      if (src) src.report.damageDealt += absorbed;
      if (bar.magnitude <= 0) delete tgt.statuses.barrier;
    }
    const before = Math.max(0, tgt.hp);
    tgt.hp -= final;
    const effective = Math.min(before, final);
    tgt.report.damageTaken += effective;
    if (i.tags.family && effective > 0) tgt.damageByFamily[i.tags.family] = (tgt.damageByFamily[i.tags.family] ?? 0) + effective;
    if (src && src.side !== tgt.side) src.report.damageDealt += effective; // no ally farming (COM-14)
    const big = i.crit || final >= applyBp(tgt.stats.maxHp, 1500);
    this.emit({ t: this.nowMs, type: 'hit', src: i.src, tgt: tgt.key, amount: final, crit: i.crit, big });
  }

  private applyHeal(i: Extract<Intent, { k: 'heal' }>): void {
    const tgt = this.byKey.get(i.tgt)!;
    const src = this.byKey.get(i.src);
    if (!tgt.alive || tgt.hp <= 0) return; // ordinary healing never revives
    let amount = applyBp(i.amount, this.overtimeMults().healingBp);
    if (src) amount = applyBp(amount, Math.max(0, BP + this.dynSum(src, 'healingBp')));
    const poison = (tgt.statuses.poison?.stacks ?? 0) * C.statuses.poison.healReductionPerStackBp;
    let cut = 0;
    for (const hc of tgt.healCuts) if (this.nowMs < hc.untilMs) cut = Math.max(cut, hc.bp); // strongest applies, never stacked
    amount = applyBp(amount, Math.max(0, BP - poison - cut + tgt.healReceivedBp));
    const effective = Math.max(0, Math.min(amount, tgt.stats.maxHp - tgt.hp));
    tgt.hp += effective;
    if (src) src.report.healingDone += effective; // effective healing only, no overheal
    if (effective > 0) {
      this.emit({ t: this.nowMs, type: 'heal', src: i.src, tgt: tgt.key, amount: effective, big: effective >= applyBp(tgt.stats.maxHp, 1000) });
    }
  }

  private applyKnockback(src: UnitState, tgt: UnitState, kbUnits: number): void {
    let d = applyBp(kbUnits, BP - tgt.stats.knockbackResistBp);
    if (this.nowMs < tgt.landingProtectUntil) d = applyBp(d, C.knockback.landingProtectionBp);
    if (d <= 0) return;
    const dir = src.side === 'player' ? 1 : -1;
    const fromX = tgt.x;
    const toX = clamp(fromX + dir * d * M, 0, C.arena.width * M);
    tgt.airborne = { fromX, toX, startMs: this.nowMs, endMs: this.nowMs + C.knockback.flightMs };
    src.report.disruptionMs += C.knockback.flightMs;
    this.emit({ t: this.nowMs, type: 'knockback', tgt: tgt.key, toX });
  }

  private applyStatus(i: Extract<Intent, { k: 'status' }>): void {
    const tgt = this.byKey.get(i.tgt)!;
    const src = this.byKey.get(i.src);
    if (!tgt.alive || tgt.hp <= 0) return;
    const cfg = C.statuses;
    const resist = POSITIVE.includes(i.status) || tgt.side === src?.side ? 0 : tgt.stats.statusResistBp;
    const power = src && src.side !== tgt.side ? src.stats.statusPowerBp : 0;
    const dur = (base: number) => Math.max(TICK, applyBp(applyBp(i.durationMs || base, BP + power), BP - resist));
    const existing = tgt.statuses[i.status];
    const set = (s: StatusInst) => {
      tgt.statuses[i.status] = s;
      tgt.statsDirty = true;
    };
    switch (i.status) {
      case 'stun': {
        if (this.nowMs < tgt.stunImmuneUntil || existing) return; // non-stacking + temporary resistance
        const d = Math.min(cfg.stun.maxDurationMs, dur(1000));
        set({ stacks: 1, remainingMs: d, magnitude: 0, sourceKey: i.src, tickAccMs: 0, copied: false });
        if (src) src.report.disruptionMs += d;
        break;
      }
      case 'weakened': {
        const mag = i.magnitude || 2000;
        if (existing && existing.magnitude > mag) return; // strongest applies
        set({ stacks: 1, remainingMs: dur(cfg.weakened.durationMs), magnitude: Math.min(mag, 5000), sourceKey: i.src, tickAccMs: 0, copied: false });
        break;
      }
      case 'shock':
        set({ stacks: 1, remainingMs: dur(cfg.shock.durationMs), magnitude: 0, sourceKey: i.src, tickAccMs: existing?.tickAccMs ?? 0, copied: false });
        if (src) src.report.disruptionMs += dur(cfg.shock.durationMs);
        break;
      case 'barrier':
        if (src) this.addBarrier(src, tgt, i.magnitude || applyBp(tgt.stats.maxHp, 1000));
        return;
      default: {
        const c = cfg[i.status] as { maxStacks: number; durationMs: number };
        const stacks = Math.min(c.maxStacks, (existing?.stacks ?? 0) + i.stacks);
        const magnitude = i.status === 'burn' || i.status === 'bleed' || i.status === 'poison'
          ? Math.max(existing?.magnitude ?? 0, applyBp(i.magnitude || 8, BP + power))
          : 0;
        set({
          stacks, remainingMs: dur(c.durationMs), magnitude, sourceKey: i.src,
          tickAccMs: existing?.tickAccMs ?? 0, copied: i.copied && (existing?.copied ?? true),
        });
        if (i.status === 'chill' && src) src.report.disruptionMs += dur(c.durationMs);
      }
    }
    this.refreshStats(tgt);
    if (src && src.side !== tgt.side) src.report.statusesApplied++;
    this.emit({ t: this.nowMs, type: 'status', tgt: tgt.key, status: i.status, stacks: tgt.statuses[i.status]?.stacks ?? 0 });
    if (!i.fromReaction) this.checkReactions(tgt, src ?? null);
  }

  /** Elemental reactions: bounded by per-target internal cooldown; reaction output never triggers reactions. */
  private checkReactions(tgt: UnitState, src: UnitState | null): void {
    const R = C.reactions;
    const ready = (id: string) => (tgt.reactionCdUntil[id] ?? 0) <= this.nowMs;
    const fire = (id: string, cd: number) => {
      tgt.reactionCdUntil[id] = this.nowMs + cd;
      this.emit({ t: this.nowMs, type: 'reaction', tgt: tgt.key, reaction: id });
    };
    const srcKey = src?.key ?? tgt.key;
    const s = tgt.statuses;
    if (s.burn && s.chill && ready('thermal_shock')) {
      fire('thermal_shock', R.thermalShock.cooldownMs);
      delete s.burn;
      delete s.chill;
      tgt.statsDirty = true;
      this.pushIntent({ k: 'damage', seq: 0, src: srcKey, tgt: tgt.key, amount: applyBp(tgt.stats.maxHp, R.thermalShock.damageOfMaxHpBp), crit: false, pen: BP, tags: { reaction: true } }, true);
    }
    if (s.shock && s.chill && ready('electrical_disruption')) {
      fire('electrical_disruption', R.electricalDisruption.cooldownMs);
      delete s.chill;
      tgt.statsDirty = true;
      for (const a of tgt.abilities) if (a.def.trigger.type === 'periodic') a.cdMs += R.electricalDisruption.abilityDelayMs;
      tgt.staggerUntil = Math.max(tgt.staggerUntil, this.nowMs + R.electricalDisruption.staggerMs);
    }
    if (s.burn && s.poison && ready('toxic_combustion')) {
      fire('toxic_combustion', R.toxicCombustion.cooldownMs);
      delete s.poison;
      tgt.statsDirty = true;
      const victims = this.units
        .filter((e) => e.alive && e.side === tgt.side && inRange(e, tgt, R.toxicCombustion.radius))
        .sort((a, b) => dist2(tgt, a) - dist2(tgt, b) || cmp(a.key, b.key))
        .slice(0, R.toxicCombustion.maxTargets);
      for (const v of victims) {
        this.pushIntent({ k: 'damage', seq: 0, src: srcKey, tgt: v.key, amount: applyBp(v.stats.maxHp, R.toxicCombustion.damageOfMaxHpBp), crit: false, pen: BP, tags: { reaction: true } }, true);
      }
    }
    this.refreshStats(tgt);
  }

  // ------------------------------------------------------------ terminal

  private checkTerminal(): void {
    const playerUp = this.units.some((u) => u.side === 'player' && u.alive);
    const enemyUp = this.units.some((u) => u.side === 'enemy' && u.alive);
    let outcome: BattleOutcome | null = null;
    let reason: EndReason | null = null;
    if (!playerUp) {
      outcome = 'defeat';
      reason = enemyUp ? 'player_defeated' : 'simultaneous_ko';
    } else if (!enemyUp) {
      outcome = 'victory';
      reason = 'enemies_defeated';
    } else if (this.nowMs >= this.ot.hardLimitMs) {
      outcome = 'defeat';
      reason = 'timeout';
    }
    if (!outcome || !reason) return;
    if (outcome === 'victory') {
      for (const u of this.units) {
        if (!u.alive || u.side !== 'player') continue;
        for (const a of u.abilities) if (a.def.trigger.type === 'victory') this.runActions(u, a.def, null);
      }
    }
    this.done = true;
    this.outcome = outcome;
    this.reason = reason;
    this.projectiles = [];
    this.emit({ t: this.nowMs, type: 'end', outcome, reason });
  }
}

/** Convenience: build and fully simulate a battle (instant resolution). */
export function simulate(setup: BattleSetup, opts: BattleOptions = {}): BattleResult {
  return new Battle(setup, opts).runToEnd();
}
