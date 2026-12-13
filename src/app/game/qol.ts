/**
 * Quality-of-life helpers (M8 QoL pass, D-098…D-101): status strip, the fixed primary action,
 * leave-floor reminders, gear comparison, payday reserve warnings, roster sorting, the run
 * summary and the glossary. Presentation only: everything here reads state and never changes it.
 */
import combatCfg from '../../../content/config/combat.v1.json';
import { ALL_PROFILES, UNARMED } from '../../sim/combat/weapons';
import { PROFICIENCY, type Department } from '../../sim/combat/types';
import { payrollCapacityOf, workforceCapOf, type Company } from '../../sim/company/company';
import { GEAR, SIGNATURES, TRAITS, type GearSlot } from '../../sim/company/content';
import { SKILLS } from '../../sim/company/corporate';
import { salaryOf, type Employee } from '../../sim/company/employee';
import { forecast, inEmergency, mpAvailable } from '../../sim/company/finance';
import { upgradeCost } from '../../sim/company/gear';
import { canBuySkill } from '../../sim/company/management';
import { canPromote } from '../../sim/company/progression';
import { incidentChanceBp } from '../../sim/run/events';
import type { RunState } from '../../sim/run/run';
import type { FightLog } from '../../sim/meta/profile';
import { CATALOG, deptName, effectText, esc, gearName, money, pct, planName, specName, traitName } from './fmt';

const PROF_BONUS_BP = (combatCfg as { formulas: { proficiencyBonusBp: number } }).formulas.proficiencyBonusBp;
const SLOTS: GearSlot[] = ['weapon', 'outfit', 'accessory'];
export const tip = (text: string) => ` data-tip="${esc(text)}"`;

// ---------------------------------------------------------------- payday

/** Next payday: the act's bill, due after the boss on the next multiple-of-5 floor. */
export function paydayInfo(run: RunState): { amount: number; floors: number; short: boolean } {
  const c = run.company;
  const f = forecast(c);
  const floor = Math.max(0, c.floor);
  let target = floor === 0 ? 5 : Math.ceil(floor / 5) * 5;
  if (floor > 0 && floor % 5 === 0 && run.phase === 'elevator') target += 5; // this act's payday is behind us
  const amount = f.accrued + f.projected;
  return { amount, floors: target - floor, short: c.ledger.balance < amount };
}

/** A warning if spending `cost` would leave less cash than the next payday needs. */
export function reserveWarning(run: RunState, cost: number): string | null {
  if (cost <= 0) return null;
  const p = paydayInfo(run);
  const left = run.company.ledger.balance - cost;
  if (left >= p.amount) return null;
  return `This leaves ${money(left)}, but the next payday needs about ${money(p.amount)}${p.floors ? ` in ${p.floors} floor${p.floors > 1 ? 's' : ''}` : ''}. If you can't cover it, the company goes into a financial emergency.`;
}

// ---------------------------------------------------------------- status strip

