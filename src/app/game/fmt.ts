/** Display helpers: plain dollars (D-051), names from the content catalogs, HTML escaping. */
import specSeeds from '../../../content/seeds/managementSpecs.json';
import planSeeds from '../../../content/seeds/healthPlans.json';
import envSeeds from '../../../content/seeds/environments.json';
import persSeeds from '../../../content/seeds/personalities.json';
import { ASSETS, POLICIES, SKILLS } from '../../sim/company/corporate';
import { GEAR, MASTERY_UPGRADES, SIGNATURES, TRAITS } from '../../sim/company/content';
import { ARCHETYPES, BOSSES } from '../../sim/run/enemies';

type Named = { id: string; name: string; direction?: string };
const byId = (rows: Named[]) => new Map(rows.map((r) => [r.id, r]));
const SPECS = byId(specSeeds as Named[]);
const PLANS = byId(planSeeds as Named[]);
const ENVS = byId(envSeeds as Named[]);
const PERS = byId(persSeeds as Named[]);

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Plain dollars with cents ($1,250.00); negative shown with a minus sign. */
export function money(cents: number): string {
  const neg = cents < 0;
  const a = Math.abs(cents);
  return `${neg ? '−' : ''}$${Math.floor(a / 100).toLocaleString('en-US')}.${String(a % 100).padStart(2, '0')}`;
}
export const pct = (bp: number) => `${Math.round(bp / 100)}%`;

export const specName = (id: string) => SPECS.get(id)?.name ?? id;
export const specBlurb = (id: string) => SPECS.get(id)?.direction ?? '';
export const planName = (id: string) => PLANS.get(id)?.name ?? POLICIES.get(id)?.name ?? id;
export const planBlurb = (id: string) => (PLANS.get(id)?.direction ?? '').replace(' (hypothesis)', '');
export const envName = (id: string) => ENVS.get(id)?.name ?? id;
export const persName = (id: string) => PERS.get(`PERS-${id}`)?.name ?? id.charAt(0) + id.slice(1).toLowerCase();
export const persBlurb = (id: string) => PERS.get(`PERS-${id}`)?.direction ?? '';
export const deptName = (d: string) => (d === 'IT' || d === 'HR' ? d : d.charAt(0) + d.slice(1).toLowerCase());
export const rankName = (r: string) => r.charAt(0).toUpperCase() + r.slice(1);
export const traitName = (id: string) => TRAITS.get(id)?.name ?? SIGNATURES.get(id)?.name ?? id;
export const traitPolarity = (id: string) => (SIGNATURES.has(id) ? 'signature' : (TRAITS.get(id)?.polarity ?? 'neutral'));
export const gearName = (id: string) => GEAR.get(id)?.name ?? id;
export const assetName = (id: string) => ASSETS.get(id)?.name ?? id;
export const policyName = (id: string) => POLICIES.get(id)?.name ?? id;
export const skillName = (id: string) => SKILLS.get(id)?.name ?? id;
export const masteryName = (id: string) => MASTERY_UPGRADES.get(id.replace(/-V$/, ''))?.name ?? id;
export const archetypeName = (id: string) => ARCHETYPES.get(id)?.name ?? id;
export const bossName = (id: string) => BOSSES.find((b) => b.id === id)?.name ?? id;
export const bossBlurb = (id: string) => BOSSES.find((b) => b.id === id)?.direction ?? '';

export const FLOOR_LABEL: Record<string, string> = {
  combat: 'Hostile Takeover',
  elite: 'Elite Rivals',
  boss: 'Boss Meeting',
  shop: 'Office Supply Store',
  event: 'Workplace Event',
  agency: 'Staffing Agency',
  maintenance: 'Maintenance Closet',
  policyVendor: 'Policy Consultant',
};
export const FLOOR_ICON: Record<string, string> = {
  combat: '⚔', elite: '☠', boss: '♛', shop: '🛒', event: '❓', agency: '📋', maintenance: '🔧', policyVendor: '📜',
};

/** Human-readable effect summary for tooltips/cards (first pass; M6 authors final copy). */
export function effectText(e: { kind: string; [k: string]: unknown }): string {
  const v = (n: unknown) => (typeof n === 'number' ? n : 0);
  const sign = (n: number) => (n >= 0 ? '+' : '−');
  const stat = (s: unknown) => String(s).replace(/Bp$/, '').replace(/([A-Z])/g, ' $1').toLowerCase();
  switch (e.kind) {
    case 'stat':
    case 'dyn':
    case 'snap': {
      const n = v(e.value);
      const isBp = String(e.stat).endsWith('Bp') || e.op === 'pct';
      return `${sign(n)}${isBp ? Math.abs(n / 100) + '%' : Math.abs(n)} ${stat(e.stat)}${e.kind === 'dyn' ? ' (situational)' : e.kind === 'snap' ? ' (conditional)' : ''}`;
    }
    case 'meta': {
      const n = v(e.value);
      const key = String(e.key);
      return `${sign(n)}${key.endsWith('Bp') ? Math.abs(n / 100) + '%' : Math.abs(n)} ${stat(key)}`;
    }
    case 'trigger':
      return `Special: ${String(e.name ?? 'triggered effect')}`;
    default:
      return e.kind;
  }
}

/** Raw catalog rows for the glossary (presentation only). */
export const CATALOG = { specs: [...SPECS.values()], plans: [...PLANS.values()], personalities: [...PERS.values()] };
