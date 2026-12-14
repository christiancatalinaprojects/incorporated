/**
 * Input layer (D-102): one table of key bindings per context, resolved to the same command
 * names the buttons use (data-act). Touch swipes between tabs go through here too, so a
 * future gamepad adapter only has to emit the same commands.
 */
export type InputContext = 'battle' | 'run' | 'menu' | 'overlay';

export interface Binding {
  ctx: InputContext;
  keys: string[];
  cmd: string;
  arg?: string;
  label: string;
}

export const BINDINGS: Binding[] = [
  { ctx: 'battle', keys: [' '], cmd: 'pause-toggle', label: 'Pause / resume' },
  { ctx: 'battle', keys: ['1'], cmd: 'speed', arg: '1', label: '1× speed' },
  { ctx: 'battle', keys: ['2'], cmd: 'speed', arg: '2', label: '2× speed' },
  { ctx: 'battle', keys: ['3', '4'], cmd: 'speed', arg: '4', label: '4× speed' },
  { ctx: 'battle', keys: ['i', 'I'], cmd: 'instant', label: 'Instant resolution' },
  { ctx: 'battle', keys: ['Enter'], cmd: 'commit-battle', label: 'Continue after the fight' },
  { ctx: 'run', keys: ['Enter'], cmd: 'primary', label: 'Main action (bottom-right button)' },
  { ctx: 'run', keys: ['f', 'F'], cmd: 'tab', arg: 'floor', label: 'Floor tab' },
  { ctx: 'run', keys: ['t', 'T'], cmd: 'tab', arg: 'team', label: 'Team tab' },
  { ctx: 'run', keys: ['c', 'C'], cmd: 'tab', arg: 'company', label: 'Company tab' },
  { ctx: 'run', keys: ['g', 'G', '?'], cmd: 'glossary', label: 'Glossary' },
  { ctx: 'run', keys: ['n', 'N'], cmd: 'note', label: 'Playtest note' },
  { ctx: 'menu', keys: ['g', 'G', '?'], cmd: 'glossary', label: 'Glossary' },
  { ctx: 'overlay', keys: ['Escape'], cmd: 'close-overlay', label: 'Close dialog' },
];

export function resolveKey(ctx: InputContext, key: string): { cmd: string; arg: string } | null {
  const b = BINDINGS.find((x) => x.ctx === ctx && x.keys.includes(key));
  return b ? { cmd: b.cmd, arg: b.arg ?? '' } : null;
}

/** Human-readable shortcut list for Settings. */
export function shortcutList(ctx: InputContext): string {
  const name = (k: string) => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k);
  const seen = new Set<string>();
  return BINDINGS.filter((b) => b.ctx === ctx)
    .map((b) => {
      const keys = [...new Set(b.keys.map(name))].filter((k) => !seen.has(`${k}:${b.label}`));
      keys.forEach((k) => seen.add(`${k}:${b.label}`));
      return `${keys.join(' / ')} ${b.label.toLowerCase()}`;
    })
    .join(' · ');
}

/**
 * Horizontal swipe on touch screens. Ignored when it starts inside something that scrolls
 * sideways (tables) or on form controls, and when the motion is mostly vertical.
 */
export function installSwipe(el: HTMLElement, onSwipe: (dir: 1 | -1) => void): void {
  let x0 = 0;
  let y0 = 0;
  let t0 = 0;
  let armed = false;
  el.addEventListener(
    'touchstart',
    (e) => {
      const t = e.target as HTMLElement;
      armed = e.touches.length === 1 && !t.closest('.scroll, input, select, textarea, canvas, .gloss-list, [data-noswipe]');
      x0 = e.touches[0]!.clientX;
      y0 = e.touches[0]!.clientY;
      t0 = performance.now();
    },
    { passive: true },
  );
  el.addEventListener(
    'touchend',
    (e) => {
      if (!armed) return;
      armed = false;
      const t = e.changedTouches[0]!;
      const dx = t.clientX - x0;
      const dy = t.clientY - y0;
      if (performance.now() - t0 < 600 && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) onSwipe(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
}
