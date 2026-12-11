/**
 * Internal Combat Lab (M1). Placeholder presentation for watching the deterministic
 * combat engine. Not a game screen; the real dashboard and battle UI arrive in M6.
 */
import { Battle } from '../sim/combat/battle';
import { PRESETS as BASE } from '../sim/combat/teams';
import { GENERATED_PRESETS } from '../sim/company/presets';
import { generatedCompany } from '../sim/company/presets';
import { buildBattleTeam } from '../sim/company/company';
import { BOSSES, buildEnemy } from '../sim/run/enemies';
// M5: every boss against a generated company of a suitable act (bosses are tuned for real runs, so lab results vary).
const BOSS_PRESETS: Preset[] = BOSSES.map((b, i) => {
  const act = b.fixedFinale ? 10 : 2 + (i % 8);
  return {
    id: `boss-${b.id}`,
    label: `Boss: ${b.name} (Act ${act})`,
    description: `${b.name}: ${b.direction}. Generated Act ${act} company with 5 employees.`,
    build: (seed): BattleSetup => ({
      seed, label: b.name,
      player: buildBattleTeam(generatedCompany(seed * 2 + 1, act, 5, 'Your Company')),
      enemy: buildEnemy({ seed: seed * 7 + 3, act, archetypeId: 'ENM-001', kind: 'boss', bossId: b.id, prefix: 'B', floorInAct: 5 }),
      playerCash: 50_000, playerPayrollUtilBp: 11000,
    }),
  };
});
const PRESETS = [...GENERATED_PRESETS, ...BOSS_PRESETS, ...BASE];
import type { BattleResult, BattleSetup } from '../sim/combat/types';
import type { Preset } from '../sim/combat/teams';
import { BattleRenderer, type RenderOptions } from './battle/renderer';

export function startLab(app: HTMLElement, onExit: () => void): () => void {
app.innerHTML = `
  <div class="win lab">
    <div class="titlebar">Incorporated.exe — Combat Lab <span class="tag-dim">(internal tool · placeholder art)</span><button id="lab-exit" class="tb-btn" type="button">✕ Close</button></div>
    <div class="toolbar">
      <label><span class="lbl">Fight</span> <select id="preset">${PRESETS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}</select></label>
      <label><span class="lbl">Seed</span> <input id="seed" type="number" value="1" min="1" step="1" inputmode="numeric" /></label>
      <button id="new" type="button">New fight</button>
      <span class="sep"></span>
      <button data-speed="0" type="button" title="Pause (Space)">❚❚</button>
      <button data-speed="1" type="button" title="1× (1)">1×</button>
      <button data-speed="2" type="button" title="2× (2)">2×</button>
      <button data-speed="4" type="button" title="4× (4)">4×</button>
      <button id="instant" type="button" title="Instant resolution (I)">Instant</button>
      <span class="sep"></span>
      <label class="check"><input id="allnums" type="checkbox" /> <span>All #</span></label>
    </div>
    <p id="desc" class="desc"></p>
    <canvas id="arena" aria-label="Battle arena"></canvas>
    <div id="report" class="report" aria-live="polite"></div>
  </div>`;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const canvas = $<HTMLCanvasElement>('#arena');
const renderer = new BattleRenderer(canvas);
const presetSel = $<HTMLSelectElement>('#preset');
const seedInput = $<HTMLInputElement>('#seed');
const report = $<HTMLDivElement>('#report');

const opts: RenderOptions = {
  showAllNumbers: false,
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
};
let battle: Battle;
let speed = 1;
let acc = 0;
let last = performance.now();

function newFight(): void {
  const preset = PRESETS.find((p) => p.id === presetSel.value)!;
  const seed = Math.max(1, Math.floor(Number(seedInput.value) || 1));
  battle = new Battle(preset.build(seed));
  renderer.reset();
  acc = 0;
  report.innerHTML = '';
  $('#desc').textContent = `${preset.description} Seed ${seed}. Same seed = same fight at every speed.`;
  setSpeed(1);
}

function setSpeed(s: number): void {
  speed = s;
  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === s)));
}

function instant(): void {
  // Runs every simulation step (no shortcuts); only the final banner is shown.
  while (battle.step()) battle.drainEvents();
  renderer.ingest(battle, battle.drainEvents().filter((e) => e.type === 'end'), performance.now(), opts);
}

function showReport(r: BattleResult): void {
  const row = (u: BattleResult['units'][number]) =>
    `<tr class="${u.side}"><td>${u.side === 'player' ? '●' : '◆'} ${u.name}</td><td>${u.department}</td><td>${u.endHp}/${u.maxHp}</td>` +
    `<td>${u.damageDealt}</td><td>${u.healingDone}</td><td>${u.prevented}</td><td>${(u.disruptionMs / 1000).toFixed(1)}s</td>` +
    `<td>${u.kills}</td><td>${u.knockedOut ? (u.revived ? 'KO (rehired)' : 'KO') : '—'}</td></tr>`;
  report.innerHTML = `
    <p><strong>${r.outcome === 'victory' ? 'Victory' : 'Defeat'}</strong> · ${r.reason.replace('_', ' ')} · ${(r.timeMs / 1000).toFixed(1)}s simulated · trace ${r.traceHash}</p>
    <div class="scroll"><table>
      <thead><tr><th>Employee</th><th>Dept</th><th>HP</th><th>Damage</th><th>Healing</th><th>Prevented</th><th>Disruption</th><th>KOs</th><th>Status</th></tr></thead>
      <tbody>${r.units.map(row).join('')}</tbody>
    </table></div>`;
}

function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  if (!battle.done && speed > 0) {
    acc += dt * speed;
    while (acc >= 10 && battle.step()) {
      acc -= 10;
      renderer.ingest(battle, battle.drainEvents(), now, opts);
    }
    if (battle.done) renderer.ingest(battle, battle.drainEvents(), now, opts);
  }
  if (battle.done && !report.innerHTML) showReport(battle.result());
  renderer.draw(battle, opts);
  if (running) requestAnimationFrame(frame);
}

$('#new').addEventListener('click', newFight);
presetSel.addEventListener('change', newFight);
$('#instant').addEventListener('click', instant);
$<HTMLInputElement>('#allnums').addEventListener('change', (e) => (opts.showAllNumbers = (e.target as HTMLInputElement).checked));
document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));
const onKey = (e: KeyboardEvent) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === ' ') {
    e.preventDefault();
    setSpeed(speed === 0 ? 1 : 0);
  } else if (e.key === '1' || e.key === '2' || e.key === '4') setSpeed(Number(e.key));
  else if (e.key.toLowerCase() === 'i') instant();
};
window.addEventListener('keydown', onKey);
let running = true;
$('#lab-exit').addEventListener('click', () => onExit());
newFight();
requestAnimationFrame(frame);
return () => {
  running = false;
  window.removeEventListener('keydown', onKey);
};
}
