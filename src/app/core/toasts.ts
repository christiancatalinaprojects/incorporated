/**
 * Toast queue (D-102): messages stack and fade instead of overwriting each other, and a small
 * "Saved ✓" badge confirms autosaves. Lives outside the app root so screen updates never
 * remove it. One polite live region announces each message once.
 */
export type ToastKind = 'info' | 'good' | 'warn' | 'bad';

const MAX_VISIBLE = 4;
const LIFE_MS: Record<ToastKind, number> = { info: 3200, good: 3200, warn: 5000, bad: 6500 };

export class Toasts {
  private readonly box: HTMLDivElement;
  private readonly live: HTMLDivElement;
  private readonly saved: HTMLDivElement;
  private savedTimer = 0;
  private lastText = '';
  private lastAt = 0;

  constructor(private readonly reducedMotion: () => boolean) {
    this.box = Object.assign(document.createElement('div'), { id: 'toasts', className: 'toasts' });
    this.live = Object.assign(document.createElement('div'), { className: 'sr-only' });
    this.live.setAttribute('role', 'status');
    this.live.setAttribute('aria-live', 'polite');
    this.saved = Object.assign(document.createElement('div'), { className: 'saved-badge', textContent: 'Saved ✓' });
    this.saved.setAttribute('aria-hidden', 'true');
    document.body.append(this.box, this.live, this.saved);
  }

  push(text: string, kind: ToastKind = guessKind(text)): void {
    if (!text) return;
    const now = performance.now();
    if (text === this.lastText && now - this.lastAt < 1200) return; // same message twice in a row
    this.lastText = text;
    this.lastAt = now;
    const el = Object.assign(document.createElement('div'), { className: `toast-item ${kind}`, textContent: text });
    el.addEventListener('click', () => this.dismiss(el));
    this.box.appendChild(el);
    while (this.box.children.length > MAX_VISIBLE) this.box.firstElementChild!.remove();
    this.live.textContent = text;
    window.setTimeout(() => this.dismiss(el), LIFE_MS[kind]);
  }

  private dismiss(el: HTMLElement): void {
    if (!el.isConnected || el.classList.contains('out')) return;
    if (this.reducedMotion()) return el.remove();
    el.classList.add('out');
    window.setTimeout(() => el.remove(), 220);
  }

  /** Brief corner badge after an autosave. */
  savedOk(): void {
    this.saved.classList.add('on');
    clearTimeout(this.savedTimer);
    this.savedTimer = window.setTimeout(() => this.saved.classList.remove('on'), 900);
  }

  clear(): void {
    this.box.replaceChildren();
  }
}

function guessKind(text: string): ToastKind {
  if (/^(Warning|Not |Import rejected|Save could not|Profile could not|Export could not)|can't|cannot|could not/i.test(text)) return 'bad';
  if (/🏆|unlocked|Hired|Promoted|Purchased|Upgraded|Equipped|complete|imported|acquired/i.test(text)) return 'good';
  return 'info';
}
