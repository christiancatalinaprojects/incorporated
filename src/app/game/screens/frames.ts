/**
 * Screen frames (pure views): main menu, company setup, the in-run shell and the battle
 * window. Each returns markup with stable keys so the morph layer can update in place.
 */
import type { Company } from '../../../sim/company/company';
import { salaryOf, type Employee } from '../../../sim/company/employee';
import { canPromote } from '../../../sim/company/progression';
import { MANAGEMENT_SPECS, startConfig } from '../../../sim/company/start';
import type { DailyConfig } from '../../../sim/meta/daily';
import type { Profile } from '../../../sim/meta/profile';
import { reputationAvailable } from '../../../sim/meta/profile';
import type { RunRules } from '../../../sim/meta/rules';
import type { RunState } from '../../../sim/run/run';
import type { PendingBattle } from '../../../sim/run/run';
import { FLOOR_ICON, archetypeName, bossName, deptName, esc, money, persName, planBlurb, planName, specBlurb, specName, traitName, traitPolarity } from '../fmt';
import { dailyCard, menuSlots, rulesPanel } from '../hq';
import { primaryAction, statusStrip } from '../qol';
import type { SlotId } from '../store';
import { floorType, pendingCount } from './floor';
import type { Tab } from './types';

export interface SetupView {
  spec: string;
  seed: number;
  name: string;
  options: Employee[][];
  pick: number;
  tier: number;
  mods: string[];
  daily: DailyConfig | null;
  rules: RunRules;
}

export function menuScreen(slots: Record<SlotId, { name: string; floor: number; phase: string; tier: number } | null>, profile: Profile, today: DailyConfig): string {
  return `<div class="win menu" data-key="scr-menu" data-transition>
      <div class="titlebar">Incorporated.exe</div>
      <div class="menu-body">
        <h1>INCORPORATED</h1>
        <p class="tagline">Fifty floors. One company. Zero work–life balance.</p>
        ${menuSlots(slots)}
        ${dailyCard(today, profile.records.daily[today.date])}
        <div class="menu-buttons row-buttons">
          <button data-act="hq">🏢 Corporate HQ <span class="dim small">(${reputationAvailable(profile)} rep)</span></button>
          <button data-act="settings">⚙ Settings</button>
          <button data-act="glossary">📖 Glossary</button>
          <button data-act="lab">🧪 Combat Lab (internal)</button>
        </div>
        <p class="dim small">Playtest build (M8): placeholder stick figures and copy. Everything saves on this device.</p>
      </div>
    </div>`;
}

export function setupScreen(s: SetupView, profile: Profile): string {
  const cfg = startConfig(s.spec);
  const emp = (e: Employee) => `<li><strong>${esc(e.name)}</strong>${e.uniqueId ? ' ★' : ''} — ${deptName(e.department)}, ${persName(e.personality)} <span class="dim">${money(salaryOf(e))}/act</span><div class="traits">${e.traits.map((t) => `<span class="trait ${traitPolarity(t)}">${esc(traitName(t))}</span>`).join('')}</div></li>`;
  return `<div class="win setup" data-key="scr-setup" data-transition>
      <div class="titlebar">New Company Registration Form <button class="tb-btn" data-act="menu" type="button">✕</button><button class="tb-btn" data-act="settings" type="button" aria-label="Settings">⚙</button></div>
      <div class="setup-body">
        <fieldset><legend>1. Company</legend>
          <label>Name <input id="setup-name" maxlength="28" value="${esc(s.name)}"></label>
          <label>Management style <select id="setup-spec" ${s.daily ? 'disabled' : ''}>${MANAGEMENT_SPECS.map((id) => `<option value="${id}" ${id === s.spec ? 'selected' : ''}>${specName(id)}</option>`).join('')}</select></label>
          <p class="note"><strong>${specName(s.spec)}:</strong> ${esc(specBlurb(s.spec))}. ${cfg.employees} employees, up to ${cfg.workforceCap}, ${money(cfg.funds * 100)} starting cash, ${money(cfg.payrollCapacity * 100)}/act payroll capacity, <strong>${planName(cfg.healthPlan)}</strong> (${esc(planBlurb(cfg.healthPlan))}).</p>
        </fieldset>
        <fieldset><legend>2. Founding team</legend>
          <div class="team-options">${s.options
            .map((team, i) => `<button class="team ${s.pick === i ? 'sel' : ''}" aria-pressed="${s.pick === i}" data-act="pick-team" data-arg="${i}" data-key="team-${s.seed}-${i}"><div class="team-h">Option ${String.fromCharCode(65 + i)}</div><ul>${team.map(emp).join('')}</ul></button>`)
            .join('')}</div>
          ${s.daily ? '<span class="dim small">Daily challenge: same teams for everyone today.</span>' : `<button data-act="reroll-seed">↻ Different candidates</button> <span class="dim small">seed ${s.seed}</span>`}
        </fieldset>
        ${rulesPanel(profile, s.tier, s.mods, s.daily, s.rules)}
        <div class="setup-go"><button class="primary" data-act="begin">Incorporate! ▸</button></div>
      </div>
    </div>`;
}

