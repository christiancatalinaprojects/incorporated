/**
 * Meta screens (M7): save-slot menu, Corporate HQ (research, achievements, alumni, records,
 * cosmetics, data), and the setup panel for difficulty tiers, challenge modifiers and the
 * daily challenge. Pure HTML builders; actions are data-act buttons.
 */
import { META, RESEARCH_NODES } from '../../sim/meta/catalog';
import { MODIFIERS, TIERS, describeRules, type RunRules } from '../../sim/meta/rules';
import { ACHIEVEMENTS, nodeState, reputationAvailable, type Profile } from '../../sim/meta/profile';
import type { DailyConfig } from '../../sim/meta/daily';
import { GEAR, TRAITS, UNIQUES } from '../../sim/company/content';
import { ASSETS, POLICIES } from '../../sim/company/corporate';
import { esc, rankName, specName } from './fmt';
import type { SlotId } from './store';

export type HqTab = 'research' | 'achievements' | 'alumni' | 'records' | 'cosmetics' | 'data';
type CosDef = { id: string; type: 'color' | 'nameplate' | 'office'; name: string; colors?: string[]; style?: string };
export const COSMETICS = META.cosmetics as CosDef[];

export function cosmetic(id: string): CosDef | undefined {
  return COSMETICS.find((c) => c.id === id);
}

/** Apply company colour and nameplate cosmetics to the page (presentation only). */
export function applyCosmetics(p: Profile): void {
  const color = cosmetic(p.cosmetics.equipped.color)?.colors ?? ['#1f3a6b', '#3a6ea5'];
  const root = document.documentElement;
  root.style.setProperty('--title', color[0]!);
  root.style.setProperty('--title-2', color[1]!);
  root.dataset.nameplate = cosmetic(p.cosmetics.equipped.nameplate)?.style ?? 'plain';
}

export function officeColors(p: Profile): [string, string] | undefined {
  const c = cosmetic(p.cosmetics.equipped.office)?.colors;
  return c && p.cosmetics.equipped.office !== 'COS-OFFICE-01' ? [c[0]!, c[1]!] : undefined;
}

// ---------------------------------------------------------------- menu

export function menuSlots(slots: Record<SlotId, { name: string; floor: number; phase: string; tier: number } | null>): string {
  const card = (id: SlotId, label: string) => {
    const s = slots[id];
    const over = s && (s.phase === 'gameOver' || s.phase === 'victory');
    return `<div class="slot-card">
      <div class="slot-h">${label}</div>
      ${s ? `<div><strong>${esc(s.name)}</strong></div><div class="dim small">Floor ${s.floor} · ${esc(TIERS[s.tier - 1]?.name ?? '')}${over ? ' · finished' : ''}</div>` : '<div class="dim">Empty</div>'}
      <div class="slot-actions">
        ${s ? `<button class="primary" data-act="continue" data-arg="${id}">${over ? 'View' : '▶ Continue'}</button>` : ''}
        ${id === 'daily' ? '' : `<button data-act="new" data-arg="${id}">${s ? 'New' : '＋ New run'}</button>`}
        ${s ? `<button class="danger" data-act="delete-slot" data-arg="${id}" aria-label="Delete ${label}">🗑</button>` : ''}
      </div></div>`;
  };
  return `<div class="slots-row">${card('1', 'Slot 1')}${card('2', 'Slot 2')}${card('3', 'Slot 3')}${slots.daily ? card('daily', 'Daily challenge') : ''}</div>`;
}

export function dailyCard(d: DailyConfig, best: { bestFloor: number; victory: boolean; attempts: number } | undefined): string {
  return `<div class="daily-card"><div class="slot-h">📅 Daily challenge — ${esc(d.date)}</div>
    <div>${esc(specName(d.spec))} · ${esc(TIERS[d.tier - 1]!.name)} · ${d.modifiers.map((m) => esc(MODIFIERS.find((x) => x.id === m)!.name)).join(', ')}</div>
    <div class="dim small">${best ? `Best today: floor ${best.bestFloor}${best.victory ? ' (won!)' : ''} · ${best.attempts} attempt(s)` : 'Not attempted yet. Unlimited tries; best result is kept.'}</div>
    <button class="primary" data-act="daily">Start today's challenge</button></div>`;
}

