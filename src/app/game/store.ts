/**
 * Local persistence (TECH-005, META-001): IndexedDB with a localStorage fallback.
 *  - three run slots plus a daily-challenge slot, each with a backup of its previous good save;
 *  - the profile (reputation, research, achievements, records), also with a backup.
 * A write never replaces the previous good copy until it succeeds.
 */
const DB = 'incorporated';
const STORE = 'saves';
export type SlotId = '1' | '2' | '3' | 'daily';
export const SLOTS: SlotId[] = ['1', '2', '3'];

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function get(key: string): Promise<string | null> {
  const db = await openDb();
  if (!db) {
    try {
      return localStorage.getItem(`${DB}:${key}`);
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    r.onsuccess = () => resolve((r.result as string | undefined) ?? null);
    r.onerror = () => resolve(null);
  });
}

async function put(key: string, value: string | null): Promise<boolean> {
  const db = await openDb();
  if (!db) {
    try {
      if (value === null) localStorage.removeItem(`${DB}:${key}`);
      else localStorage.setItem(`${DB}:${key}`, value);
      return true;
    } catch {
      return false;
    }
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    if (value === null) tx.objectStore(STORE).delete(key);
    else tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
    tx.onabort = () => resolve(false);
  });
}

async function putWithBackup(key: string, text: string): Promise<boolean> {
  const prev = await get(key);
  if (prev && prev !== text) await put(`${key}:backup`, prev);
  return put(key, text);
}

export const saves = {
  /** One-time move of the pre-M7 single save into slot 1. */
  async migrate(): Promise<void> {
    const old = await get('current');
    if (old && !(await get('slot:1'))) await put('slot:1', old);
    if (old) await put('current', null);
  },
  load: (slot: SlotId) => get(`slot:${slot}`),
  loadBackup: (slot: SlotId) => get(`slot:${slot}:backup`),
  save: (slot: SlotId, text: string) => putWithBackup(`slot:${slot}`, text),
  clear: async (slot: SlotId) => {
    await put(`slot:${slot}`, null);
    await put(`slot:${slot}:backup`, null);
  },
  loadProfile: () => get('profile'),
  loadProfileBackup: () => get('profile:backup'),
  saveProfile: (text: string) => putWithBackup('profile', text),
};

/** Quick facts about a slot for the menu, without fully loading it. */
export function slotSummary(text: string | null): { name: string; floor: number; phase: string; tier: number } | null {
  if (!text) return null;
  try {
    const env = JSON.parse(text) as { body: string };
    const body = JSON.parse(env.body) as { company: { name: string; floor: number }; phase: string; rules?: { tier: number } };
    return { name: body.company.name, floor: body.company.floor, phase: body.phase, tier: body.rules?.tier ?? 1 };
  } catch {
    return { name: 'Damaged save', floor: 0, phase: 'unknown', tier: 1 };
  }
}
