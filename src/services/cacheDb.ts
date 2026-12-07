import type { MarketSnapshot } from '../types/market';
import { SCHEMA_VERSION } from '../version';

const DB_NAME = 'exileflip_cache_db';
const STORE_NAME = 'snapshots';

interface CachedEntry {
  key: string;
  schemaVersion: number;
  cachedAt: string;
  cachedAtMs: number;
  snapshot: MarketSnapshot;
}

export interface CacheStatus {
  available: boolean;
  hasSnapshot: boolean;
  schemaVersion: number;
  cachedAt: string | null;
  ageMs: number | null;
  edgeCount: number;
  itemCount: number;
  cacheKey: string;
}

function makeSnapshotKey(league: string, mode: 'LIVE' | 'MOCK'): string {
  const safeLeague = (league || 'default').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return `snapshot_${mode.toLowerCase()}_${safeLeague}`;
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

export async function getCachedSnapshot(
  league: string,
  mode: 'LIVE' | 'MOCK',
  maxAgeMs?: number
): Promise<MarketSnapshot | null> {
  const db = await openDb();
  if (!db) return null;

  const key = makeSnapshotKey(league, mode);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);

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
        if (maxAgeMs !== undefined && typeof entry.cachedAtMs === 'number') {
          if (Date.now() - entry.cachedAtMs > maxAgeMs) {
            resolve(null);
            return;
          }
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

export async function saveCachedSnapshot(
  snapshot: MarketSnapshot,
  mode: 'LIVE' | 'MOCK'
): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;

  const key = makeSnapshotKey(snapshot.league, mode);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const now = Date.now();
      const entry: CachedEntry = {
        key,
        schemaVersion: SCHEMA_VERSION,
        cachedAt: new Date(now).toISOString(),
        cachedAtMs: now,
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

export async function clearCachedSnapshots(): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

export async function getCacheStatus(
  league: string,
  mode: 'LIVE' | 'MOCK'
): Promise<CacheStatus> {
  const cacheKey = makeSnapshotKey(league, mode);
  if (!isIndexedDbAvailable()) {
    return {
      available: false,
      hasSnapshot: false,
      schemaVersion: SCHEMA_VERSION,
      cachedAt: null,
      ageMs: null,
      edgeCount: 0,
      itemCount: 0,
      cacheKey,
    };
  }

  const db = await openDb();
  if (!db) {
    return {
      available: false,
      hasSnapshot: false,
      schemaVersion: SCHEMA_VERSION,
      cachedAt: null,
      ageMs: null,
      edgeCount: 0,
      itemCount: 0,
      cacheKey,
    };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(cacheKey);
      req.onsuccess = () => {
        const entry = req.result as CachedEntry | undefined;
        if (!entry || !entry.snapshot) {
          resolve({
            available: true,
            hasSnapshot: false,
            schemaVersion: SCHEMA_VERSION,
            cachedAt: null,
            ageMs: null,
            edgeCount: 0,
            itemCount: 0,
            cacheKey,
          });
          return;
        }
        const ageMs =
          typeof entry.cachedAtMs === 'number'
            ? Math.max(0, Date.now() - entry.cachedAtMs)
            : null;
        resolve({
          available: true,
          hasSnapshot: true,
          schemaVersion: entry.schemaVersion,
          cachedAt: entry.cachedAt,
          ageMs,
          edgeCount: entry.snapshot.edges.length,
          itemCount: entry.snapshot.items.length,
          cacheKey,
        });
      };
      req.onerror = () =>
        resolve({
          available: true,
          hasSnapshot: false,
          schemaVersion: SCHEMA_VERSION,
          cachedAt: null,
          ageMs: null,
          edgeCount: 0,
          itemCount: 0,
          cacheKey,
        });
    } catch {
      resolve({
        available: false,
        hasSnapshot: false,
        schemaVersion: SCHEMA_VERSION,
        cachedAt: null,
        ageMs: null,
        edgeCount: 0,
        itemCount: 0,
        cacheKey,
      });
    } finally {
      db.close();
    }
  });
}
