import {
  normalizeMarketType,
  resolveDefaultItemGoldFee,
} from '../data/goldFees';
import { createMockSnapshot } from '../data/mockMarketData';
import {
  ALL_CATEGORIES,
  type DataSourceMode,
  type GoldFeeSource,
  type Item,
  type ItemCategory,
  type LastApiError,
  type LeagueListResponse,
  type MarketDiagnostics,
  type MarketEdge,
  type MarketSnapshot,
  type SnapshotSource,
} from '../types/market';
import { normalizeToUnitRatio } from '../utils/ratioFormat';
import { SCHEMA_VERSION } from '../version';
import {
  clearCachedSnapshots,
  getCachedSnapshot,
  saveCachedSnapshot,
} from './cacheDb';
import { DEFAULT_LEAGUES } from './storageService';

const LIVE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export interface FetchSnapshotOptions {
  mode: DataSourceMode;
  league: string;
  forceRefresh?: boolean;
}

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

function normalizeSnapshotEdges(snapshot: MarketSnapshot): MarketSnapshot {
  return {
    ...snapshot,
    items: snapshot.items.map((item) => {
      if (item.goldFeePerUnit !== undefined && item.goldFeeSource !== undefined) {
        return item;
      }
      const resolved = resolveDefaultItemGoldFee(item.name, item.category);
      const fee =
        item.goldFeePerUnit !== undefined && Number.isFinite(item.goldFeePerUnit)
          ? Math.round(item.goldFeePerUnit)
          : resolved.goldFeePerUnit;
      return {
        ...item,
        defaultGoldFeePerUnit: fee,
        goldFeePerUnit: fee,
        goldFeeSource: item.goldFeeSource ?? resolved.goldFeeSource,
      };
    }),
    edges: snapshot.edges.map((edge) => {
      const normalizedMarket = normalizeMarketType(edge.market);
      const norm = normalizeToUnitRatio(edge.instantGive, edge.instantGet);
      if (!norm.valid) {
        return normalizedMarket === edge.market
          ? edge
          : { ...edge, market: normalizedMarket };
      }
      if (
        normalizedMarket === edge.market &&
        edge.instantGive === norm.unitGive &&
        edge.instantGet === norm.unitGet
      ) {
        return edge;
      }
      return {
        ...edge,
        market: normalizedMarket,
        instantGive: norm.unitGive,
        instantGet: norm.unitGet,
      };
    }),
  };
}

