/**
 * Game controller (D-102). Layers, top to bottom:
 *   input (core/input)  → command names, same as buttons' data-act
 *   commands (commands) → one handler per player action; calls the pure simulation
 *   state (this class)  → run, view state, persistence, battle playback
 *   screens (screens/*) → pure views returning markup
 *   core (morph, toasts, transitions) → patches the DOM, shows messages
 * Presentation never decides outcomes: battles replay the exact BattleSetup the sim commits
 * (fight() verifies the trace hash).
 */
import { Battle } from '../../sim/combat/battle';
import type { BattleResult } from '../../sim/combat/types';
import type { Company } from '../../sim/company/company';
import type { Employee } from '../../sim/company/employee';
import { inEmergency } from '../../sim/company/finance';
import { commitStart, startingTeamOptions } from '../../sim/company/start';
import * as R from '../../sim/run/run';
import type { RunState } from '../../sim/run/run';
import { deserializeRun, serializeRun } from '../../sim/run/save';
import { ACHIEVEMENTS, deserializeProfile, newProfile, serializeProfile, syncRun, type Profile } from '../../sim/meta/profile';
import { TIERS, buildRules, type RunRules } from '../../sim/meta/rules';
import { dailyConfig, localDate, type DailyConfig } from '../../sim/meta/daily';
import { BattleRenderer, type RenderOptions } from '../battle/renderer';
import { morph } from '../core/morph';
import { Toasts } from '../core/toasts';
import { installSwipe, resolveKey, type InputContext } from '../core/input';
import { resetTransition, transition } from '../core/transitions';
import { commandTable } from './commands';
import { humanReason } from './reasons';
import { esc } from './fmt';
import { autoRideOk } from './helpers';
import { applyCosmetics, hqScreen, officeColors, type HqTab } from './hq';
import { hintFor } from './hints';
import { corporate, inventory, personnel } from './panels';
import { glossaryDialog } from './qol';
import { floorScreen, logView } from './screens/floor';
import { janetCard, settingsDialog } from './screens/dialogs';
import { battleScreen, menuScreen, runShell, setupScreen } from './screens/frames';
import { defaultUi, type Tab, type UiState } from './screens/types';
import { applySettings, loadSettings, saveSettings, type Settings } from './settings';
import { SoundBoard } from './sfx';
import { saves, slotSummary, type SlotId } from './store';
import { installTooltips } from './tooltips';

export type Setup = { spec: string; seed: number; name: string; options: Employee[][]; company: Company; pick: number; tier: number; mods: string[]; daily: DailyConfig | null; slot: SlotId; rules: RunRules };

export const MANAGE_PHASES: R.Phase[] = ['elevator', 'shop', 'agency', 'maintenance', 'policyVendor', 'eventResult', 'encounter', 'report', 'eliteOffer'];
const TABS: Tab[] = ['floor', 'team', 'company'];
const STEP_MS = 10;

export class Game {
  // ---- state (read by commands)
  run: RunState | null = null;
  setup: Setup | null = null;
  tab: Tab = 'floor';
  profile: Profile = newProfile();
  slot: SlotId = '1';
  slotInfo: Record<SlotId, ReturnType<typeof slotSummary>> = { '1': null, '2': null, '3': null, daily: null };
  hq: HqTab | null = null;
  settings: Settings = loadSettings();
  settingsOpen = false;
  ui: UiState = defaultUi();
  // ---- battle playback
  battle: Battle | null = null;
  renderer: BattleRenderer | null = null;
  speed = 1;
  private acc = 0;
  private last = 0;
  private raf = 0;
  private autoTimer = 0;
  private rideTimer = 0;
  private readonly scrollMem = new Map<string, number>();
  readonly sfx = new SoundBoard(() => this.settings);
  readonly toasts = new Toasts(() => this.settings.reducedMotion);
  private readonly commands = commandTable(this);

  get opts(): RenderOptions {
    return { showAllNumbers: this.settings.showAllNumbers, reducedMotion: this.settings.reducedMotion, office: officeColors(this.profile), perf: this.settings.perfMeter };
  }

