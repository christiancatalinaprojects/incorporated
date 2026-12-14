/**
 * Player settings (PRE-002 accessibility, D-079 hints, D-080 audio). Presentation only:
 * nothing here can reach the simulation or its RNG. Stored locally; a broken or missing
 * record falls back to defaults.
 */
export interface Settings {
  textScale: 100 | 115 | 130;
  reducedMotion: boolean;
  showAllNumbers: boolean;
  highContrast: boolean;
  masterVolume: number; // 0..100
  sfxVolume: number; // 0..100
  muted: boolean;
  hints: boolean;
  hintsSeen: string[];
  /** M8 QoL (D-099): last battle speed, auto-continue after a win (off by default), leave-floor reminders. */
  battleSpeed: 1 | 2 | 4;
  autoContinue: boolean;
  leaveCheck: boolean;
  /** D-104: skip the elevator when it holds no decision (off by default). */
  autoRide: boolean;
  /** Frame-time meter in battles (testing aid). */
  perfMeter: boolean;
}

const KEY = 'incorporated:settings:v1';

export function defaultSettings(): Settings {
  return {
    textScale: 100,
    reducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    showAllNumbers: false,
    highContrast: false,
    masterVolume: 70,
    sfxVolume: 80,
    muted: false,
    hints: true,
    hintsSeen: [],
    battleSpeed: 1,
    autoContinue: false,
    leaveCheck: true,
    autoRide: false,
    perfMeter: false,
  };
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Settings> | null;
    if (!raw || typeof raw !== 'object') return d;
    return {
      textScale: [100, 115, 130].includes(raw.textScale as number) ? (raw.textScale as Settings['textScale']) : d.textScale,
      reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : d.reducedMotion,
      showAllNumbers: !!raw.showAllNumbers,
      highContrast: !!raw.highContrast,
      masterVolume: clampVol(raw.masterVolume, d.masterVolume),
      sfxVolume: clampVol(raw.sfxVolume, d.sfxVolume),
      muted: !!raw.muted,
      hints: raw.hints !== false,
      hintsSeen: Array.isArray(raw.hintsSeen) ? raw.hintsSeen.filter((x): x is string => typeof x === 'string').slice(0, 100) : [],
      battleSpeed: raw.battleSpeed === 2 || raw.battleSpeed === 4 ? raw.battleSpeed : 1,
      autoContinue: raw.autoContinue === true,
      leaveCheck: raw.leaveCheck !== false,
      autoRide: raw.autoRide === true,
      perfMeter: raw.perfMeter === true,
    };
  } catch {
    return d;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: settings simply don't persist */
  }
}

export function applySettings(s: Settings): void {
  const root = document.documentElement;
  // Most UI sizes are px, so scale the whole interface (CSS zoom) rather than the root font size.
  root.style.setProperty('--ui-scale', String(s.textScale / 100));
  root.classList.toggle('high-contrast', s.highContrast);
  root.classList.toggle('reduced-motion', s.reducedMotion);
}

function clampVol(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : fallback;
}
