import { resolvePoe2TradeTag } from '../data/poeTradeTags';
import type {
  Item,
  ItemCategory,
  MarketEdge,
  MarketSnapshot,
} from '../types/market';
import {
  queryExchangeViaBridge,
  syncStaticTagsViaBridge,
  type BridgeExchangePayload,
  type BridgeExchangeResponse,
} from './tradeBridgeService';

export type TradeScanScope = 'TOP_12' | 'TOP_20' | 'CUSTOM_CATEGORIES';
export type TradeScanDirection = 'BUY_ONLY' | 'BOTH';
export type TradeHubChoice = 'EX_DIV' | 'EX_ONLY' | 'DIV_ONLY';

export interface BulkTradeScanConfig {
  scope: TradeScanScope;
  direction: TradeScanDirection;
  hubs: TradeHubChoice;
  skipTopOffers: 0 | 2 | 3 | 5;
  skipAfk: boolean;
}

export const DEFAULT_BULK_TRADE_SCAN_CONFIG: BulkTradeScanConfig = {
  scope: 'TOP_12',
  direction: 'BUY_ONLY',
  hubs: 'EX_DIV',
  skipTopOffers: 3,
  skipAfk: true,
};

export interface RateLimitRuleState {
  scope: 'ip' | 'account';
  currentHits: number;
  maxHits: number;
  periodSeconds: number;
  penaltySeconds: number;
  activePenaltySeconds: number;
}

export interface RateLimitInfo {
  rules: RateLimitRuleState[];
  retryAfterSeconds: number | null;
  recommendedCooldownSeconds: number;
  summary: string | null;
}

export interface ScanPairTask {
  fromItem: Item;
  toItem: Item;
  haveTag: string;
  wantTag: string;
  minStock: number;
  alvaHourlyVolumeEx?: number;
}

export interface ScanLogEntry {
  id: string;
  pairLabel: string;
  haveTag: string;
  wantTag: string;
  status: 'added' | 'skipped' | 'error';
  httpStatus?: number;
  offersFound: number;
  ratioText?: string;
  minBulkStock?: number;
  reason?: string;
}

export interface BulkTradeScanProgress {
  running: boolean;
  completedPairs: number;
  totalPairs: number;
  currentPairLabel: string;
  cooldownSeconds: number;
  rateLimitText: string | null;
  offersFoundTotal: number;
  edgesAddedCount: number;
  skippedCount: number;
  errorCount: number;
  stopReason: string | null;
  stopTone: 'none' | 'success' | 'warning' | 'error';
  logs: ScanLogEntry[];
}

export interface ParsedOfferCandidate {
  exchangeAmount: number; // buyer pays (have)
  itemAmount: number; // buyer receives (want)
  stock: number; // available want stock
  effectiveRatio: number; // itemAmount / exchangeAmount (higher is better for buyer)
  isAfk: boolean;
}

export interface OfferTrimResult {
  edge: MarketEdge | null;
  offersFound: number;
  ratioText?: string;
  skipReason?: string;
}

export const BASELINE_DELAY_MS = 1600;

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/**
 * Converts a positive decimal ratio (`get / give`) into a clean compact integer pair.
 */
export function decimalToRatio(rate: number): { give: number; get: number } {
  if (!Number.isFinite(rate) || rate <= 0) {
    return { give: 1, get: 1 };
  }
  if (rate >= 10) {
    return { give: 1, get: Math.max(1, Math.round(rate)) };
  }
  if (rate <= 0.1) {
    return { give: Math.max(1, Math.round(1 / rate)), get: 1 };
  }

  let bestGive = 1;
  let bestGet = Math.max(1, Math.round(rate));
  let bestErr = Math.abs(bestGet / bestGive - rate) / rate;

  for (let g = 1; g <= 50; g++) {
    const candidateGet = Math.max(1, Math.round(rate * g));
    const err = Math.abs(candidateGet / g - rate) / rate;
    if (err < bestErr - 1e-6) {
      bestErr = err;
      bestGive = g;
      bestGet = candidateGet;
      if (bestErr < 0.002) break;
    }
  }

  const d = gcd(bestGive, bestGet);
  return {
    give: Math.max(1, Math.round(bestGive / d)),
    get: Math.max(1, Math.round(bestGet / d)),
  };
}