  constructor(readonly root: HTMLElement, readonly openLab: () => void) {
    applySettings(this.settings);
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('change', (e) => this.commands['@change']!(e as never));
    root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id !== 'gloss-q') return;
      this.ui.glossary = t.value;
      this.render();
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
    installSwipe(root, (dir) => {
      if (!this.run || this.battle || this.setup || this.hq || this.overlayOpen()) return;
      const i = TABS.indexOf(this.tab);
      const next = TABS[i + dir];
      if (next) this.dispatch('tab', next);
    });
    installTooltips();
  }

  async start(): Promise<void> {
    await saves.migrate();
    const text = await saves.loadProfile();
    if (text) {
      const r = deserializeProfile(text);
      if (r.ok) this.profile = r.profile;
      else {
        const b = await saves.loadProfileBackup();
        const rb = b ? deserializeProfile(b) : null;
        if (rb?.ok) {
          this.profile = rb.profile;
          this.flash('Your profile was damaged; restored the previous copy.');
        } else this.flash(`Profile could not be loaded (${r.errors.join('; ')}). Starting fresh; the damaged copy was kept.`);
      }
    }
    applyCosmetics(this.profile);
    await this.refreshSlots();
    this.render();
  }

  async refreshSlots(): Promise<void> {
    for (const id of ['1', '2', '3', 'daily'] as SlotId[]) this.slotInfo[id] = slotSummary(await saves.load(id));
  }

  // ------------------------------------------------------------------ state changes

  /** Pay reputation/achievements for the run so far (idempotent) and persist the profile. */
  syncProfile(run: RunState): void {
    const r = syncRun(this.profile, run, localDate(new Date()));
    if (r.profile === this.profile) return;
    this.profile = r.profile;
    void saves.saveProfile(serializeProfile(this.profile));
    for (const id of r.achievements) {
      const a = ACHIEVEMENTS.find((x) => x.id === id)!;
      this.flash(`🏆 Achievement unlocked: ${a.name} (+${a.reputation} reputation)`);
      this.sfx.play('levelup');
    }
    if (r.tierUnlocked) this.flash(`New difficulty tier unlocked: ${TIERS[r.tierUnlocked - 1]!.name}!`);
  }

  saveProfileNow(msg = ''): void {
    void saves.saveProfile(serializeProfile(this.profile)).then(() => this.toasts.savedOk());
    applyCosmetics(this.profile);
    this.flash(msg);
    this.render();
  }

  /** Commit a new run state: profile sync, autosave, re-render, optional auto-ride. */
  apply(next: RunState, msg = ''): void {
    if (next === this.run) return this.flash(msg);
    this.run = next;
    this.syncProfile(next);
    void saves.save(this.slot, serializeRun(next)).then((ok) => (ok ? this.toasts.savedOk() : this.flash('Warning: the game could not be saved on this device.')));
    this.render();
    this.flash(msg);
    this.scheduleAutoRide();
  }

  company(op: (c: Company) => { ok: boolean; company: Company; reason?: string }, okMsg = ''): void {
    if (!this.run) return;
    const r = op(this.run.company);
    if (!r.ok) return this.flash(humanReason(r.reason));
    this.apply(R.withCompany(this.run, () => r.company), okMsg);
  }

  flash(msg: string): void {
    if (msg) this.toasts.push(msg);
  }

  private scheduleAutoRide(): void {
    clearTimeout(this.rideTimer);
    if (!this.settings.autoRide || !this.run || this.battle || !autoRideOk(this.run)) return;
    const at = this.run;
    this.rideTimer = window.setTimeout(() => {
      if (this.run === at && !this.overlayOpen() && autoRideOk(at)) this.apply(R.enterFloor(at));
    }, 650);
  }

  // ------------------------------------------------------------------ input

  dispatch(act: string, arg = ''): void {
    clearTimeout(this.rideTimer); // any action cancels a pending auto-ride
    const h = this.commands[act];
    if (h) void h(arg as never);
  }

  private onClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    const act = btn.dataset.act!;
    this.sfx.unlock();
    if (act !== 'speed') this.sfx.play('click');
    this.dispatch(act, btn.dataset.arg ?? '');
  }

  overlayOpen(): boolean {
    return this.ui.glossary !== null || this.settingsOpen || !!document.querySelector('.modal-bg');
  }

  private context(): InputContext {
    if (this.ui.glossary !== null || this.settingsOpen) return 'overlay';
    if (this.battle) return 'battle';
    if (this.run && !this.setup && !this.hq) return 'run';
    return 'menu';
  }

  private onKey(e: KeyboardEvent): void {
    if (document.querySelector('.modal-bg')) return; // in-page dialogs handle their own keys
    const t = e.target as HTMLElement;
    const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT';
    const ctx = this.context();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing && !(ctx === 'overlay' && e.key === 'Escape')) return;
    // Enter on a focused button presses that button, not the main action.
    if (e.key === 'Enter' && t.tagName === 'BUTTON' && t.id !== 'primary-action' && ctx !== 'battle') return;
    const hit = resolveKey(ctx, e.key);
    if (!hit) return;
    if (hit.cmd === 'commit-battle' && !this.battle?.done) return;
    e.preventDefault();
    this.dispatch(hit.cmd, hit.arg);
  }

  // ------------------------------------------------------------------ menu / setup / save

  toMenu(): void {
    this.stopBattle();
    this.run = null;
    this.setup = null;
    this.hq = null;
    void this.refreshSlots().then(() => this.render());
  }

  async continueRun(slot: SlotId): Promise<void> {
    const text = await saves.load(slot);
    if (!text) return this.flash('No saved run in that slot.');
    const r = deserializeRun(text);
    this.slot = slot;
    if (!r.ok) {
      const backup = await saves.loadBackup(slot);
      const b = backup ? deserializeRun(backup) : null;
      if (b?.ok) {
        this.run = b.run;
        this.flash('The latest save was damaged; restored the previous save.');
        return this.render();
      }
      return this.flash(`Save could not be loaded: ${r.errors.join('; ')}`);
    }
    this.run = r.run;
    this.syncProfile(r.run);
    this.tab = 'floor';
    this.render();
  }

  readName(): string {
    return (this.root.querySelector<HTMLInputElement>('#setup-name')?.value ?? 'Silly Goose Inc.').slice(0, 28) || 'Silly Goose Inc.';
  }

  newSetup(o: { spec: string; seed: number; name: string; tier: number; mods: string[]; daily: DailyConfig | null; slot: SlotId }): void {
    const tier = Math.min(o.tier, o.daily ? o.tier : this.profile.tierUnlocked);
    const rules = buildRules({ tier, modifiers: o.mods, daily: o.daily?.date ?? null, unlocked: this.profile.unlocked });
    const st = startingTeamOptions(o.spec, o.seed, rules);
    this.hq = null;
    this.setup = { spec: o.spec, seed: o.seed, name: o.name, options: st.options, company: st.company, pick: 0, tier, mods: rules.modifiers, daily: o.daily, slot: o.slot, rules };
    this.render();
  }

  beginRun(): void {
    if (!this.setup) return;
    const s = this.setup;
    const company = { ...commitStart(s.company, s.options[s.pick]!), name: this.readName() };
    this.setup = null;
    this.tab = 'floor';
    this.slot = s.slot;
    const runId = `${s.daily ? `daily-${s.daily.date}` : `slot${s.slot}`}-${s.seed}-${Date.now().toString(36)}`;
    this.apply(R.newRun(company, s.seed, 1, { rules: s.rules, runId }), 'Welcome aboard. Your first stop: the Staffing Agency.');
  }

  // ------------------------------------------------------------------ battle playback

  startBattle(): void {
    if (!this.run) return;
    this.battle = new Battle(R.battleSetup(this.run));
    this.render();
    const canvas = this.root.querySelector<HTMLCanvasElement>('#arena')!;
    this.renderer = new BattleRenderer(canvas, this.root.querySelector<HTMLElement>('.perf'));
    this.renderer.reset();
    this.acc = 0;
    this.last = performance.now();
    this.setSpeed(this.settings.battleSpeed);
    const frame = (now: number) => {
      const b = this.battle;
      const r = this.renderer;
      if (!b || !r) return;
      const dt = Math.min(100, now - this.last);
      this.last = now;
      if (!b.done && this.speed > 0) {
        this.acc += dt * this.speed;
        while (this.acc >= STEP_MS && !b.done) {
          // Interpolation snapshot: only the state before the frame's last step is needed.
          if (this.acc < 2 * STEP_MS) r.capture(b);
          if (!b.step()) break;
          this.acc -= STEP_MS;
          this.feed(b, now);
        }
        if (b.done) this.feed(b, now);
      }
      r.draw(b, this.opts, b.done ? 1 : this.acc / STEP_MS, now, dt);
      if (b.done) this.onBattleDone(b);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private feed(b: Battle, now: number): void {
    const evs = b.drainEvents();
    if (!evs.length) return;
    for (const k of this.renderer!.ingest(b, evs, now, this.opts)) this.sfx.play(k);
  }

  private doneShown: Battle | null = null;
  private onBattleDone(b: Battle): void {
    if (this.doneShown === b) return;
    this.doneShown = b;
    const won = b.result().outcome === 'victory';
    this.render();
    this.root.querySelector<HTMLButtonElement>('#battle-done')?.focus();
    if (won && this.settings.autoContinue) this.autoTimer = window.setTimeout(() => this.battle === b && this.commitBattle(), 1200);
  }

  setSpeed(s: number): void {
    this.speed = s;
    if ((s === 1 || s === 2 || s === 4) && s !== this.settings.battleSpeed) {
      this.settings = { ...this.settings, battleSpeed: s };
      saveSettings(this.settings);
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-act="speed"]').forEach((btn) => btn.setAttribute('aria-pressed', String(Number(btn.dataset.arg) === s)));
  }

  /** Instant resolution still runs every simulation step; nothing is skipped. */
  instant(): void {
    if (!this.battle || !this.renderer) return;
    while (this.battle.step()) this.battle.drainEvents();
    this.renderer.ingest(this.battle, this.battle.drainEvents().filter((e) => e.type === 'end'), performance.now(), this.opts);
  }

  commitBattle(): void {
    if (!this.run || !this.battle?.done) return;
    const replayed: BattleResult = this.battle.result();
    this.stopBattle();
    this.apply(R.fight(this.run, replayed));
  }

  stopBattle(): void {
    clearTimeout(this.autoTimer);
    cancelAnimationFrame(this.raf);
    this.battle = null;
    this.renderer = null;
    this.doneShown = null;
  }

  updateSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    applySettings(this.settings);
    this.render();
  }

  // ------------------------------------------------------------------ rendering

  private overlays(screen: 'setup' | 'game' | 'battle'): string {
    if (this.ui.glossary !== null) return glossaryDialog(this.ui.glossary);
    if (this.settingsOpen) return settingsDialog(this.settings);
    if (!this.settings.hints) return '';
    const h = hintFor(this.run, screen, this.settings.hintsSeen);
    return h ? janetCard(h) : '';
  }

  /** Build the current screen's markup and patch it in. */
  render(): void {
    const pane = this.root.querySelector<HTMLElement>('.pane');
    if (pane) this.scrollMem.set(pane.dataset.key ?? '', pane.scrollTop);
    let html: string;
    let key: string;
    if (this.battle && this.run?.battle) {
      const b = this.battle;
      html = battleScreen(this.run.battle, b.done, b.done && b.result().outcome === 'victory', this.settings.autoContinue) + this.overlays('battle');
      key = 'battle';
    } else if (this.setup) {
      html = setupScreen(this.setup, this.profile) + this.overlays('setup');
      key = 'setup';
    } else if (this.hq) {
      html = hqScreen(this.profile, this.hq, '') + (this.settingsOpen ? settingsDialog(this.settings) : '');
      key = `hq-${this.hq}`;
    } else if (!this.run) {
      html = menuScreen(this.slotInfo, this.profile, dailyConfig(localDate(new Date()))) + (this.ui.glossary !== null ? glossaryDialog(this.ui.glossary) : this.settingsOpen ? settingsDialog(this.settings) : '');
      key = 'menu';
    } else {
      const run = this.run;
      const manage = MANAGE_PHASES.includes(run.phase) && !inEmergency(run.company);
      const body =
        this.tab === 'team'
          ? `<div class="helpers-bar">${helperButtons(run, manage)}</div>${personnel(run, manage, this.ui.rosterSort)}${inventory(run, manage, this.ui.gearSort)}`
          : this.tab === 'company'
            ? `${corporate(run, manage)}<details class="logbox"><summary>Company log</summary>${logView(run)}</details>`
            : floorScreen(run, { ui: this.ui, fights: (this.profile.playtest?.fights ?? []).filter((f) => f.runId === run.runId) });
      const paneKey = this.tab === 'floor' ? `pane-floor-${run.company.floor}-${run.phase}` : `pane-${this.tab}`;
      html = runShell(run, { tab: this.tab, body, paneKey }) + this.overlays('game');
      key = paneKey;
    }
    morph(this.root, html);
    transition(this.root, key, this.settings.reducedMotion);
    const fresh = this.root.querySelector<HTMLElement>('.pane');
    if (fresh && fresh !== pane) fresh.scrollTop = this.scrollMem.get(fresh.dataset.key ?? '') ?? 0;
    if (key === 'menu') resetTransition();
  }
}

function helperButtons(run: RunState, manage: boolean): string {
  if (!manage) return '';
  const pending = run.company.employees.some((e) => e.pendingLevelOffers.length);
  const spares = run.company.gear.some((g) => g.location.kind === 'inventory');
  return `${pending ? `<button data-act="suggest-levels" data-tip="Pick the suggested option (★) for every waiting level-up. Mastery choices stay yours.">★ Use suggested level-ups</button>` : ''}${
    spares ? `<button data-act="equip-best" data-tip="Equip spare gear where it helps most. Shows a preview first and never spends into the next payday.">⚡ Equip best spares</button>` : ''
  }`;
}

export { esc };
