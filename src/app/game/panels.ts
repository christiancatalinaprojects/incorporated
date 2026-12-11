/**
 * Management panels (Personnel, Inventory, Corporate) and the always-visible dashboard.
 * Pure HTML builders; actions are `data-act` buttons handled by the game controller.
 */
import { BP } from '../../sim/core/fixed';
import { ALL_PROFILES, isRanged } from '../../sim/combat/weapons';
import { findEmployee, payrollCapacityOf, workforceCapOf, type Company, type GearInstance } from '../../sim/company/company';
import { GEAR, TRAITS, SIGNATURES, MASTERY_UPGRADES } from '../../sim/company/content';
import { POLICIES, ASSETS, SKILLS } from '../../sim/company/corporate';
import { salaryOf, type Employee } from '../../sim/company/employee';
import { forecast, mpAvailable, inEmergency } from '../../sim/company/finance';
import { feeFor, resaleValue, upgradeCost } from '../../sim/company/gear';
import { canBuySkill } from '../../sim/company/management';
import { canPromote, masteryReady, nextRank } from '../../sim/company/progression';
import { severanceFor, strikeLabel } from '../../sim/company/discipline';
import { incidentChanceBp } from '../../sim/run/events';
import type { RunState } from '../../sim/run/run';
import { assetName, deptName, effectText, esc, gearName, masteryName, money, pct, persName, planName, policyName, rankName, skillName, specName, traitName, traitPolarity } from './fmt';

export function dashboard(run: RunState): string {
  const c = run.company;
  const f = forecast(c);
  const util = f.utilizationBp;
  const utilClass = util > 15000 ? 'bad' : util > 10000 ? 'warn' : 'ok';
  const loan = c.debts.find((d) => d.status === 'active');
  return `
  <aside class="dash" aria-label="Company dashboard">
    <div class="dash-title">${esc(c.name)}</div>
    <div class="dash-sub">${specName(c.management)} · ${planName(c.healthPlan)}</div>
    <dl class="kv">
      <dt>Floor</dt><dd><strong>${Math.max(c.floor, 0)}</strong> / 50 · Act ${Math.max(1, c.act)}</dd>
      <dt>Cash</dt><dd class="cash">${money(c.ledger.balance)}</dd>
      <dt>Payroll owed</dt><dd>${money(f.accrued)} <span class="dim">+ ${money(f.projected)} projected</span></dd>
      <dt>Capacity</dt><dd><span class="meter ${utilClass}" style="--v:${Math.min(100, util / 200)}%"></span> ${pct(util)} of ${money(payrollCapacityOf(c))}</dd>
      <dt>Staff</dt><dd>${c.employees.length} / ${workforceCapOf(c)}</dd>
      <dt>MP</dt><dd>${mpAvailable(c)}</dd>
      <dt>Incident risk</dt><dd>${pct(incidentChanceBp(c))}/floor</dd>
      ${loan ? `<dt>Loan</dt><dd class="warn-t">${money(loan.repayment)} due F${loan.dueFloor}</dd>` : ''}
      ${inEmergency(c) ? `<dt>Status</dt><dd class="bad-t">EMERGENCY</dd>` : ''}
    </dl>
    ${run.buffs.length ? `<div class="buffs">${run.buffs.map((b) => `<span class="chip">${esc(b.stat.replace(/Bp$/, ''))} ${b.value >= 0 ? '+' : '−'}${Math.abs(b.value / 100)}% · ${b.battles} fight${b.battles > 1 ? 's' : ''}</span>`).join('')}</div>` : ''}
    ${run.delayed.length ? `<div class="delayed"><strong>Coming up:</strong>${run.delayed.map((d) => `<div>F${d.dueFloor}: ${esc(d.text)}</div>`).join('')}</div>` : ''}
  </aside>`;
}

const hpBar = (bp: number) => `<span class="hp"><span style="width:${Math.max(2, bp / 100)}%"></span></span>`;