export function statusStrip(run: RunState): string {
  const c = run.company;
  const f = forecast(c);
  const util = f.utilizationBp;
  const utilClass = util > 15000 ? 'bad' : util > 10000 ? 'warn' : 'ok';
  const pay = paydayInfo(run);
  const loan = c.debts.find((d) => d.status === 'active');
  const item = (cls: string, body: string, t: string) => `<span class="st ${cls}"${tip(t)} tabindex="0">${body}</span>`;
  return `<div class="strip" aria-label="Company status">
    <span class="st name"><span class="dash-title">${esc(c.name)}</span></span>
    ${item('', `🏢 <b>${Math.max(c.floor, 0)}</b>/50 · Act ${Math.max(1, c.act)}`, `Floor ${Math.max(c.floor, 0)} of 50. Every 5th floor is a boss; payday follows each boss win. ${specName(c.management)} · ${planName(c.healthPlan)}.`)}
    ${item('cash', `💵 ${money(c.ledger.balance)}`, 'Cash on hand.')}
    ${item(pay.short ? 'warn' : '', `📅 Payday ${money(pay.amount)} · ${pay.floors ? `in ${pay.floors} floor${pay.floors > 1 ? 's' : ''}` : 'this floor'}`, `Salary owed so far ${money(f.accrued)}, plus about ${money(f.projected)} more for the rest of the act. It's due after this act's boss.${pay.short ? ' You are currently short.' : ''}`)}
    ${item('', `👥 ${c.employees.length}/${workforceCapOf(c)}`, 'Employees / workforce cap. Everyone employed fights; there is no bench.')}
    ${item('', `<span class="meter ${utilClass}" style="--v:${Math.min(100, util / 200)}%"></span> ${pct(util)}`, `Payroll capacity used: ${pct(util)} of ${money(payrollCapacityOf(c))} per act. Above 100% you pay surcharges.`)}
    ${item('', `⭐ ${mpAvailable(c)} MP`, 'Management points, spent on company skills in the Company tab.')}
    ${item('', `⚠ ${pct(incidentChanceBp(c))}`, 'Chance of a workplace incident on each floor.')}
    ${loan ? item('warn', `🏦 ${money(loan.repayment)} F${loan.dueFloor}`, `Loan repayment of ${money(loan.repayment)} due on floor ${loan.dueFloor}. Missing it bankrupts the company immediately.`) : ''}
    ${inEmergency(c) ? item('bad', '🚨 Emergency', 'Financial emergency: sell items to cover what you owe, or declare bankruptcy.') : ''}
    ${run.buffs.map((b) => item('chip', `${b.value >= 0 ? '▲' : '▼'} ${esc(b.stat.replace(/Bp$/, ''))}`, `${b.stat.replace(/Bp$/, '')} ${b.value >= 0 ? '+' : '−'}${Math.abs(b.value / 100)}% for ${b.battles} more fight${b.battles > 1 ? 's' : ''}.`)).join('')}
    ${run.delayed.map((d) => item('chip', `⏳ F${d.dueFloor}`, d.text)).join('')}
  </div>`;
}

// ---------------------------------------------------------------- primary action

export interface Primary { act: string; label: string; arg?: string }

/** The one main button for the current floor screen, always shown bottom-right (Enter presses it). */
export function primaryAction(run: RunState): Primary | null {
  switch (run.phase) {
    case 'elevator': return { act: 'ride', label: `Ride to floor ${run.company.floor + 1} ▸` };
    case 'incident': return { act: 'ack-incident', label: 'Noted ▸' };
    case 'encounter': return { act: 'start-battle', label: 'Start meeting ▸' };
    case 'report': return { act: 'continue-report', label: 'Continue ▸' };
    case 'eventResult':
    case 'shop':
    case 'policyVendor':
    case 'agency':
    case 'maintenance': return { act: 'leave', label: run.phase === 'eventResult' ? 'Continue ▸' : 'Leave ▸' };
    case 'payday': return { act: 'payday', label: 'Run payroll ▸' };
    case 'gameOver': return { act: 'menu', label: 'Back to menu ▸' };
    default: return null;
  }
}

// ---------------------------------------------------------------- leave-floor check

/** Things the player may have forgotten before moving on. Empty = nothing to mention. */
export function leaveReminders(run: RunState): string[] {
  const c = run.company;
  const out: string[] = [];
  const pending = c.employees.filter((e) => e.pendingLevelOffers.length || e.mastery.pendingOffer);
  if (pending.length) out.push(`Level-up choices waiting: ${pending.map((e) => e.name).join(', ')}.`);
  const promo = c.employees.filter((e) => canPromote(e));
  if (promo.length) out.push(`Can be promoted: ${promo.map((e) => e.name).join(', ')}.`);
  for (const slot of SLOTS) {
    const spare = c.gear.filter((g) => g.location.kind === 'inventory' && GEAR.get(g.defId)?.slot === slot).length;
    const empty = c.employees.filter((e) => !e.slots[slot]);
    if (spare && empty.length) out.push(`${spare} spare ${slot}${spare > 1 ? 's' : ''} in inventory while ${empty.map((e) => e.name).join(', ')} ${empty.length > 1 ? 'have' : 'has'} an empty ${slot} slot.`);
  }
  if (run.phase === 'maintenance') {
    const can = c.gear.filter((g) => {
      const holder = g.location.kind === 'slot' ? c.employees.find((e) => e.id === (g.location as { employeeId: string }).employeeId) : undefined;
      const cost = upgradeCost(g, holder, c);
      return cost !== null && cost <= c.ledger.balance;
    });
    if (can.length) out.push(`${can.length} item${can.length > 1 ? 's' : ''} can be upgraded here, and upgrades are only available at the Maintenance Closet.`);
  }
  if ([...SKILLS.values()].some((s) => !c.skills.includes(s.id) && canBuySkill(c, s.id).ok)) out.push(`You have ${mpAvailable(c)} MP and a company skill you can buy.`);
  const pay = paydayInfo(run);
  if (pay.short && pay.floors <= 2) out.push(`Payday (${money(pay.amount)}) is ${pay.floors ? `${pay.floors} floor${pay.floors > 1 ? 's' : ''}` : 'this floor'} away and you have ${money(c.ledger.balance)}.`);
  return out;
}

