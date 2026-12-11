/**
 * Local persistence (TECH-005): IndexedDB with a localStorage fallback. The run is saved
 * after every committed transition. A new save never overwrites the previous one until
 * the write succeeds (write to 'current', keep 'backup' of the prior good save).
 */
const DB = 'incorporated';
const STORE = 'saves';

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

async function idbGet(key: string): Promise<string | null> {
  const db = await openDb();
  if (!db) return localStorage.getItem(`${DB}:${key}`);
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly');
    const r = tx.objectStore(STORE).get(key);
    r.onsuccess = () => resolve((r.result as string | undefined) ?? null);
    r.onerror = () => resolve(null);
  });
}

async function idbPut(key: string, value: string | null): Promise<boolean> {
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

export const saves = {
  async load(): Promise<string | null> {
    return idbGet('current');
  },
  async loadBackup(): Promise<string | null> {
    return idbGet('backup');
  },
  async save(text: string): Promise<boolean> {
    const prev = await idbGet('current');
    if (prev) await idbPut('backup', prev);
    return idbPut('current', text);
  },
  async clear(): Promise<void> {
    await idbPut('current', null);
  },
};
