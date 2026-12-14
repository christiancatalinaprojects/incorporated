/**
 * Command layer (D-102): every player action, by the same name the button (data-act) or key
 * binding uses. Handlers call the pure simulation through the controller; they never build
 * markup. Adding an action = one entry here plus a button or binding.
 */
import { findEmployee, setFormation } from '../../sim/company/company';
import { dismiss } from '../../sim/company/discipline';
import { equip, previewEquip, sell, unequip, upgrade, upgradeCost } from '../../sim/company/gear';
import { buySkill } from '../../sim/company/management';
import { promote, resolveLevelOffer, resolveMastery, startMastery } from '../../sim/company/progression';
import { agencyHireCost, buy, hireFromAgency, reroll, rerollCost } from '../../sim/company/shop';
import { EVENTS, choiceCost } from '../../sim/run/events';
import * as R from '../../sim/run/run';
import { deserializeRun } from '../../sim/run/save';
import { addNote, buyResearch, deserializeProfile, equipCosmetic, serializeProfile } from '../../sim/meta/profile';
import { dailyConfig, localDate } from '../../sim/meta/daily';
import { askConfirm, askText } from './dialog';
import { money } from './fmt';
import { applySuggestedLevelUps, planEquipBest } from './helpers';
import { applyCosmetics, type HqTab } from './hq';
import { leaveReminders, reserveWarning } from './qol';
import type { Tab } from './screens/types';
import type { Settings } from './settings';
import { saves, type SlotId } from './store';
import type { Game } from './game';
import { humanReason } from './reasons';

type Handler = (arg: string) => unknown;

