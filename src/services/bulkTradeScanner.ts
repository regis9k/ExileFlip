import { normalizeMarketType } from '../data/goldFees';
import { resolvePoe2TradeTag } from '../data/poeTradeTags';
import type {
  Item,
  ItemCategory,
  MarketEdge,
  MarketSnapshot,
} from '../types/market';
import { formatUnitValue, normalizeToUnitRatio } from '../utils/ratioFormat';
import { getCachedStaticTags, STATIC_TAGS_TTL_MS } from './cacheDb';
import {
  queryExchangeViaBridge,
  syncStaticTagsViaBridge,
  type BridgeExchangePayload,
  type BridgeExchangeResponse,
} from './tradeBridgeService';

export type TradeScanScope = 'FAST_SAFE' | 'STANDARD' | 'DEEP_ACTIVE';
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
  scope: 'FAST_SAFE',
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
  angeHourlyVolumeEx?: number;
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
  minBulkStock: number;
  reason?: string;
}

export interface BulkTradeScanProgress {
  running: boolean;
  completedPairs: number;
  totalPairs: number;
  currentPairLabel: string;
  cooldownSeconds: number;
  cooldownWindowSeconds: number | null;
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

export const BASELINE_DELAY_MS = 1700;
const WINDOW_PAD_MS = 2000;
const WINDOW_EXPIRE_PAD_MS = 2500;

export const DEFAULT_FALLBACK_RATE_RULES: RateLimitRuleState[] = [
  {
    scope: 'ip',
    currentHits: 0,
    maxHits: 15,
    periodSeconds: 90,
    penaltySeconds: 120,
    activePenaltySeconds: 0,
  },
];

// Module-level sliding-window pacer state persisted across consecutive scans
let pacerRequestTimestamps: number[] = [];
let pacerObservedRules: RateLimitRuleState[] = [...DEFAULT_FALLBACK_RATE_RULES];
let pacerLastServerStateAtMs = 0;

export function resetRateLimitPacerState(): void {
  pacerRequestTimestamps = [];
  pacerObservedRules = [...DEFAULT_FALLBACK_RATE_RULES];
  pacerLastServerStateAtMs = 0;
}

export function getPacerRequestTimestamps(): number[] {
  return [...pacerRequestTimestamps];
}

export function recordPacerRequest(nowMs = Date.now()): void {
  pacerRequestTimestamps.push(nowMs);
  // Retain up to 10 minutes of history to support long 300s/600s buckets cleanly
  const cutoff = nowMs - 10 * 60 * 1000;
  if (pacerRequestTimestamps.length > 0 && pacerRequestTimestamps[0] < cutoff) {
    pacerRequestTimestamps = pacerRequestTimestamps.filter((ts) => ts >= cutoff);
  }
}

export function updatePacerServerRules(
  rateInfo: RateLimitInfo,
  nowMs = Date.now()
): void {
  if (rateInfo.rules.length > 0) {
    pacerObservedRules = rateInfo.rules;
    pacerLastServerStateAtMs = nowMs;
  }
}

export interface PacerWaitDecision {
  waitMs: number;
  reason: 'none' | 'spacing' | 'window' | 'penalty';
  windowSeconds: number | null;
}

/**
 * Pure sliding-window rate-limit pacer evaluation.
 * Enforces:
 * 1. Minimum spacing (`spacingMs`, default 1,700ms) since the previous request.
 * 2. Strict 1-request safety buffer (`safeCap = max(1, maxHits - 1)`) across ALL active rules,
 *    counting both local timestamps within `periodSec * 1000 + 2000`ms AND elapsed-adjusted
 *    server-reported `currentHits`.
 */
export function evaluateSlidingWindowWait(params: {
  nowMs: number;
  requestTimestamps: number[];
  rules: RateLimitRuleState[];
  lastServerStateAtMs: number;
  spacingMs?: number;
}): PacerWaitDecision {
  const {
    nowMs,
    requestTimestamps,
    rules,
    lastServerStateAtMs,
    spacingMs = BASELINE_DELAY_MS,
  } = params;

  const activeRules =
    rules.length > 0 ? rules : DEFAULT_FALLBACK_RATE_RULES;

  let maxWaitMs = 0;
  let reason: PacerWaitDecision['reason'] = 'none';
  let windowSeconds: number | null = null;

  // 1. Minimum spacing between consecutive requests
  if (spacingMs > 0 && requestTimestamps.length > 0) {
    const lastTs = requestTimestamps[requestTimestamps.length - 1];
    const spacingWait = lastTs + spacingMs - nowMs;
    if (spacingWait > maxWaitMs) {
      maxWaitMs = spacingWait;
      reason = 'spacing';
      windowSeconds = null;
    }
  }

  // 2. Sliding-window evaluation across every parsed IP & Account rule
  for (const rule of activeRules) {
    const periodMs = Math.max(1, rule.periodSeconds) * 1000;
    const safeCap = Math.max(1, rule.maxHits - 1);

    // Respect any active server-reported penalty countdown
    if (rule.activePenaltySeconds > 0 && lastServerStateAtMs > 0) {
      const penaltyUntil =
        lastServerStateAtMs + rule.activePenaltySeconds * 1000 + 1000;
      const penaltyWait = penaltyUntil - nowMs;
      if (penaltyWait > maxWaitMs) {
        maxWaitMs = penaltyWait;
        reason = 'penalty';
        windowSeconds = rule.periodSeconds;
      }
    }

    const windowStart = nowMs - (periodMs + WINDOW_PAD_MS);
    const recentInWindow = requestTimestamps.filter((ts) => ts >= windowStart);
    const localHits = recentInWindow.length;

    // Combine server-reported hits (if still inside this rule's window) with local hits made since
    let serverAdjustedHits = 0;
    const serverStateFresh =
      lastServerStateAtMs > 0 &&
      nowMs - lastServerStateAtMs < periodMs + WINDOW_PAD_MS;
    if (serverStateFresh && rule.currentHits > 0) {
      const hitsAfterServerState = recentInWindow.filter(
        (ts) => ts > lastServerStateAtMs
      ).length;
      serverAdjustedHits = rule.currentHits + hitsAfterServerState;
    }

    const effectiveHits = Math.max(localHits, serverAdjustedHits);

    if (effectiveHits >= safeCap) {
      let ruleWaitMs: number;
      if (recentInWindow.length > 0) {
        // Wait until enough oldest requests in this window expire to drop below safeCap
        const excess = Math.max(0, effectiveHits - safeCap);
        const pivotIdx = Math.min(excess, recentInWindow.length - 1);
        const oldestRelevantTs = recentInWindow[pivotIdx];
        ruleWaitMs = oldestRelevantTs + periodMs + WINDOW_EXPIRE_PAD_MS - nowMs;
      } else if (lastServerStateAtMs > 0) {
        ruleWaitMs =
          lastServerStateAtMs + periodMs + WINDOW_PAD_MS - nowMs;
      } else {
        ruleWaitMs = periodMs + WINDOW_PAD_MS;
      }

      if (ruleWaitMs > maxWaitMs) {
        maxWaitMs = ruleWaitMs;
        reason = 'window';
        windowSeconds = rule.periodSeconds;
      }
    }
  }

  return {
    waitMs: Math.max(0, Math.ceil(maxWaitMs)),
    reason,
    windowSeconds,
  };
}

/**
 * Estimates total wall-clock scan seconds including 1.7s baseline pacing and any
 * required 90s sliding-window cooldowns (14 requests per 90s safe cap).
 */
export function estimateScanDurationSeconds(
  pairCount: number,
  maxHitsPerWindow = 15,
  windowSeconds = 90,
  spacingMs = BASELINE_DELAY_MS
): number {
  if (pairCount <= 0) return 0;
  const safeCap = Math.max(1, maxHitsPerWindow - 1);
  const spacingSec = spacingMs / 1000;
  const fullWindows = Math.floor((pairCount - 1) / safeCap);
  const remainder = pairCount - fullWindows * safeCap;
  if (fullWindows === 0) {
    return Math.max(2, Math.round(pairCount * spacingSec));
  }
  const perWindowSpan = Math.max(windowSeconds + 3, safeCap * spacingSec);
  return Math.round(fullWindows * perWindowSpan + remainder * spacingSec);
}

export function formatDurationEstimate(seconds: number): string {
  if (seconds < 60) return `~${Math.max(1, Math.round(seconds))}s`;
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return rem > 0 ? `~${mins}m ${rem}s` : `~${mins}m`;
}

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
 * Normalizes raw offer amounts (`exchangeAmount` paid : `itemAmount` received)
 * into Ange-compatible unit-1 ratios (`1 : X` or `X : 1`, up to 2 decimals).
 */
export function normalizeOfferRatio(
  exchangeAmount: number,
  itemAmount: number
): { give: number; get: number } {
  const norm = normalizeToUnitRatio(exchangeAmount, itemAmount);
  if (!norm.valid) {
    return { give: 1, get: 1 };
  }
  return { give: norm.unitGive, get: norm.unitGet };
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
 * Parses GGG `X-Rate-Limit-Ip*`, `X-Rate-Limit-Account*`, and `Retry-After` headers.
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
    } else if (r.currentHits >= Math.max(1, r.maxHits - 1)) {
      recommendedCooldownSeconds = Math.max(
        recommendedCooldownSeconds,
        r.periodSeconds + 2
      );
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
 * Computes a conservative minimum bulk stock filter for GGG bulk exchange queries
 * so thinner leagues like Standard still return plenty of real listings:
 * - Always `1` for items worth `>= 100 Ex` (Divine, high Omens, Perfect Jeweller's Orb).
 * - Targets ~15% of the user's budget in that item (`floor(budgetEx * 0.15 / refPriceEx)`),
 *   clamped to `[1, 10]` for high/mid-value items (`refPriceEx >= 15`) and `[1, 40]` for cheap stackables (`refPriceEx < 15`).
 */
export function computeDynamicMinStock(item: Item, budgetEx: number): number {
  const safeBudget = Number.isFinite(budgetEx) && budgetEx > 0 ? budgetEx : 300;
  const ref = Number.isFinite(item.refPriceEx) && item.refPriceEx > 0 ? item.refPriceEx : 1;

  if (ref >= 100) {
    return 1;
  }

  const targetUnits = Math.floor((safeBudget * 0.15) / ref);
  if (ref >= 15) {
    return Math.max(1, Math.min(10, targetUnits));
  }
  return Math.max(1, Math.min(40, targetUnits));
}

export function getScopeMaxQueries(scope: TradeScanScope): number {
  switch (scope) {
    case 'FAST_SAFE':
      return 12;
    case 'STANDARD':
      return 24;
    case 'DEEP_ACTIVE':
      return 36;
  }
}

/**
 * Selects high-value liquid pairs to scan, capped strictly to the chosen Scan Scope budget
 * (`Fast Safe`: 12, `Standard`: 24, `Deep / Active`: 36).
 */
export function selectScanPairs(
  snapshot: MarketSnapshot,
  config: BulkTradeScanConfig,
  enabledCategories: Record<ItemCategory, boolean>,
  budgetEx: number
): ScanPairTask[] {
  const maxQueries = getScopeMaxQueries(config.scope);
  const itemMap = new Map<string, Item>();
  for (const item of snapshot.items) {
    itemMap.set(item.id, item);
  }

  // Compute max Ange hourly volume per item & per directed pair from current snapshot
  const itemMaxVol = new Map<string, number>();
  const pairAngeVol = new Map<string, number>();

  for (const edge of snapshot.edges) {
    if (normalizeMarketType(edge.market) !== 'ANGE') continue;
    const prevFrom = itemMaxVol.get(edge.from) ?? 0;
    if (edge.hourlyVolumeEx > prevFrom) itemMaxVol.set(edge.from, edge.hourlyVolumeEx);
    const prevTo = itemMaxVol.get(edge.to) ?? 0;
    if (edge.hourlyVolumeEx > prevTo) itemMaxVol.set(edge.to, edge.hourlyVolumeEx);

    const pKey = `${edge.from}->${edge.to}`;
    const prevPair = pairAngeVol.get(pKey) ?? 0;
    if (edge.hourlyVolumeEx > prevPair) pairAngeVol.set(pKey, edge.hourlyVolumeEx);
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
      if (config.scope === 'DEEP_ACTIVE' && !enabledCategories[item.category]) {
        return false;
      }
      return item.refPriceEx > 0;
    })
    .sort((a, b) => {
      const volDiff = (itemMaxVol.get(b.id) ?? 0) - (itemMaxVol.get(a.id) ?? 0);
      if (volDiff !== 0) return volDiff;
      return b.refPriceEx - a.refPriceEx;
    });

  const tasks: ScanPairTask[] = [];
  const seenPairs = new Set<string>();

  const addDirectedTask = (fromItem: Item, toItem: Item) => {
    if (tasks.length >= maxQueries) return;
    if (fromItem.id === toItem.id) return;
    const key = `${fromItem.id}->${toItem.id}`;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);

    const haveTag = resolvePoe2TradeTag(fromItem);
    const wantTag = resolvePoe2TradeTag(toItem);
    if (!haveTag || !wantTag || haveTag === wantTag) return;

    const angeVol =
      pairAngeVol.get(key) ??
      pairAngeVol.get(`${toItem.id}->${fromItem.id}`) ??
      itemMaxVol.get(toItem.id);

    tasks.push({
      fromItem,
      toItem,
      haveTag,
      wantTag,
      minStock: computeDynamicMinStock(toItem, budgetEx),
      angeHourlyVolumeEx: angeVol,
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

  // Add top liquid targets against selected hubs up to maxQueries cap
  for (const target of candidates) {
    if (tasks.length >= maxQueries) break;
    for (const hub of hubItems) {
      if (tasks.length >= maxQueries) break;
      // Avoid scanning super-cheap items against Divine when 1 Div buys > 250 units
      if (hub.id === 'divine' && target.refPriceEx < hub.refPriceEx / 250 && target.id !== 'chaos') {
        continue;
      }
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
  angeHourlyVolumeEx?: number;
  /** @deprecated legacy alias for angeHourlyVolumeEx */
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
    angeHourlyVolumeEx,
    alvaHourlyVolumeEx,
    updatedAt = new Date().toISOString(),
  } = params;
  const effectiveAngeVol = angeHourlyVolumeEx ?? alvaHourlyVolumeEx;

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
    effectiveAngeVol !== undefined &&
    Number.isFinite(effectiveAngeVol) &&
    effectiveAngeVol > 0
  ) {
    conservativeVolEx = Math.min(
      conservativeVolEx,
      Math.max(50, Math.round(effectiveAngeVol))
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
    ratioText: `${formatUnitValue(give)}:${formatUnitValue(get)}`,
  };
}

/**
 * Merges live scanned `TRADE` edges alongside a snapshot's existing edges without mutating inputs.
 * Preserves all `ANGE` edges and replaces any older `TRADE` edges for the same `from -> to` pair.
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
    const norm = normalizeToUnitRatio(edge.instantGive, edge.instantGet);
    const normalizedEdge =
      norm.valid &&
      (edge.instantGive !== norm.unitGive || edge.instantGet !== norm.unitGet)
        ? { ...edge, instantGive: norm.unitGive, instantGet: norm.unitGet }
        : edge;
    incomingByPair.set(`${edge.from}->${edge.to}`, normalizedEdge);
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
 * Orchestrates a strictly sliding-window rate-limit-safe Bulk Trade scan over the
 * Tampermonkey bridge, persisting timestamps across consecutive scans so HTTP 429s
 * never occur on GGG's `15/90s` IP/Account windows.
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
    currentPairLabel: 'Checking GGG static trade tags…',
    cooldownSeconds: 0,
    cooldownWindowSeconds: null,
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

  const waitForPacerSlot = async (): Promise<boolean> => {
    while (!signal.aborted) {
      const decision = evaluateSlidingWindowWait({
        nowMs: Date.now(),
        requestTimestamps: pacerRequestTimestamps,
        rules: pacerObservedRules,
        lastServerStateAtMs: pacerLastServerStateAtMs,
        spacingMs: baselineDelayMs,
      });

      if (decision.waitMs <= 0) {
        if (progress.cooldownSeconds > 0 || progress.cooldownWindowSeconds !== null) {
          progress.cooldownSeconds = 0;
          progress.cooldownWindowSeconds = null;
          emit();
        }
        return true;
      }

      if (decision.reason === 'spacing' && decision.waitMs <= baselineDelayMs + 250) {
        const ok = await sleepAbortable(decision.waitMs, signal);
        if (!ok) return false;
        continue;
      }

      // Live 1-second countdown for sliding-window / penalty waits
      const totalSecs = Math.max(1, Math.ceil(decision.waitMs / 1000));
      progress.cooldownWindowSeconds = decision.windowSeconds ?? 90;
      for (let sec = totalSecs; sec > 0; sec--) {
        if (signal.aborted) return false;
        progress.cooldownSeconds = sec;
        emit();
        const ok = await sleepAbortable(1000, signal);
        if (!ok) return false;
      }
      progress.cooldownSeconds = 0;
      progress.cooldownWindowSeconds = null;
      emit();
    }
    return false;
  };

  emit();

  // Step 1: Ensure GGG static tag map is synced (24h cached in IndexedDB; pace if uncached!)
  if (!skipStaticSync && !signal.aborted) {
    const cachedTags = await getCachedStaticTags(STATIC_TAGS_TTL_MS);
    const needsNetworkFetch =
      !cachedTags || !cachedTags.tags || Object.keys(cachedTags.tags).length === 0;

    if (needsNetworkFetch) {
      progress.currentPairLabel = 'Syncing official GGG static trade tags…';
      emit();
      const slotReady = await waitForPacerSlot();
      if (!slotReady) {
        progress.running = false;
        progress.currentPairLabel = '';
        progress.stopTone = 'warning';
        progress.stopReason = 'Scan aborted before querying pairs.';
        emit();
        return { edges: [], scannedAt: new Date().toISOString(), progress };
      }
      recordPacerRequest(Date.now());
    }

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
    emit();

    // Enforce spacing + sliding-window safety buffer BEFORE sending request
    const slotReady = await waitForPacerSlot();
    if (!slotReady || signal.aborted) {
      progress.stopTone = 'warning';
      progress.stopReason = `Scan aborted — kept ${collectedEdges.length} TRADE edge${
        collectedEdges.length === 1 ? '' : 's'
      } collected so far.`;
      break;
    }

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

    recordPacerRequest(Date.now());
    const res = await queryFn(league, payload);
    const rateInfo = parseRateLimitHeaders(res.responseHeaders);
    updatePacerServerRules(rateInfo, Date.now());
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
        minBulkStock: task.minStock,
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
          : 'Wait 90–120s before scanning again.';
      progress.logs.unshift({
        id: `${i}_${task.haveTag}_${task.wantTag}`,
        pairLabel,
        haveTag: task.haveTag,
        wantTag: task.wantTag,
        status: 'error',
        httpStatus: 429,
        offersFound: 0,
        minBulkStock: task.minStock,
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
        minBulkStock: task.minStock,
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
        angeHourlyVolumeEx: task.angeHourlyVolumeEx,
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
          minBulkStock: task.minStock,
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
          minBulkStock: task.minStock,
          reason: parsed.skipReason ?? 'Skipped',
        });
      }
      emit();
    }
  }

  progress.running = false;
  progress.cooldownSeconds = 0;
  progress.cooldownWindowSeconds = null;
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
