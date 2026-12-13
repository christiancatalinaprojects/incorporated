/**
 * Unlockable catalog (META-001, D-085). Deterministic, data-driven:
 *  - the initial ~40% per category, stratified by rarity/polarity so every department,
 *    all 16 weapon families, both trait polarities and the core health plans are present;
 *  - the remaining content split into ordered research batches (cheaper/common first).
 * Mythics are boss drops and never locked. Enemies always use the full catalog.
 */
import { GEAR, TRAITS, UNIQUES } from '../company/content';
import { ASSETS, POLICIES } from '../company/corporate';
import meta from '../../../content/config/meta.v1.json';
import achievementData from '../../../content/authored/achievements.v1.json';

export const META = meta;
export type Category = 'weapons' | 'outfits' | 'accessories' | 'traits' | 'uniques' | 'assets' | 'policies' | 'cosmetics';
const RARITY_ORDER = ['common', 'uncommon', 'rare', 'legendary'];
const SHARE = META.initialShareBp;

/** Spread-pick `share` of a sorted list (every k-th item), deterministic. */
function spread<T>(items: T[], shareBp: number): { keep: T[]; rest: T[] } {
  const keep: T[] = [];
  const rest: T[] = [];
  items.forEach((x, i) => (Math.floor(((i + 1) * shareBp) / 10000) > Math.floor((i * shareBp) / 10000) ? keep : rest).push(x));
  return { keep, rest };
}

interface Split { initial: string[]; locked: string[] }

function byRarity(ids: Array<{ id: string; rarity: string }>): Split {
  const initial: string[] = [];
  const locked: string[] = [];
  for (const r of RARITY_ORDER) {
    const group = ids.filter((x) => x.rarity === r).map((x) => x.id).sort();
    const s = spread(group, SHARE);
    initial.push(...s.keep);
    locked.push(...s.rest);
  }
  return { initial, locked };
}

function computeSplits(): Record<Category, Split> {
  const gear = [...GEAR.values()].filter((g) => g.rarity !== 'mythic');
  // Weapons: one common per family guarantees all 16 families; other rarities stratified.
  const weapons = gear.filter((g) => g.slot === 'weapon');
  const wInit: string[] = [];
  const wLocked: string[] = [];
  const families = [...new Set(weapons.map((w) => w.family!))].sort();
  for (const f of families) {
    const commons = weapons.filter((w) => w.family === f && w.rarity === 'common').map((w) => w.id).sort();
    wInit.push(commons[0]!);
    wLocked.push(...commons.slice(1));
  }
  const higher = byRarity(weapons.filter((w) => w.rarity !== 'common'));
  // keep the overall weapon share near 40%: higher rarities contribute the remainder
  wInit.push(...higher.initial.slice(0, Math.max(0, Math.round((weapons.length * SHARE) / 10000) - wInit.length)));
  wLocked.push(...higher.initial.slice(Math.max(0, Math.round((weapons.length * SHARE) / 10000) - (wInit.length - 0))), ...higher.locked);
  const dedupe = (s: Split): Split => ({ initial: [...new Set(s.initial)], locked: [...new Set(s.locked)].filter((x) => !s.initial.includes(x)) });

  const traitSplit: Split = { initial: [], locked: [] };
  for (const pol of ['positive', 'negative', 'situational']) {
    const s = spread([...TRAITS.values()].filter((t) => t.polarity === pol).map((t) => t.id).sort(), SHARE);
    traitSplit.initial.push(...s.keep);
    traitSplit.locked.push(...s.rest);
  }
  const uniqueSplit: Split = { initial: [], locked: [] };
  const depts = [...new Set([...UNIQUES.values()].map((u) => u.department))].sort();
  for (const d of depts) {
    const ids = [...UNIQUES.values()].filter((u) => u.department === d).map((u) => u.id).sort();
    uniqueSplit.initial.push(...ids.slice(0, 2));
    uniqueSplit.locked.push(...ids.slice(2));
  }
  const pols = [...POLICIES.values()];
  const core = pols.filter((p) => p.primaryHealthPlan).map((p) => p.id);
  const polRest = spread(pols.filter((p) => !p.primaryHealthPlan).map((p) => p.id).sort(), SHARE);
  const achCos = new Set((achievementData.achievements as Array<{ cosmetic?: string }>).map((a) => a.cosmetic).filter(Boolean) as string[]);
  const cos = (META.cosmetics as Array<{ id: string }>).map((c) => c.id);
  return {
    weapons: dedupe({ initial: wInit, locked: wLocked }),
    outfits: byRarity(gear.filter((g) => g.slot === 'outfit')),
    accessories: byRarity(gear.filter((g) => g.slot === 'accessory')),
    traits: traitSplit,
    uniques: uniqueSplit,
    assets: byRarity([...ASSETS.values()]),
    policies: { initial: [...core, ...polRest.keep], locked: polRest.rest },
    // Cosmetics: starters are free; achievement rewards are earned there; the rest come from Brand research.
    cosmetics: { initial: META.initialCosmetics, locked: cos.filter((c) => !META.initialCosmetics.includes(c) && !achCos.has(c)) },
  };
}

export const SPLITS = computeSplits();

export interface ResearchNode { id: string; dept: string; index: number; cost: number; unlocks: string[]; requiresAchievement: string | null }

/** Research nodes: each department's locked content, cheapest rarity first, cut into its node count. */
function computeNodes(): ResearchNode[] {
  const out: ResearchNode[] = [];
  for (const dept of META.research as Array<{ id: string; categories: string[]; nodes: number }>) {
    const pool = dept.categories.flatMap((c) => SPLITS[c as Category].locked);
    const per = Math.ceil(pool.length / dept.nodes);
    for (let i = 0; i < dept.nodes; i++) {
      const id = `${dept.id}:${i + 1}`;
      out.push({
        id, dept: dept.id, index: i + 1,
        cost: META.researchCosts[Math.min(i, META.researchCosts.length - 1)]!,
        unlocks: pool.slice(i * per, (i + 1) * per),
        requiresAchievement: (META.researchAchievementGates as Record<string, string>)[id] ?? null,
      });
    }
  }
  return out;
}

export const RESEARCH_NODES = computeNodes();

/** Everything not initially available and not unlocked yet (presented to the run as a locked list). */
export function lockedContent(unlocked: readonly string[]): string[] {
  const have = new Set(unlocked);
  return (Object.keys(SPLITS) as Category[]).filter((c) => c !== 'cosmetics').flatMap((c) => SPLITS[c].locked).filter((id) => !have.has(id)).sort();
}

export function catalogStats(): Record<Category, { initial: number; total: number }> {
  return Object.fromEntries((Object.keys(SPLITS) as Category[]).map((c) => [c, { initial: SPLITS[c].initial.length, total: SPLITS[c].initial.length + SPLITS[c].locked.length }])) as Record<Category, { initial: number; total: number }>;
}