export function commandTable(g: Game): Record<string, Handler> {
  /** Payday reserve warning (D-100): confirm spending that would leave too little for the next payday. */
  const guardSpend = (cost: number): Promise<boolean> => {
    if (!g.run) return Promise.resolve(false);
    const w = reserveWarning(g.run, cost);
    if (!w || cost > g.run.company.ledger.balance) return Promise.resolve(true); // unaffordable: the sim refuses with its own message
    return askConfirm(w, 'Spend it anyway', false, [], 'Payday check');
  };
  /** Leave-floor reminders (D-100). Off in Settings → Gameplay. */
  const leaveCheck = (): Promise<boolean> => {
    if (!g.run || !g.settings.leaveCheck) return Promise.resolve(true);
    const items = leaveReminders(g.run);
    if (!items.length) return Promise.resolve(true);
    return askConfirm('Before you go:', 'Go anyway', false, items, 'Anything else on this floor?');
  };
  const run = () => g.run!;
  const withRun = (h: Handler): Handler => (arg) => (g.run ? h(arg) : undefined);

  const table: Record<string, Handler> = {
    // ---- overlays & settings
    settings: () => ((g.settingsOpen = true), g.render()),
    'settings-close': () => ((g.settingsOpen = false), g.render()),
    glossary: () => {
      g.ui.glossary = '';
      g.render();
      g.root.querySelector<HTMLInputElement>('#gloss-q')?.focus();
    },
    'glossary-close': () => ((g.ui.glossary = null), g.render()),
    'close-overlay': () => ((g.ui.glossary = null), (g.settingsOpen = false), g.render()),
    'hints-reset': () => (g.updateSettings({ hintsSeen: [], hints: true }), g.flash('Janet will show her tips again.')),
    'hint-ok': (arg) => g.updateSettings({ hintsSeen: [...g.settings.hintsSeen, arg] }),
    'hint-off': () => g.updateSettings({ hints: false }),
    'sound-test': () => g.sfx.play('payday'),

    // ---- menu, setup, HQ, saves
    menu: () => g.toMenu(),
    retire: () => g.toMenu(),
    continue: (arg) => g.continueRun((arg || '1') as SlotId),
    new: async (arg) => {
      const slot = (arg || '1') as SlotId;
      const info = g.slotInfo[slot];
      if (info && info.phase !== 'gameOver' && info.phase !== 'victory' && !(await askConfirm(`Start a new run in this slot? "${info.name}" will be replaced once the new company is incorporated.`, 'Start new run'))) return;
      g.newSetup({ spec: 'SPEC-ENTREPRENEUR', seed: (Date.now() % 1_000_000) + 1, name: 'Silly Goose Inc.', tier: g.profile.tierUnlocked, mods: [], daily: null, slot });
    },
    daily: () => {
      const d = dailyConfig(localDate(new Date()));
      g.newSetup({ spec: d.spec, seed: d.seed, name: 'Daily Grind LLC', tier: d.tier, mods: d.modifiers, daily: d, slot: 'daily' });
    },
    'delete-slot': async (arg) => {
      const slot = arg as SlotId;
      if (!(await askConfirm(`Delete the run in ${slot === 'daily' ? 'the daily slot' : 'slot ' + slot}? Progress already earned (reputation, records) is kept.`, 'Delete', true))) return;
      await saves.clear(slot);
      await g.refreshSlots();
      g.render();
    },
    hq: () => ((g.hq = 'research'), g.render()),
    'hq-tab': (arg) => ((g.hq = arg as HqTab), g.render()),
    research: (arg) => {
      const r = buyResearch(g.profile, arg);
      if (!r.ok) return g.flash(humanReason(r.reason));
      g.profile = r.profile;
      g.sfx.play('buy');
      g.saveProfileNow('Research complete. New content will appear in future runs.');
    },
    'equip-cos': (arg) => ((g.profile = equipCosmetic(g.profile, arg)), g.saveProfileNow('Cosmetic equipped.')),
    export: () => exportBundle(g),
    lab: () => (g.stopBattle(), g.openLab()),
    'reroll-seed': () => g.setup && !g.setup.daily && g.newSetup({ ...g.setup, seed: g.setup.seed + 1, name: g.readName() }),
    'pick-team': (arg) => g.setup && ((g.setup.pick = Number(arg)), g.render()),
    begin: () => g.beginRun(),
    tab: (arg) => {
      if (!g.run) return;
      g.tab = arg as Tab;
      g.render();
    },
    primary: () => g.root.querySelector<HTMLButtonElement>('#primary-action:not([disabled])')?.click(),

    // ---- run flow
    note: withRun(async () => {
      const text = await askText(`Playtest note — floor ${run().company.floor}`, 'What did you notice? (balance, bugs, confusing bits, funny moments…)');
      if (!text || !g.run) return;
      g.profile = addNote(g.profile, g.run, text, localDate(new Date()));
      void saves.saveProfile(serializeProfile(g.profile));
      g.flash('Note saved. It goes into your next export.');
    }),
    expand: withRun(() => ((g.tab = 'floor'), g.apply(R.continueEndless(run()), 'Corporate Expansion: floor 51 and beyond. Caps stay the same; the tower does not.'))),
    ride: withRun(async () => (await leaveCheck()) && g.run && g.apply(R.enterFloor(g.run))),
    'ack-incident': withRun(() => g.apply(R.acknowledgeIncident(run()))),
    'start-battle': withRun(() => g.startBattle()),
    speed: (arg) => g.setSpeed(Number(arg)),
    'pause-toggle': () => g.setSpeed(g.speed === 0 ? g.settings.battleSpeed : 0),
    instant: () => g.instant(),
    'commit-battle': () => g.commitBattle(),
    'continue-report': withRun(() => g.apply(R.continueFromReport(run()))),
    claim: withRun((arg) => g.apply(R.claimReward(run(), arg))),
    'choose-event': withRun(async (arg) => {
      const ch = EVENTS.get(run().eventId!)?.choices.find((x) => x.id === arg);
      if ((await guardSpend(ch ? choiceCost(run().company, ch) : 0)) && g.run) g.apply(R.chooseEvent(g.run, arg));
    }),
    'hire-event': withRun(() => g.apply(R.hireEventCandidate(run()))),
    leave: withRun(async () => {
      if (run().phase !== 'eventResult' && !(await leaveCheck())) return;
      if (!g.run) return;
      g.tab = 'floor';
      g.apply(R.leaveActivity(g.run));
    }),
    buy: withRun(async (arg) => {
      const offer = run().company.shop?.offers.find((o) => o.slot === Number(arg));
      if (!(await guardSpend(offer?.price ?? 0))) return;
      g.sfx.play('buy');
      g.company((c) => buy(c, Number(arg)), 'Purchased.');
    }),
    'reroll-shop': withRun(async () => (await guardSpend(rerollCost(run().company))) && g.company((c) => reroll(c), 'Shelves restocked.')),
    'hire-agency': withRun(async (arg) => {
      const cand = run().company.agency?.candidates.find((x) => x.id === arg);
      if (await guardSpend(cand ? agencyHireCost(run().company, cand) : 0)) g.company((c) => hireFromAgency(c, arg), 'Hired!');
    }),
    'elite-yes': withRun(() => g.apply(R.answerEliteOffer(run(), true))),
    'elite-no': withRun(() => g.apply(R.answerEliteOffer(run(), false))),
    payday: withRun(() => (g.sfx.play('payday'), g.apply(R.settlePayday(run())))),
    'em-sell': withRun((arg) => g.apply(R.emergencySellItem(run(), arg))),
    'em-giveup': withRun(async () => (await askConfirm('Declare bankruptcy? The run ends.', 'Declare bankruptcy', true)) && g.run && g.apply(R.tryResolveEmergency(g.run, true))),
    'em-retry': withRun(() => g.apply(R.tryResolveEmergency(run()))),

    // ---- management
    unequip: withRun((arg) => g.company((c) => unequip(c, arg), 'Unequipped.')),
    sell: withRun((arg) => g.company((c) => sell(c, arg), 'Sold.')),
    upgrade: withRun(async (arg) => {
      const c0 = run().company;
      const gi = c0.gear.find((x) => x.instanceId === arg);
      const holder = gi && gi.location.kind === 'slot' ? findEmployee(c0, gi.location.employeeId) ?? undefined : undefined;
      if (await guardSpend(gi ? (upgradeCost(gi, holder, c0) ?? 0) : 0)) g.company((c) => upgrade(c, arg, 'maintenance'), 'Upgraded!');
    }),
    level: withRun((arg) => {
      const [id, offer, i] = arg.split('|');
      g.sfx.play('levelup');
      g.company((c) => resolveLevelOffer(c, id!, offer!, Number(i)));
    }),
    promote: withRun((arg) => g.company((c) => promote(c, arg), 'Promoted! Their salary went up.')),
    startMastery: withRun((arg) => g.company((c) => startMastery(c, arg))),
    mastery: withRun((arg) => {
      const [id, ch] = arg.split('|');
      g.company((c) => resolveMastery(c, id!, ch!));
    }),
    dismiss: withRun(async (arg) => {
      const emp = findEmployee(run().company, arg);
      if (emp && (await askConfirm(`Dismiss ${emp.name}? Severance is paid and their gear returns to inventory.`, 'Dismiss', true))) g.company((c) => dismiss(c, arg), `${emp.name} was let go.`);
    }),
    skill: withRun((arg) => g.company((c) => buySkill(c, arg), 'Skill acquired.')),

    // ---- one-click helpers (D-104)
    'suggest-levels': withRun(async (arg) => {
      const r = applySuggestedLevelUps(run().company, arg || undefined);
      if (!r.picks.length) return g.flash('No level-up choices waiting.');
      if (!arg && !(await askConfirm('Use the suggested pick for each waiting level-up?', 'Use suggestions', false, r.picks, 'Suggested level-ups'))) return;
      g.sfx.play('levelup');
      if (g.run) g.apply(R.withCompany(g.run, () => r.company), `${r.picks.length} level-up${r.picks.length > 1 ? 's' : ''} applied.`);
    }),
    'equip-best': withRun(async () => {
      const plan = planEquipBest(run());
      if (!plan.moves.length) return g.flash(plan.skipped ? 'Equipping more would dip into the next payday, so nothing was changed.' : 'Nothing to improve: no spare gear beats what your team has.');
      const fees = plan.moves.reduce((s, m) => s + m.fee, 0);
      const items = plan.moves.map((m) => `${m.text} (fee ${money(m.fee)})`);
      if (plan.skipped) items.push(`${plan.skipped} more skipped to keep payday covered.`);
      if (!(await askConfirm(`Equip ${plan.moves.length} item${plan.moves.length > 1 ? 's' : ''} for ${money(fees)} in fees?`, 'Equip', false, items, 'Equip best spares'))) return;
      if (g.run) g.apply(R.withCompany(g.run, () => plan.company), `Equipped ${plan.moves.length} item${plan.moves.length > 1 ? 's' : ''}.`);
    }),
  };

  /** Selects, checkboxes, sliders and file inputs. */
  table['@change'] = ((e: Event) => {
    const t = e.target as HTMLSelectElement;
    const el = t as unknown as HTMLInputElement;
    const setting = el.dataset.setting as keyof Settings | undefined;
    if (setting) {
      const v = el.type === 'checkbox' ? el.checked : Number(el.value);
      g.updateSettings({ [setting]: v } as Partial<Settings>);
      if (setting === 'sfxVolume' || setting === 'masterVolume') g.sfx.play('hit');
      return;
    }
    const uiKey = el.dataset.ui as keyof typeof g.ui | undefined;
    if (uiKey) {
      (g.ui as unknown as Record<string, unknown>)[uiKey] = el.type === 'checkbox' ? el.checked : t.value;
      return g.render();
    }
    if (el.dataset.formation && g.run) {
      const id = el.dataset.formation;
      const row = t.value === 'auto' ? null : (t.value as 'front' | 'mid' | 'back');
      return g.apply(R.withCompany(g.run, (c) => setFormation(c, id, row)), 'Formation updated.');
    }
    if (el.dataset.equip && t.value && g.run) {
      const inst = el.dataset.equip;
      const target = t.value;
      const pv = previewEquip(g.run.company, inst, target);
      if (!pv.ok) return g.flash(humanReason(pv.reason));
      return void guardSpend(pv.fee).then((ok) => (ok ? g.company((c) => equip(c, inst, target), `Equipped (${money(pv.fee)} fee).`) : g.render()));
    }
    const s = g.setup;
    if (t.id === 'setup-spec' && s) g.newSetup({ ...s, spec: t.value, name: g.readName() });
    if (t.id === 'setup-tier' && s) g.newSetup({ ...s, tier: Number(t.value), name: g.readName() });
    if (el.dataset.mod && s) {
      const id = el.dataset.mod;
      g.newSetup({ ...s, mods: el.checked ? [...s.mods, id] : s.mods.filter((m) => m !== id), name: g.readName() });
    }
    if (t.id === 'import-file') void importBundle(g, el.files?.[0]);
  }) as unknown as Handler;

  return table;
}

