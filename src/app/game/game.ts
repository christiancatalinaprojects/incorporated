/**
 * Playable run UI (M4 checkpoint, D-060 early corporate style). One controller owns the
 * RunState; every user action maps to a pure sim transition, then the screen re-renders
 * and the run autosaves. Presentation never decides outcomes: battles replay the exact
 * BattleSetup the sim commits (fight() verifies the trace hash).
 */
import { Battle } from '../../sim/combat/battle';
import type { BattleResult, UnitSpec } from '../../sim/combat/types';
import { findEmployee, setFormation, workforceCapOf, type Company } from '../../sim/company/company';
import { GEAR } from '../../sim/company/content';
import { dismiss } from '../../sim/company/discipline';
import { salaryOf, type Employee } from '../../sim/company/employee';
import { emergencyOptions, forecast, inEmergency } from '../../sim/company/finance';
import { equip, previewEquip, sell, unequip, upgrade, upgradeCost } from '../../sim/company/gear';
import { buySkill } from '../../sim/company/management';
import { canPromote, promote, resolveLevelOffer, resolveMastery, startMastery } from '../../sim/company/progression';
import { agencyHireCost, buy, hireFromAgency, reroll, rerollCost } from '../../sim/company/shop';
import { MANAGEMENT_SPECS, commitStart, startConfig, startingTeamOptions } from '../../sim/company/start';
import { hireCost } from '../../sim/company/employee';
import { EVENTS, choiceAvailable, choiceCost } from '../../sim/run/events';
import * as R from '../../sim/run/run';
import { BOSS_DEFS, ELITE_DEFS, eliteFor, eliteName } from '../../sim/run/enemies';
import type { RunState } from '../../sim/run/run';
import type { FightLog } from '../../sim/meta/profile';
import { ASSETS, POLICIES } from '../../sim/company/corporate';
import { effectText } from './fmt';
import { weaponSummary } from './panels';
import { deserializeRun, serializeRun } from '../../sim/run/save';
import { BattleRenderer, type RenderOptions } from '../battle/renderer';
import {
  FLOOR_ICON, FLOOR_LABEL, archetypeName, assetName, bossBlurb, bossName, deptName, envName, esc, gearName, money, pct, persName, planBlurb, planName, policyName, rankName, specBlurb, specName, traitName, traitPolarity,
} from './fmt';
import { corporate, inventory, personnel } from './panels';
import { gearFitBlock, glossaryDialog, leaveReminders, paydayInfo, primaryAction, reserveWarning, runTimeline, staffSummary, statusStrip, tip, type GearSort, type RosterSort } from './qol';
import { installTooltips } from './tooltips';
import { saves, slotSummary, type SlotId } from './store';
import { askConfirm, askText } from './dialog';
import { applyCosmetics, dailyCard, hqScreen, menuSlots, officeColors, rulesPanel, type HqTab } from './hq';
import { ACHIEVEMENTS, addNote, buyResearch, deserializeProfile, equipCosmetic, newProfile, reputationAvailable, serializeProfile, syncRun, type Profile } from '../../sim/meta/profile';
import { TIERS, buildRules, type RunRules } from '../../sim/meta/rules';
import { dailyConfig, localDate, type DailyConfig } from '../../sim/meta/daily';
import { applySettings, loadSettings, saveSettings, type Settings } from './settings';
import { SoundBoard, sfxForEvent } from './sfx';
import { defeatExplanation, hintFor } from './hints';
import eventSeeds from '../../../content/seeds/events.json';

type Tab = 'floor' | 'team' | 'company';
type ShopSort = 'shelf' | 'price' | 'slot' | 'rarity';
type Setup = { spec: string; seed: number; name: string; options: Employee[][]; company: Company; pick: number; tier: number; mods: string[]; daily: DailyConfig | null; slot: SlotId; rules: RunRules };

const MANAGE_PHASES: R.Phase[] = ['elevator', 'shop', 'agency', 'maintenance', 'policyVendor', 'eventResult', 'encounter', 'report', 'eliteOffer'];
const EVENT_TEXT = new Map((eventSeeds as Array<{ id: string; direction: string }>).map((e) => [e.id, e.direction]));

export class Game {
  private run: RunState | null = null;
  private setup: Setup | null = null;
  private tab: Tab = 'floor';
  private toast = '';
  private battle: Battle | null = null;
  private renderer: BattleRenderer | null = null;
  private speed = 1;
  private acc = 0;
  private last = 0;
  private raf = 0;
  private profile: Profile = newProfile();
  private slot: SlotId = '1';
  private slotInfo: Record<SlotId, ReturnType<typeof slotSummary>> = { '1': null, '2': null, '3': null, daily: null };
  private hq: HqTab | null = null;
  private settings: Settings = loadSettings();
  private settingsOpen = false;
  /** M8 QoL view state (not saved with the run). */
  private ui = { rosterSort: 'default' as RosterSort, gearSort: 'slot' as GearSort, shopSort: 'shelf' as ShopSort, hideUnaffordable: false, glossary: null as string | null };
  private autoTimer = 0;
  private readonly sfx = new SoundBoard(() => this.settings);
  private get opts(): RenderOptions {
    return { showAllNumbers: this.settings.showAllNumbers, reducedMotion: this.settings.reducedMotion, office: officeColors(this.profile) };
  }

