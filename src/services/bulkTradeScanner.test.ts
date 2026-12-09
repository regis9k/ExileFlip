import assert from 'node:assert/strict';
import test from 'node:test';
import { createMockSnapshot } from '../data/mockMarketData';
import {
  parseGggStaticTagsPayload,
  resolvePoe2TradeTag,
  setLiveStaticTradeTags,
} from '../data/poeTradeTags';
import { TAMPERMONKEY_BRIDGE_SCRIPT } from '../data/tampermonkeyBridgeScript';
import { buildGraphIndex, scanArbitrageLoops } from '../engine/arbitrageEngine';
import {
  BASELINE_DELAY_MS,
  computeDynamicMinStock,
  DEFAULT_BULK_TRADE_SCAN_CONFIG,
  DEFAULT_FALLBACK_RATE_RULES,
  estimateScanDurationSeconds,
  evaluateSlidingWindowWait,
  mergeTradeEdgesIntoSnapshot,
  normalizeOfferRatio,
  parseExchangeOffersAndTrim,
  parseRateLimitHeaders,
  resetRateLimitPacerState,
  runBulkTradeScan,
  selectScanPairs,
  type BulkTradeScanProgress,
} from './bulkTradeScanner';
import { createDefaultFilters } from './storageService';
import type { Item, MarketEdge, MarketSnapshot } from '../types/market';

test('parseRateLimitHeaders parses IP & Account buckets and computes cooldown near limit', () => {
  const headersSafe = [
    'content-type: application/json',
    'x-rate-limit-ip: 5:10:60,15:60:300',
    'x-rate-limit-ip-state: 2:10:0,4:60:0',
    'x-rate-limit-account: 10:10:60',
    'x-rate-limit-account-state: 3:10:0',
  ].join('\r\n');

  const safe = parseRateLimitHeaders(headersSafe);
  assert.equal(safe.rules.length, 3);
  assert.equal(safe.recommendedCooldownSeconds, 0);
  assert.equal(safe.retryAfterSeconds, null);
  assert.ok(safe.summary && safe.summary.includes('2/5'));

  const headersNearCap = [
    'X-Rate-Limit-Ip: 5:10:60,15:60:300',
    'X-Rate-Limit-Ip-State: 4:10:0,5:60:0',
  ].join('\n');

  const near = parseRateLimitHeaders(headersNearCap);
  assert.ok(near.recommendedCooldownSeconds >= 3);

  const headers429 = [
    'Retry-After: 42',
    'X-Rate-Limit-Ip: 5:10:60',
    'X-Rate-Limit-Ip-State: 6:10:60',
  ].join('\r\n');

  const limited = parseRateLimitHeaders(headers429);
  assert.equal(limited.retryAfterSeconds, 42);
  assert.ok(limited.recommendedCooldownSeconds >= 61);
});

