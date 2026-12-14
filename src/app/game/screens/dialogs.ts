/** Overlay views: settings and Janet's tip card (pure views). */
import { shortcutList } from '../../core/input';
import { esc } from '../fmt';
import type { Hint } from '../hints';
import type { Settings } from '../settings';

export function settingsDialog(s: Settings): string {
  const chk = (k: keyof Settings, label: string) => `<label class="set-row"><input type="checkbox" data-setting="${k}" ${s[k] ? 'checked' : ''}> ${label}</label>`;
  const rng = (k: 'masterVolume' | 'sfxVolume', label: string) => `<label class="set-row">${label} <input type="range" min="0" max="100" step="5" value="${s[k]}" data-setting="${k}"> <span class="dim">${s[k]}%</span></label>`;
  return `<div class="settings-dlg" role="dialog" aria-modal="true" aria-label="Settings" data-key="dlg-settings"><div class="win">
    <div class="titlebar">Settings <button class="tb-btn" data-act="settings-close" type="button">✕</button></div>
    <div class="set-body">
      <fieldset><legend>Display</legend>
        <label class="set-row">Text size <select data-setting="textScale">${[100, 115, 130].map((v) => `<option value="${v}" ${v === s.textScale ? 'selected' : ''}>${v}%</option>`).join('')}</select></label>
        ${chk('highContrast', 'High contrast')}
        ${chk('reducedMotion', 'Reduced motion (no shake, transitions, bounce or floating text drift)')}
        ${chk('showAllNumbers', 'Show every damage number')}
        ${chk('perfMeter', 'Show frame-time meter in battles (for testing)')}
      </fieldset>
      <fieldset><legend>Sound</legend>
        ${rng('masterVolume', 'Master volume')}
        ${rng('sfxVolume', 'Sound effects')}
        ${chk('muted', 'Mute everything')}
        <button data-act="sound-test">Test sound</button> <span class="dim small">Music: coming later.</span>
      </fieldset>
      <fieldset><legend>Gameplay</legend>
        ${chk('autoContinue', 'Auto-continue after a win (skip the "See report" click)')}
        ${chk('autoRide', 'Auto-ride the elevator when there is nothing to decide (never before a boss or a new act)')}
        ${chk('leaveCheck', 'Remind me about unspent upgrades and payday before leaving a floor')}
        <p class="dim small"><b>Battle:</b> ${esc(shortcutList('battle'))}.<br><b>Floors:</b> ${esc(shortcutList('run'))}. Your last battle speed is remembered. On phones, swipe left/right to switch tabs.</p>
      </fieldset>
      <fieldset><legend>Janet's tips</legend>
        ${chk('hints', 'Show tips the first time something new happens')}
        <button data-act="hints-reset">Show all tips again</button>
      </fieldset>
      <div class="row"><span class="grow"></span><button class="primary" data-act="settings-close">Done</button></div>
    </div></div></div>`;
}

export function janetCard(h: Hint): string {
  return `<aside class="janet" role="dialog" aria-label="Tip from Janet" data-key="janet-${esc(h.id)}"><div class="janet-face" aria-hidden="true">👩‍💼</div><div><div class="janet-h">Janet: ${esc(h.title)}</div><p>${esc(h.text)}</p>
      <button class="primary" data-act="hint-ok" data-arg="${h.id}">Got it</button> <button data-act="hint-off">Skip all tips</button></div></aside>`;
}