// ---------------------------------------------------------------- gear comparison

function statMods(defId: string | null): Map<string, number> {
  const m = new Map<string, number>();
  if (!defId) return m;
  for (const e of GEAR.get(defId)?.mods ?? []) {
    const x = e as unknown as { kind: string; stat?: string; value?: number; op?: string };
    if (x.kind !== 'stat' || !x.stat || typeof x.value !== 'number') continue;
    const key = x.op === 'pct' && !x.stat.endsWith('Bp') ? `${x.stat}%` : x.stat; // percent of a flat stat, shown as %
    m.set(key, (m.get(key) ?? 0) + x.value);
  }
  return m;
}

/** Rough damage per second for a weapon (or the department's unarmed attack), with proficiency. */
function dps(defId: string | null, dept: Department): number {
  const w = defId ? ALL_PROFILES.get(defId) : UNARMED[dept];
  if (!w) return 0;
  const base = (w.baseDamage * (w.hits ?? 1) * 1000) / w.intervalMs;
  return PROFICIENCY[dept].includes(w.family) ? (base * (10000 + PROF_BONUS_BP)) / 10000 : base;
}

export function proficientIn(defId: string, e: Employee): boolean {
  const w = ALL_PROFILES.get(defId);
  return !!w && PROFICIENCY[e.department].includes(w.family);
}

const statLabel = (s: string) => s.replace(/Bp$/, '').replace(/([A-Z])/g, ' $1').toLowerCase();

/** What changes if `defId` replaces whatever `e` has in that slot. score > 0 = better. */
export function gearDelta(c: Company, e: Employee, defId: string): { html: string; text: string; score: number } {
  const def = GEAR.get(defId);
  if (!def) return { html: '', text: '', score: 0 };
  const curInst = e.slots[def.slot] ? c.gear.find((g) => g.instanceId === e.slots[def.slot]) : null;
  const curDef = curInst?.defId ?? null;
  if (curDef === defId) return { html: '<span class="dim">same item</span>', text: 'same item', score: 0 };
  const parts: Array<{ t: string; v: number }> = [];
  if (def.slot === 'weapon') {
    const nw = ALL_PROFILES.get(defId);
    const cw = curDef ? ALL_PROFILES.get(curDef) : UNARMED[e.department as Department];
    const prof = proficientIn(defId, e) ? ' (proficient)' : '';
    if (nw?.behavior === 'heal' || cw?.behavior === 'heal') {
      // Healing weapons trade damage for support: a damage % would mislead.
      parts.push({ t: nw?.behavior === 'heal' ? `healer weapon${prof}` : 'replaces a healer weapon', v: 0 });
    } else {
      const a = dps(curDef, e.department as Department);
      const b = dps(defId, e.department as Department);
      const d = a > 0 ? Math.round(((b - a) / a) * 100) : 100;
      parts.push({ t: `${d >= 0 ? '+' : '−'}${Math.abs(d)}% base damage${prof}`, v: d });
      if (nw && cw && nw.scaling !== cw.scaling) parts.push({ t: `scales with ${nw.scaling === 'power' ? 'Power' : 'Int'}`, v: 0 });
    }
  }
  const now = statMods(curDef);
  const next = statMods(defId);
  for (const k of new Set([...now.keys(), ...next.keys()])) {
    const d = (next.get(k) ?? 0) - (now.get(k) ?? 0);
    if (!d) continue;
    const isBp = k.endsWith('Bp') || k.endsWith('%');
    parts.push({ t: `${d > 0 ? '+' : '−'}${isBp ? Math.abs(d / 100) + '%' : Math.abs(d)} ${statLabel(k.replace(/%$/, ''))}`, v: isBp ? d / 100 : d });
  }
  if (!parts.length) return { html: '<span class="dim">no stat change</span>', text: 'no stat change', score: 0 };
  const score = parts.reduce((s, p) => s + p.v, 0);
  return {
    html: parts.map((p) => (p.v === 0 ? `<span class="dim">• ${esc(p.t)}</span>` : `<span class="${p.v > 0 ? 'up' : 'down'}">${p.v > 0 ? '▲' : '▼'} ${esc(p.t)}</span>`)).join(' '),
    text: parts.map((p) => p.t).join(', '),
    score,
  };
}