  constructor(private readonly root: HTMLElement, private readonly openLab: () => void) {
    applySettings(this.settings);
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('change', (e) => this.onChange(e));
    root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id !== 'gloss-q') return;
      this.ui.glossary = t.value;
      const list = this.root.querySelector('.gloss-list');
      const tmp = document.createElement('div');
      tmp.innerHTML = glossaryDialog(t.value);
      const fresh = tmp.querySelector('.gloss-list');
      if (list && fresh) list.replaceWith(fresh);
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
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
          this.toast = 'Your profile was damaged; restored the previous copy.';
        } else this.toast = `Profile could not be loaded (${r.errors.join('; ')}). Starting fresh; the damaged copy was kept.`;
      }
    }
    applyCosmetics(this.profile);
    await this.refreshSlots();
    this.render();
  }

  private async refreshSlots(): Promise<void> {
    for (const id of ['1', '2', '3', 'daily'] as SlotId[]) this.slotInfo[id] = slotSummary(await saves.load(id));
  }

  /** Pay reputation/achievements for the run so far (idempotent) and persist the profile. */
  private syncProfile(run: RunState): void {
    const r = syncRun(this.profile, run, localDate(new Date()));
    if (r.profile === this.profile) return;
    this.profile = r.profile;
    void saves.saveProfile(serializeProfile(this.profile));
    for (const id of r.achievements) {
      const a = ACHIEVEMENTS.find((x) => x.id === id)!;
      this.toast = `🏆 Achievement unlocked: ${a.name} (+${a.reputation} reputation)`;
      this.sfx.play('levelup');
    }
    if (r.tierUnlocked) this.toast = `New difficulty tier unlocked: ${TIERS[r.tierUnlocked - 1]!.name}!`;
  }

  private saveProfileNow(msg = ''): void {
    void saves.saveProfile(serializeProfile(this.profile));
    applyCosmetics(this.profile);
    this.toast = msg;
    this.render();
  }

  // ------------------------------------------------------------------ state changes

  private apply(next: RunState, msg = ''): void {
    if (next === this.run) {
      if (msg) this.flash(msg);
      return;
    }
    this.run = next;
    this.toast = msg;
    this.syncProfile(next);
    void saves.save(this.slot, serializeRun(next)).then((ok) => {
      if (!ok) this.flash('Warning: the game could not be saved on this device.');
    });
    this.render();
  }

  private company(op: (c: Company) => { ok: boolean; company: Company; reason?: string }, okMsg = ''): void {
    if (!this.run) return;
    const r = op(this.run.company);
    if (!r.ok) return this.flash(humanReason(r.reason));
    this.apply(R.withCompany(this.run, () => r.company), okMsg);
  }

  private flash(msg: string): void {
    this.toast = msg;
    const el = this.root.querySelector('#toast');
    if (el) el.textContent = msg;
  }

  // ------------------------------------------------------------------ input

  private onKey(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement).tagName;
    if (document.querySelector('.modal-bg')) return; // in-page dialogs handle their own keys
    if (e.key === 'Escape' && (this.ui.glossary !== null || this.settingsOpen)) {
      e.preventDefault();
      this.ui.glossary = null;
      this.settingsOpen = false;
      return this.battle ? void this.root.querySelectorAll('.settings-dlg').forEach((el) => el.remove()) : this.render();
    }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.battle) {
      if (e.key === ' ') {
        e.preventDefault();
        this.setSpeed(this.speed === 0 ? this.settings.battleSpeed : 0);
      } else if (e.key === '1') this.setSpeed(1);
      else if (e.key === '2') this.setSpeed(2);
      else if (e.key === '3' || e.key === '4') this.setSpeed(4);
      else if (e.key.toLowerCase() === 'i') this.instant();
      else if (e.key === 'Enter' && this.battle.done) {
        e.preventDefault();
        this.commitBattle();
      }
      return;
    }
    if (e.key === 'Enter' && this.ui.glossary === null && !this.settingsOpen) {
      const btn = this.root.querySelector<HTMLButtonElement>('#primary-action');
      if (btn && !btn.disabled && (tag === 'BODY' || tag === 'DIV' || (e.target as HTMLElement) === btn)) {
        e.preventDefault();
        btn.click();
      }
    }
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLSelectElement;
    const setting = (t as HTMLElement).dataset.setting as keyof Settings | undefined;
    if (setting) {
      const input = t as unknown as HTMLInputElement;
      const v = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : Number(input.value);
      this.updateSettings({ [setting]: v } as Partial<Settings>);
      if (setting === 'sfxVolume' || setting === 'masterVolume') this.sfx.play('hit');
      return;
    }
    const uiKey = (t as HTMLElement).dataset.ui as keyof Game['ui'] | undefined;
    if (uiKey) {
      const input = t as unknown as HTMLInputElement;
      (this.ui as Record<string, unknown>)[uiKey] = input.type === 'checkbox' ? input.checked : t.value;
      return this.render();
    }
    if (t.dataset.formation && this.run) {
      const id = t.dataset.formation;
      const row = t.value === 'auto' ? null : (t.value as 'front' | 'mid' | 'back');
      return this.apply(R.withCompany(this.run, (c) => setFormation(c, id, row)), 'Formation updated.');
    }
    if (t.dataset.equip && t.value && this.run) {
      const inst = t.dataset.equip;
      const pv = previewEquip(this.run.company, inst, t.value);
      if (!pv.ok) return this.flash(humanReason(pv.reason));
      const target = t.value;
      return void this.guardSpend(pv.fee).then((ok) => (ok ? this.company((c) => equip(c, inst, target), `Equipped (${money(pv.fee)} fee).`) : this.render()));
    }
    if (t.id === 'setup-spec' && this.setup) this.newSetup({ ...this.setup, spec: t.value, name: this.readName() });
    if (t.id === 'setup-tier' && this.setup) this.newSetup({ ...this.setup, tier: Number(t.value), name: this.readName() });
    if ((t as HTMLElement).dataset.mod && this.setup) {
      const id = (t as HTMLElement).dataset.mod!;
      const on = (t as unknown as HTMLInputElement).checked;
      this.newSetup({ ...this.setup, mods: on ? [...this.setup.mods, id] : this.setup.mods.filter((m) => m !== id), name: this.readName() });
    }
    if (t.id === 'import-file') void this.importBundle((t as unknown as HTMLInputElement).files?.[0]);
  }

  private onClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    const act = btn.dataset.act!;
    const arg = btn.dataset.arg ?? '';
    const run = this.run;
    this.sfx.unlock();
    if (act !== 'speed') this.sfx.play('click');
    switch (act) {
      case 'settings': this.settingsOpen = true; return this.render();
      case 'settings-close': this.settingsOpen = false; return this.render();
      case 'hints-reset': this.updateSettings({ hintsSeen: [], hints: true }); return this.flash('Janet will show her tips again.');
      case 'hint-ok': return this.updateSettings({ hintsSeen: [...this.settings.hintsSeen, arg] });
      case 'hint-off': return this.updateSettings({ hints: false });
      case 'sound-test': return this.sfx.play('payday');
      // menu & setup
      case 'menu': return this.toMenu();
      case 'continue': return void this.continueRun((arg || '1') as SlotId);
      case 'new': {
        const slot = (arg || '1') as SlotId;
        const info = this.slotInfo[slot];
        const go = () => this.newSetup({ spec: 'SPEC-ENTREPRENEUR', seed: (Date.now() % 1_000_000) + 1, name: 'Silly Goose Inc.', tier: this.profile.tierUnlocked, mods: [], daily: null, slot });
        if (info && info.phase !== 'gameOver' && info.phase !== 'victory') return void askConfirm(`Start a new run in this slot? "${info.name}" will be replaced once the new company is incorporated.`, 'Start new run').then((ok) => ok && go());
        return go();
      }
      case 'daily': {
        const d = dailyConfig(localDate(new Date()));
        return this.newSetup({ spec: d.spec, seed: d.seed, name: 'Daily Grind LLC', tier: d.tier, mods: d.modifiers, daily: d, slot: 'daily' });
      }
      case 'delete-slot': {
        const slot = arg as SlotId;
        return void askConfirm(`Delete the run in ${slot === 'daily' ? 'the daily slot' : 'slot ' + slot}? Progress already earned (reputation, records) is kept.`, 'Delete', true).then((ok) => {
          if (ok) void saves.clear(slot).then(() => this.refreshSlots()).then(() => this.render());
        });
      }
      case 'hq': this.hq = 'research'; return this.render();
      case 'hq-tab': this.hq = arg as HqTab; return this.render();
      case 'research': {
        const r = buyResearch(this.profile, arg);
        if (!r.ok) return this.flash(humanReason(r.reason));
        this.profile = r.profile;
        this.sfx.play('buy');
        return this.saveProfileNow('Research complete. New content will appear in future runs.');
      }
      case 'equip-cos': this.profile = equipCosmetic(this.profile, arg); return this.saveProfileNow('Cosmetic equipped.');
      case 'export': return void this.exportBundle();
      case 'retire': return this.toMenu();
      case 'expand': if (this.run) { this.tab = 'floor'; return this.apply(R.continueEndless(this.run), 'Corporate Expansion: floor 51 and beyond. Caps stay the same; the tower does not.'); } return;
      case 'lab': this.stopBattle(); return this.openLab();
      case 'reroll-seed': return this.setup && !this.setup.daily ? this.newSetup({ ...this.setup, seed: this.setup.seed + 1, name: this.readName() }) : undefined;
      case 'pick-team': if (this.setup) { this.setup.pick = Number(arg); this.render(); } return;
      case 'begin': return this.beginRun();
      case 'tab': this.tab = arg as Tab; return this.render();
      case 'glossary': this.ui.glossary = ''; this.render(); return void this.root.querySelector<HTMLInputElement>('#gloss-q')?.focus();
      case 'glossary-close': this.ui.glossary = null; return this.battle ? void this.root.querySelectorAll('.settings-dlg').forEach((el) => el.remove()) : this.render();
    }
    if (!run) return;
    switch (act) {
      case 'note': {
        return void askText(`Playtest note — floor ${run.company.floor}`, 'What did you notice? (balance, bugs, confusing bits, funny moments…)').then((text) => {
          if (!text || !this.run) return;
          this.profile = addNote(this.profile, this.run, text, localDate(new Date()));
          void saves.saveProfile(serializeProfile(this.profile));
          this.flash('Note saved. It goes into your next export.');
        });
      }
      case 'ride': return void this.leaveCheck().then((ok) => ok && this.run && this.apply(R.enterFloor(this.run)));
      case 'ack-incident': return this.apply(R.acknowledgeIncident(run));
      case 'start-battle': return this.startBattle();
      case 'speed': return this.setSpeed(Number(arg));
      case 'instant': return this.instant();
      case 'commit-battle': return this.commitBattle();
      case 'continue-report': return this.apply(R.continueFromReport(run));
      case 'claim': return this.apply(R.claimReward(run, arg));
      case 'choose-event': {
        const ch = EVENTS.get(run.eventId!)?.choices.find((x) => x.id === arg);
        return void this.guardSpend(ch ? choiceCost(run.company, ch) : 0).then((ok) => ok && this.run && this.apply(R.chooseEvent(this.run, arg)));
      }
      case 'hire-event': return this.apply(R.hireEventCandidate(run));
      case 'leave': {
        const check = run.phase === 'eventResult' ? Promise.resolve(true) : this.leaveCheck();
        return void check.then((ok) => {
          if (!ok || !this.run) return;
          this.tab = 'floor';
          this.apply(R.leaveActivity(this.run));
        });
      }
      case 'buy': {
        const offer = run.company.shop?.offers.find((o) => o.slot === Number(arg));
        return void this.guardSpend(offer?.price ?? 0).then((ok) => {
          if (!ok) return;
          this.sfx.play('buy');
          this.company((c) => buy(c, Number(arg)), 'Purchased.');
        });
      }
      case 'reroll-shop': return void this.guardSpend(rerollCost(run.company)).then((ok) => ok && this.company((c) => reroll(c), 'Shelves restocked.'));
      case 'hire-agency': {
        const cand = run.company.agency?.candidates.find((x) => x.id === arg);
        return void this.guardSpend(cand ? agencyHireCost(run.company, cand) : 0).then((ok) => ok && this.company((c) => hireFromAgency(c, arg), 'Hired!'));
      }
      case 'elite-yes': return this.apply(R.answerEliteOffer(run, true));
      case 'elite-no': return this.apply(R.answerEliteOffer(run, false));
      case 'payday': this.sfx.play('payday'); return this.apply(R.settlePayday(run));
      case 'em-sell': return this.apply(R.emergencySellItem(run, arg));
      case 'em-giveup': return void askConfirm('Declare bankruptcy? The run ends.', 'Declare bankruptcy', true).then((ok) => ok && this.run && this.apply(R.tryResolveEmergency(this.run, true)));
      case 'em-retry': return this.apply(R.tryResolveEmergency(run));
      // management
      case 'unequip': return this.company((c) => unequip(c, arg), 'Unequipped.');
      case 'sell': return this.company((c) => sell(c, arg), 'Sold.');
      case 'upgrade': {
        const g = run.company.gear.find((x) => x.instanceId === arg);
        const holder = g && g.location.kind === 'slot' ? findEmployee(run.company, g.location.employeeId) ?? undefined : undefined;
        const cost = g ? (upgradeCost(g, holder, run.company) ?? 0) : 0;
        return void this.guardSpend(cost).then((ok) => ok && this.company((c) => upgrade(c, arg, 'maintenance'), 'Upgraded!'));
      }
      case 'level': { const [id, offer, i] = arg.split('|'); this.sfx.play('levelup'); return this.company((c) => resolveLevelOffer(c, id!, offer!, Number(i))); }
      case 'promote': return this.company((c) => promote(c, arg), 'Promoted! Their salary went up.');
      case 'startMastery': return this.company((c) => startMastery(c, arg));
      case 'mastery': { const [id, ch] = arg.split('|'); return this.company((c) => resolveMastery(c, id!, ch!)); }
      case 'dismiss': {
        const emp = findEmployee(run.company, arg);
        if (emp) void askConfirm(`Dismiss ${emp.name}? Severance is paid and their gear returns to inventory.`, 'Dismiss', true).then((ok) => ok && this.company((c) => dismiss(c, arg), `${emp.name} was let go.`));
        return;
      }
      case 'skill': return this.company((c) => buySkill(c, arg), 'Skill acquired.');
    }
  }

  // ------------------------------------------------------------------ menu / setup

  /** Payday reserve warning (D-100): confirm spending that would leave too little for the next payday. */
  private guardSpend(cost: number): Promise<boolean> {
    if (!this.run) return Promise.resolve(false);
    const w = reserveWarning(this.run, cost);
    if (!w || cost > this.run.company.ledger.balance) return Promise.resolve(true); // unaffordable: the sim refuses with its own message
    return askConfirm(w, 'Spend it anyway', false, [], 'Payday check');
  }

  /** Leave-floor reminders (D-100). Off in Settings → Gameplay. */
  private leaveCheck(): Promise<boolean> {
    if (!this.run || !this.settings.leaveCheck) return Promise.resolve(true);
    const items = leaveReminders(this.run);
    if (!items.length) return Promise.resolve(true);
    return askConfirm('Before you go:', 'Go anyway', false, items, 'Anything else on this floor?');
  }

  private toMenu(): void {
    this.stopBattle();
    this.run = null;
    this.setup = null;
    this.hq = null;
    void this.refreshSlots().then(() => this.render());
  }

  private async continueRun(slot: SlotId): Promise<void> {
    const text = await saves.load(slot);
    if (!text) return this.flash('No saved run in that slot.');
    const r = deserializeRun(text);
    this.slot = slot;
    if (!r.ok) {
      const backup = await saves.loadBackup(slot);
      const b = backup ? deserializeRun(backup) : null;
      if (b?.ok) {
        this.run = b.run;
        this.toast = 'The latest save was damaged; restored the previous save.';
        return this.render();
      }
      return this.flash(`Save could not be loaded: ${r.errors.join('; ')}`);
    }
    this.run = r.run;
    this.syncProfile(r.run);
    this.tab = 'floor';
    this.render();
  }

  private async exportBundle(): Promise<void> {
    const slots: Record<string, string | null> = {};
    for (const id of ['1', '2', '3', 'daily'] as SlotId[]) slots[id] = await saves.load(id);
    const bundle = JSON.stringify({ format: 'incorporated-bundle', version: 1, exported: localDate(new Date()), profile: serializeProfile(this.profile), slots });
    const filename = `incorporated-backup-${localDate(new Date())}.json`;
    // Hosted playtest build: the page's "downloads" capability; plain browsers: a normal download link.
    const host = (window as unknown as { claude?: { use(n: string): Promise<{ save(o: { filename: string; data: string }): Promise<unknown> } | null> } }).claude;
    if (host) {
      try {
        const dl = await host.use('downloads');
        if (dl) {
          await dl.save({ filename, data: bundle });
          return this.flash('Exported. Send that file to Claude after your session.');
        }
      } catch {
        /* declined or unavailable: fall through to copy */
      }
      try {
        await navigator.clipboard.writeText(bundle);
        return this.flash('Download unavailable here, so the backup was copied to your clipboard. Paste it into a message or a .json file.');
      } catch {
        return this.flash('Export could not be saved or copied in this view.');
      }
    }
    const url = URL.createObjectURL(new Blob([bundle], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    this.flash('Exported. Keep that file somewhere safe.');
  }

  /** Import replaces everything only after every part validates (no partial application). */
  private async importBundle(file: File | undefined): Promise<void> {
    if (!file) return;
    let bundle: { format?: string; profile?: string; slots?: Record<string, string | null> };
    try {
      bundle = JSON.parse(await file.text());
    } catch {
      return this.flash('That file is not a valid Incorporated backup.');
    }
    if (bundle.format !== 'incorporated-bundle' || typeof bundle.profile !== 'string') return this.flash('That file is not an Incorporated backup.');
    const prof = deserializeProfile(bundle.profile);
    if (!prof.ok) return this.flash(`Import rejected: ${prof.errors.join('; ')}`);
    const slots: Array<[SlotId, string | null]> = [];
    for (const id of ['1', '2', '3', 'daily'] as SlotId[]) {
      const t = bundle.slots?.[id] ?? null;
      if (t) {
        const r = deserializeRun(t);
        if (!r.ok) return this.flash(`Import rejected: slot ${id}: ${r.errors.join('; ')}`);
      }
      slots.push([id, t]);
    }
    if (!(await askConfirm('Replace your profile and all run slots on this device with this backup?', 'Replace everything', true))) return;
    for (const [id, t] of slots) {
      if (t) await saves.save(id, t);
      else await saves.clear(id);
    }
    this.profile = prof.profile;
    await saves.saveProfile(serializeProfile(this.profile));
    applyCosmetics(this.profile);
    await this.refreshSlots();
    this.toast = 'Backup imported.';
    this.render();
  }

  private readName(): string {
    return (this.root.querySelector<HTMLInputElement>('#setup-name')?.value ?? 'Silly Goose Inc.').slice(0, 28) || 'Silly Goose Inc.';
  }

  private newSetup(o: { spec: string; seed: number; name: string; tier: number; mods: string[]; daily: DailyConfig | null; slot: SlotId }): void {
    const tier = Math.min(o.tier, o.daily ? o.tier : this.profile.tierUnlocked);
    const rules = buildRules({ tier, modifiers: o.mods, daily: o.daily?.date ?? null, unlocked: this.profile.unlocked });
    const st = startingTeamOptions(o.spec, o.seed, rules);
    this.hq = null;
    this.setup = { spec: o.spec, seed: o.seed, name: o.name, options: st.options, company: st.company, pick: 0, tier, mods: rules.modifiers, daily: o.daily, slot: o.slot, rules };
    this.render();
  }

  private beginRun(): void {
    if (!this.setup) return;
    const s = this.setup;
    const company = { ...commitStart(s.company, s.options[s.pick]!), name: this.readName() };
    this.setup = null;
    this.tab = 'floor';
    this.slot = s.slot;
    const runId = `${s.daily ? `daily-${s.daily.date}` : `slot${s.slot}`}-${s.seed}-${Date.now().toString(36)}`;
    this.apply(R.newRun(company, s.seed, 1, { rules: s.rules, runId }), 'Welcome aboard. Your first stop: the Staffing Agency.');
  }

  // ------------------------------------------------------------------ battle presentation

  private startBattle(): void {
    if (!this.run) return;
    this.battle = new Battle(R.battleSetup(this.run));
    this.render();
    const canvas = this.root.querySelector<HTMLCanvasElement>('#arena')!;
    this.renderer = new BattleRenderer(canvas);
    this.renderer.reset();
    this.acc = 0;
    this.last = performance.now();
    this.setSpeed(this.settings.battleSpeed);
    const frame = (now: number) => {
      if (!this.battle || !this.renderer) return;
      const dt = Math.min(100, now - this.last);
      this.last = now;
      if (!this.battle.done && this.speed > 0) {
        this.acc += dt * this.speed;
        while (this.acc >= 10 && this.battle.step()) {
          this.acc -= 10;
          const evs = this.battle.drainEvents();
          this.renderer.ingest(this.battle, evs, now, this.opts);
          this.playBattleSounds(evs);
        }
        if (this.battle.done) {
          const evs = this.battle.drainEvents();
          this.renderer.ingest(this.battle, evs, now, this.opts);
          this.playBattleSounds(evs);
        }
      }
      this.renderer.draw(this.battle, this.opts);
      const done = this.root.querySelector<HTMLButtonElement>('#battle-done');
      if (done && this.battle.done && done.hidden) {
        done.hidden = false;
        const won = this.battle.result().outcome === 'victory';
        done.textContent = won ? 'Victory! See report ▸' : 'Defeat… ▸';
        done.focus();
        if (won && this.settings.autoContinue) {
          const b = this.battle;
          done.textContent = 'Victory! Continuing…';
          this.autoTimer = window.setTimeout(() => this.battle === b && this.commitBattle(), 1200);
        }
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private playBattleSounds(evs: ReturnType<Battle['drainEvents']>): void {
    for (const e of evs) {
      const k = sfxForEvent(e as never, e.type === 'ko' && e.unit.startsWith('player:'));
      if (k) this.sfx.play(k);
    }
  }

  private updateSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    applySettings(this.settings);
    if (this.battle) {
      // Never rebuild the arena mid-fight; just dismiss the overlay.
      this.root.querySelectorAll('.janet, .settings-dlg').forEach((el) => el.remove());
      return;
    }
    this.render();
  }

  /** Settings dialog + Janet's tip card, layered over whichever screen is showing. */
  private overlays(screen: 'setup' | 'game' | 'battle'): string {
    if (this.ui.glossary !== null) return glossaryDialog(this.ui.glossary);
    if (this.settingsOpen) return settingsDialog(this.settings);
    if (!this.settings.hints) return '';
    const h = hintFor(this.run, screen, this.settings.hintsSeen);
    if (!h) return '';
    return `<aside class="janet" role="dialog" aria-label="Tip from Janet"><div class="janet-face" aria-hidden="true">👩‍💼</div><div><div class="janet-h">Janet: ${esc(h.title)}</div><p>${esc(h.text)}</p>
      <button class="primary" data-act="hint-ok" data-arg="${h.id}">Got it</button> <button data-act="hint-off">Skip all tips</button></div></aside>`;
  }

  private setSpeed(s: number): void {
    this.speed = s;
    if ((s === 1 || s === 2 || s === 4) && s !== this.settings.battleSpeed) {
      this.settings = { ...this.settings, battleSpeed: s };
      saveSettings(this.settings);
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-act="speed"]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.arg) === s)));
  }

  /** Instant resolution still runs every simulation step; nothing is skipped. */
  private instant(): void {
    if (!this.battle || !this.renderer) return;
    while (this.battle.step()) this.battle.drainEvents();
    this.renderer.ingest(this.battle, this.battle.drainEvents().filter((e) => e.type === 'end'), performance.now(), this.opts);
  }

  private commitBattle(): void {
    if (!this.run || !this.battle?.done) return;
    const replayed: BattleResult = this.battle.result();
    this.stopBattle();
    this.apply(R.fight(this.run, replayed));
  }

  private stopBattle(): void {
    clearTimeout(this.autoTimer);
    cancelAnimationFrame(this.raf);
    this.battle = null;
    this.renderer = null;
  }

  // ------------------------------------------------------------------ rendering

  private render(): void {
    if (this.battle) return this.renderBattle();
    if (this.setup) return this.renderSetup();
    if (this.hq) {
      this.root.innerHTML = hqScreen(this.profile, this.hq, this.toast) + (this.settingsOpen ? settingsDialog(this.settings) : '');
      this.toast = '';
      return;
    }
    if (!this.run) return this.renderMenu();
    const run = this.run;
    const manage = MANAGE_PHASES.includes(run.phase) && !inEmergency(run.company);
    const attention = pendingCount(run.company) + run.company.employees.filter((e) => canPromote(e)).length;
    const tabs: Array<[Tab, string]> = [['floor', `${FLOOR_ICON[floorType(run)] ?? '🏢'} Floor`], ['team', `👥 Team${attention ? ` <span class="tab-badge">${attention}</span>` : ''}`], ['company', '🏛 Company']];
    if (!tabs.some(([id]) => id === this.tab)) this.tab = 'floor';
    const body =
      this.tab === 'team'
        ? `${personnel(run, manage, this.ui.rosterSort)}${inventory(run, manage, this.ui.gearSort)}`
        : this.tab === 'company'
          ? `${corporate(run, manage)}<details class="logbox"><summary>Company log</summary>${logView(run)}</details>`
          : this.floorScreen(run);
    const primary = this.tab === 'floor' ? primaryAction(run) : null;
    this.root.innerHTML = `
    <div class="win game">
      <div class="titlebar">Incorporated.exe <span class="tag-dim">playtest M8</span><button class="tb-btn" data-act="menu" type="button" data-tip="Save and return to the main menu">☰ Menu</button><button class="tb-btn" data-act="settings" type="button" aria-label="Settings">⚙</button><button class="tb-btn" data-act="glossary" type="button" aria-label="Glossary" data-tip="Glossary: every rule, trait and term">📖</button><button class="tb-btn" data-act="note" type="button" data-tip="Write a playtest note">📝 Note</button></div>
      ${statusStrip(run)}
      <section class="main">
        <nav class="tabs" role="tablist">${tabs.map(([id, label]) => `<button role="tab" aria-selected="${this.tab === id}" data-act="tab" data-arg="${id}">${label}</button>`).join('')}</nav>
        <div class="pane">${body}</div>
        <div class="actionbar"><div id="toast" class="toast" role="status" aria-live="polite">${esc(this.toast)}</div>${
          primary ? `<button id="primary-action" class="primary big" data-act="${primary.act}"${primary.arg ? ` data-arg="${primary.arg}"` : ''} aria-keyshortcuts="Enter">${esc(primary.label)}</button>` : this.tab !== 'floor' ? `<button data-act="tab" data-arg="floor">◂ Back to floor</button>` : ''
        }</div>
      </section>
    </div>${this.overlays('game')}`;
    this.toast = '';
  }

  private renderMenu(): void {
    const today = dailyConfig(localDate(new Date()));
    this.root.innerHTML = `
    <div class="win menu">
      <div class="titlebar">Incorporated.exe</div>
      <div class="menu-body">
        <h1>INCORPORATED</h1>
        <p class="tagline">Fifty floors. One company. Zero work–life balance.</p>
        ${menuSlots(this.slotInfo)}
        ${dailyCard(today, this.profile.records.daily[today.date])}
        <div class="menu-buttons row-buttons">
          <button data-act="hq">🏢 Corporate HQ <span class="dim small">(${reputationAvailable(this.profile)} rep)</span></button>
          <button data-act="settings">⚙ Settings</button>
          <button data-act="glossary">📖 Glossary</button>
          <button data-act="lab">🧪 Combat Lab (internal)</button>
        </div>
        <p class="dim small">Playtest build (M8): placeholder stick figures and copy. Works offline once loaded. Everything saves on this device.</p>
      </div>
      <div id="toast" class="toast" role="status">${esc(this.toast)}</div>
    </div>${this.ui.glossary !== null ? glossaryDialog(this.ui.glossary) : this.settingsOpen ? settingsDialog(this.settings) : ''}`;
    this.toast = '';
  }

  private renderSetup(): void {
    const s = this.setup!;
    const cfg = startConfig(s.spec);
    const emp = (e: Employee) => `<li><strong>${esc(e.name)}</strong>${e.uniqueId ? ' ★' : ''} — ${deptName(e.department)}, ${persName(e.personality)} <span class="dim">${money(salaryOf(e))}/act</span><div class="traits">${e.traits.map((t) => `<span class="trait ${traitPolarity(t)}">${esc(traitName(t))}</span>`).join('')}</div></li>`;
    this.root.innerHTML = `
    <div class="win setup">
      <div class="titlebar">New Company Registration Form <button class="tb-btn" data-act="menu" type="button">✕</button><button class="tb-btn" data-act="settings" type="button" aria-label="Settings">⚙</button></div>
      <div class="setup-body">
        <fieldset><legend>1. Company</legend>
          <label>Name <input id="setup-name" maxlength="28" value="${esc(s.name)}"></label>
          <label>Management style <select id="setup-spec" ${s.daily ? 'disabled' : ''}>${MANAGEMENT_SPECS.map((id) => `<option value="${id}" ${id === s.spec ? 'selected' : ''}>${specName(id)}</option>`).join('')}</select></label>
          <p class="note"><strong>${specName(s.spec)}:</strong> ${esc(specBlurb(s.spec))}. ${cfg.employees} employees, up to ${cfg.workforceCap}, ${money(cfg.funds * 100)} starting cash, ${money(cfg.payrollCapacity * 100)}/act payroll capacity, <strong>${planName(cfg.healthPlan)}</strong> (${esc(planBlurb(cfg.healthPlan))}).</p>
        </fieldset>
        <fieldset><legend>2. Founding team</legend>
          <div class="team-options">${s.options
            .map((team, i) => `<button class="team ${s.pick === i ? 'sel' : ''}" aria-pressed="${s.pick === i}" data-act="pick-team" data-arg="${i}"><div class="team-h">Option ${String.fromCharCode(65 + i)}</div><ul>${team.map(emp).join('')}</ul></button>`)
            .join('')}</div>
          ${s.daily ? '<span class="dim small">Daily challenge: same teams for everyone today.</span>' : `<button data-act="reroll-seed">↻ Different candidates</button> <span class="dim small">seed ${s.seed}</span>`}
        </fieldset>
        ${rulesPanel(this.profile, s.tier, s.mods, s.daily, s.rules)}
        <div class="setup-go"><button class="primary" data-act="begin">Incorporate! ▸</button></div>
      </div>
    </div>${this.settingsOpen ? settingsDialog(this.settings) : this.overlays('setup')}`;
  }

  private renderBattle(): void {
    const run = this.run!;
    const b = run.battle!;
    this.root.innerHTML = `
    <div class="win battle">
      <div class="titlebar">${FLOOR_ICON[b.kind === 'standard' ? 'combat' : b.kind]} Floor ${b.floor} — ${b.kind === 'boss' ? esc(bossName(b.bossId!)) : esc(archetypeName(b.archetypeId))}${b.kind === 'elite' ? ' (Elite)' : ''}</div>
      <div class="toolbar">
        <button data-act="speed" data-arg="0" data-tip="Pause (Space)">❚❚</button>
        <button data-act="speed" data-arg="1" data-tip="1× (1)">1×</button>
        <button data-act="speed" data-arg="2" data-tip="2× (2)">2×</button>
        <button data-act="speed" data-arg="4" data-tip="4× (3)">4×</button>
        <button data-act="instant" data-tip="Instant resolution (I)">Instant</button>
        <span class="grow"></span>
        <button id="battle-done" class="primary" data-act="commit-battle" hidden>Continue ▸</button>
      </div>
      <canvas id="arena" aria-label="Battle arena"></canvas>
    </div>${this.overlays('battle')}`;
  }

  // ------------------------------------------------------------------ floor screens

  private floorScreen(run: RunState): string {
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
        const sortKey = this.ui.shopSort;
        const offers = shop.offers
          .filter((o) => !this.ui.hideUnaffordable || o.sold || o.kind === 'none' || o.price <= c.ledger.balance)
          .slice()
          .sort((a, b) => {
            if (sortKey === 'price') return a.price - b.price;
            if (sortKey === 'slot') return String(a.id ? GEAR.get(a.id)?.slot ?? a.kind : a.kind).localeCompare(String(b.id ? GEAR.get(b.id)?.slot ?? b.kind : b.kind));
            if (sortKey === 'rarity') return rarityIdx(b.id) - rarityIdx(a.id);
            return a.slot - b.slot;
          });
        return `<div class="floor shop"><h2>${run.phase === 'shop' ? '🛒 Office Supply Store' : '📜 Policy Consultant'}</h2>
          <div class="shop-tools small"><label>Sort <select data-ui="shopSort">${(['shelf', 'price', 'slot', 'rarity'] as const).map((v) => `<option value="${v}" ${v === sortKey ? 'selected' : ''}>${v === 'shelf' ? 'Shelf order' : v[0]!.toUpperCase() + v.slice(1)}</option>`).join('')}</select></label>
          <label><input type="checkbox" data-ui="hideUnaffordable" ${this.ui.hideUnaffordable ? 'checked' : ''}> Hide what I can't afford</label>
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
        return `<div class="floor"><h2>🔧 Maintenance Closet</h2><p>Upgrade equipment here (also from the Team tab while you're on this floor).</p>${inventory(run, true, this.ui.gearSort)}</div>`;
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
        return endView(run, (this.profile.playtest?.fights ?? []).filter((f) => f.runId === run.runId));
    }
  }
}

