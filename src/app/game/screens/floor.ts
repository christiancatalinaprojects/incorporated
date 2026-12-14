/**
 * Floor screens (pure views, D-102): HTML for each run phase. They read state and return
 * markup; they never touch the DOM, storage or the simulation.
 */
import type { UnitSpec } from '../../../sim/combat/types';
import { workforceCapOf, type Company } from '../../../sim/company/company';
import { GEAR } from '../../../sim/company/content';
import { ASSETS, POLICIES } from '../../../sim/company/corporate';
import { hireCost, salaryOf, type Employee } from '../../../sim/company/employee';
import { emergencyOptions, forecast } from '../../../sim/company/finance';
import { agencyHireCost, rerollCost } from '../../../sim/company/shop';
import { BOSS_DEFS, ELITE_DEFS, eliteFor, eliteName } from '../../../sim/run/enemies';
import { EVENTS, choiceAvailable, choiceCost } from '../../../sim/run/events';
import * as R from '../../../sim/run/run';
import type { RunState } from '../../../sim/run/run';
import type { FightLog } from '../../../sim/meta/profile';
import eventSeeds from '../../../../content/seeds/events.json';
import { FLOOR_ICON, FLOOR_LABEL, archetypeName, assetName, bossBlurb, bossName, deptName, effectText, envName, esc, gearName, money, pct, persName, policyName, rankName, traitName, traitPolarity } from '../fmt';
import { inventory, weaponSummary } from '../panels';
import { gearFitBlock, paydayInfo, runTimeline, staffSummary, tip } from '../qol';
import { defeatExplanation } from '../hints';
import type { UiState } from './types';

const EVENT_TEXT = new Map((eventSeeds as Array<{ id: string; direction: string }>).map((e) => [e.id, e.direction]));

export interface FloorView {
  ui: UiState;
  fights: FightLog[];
}

