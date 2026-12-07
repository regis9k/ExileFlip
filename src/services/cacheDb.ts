import type { MarketSnapshot } from '../types/market';
import { SCHEMA_VERSION } from '../version';

const DB_NAME = 'exileflip_cache_db';
const STORE_NAME = 'snapshots';
const SNAPSHOT_KEY = 'latest_market_snapshot';

interface CachedEntry {
  key: string;
  schemaVersion: number;
  cachedAt: string;
  snapshot: MarketSnapshot;
}

export interface CacheStatus {
  available: boolean;
  hasSnapshot: boolean;
  schemaVersion: number;
  cachedAt: string | null;
  edgeCount: number;
  itemCount: number;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, SCHEMA_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (db.objectStoreNames.contains(STORE_NAME)) {
          db.deleteObjectStore(STORE_NAME);
        }
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedSnapshot(): Promise<MarketSnapshot | null> {
  const db = await openDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);

      req.onsuccess = () => {
        const entry = req.result as CachedEntry | undefined;
        if (
          !entry ||
          entry.schemaVersion !== SCHEMA_VERSION ||
          !entry.snapshot ||
          !Array.isArray(entry.snapshot.items) ||
          !Array.isArray(entry.snapshot.edges)
        ) {
          resolve(null);
          return;
        }
        resolve(entry.snapshot);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
}

export async function saveCachedSnapshot(snapshot: MarketSnapshot): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: CachedEntry = {
        key: SNAPSHOT_KEY,
        schemaVersion: SCHEMA_VERSION,
        cachedAt: new Date().toISOString(),
        snapshot,
      };
      store.put(entry);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

export async function clearCachedSnapshot(): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(SNAPSHOT_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

export async function getCacheStatus(): Promise<CacheStatus> {
  if (!isIndexedDbAvailable()) {
    return {
      available: false,
      hasSnapshot: false,
      schemaVersion: SCHEMA_VERSION,
      cachedAt: null,
      edgeCount: 0,
      itemCount: 0,
    };
  }

  const db = await openDb();
  if (!db) {
    return {
      available: false,
      hasSnapshot: false,
      schemaVersion: SCHEMA_VERSION,
      cachedAt: null,
      edgeCount: 0,
      itemCount: 0,
    };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);
      req.onsuccess = () => {
        const entry = req.result as CachedEntry | undefined;
        if (!entry || !entry.snapshot) {
          resolve({
            available: true,
            hasSnapshot: false,
            schemaVersion: SCHEMA_VERSION,
            cachedAt: null,
            edgeCount: 0,
            itemCount: 0,
          });
          return;
        }
        resolve({
          available: true,
          hasSnapshot: true,
          schemaVersion: entry.schemaVersion,
          cachedAt: entry.cachedAt,
          edgeCount: entry.snapshot.edges.length,
          itemCount: entry.snapshot.items.length,
        });
      };
      req.onerror = () =>
        resolve({
          available: true,
          hasSnapshot: false,
          schemaVersion: SCHEMA_VERSION,
          cachedAt: null,
          edgeCount: 0,
          itemCount: 0,
        });
    } catch {
      resolve({
        available: false,
        hasSnapshot: false,
        schemaVersion: SCHEMA_VERSION,
        cachedAt: null,
        edgeCount: 0,
        itemCount: 0,
      });
    } finally {
      db.close();
    }
  });
}