/** "Fits" line and the best few comparisons for a shop offer or reward. */
export function gearFitBlock(c: Company, defId: string, limit = 3): string {
  const def = GEAR.get(defId);
  if (!def || !c.employees.length) return '';
  const fits = def.slot === 'weapon' ? c.employees.filter((e) => proficientIn(defId, e)) : [];
  const fitLine =
    def.slot === 'weapon'
      ? `<div class="fits small">${fits.length ? `Proficient: <b>${fits.map((e) => esc(e.name.split(' ')[0]!)).join(', ')}</b>` : '<span class="dim">No one is proficient (still usable)</span>'}</div>`
      : `<div class="fits small dim">Anyone can wear this</div>`;
  const ranked = c.employees.map((e) => ({ e, d: gearDelta(c, e, defId) })).sort((a, b) => b.d.score - a.d.score);
  const shown = ranked.slice(0, limit);
  const rest = ranked.slice(limit);
  return `${fitLine}<ul class="cmp">${shown.map(({ e, d }) => `<li><b>${esc(e.name.split(' ')[0]!)}</b> ${d.html}</li>`).join('')}</ul>${
    rest.length ? `<div class="small dim"${tip(rest.map(({ e, d }) => `${e.name}: ${d.text}`).join('\n'))} tabindex="0">+${rest.length} more…</div>` : ''
  }`;
}

// ---------------------------------------------------------------- sorting

export type RosterSort = 'default' | 'level' | 'salary' | 'department' | 'damage';
export function sortRoster(list: Employee[], by: RosterSort): Employee[] {
  const l = [...list];
  switch (by) {
    case 'level': return l.sort((a, b) => b.level - a.level || b.xp - a.xp);
    case 'salary': return l.sort((a, b) => salaryOf(b) - salaryOf(a));
    case 'department': return l.sort((a, b) => a.department.localeCompare(b.department) || b.level - a.level);
    case 'damage': return l.sort((a, b) => b.career.damage - a.career.damage);
    default: return l;
  }
}

export type GearSort = 'slot' | 'rarity' | 'price' | 'holder';
const RARITY_ORDER = ['common', 'uncommon', 'rare', 'legendary', 'mythic'];
export const rarityRank = (r?: string) => RARITY_ORDER.indexOf(r ?? 'common');

export function badges(c: Company, e: Employee): string {
  const b: string[] = [];
  if (e.pendingLevelOffers.length || e.mastery.pendingOffer) b.push(`<span class="badge lvl"${tip('A level-up or mastery choice is waiting below.')}>✦ Choice</span>`);
  if (canPromote(e)) b.push(`<span class="badge promo"${tip('Ready for promotion: stronger, with a higher salary.')}>⬆ Promote</span>`);
  for (const slot of SLOTS) {
    if (e.slots[slot]) continue;
    const spare = c.gear.some((g) => g.location.kind === 'inventory' && GEAR.get(g.defId)?.slot === slot);
    b.push(`<span class="badge ${spare ? 'slot' : 'slot dim'}"${tip(spare ? `Empty ${slot} slot, and you have a spare ${slot} in inventory.` : `Empty ${slot} slot.`)}>▢ ${slot}</span>`);
  }
  return b.join('');
}

// ---------------------------------------------------------------- run summary