function normalizeExternalSnapshotPayload(
  raw: unknown,
  fallbackLeague: string
): MarketSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.items) || !Array.isArray(obj.edges)) return null;

  const items: Item[] = [];
  for (const it of obj.items) {
    if (!it || typeof it !== 'object') continue;
    const rec = it as Record<string, unknown>;
    if (typeof rec.id !== 'string' || typeof rec.name !== 'string') continue;
    const category: ItemCategory =
      typeof rec.category === 'string' && VALID_CATEGORIES.has(rec.category)
        ? (rec.category as ItemCategory)
        : 'currency';
    const refPriceEx = Number(rec.refPriceEx);
    const fallbackGold = resolveDefaultItemGoldFee(rec.name, category);
    const rawGold =
      rec.goldFeePerUnit !== undefined
        ? Number(rec.goldFeePerUnit)
        : rec.defaultGoldFeePerUnit !== undefined
          ? Number(rec.defaultGoldFeePerUnit)
          : fallbackGold.goldFeePerUnit;
    const resolvedGoldFee =
      Number.isFinite(rawGold) && rawGold >= 0
        ? Math.round(rawGold)
        : fallbackGold.goldFeePerUnit;
    const goldFeeSource: GoldFeeSource =
      rec.goldFeeSource === 'poe2db' || rec.goldFeeSource === 'fallback'
        ? rec.goldFeeSource
        : fallbackGold.goldFeeSource;

    items.push({
      id: rec.id,
      name: rec.name,
      shortName:
        typeof rec.shortName === 'string' && rec.shortName.length > 0
          ? rec.shortName
          : rec.name.slice(0, 10),
      category,
      isBaseCurrency: Boolean(rec.isBaseCurrency),
      defaultGoldFeePerUnit: resolvedGoldFee,
      goldFeePerUnit: resolvedGoldFee,
      goldFeeSource,
      refPriceEx:
        Number.isFinite(refPriceEx) && refPriceEx > 0 ? refPriceEx : 1,
      ...(typeof rec.poeNinjaId === 'string' && rec.poeNinjaId.length > 0
        ? { poeNinjaId: rec.poeNinjaId }
        : {}),
      ...(typeof rec.detailsId === 'string' && rec.detailsId.length > 0
        ? { detailsId: rec.detailsId }
        : {}),
      ...(typeof rec.overviewType === 'string' && rec.overviewType.length > 0
        ? { overviewType: rec.overviewType }
        : {}),
      ...(typeof rec.image === 'string' && rec.image.trim().length > 0
        ? {
            image: rec.image.trim().startsWith('/')
              ? `https://web.poecdn.com${rec.image.trim()}`
              : rec.image.trim(),
          }
        : {}),
    });
  }

  const edges: MarketEdge[] = [];
  const fetchedAt =
    typeof obj.fetchedAt === 'string'
      ? obj.fetchedAt
      : typeof obj.updatedAt === 'string'
        ? obj.updatedAt
        : new Date().toISOString();

  for (let i = 0; i < obj.edges.length; i++) {
    const e = obj.edges[i];
    if (!e || typeof e !== 'object') continue;
    const rec = e as Record<string, unknown>;
    if (typeof rec.from !== 'string' || typeof rec.to !== 'string') continue;
    const instantGive = Number(rec.instantGive);
    const instantGet = Number(rec.instantGet);
    if (
      !Number.isFinite(instantGive) ||
      !Number.isFinite(instantGet) ||
      instantGive <= 0 ||
      instantGet <= 0
    ) {
      continue;
    }
    const norm = normalizeToUnitRatio(instantGive, instantGet);
    if (!norm.valid) continue;
    const hourlyVolumeEx = Number(rec.hourlyVolumeEx ?? 100);
    edges.push({
      id:
        typeof rec.id === 'string' && rec.id.length > 0
          ? rec.id
          : `imp_${i}_${rec.from}_${rec.to}`,
      from: rec.from,
      to: rec.to,
      market: normalizeMarketType(rec.market),
      instantGive: norm.unitGive,
      instantGet: norm.unitGet,
      limitGive: typeof rec.limitGive === 'number' ? rec.limitGive : null,
      limitGet: typeof rec.limitGet === 'number' ? rec.limitGet : null,
      hourlyVolumeEx:
        Number.isFinite(hourlyVolumeEx) && hourlyVolumeEx >= 0
          ? Math.round(hourlyVolumeEx)
          : 100,
      minBulkStock:
        typeof rec.minBulkStock === 'number' ? rec.minBulkStock : undefined,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : fetchedAt,
    });
  }

  if (items.length === 0 || edges.length === 0) return null;

  const rawSource = obj.source;
  const source: SnapshotSource =
    rawSource === 'live-poeninja' ||
    rawSource === 'live-poe2scout' ||
    rawSource === 'mock'
      ? rawSource
      : 'live-poeninja';

  const apiDiagnostics =
    obj.diagnostics && typeof obj.diagnostics === 'object'
      ? (obj.diagnostics as MarketDiagnostics)
      : obj.apiDiagnostics && typeof obj.apiDiagnostics === 'object'
        ? (obj.apiDiagnostics as MarketDiagnostics)
        : undefined;

  return {
    version: SCHEMA_VERSION,
    source,
    league:
      typeof obj.league === 'string' && obj.league.trim().length > 0
        ? obj.league.trim()
        : fallbackLeague,
    updatedAt: fetchedAt,
    fetchedAt,
    isFallback: false,
    items,
    edges,
    apiDiagnostics,
  };
}

export const PREVIEW_FALLBACK_REASON =
  'API unavailable (AI Studio / local preview — using Mock fallback)';

const MAX_ERROR_SNIPPET_CHARS = 240;

