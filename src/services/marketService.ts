import { createMockSnapshot } from '../data/mockMarketData';
import type { MarketSnapshot } from '../types/market';
import {
  clearCachedSnapshot,
  getCachedSnapshot,
  saveCachedSnapshot,
} from './cacheDb';

export interface FetchSnapshotOptions {
  forceRefresh?: boolean;
}

/**
 * Stage 1 adapter loading mock PoE 2 snapshot through IndexedDB cache.
 * In Stage 2, swap the fallback branch to `fetch('/api/prices')`.
 */
export async function fetchMarketSnapshot(
  options: FetchSnapshotOptions = {}
): Promise<MarketSnapshot> {
  if (!options.forceRefresh) {
    const cached = await getCachedSnapshot();
    if (cached) {
      return cached;
    }
  }

  // Slight realistic delay only on explicit manual refresh for responsive feedback
  if (options.forceRefresh) {
    await new Promise((r) => setTimeout(r, 180));
  }

  const fresh = createMockSnapshot(new Date().toISOString());
  await saveCachedSnapshot(fresh);
  return fresh;
}

export async function resetMockSnapshotCache(): Promise<MarketSnapshot> {
  await clearCachedSnapshot();
  const fresh = createMockSnapshot(new Date().toISOString());
  await saveCachedSnapshot(fresh);
  return fresh;
}