export interface ShellView {
  tab: Tab;
  body: string;
  /** Key for the pane: changes when the content is a different screen (resets scroll + plays the transition). */
  paneKey: string;
}

export function runShell(run: RunState, v: ShellView): string {
  const c: Company = run.company;
  const attention = pendingCount(c) + c.employees.filter((e) => canPromote(e)).length;
  const tabs: Array<[Tab, string]> = [['floor', `${FLOOR_ICON[floorType(run)] ?? '🏢'} Floor`], ['team', `👥 Team${attention ? ` <span class="tab-badge">${attention}</span>` : ''}`], ['company', '🏛 Company']];
  const primary = v.tab === 'floor' ? primaryAction(run) : null;
  return `<div class="win game" data-key="scr-run">
      <div class="titlebar">Incorporated.exe <span class="tag-dim">playtest M8</span><button class="tb-btn" data-act="menu" type="button" data-tip="Save and return to the main menu">☰ Menu</button><button class="tb-btn" data-act="settings" type="button" aria-label="Settings">⚙</button><button class="tb-btn" data-act="glossary" type="button" aria-label="Glossary" data-tip="Glossary: every rule, trait and term (G)">📖</button><button class="tb-btn" data-act="note" type="button" data-tip="Write a playtest note (N)">📝 Note</button></div>
      ${statusStrip(run)}
      <section class="main">
        <nav class="tabs" role="tablist">${tabs.map(([id, label]) => `<button role="tab" aria-selected="${v.tab === id}" data-act="tab" data-arg="${id}">${label}</button>`).join('')}</nav>
        <div class="pane" data-key="${esc(v.paneKey)}" data-transition>${v.body}</div>
        <div class="actionbar"><span class="kbd-hint dim small">${primary ? 'Enter ↵' : ''}</span><span class="grow"></span>${
          primary
            ? `<button id="primary-action" class="primary big" data-act="${primary.act}"${primary.arg ? ` data-arg="${primary.arg}"` : ''} aria-keyshortcuts="Enter">${esc(primary.label)}</button>`
            : v.tab !== 'floor'
              ? `<button data-act="tab" data-arg="floor">◂ Back to floor</button>`
              : ''
        }</div>
      </section>
    </div>`;
}

export function battleScreen(b: PendingBattle, done: boolean, won: boolean, auto: boolean): string {
  const title = `${FLOOR_ICON[b.kind === 'standard' ? 'combat' : b.kind]} Floor ${b.floor} — ${b.kind === 'boss' ? esc(bossName(b.bossId!)) : esc(archetypeName(b.archetypeId))}${b.kind === 'elite' ? ' (Elite)' : ''}`;
  return `<div class="win battle" data-key="scr-battle-${b.floor}-${b.seed}" data-transition>
      <div class="titlebar">${title}</div>
      <div class="toolbar">
        <button data-act="speed" data-arg="0" data-tip="Pause (Space)">❚❚</button>
        <button data-act="speed" data-arg="1" data-tip="1× (1)">1×</button>
        <button data-act="speed" data-arg="2" data-tip="2× (2)">2×</button>
        <button data-act="speed" data-arg="4" data-tip="4× (3)">4×</button>
        <button data-act="instant" data-tip="Instant resolution (I)">Instant</button>
        <span class="grow"></span>
        <button id="battle-done" class="primary" data-act="commit-battle" ${done ? '' : 'hidden'}>${done ? (won ? (auto ? 'Victory! Continuing…' : 'Victory! See report ▸') : 'Defeat… ▸') : 'Continue ▸'}</button>
      </div>
      <div class="arena-wrap" data-morph="skip" data-key="arena-wrap"><canvas id="arena" aria-label="Battle arena"></canvas><div class="perf" hidden></div></div>
    </div>`;
}
