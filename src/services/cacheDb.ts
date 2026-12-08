import type { MarketEdge, MarketSnapshot } from '../types/market';
import { SCHEMA_VERSION } from '../version';

const DB_NAME = 'exileflip_cache_db';
const STORE_SNAPSHOTS = 'snapshots';
const STORE_TRADE_EDGES = 'trade_edges';
const STORE_STATIC_TAGS = 'static_tags';

const STATIC_TAGS_KEY = 'ggg_poe2_static_tags';
export const STATIC_TAGS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface CachedEntry {
  key: string;
  schemaVersion: number;
  cachedAt: string;
  cachedAtMs: number;
  snapshot: MarketSnapshot;
}

export interface CachedTradeEdgesEntry {
  key: string;
  schemaVersion: number;
  league: string;
  scannedAt: string;
  scannedAtMs: number;
  edges: MarketEdge[];
}

export interface CachedStaticTagsEntry {
  key: string;
  schemaVersion: number;
  fetchedAt: string;
  fetchedAtMs: number;
  tags: Record<string, string>;
  count: number;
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

function normalizeLeagueKey(league: string): string {
  return (league || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
}

function makeSnapshotKey(league: string, mode: 'LIVE' | 'MOCK'): string {
  return `snapshot_${mode.toLowerCase()}_${normalizeLeagueKey(league)}`;
}

function makeTradeEdgesKey(league: string): string {
  return `trade_edges_${normalizeLeagueKey(league)}`;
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
        for (const storeName of [
          STORE_SNAPSHOTS,
          STORE_TRADE_EDGES,
          STORE_STATIC_TAGS,
        ]) {
          if (db.objectStoreNames.contains(storeName)) {
            db.deleteObjectStore(storeName);
          }
          db.createObjectStore(storeName, { keyPath: 'key' });
        }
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
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const store = tx.objectStore(STORE_SNAPSHOTS);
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
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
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
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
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

export async function getCachedTradeEdges(
  league: string
): Promise<{ edges: MarketEdge[]; scannedAt: string | null }> {
  const db = await openDb();
  if (!db) return { edges: [], scannedAt: null };

  const key = makeTradeEdgesKey(league);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_TRADE_EDGES, 'readonly');
      const store = tx.objectStore(STORE_TRADE_EDGES);
      const req = store.get(key);
      req.onsuccess = () => {
        const entry = req.result as CachedTradeEdgesEntry | undefined;
        if (
          !entry ||
          entry.schemaVersion !== SCHEMA_VERSION ||
          !Array.isArray(entry.edges)
        ) {
          resolve({ edges: [], scannedAt: null });
          return;
        }
        resolve({
          edges: entry.edges,
          scannedAt: entry.scannedAt ?? null,
        });
      };
      req.onerror = () => resolve({ edges: [], scannedAt: null });
    } catch {
      resolve({ edges: [], scannedAt: null });
    } finally {
      db.close();
    }
  });
}

export async function saveCachedTradeEdges(
  league: string,
  edges: MarketEdge[],
  scannedAt?: string
): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;

  const key = makeTradeEdgesKey(league);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_TRADE_EDGES, 'readwrite');
      const store = tx.objectStore(STORE_TRADE_EDGES);
      const now = Date.now();
      const entry: CachedTradeEdgesEntry = {
        key,
        schemaVersion: SCHEMA_VERSION,
        league,
        scannedAt: scannedAt ?? new Date(now).toISOString(),
        scannedAtMs: now,
        edges,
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

export async function clearCachedTradeEdges(league?: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_TRADE_EDGES, 'readwrite');
      const store = tx.objectStore(STORE_TRADE_EDGES);
      if (league) {
        store.delete(makeTradeEdgesKey(league));
      } else {
        store.clear();
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

export async function getCachedStaticTags(
  maxAgeMs = STATIC_TAGS_TTL_MS
): Promise<CachedStaticTagsEntry | null> {
  const db = await openDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_STATIC_TAGS, 'readonly');
      const store = tx.objectStore(STORE_STATIC_TAGS);
      const req = store.get(STATIC_TAGS_KEY);
      req.onsuccess = () => {
        const entry = req.result as CachedStaticTagsEntry | undefined;
        if (
          !entry ||
          entry.schemaVersion !== SCHEMA_VERSION ||
          !entry.tags ||
          typeof entry.tags !== 'object'
        ) {
          resolve(null);
          return;
        }
        if (
          maxAgeMs > 0 &&
          typeof entry.fetchedAtMs === 'number' &&
          Date.now() - entry.fetchedAtMs > maxAgeMs
        ) {
          resolve(null);
          return;
        }
        resolve(entry);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
}

export async function saveCachedStaticTags(
  tags: Record<string, string>
): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_STATIC_TAGS, 'readwrite');
      const store = tx.objectStore(STORE_STATIC_TAGS);
      const now = Date.now();
      const entry: CachedStaticTagsEntry = {
        key: STATIC_TAGS_KEY,
        schemaVersion: SCHEMA_VERSION,
        fetchedAt: new Date(now).toISOString(),
        fetchedAtMs: now,
        tags,
        count: Object.keys(tags).length,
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
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const store = tx.objectStore(STORE_SNAPSHOTS);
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
