/**
 * Act generator (RUN-001/002, TECH-008, QA GEN-01/05). Layouts are constructed valid
 * by design — never generated-and-rejected:
 *   floors 1–4: ≥2 combat (standard or mandatory elite), ≥1 shop, the rest flexible;
 *   floor 5: boss. Board of Directors is fixed at floor 50.
 * Optional elites are side encounters and never count toward the required combats.
 */
import { Rng } from '../core/rng';
import envSeeds from '../../../content/seeds/environments.json';
import { ARCHETYPES, BOSSES, RUN } from './enemies';
import { META } from '../meta/catalog';

export type FloorType = 'combat' | 'elite' | 'shop' | 'event' | 'agency' | 'maintenance' | 'policyVendor' | 'boss';

export interface FloorPlan {
  floor: number;
  type: FloorType;
  archetypeId: string | null; // combat/elite
  optionalElite: string | null; // archetype for an optional side elite after this floor's primary encounter
}

export interface ActPlan {
  act: number;
  environment: string;
  bossId: string;
  repeat: number; // how many times this boss concept appeared before (rematch enhancement, M5)
  /** Endless (META-003): a second boss concept joining this act's boss meeting. */
  comboBossId?: string | null;
  floors: FloorPlan[];
}

const ENVS = (envSeeds as Array<{ id: string; act: number }>).sort((a, b) => a.act - b.act).map((e) => e.id);
const FINAL_BOSS = BOSSES.find((b) => b.fixedFinale)!.id;
const REGULAR_BOSSES = BOSSES.filter((b) => !b.fixedFinale).map((b) => b.id).sort();

export function environmentForAct(act: number): string {
  return ENVS[(act - 1) % ENVS.length]!;
}

/** Boss for an act: the Board at 50; otherwise prefer concepts not yet seen this run (all 13 reachable, OPEN-09). */
export function chooseBoss(rng: Rng, act: number, seen: readonly string[]): { bossId: string; repeat: number } {
  if (act === 10) return { bossId: FINAL_BOSS, repeat: seen.filter((s) => s === FINAL_BOSS).length };
  // Endless (act 11+): every concept, the Board included, can return as a rematch.
  const roster = act > 10 ? [...REGULAR_BOSSES, FINAL_BOSS].sort() : REGULAR_BOSSES;
  const fresh = roster.filter((b) => !seen.includes(b));
  const pool = fresh.length ? fresh : roster;
  const bossId = rng.pick(pool);
  return { bossId, repeat: seen.filter((s) => s === bossId).length };
}

export function generateAct(rng: Rng, act: number, seenBosses: readonly string[], eliteBonusBp = 0): ActPlan {
  const L = RUN.layout;
  const env = environmentForAct(act);
  const archetypes = [...ARCHETYPES.values()].filter((a) => a.environment === env).map((a) => a.id).sort();
  const pickArch = (used: Set<string>) => {
    const free = archetypes.filter((a) => !used.has(a));
    const id = rng.pick(free.length ? free : archetypes);
    used.add(id);
    return id;
  };
  // Slots 0..3 = floors 1..4 of the act.
  const types: FloorType[] = ['combat', 'combat', 'combat', 'combat'];
  if (act === 1) {
    // D-061: the run opens at the Staffing Agency (hire before the first fight), then a
    // shop and two fights in floors 2–4. Still ≥2 combat and ≥1 shop.
    types[0] = 'agency';
    types[1 + rng.int(3)] = 'shop';
    return finish(types);
  }
  const shopSlot = 1 + rng.int(3); // floor 2, 3 or 4
  types[shopSlot] = 'shop';
  const remaining = [1, 2, 3].filter((s) => s !== shopSlot);
  const secondCombat = remaining[rng.int(remaining.length)]!;
  const flexSlot = remaining.find((s) => s !== secondCombat)!;
  const fw = L.flexWeights as Record<string, number>;
  types[flexSlot] = rng.weighted(Object.keys(fw).sort() as FloorType[], (t) => fw[t]!)!;
  // Mandatory elite replaces one required combat from the configured act onward.
  const combatSlots = types.map((t, i) => (t === 'combat' ? i : -1)).filter((i) => i >= 0);
  if (act >= L.mandatoryEliteFromAct && rng.chanceBp(L.mandatoryEliteChanceBp + eliteBonusBp)) types[combatSlots[combatSlots.length - 1]!] = 'elite';
  return finish(types);

  function finish(types: FloorType[]): ActPlan {
    const used = new Set<string>();
    const firstFloor = (act - 1) * 5 + 1;
    const floors: FloorPlan[] = types.map((type, i) => ({
      floor: firstFloor + i,
      type,
      archetypeId: type === 'combat' || type === 'elite' ? pickArch(used) : null,
      optionalElite: null,
    }));
    // Optional elite (D-058: roughly every other act) attached to a non-boss floor.
    if (act >= L.optionalEliteFromAct && rng.chanceBp(L.optionalEliteChanceBp + eliteBonusBp)) {
      const host = floors[1 + rng.int(3)]!;
      host.optionalElite = pickArch(used);
    }
    const boss = chooseBoss(rng, act, seenBosses);
    floors.push({ floor: firstFloor + 4, type: 'boss', archetypeId: pickArch(used), optionalElite: null });
    // Endless boss combinations (META-003): from the configured act, every other boss meeting adds a second concept.
    const E = META.endless;
    let comboBossId: string | null = null;
    if (act >= E.comboFromAct && (act - E.comboFromAct) % E.comboEveryActs === 0) comboBossId = rng.pick(REGULAR_BOSSES.filter((b) => b !== boss.bossId));
    return { act, environment: env, bossId: boss.bossId, repeat: boss.repeat, floors, comboBossId };
  }
}

export function validateAct(plan: ActPlan): string[] {
  const errors: string[] = [];
  const pre = plan.floors.slice(0, 4);
  if (plan.floors.length !== 5) errors.push('act must have 5 floors');
  if (plan.floors[4]?.type !== 'boss') errors.push('floor 5 must be the boss');
  if (pre.filter((f) => f.type === 'combat' || f.type === 'elite').length < 2) errors.push('needs ≥2 combat floors before the boss');
  if (!pre.some((f) => f.type === 'shop')) errors.push('needs ≥1 shop');
  if (plan.act === 10 && plan.bossId !== FINAL_BOSS) errors.push('act 10 boss must be the Board of Directors');
  if (plan.act < 10 && plan.bossId === FINAL_BOSS) errors.push('Board of Directors only at floor 50 in a standard run');
  return errors;
}