// ---------------------------------------------------------------- export / import

async function exportBundle(g: Game): Promise<void> {
  const slots: Record<string, string | null> = {};
  for (const id of ['1', '2', '3', 'daily'] as SlotId[]) slots[id] = await saves.load(id);
  const bundle = JSON.stringify({ format: 'incorporated-bundle', version: 1, exported: localDate(new Date()), profile: serializeProfile(g.profile), slots });
  const filename = `incorporated-backup-${localDate(new Date())}.json`;
  // Hosted playtest build: the page's "downloads" capability; plain browsers: a normal download link.
  const host = (window as unknown as { claude?: { use(n: string): Promise<{ save(o: { filename: string; data: string }): Promise<unknown> } | null> } }).claude;
  if (host) {
    try {
      const dl = await host.use('downloads');
      if (dl) {
        await dl.save({ filename, data: bundle });
        return g.flash('Exported. Send that file to Claude after your session.');
      }
    } catch {
      /* declined or unavailable: fall through to copy */
    }
    try {
      await navigator.clipboard.writeText(bundle);
      return g.flash('Download unavailable here, so the backup was copied to your clipboard. Paste it into a message or a .json file.');
    } catch {
      return g.flash('Export could not be saved or copied in this view.');
    }
  }
  const url = URL.createObjectURL(new Blob([bundle], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  g.flash('Exported. Keep that file somewhere safe.');
}

/** Import replaces everything only after every part validates (no partial application). */
async function importBundle(g: Game, file: File | undefined): Promise<void> {
  if (!file) return;
  let bundle: { format?: string; profile?: string; slots?: Record<string, string | null> };
  try {
    bundle = JSON.parse(await file.text());
  } catch {
    return g.flash('That file is not a valid Incorporated backup.');
  }
  if (bundle.format !== 'incorporated-bundle' || typeof bundle.profile !== 'string') return g.flash('That file is not an Incorporated backup.');
  const prof = deserializeProfile(bundle.profile);
  if (!prof.ok) return g.flash(`Import rejected: ${prof.errors.join('; ')}`);
  const slots: Array<[SlotId, string | null]> = [];
  for (const id of ['1', '2', '3', 'daily'] as SlotId[]) {
    const t = bundle.slots?.[id] ?? null;
    if (t) {
      const r = deserializeRun(t);
      if (!r.ok) return g.flash(`Import rejected: slot ${id}: ${r.errors.join('; ')}`);
    }
    slots.push([id, t]);
  }
  if (!(await askConfirm('Replace your profile and all run slots on this device with this backup?', 'Replace everything', true))) return;
  for (const [id, t] of slots) {
    if (t) await saves.save(id, t);
    else await saves.clear(id);
  }
  g.profile = prof.profile;
  await saves.saveProfile(serializeProfile(g.profile));
  applyCosmetics(g.profile);
  await g.refreshSlots();
  g.flash('Backup imported.');
  g.render();
}