/**
 * Normalizes raw offer amounts (`exchangeAmount` paid : `itemAmount` received) into exact integers.
 */
export function normalizeOfferRatio(
  exchangeAmount: number,
  itemAmount: number
): { give: number; get: number } {
  if (
    !Number.isFinite(exchangeAmount) ||
    !Number.isFinite(itemAmount) ||
    exchangeAmount <= 0 ||
    itemAmount <= 0
  ) {
    return { give: 1, get: 1 };
  }

  const isExInt = Math.abs(exchangeAmount - Math.round(exchangeAmount)) < 1e-6;
  const isItemInt = Math.abs(itemAmount - Math.round(itemAmount)) < 1e-6;

  if (isExInt && isItemInt) {
    const rawGive = Math.max(1, Math.round(exchangeAmount));
    const rawGet = Math.max(1, Math.round(itemAmount));
    const d = gcd(rawGive, rawGet);
    return {
      give: Math.max(1, Math.round(rawGive / d)),
      get: Math.max(1, Math.round(rawGet / d)),
    };
  }

  return decimalToRatio(itemAmount / exchangeAmount);
}

function getHeaderValue(rawHeaders: string, name: string): string | null {
  if (!rawHeaders) return null;
  const target = name.toLowerCase();
  const lines = rawHeaders.split(/\r?\n/);
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    if (key === target) {
      return line.slice(idx + 1).trim();
    }
  }
  return null;
}

function parseRulePairs(
  limitHeader: string | null,
  stateHeader: string | null,
  scope: 'ip' | 'account'
): RateLimitRuleState[] {
  if (!limitHeader || !stateHeader) return [];
  const limitParts = limitHeader.split(',').map((s) => s.trim()).filter(Boolean);
  const stateParts = stateHeader.split(',').map((s) => s.trim()).filter(Boolean);
  const count = Math.min(limitParts.length, stateParts.length);
  const rules: RateLimitRuleState[] = [];

  for (let i = 0; i < count; i++) {
    const lNums = limitParts[i].split(':').map((n) => Number(n));
    const sNums = stateParts[i].split(':').map((n) => Number(n));
    if (lNums.length < 3 || sNums.length < 3) continue;
    const [maxHits, periodSeconds, penaltySeconds] = lNums;
    const [currentHits, , activePenaltySeconds] = sNums;
    if (
      !Number.isFinite(maxHits) ||
      !Number.isFinite(periodSeconds) ||
      !Number.isFinite(currentHits) ||
      maxHits <= 0
    ) {
      continue;
    }
    rules.push({
      scope,
      currentHits,
      maxHits,
      periodSeconds: Math.max(1, periodSeconds),
      penaltySeconds: Number.isFinite(penaltySeconds) ? Math.max(0, penaltySeconds) : 0,
      activePenaltySeconds: Number.isFinite(activePenaltySeconds)
        ? Math.max(0, activePenaltySeconds)
        : 0,
    });
  }

  return rules;
}

/**
 * Parses GGG `X-Rate-Limit-Ip*`, `X-Rate-Limit-Account*`, and `Retry-After` headers
 * and calculates conservative cooldown seconds whenever any bucket approaches saturation.
 */