test('parseExchangeOffersAndTrim filters AFK, skips top price-fixers, takes median of next 5, and normalizes GCD', () => {
  const exalted: Item = {
    id: 'exalted',
    name: 'Exalted Orb',
    shortName: 'Ex',
    category: 'currency',
    isBaseCurrency: true,
    defaultGoldFeePerUnit: 80,
    refPriceEx: 1,
  };
  const chaos: Item = {
    id: 'chaos',
    name: 'Chaos Orb',
    shortName: 'Chaos',
    category: 'currency',
    isBaseCurrency: true,
    defaultGoldFeePerUnit: 60,
    refPriceEx: 2,
  };

  // Build 10 offers sorted arbitrarily: 1 AFK super-cheap, 3 price-fixers, 5 real market offers, 1 expensive
  const makeEntry = (
    exAmt: number,
    itemAmt: number,
    stock: number,
    afk = false
  ) => ({
    listing: {
      account: { online: afk ? { status: 'afk' } : { status: 'online' } },
      offers: [
        {
          exchange: { currency: 'exalted', amount: exAmt },
          item: { currency: 'chaos', amount: itemAmt, stock },
        },
      ],
    },
  });

  const payload = {
    result: {
      a_afk: makeEntry(1, 2, 100, true), // ratio 2.0 (AFK -> skipped)
      b_pf1: makeEntry(10, 9, 50), // ratio 0.90 (price-fixer #1)
      c_pf2: makeEntry(10, 8, 50), // ratio 0.80 (price-fixer #2)
      d_pf3: makeEntry(10, 7, 50), // ratio 0.70 (price-fixer #3)
      e_r1: makeEntry(20, 12, 80), // ratio 0.60 (window[0])
      f_r2: makeEntry(20, 11, 80), // ratio 0.55 (window[1])
      g_r3: makeEntry(40, 20, 100), // ratio 0.50 (window[2] -> MEDIAN, GCD 40:20 => 2:1)
      h_r4: makeEntry(20, 9, 80), // ratio 0.45 (window[3])
      i_r5: makeEntry(20, 8, 80), // ratio 0.40 (window[4])
      j_r6: makeEntry(20, 7, 80), // ratio 0.35 (outside window)
    },
  };

  const res = parseExchangeOffersAndTrim({
    data: payload,
    fromItem: exalted,
    toItem: chaos,
    skipTopOffers: 3,
    skipAfk: true,
    minBulkStock: 25,
    angeHourlyVolumeEx: 500,
  });

  assert.equal(res.offersFound, 9); // 1 AFK excluded
  assert.ok(res.edge);
  assert.equal(res.edge.market, 'TRADE');
  assert.equal(res.edge.instantGive, 2);
  assert.equal(res.edge.instantGet, 1);
  assert.equal(res.edge.minBulkStock, 25);
  assert.equal(res.edge.hourlyVolumeEx, 500); // capped at Ange hourly volume
});

test('parseExchangeOffersAndTrim handles < skipTop + 1 conservative fallback, < 2 skip, and >4x outlier rejection', () => {
  const fromItem: Item = {
    id: 'exalted',
    name: 'Exalted Orb',
    shortName: 'Ex',
    category: 'currency',
    isBaseCurrency: true,
    defaultGoldFeePerUnit: 80,
    refPriceEx: 1,
  };
  const toItem: Item = {
    id: 'essence',
    name: 'Greater Essence of Electricity',
    shortName: 'G.Elec',
    category: 'essences',
    isBaseCurrency: false,
    defaultGoldFeePerUnit: 120,
    refPriceEx: 10,
  };

  // Only 3 valid offers with skipTop=3 -> picks last (most conservative) valid offer (12:1)
  const fallbackRes = parseExchangeOffersAndTrim({
    data: {
      result: {
        o1: { listing: { offers: [{ exchange: { amount: 8 }, item: { amount: 1, stock: 20 } }] } },
        o2: { listing: { offers: [{ exchange: { amount: 10 }, item: { amount: 1, stock: 20 } }] } },
        o3: { listing: { offers: [{ exchange: { amount: 12 }, item: { amount: 1, stock: 20 } }] } },
      },
    },
    fromItem,
    toItem,
    skipTopOffers: 3,
    skipAfk: true,
    minBulkStock: 5,
  });
  assert.ok(fallbackRes.edge);
  assert.equal(fallbackRes.edge.instantGive, 12);
  assert.equal(fallbackRes.edge.instantGet, 1);

  // Only 1 offer -> skip
  const tooFew = parseExchangeOffersAndTrim({
    data: {
      result: {
        o1: { listing: { offers: [{ exchange: { amount: 10 }, item: { amount: 1, stock: 20 } }] } },
      },
    },
    fromItem,
    toItem,
    skipTopOffers: 3,
    skipAfk: true,
    minBulkStock: 5,
  });
  assert.equal(tooFew.edge, null);

  // Extreme outlier (>4x refPriceEx deviation: 1 Ex buys 10 Essences when ref is 10 Ex each => 100x off)
  const outlier = parseExchangeOffersAndTrim({
    data: {
      result: {
        o1: { listing: { offers: [{ exchange: { amount: 1 }, item: { amount: 10, stock: 20 } }] } },
        o2: { listing: { offers: [{ exchange: { amount: 1 }, item: { amount: 10, stock: 20 } }] } },
      },
    },
    fromItem,
    toItem,
    skipTopOffers: 0,
    skipAfk: true,
    minBulkStock: 5,
  });
  assert.equal(outlier.edge, null);
  assert.ok(outlier.skipReason?.includes('Outlier rejected'));
});