function employeeCard(c: Company, e: Employee, canManage: boolean): string {
  const gearCell = (slot: 'weapon' | 'outfit' | 'accessory') => {
    const id = e.slots[slot];
    const inst = id ? c.gear.find((g) => g.instanceId === id) : null;
    return `<div class="slot"><span class="slot-l">${slot}</span>${inst ? `${esc(gearName(inst.defId))}${inst.upgrade ? ` +${inst.upgrade}` : ''}${canManage ? ` <button class="mini" data-act="unequip" data-arg="${inst.instanceId}" title="Unequip (free)">✕</button>` : ''}` : '<span class="dim">empty</span>'}</div>`;
  };
  const offers = e.pendingLevelOffers;
  const promo = canPromote(e) ? nextRank(e) : null;
  return `
  <article class="emp">
    <header><strong>${esc(e.name)}</strong> <span class="dim">${e.uniqueId ? '★ Unique · ' : ''}${deptName(e.department)} · ${persName(e.personality)}</span></header>
    <div class="emp-row">Lv ${e.level} ${rankName(e.rank)} ${e.mastery.path ? `· Mastery ${e.mastery.rank}` : ''} · ${money(salaryOf(e))}/act</div>
    <div class="emp-row">HP ${hpBar(e.hpBp)} ${pct(e.hpBp)} ${e.strikes ? `<span class="strike">${esc(strikeLabel(e.strikes))}</span>` : ''}</div>
    <div class="traits">${e.traits.map((t) => `<span class="trait ${traitPolarity(t)}" title="${esc((TRAITS.get(t)?.effects ?? SIGNATURES.get(t)?.effects ?? []).map((x) => effectText(x as never)).join('; '))}">${esc(traitName(t))}</span>`).join('')}</div>
    <div class="slots">${gearCell('weapon')}${gearCell('outfit')}${gearCell('accessory')}</div>
    ${
      canManage && offers.length
        ? `<div class="offer"><strong>Level ${offers[0]!.level} — choose one:</strong>${offers[0]!.choices
            .map((p, i) => `<button class="pick ${p.rarity}" data-act="level" data-arg="${e.id}|${offers[0]!.offerId}|${i}"><span class="rar">${p.rarity}</span> ${esc(p.label)}</button>`)
            .join('')}${offers.length > 1 ? `<span class="dim">+${offers.length - 1} more</span>` : ''}</div>`
        : ''
    }
    ${
      canManage && e.mastery.pendingOffer
        ? `<div class="offer"><strong>Mastery rank ${e.mastery.pendingOffer.rank}:</strong>${e.mastery.pendingOffer.choices.map((ch) => `<button class="pick" data-act="mastery" data-arg="${e.id}|${ch}">${esc(masteryName(ch))}${ch.endsWith('-V') ? ' (capstone)' : ''}</button>`).join('')}</div>`
        : ''
    }
    ${
      canManage
        ? `<div class="emp-actions">
      ${promo ? `<button data-act="promote" data-arg="${e.id}">Promote → ${rankName(promo)}</button>` : ''}
      ${masteryReady(e) && !e.mastery.pendingOffer ? `<button data-act="startMastery" data-arg="${e.id}">Mastery training</button>` : ''}
      ${c.employees.length > 1 ? `<button class="danger" data-act="dismiss" data-arg="${e.id}" title="Severance ${money(severanceFor(c, e))}">Dismiss (${money(severanceFor(c, e))})</button>` : ''}
    </div>`
        : ''
    }
  </article>`;
}

export function personnel(run: RunState, canManage: boolean): string {
  const c = run.company;
  return `<div class="cards">${c.employees.map((e) => employeeCard(c, e, canManage)).join('')}</div>
  ${c.alumni.length ? `<details class="alumni"><summary>Former employees (${c.alumni.length})</summary>${c.alumni.map((a) => `<div>${esc(a.name)} — ${a.status}</div>`).join('')}</details>` : ''}`;
}

function gearRow(c: Company, g: GearInstance, canManage: boolean, maintenance: boolean): string {
  const def = GEAR.get(g.defId)!;
  const holder = g.location.kind === 'slot' ? findEmployee(c, g.location.employeeId) : null;
  const up = upgradeCost(g, holder ?? undefined, c);
  const eligible = c.employees.filter((e) => e.id !== holder?.id);
  return `<tr>
    <td><span class="rarity ${def.rarity}">${def.rarity}</span> ${esc(def.name)}${g.upgrade ? ` <strong>+${g.upgrade}</strong>` : ''}</td>
    <td>${def.slot}${def.family ? ` · ${def.family.toLowerCase()}` : ''}</td>
    <td class="small">${weaponSummary(g.defId)}${def.mods.slice(0, 3).map((m) => esc(effectText(m as never))).join('<br>')}</td>
    <td>${holder ? esc(holder.name) : '<span class="dim">inventory</span>'}</td>
    <td class="actions">${
      canManage
        ? `<select data-equip="${g.instanceId}" aria-label="Equip ${esc(def.name)}"><option value="">Equip to…</option>${eligible.map((e) => `<option value="${e.id}">${esc(e.name)} (${money(feeFor(g.defId, e, c))})</option>`).join('')}</select>
       ${maintenance && up !== null ? `<button data-act="upgrade" data-arg="${g.instanceId}">Upgrade ${money(up)}</button>` : ''}
       <button data-act="sell" data-arg="${g.instanceId}">Sell ${money(resaleValue(g, c))}</button>`
        : ''
    }</td></tr>`;
}