export function parseRateLimitHeaders(responseHeaders: string): RateLimitInfo {
  const ipRules = parseRulePairs(
    getHeaderValue(responseHeaders, 'x-rate-limit-ip'),
    getHeaderValue(responseHeaders, 'x-rate-limit-ip-state'),
    'ip'
  );
  const accountRules = parseRulePairs(
    getHeaderValue(responseHeaders, 'x-rate-limit-account'),
    getHeaderValue(responseHeaders, 'x-rate-limit-account-state'),
    'account'
  );
  const rules = [...ipRules, ...accountRules];

  const retryRaw = getHeaderValue(responseHeaders, 'retry-after');
  const retryNum = retryRaw !== null ? Number(retryRaw) : NaN;
  const retryAfterSeconds =
    Number.isFinite(retryNum) && retryNum > 0 ? Math.ceil(retryNum) : null;

  let recommendedCooldownSeconds = retryAfterSeconds ?? 0;

  for (const r of rules) {
    if (r.activePenaltySeconds > 0) {
      recommendedCooldownSeconds = Math.max(
        recommendedCooldownSeconds,
        Math.ceil(r.activePenaltySeconds) + 1
      );
    } else if (r.currentHits >= r.maxHits - 1) {
      // Wait a safe slice of the window (capped sensibly so short 10s buckets clear cleanly)
      const waitSec =
        r.periodSeconds <= 15
          ? Math.max(3, Math.ceil(r.periodSeconds * 0.6))
          : Math.max(4, Math.min(12, Math.ceil(r.periodSeconds / r.maxHits) + 2));
      recommendedCooldownSeconds = Math.max(recommendedCooldownSeconds, waitSec);
    }
  }

  let summary: string | null = null;
  if (rules.length > 0) {
    const tightest = rules.reduce((best, r) =>
      r.currentHits / r.maxHits > best.currentHits / best.maxHits ? r : best
    );
    summary = `${tightest.scope.toUpperCase()} ${tightest.currentHits}/${tightest.maxHits} (${tightest.periodSeconds}s)`;
  }

  return {
    rules,
    retryAfterSeconds,
    recommendedCooldownSeconds,
    summary,
  };
}

/**
 * Computes a realistic minimum bulk stock filter for GGG bulk exchange queries
 * based on the user's budget and item reference price.
 */
export function computeDynamicMinStock(item: Item, budgetEx: number): number {
  const safeBudget = Number.isFinite(budgetEx) && budgetEx > 0 ? budgetEx : 300;
  const ref = Number.isFinite(item.refPriceEx) && item.refPriceEx > 0 ? item.refPriceEx : 1;

  // Expensive items (Divine, expensive Omens/Fragments): require at least 1 unit (or 2 for huge budgets)
  if (ref >= 40) {
    const affordable = Math.floor((safeBudget * 0.4) / ref);
    return Math.max(1, Math.min(5, affordable || 1));
  }

  // Target ~30% of budget in units, clamped to realistic PoE 2 bulk listing sizes
  const targetUnits = Math.floor((safeBudget * 0.3) / ref);
  if (ref <= 1.5) {
    return Math.max(5, Math.min(100, targetUnits));
  }
  return Math.max(2, Math.min(40, targetUnits));
}

/**
 * Selects high-value liquid pairs to scan so queries stay fast and rate-limit respectful.
 */