export function sanitizeErrorSnippet(rawText: string): string {
  const collapsed = rawText.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '(empty response body)';
  if (collapsed.length <= MAX_ERROR_SNIPPET_CHARS) return collapsed;
  return `${collapsed.slice(0, MAX_ERROR_SNIPPET_CHARS - 1)}…`;
}

export function isVitePreviewHtml(contentType: string, bodyText: string): boolean {
  if (!contentType.toLowerCase().includes('text/html')) return false;
  const lower = bodyText.toLowerCase();
  return (
    lower.includes('<!doctype html') &&
    (lower.includes('<div id="root"') ||
      lower.includes('/src/main.tsx') ||
      lower.includes('@vite/client') ||
      lower.includes('exileflip'))
  );
}

export function isViteDevSourceServe(contentType: string): boolean {
  const ct = contentType.toLowerCase();
  return ct.includes('text/javascript') || ct.includes('application/javascript');
}

export interface ClassifiedApiFailure {
  isPreviewFallback: boolean;
  statusReason: string;
  lastApiError?: LastApiError;
}

/**
 * Distinguishes local Vite / AI Studio preview (404, 200 Vite index.html, or
 * 200 text/javascript when Vite serves api/prices.ts source directly)
 * from real Vercel serverless failures (HTTP 500/502/504, non-404 4xx, or malformed JSON).
 */
export function classifyPricesApiFailure(params: {
  url: string;
  status: number;
  contentType: string;
  bodyText: string;
  invalidJson?: boolean;
}): ClassifiedApiFailure {
  const { url, status, contentType, bodyText, invalidJson = false } = params;

  if (status === 404) {
    return {
      isPreviewFallback: true,
      statusReason: PREVIEW_FALLBACK_REASON,
    };
  }

  if (
    status === 200 &&
    !invalidJson &&
    (isVitePreviewHtml(contentType, bodyText) || isViteDevSourceServe(contentType))
  ) {
    return {
      isPreviewFallback: true,
      statusReason: PREVIEW_FALLBACK_REASON,
    };
  }

  const snippet = sanitizeErrorSnippet(bodyText);
  if (invalidJson && status >= 200 && status < 300) {
    return {
      isPreviewFallback: false,
      statusReason: `Live API error (HTTP ${status} invalid JSON) — using Mock fallback`,
      lastApiError: {
        url,
        status: 'invalid-json',
        snippet,
      },
    };
  }

  return {
    isPreviewFallback: false,
    statusReason: `Live API error (HTTP ${status}) — using Mock fallback`,
    lastApiError: {
      url,
      status,
      snippet,
    },
  };
}

/**
 * Fetches live PoE 2 market data via `/api/prices` with 5-minute per-league IndexedDB cache
 * and automatic fallback to mock data, distinguishing preview environments from real server errors.
 */