// ---------------------------------------------------------------- helpers

function floorType(run: RunState): string {
  if (run.phase === 'encounter') return run.battle?.kind === 'standard' ? 'combat' : (run.battle?.kind ?? 'combat');
  return run.plan?.floors.find((f) => f.floor === run.company.floor)?.type ?? 'combat';
}
function pendingCount(c: Company): number {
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
function logView(run: RunState): string {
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

function settingsDialog(s: Settings): string {
  const chk = (k: keyof Settings, label: string) => `<label class="set-row"><input type="checkbox" data-setting="${k}" ${s[k] ? 'checked' : ''}> ${label}</label>`;
  const rng = (k: 'masterVolume' | 'sfxVolume', label: string) => `<label class="set-row">${label} <input type="range" min="0" max="100" step="5" value="${s[k]}" data-setting="${k}"> <span class="dim">${s[k]}%</span></label>`;
  return `<div class="settings-dlg" role="dialog" aria-modal="true" aria-label="Settings"><div class="win">
    <div class="titlebar">Settings <button class="tb-btn" data-act="settings-close" type="button">✕</button></div>
    <div class="set-body">
      <fieldset><legend>Display</legend>
        <label class="set-row">Text size <select data-setting="textScale">${[100, 115, 130].map((v) => `<option value="${v}" ${v === s.textScale ? 'selected' : ''}>${v}%</option>`).join('')}</select></label>
        ${chk('highContrast', 'High contrast')}
        ${chk('reducedMotion', 'Reduced motion (no shake, bounce or floating text drift)')}
        ${chk('showAllNumbers', 'Show every damage number')}
      </fieldset>
      <fieldset><legend>Sound</legend>
        ${rng('masterVolume', 'Master volume')}
        ${rng('sfxVolume', 'Sound effects')}
        ${chk('muted', 'Mute everything')}
        <button data-act="sound-test">Test sound</button> <span class="dim small">Music: coming later.</span>
      </fieldset>
      <fieldset><legend>Gameplay</legend>
        ${chk('autoContinue', 'Auto-continue after a win (skip the "See report" click)')}
        ${chk('leaveCheck', 'Remind me about unspent upgrades and payday before leaving a floor')}
        <p class="dim small">Battle shortcuts: Space pause · 1 / 2 / 3 speed · I instant · Enter continue. Your last speed is remembered.</p>
      </fieldset>
      <fieldset><legend>Janet's tips</legend>
        ${chk('hints', 'Show tips the first time something new happens')}
        <button data-act="hints-reset">Show all tips again</button>
      </fieldset>
      <div class="row"><span class="grow"></span><button class="primary" data-act="settings-close">Done</button></div>
    </div></div></div>`;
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
function humanReason(r?: string): string {
  const map: Record<string, string> = {
    insufficient_funds: 'Not enough cash.', financial_emergency: 'Not allowed during a financial emergency.', workforce_cap: 'No open positions (workforce cap reached).',
    already_owned: 'You already own that.', not_enough_reputation: 'Not enough reputation yet.', previous_project_first: 'Finish the previous project in that department first.',
    achievement_required: 'That project needs an achievement first.', already_done: 'Already researched.', last_employee: "You can't dismiss your last employee.", no_offer: 'That offer is gone.',
  };
  return r ? (map[r] ?? r.replace(/_/g, ' ')) : 'That action is not available.';
}

export { emergencyOptions };