export function runTimeline(run: RunState, fights: FightLog[]): string {
  type Ev = { floor: number; icon: string; text: string; key: number };
  const evs: Ev[] = [];
  let k = 0;
  for (const f of fights) {
    if (f.kind === 'standard' && f.outcome === 'victory') continue;
    const icon = f.kind === 'boss' ? '♛' : f.kind === 'elite' ? '☠' : '⚔';
    evs.push({ floor: f.floor, icon, text: `${f.kind === 'boss' ? 'Boss' : f.kind === 'elite' ? 'Elite' : 'Fight'} ${f.outcome === 'victory' ? 'won' : 'lost'} in ${(f.timeMs / 1000).toFixed(0)}s${f.kos ? ` · ${f.kos} knocked out` : ''}`, key: k++ });
  }
  const people = [...run.company.employees, ...run.company.alumni];
  for (const e of people) if (e.hireFloor > 1) evs.push({ floor: e.hireFloor, icon: '🤝', text: `Hired ${e.name} (${deptName(e.department)})`, key: k++ });
  const interesting = /^(.* was fired|Found |Acquired asset|Adopted policy|Payday could not|The Board|Run over|Corporate Expansion)/;
  for (const l of run.log) if (interesting.test(l.text)) evs.push({ floor: l.floor, icon: /fired|Run over|could not/.test(l.text) ? '📉' : /Found|Acquired|Adopted/.test(l.text) ? '🎁' : '🏁', text: l.text.replace(/^Run over: (.*)$/, (_m, r: string) => `Run over (${r.replace(/_/g, ' ')})`), key: k++ });
  evs.sort((a, b) => a.floor - b.floor || a.key - b.key);
  if (!evs.length) return '';
  const row = (e: Ev) => `<li><span class="tl-f">F${e.floor}</span> <span aria-hidden="true">${e.icon}</span> ${esc(e.text)}</li>`;
  const head = evs.slice(0, 18);
  const more = evs.slice(18);
  return `<section class="timeline"><h3>Timeline</h3><ol>${head.map(row).join('')}</ol>${more.length ? `<details><summary>${more.length} more</summary><ol>${more.map(row).join('')}</ol></details>` : ''}</section>`;
}

export function staffSummary(run: RunState): string {
  const people = [...run.company.employees, ...run.company.alumni].filter((e) => e.career.battles > 0).sort((a, b) => b.career.damage - a.career.damage);
  if (!people.length) return '';
  const top = people[0]!;
  const max = Math.max(1, top.career.damage);
  return `<section class="staff-sum"><h3>Employee of the run: ${esc(top.name)}</h3>
    <div class="scroll"><table class="grid"><thead><tr><th>Employee</th><th>Damage</th><th>Healing</th><th>KOs taken</th><th>Fights</th><th>Status</th></tr></thead><tbody>${people
      .map((e) => `<tr><td>${esc(e.name)}</td><td><span class="bar" style="--w:${Math.round((e.career.damage / max) * 100)}%"></span> ${e.career.damage}</td><td>${e.career.healing}</td><td>${e.career.knockouts}</td><td>${e.career.battles}</td><td>${e.status === 'employed' ? 'Employed' : e.status === 'fired' ? '<span class="bad-t">Fired</span>' : 'Dismissed'}</td></tr>`)
      .join('')}</tbody></table></div></section>`;
}

// ---------------------------------------------------------------- glossary

export interface GlossaryEntry { term: string; group: string; text: string }