export async function fetchMarketSnapshot(
  options: FetchSnapshotOptions
): Promise<MarketSnapshot> {
  const { mode, league, forceRefresh = false } = options;

  if (mode === 'MOCK') {
    if (!forceRefresh) {
      const cachedMock = await getCachedSnapshot(league, 'MOCK');
      if (cachedMock && !cachedMock.isFallback) {
        return normalizeSnapshotEdges(cachedMock);
      }
    } else {
      await new Promise((r) => setTimeout(r, 150));
    }
    const freshMock = createMockSnapshot(new Date().toISOString(), league, {
      isFallback: false,
    });
    await saveCachedSnapshot(freshMock, 'MOCK');
    return freshMock;
  }

  // LIVE mode
  if (!forceRefresh) {
    const cachedLive = await getCachedSnapshot(league, 'LIVE', LIVE_CACHE_TTL_MS);
    if (cachedLive && cachedLive.source !== 'mock') {
      return normalizeSnapshotEdges(cachedLive);
    }
  }

  const url = `/api/prices?league=${encodeURIComponent(league)}`;
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJsonContent = contentType.toLowerCase().includes('application/json');

    if (!response.ok || !isJsonContent) {
      let bodyText = '';
      try {
        bodyText = await response.text();
      } catch {
        bodyText = '';
      }
      const classified = classifyPricesApiFailure({
        url,
        status: response.status,
        contentType,
        bodyText,
      });
      return createMockSnapshot(new Date().toISOString(), league, {
        isFallback: true,
        statusReason: classified.statusReason,
        lastApiError: classified.lastApiError,
      });
    }

    let rawText = '';
    let json: unknown;
    try {
      rawText = await response.text();
      json = JSON.parse(rawText);
    } catch {
      const classified = classifyPricesApiFailure({
        url,
        status: response.status,
        contentType,
        bodyText: rawText,
        invalidJson: true,
      });
      return createMockSnapshot(new Date().toISOString(), league, {
        isFallback: true,
        statusReason: classified.statusReason,
        lastApiError: classified.lastApiError,
      });
    }

    const normalized = normalizeExternalSnapshotPayload(json, league);
    if (!normalized) {
      const fallbackDiag =
        json && typeof json === 'object' && 'diagnostics' in json
          ? ((json as { diagnostics?: MarketDiagnostics }).diagnostics ?? undefined)
          : undefined;
      const fallback = createMockSnapshot(new Date().toISOString(), league, {
        isFallback: true,
        statusReason: 'Live API returned empty market data — using Mock fallback',
        lastApiError: {
          url,
          status: response.status,
          snippet: sanitizeErrorSnippet(rawText),
        },
      });
      if (fallbackDiag) fallback.apiDiagnostics = fallbackDiag;
      return fallback;
    }

    await saveCachedSnapshot(normalized, 'LIVE');
    return normalized;
  } catch (err) {
    const message =
      err instanceof Error && err.message ? err.message : 'Network request failed';
    return createMockSnapshot(new Date().toISOString(), league, {
      isFallback: true,
      statusReason: `Live API network error (${sanitizeErrorSnippet(message)}) — using Mock fallback`,
      lastApiError: {
        url,
        status: 'network',
        snippet: sanitizeErrorSnippet(message),
      },
    });
  }
}

export async function fetchLeagues(): Promise<LeagueListResponse> {
  try {
    const res = await fetch('/api/prices?action=leagues', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        leagues: DEFAULT_LEAGUES,
        defaultLeague: DEFAULT_LEAGUES[0],
        source: 'fallback',
      };
    }
    const json = (await res.json()) as Partial<LeagueListResponse>;
    if (Array.isArray(json.leagues) && json.leagues.length > 0) {
      const clean = json.leagues.filter(
        (l): l is string => typeof l === 'string' && l.trim().length > 0
      );
      if (clean.length > 0) {
        return {
          leagues: clean,
          defaultLeague:
            typeof json.defaultLeague === 'string' && clean.includes(json.defaultLeague)
              ? json.defaultLeague
              : clean[0],
          source: typeof json.source === 'string' ? json.source : 'live',
          ...(json.rawLeaguesSample !== undefined
            ? { rawLeaguesSample: json.rawLeaguesSample }
            : {}),
        };
      }
    }
  } catch {
    // Silent fallback outside Vercel
  }

  return {
    leagues: DEFAULT_LEAGUES,
    defaultLeague: DEFAULT_LEAGUES[0],
    source: 'fallback',
  };
}

/**
 * Dev helper allowing users to paste a captured `/api/prices` JSON response
 * directly inside AI Studio preview to verify live-formatted payloads.
 */
export function importRawSnapshotJson(
  jsonText: string,
  fallbackLeague: string
): { snapshot: MarketSnapshot | null; error?: string } {
  try {
    const parsed = JSON.parse(jsonText);
    const snapshot = normalizeExternalSnapshotPayload(parsed, fallbackLeague);
    if (!snapshot) {
      return {
        snapshot: null,
        error: 'Payload must contain valid non-empty `items` and `edges` arrays.',
      };
    }
    return { snapshot };
  } catch {
    return {
      snapshot: null,
      error: 'Invalid JSON syntax.',
    };
  }
}

export async function resetSnapshotCache(
  mode: DataSourceMode,
  league: string
): Promise<MarketSnapshot> {
  await clearCachedSnapshots();
  return fetchMarketSnapshot({ mode, league, forceRefresh: true });
}