export function selectScanPairs(
  snapshot: MarketSnapshot,
  config: BulkTradeScanConfig,
  enabledCategories: Record<ItemCategory, boolean>,
  budgetEx: number
): ScanPairTask[] {
  const itemMap = new Map<string, Item>();
  for (const item of snapshot.items) {
    itemMap.set(item.id, item);
  }

  // Compute max Alva hourly volume per item & per directed pair from current snapshot
  const itemMaxVol = new Map<string, number>();
  const pairAlvaVol = new Map<string, number>();

  for (const edge of snapshot.edges) {
    if (edge.market !== 'ALVA') continue;
    const prevFrom = itemMaxVol.get(edge.from) ?? 0;
    if (edge.hourlyVolumeEx > prevFrom) itemMaxVol.set(edge.from, edge.hourlyVolumeEx);
    const prevTo = itemMaxVol.get(edge.to) ?? 0;
    if (edge.hourlyVolumeEx > prevTo) itemMaxVol.set(edge.to, edge.hourlyVolumeEx);

    const pKey = `${edge.from}->${edge.to}`;
    const prevPair = pairAlvaVol.get(pKey) ?? 0;
    if (edge.hourlyVolumeEx > prevPair) pairAlvaVol.set(pKey, edge.hourlyVolumeEx);
  }

  const exalted = itemMap.get('exalted');
  const divine = itemMap.get('divine');
  const chaos = itemMap.get('chaos');

  const hubItems: Item[] = [];
  if (config.hubs === 'EX_DIV') {
    if (exalted) hubItems.push(exalted);
    if (divine) hubItems.push(divine);
  } else if (config.hubs === 'EX_ONLY') {
    if (exalted) hubItems.push(exalted);
  } else if (config.hubs === 'DIV_ONLY') {
    if (divine) hubItems.push(divine);
  }

  if (hubItems.length === 0) {
    const fallbackHub = snapshot.items.find((i) => i.isBaseCurrency) ?? snapshot.items[0];
    if (fallbackHub) hubItems.push(fallbackHub);
  }

  const hubIds = new Set(hubItems.map((h) => h.id));

  // Rank candidate non-hub items by liquidity
  const candidates = snapshot.items
    .filter((item) => {
      if (hubIds.has(item.id)) return false;
      if (config.scope === 'CUSTOM_CATEGORIES' && !enabledCategories[item.category]) {
        return false;
      }
      return item.refPriceEx > 0;
    })
    .sort((a, b) => {
      const volDiff = (itemMaxVol.get(b.id) ?? 0) - (itemMaxVol.get(a.id) ?? 0);
      if (volDiff !== 0) return volDiff;
      return b.refPriceEx - a.refPriceEx;
    });

  const maxTargetItems =
    config.scope === 'TOP_12' ? 12 : config.scope === 'TOP_20' ? 20 : 18;
  const chosenTargets = candidates.slice(0, maxTargetItems);

  const tasks: ScanPairTask[] = [];
  const seenPairs = new Set<string>();

  const addDirectedTask = (fromItem: Item, toItem: Item) => {
    if (fromItem.id === toItem.id) return;
    const key = `${fromItem.id}->${toItem.id}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);

    const haveTag = resolvePoe2TradeTag(fromItem);
    const wantTag = resolvePoe2TradeTag(toItem);
    if (!haveTag || !wantTag || haveTag === wantTag) return;

    const alvaVol =
      pairAlvaVol.get(key) ??
      pairAlvaVol.get(`${toItem.id}->${fromItem.id}`) ??
      itemMaxVol.get(toItem.id);

    tasks.push({
      fromItem,
      toItem,
      haveTag,
      wantTag,
      minStock: computeDynamicMinStock(toItem, budgetEx),
      alvaHourlyVolumeEx: alvaVol,
    });
  };

  // Always include core cross-hub currency pairs: Exalted <-> Divine and Chaos <-> Exalted/Divine
  if (exalted && divine) {
    addDirectedTask(exalted, divine);
    addDirectedTask(divine, exalted);
  }
  if (chaos && exalted) {
    addDirectedTask(exalted, chaos);
    if (config.direction === 'BOTH') addDirectedTask(chaos, exalted);
  }
  if (chaos && divine) {
    addDirectedTask(divine, chaos);
    if (config.direction === 'BOTH') addDirectedTask(chaos, divine);
  }

  // Add chosen targets against selected hubs
  for (const target of chosenTargets) {
    for (const hub of hubItems) {
      // Avoid scanning super-cheap items against Divine when 1 Div buys > 250 units (rarely listed cleanly on Trade)
      if (hub.id === 'divine' && target.refPriceEx < hub.refPriceEx / 250 && target.id !== 'chaos') {
        continue;
      }
      // Buy on Trade (Hub -> Item, 0 Gold entry)
      addDirectedTask(hub, target);
      if (config.direction === 'BOTH') {
        addDirectedTask(target, hub);
      }
    }
  }

  return tasks;
}

/**
 * Defensively parses PoE 2 `/api/trade2/exchange/<league>` (`engine: "new"`) response,
 * filters AFK sellers, trims top `skipTopOffers` price-fixers, takes the median of the next 5,
 * validates against >4x ref-price outliers, and constructs a live `TRADE` MarketEdge.
 */
export function parseExchangeOffersAndTrim(params: {
  data: unknown;
  fromItem: Item;
  toItem: Item;
  skipTopOffers: number;
  skipAfk: boolean;
  minBulkStock: number;
  alvaHourlyVolumeEx?: number;
  updatedAt?: string;
}): OfferTrimResult {
  const {
    data,
    fromItem,
    toItem,
    skipTopOffers,
    skipAfk,
    minBulkStock,
    alvaHourlyVolumeEx,
    updatedAt = new Date().toISOString(),
  } = params;

  if (!data || typeof data !== 'object') {
    return { edge: null, offersFound: 0, skipReason: 'Empty response payload' };
  }

  const root = data as Record<string, unknown>;
  const rawResult = root.result;
  if (!rawResult || typeof rawResult !== 'object') {
    return { edge: null, offersFound: 0, skipReason: 'No listings returned' };
  }

  const entries = Array.isArray(rawResult)
    ? rawResult
    : Object.values(rawResult as Record<string, unknown>);

  const candidates: ParsedOfferCandidate[] = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const listing =
      rec.listing && typeof rec.listing === 'object'
        ? (rec.listing as Record<string, unknown>)
        : null;
    if (!listing) continue;

    const account =
      listing.account && typeof listing.account === 'object'
        ? (listing.account as Record<string, unknown>)
        : null;
    const online =
      account?.online && typeof account.online === 'object'
        ? (account.online as Record<string, unknown>)
        : null;
    const onlineStatus =
      typeof online?.status === 'string' ? online.status.toLowerCase() : '';
    const isAfk = onlineStatus === 'afk' || onlineStatus === 'dnd';
    if (skipAfk && isAfk) continue;

    const rawOffers = Array.isArray(listing.offers) ? listing.offers : [];
    for (const offer of rawOffers) {
      if (!offer || typeof offer !== 'object') continue;
      const offerObj = offer as Record<string, unknown>;
      const exchange =
        offerObj.exchange && typeof offerObj.exchange === 'object'
          ? (offerObj.exchange as Record<string, unknown>)
          : null;
      const item =
        offerObj.item && typeof offerObj.item === 'object'
          ? (offerObj.item as Record<string, unknown>)
          : null;
      if (!exchange || !item) continue;

      const exchangeAmount = Number(exchange.amount);
      const itemAmount = Number(item.amount);
      const stock = Number(item.stock ?? itemAmount);

      if (
        !Number.isFinite(exchangeAmount) ||
        !Number.isFinite(itemAmount) ||
        exchangeAmount <= 0 ||
        itemAmount <= 0
      ) {
        continue;
      }

      candidates.push({
        exchangeAmount,
        itemAmount,
        stock: Number.isFinite(stock) && stock > 0 ? stock : itemAmount,
        effectiveRatio: itemAmount / exchangeAmount,
        isAfk,
      });
    }
  }

  if (candidates.length < 2) {
    return {
      edge: null,
      offersFound: candidates.length,
      skipReason:
        candidates.length === 0
          ? 'No active bulk listings'
          : 'Too few listings (<2) after filtering',
    };
  }

  // Sort best effective ratio for buyer descending (highest want received per have paid)
  candidates.sort((a, b) => b.effectiveRatio - a.effectiveRatio);

  const safeSkip = Math.max(0, Math.min(5, Math.floor(skipTopOffers)));
  let chosen: ParsedOfferCandidate;

  if (candidates.length >= safeSkip + 1) {
    const windowSlice = candidates.slice(safeSkip, safeSkip + 5);
    const medianIdx = Math.floor(windowSlice.length / 2);
    chosen = windowSlice[medianIdx];
  } else {
    // < skipTop + 1 and >= 2: use the last (most conservative) valid offer
    chosen = candidates[candidates.length - 1];
  }

  const { give, get } = normalizeOfferRatio(
    chosen.exchangeAmount,
    chosen.itemAmount
  );

  // Sanity check against > 4x deviation from refPriceEx(from) / refPriceEx(to)
  if (fromItem.refPriceEx > 0 && toItem.refPriceEx > 0) {
    const expectedRatio = fromItem.refPriceEx / toItem.refPriceEx;
    const actualRatio = get / give;
    const deviation = Math.max(
      actualRatio / expectedRatio,
      expectedRatio / actualRatio
    );
    if (!Number.isFinite(deviation) || deviation > 4.0) {
      return {
        edge: null,
        offersFound: candidates.length,
        skipReason: `Outlier rejected (${give}:${get}, ${deviation.toFixed(1)}× vs ref)`,
      };
    }
  }

  // Conservative hourly volume estimate from summed visible stock across top 10 offers
  const top10 = candidates.slice(0, 10);
  const visibleStockValueEx = top10.reduce(
    (sum, c) => sum + c.stock * toItem.refPriceEx,
    0
  );
  let conservativeVolEx = Math.max(25, Math.round(visibleStockValueEx));
  if (
    alvaHourlyVolumeEx !== undefined &&
    Number.isFinite(alvaHourlyVolumeEx) &&
    alvaHourlyVolumeEx > 0
  ) {
    conservativeVolEx = Math.min(
      conservativeVolEx,
      Math.max(50, Math.round(alvaHourlyVolumeEx))
    );
  }

  const edge: MarketEdge = {
    id: `trade_live_${fromItem.id}_${toItem.id}`,
    from: fromItem.id,
    to: toItem.id,
    market: 'TRADE',
    instantGive: give,
    instantGet: get,
    limitGive: null,
    limitGet: null,
    hourlyVolumeEx: conservativeVolEx,
    minBulkStock: Math.max(1, Math.floor(minBulkStock)),
    updatedAt,
  };

  return {
    edge,
    offersFound: candidates.length,
    ratioText: `${give}:${get}`,
  };
}

/**
 * Merges live scanned `TRADE` edges alongside a snapshot's existing edges without mutating inputs.
 * Preserves all `ALVA` edges and replaces any older `TRADE` edges for the same `from -> to` pair.
 */
export function mergeTradeEdgesIntoSnapshot(
  baseSnapshot: MarketSnapshot,
  tradeEdges: MarketEdge[]
): MarketSnapshot {
  if (!tradeEdges || tradeEdges.length === 0) {
    return baseSnapshot;
  }

  const validItemIds = new Set(baseSnapshot.items.map((i) => i.id));
  const incomingByPair = new Map<string, MarketEdge>();

  for (const edge of tradeEdges) {
    if (edge.market !== 'TRADE') continue;
    if (!validItemIds.has(edge.from) || !validItemIds.has(edge.to)) continue;
    incomingByPair.set(`${edge.from}->${edge.to}`, edge);
  }

  if (incomingByPair.size === 0) {
    return baseSnapshot;
  }

  const preservedEdges = baseSnapshot.edges.filter((edge) => {
    if (edge.market !== 'TRADE') return true;
    return !incomingByPair.has(`${edge.from}->${edge.to}`);
  });

  return {
    ...baseSnapshot,
    edges: [...preservedEdges, ...incomingByPair.values()],
  };
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
  if (ms <= 0 || signal.aborted) return Promise.resolve(!signal.aborted);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export interface RunBulkTradeScanOptions {
  league: string;
  snapshot: MarketSnapshot;
  config: BulkTradeScanConfig;
  enabledCategories: Record<ItemCategory, boolean>;
  budgetEx: number;
  signal: AbortSignal;
  onProgress: (progress: BulkTradeScanProgress) => void;
  onEdgesUpdate: (edges: MarketEdge[]) => void;
  /** Optional injection hooks for deterministic tests */
  queryFn?: (
    league: string,
    payload: BridgeExchangePayload
  ) => Promise<BridgeExchangeResponse>;
  baselineDelayMs?: number;
  skipStaticSync?: boolean;
}

export interface BulkTradeScanResult {
  edges: MarketEdge[];
  scannedAt: string;
  progress: BulkTradeScanProgress;
}

/**
 * Orchestrates a rate-limit safe Bulk Trade scan over the Tampermonkey bridge,
 * emitting live progress updates, cooldown countdowns, and incremental edges.
 */
export async function runBulkTradeScan(
  options: RunBulkTradeScanOptions
): Promise<BulkTradeScanResult> {
  const {
    league,
    snapshot,
    config,
    enabledCategories,
    budgetEx,
    signal,
    onProgress,
    onEdgesUpdate,
    queryFn = queryExchangeViaBridge,
    baselineDelayMs = BASELINE_DELAY_MS,
    skipStaticSync = false,
  } = options;

  const progress: BulkTradeScanProgress = {
    running: true,
    completedPairs: 0,
    totalPairs: 0,
    currentPairLabel: 'Syncing official GGG static trade tags…',
    cooldownSeconds: 0,
    rateLimitText: null,
    offersFoundTotal: 0,
    edgesAddedCount: 0,
    skippedCount: 0,
    errorCount: 0,
    stopReason: null,
    stopTone: 'none',
    logs: [],
  };

  const emit = () => onProgress({ ...progress, logs: [...progress.logs] });
  emit();

  // Step 1: Ensure GGG static tag map is synced (24h cached in IndexedDB)
  if (!skipStaticSync && !signal.aborted) {
    const tagSync = await syncStaticTagsViaBridge(false);
    if (!tagSync.ok && tagSync.status === 403) {
      progress.running = false;
      progress.currentPairLabel = '';
      progress.stopTone = 'error';
      progress.stopReason =
        'Cloudflare session expired — open pathofexile.com/trade2 in a tab, pass the check, then retry.';
      emit();
      return { edges: [], scannedAt: new Date().toISOString(), progress };
    }
  }

  const tasks = selectScanPairs(snapshot, config, enabledCategories, budgetEx);
  progress.totalPairs = tasks.length;

  if (tasks.length === 0) {
    progress.running = false;
    progress.currentPairLabel = '';
    progress.stopTone = 'warning';
    progress.stopReason =
      'No eligible pairs to scan — enable at least one item category or hub currency.';
    emit();
    return { edges: [], scannedAt: new Date().toISOString(), progress };
  }

  const collectedEdges: MarketEdge[] = [];
  const scannedAt = new Date().toISOString();

  for (let i = 0; i < tasks.length; i++) {
    if (signal.aborted) {
      progress.stopTone = 'warning';
      progress.stopReason = `Scan aborted — kept ${collectedEdges.length} TRADE edge${
        collectedEdges.length === 1 ? '' : 's'
      } collected so far.`;
      break;
    }

    const task = tasks[i];
    const pairLabel = `${task.fromItem.name} → ${task.toItem.name}`;
    progress.currentPairLabel = pairLabel;
    progress.cooldownSeconds = 0;
    emit();

    const payload: BridgeExchangePayload = {
      query: {
        status: { option: 'online' },
        have: [task.haveTag],
        want: [task.wantTag],
        minimum: task.minStock,
      },
      sort: { have: 'asc' },
      engine: 'new',
    };

    const res = await queryFn(league, payload);
    const rateInfo = parseRateLimitHeaders(res.responseHeaders);
    if (rateInfo.summary) {
      progress.rateLimitText = rateInfo.summary;
    }

    if (res.status === 403) {
      progress.errorCount += 1;
      progress.logs.unshift({
        id: `${i}_${task.haveTag}_${task.wantTag}`,
        pairLabel,
        haveTag: task.haveTag,
        wantTag: task.wantTag,
        status: 'error',
        httpStatus: 403,
        offersFound: 0,
        reason: 'HTTP 403 Cloudflare check required',
      });
      progress.stopTone = 'error';
      progress.stopReason =
        'Cloudflare session expired — open pathofexile.com/trade2 in a tab, pass the check, then retry.';
      break;
    }

    if (res.status === 429) {
      progress.errorCount += 1;
      const retryMsg =
        rateInfo.retryAfterSeconds !== null
          ? `Wait ${rateInfo.retryAfterSeconds}s (Retry-After) before scanning again.`
          : 'Wait 30–60s before scanning again.';
      progress.logs.unshift({
        id: `${i}_${task.haveTag}_${task.wantTag}`,
        pairLabel,
        haveTag: task.haveTag,
        wantTag: task.wantTag,
        status: 'error',
        httpStatus: 429,
        offersFound: 0,
        reason: `HTTP 429 Rate limited (${retryMsg})`,
      });
      progress.stopTone = 'error';
      progress.stopReason = `Rate limit hit (HTTP 429). ${retryMsg} Kept ${collectedEdges.length} edges collected so far.`;
      break;
    }

    if (!res.ok) {
      progress.errorCount += 1;
      progress.completedPairs = i + 1;
      progress.logs.unshift({
        id: `${i}_${task.haveTag}_${task.wantTag}`,
        pairLabel,
        haveTag: task.haveTag,
        wantTag: task.wantTag,
        status: 'error',
        httpStatus: res.status,
        offersFound: 0,
        reason: res.error ?? `HTTP ${res.status || 'network error'}`,
      });
      emit();
    } else {
      const parsed = parseExchangeOffersAndTrim({
        data: res.data,
        fromItem: task.fromItem,
        toItem: task.toItem,
        skipTopOffers: config.skipTopOffers,
        skipAfk: config.skipAfk,
        minBulkStock: task.minStock,
        alvaHourlyVolumeEx: task.alvaHourlyVolumeEx,
        updatedAt: new Date().toISOString(),
      });

      progress.completedPairs = i + 1;
      progress.offersFoundTotal += parsed.offersFound;

      if (parsed.edge) {
        collectedEdges.push(parsed.edge);
        progress.edgesAddedCount = collectedEdges.length;
        progress.logs.unshift({
          id: `${i}_${task.haveTag}_${task.wantTag}`,
          pairLabel,
          haveTag: task.haveTag,
          wantTag: task.wantTag,
          status: 'added',
          httpStatus: res.status,
          offersFound: parsed.offersFound,
          ratioText: parsed.ratioText,
          minBulkStock: parsed.edge.minBulkStock,
        });
        onEdgesUpdate([...collectedEdges]);
      } else {
        progress.skippedCount += 1;
        progress.logs.unshift({
          id: `${i}_${task.haveTag}_${task.wantTag}`,
          pairLabel,
          haveTag: task.haveTag,
          wantTag: task.wantTag,
          status: 'skipped',
          httpStatus: res.status,
          offersFound: parsed.offersFound,
          reason: parsed.skipReason ?? 'Skipped',
        });
      }
      emit();
    }

    // Pace next request safely (if there is a next pair)
    if (i < tasks.length - 1 && !signal.aborted) {
      if (rateInfo.recommendedCooldownSeconds > 0) {
        for (let sec = rateInfo.recommendedCooldownSeconds; sec > 0; sec--) {
          if (signal.aborted) break;
          progress.cooldownSeconds = sec;
          emit();
          const ok = await sleepAbortable(1000, signal);
          if (!ok) break;
        }
        progress.cooldownSeconds = 0;
      } else {
        await sleepAbortable(baselineDelayMs, signal);
      }
    }
  }

  progress.running = false;
  progress.cooldownSeconds = 0;
  progress.currentPairLabel = '';

  if (!progress.stopReason) {
    progress.stopTone = collectedEdges.length > 0 ? 'success' : 'warning';
    progress.stopReason =
      collectedEdges.length > 0
        ? `Scan complete — merged ${collectedEdges.length} live TRADE edge${
            collectedEdges.length === 1 ? '' : 's'
          } into the arbitrage graph.`
        : 'Scan complete — no valid bulk trade edges passed filtering.';
  }

  emit();
  return { edges: collectedEdges, scannedAt, progress };
}
