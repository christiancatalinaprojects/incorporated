/**
 * Lab/bench presets built from the real company layer: procedural employees with
 * traits, act-scaled levels, level-up picks and random gear. Enemy archetypes come in
 * M5; until then the rival is another generated company of the same act.
 */
import { Rng } from '../core/rng';
import type { Preset } from '../combat/teams';
import type { BattleSetup } from '../combat/types';
import { GEAR, type GearSlot } from './content';
import { buildBattleTeam, createCompany, type Company } from './company';
import { addGear, equip } from './gear';
import { generateCandidate, hire } from './recruit';
import { promote, canPromote } from './progression';

export function generatedCompany(seed: number, act: number, size: number, label: string): Company {
  let c = createCompany({ name: label, management: 'SPEC-ENTREPRENEUR', healthPlan: 'HPLAN-STARTUP-HEALTH-PLAN', seed, startFunds: 1_000_000, workforceCap: 8 });
  c = { ...c, act, floor: act * 5 - 4 };
  for (let i = 0; i < size; i++) {
    const g = generateCandidate(c);
    const h = hire(g.company, g.candidate, { free: true });
    if (h.ok) c = h.company;
  }
  // Promote as far as level allows (lab convenience; real runs need player approval).
  for (const e of c.employees) while (canPromote(c.employees.find((x) => x.id === e.id)!)) c = promote(c, e.id).company;
  // Random gear, rarity loosely scaled by act; never Mythic.
  const rng = Rng.fromSeed(seed, 'equipment');
  const maxRarity = act >= 8 ? 4 : act >= 5 ? 3 : act >= 3 ? 2 : 1;
  const order = ['common', 'uncommon', 'rare', 'legendary'];
  const pool = (slot: GearSlot) => [...GEAR.values()].filter((g) => g.slot === slot && g.rarity !== 'mythic' && order.indexOf(g.rarity) < maxRarity + 1).map((g) => g.id).sort();
  for (const e of c.employees) {
    for (const slot of ['weapon', 'outfit', 'accessory'] as GearSlot[]) {
      if (slot !== 'weapon' && rng.chanceBp(3500)) continue; // some empty slots
      const options = pool(slot).filter((id) => !c.gear.some((x) => x.defId === id));
      const a = addGear(c, rng.pick(options), 'lab', null);
      if (!a.ok || !a.instanceId) continue;
      const q = equip(a.company, a.instanceId, e.id);
      c = q.ok ? q.company : a.company;
    }
  }
  return c;
}

const make = (act: number, size: number, enemySize: number): Preset => ({
  id: `gen-act${act}`,
  label: `Generated companies, Act ${act} (${size} v ${enemySize})`,
  description: `Procedural employees with traits, act ${act} levels, level-up picks and random gear on both sides.`,
  build: (seed): BattleSetup => {
    const p = generatedCompany(seed * 2 + 1, act, size, 'Your Company');
    const e = generatedCompany(seed * 2 + 2, act, enemySize, 'Rival Firm');
    return { seed, label: `Generated Act ${act}`, player: buildBattleTeam(p), enemy: buildBattleTeam(e).map((u) => ({ ...u, id: `R${u.id}` })), playerCash: 50_000, enemyCash: 50_000 };
  },
});

export const GENERATED_PRESETS: Preset[] = [make(1, 4, 4), make(4, 5, 5), make(7, 6, 6), make(10, 8, 8)];