/** Weapon basics from its combat profile: damage per hit, attack interval, reach. */
export function weaponSummary(defId: string): string {
  const w = ALL_PROFILES.get(defId);
  if (!w) return '';
  const reach = isRanged(w) ? `ranged (${w.behavior})` : `melee (${w.behavior})`;
  const extra = [w.hits && w.hits > 1 ? `${w.hits} hits` : '', w.splashRadius ? 'splash' : '', w.cleave ? 'cleave' : '', w.knockback ? 'knockback' : ''].filter(Boolean).join(', ');
  return `${w.baseDamage} dmg / ${(w.intervalMs / 1000).toFixed(1)}s · ${reach}${extra ? ` · ${extra}` : ''} · ${w.scaling === 'power' ? 'Power' : 'Int'}<br>`;
}

export function inventory(run: RunState, canManage: boolean): string {
  const c = run.company;
  const maintenance = run.phase === 'maintenance';
  const rows = [...c.gear].sort((a, b) => (a.location.kind === b.location.kind ? (a.defId < b.defId ? -1 : 1) : a.location.kind === 'inventory' ? -1 : 1));
  return `${maintenance ? '<p class="note">Maintenance Closet: upgrades available on this floor.</p>' : '<p class="note dim">Upgrades are only available at the Maintenance Closet. Unequipping is always free; equipping charges a transfer fee.</p>'}
  <div class="scroll"><table class="grid"><thead><tr><th>Item</th><th>Slot</th><th>Effects</th><th>Holder</th><th></th></tr></thead>
  <tbody>${rows.map((g) => gearRow(c, g, canManage, maintenance)).join('') || '<tr><td colspan="5" class="dim">No equipment.</td></tr>'}</tbody></table></div>`;
}

export function corporate(run: RunState, canManage: boolean): string {
  const c = run.company;
  const branches = [...new Set([...SKILLS.values()].map((s) => s.branch))].sort();
  const list = (ids: string[], name: (id: string) => string, effects: (id: string) => unknown[]) =>
    ids.length ? `<ul class="plain">${ids.map((id) => `<li><strong>${esc(name(id))}</strong> <span class="dim small">${effects(id).slice(0, 3).map((e) => esc(effectText(e as never))).join(' · ')}</span></li>`).join('')}</ul>` : '<p class="dim">None yet.</p>';
  return `<div class="corp">
    <section><h3>Assets (${c.assets.length})</h3>${list(c.assets, assetName, (id) => ASSETS.get(id)?.effects ?? [])}</section>
    <section><h3>Policies (${c.policies.length})</h3>${list(c.policies, policyName, (id) => POLICIES.get(id)?.effects ?? [])}</section>
    <section class="wide"><h3>Management skills · ${mpAvailable(c)} MP available</h3>
      <div class="branches">${branches
        .map(
          (b) => `<div class="branch"><div class="branch-h">${esc(b.replace(/^BRANCH-/, '').replace(/-/g, ' ').toLowerCase())}</div>${[...SKILLS.values()]
            .filter((s) => s.branch === b)
            .sort((x, y) => x.index - y.index)
            .map((s) => {
              const owned = c.skills.includes(s.id);
              const can = canBuySkill(c, s.id);
              return `<button class="skill ${owned ? 'owned' : ''}" ${owned || !canManage || !can.ok ? 'disabled' : ''} data-act="skill" data-arg="${s.id}" title="${esc(s.effects.map((e) => effectText(e as never)).join('; '))}${!owned && !can.ok && can.reason ? ` — ${esc(can.reason)}` : ''}">${owned ? '✔ ' : ''}${esc(skillName(s.id))} <span class="dim">${s.cost} MP</span></button>`;
            })
            .join('')}</div>`,
        )
        .join('')}</div>
    </section></div>`;
}

export { MASTERY_UPGRADES, BP };