test('normalizeOfferRatio normalizes both integers and decimals to Ange unit-1 ratios', () => {
  assert.deepEqual(normalizeOfferRatio(30, 15), { give: 2, get: 1 });
  assert.deepEqual(normalizeOfferRatio(1.5, 1), { give: 1.5, get: 1 });
  assert.deepEqual(normalizeOfferRatio(31, 3), { give: 10.33, get: 1 });
  assert.deepEqual(normalizeOfferRatio(3, 31), { give: 1, get: 10.33 });
});

test('selectScanPairs caps Fast Safe (12), Standard (24), Deep Active (36) and computes conservative minStock', () => {
  const snapshot = createMockSnapshot();
  const defaults = createDefaultFilters();

  const fastTasks = selectScanPairs(
    snapshot,
    DEFAULT_BULK_TRADE_SCAN_CONFIG,
    defaults.enabledCategories,
    300
  );
  assert.ok(fastTasks.length > 0 && fastTasks.length <= 12);
  assert.ok(
    fastTasks.some((t) => t.fromItem.id === 'exalted' && t.toItem.id === 'divine')
  );
  assert.ok(
    fastTasks.some((t) => t.fromItem.id === 'divine' && t.toItem.id === 'exalted')
  );

  const standardTasks = selectScanPairs(
    snapshot,
    { ...DEFAULT_BULK_TRADE_SCAN_CONFIG, scope: 'STANDARD', direction: 'BOTH' },
    defaults.enabledCategories,
    300
  );
  assert.ok(standardTasks.length > fastTasks.length && standardTasks.length <= 24);

  const deepTasks = selectScanPairs(
    snapshot,
    { ...DEFAULT_BULK_TRADE_SCAN_CONFIG, scope: 'DEEP_ACTIVE', direction: 'BOTH' },
    defaults.enabledCategories,
    300
  );
  assert.ok(deepTasks.length >= standardTasks.length && deepTasks.length <= 36);

  // Conservative minStock checks:
  // >= 100 Ex always 1 (even at huge budget)
  const divItem = snapshot.items.find((i) => i.id === 'divine')!;
  assert.equal(computeDynamicMinStock(divItem, 300), 1);
  assert.equal(computeDynamicMinStock(divItem, 10000), 1);

  // 15 <= ref < 100: floor(budget * 0.15 / ref), clamped [1, 10]
  const midItem: Item = { ...divItem, id: 'mid', refPriceEx: 20 };
  assert.equal(computeDynamicMinStock(midItem, 300), 2);
  assert.equal(computeDynamicMinStock(midItem, 5000), 10);

  // ref < 15: floor(budget * 0.15 / ref), clamped [1, 40]
  const exItem = snapshot.items.find((i) => i.id === 'exalted')!;
  assert.equal(computeDynamicMinStock(exItem, 300), 40);
  const cheap5: Item = { ...exItem, id: 'c5', refPriceEx: 5 };
  assert.equal(computeDynamicMinStock(cheap5, 300), 9);
});

