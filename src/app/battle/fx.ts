/**
 * Event → presentation table (D-105). One entry per battle event type says what the player
 * sees and hears: floating text, particles, screen shake, flashes, banners and sounds.
 * New visuals are added here as data; layers just play what this table asks for. The mapped
 * type makes the compiler insist every event type has an entry (null = nothing to show).
 */
import type { Battle, BattleEvent, UnitState } from '../../sim/combat/battle';
import type { Sfx } from '../game/sfx';
import type { RenderOptions } from './view';

export type BannerStyle = 'phase' | 'telegraph' | 'boss' | 'arena' | 'info';

export interface FloaterSpec { unit: string; text: string; color: string; size: number; dy?: number }
export interface ParticleSpec { unit: string; kind: 'spark' | 'puff' | 'plus' | 'ring'; color: string; n: number }

export interface Fx {
  floaters: FloaterSpec[];
  particles: ParticleSpec[];
  /** Screen shake strength in pixels (0 = none). Ignored with Reduced Motion. */
  shake: number;
  /** Brief full-screen tint. Ignored with Reduced Motion. */
  flash: string | null;
  banner: { text: string; style: BannerStyle } | null;
  sfx: Sfx[];
  /** Units to flash white this frame (hit reaction). */
  hitUnits: string[];
}

export interface FxContext {
  battle: Battle;
  opts: RenderOptions;
  unit(key: string): UnitState | undefined;
  /** True at most once per `ms` for this key (keeps busy fights readable). */
  throttle(key: string, ms: number): boolean;
}

type Rule<E> = ((e: E, c: FxContext) => Partial<Fx>) | null;
type Table = { [K in BattleEvent['type']]: Rule<Extract<BattleEvent, { type: K }>> };

const isPlayer = (key: string) => key.startsWith('player:');

export const FX_TABLE: Table = {
  attack: null,
  hit: (e, c) => ({
    hitUnits: [e.tgt],
    floaters: c.opts.showAllNumbers || e.big || e.crit ? [{ unit: e.tgt, text: e.crit ? `${e.amount}!` : String(e.amount), color: e.crit ? '#ffd43b' : '#fff', size: e.crit ? 26 : e.big ? 20 : 14 }] : [],
    particles: e.crit || e.big ? [{ unit: e.tgt, kind: 'spark', color: e.crit ? '#ffd43b' : '#ffffff', n: e.crit ? 10 : 5 }] : [],
    shake: e.crit ? 5 : e.big ? 2 : 0,
    sfx: [e.crit ? 'crit' : 'hit'],
  }),
  heal: (e, c) => ({
    floaters: c.opts.showAllNumbers || e.big ? [{ unit: e.tgt, text: `+${e.amount}`, color: '#69db7c', size: e.big ? 20 : 14 }] : [],
    particles: e.big ? [{ unit: e.tgt, kind: 'plus', color: '#69db7c', n: 4 }] : [],
    sfx: e.big ? ['heal'] : [],
  }),
  barrier: (e) => ({ particles: [{ unit: e.tgt, kind: 'ring', color: '#74c0fc', n: 1 }] }),
  ko: (e) => ({
    floaters: [{ unit: e.unit, text: 'KO!', color: '#ff6b6b', size: 28 }],
    particles: [{ unit: e.unit, kind: 'puff', color: '#dee2e6', n: 8 }],
    shake: isPlayer(e.unit) ? 6 : 4,
    flash: isPlayer(e.unit) ? 'rgba(201,42,42,0.18)' : null,
    sfx: ['ko'],
  }),
  prevented_ko: (e) => ({ floaters: [{ unit: e.unit, text: 'NOT TODAY!', color: '#74c0fc', size: 18, dy: -20 }] }),
  revive: (e) => ({ floaters: [{ unit: e.unit, text: 'REHIRED!', color: '#74c0fc', size: 22 }], particles: [{ unit: e.unit, kind: 'ring', color: '#74c0fc', n: 1 }] }),
  ability: (e, c) => (c.opts.showAllNumbers || c.throttle(`ab:${e.src}`, 1500) ? { floaters: [{ unit: e.src, text: e.name, color: '#e7f5ff', size: 15, dy: -40 }] } : {}),
  status: null,
  reaction: null, // grouped per moment by groupReactions() below
  knockback: (e) => ({ shake: 1, particles: [{ unit: e.tgt, kind: 'puff', color: '#ced4da', n: 3 }] }),
  intercept: (e, c) => (c.throttle(`ic:${e.guard}`, 1200) ? { floaters: [{ unit: e.guard, text: 'BLOCKED', color: '#a5d8ff', size: 14, dy: -20 }] } : {}),
  overtime: (e) => ({ banner: { text: e.level >= 3 ? 'OVERTIME — NO MORE HEALING' : `OVERTIME ${e.level}`, style: 'info' }, shake: 2 }),
  announce: (e) => ({
    banner: { text: e.style === 'telegraph' ? `⚠ ${e.text}` : e.text, style: e.style },
    shake: e.style === 'phase' ? 4 : 0,
    flash: e.style === 'telegraph' ? 'rgba(201,42,42,0.12)' : null,
    sfx: e.style === 'telegraph' ? ['telegraph'] : e.style === 'phase' ? ['phase'] : [],
  }),
  summon: (e) => ({ floaters: [{ unit: e.unit, text: 'REINFORCEMENTS!', color: '#ffd43b', size: 18, dy: -20 }], particles: [{ unit: e.unit, kind: 'puff', color: '#ffe066', n: 6 }], sfx: ['summon'] }),
  end: (e) => ({
    banner: { text: e.outcome === 'victory' ? 'QUARTERLY TARGETS MET' : e.reason === 'timeout' ? 'MEETING RAN OVER — DEFEAT' : 'DEFEAT', style: 'info' },
    sfx: [e.outcome === 'victory' ? 'victory' : 'defeat'],
  }),
};

