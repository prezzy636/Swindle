/**
 * Local-first IndexedDB key/value storage for heavy app state (books with embedded
 * images, custom templates, custom fonts, and uploaded asset library).
 * Falls back to localStorage when IndexedDB is unavailable.
 */

const DB_NAME = 'storyforge-studio-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

export interface StorageSaveResult {
  ok: boolean;
  backend: 'indexeddb' | 'localstorage';
  error?: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Could not open IndexedDB'));
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB open blocked'));
    };
  });
  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
    });
  } catch {
    return undefined;
  }
}

export async function idbSet<T>(key: string, value: T): Promise<StorageSaveResult> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
    });
    return { ok: true, backend: 'indexeddb' };
  } catch (err) {
    // Fallback to localStorage only if IndexedDB is unavailable
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return { ok: true, backend: 'localstorage' };
    } catch (lsErr) {
      const message =
        lsErr instanceof Error
          ? lsErr.message
          : err instanceof Error
            ? err.message
            : 'Device storage is full or unavailable.';
      return { ok: false, backend: 'indexeddb', error: message };
    }
  }
}

/**
 * Load a persisted value from IndexedDB, automatically migrating any legacy
 * JSON entry from localStorage on first run so existing books are never lost.
 */
export async function loadWithMigration<T>(
  key: string,
  validator?: (value: unknown) => value is T,
): Promise<T | undefined> {
  const fromDb = await idbGet<unknown>(key);
  if (fromDb !== undefined && (!validator || validator(fromDb))) {
    return fromDb as T;
  }

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (validator && !validator(parsed)) return undefined;
    const saved = await idbSet(key, parsed);
    if (saved.ok && saved.backend === 'indexeddb') {
      // Remove legacy copy only after IndexedDB confirms persistence
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
    return parsed as T;
  } catch {
    return undefined;
  }
}