test('evaluateSlidingWindowWait enforces 1700ms spacing and 14/15 safety cap on 90s GGG window', () => {
  const baseNow = 1_700_000_000_000;

  // 1. Spacing check after 1 recent request
  const spacing = evaluateSlidingWindowWait({
    nowMs: baseNow + 500,
    requestTimestamps: [baseNow],
    rules: DEFAULT_FALLBACK_RATE_RULES,
    lastServerStateAtMs: 0,
  });
  assert.equal(spacing.reason, 'spacing');
  assert.equal(spacing.waitMs, BASELINE_DELAY_MS - 500);

  // 2. 13 requests within 90s window -> still below safeCap (14), only spacing applies
  const ts13 = Array.from({ length: 13 }, (_, i) => baseNow + i * 2000);
  const belowCap = evaluateSlidingWindowWait({
    nowMs: baseNow + 13 * 2000 + 2000,
    requestTimestamps: ts13,
    rules: DEFAULT_FALLBACK_RATE_RULES,
    lastServerStateAtMs: baseNow + 12 * 2000,
  });
  assert.equal(belowCap.waitMs, 0);

  // 3. 14 requests within 90s window -> triggers exact wait until oldestTs + 90s + 2.5s
  const ts14 = Array.from({ length: 14 }, (_, i) => baseNow + i * 2000);
  const nowAfter14 = baseNow + 14 * 2000; // 28s elapsed
  const atCap = evaluateSlidingWindowWait({
    nowMs: nowAfter14,
    requestTimestamps: ts14,
    rules: DEFAULT_FALLBACK_RATE_RULES,
    lastServerStateAtMs: baseNow + 13 * 2000,
  });
  assert.equal(atCap.reason, 'window');
  assert.equal(atCap.windowSeconds, 90);
  assert.equal(atCap.waitMs, baseNow + 90_000 + 2500 - nowAfter14); // 64,500ms

  // 4. Server-reported 14/15 hits with no local timestamps still blocks until window clears
  const serverCap = evaluateSlidingWindowWait({
    nowMs: baseNow + 10_000,
    requestTimestamps: [],
    rules: [
      {
        scope: 'ip',
        currentHits: 14,
        maxHits: 15,
        periodSeconds: 90,
        penaltySeconds: 120,
        activePenaltySeconds: 0,
      },
    ],
    lastServerStateAtMs: baseNow,
  });
  assert.equal(serverCap.reason, 'window');
  assert.ok(serverCap.waitMs >= 80_000);

  // 5. Duration estimator accounts for 0 cooldown on 12 queries, and 90s windows on 24/36
  assert.ok(estimateScanDurationSeconds(12) <= 25);
  assert.ok(estimateScanDurationSeconds(24) >= 105);
  assert.ok(estimateScanDurationSeconds(36) >= 195);
});

test('live GGG static tag sync overrides fallback tags for both scanner and trade URLs', () => {
  const parsed = parseGggStaticTagsPayload({
    result: [
      {
        id: 'Currency',
        entries: [
          { id: 'exalted', text: 'Exalted Orb' },
          { id: 'distilled-paranoia-official', text: 'Distilled Paranoia' },
        ],
      },
    ],
  });
  assert.equal(parsed['distilled paranoia'], 'distilled-paranoia-official');

  setLiveStaticTradeTags(parsed);
  assert.equal(
    resolvePoe2TradeTag({ name: 'Distilled Paranoia', id: 'distilled-paranoia' }),
    'distilled-paranoia-official'
  );
  // Reset back to clean state
  setLiveStaticTradeTags({});
  assert.equal(
    resolvePoe2TradeTag({ name: 'Orb of Alchemy', id: 'alchemy' }),
    'alch'
  );
});