const empty = (): Fx => ({ floaters: [], particles: [], shake: 0, flash: null, banner: null, sfx: [], hitUnits: [] });

/** Run a batch of events through the table and merge the results. */
export function fxFor(events: BattleEvent[], c: FxContext): Fx {
  const out = empty();
  for (const e of events) {
    const rule = FX_TABLE[e.type] as Rule<BattleEvent>;
    if (!rule) continue;
    merge(out, rule(e, c));
  }
  merge(out, groupReactions(events, c));
  out.sfx = [...new Set(out.sfx)]; // one of each sound per batch
  return out;
}

function merge(out: Fx, p: Partial<Fx>): void {
  if (p.floaters) out.floaters.push(...p.floaters);
  if (p.particles) out.particles.push(...p.particles);
  if (p.sfx) out.sfx.push(...p.sfx);
  if (p.hitUnits) out.hitUnits.push(...p.hitUnits);
  if (p.shake) out.shake = Math.max(out.shake, p.shake);
  if (p.flash) out.flash = p.flash;
  if (p.banner) out.banner = p.banner;
}

/** Same reaction on many units at once → one "NAME ×N" label (readability, D-021/D-024). */
function groupReactions(events: BattleEvent[], c: FxContext): Partial<Fx> {
  const groups = new Map<string, string[]>();
  for (const e of events) if (e.type === 'reaction') groups.set(e.reaction, [...(groups.get(e.reaction) ?? []), e.tgt]);
  const floaters: FloaterSpec[] = [];
  const particles: ParticleSpec[] = [];
  for (const [reaction, targets] of groups) {
    if (!c.throttle(`rx:${reaction}`, 900)) continue;
    floaters.push({ unit: targets[0]!, text: reaction.replace(/_/g, ' ').toUpperCase() + (targets.length > 1 ? ` ×${targets.length}` : ''), color: '#ffa94d', size: 18, dy: -20 });
    for (const t of targets.slice(0, 4)) particles.push({ unit: t, kind: 'spark', color: '#ffa94d', n: 4 });
  }
  return { floaters, particles };
}