const MECHANICS: Array<[string, string]> = [
  ['Payday', 'Salaries pile up on every floor. The act\'s bill is due after its boss (every 5th floor). If you can\'t pay, the company goes into a financial emergency.'],
  ['Payroll capacity', 'How much salary your company supports per act. Going over 100% adds surcharges to payday.'],
  ['Financial emergency', 'You owe more than you have. Only selling items is allowed until it\'s covered; otherwise you declare bankruptcy and the run ends.'],
  ['Loan', 'Borrowed cash with a repayment due on a set floor. Missing the repayment bankrupts the company immediately.'],
  ['Strikes', 'An employee knocked out in a fight gets one strike (Written Warning → Called to Office → PIP). The fourth strike gets them fired.'],
  ['Health plan', 'Decides how much HP employees recover after fights, and whether knocked-out staff are rehired on the spot.'],
  ['Level', 'Earned with XP from fights. Each level offers a choice of upgrades for that employee.'],
  ['Rank', 'Intern → Associate → Manager → Director. Promotion is your choice once the level is reached; it makes them stronger and raises their salary.'],
  ['Mastery', 'From level 10, training in a department path. Each mastery rank offers a choice; rank V is a capstone.'],
  ['MP', 'Management points, spent on company-wide skills in the Company tab.'],
  ['Formation', 'Front, middle and back rows. Rows are picked automatically unless you set one, and your choice is kept for later fights.'],
  ['Proficiency', 'Each department is trained in certain weapon families and deals extra damage with them. Anyone can still use any weapon.'],
  ['Transfer fee', 'Equipping an item costs a small fee. Unequipping is always free.'],
  ['Upgrades', 'Weapons and outfits can be upgraded to +3 at the Maintenance Closet. Accessories can\'t be upgraded.'],
  ['Elite', 'A tougher optional rival squad with a premium reward. Losing an elite fight ends the run.'],
  ['Boss', 'Every 5th floor. Bosses have phases, telegraphed attacks and summons. Losing ends the run; winning triggers payday.'],
  ['Incident risk', 'Chance per floor of a random workplace incident. Some traits and policies raise or lower it.'],
  ['Workforce cap', 'The most employees you can have at once. Everyone employed fights; there is no bench.'],
  ['Assets & policies', 'Permanent company upgrades from shops, rewards and events.'],
  ['Overtime', 'Long fights escalate: damage rises over time so every fight ends.'],
  ['Reputation', 'Earned every run. Spend it at Corporate HQ on research, which adds new content to future runs (never permanent stat boosts).'],
  ['Difficulty tiers', 'Win a run to unlock the next tier. Higher tiers are harder and pay more reputation.'],
  ['Challenge modifiers', 'Optional rules for a run. Modified runs are recorded separately.'],
  ['Corporate Expansion', 'After winning floor 50, keep climbing from floor 51 with no end.'],
];

let cache: GlossaryEntry[] | null = null;
export function glossary(): GlossaryEntry[] {
  if (cache) return cache;
  const fx = (effects: unknown[]) => effects.map((x) => effectText(x as never)).join('; ');
  const fam = (d: Department) => PROFICIENCY[d].map((f) => f.charAt(0) + f.slice(1).toLowerCase()).join(', ');
  cache = [
    ...MECHANICS.map(([term, text]) => ({ term, group: 'Rules', text })),
    ...(Object.keys(PROFICIENCY) as Department[]).map((d) => ({ term: deptName(d), group: 'Department', text: `Proficient with: ${fam(d)}.` })),
    ...CATALOG.specs.map((s) => ({ term: s.name, group: 'Management style', text: s.direction ?? '' })),
    ...CATALOG.plans.map((s) => ({ term: s.name, group: 'Health plan', text: (s.direction ?? '').replace(' (hypothesis)', '') })),
    ...CATALOG.personalities.map((s) => ({ term: s.name, group: 'Personality', text: s.direction ?? '' })),
    ...[...TRAITS.values()].map((t) => ({ term: traitName(t.id), group: 'Trait', text: fx(t.effects) })),
    ...[...SIGNATURES.values()].map((t) => ({ term: traitName(t.id), group: 'Signature trait', text: fx(t.effects) })),
  ].filter((e) => e.term && e.text);
  cache.sort((a, b) => (a.group === 'Rules' ? -1 : 0) - (b.group === 'Rules' ? -1 : 0) || a.term.localeCompare(b.term));
  return cache;
}

export function glossaryDialog(query: string): string {
  const q = query.trim().toLowerCase();
  const rows = glossary().filter((e) => !q || e.term.toLowerCase().includes(q) || e.text.toLowerCase().includes(q) || e.group.toLowerCase().includes(q));
  return `<div class="settings-dlg" role="dialog" aria-modal="true" aria-label="Glossary"><div class="win gloss">
    <div class="titlebar">📖 Glossary <button class="tb-btn" data-act="glossary-close" type="button">✕</button></div>
    <div class="set-body"><input id="gloss-q" type="search" placeholder="Search terms, traits, rules…" value="${esc(query)}" autocomplete="off">
    <div class="gloss-list">${rows.slice(0, 200).map((e) => `<div class="g-row"><div><b>${esc(e.term)}</b> <span class="g-group">${esc(e.group)}</span></div><div class="small">${esc(e.text)}</div></div>`).join('') || '<p class="dim">No matches.</p>'}</div></div></div></div>`;
}

export { traitName, gearName };