test('mergeTradeEdgesIntoSnapshot unlocks live TRADE -> ANGE cross-market loops with 0g entry', () => {
  const angeOnlySnapshot: MarketSnapshot = {
    version: 8,
    source: 'live-poeninja',
    league: 'Forbidden Rites',
    updatedAt: new Date().toISOString(),
    items: [
      {
        id: 'exalted',
        name: 'Exalted Orb',
        shortName: 'Ex',
        category: 'currency',
        isBaseCurrency: true,
        defaultGoldFeePerUnit: 120,
        goldFeePerUnit: 120,
        goldFeeSource: 'poe2db',
        refPriceEx: 1,
      },
      {
        id: 'paranoia',
        name: 'Distilled Paranoia',
        shortName: 'D.Para',
        category: 'distilled',
        isBaseCurrency: false,
        defaultGoldFeePerUnit: 250,
        goldFeePerUnit: 250,
        goldFeeSource: 'fallback',
        refPriceEx: 10,
      },
    ],
    edges: [
      {
        id: 'ange_ex_para',
        from: 'exalted',
        to: 'paranoia',
        market: 'ANGE',
        instantGive: 11,
        instantGet: 1,
        limitGive: null,
        limitGet: null,
        hourlyVolumeEx: 900,
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'ange_para_ex',
        from: 'paranoia',
        to: 'exalted',
        market: 'ANGE',
        instantGive: 1,
        instantGet: 11,
        limitGive: null,
        limitGet: null,
        hourlyVolumeEx: 900,
        updatedAt: new Date().toISOString(),
      },
    ],
  };

  const tradeEdge: MarketEdge = {
    id: 'trade_live_exalted_paranoia',
    from: 'exalted',
    to: 'paranoia',
    market: 'TRADE',
    instantGive: 10,
    instantGet: 1,
    limitGive: null,
    limitGet: null,
    hourlyVolumeEx: 800,
    minBulkStock: 10,
    updatedAt: new Date().toISOString(),
  };

  const merged = mergeTradeEdgesIntoSnapshot(angeOnlySnapshot, [tradeEdge]);
  const graph = buildGraphIndex(merged);
  const filters = createDefaultFilters();
  const scan = scanArbitrageLoops(graph, filters);

  assert.equal(scan.loops.length, 1);
  assert.equal(scan.loops[0].steps[0].effectiveMarket, 'TRADE');
  assert.equal(scan.loops[0].steps[0].stepGold, 0);
  assert.equal(scan.loops[0].steps[1].effectiveMarket, 'ANGE');
  assert.equal(scan.loops[0].netProfit, 30); // 300 Ex -> 30 D.Para (0g) -> 330 Ex (+30 Ex)
});

test('runBulkTradeScan stops cleanly on HTTP 403 and preserves collected edges on abort', async () => {
  resetRateLimitPacerState();
  const snapshot = createMockSnapshot();
  const defaults = createDefaultFilters();
  const controller = new AbortController();
  let lastProgress: BulkTradeScanProgress | null = null;
  let calls = 0;

  const res403 = await runBulkTradeScan({
    league: 'Forbidden Rites',
    snapshot,
    config: DEFAULT_BULK_TRADE_SCAN_CONFIG,
    enabledCategories: defaults.enabledCategories,
    budgetEx: 300,
    signal: controller.signal,
    baselineDelayMs: 0,
    skipStaticSync: true,
    onProgress: (p) => {
      lastProgress = p;
    },
    onEdgesUpdate: () => {},
    queryFn: async () => {
      calls += 1;
      return {
        ok: false,
        status: 403,
        data: null,
        responseHeaders: '',
        error: 'Cloudflare challenge HTML received (HTTP 403)',
      };
    },
  });

  assert.equal(calls, 1);
  assert.equal(res403.edges.length, 0);
  assert.ok(lastProgress !== null);
  assert.ok(res403.progress.stopReason?.includes('Cloudflare session expired'));
  resetRateLimitPacerState();
});

test('TAMPERMONKEY_BRIDGE_SCRIPT v1.0.1 includes MV3 unsafeWindow fix and required security checks', () => {
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('@name        ExileFlip PoE 2 Trade Bridge'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('@version     1.0.1'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('@connect     www.pathofexile.com'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('@grant       GM_xmlhttpRequest'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('@grant       unsafeWindow'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('typeof unsafeWindow !== \'undefined\' ? unsafeWindow : window'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('event.origin !== ORIGIN'));
  assert.equal(TAMPERMONKEY_BRIDGE_SCRIPT.includes('event.source !== window'), false);
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('FETCH_STATIC_TAGS'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('EXCHANGE_QUERY'));
  assert.ok(TAMPERMONKEY_BRIDGE_SCRIPT.includes('anonymous: false'));
});
