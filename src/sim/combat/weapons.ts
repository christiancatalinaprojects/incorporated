/** Weapon combat profile registry (first-pass M1 data, TUNABLE). */
import data from '../../../content/authored/combat-weapons.v1.json';
import type { Department, WeaponProfile } from './types';

export const WEAPONS: ReadonlyMap<string, WeaponProfile> = new Map(
  (data.weapons as WeaponProfile[]).map((w) => [w.id, w]),
);

export const UNARMED: Readonly<Record<Department, WeaponProfile>> = data.unarmed as Record<Department, WeaponProfile>;

/** Weapons + unarmed profiles, for family lookups. */
export const ALL_PROFILES: ReadonlyMap<string, WeaponProfile> = new Map([
  ...WEAPONS,
  ...Object.values(UNARMED).map((w) => [w.id, w] as const),
]);

export function weaponFor(dept: Department, weaponId: string | null): WeaponProfile {
  if (weaponId === null) return UNARMED[dept];
  const w = WEAPONS.get(weaponId);
  if (!w) throw new Error(`weapon ${weaponId} has no combat profile yet`);
  return w;
}

export function isRanged(w: WeaponProfile): boolean {
  return w.range >= 200;
}