// ---------------------------------------------------------------- setup: rules

export function rulesPanel(p: Profile, tier: number, mods: string[], daily: DailyConfig | null, rules: RunRules): string {
  if (daily) {
    return `<fieldset><legend>3. Daily challenge rules (fixed)</legend>
      <p>${esc(TIERS[daily.tier - 1]!.name)} with ${daily.modifiers.map((m) => `<strong>${esc(MODIFIERS.find((x) => x.id === m)!.name)}</strong>`).join(' and ')}.</p>
      <ul class="rules-list">${describeRules(rules).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></fieldset>`;
  }
  return `<fieldset><legend>3. Difficulty and challenges</legend>
    <label>Difficulty tier <select id="setup-tier">${TIERS.map((t) => `<option value="${t.tier}" ${t.tier === tier ? 'selected' : ''} ${t.tier > p.tierUnlocked ? 'disabled' : ''}>${t.tier}. ${esc(t.name)}${t.tier > p.tierUnlocked ? ' 🔒' : ''}</option>`).join('')}</select></label>
    <span class="dim small">Win a tier to unlock the next.</span>
    ${describeRules(rules).length ? `<ul class="rules-list">${describeRules(rules).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="dim small">Orientation: the standard experience.</p>'}
    <details ${mods.length ? 'open' : ''}><summary>Challenge modifiers (optional; recorded separately, don't unlock tiers)</summary>
      <div class="mods">${MODIFIERS.map((m) => `<label class="mod ${m.sign}"><input type="checkbox" data-mod="${m.id}" ${mods.includes(m.id) ? 'checked' : ''}> <strong>${esc(m.name)}</strong> <span class="dim small">${esc(m.text)}</span></label>`).join('')}</div>
    </details>
    <p class="dim small">Content available: ${100 - Math.round((rules.company.locked.length / totalUnlockable()) * 100)}% of the catalog. Research more at Corporate HQ.</p>
  </fieldset>`;
}

let total = 0;
function totalUnlockable(): number {
  if (!total) total = GEAR.size + TRAITS.size + UNIQUES.size + ASSETS.size + POLICIES.size;
  return total;
}

// ---------------------------------------------------------------- Corporate HQ

const nameOf = (id: string): string => {
  if (GEAR.has(id)) return GEAR.get(id)!.name;
  if (TRAITS.has(id)) return TRAITS.get(id)!.name;
  if (UNIQUES.has(id)) return `★ ${UNIQUES.get(id)!.name}`;
  if (ASSETS.has(id)) return ASSETS.get(id)!.name;
  if (POLICIES.has(id)) return POLICIES.get(id)!.name;
  return cosmetic(id)?.name ?? id;
};

export function hqScreen(p: Profile, tab: HqTab, toast: string): string {
  const tabs: Array<[HqTab, string]> = [['research', '🔬 Research'], ['achievements', `🏆 Achievements (${p.achievements.length}/${ACHIEVEMENTS.length})`], ['alumni', `🎓 Alumni (${Object.keys(p.alumni).length})`], ['records', '📈 Records'], ['cosmetics', '🎨 Cosmetics'], ['data', '💾 Data']];
  return `<div class="win hq">
    <div class="titlebar">Corporate HQ — Reputation ${reputationAvailable(p)} <span class="tag-dim">(earned ${p.reputation.earned})</span><button class="tb-btn" data-act="menu" type="button">✕ Close</button></div>
    <nav class="tabs" role="tablist">${tabs.map(([id, l]) => `<button role="tab" aria-selected="${tab === id}" data-act="hq-tab" data-arg="${id}">${l}</button>`).join('')}</nav>
    <div class="pane">${tab === 'research' ? research(p) : tab === 'achievements' ? achievements(p) : tab === 'alumni' ? alumni(p) : tab === 'records' ? records(p) : tab === 'cosmetics' ? cosmetics(p) : data(p)}</div>
    <div id="toast" class="toast" role="status">${esc(toast)}</div>
  </div>`;
}

function research(p: Profile): string {
  return `<p class="note">Reputation is earned every run (floors, elites, bosses, wins, achievements; higher tiers pay more). Research adds new content to future runs — never permanent stat boosts.</p>
  <div class="research">${(META.research as Array<{ id: string; name: string; text: string }>)
    .map((d) => `<div class="dept"><div class="dept-h">${esc(d.name)}</div><div class="dim small">${esc(d.text)}</div>${RESEARCH_NODES.filter((n) => n.dept === d.id)
      .map((n) => {
        const st = nodeState(p, n);
        const preview = n.unlocks.slice(0, 4).map(nameOf).join(', ') + (n.unlocks.length > 4 ? ` +${n.unlocks.length - 4} more` : '');
        const gate = n.requiresAchievement ? ACHIEVEMENTS.find((a) => a.id === n.requiresAchievement) : null;
        return `<button class="node ${st}" data-act="research" data-arg="${n.id}" ${st !== 'available' || reputationAvailable(p) < n.cost ? 'disabled' : ''} title="${esc(n.unlocks.map(nameOf).join(', '))}">
          <span class="node-h">${st === 'done' ? '✔' : st === 'gated' ? '🔒' : st === 'locked' ? '·' : '▸'} Project ${n.index} <span class="price">${st === 'done' ? 'done' : `${n.cost} rep`}</span></span>
          <span class="small">${esc(preview)}</span>
          ${st === 'gated' && gate ? `<span class="small warn-t">Requires achievement: ${esc(gate.name)}</span>` : ''}</button>`;
      })
      .join('')}</div>`)
    .join('')}</div>`;
}

function achievements(p: Profile): string {
  return `<div class="ach-grid">${ACHIEVEMENTS.map((a) => {
    const got = p.achievements.includes(a.id);
    const hide = a.hidden && !got;
    return `<div class="ach ${got ? 'got' : ''}"><div class="ach-h">${got ? '🏆' : '⬜'} ${hide ? '??? (hidden)' : esc(a.name)}</div><div class="small">${hide ? 'Keep playing to discover this one.' : esc(a.text)}</div><div class="dim small">+${a.reputation} rep${a.cosmetic ? ` · ${esc(cosmetic(a.cosmetic)?.name ?? '')}` : ''}</div></div>`;
  }).join('')}</div>`;
}

function alumni(p: Profile): string {
  const list = Object.values(p.alumni);
  if (!list.length) return '<p class="dim">No unique employees discovered yet. Legends turn up at the Staffing Agency, job fairs and certain events.</p>';
  return `<table class="grid"><thead><tr><th>Employee</th><th>Times hired</th><th>Best level</th><th>Best rank</th><th>Best floor</th></tr></thead><tbody>${list
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((a) => `<tr><td>★ ${esc(a.name)}</td><td>${a.timesRecruited}</td><td>${a.bestLevel}</td><td>${esc(rankName(a.bestRank))}</td><td>${a.bestFloor}</td></tr>`)
    .join('')}</tbody></table><p class="dim small">${list.length} of ${UNIQUES.size} discovered. Records are history only — they never grant power.</p>`;
}

function records(p: Profile): string {
  const r = p.records;
  const t = p.totals;
  return `<div class="corp">
    <section><h3>Career</h3><dl class="kv"><dt>Runs</dt><dd>${t.runs}</dd><dt>Wins</dt><dd>${t.victories}</dd><dt>Bosses defeated</dt><dd>${t.bosses}</dd><dt>Elites defeated</dt><dd>${t.elites}</dd><dt>Best floor</dt><dd>${r.bestFloor}</dd><dt>Best Expansion floor</dt><dd>${r.bestEndlessFloor || '—'}</dd><dt>Highest tier won</dt><dd>${r.highestTierWon ? esc(TIERS[r.highestTierWon - 1]!.name) : '—'}</dd><dt>Tier unlocked</dt><dd>${esc(TIERS[p.tierUnlocked - 1]!.name)}</dd></dl></section>
    <section><h3>By tier</h3><table class="grid"><thead><tr><th>Tier</th><th>Runs</th><th>Wins</th><th>Best floor</th></tr></thead><tbody>${TIERS.filter((x) => r.byTier[String(x.tier)])
      .map((x) => `<tr><td>${esc(x.name)}</td><td>${r.byTier[String(x.tier)]!.runs}</td><td>${r.byTier[String(x.tier)]!.wins}</td><td>${r.byTier[String(x.tier)]!.bestFloor}</td></tr>`)
      .join('') || '<tr><td colspan="4" class="dim">No finished runs yet.</td></tr>'}</tbody></table>
      <p class="small">Modified runs (separate): ${r.modified.runs} runs, ${r.modified.wins} wins, best floor ${r.modified.bestFloor}.</p></section>
    <section class="wide"><h3>Recent runs</h3><table class="grid"><thead><tr><th>Date</th><th>Style</th><th>Tier</th><th>Floor</th><th>Result</th></tr></thead><tbody>${r.history
      .slice(0, 15)
      .map((h) => `<tr><td>${esc(h.date)}</td><td>${esc(specName(h.spec))}</td><td>${esc(TIERS[h.tier - 1]?.name ?? '')}${h.modifiers.length ? ' +mods' : ''}${h.daily ? ' (daily)' : ''}</td><td>${h.floor}${h.endlessFloor ? ` (Expansion ${h.endlessFloor})` : ''}</td><td>${h.victory ? '🏆 Won' : esc(h.reason.replace(/_/g, ' '))}</td></tr>`)
      .join('') || '<tr><td colspan="5" class="dim">No finished runs yet.</td></tr>'}</tbody></table></section>
    <section class="wide"><h3>Daily challenges</h3>${Object.keys(r.daily).length ? `<table class="grid"><thead><tr><th>Date</th><th>Best floor</th><th>Won</th><th>Attempts</th></tr></thead><tbody>${Object.entries(r.daily).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 10).map(([d, x]) => `<tr><td>${esc(d)}</td><td>${x.bestFloor}</td><td>${x.victory ? 'yes' : '—'}</td><td>${x.attempts}</td></tr>`).join('')}</tbody></table>` : '<p class="dim">None yet.</p>'}</section>
  </div>`;
}

function cosmetics(p: Profile): string {
  const group = (type: CosDef['type'], label: string) => `<section><h3>${label}</h3><div class="cos-grid">${COSMETICS.filter((c) => c.type === type)
    .map((c) => {
      const owned = p.cosmetics.owned.includes(c.id);
      const on = p.cosmetics.equipped[type] === c.id;
      const swatch = c.colors ? `<span class="swatch" style="background:linear-gradient(90deg,${c.colors[0]},${c.colors[1]})"></span>` : `<span class="plate plate-${c.style}">Abc</span>`;
      return `<button class="cos ${on ? 'on' : ''}" data-act="equip-cos" data-arg="${c.id}" ${owned ? '' : 'disabled'}>${swatch} ${owned ? esc(c.name) : '🔒 ' + esc(c.name)}${on ? ' ✔' : ''}</button>`;
    })
    .join('')}</div></section>`;
  return `<p class="dim small">Cosmetics change looks only. Unlock them through achievements and Brand Management research.</p><div class="corp">${group('color', 'Company colors')}${group('nameplate', 'Nameplates')}${group('office', 'Office themes (battle backdrop)')}</div>`;
}

function data(p: Profile): string {
  return `<div class="corp"><section class="wide"><h3>Back up or move your progress</h3>
    <p>Export saves your profile (reputation, research, achievements, records, cosmetics) and all run slots into one file. Import replaces everything on this device after checking the file.</p>
    <button class="primary" data-act="export">⬇ Export profile and saves</button>
    <label class="import-btn"><span>⬆ Import from file</span><input type="file" id="import-file" accept=".json,application/json"></label>
    <p class="dim small">Everything stays on this device. No accounts, no cloud. Profile has ${p.records.history.length} recent runs and ${p.research.length} research projects.</p></section>
    <section class="wide"><h3>Playtest data</h3><p>${p.playtest?.fights.length ?? 0} fights logged · ${p.playtest?.notes.length ?? 0} notes. Use <strong>📝 Note</strong> during a run to jot anything down; it's all included in the export above.</p>
    ${(p.playtest?.notes ?? []).slice(-8).reverse().map((n) => `<div class="small">F${n.floor} · ${esc(n.date)} — ${esc(n.text)}</div>`).join('')}</section></div>`;
}
