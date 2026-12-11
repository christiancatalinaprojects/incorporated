/**
 * Management skills and MP (MGT-001/002, QA MGT-01…03). All six branches are open to
 * every start; prerequisites: foundation → its specialization → that specialization's
 * advanced nodes; mastery needs all four advanced (D-016). No ordinary refunds; unspent
 * MP banks; trees are finite (excess MP simply banks, also in endless).
 */
import { clone, type Company } from './company';
import { SKILLS } from './corporate';
import { mpAvailable } from './finance';

export function canBuySkill(c: Company, skillId: string): { ok: boolean; reason?: string; cost?: number } {
  const s = SKILLS.get(skillId);
  if (!s) return { ok: false, reason: 'unknown_skill' };
  if (c.skills.includes(skillId)) return { ok: false, reason: 'owned' };
  const missing = s.prerequisites.filter((p) => !c.skills.includes(p));
  if (missing.length) return { ok: false, reason: `requires ${missing.join(', ')}` };
  if (mpAvailable(c) < s.cost) return { ok: false, reason: 'not_enough_mp', cost: s.cost };
  return { ok: true, cost: s.cost };
}

export function buySkill(c: Company, skillId: string): { ok: boolean; company: Company; reason?: string } {
  const check = canBuySkill(c, skillId);
  if (!check.ok) return { ok: false, company: c, reason: check.reason };
  const next = clone(c);
  next.skills.push(skillId);
  next.mp.spent += check.cost!;
  return { ok: true, company: next };
}

/** Total MP to complete one branch (2 + 2×4 + 4×6 + 10 = 44 at the starting hypothesis). */
export function branchCost(branch: string): number {
  return [...SKILLS.values()].filter((s) => s.branch === branch).reduce((sum, s) => sum + s.cost, 0);
}