export function floorScreen(run: RunState, v: FloorView): string {
  const c = run.company;
  switch (run.phase) {
    case 'elevator': {
      const p = R.nextFloorPreview(run);
      const t = p.plan?.type ?? 'combat';
      const actStart = p.floor % 5 === 1;
      return `<div class="floor elevator">
        <h2>🛗 Elevator</h2>
        ${actStart && p.plan ? `<div class="act-card"><div class="act-h">Act ${Math.ceil(p.floor / 5)} · ${esc(envName(p.environment ?? ''))}</div><div>This act's boss: <strong>${esc(p.bossName ?? '???')}</strong> <span class="dim">— ${esc(bossBlurb(p.bossId ?? ''))}</span></div>${p.bossId ? `<ul class="threats-inline">${(BOSS_DEFS[p.bossId]?.threats ?? []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</div>` : ''}
        <div class="next">
          <div class="next-icon">${FLOOR_ICON[t]}</div>
          <div><div class="next-h">Next: Floor ${p.floor} — ${FLOOR_LABEL[t]}</div>
          ${p.plan?.archetypeId && t !== 'boss' ? `<div>Opponents: <strong>${esc(archetypeName(p.plan.archetypeId))}</strong></div>` : ''}
          ${t === 'boss' ? `<div class="warn-t">Boss fight. Losing ends the run. Payday follows a win.</div>` : ''}
          ${p.plan?.optionalElite ? `<div class="dim">An optional elite challenge will be offered on this floor.</div>` : ''}
          <div class="dim small">Incident risk this floor: ${pct(p.incidentRiskBp)}. Payroll for this floor accrues when you arrive.</div></div>
        </div>
        ${pendingCount(c) ? `<p class="note">You have ${pendingCount(c)} pending level-up/mastery choice(s) in <button class="linkish" data-act="tab" data-arg="team">Team</button>.</p>` : ''}
      </div>`;
    }
    case 'incident':
      return `<div class="floor"><h2>⚠ Workplace Incident</h2><p class="incident">${esc(run.incidentText ?? '')}</p></div>`;
    case 'encounter':
    case 'eliteOffer': {
      const b = run.phase === 'encounter' ? run.battle! : R.eliteOfferBattle(run)!;
      const arch = b.archetypeId;
      const kind = b.kind;
      const enemy: UnitSpec[] = R.enemyFor(run, b);
      const eliteId = kind === 'elite' ? eliteFor(arch, b.seed) : null;
      const title = kind === 'boss' ? `♛ Boss: ${bossName(b!.bossId!)}${(b.repeat ?? 0) > 0 ? ' (Rematch)' : ''}` : kind === 'elite' ? `☠ Elite: ${archetypeName(arch)} — ${eliteName(eliteId!)}` : `⚔ ${archetypeName(arch)}`;
      const threats = kind === 'boss' ? (BOSS_DEFS[b.bossId!]?.threats ?? []) : eliteId ? (ELITE_DEFS[eliteId]?.threats ?? []) : [];
      return `<div class="floor encounter">
        <h2>${esc(title)}</h2>
        ${kind === 'boss' ? `<p class="dim">${esc(bossBlurb(b!.bossId!))}</p>` : ''}
        ${threats.length ? `<div class="threats"><strong>Known threats</strong><ul>${threats.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${(b.repeat ?? 0) > 0 ? '<div class="warn-t small">Rematch: tougher, with an extra trick.</div>' : ''}</div>` : ''}
        ${kind !== 'standard' ? '<p class="warn-t">Losing this fight ends the run.</p>' : ''}
        <div class="versus">
          <div><h3>Your team <span class="dim small">(formation)</span></h3>${formationList(c)}</div>
          <div class="vs">VS</div>
          <div><h3>Opponents</h3>${rosterList(enemy.map((u) => ({ name: u.name, dept: u.department, level: u.level, rank: u.rank, hp: 10000, weapon: u.weaponId ? gearName(u.weaponId) : 'Unarmed' })))}</div>
        </div>
        <p class="dim small">Rows are automatic unless you set one. Combat plays itself; speed never changes the result.</p>
        ${run.phase === 'encounter' ? '' : `<p>Win for a premium reward choice. You can decline safely.</p><button class="primary" data-act="elite-yes">Accept the challenge</button> <button data-act="elite-no">Decline</button>`}
      </div>`;
    }
    case 'report':
      return reportView(run);
    case 'rewards':
      return `<div class="floor"><h2>🏆 Choose a reward</h2><div class="choices">${run.rewardChoices
        .map((ch) => `<div class="choice-wrap"><button class="choice" data-act="claim" data-arg="${ch.awardId}"><div class="choice-h">${ch.kind === 'gear' ? `<span class="rarity ${GEAR.get(ch.id!)?.rarity}">${GEAR.get(ch.id!)?.rarity}</span> ${esc(gearName(ch.id!))}` : ch.kind === 'asset' ? 'Random company asset' : 'Random company policy'}</div><div class="dim small">${ch.kind === 'gear' ? GEAR.get(ch.id!)?.slot : 'Corporate upgrade'}</div></button>${ch.kind === 'gear' ? `<div class="cmp-box">${gearFitBlock(c, ch.id!)}</div>` : ''}</div>`)
        .join('')}</div></div>`;
    case 'event': {
      const def = EVENTS.get(run.eventId!)!;
      return `<div class="floor event"><h2>❓ ${esc(def.name)}</h2><p class="dim">${esc(EVENT_TEXT.get(def.id) ?? '')}</p>
        <div class="choices">${def.choices
          .map((ch) => {
            const av = choiceAvailable(c, ch);
            const cost = choiceCost(c, ch);
            return `<button class="choice" data-act="choose-event" data-arg="${ch.id}" ${av.ok ? '' : 'disabled'}><div class="choice-h">${esc(ch.label)}${cost ? ` <span class="price">${money(cost)}</span>` : ''}</div>
            <ul class="odds">${ch.outcomes.map((o) => `<li><strong>${pct(o.chanceBp)}</strong> ${esc(o.text)}</li>`).join('')}</ul>${av.ok ? '' : `<div class="bad-t small">${esc(av.reason ?? '')}</div>`}</button>`;
          })
          .join('')}</div></div>`;
    }
    case 'eventResult': {
      const cand = run.eventCandidate;
      return `<div class="floor"><h2>Outcome</h2><p class="outcome">${esc(run.eventOutcome?.text ?? '')}</p>${(run.eventOutcome?.log ?? []).map((l) => `<p class="dim">${esc(l)}</p>`).join('')}
        ${cand ? `<div class="cand">${candidateCard(cand)}<button data-act="hire-event" ${c.employees.length >= workforceCapOf(c) ? 'disabled' : ''}>Hire for ${money(hireCost(cand))}</button></div>` : ''}</div>`;
    }
    case 'shop':
    case 'policyVendor': {
      const shop = c.shop!;
      const pay = paydayInfo(run);
      const sortKey = v.ui.shopSort;
      const offers = shop.offers
        .filter((o) => !v.ui.hideUnaffordable || o.sold || o.kind === 'none' || o.price <= c.ledger.balance)
        .slice()
        .sort((a, b) => {
          if (sortKey === 'price') return a.price - b.price;
          if (sortKey === 'slot') return String(a.id ? GEAR.get(a.id)?.slot ?? a.kind : a.kind).localeCompare(String(b.id ? GEAR.get(b.id)?.slot ?? b.kind : b.kind));
          if (sortKey === 'rarity') return rarityIdx(b.id) - rarityIdx(a.id);
          return a.slot - b.slot;
        });
      return `<div class="floor shop"><h2>${run.phase === 'shop' ? '🛒 Office Supply Store' : '📜 Policy Consultant'}</h2>
        <div class="shop-tools small"><label>Sort <select data-ui="shopSort">${(['shelf', 'price', 'slot', 'rarity'] as const).map((v) => `<option value="${v}" ${v === sortKey ? 'selected' : ''}>${v === 'shelf' ? 'Shelf order' : v[0]!.toUpperCase() + v.slice(1)}</option>`).join('')}</select></label>
        <label><input type="checkbox" data-ui="hideUnaffordable" ${v.ui.hideUnaffordable ? 'checked' : ''}> Hide what I can't afford</label>
        <span class="grow"></span><span${tip('Cash you can spend while still covering the next payday.')} tabindex="0">Safe to spend: <b class="${pay.short ? 'bad-t' : 'ok-t'}">${money(Math.max(0, c.ledger.balance - pay.amount))}</b></span></div>
        <div class="offers">${offers
          .map((o) => {
            if (o.kind === 'none' || !o.id) return `<div class="offer-card empty">Sold out</div>`;
            const name = o.kind === 'gear' ? gearName(o.id) : o.kind === 'asset' ? assetName(o.id) : policyName(o.id);
            const r = o.kind === 'gear' ? GEAR.get(o.id)?.rarity : '';
            const eats = !o.sold && o.price <= c.ledger.balance && c.ledger.balance - o.price < pay.amount;
            const fx = o.kind === 'asset' ? ASSETS.get(o.id)?.effects : o.kind === 'policy' ? POLICIES.get(o.id)?.effects : null;
            return `<div class="offer-card ${o.sold ? 'sold' : ''}"><div class="offer-kind">${o.kind}${o.kind === 'gear' ? ` · ${GEAR.get(o.id)?.slot}` : ''}</div><div class="offer-name">${r ? `<span class="rarity ${r}">${r}</span> ` : ''}${esc(name)}</div>
              ${o.kind === 'gear' && !o.sold ? `<div class="small">${weaponSummary(o.id)}${(GEAR.get(o.id)?.mods ?? []).slice(0, 3).map((m) => esc(effectText(m as never))).join(' · ')}</div>${gearFitBlock(c, o.id)}` : fx ? `<div class="small dim">${fx.slice(0, 3).map((m) => esc(effectText(m as never))).join(' · ')}</div>` : ''}
              <button data-act="buy" data-arg="${o.slot}" ${o.sold || o.price > c.ledger.balance ? 'disabled' : ''}${eats ? tip('Buying this leaves less than the next payday needs.') : ''}>${o.sold ? 'Sold' : `${eats ? '⚠ ' : ''}${money(o.price)}`}</button></div>`;
          })
          .join('')}</div>
        <div class="row">${run.phase === 'shop' ? `<button data-act="reroll-shop" ${rerollCost(c) > c.ledger.balance ? 'disabled' : ''}>↻ Restock (${money(rerollCost(c))})</button>` : ''}
</div></div>`;
    }
    case 'agency': {
      const ag = c.agency!;
      return `<div class="floor agency"><h2>📋 Staffing Agency</h2><p class="dim">Staff ${c.employees.length}/${workforceCapOf(c)}. New hires add to payroll from the next floor.</p>
        <div class="cands">${ag.candidates
          .map((cand) => `<div class="cand">${candidateCard(cand)}${ag.hired.includes(cand.id) ? '<span class="ok-t">Hired</span>' : `<button data-act="hire-agency" data-arg="${cand.id}" ${c.employees.length >= workforceCapOf(c) || agencyHireCost(c, cand) > c.ledger.balance ? 'disabled' : ''}>Hire for ${money(agencyHireCost(c, cand))}</button>`}</div>`)
          .join('')}</div>
</div>`;
    }
    case 'maintenance':
      return `<div class="floor"><h2>🔧 Maintenance Closet</h2><p>Upgrade equipment here (also from the Team tab while you're on this floor).</p>${inventory(run, true, v.ui.gearSort)}</div>`;
    case 'payday': {
      const f = forecast(c);
      return `<div class="floor payday"><h2>💰 Payday</h2><p>The act's payroll is due: <strong>${money(f.accrued)}</strong>. Cash on hand: ${money(c.ledger.balance)}.</p>
        ${c.debts.some((d) => d.status === 'active' && d.dueFloor <= c.floor) ? '<p class="warn-t">A loan repayment is also due now.</p>' : ''}
</div>`;
    }
    case 'emergency': {
      const opts = emergencyOptions(c);
      const owed = c.liabilities.reduce((s, l) => s + l.amount, 0);
      return `<div class="floor emergency"><h2 class="bad-t">🚨 Financial Emergency</h2><p>Mandatory obligations of <strong>${money(owed)}</strong> can't be covered (cash ${money(c.ledger.balance)}). Only liquidation is allowed until this is resolved.</p>
        <div class="scroll"><table class="grid"><thead><tr><th>Item</th><th>Sale value</th><th></th></tr></thead><tbody>${opts.map((o) => `<tr><td>${esc(gearName(o.defId))}</td><td>${money(o.net)}</td><td><button data-act="em-sell" data-arg="${o.instanceId}">Sell</button></td></tr>`).join('') || '<tr><td colspan="3" class="dim">Nothing left to sell.</td></tr>'}</tbody></table></div>
        <div class="row"><button data-act="em-retry">Try to pay</button><span class="grow"></span><button class="danger" data-act="em-giveup">Declare bankruptcy</button></div></div>`;
    }
    case 'gameOver':
    case 'victory':
      return endView(run, v.fights);
  }
}

export function floorType(run: RunState): string {
  if (run.phase === 'encounter') return run.battle?.kind === 'standard' ? 'combat' : (run.battle?.kind ?? 'combat');
  return run.plan?.floors.find((f) => f.floor === run.company.floor)?.type ?? 'combat';
}
export function pendingCount(c: Company): number {
  return c.employees.reduce((s, e) => s + e.pendingLevelOffers.length + (e.mastery.pendingOffer ? 1 : 0), 0);
}
function rosterList(units: Array<{ name: string; dept: string; level: number; rank: string; hp: number; weapon: string }>): string {
  return `<ul class="roster">${units.map((u) => `<li><strong>${esc(u.name)}</strong> <span class="dim">${deptName(u.dept)} · Lv ${u.level} ${rankName(u.rank)}</span><br><span class="small">${esc(u.weapon)} · HP ${pct(u.hp)}</span></li>`).join('')}</ul>`;
}
function candidateCard(e: Employee): string {
  return `<div><strong>${esc(e.name)}</strong>${e.uniqueId ? ' ★' : ''} <span class="dim">${deptName(e.department)} · ${persName(e.personality)} · Lv ${e.level}</span></div>
  <div class="small">${money(salaryOf(e))}/act salary</div><div class="traits">${e.traits.map((t) => `<span class="trait ${traitPolarity(t)}">${esc(traitName(t))}</span>`).join('')}</div>`;
}
function reportView(run: RunState): string {
  const r = run.lastResult!;
  const mine = r.units.filter((u) => u.side === 'player');
  const maxDmg = Math.max(1, ...mine.map((u) => u.damageDealt));
  const best = (k: 'damageDealt' | 'healingDone' | 'prevented') => mine.reduce((a, b) => (b[k] > a[k] ? b : a), mine[0]!);
  const mvp = best('damageDealt');
  const healer = best('healingDone');
  const wall = best('prevented');
  const highlights = [
    mvp && mvp.damageDealt > 0 ? `💥 <b>${esc(mvp.name)}</b> dealt the most damage (${mvp.damageDealt}${mvp.kills ? `, ${mvp.kills} takedown${mvp.kills > 1 ? 's' : ''}` : ''}).` : '',
    healer && healer.healingDone > 0 ? `💚 <b>${esc(healer.name)}</b> healed ${healer.healingDone}.` : '',
    wall && wall.prevented > 0 ? `🛡 <b>${esc(wall.name)}</b> blocked ${wall.prevented}.` : '',
  ].filter(Boolean);
  const kos = mine.filter((u) => u.knockedOut);
  const rows = mine
    .map((u) => `<tr class="${u.knockedOut ? 'ko' : ''}"><td>${esc(u.name)}</td><td><span class="hp"><span style="width:${Math.max(2, Math.round((u.endHp / Math.max(1, u.maxHp)) * 100))}%"></span></span> ${u.endHp}/${u.maxHp}</td><td><span class="bar" style="--w:${Math.round((u.damageDealt / maxDmg) * 100)}%"></span> ${u.damageDealt}</td><td>${u.healingDone || '—'}</td><td>${u.prevented || '—'}</td><td>${u.kills || '—'}</td><td>${u.knockedOut ? (u.revived ? 'KO (rehired)' : '<span class="bad-t">KO · strike</span>') : '—'}</td></tr>`)
    .join('');
  const recent = run.log.filter((l) => l.floor === run.company.floor).slice(-6);
  const levelUps = pendingCount(run.company);
  return `<div class="floor report"><h2>${r.outcome === 'victory' ? '✅ Meeting adjourned — victory' : '❌ Defeat'} <span class="dim small">${(r.timeMs / 1000).toFixed(1)}s</span></h2>
    ${highlights.length ? `<div class="highlights">${highlights.map((h) => `<div>${h}</div>`).join('')}</div>` : ''}
    ${kos.length ? `<p class="warn-t small">Knocked out: ${kos.map((u) => esc(u.name)).join(', ')}.</p>` : ''}
    <div class="scroll"><table class="grid recap"><thead><tr><th>Employee</th><th>HP left</th><th>Damage</th><th>Healing</th><th>Blocked</th><th>Takedowns</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${recent.length ? `<ul class="plain small">${recent.map((l) => `<li>${esc(l.text)}</li>`).join('')}</ul>` : ''}
    ${levelUps ? `<p class="note">${levelUps} level-up choice${levelUps > 1 ? 's' : ''} waiting in <button class="linkish" data-act="tab" data-arg="team">Team</button>.</p>` : ''}
</div>`;
}
export function logView(run: RunState): string {
  return `<div class="log">${[...run.log].reverse().map((l) => `<div><span class="dim">F${l.floor}</span> ${esc(l.text)}</div>`).join('') || '<p class="dim">Nothing yet.</p>'}</div>`;
}
function formationList(c: Company): string {
  return `<ul class="roster">${c.employees
    .map((e) => {
      const row = c.formation?.[e.id] ?? 'auto';
      const weapon = e.slots.weapon ? gearName(c.gear.find((g) => g.instanceId === e.slots.weapon)!.defId) : 'Unarmed';
      return `<li><strong>${esc(e.name)}</strong> <span class="dim">${deptName(e.department)} · Lv ${e.level} ${rankName(e.rank)}</span>
      <select class="row-sel" data-formation="${e.id}" aria-label="Formation row for ${esc(e.name)}">${(['auto', 'front', 'mid', 'back'] as const).map((r) => `<option value="${r}" ${r === row ? 'selected' : ''}>${r === 'auto' ? 'Auto' : r[0]!.toUpperCase() + r.slice(1)}</option>`).join('')}</select>
      <br><span class="small">${esc(weapon)} · HP ${pct(e.hpBp)}</span></li>`;
    })
    .join('')}</ul>`;
}

function rarityIdx(id: string | null | undefined): number {
  return ['common', 'uncommon', 'rare', 'legendary', 'mythic'].indexOf(id ? GEAR.get(id)?.rarity ?? '' : '');
}

function endView(run: RunState, fights: FightLog[]): string {
  const s = run.stats;
  const won = run.phase === 'victory';
  const why = won ? null : defeatExplanation(run);
  return `<div class="floor end"><h2>${won ? '🏆 Corporate domination achieved!' : run.endless ? `📉 Corporate Expansion ended on floor ${run.company.floor}` : '📉 Company dissolved'}</h2>
    <p>${won ? 'You overruled the Board of Directors on floor 50.' : esc(why!.headline)}</p>
    ${why && why.details.length ? `<div class="explain"><strong>What happened</strong><ul>${why.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>` : ''}
    ${why && why.tips.length ? `<div class="explain tips"><strong>Janet's notes for next time</strong><ul>${why.tips.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>` : ''}
    <div class="end-grid"><div>
    <dl class="kv"><dt>Floor reached</dt><dd>${run.company.floor}</dd><dt>Fights won</dt><dd>${s.battlesWon} (${s.elitesWon} elite, ${s.bossesWon} boss)</dd><dt>Final cash</dt><dd>${money(run.company.ledger.balance)}</dd><dt>Staff</dt><dd>${run.company.employees.length} employed, ${run.company.alumni.length} former</dd></dl>
    ${staffSummary(run)}</div>${runTimeline(run, fights)}</div>
    ${won && !run.endless ? `<p>Your win is recorded. Retire as a legend, or keep the company going in <strong>Corporate Expansion</strong> (floor 51+, no end, caps unchanged).</p><button class="primary" data-act="expand">Corporate Expansion ▸</button> <button data-act="retire">Retire</button>` : (run.phase === 'victory' ? `<button class="primary" data-act="menu">Back to menu</button>` : '')}
    ${run.endless && run.phase === 'gameOver' ? '<p class="ok-t">Your standard victory stays on the record.</p>' : ''}</div>`;
}
