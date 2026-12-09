import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  POENINJA_CATEGORIES,
  buildLiveGraph,
  capSamplePayloads,
  decimalToRatio,
  inferCategory,
  mergeUpstreamRecords,
  normalizeItemImageUrl,
  normalizeToUnitRatio as apiNormalizeToUnitRatio,
  orientRateWithSanityCheck,
  parsePoe2dbGoldFeesHtml,
  parsePoeNinjaCategory,
  parsePoeNinjaDetailsPairs,
  parsePoeNinjaIndexStateLeagues,
  parsePoeTrade2Leagues,
  selectTopLiquidForDetails,
  type ParsedUpstreamRecord,
} from '../../api/prices';
import {
  buildTradeExchangePayload,
  parseStaticTradeTags,
  resolveExchangeTag,
  summarizeTopOffers,
} from '../../api/trade-link';
import { resolvePoe2TradeTag } from '../data/poeTradeTags';
import { normalizeToUnitRatio as frontendNormalizeToUnitRatio } from '../utils/ratioFormat';
import {
  PREVIEW_FALLBACK_REASON,
  classifyPricesApiFailure,
} from './marketService';
import { buildDirectTradeUrl } from './tradeLinkService';

test('POENINJA_CATEGORIES contains only the 9 confirmed working slugs', () => {
  const slugs = POENINJA_CATEGORIES.map((c) => c.upstream);
  assert.deepEqual(slugs, [
    'Currency',
    'Expedition',
    'Fragments',
    'Breach',
    'Delirium',
    'SoulCores',
    'Essences',
    'Ritual',
    'Runes',
  ]);
  for (const dead of ['Talismans', 'Catalysts', 'Omens', 'Ultimatum']) {
    assert.equal(slugs.includes(dead), false);
  }
});

test('decimalToRatio handles high ratios (1 Div ≈ 365 Ex), fractions, and returns null on invalid rates', () => {
  // Real PoE 2 live rate: 1 Ex -> 0.002737 Div (1 Div ≈ 365.36 Ex)
  const exToDiv = decimalToRatio(0.002737);
  assert.ok(exToDiv);
  assert.deepEqual(exToDiv, { give: 365, get: 1 });
  assert.ok(Math.abs(exToDiv.get / exToDiv.give / 0.002737 - 1) <= 0.005);

  const divToEx = decimalToRatio(365.36);
  assert.ok(divToEx);
  assert.deepEqual(divToEx, { give: 1, get: 365 });

  // Clean fractional precision (2.36 -> 11 : 26, 0.15% error)
  const frac = decimalToRatio(2.36);
  assert.ok(frac);
  assert.deepEqual(frac, { give: 11, get: 26 });

  const cases = [
    18,
    18.5,
    2.36,
    1 / 15,
    0.6,
    153.02,
    1 / 148.5,
    0.002737,
    365.36,
    1 / 32000,
    32000,
    1,
  ];
  for (const rate of cases) {
    const ratio = decimalToRatio(rate, 2000);
    assert.ok(ratio !== null, `Expected non-null ratio for ${rate}`);
    assert.ok(
      Number.isInteger(ratio.give) && ratio.give >= 1,
      `Invalid give for ${rate}: ${ratio.give}`
    );
    assert.ok(
      Number.isInteger(ratio.get) && ratio.get >= 1,
      `Invalid get for ${rate}: ${ratio.get}`
    );
    const approx = ratio.get / ratio.give;
    const relErr = Math.abs(approx / rate - 1);
    assert.ok(
      relErr <= 0.02,
      `Error too large for ${rate}: ${ratio.get}/${ratio.give} (${relErr})`
    );
  }

  assert.deepEqual(decimalToRatio(1 / 15), { give: 15, get: 1 });
  assert.deepEqual(decimalToRatio(0.6), { give: 5, get: 3 });
  assert.deepEqual(decimalToRatio(18.5), { give: 2, get: 37 });

  assert.equal(decimalToRatio(0), null);
  assert.equal(decimalToRatio(-4), null);
  assert.equal(decimalToRatio(Number.NaN), null);
  assert.equal(decimalToRatio(Number.POSITIVE_INFINITY), null);
});

test('parsePoeNinjaCategory scales divine-primary values and converts 24h volume to hourly Ex/h', () => {
  const payload = {
    core: {
      primary: 'divine',
      rates: { exalted: 358.6, chaos: 10.45 },
      items: [
        { id: 'divine', name: 'Divine Orb', detailsId: 'divine-orb' },
        { id: 'exalted', name: 'Exalted Orb', detailsId: 'exalted-orb' },
      ],
    },
    items: [
      { id: 'chaos', name: 'Chaos Orb', detailsId: 'chaos-orb' },
      { id: 'alch', name: 'Orb of Alchemy', detailsId: 'orb-of-alchemy' },
    ],
    lines: [
      {
        id: 'exalted',
        primaryValue: 1 / 358.6,
        volumePrimaryValue: 240, // 24h volume in Divine -> 10 Div/h = 3586 Ex/h
      },
      {
        id: 'chaos',
        primaryValue: 0.1,
        volumePrimaryValue: 120, // 24h -> 5 Div/h = 1793 Ex/h
      },
      {
        id: 'alch',
        primaryValue: 0.01,
        volumePrimaryValue: 24, // 24h -> 1 Div/h = 359 Ex/h
      },
    ],
  };

  const parsed = parsePoeNinjaCategory(payload, 'currency', 'Currency');
  const byId = new Map(parsed.map((r) => [r.id, r]));

  const ex = byId.get('exalted');
  const div = byId.get('divine');
  const chaos = byId.get('chaos');
  const alch = byId.get('alchemy');

  assert.ok(ex && div && chaos && alch);
  assert.equal(ex.refPriceEx, 1);
  assert.equal(ex.detailsId, 'exalted-orb');
  assert.equal(ex.poeNinjaId, 'exalted');
  assert.equal(ex.overviewType, 'Currency');
  assert.equal(ex.hourlyVolumeEx, Math.round((240 * 358.6) / 24));

  assert.equal(div.refPriceEx, 358.6);
  assert.equal(div.detailsId, 'divine-orb');

  assert.ok(Math.abs(chaos.refPriceEx - 35.86) < 0.01);
  assert.equal(chaos.hourlyVolumeEx, Math.round((120 * 358.6) / 24));
  assert.equal(alch.hourlyVolumeEx, Math.round((24 * 358.6) / 24));
});

test('orientRateWithSanityCheck flips inverted rates and discards >3.5x outliers', () => {
  const direct = orientRateWithSanityCheck(355, 358.6);
  assert.equal(direct, 355);

  const flipped = orientRateWithSanityCheck(1 / 360, 358.6);
  assert.ok(flipped !== null && Math.abs(flipped - 360) < 1e-6);

  // > 3.5x off must be rejected
  assert.equal(orientRateWithSanityCheck(1300, 358.6), null);
  assert.equal(orientRateWithSanityCheck(95, 358.6), null);
  assert.equal(orientRateWithSanityCheck(0, 358.6), null);
});

test('selectTopLiquidForDetails guarantees anchors, category diversity, and defaults to 45 items', () => {
  const records: ParsedUpstreamRecord[] = [
    {
      id: 'exalted',
      name: 'Exalted Orb',
      detailsId: 'exalted-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 1,
      hourlyVolumeEx: 500,
    },
    {
      id: 'chaos',
      name: 'Chaos Orb',
      detailsId: 'chaos-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 35,
      hourlyVolumeEx: 400,
    },
    {
      id: 'alchemy',
      name: 'Orb of Alchemy',
      detailsId: 'orb-of-alchemy',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 3,
      hourlyVolumeEx: 100,
    },
    {
      id: 'vaal',
      name: 'Vaal Orb',
      detailsId: 'vaal-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 5,
      hourlyVolumeEx: 90,
    },
    {
      id: 'omen_whittling',
      name: 'Omen of Whittling',
      detailsId: 'omen-of-whittling',
      overviewType: 'Ritual',
      category: 'omens',
      refPriceEx: 400,
      hourlyVolumeEx: 200,
    },
    ...Array.from({ length: 55 }, (_, i) => ({
      id: `essence_${i}`,
      name: `Essence ${i}`,
      detailsId: `essence-${i}`,
      overviewType: 'Essences',
      category: 'essences' as const,
      refPriceEx: 10 + i,
      hourlyVolumeEx: 10000 - i * 100,
    })),
  ];

  const selected = selectTopLiquidForDetails(records);
  assert.equal(selected.length, 45);
  const selectedDetailsIds = new Set(selected.map((s) => s.detailsId));
  assert.ok(selectedDetailsIds.has('exalted-orb'));
  assert.ok(selectedDetailsIds.has('chaos-orb'));
  assert.ok(selectedDetailsIds.has('orb-of-alchemy'));
  assert.ok(selectedDetailsIds.has('vaal-orb'));
  assert.ok(selectedDetailsIds.has('omen-of-whittling'));
});

test('parsePoeNinjaDetailsPairs skips >72h stale pairs, tracks outliers, scales 24h volume / 24, and overrides overview fallbacks', () => {
  const nowMs = Date.parse('2026-12-07T14:00:00.000Z');
  const freshTs = '2026-12-07T08:00:00.000Z'; // 6h ago
  const staleTs = '2026-12-03T10:00:00.000Z'; // 100h ago (> 72h)

  const records: ParsedUpstreamRecord[] = [
    {
      id: 'exalted',
      name: 'Exalted Orb',
      poeNinjaId: 'exalted',
      detailsId: 'exalted-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 1,
      hourlyVolumeEx: 5000,
    },
    {
      id: 'divine',
      name: 'Divine Orb',
      poeNinjaId: 'divine',
      detailsId: 'divine-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 365,
      hourlyVolumeEx: 8000,
    },
    {
      id: 'chaos',
      name: 'Chaos Orb',
      poeNinjaId: 'chaos',
      detailsId: 'chaos-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 35,
      hourlyVolumeEx: 4000,
    },
    {
      id: 'breachstone',
      name: 'Breachstone',
      poeNinjaId: 'breachstone',
      detailsId: 'breachstone',
      overviewType: 'Breach',
      category: 'fragments',
      refPriceEx: 70,
      hourlyVolumeEx: 1200,
    },
    {
      id: 'vaal',
      name: 'Vaal Orb',
      poeNinjaId: 'vaal',
      detailsId: 'vaal-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 5,
      hourlyVolumeEx: 900,
    },
  ];

  const merged = mergeUpstreamRecords(records);
  const lookup = new Map<string, string>();
  for (const r of merged.values()) {
    lookup.set(r.id, r.id);
    if (r.poeNinjaId) lookup.set(r.poeNinjaId, r.id);
    if (r.detailsId) lookup.set(r.detailsId, r.id);
  }

  // Details payload for Exalted Orb matching real poe.ninja schema
  const detailsPayload = {
    pairs: [
      {
        id: 'divine',
        rate: 0.002737, // 1 Exalted = 0.002737 Divine (~365.36 Ex/Div)
        volumePrimaryValue: 240, // 24h -> 10 Div/h = 3650 Ex/h
        history: [{ timestamp: freshTs, rate: 0.002737 }],
      },
      {
        id: 'chaos',
        rate: 1 / 34.5, // 1 Ex -> 1/34.5 Chaos
        volumePrimaryValue: 48, // 24h -> 2 Div/h = 730 Ex/h
        history: [{ timestamp: freshTs, rate: 1 / 34.5 }],
      },
      {
        id: 'vaal',
        rate: 0.2,
        volumePrimaryValue: 12,
        history: [{ timestamp: staleTs, rate: 0.2 }], // >72h stale!
      },
      {
        id: 'breachstone',
        rate: 500, // >3.5x outlier!
        volumePrimaryValue: 24,
        history: [{ timestamp: freshTs, rate: 500 }],
      },
    ],
  };

  const parsed = parsePoeNinjaDetailsPairs(
    detailsPayload,
    merged.get('exalted')!,
    merged,
    lookup,
    365,
    nowMs
  );

  assert.equal(parsed.pairs.length, 2);
  assert.equal(parsed.stalePairsSkipped, 1);
  assert.equal(parsed.outlierPairsSkipped, 1);

  const exDiv = parsed.pairs.find((p) => p.toId === 'divine');
  assert.ok(exDiv);
  assert.equal(exDiv.hourlyVolumeEx, Math.round((240 * 365) / 24));

  const graph = buildLiveGraph(
    records,
    '2026-12-07T14:00:00.000Z',
    parsed.pairs
  );
  assert.equal(graph.realPairEdges, 4); // exalted<->divine (2) + exalted<->chaos (2)
  assert.equal(graph.overviewFallbackEdges, 4); // breachstone<->exalted (2) + vaal<->exalted (2)
  assert.equal(graph.synthesizedEdges, 0);

  const exToDivEdge = graph.edges.find(
    (e) => e.from === 'exalted' && e.to === 'divine'
  );
  const divToExEdge = graph.edges.find(
    (e) => e.from === 'divine' && e.to === 'exalted'
  );
  assert.ok(exToDivEdge && divToExEdge);
  // Exact 365 : 1 (NOT clamped at 200 : 1!)
  assert.equal(exToDivEdge.instantGive, 365);
  assert.equal(exToDivEdge.instantGet, 1);
  assert.equal(divToExEdge.instantGive, 1);
  assert.equal(divToExEdge.instantGet, 365);
  assert.equal(exToDivEdge.hourlyVolumeEx, Math.round((240 * 365) / 24));
});

test('category mapping covers Ritual/Breach/Delirium slugs and deduplicates overlapping items', () => {
  assert.equal(inferCategory('Omen of Whittling', 'omens'), 'omens');
  assert.equal(inferCategory('Flesh Catalyst', 'catalysts'), 'catalysts');
  assert.equal(inferCategory('Soul Core of Azcapa', 'runes'), 'runes');
  assert.equal(inferCategory('Distilled Isolation', 'distilled'), 'distilled');
  assert.equal(inferCategory('Audience with the King', 'omens'), 'fragments');
  assert.equal(inferCategory('Breachstone', 'catalysts'), 'fragments');
  assert.equal(inferCategory('Simulacrum', 'distilled'), 'fragments');

  const ritualDup1 = parsePoeNinjaCategory(
    { lines: [{ name: 'Omen of Whittling', primaryValue: 220, volumePrimaryValue: 24 }] },
    'omens',
    'Ritual'
  );
  const omensDup2 = parsePoeNinjaCategory(
    { lines: [{ name: 'Omen of Whittling', primaryValue: 220, volumePrimaryValue: 48 }] },
    'omens',
    'Ritual'
  );

  const graph = buildLiveGraph(
    [...ritualDup1, ...omensDup2],
    '2026-12-07T12:00:00.000Z'
  );
  const matches = graph.items.filter((i) => i.id === 'omen_of_whittling');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].category, 'omens');
});

test('league parsers extract active leagues from poe.ninja index-state and trade2 leagues', () => {
  const ninjaParsed = parsePoeNinjaIndexStateLeagues({
    economyLeagues: [
      { name: 'Forbidden Rites', url: 'forbidden-rites' },
      { name: 'HC Forbidden Rites', url: 'hc-forbidden-rites' },
      { name: '' },
      { name: 'Standard' },
    ],
    oldEconomyLeagues: [],
  });
  assert.deepEqual(ninjaParsed.leagues, [
    'Forbidden Rites',
    'HC Forbidden Rites',
    'Standard',
  ]);
  assert.equal(ninjaParsed.rawLeaguesSample.economyLeagues.length, 4);

  const trade2Parsed = parsePoeTrade2Leagues({
    result: [
      { id: 'Forbidden Rites', text: 'PoE2 - Forbidden Rites' },
      { text: 'PoE2 - Runes of Aldur' },
      { id: 'Standard', text: 'Standard' },
    ],
  });
  assert.deepEqual(trade2Parsed.leagues, [
    'Forbidden Rites',
    'Runes of Aldur',
    'Standard',
  ]);
});

test('capSamplePayloads bounds diagnostic samples to ~2.5 KB safely', () => {
  const hugeSample = {
    detailsProbe: {
      url: 'https://poe.ninja/poe2/api/economy/exchange/current/details?id=divine-orb',
      status: 200 as const,
      topKeys: ['pairs', 'core'],
      sample: {
        pairs: Array.from({ length: 100 }, (_, i) => ({
          id: `pair_${i}`,
          text: 'x'.repeat(50),
        })),
      },
    },
  };
  const capped = capSamplePayloads(hugeSample, 2500);
  assert.ok(JSON.stringify(capped).length <= 2500);
});

test('direct ?q= PoE 2 Bulk Trade URL builder resolves tags cleanly without server call', () => {
  assert.equal(resolvePoe2TradeTag({ name: 'Exalted Orb' }), 'exalted');
  assert.equal(resolvePoe2TradeTag({ name: 'Divine Orb' }), 'divine');
  assert.equal(resolvePoe2TradeTag({ name: 'Orb of Alchemy', id: 'alchemy' }), 'alch');
  assert.equal(resolvePoe2TradeTag({ name: 'Orb of Augmentation', id: 'augment' }), 'aug');
  assert.equal(
    resolvePoe2TradeTag({
      name: 'Greater Essence of Electricity',
      poeNinjaId: 'greater-essence-of-electricity',
    }),
    'greater-essence-of-electricity'
  );
  assert.equal(
    resolvePoe2TradeTag({ name: 'Omen of Whittling' }),
    'omen-of-whittling'
  );

  const built = buildDirectTradeUrl({
    league: 'Forbidden Rites',
    haveItem: { name: 'Exalted Orb', id: 'exalted' },
    wantItem: { name: 'Orb of Alchemy', id: 'alchemy' },
    minStock: 42.9,
  });

  assert.equal(built.haveTag, 'exalted');
  assert.equal(built.wantTag, 'alch');
  assert.equal(built.minStock, 42);
  assert.ok(
    built.url.startsWith(
      'https://www.pathofexile.com/trade2/exchange/Forbidden%20Rites?q='
    )
  );

  const parsedUrl = new URL(built.url);
  const decodedPayload = JSON.parse(parsedUrl.searchParams.get('q') ?? '{}');
  assert.deepEqual(decodedPayload, {
    exchange: {
      status: { option: 'online' },
      have: ['exalted'],
      want: ['alch'],
      minimum: 42,
    },
  });
});

test('trade-link server helpers parse static tags, resolve exchange tags, build payload, and summarize offers', () => {
  const tags = parseStaticTradeTags({
    result: [
      {
        id: 'Currency',
        entries: [
          { id: 'exalted', text: 'Exalted Orb' },
          { id: 'divine', text: 'Divine Orb' },
          { id: 'greater-essence-of-electricity', text: 'Greater Essence of Electricity' },
        ],
      },
    ],
  });

  assert.equal(resolveExchangeTag('Exalted Orb', undefined, tags), 'exalted');
  assert.equal(
    resolveExchangeTag('Greater Essence of Electricity', undefined, tags),
    'greater-essence-of-electricity'
  );
  assert.equal(resolveExchangeTag('Orb of Alchemy', 'alchemy', null), 'alch');

  const payload = buildTradeExchangePayload('exalted', 'divine', 100.8);
  assert.deepEqual(payload, {
    query: {
      status: { option: 'online' },
      have: ['divine'],
      want: ['exalted'],
      minimum: 100,
    },
    sort: { have: 'asc' },
    engine: 'new',
  });

  const offers = summarizeTopOffers({
    offer_1: {
      listing: {
        account: { name: 'ExileTrader1' },
        offers: [
          {
            exchange: { currency: 'divine', amount: 1 },
            item: { currency: 'exalted', amount: 360, stock: 1200 },
          },
        ],
      },
    },
  });

  assert.equal(offers.length, 1);
  assert.equal(offers[0].priceCurrency, 'divine');
  assert.equal(offers[0].stock, 1200);
});

test('normalizeItemImageUrl and poe.ninja parser capture and normalize relative /gen/image/ icon paths', () => {
  assert.equal(
    normalizeItemImageUrl('/gen/image/WzI1LDE0LHsiZiI6IiJ9XQ/exalted.png'),
    'https://web.poecdn.com/gen/image/WzI1LDE0LHsiZiI6IiJ9XQ/exalted.png'
  );
  assert.equal(
    normalizeItemImageUrl('https://web.poecdn.com/image/divine.png'),
    'https://web.poecdn.com/image/divine.png'
  );
  assert.equal(
    normalizeItemImageUrl('//web.poecdn.com/image/chaos.png'),
    'https://web.poecdn.com/image/chaos.png'
  );
  assert.equal(normalizeItemImageUrl(''), undefined);
  assert.equal(normalizeItemImageUrl('javascript:alert(1)'), undefined);

  const payload = {
    core: {
      primary: 'divine',
      rates: { exalted: 360 },
      items: [
        {
          id: 'divine',
          name: 'Divine Orb',
          detailsId: 'divine-orb',
          image: '/gen/image/divine.png',
        },
        {
          id: 'exalted',
          name: 'Exalted Orb',
          detailsId: 'exalted-orb',
          image: '/gen/image/exalted.png',
        },
      ],
    },
    items: [
      {
        id: 'chaos',
        name: 'Chaos Orb',
        detailsId: 'chaos-orb',
        image: '/gen/image/chaos.png',
      },
    ],
    lines: [
      { id: 'exalted', primaryValue: 1 / 360, volumePrimaryValue: 120 },
      { id: 'chaos', primaryValue: 0.1, volumePrimaryValue: 48 },
    ],
  };

  const parsed = parsePoeNinjaCategory(payload, 'currency', 'Currency');
  const graph = buildLiveGraph(parsed, '2026-12-08T10:00:00.000Z');
  const itemMap = new Map(graph.items.map((i) => [i.id, i]));

  assert.equal(
    itemMap.get('divine')?.image,
    'https://web.poecdn.com/gen/image/divine.png'
  );
  assert.equal(
    itemMap.get('exalted')?.image,
    'https://web.poecdn.com/gen/image/exalted.png'
  );
  assert.equal(
    itemMap.get('chaos')?.image,
    'https://web.poecdn.com/gen/image/chaos.png'
  );
});

test('api/prices.ts and api/trade-link.ts are 100% standalone with ZERO ../src imports', () => {
  const pricesSrc = readFileSync(new URL('../../api/prices.ts', import.meta.url), 'utf8');
  const tradeLinkSrc = readFileSync(new URL('../../api/trade-link.ts', import.meta.url), 'utf8');

  assert.equal(/\bfrom\s+['"]\.\.\/src\b/.test(pricesSrc), false);
  assert.equal(/\bfrom\s+['"]\.\.\/src\b/.test(tradeLinkSrc), false);
});

test('api/prices.ts local normalizeToUnitRatio matches frontend src/utils/ratioFormat.ts exactly', () => {
  const cases: Array<[number, number]> = [
    [80, 9],
    [65, 6],
    [3, 31],
    [1, 1000],
    [1000.4, 1],
    [4, 1],
    [1, 1],
    [0, 5],
    [Number.NaN, 1],
  ];
  for (const [give, get] of cases) {
    assert.deepEqual(
      apiNormalizeToUnitRatio(give, get),
      frontendNormalizeToUnitRatio(give, get),
      `Mismatch for (${give}, ${get})`
    );
  }
});

test('classifyPricesApiFailure distinguishes preview 404/Vite HTML from real Vercel HTTP errors with 240-char snippet', () => {
  const url = '/api/prices?league=Forbidden%20Rites';

  // 1. 404 -> preview fallback, no lastApiError
  const r404 = classifyPricesApiFailure({
    url,
    status: 404,
    contentType: 'text/plain',
    bodyText: 'Not Found',
  });
  assert.equal(r404.isPreviewFallback, true);
  assert.equal(r404.statusReason, PREVIEW_FALLBACK_REASON);
  assert.equal(r404.lastApiError, undefined);

  // 2. 200 Vite index.html -> preview fallback, no lastApiError
  const rVite = classifyPricesApiFailure({
    url,
    status: 200,
    contentType: 'text/html; charset=utf-8',
    bodyText: '<!doctype html><html><head><title>EXILEFLIP</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
  });
  assert.equal(rVite.isPreviewFallback, true);
  assert.equal(rVite.statusReason, PREVIEW_FALLBACK_REASON);
  assert.equal(rVite.lastApiError, undefined);

  // 2b. 200 Vite dev server serving transpiled api/prices.ts as text/javascript -> preview fallback
  const rViteJs = classifyPricesApiFailure({
    url,
    status: 200,
    contentType: 'text/javascript',
    bodyText: 'export function normalizeToUnitRatio(give, get) {}',
  });
  assert.equal(rViteJs.isPreviewFallback, true);
  assert.equal(rViteJs.statusReason, PREVIEW_FALLBACK_REASON);
  assert.equal(rViteJs.lastApiError, undefined);

  // 3. Real Vercel HTTP 500 -> exposes HTTP 500 & 240-char capped snippet
  const longCrash = 'FUNCTION_INVOCATION_FAILED: Cannot find module ../src/utils/ratioFormat ' + 'x'.repeat(300);
  const r500 = classifyPricesApiFailure({
    url,
    status: 500,
    contentType: 'text/plain',
    bodyText: longCrash,
  });
  assert.equal(r500.isPreviewFallback, false);
  assert.equal(r500.statusReason, 'Live API error (HTTP 500) — using Mock fallback');
  assert.ok(r500.lastApiError);
  assert.equal(r500.lastApiError.url, url);
  assert.equal(r500.lastApiError.status, 500);
  assert.ok(r500.lastApiError.snippet.length <= 240);
  assert.ok(r500.lastApiError.snippet.includes('FUNCTION_INVOCATION_FAILED'));

  // 4. Real HTTP 502 HTML error page -> NOT misclassified as Vite preview
  const r502 = classifyPricesApiFailure({
    url,
    status: 502,
    contentType: 'text/html',
    bodyText: '<!doctype html><html><body>502 Bad Gateway</body></html>',
  });
  assert.equal(r502.isPreviewFallback, false);
  assert.equal(r502.statusReason, 'Live API error (HTTP 502) — using Mock fallback');
  assert.equal(r502.lastApiError?.status, 502);

  // 5. Invalid JSON on 200 application/json
  const rBadJson = classifyPricesApiFailure({
    url,
    status: 200,
    contentType: 'application/json',
    bodyText: '{"broken": ',
    invalidJson: true,
  });
  assert.equal(rBadJson.isPreviewFallback, false);
  assert.equal(rBadJson.lastApiError?.status, 'invalid-json');
});

test('parsePoe2dbGoldFeesHtml parses poe2db table rows with commas & HTML entities and handles malformed HTML safely', () => {
  const sampleHtml = `
    <html><body>
      <table>
        <thead><tr><th>Item</th><th>Gold</th></tr></thead>
        <tbody>
          <tr><td><a href="/Exalted_Orb"><img src="x.png"/>Exalted Orb</a></td><td>120</td></tr>
          <tr><td><a href="/Divine_Orb">Divine Orb</a></td><td>800</td></tr>
          <tr><td><a href="/Mirror_of_Kalandra">Mirror of Kalandra</a></td><td>25,000</td></tr>
          <tr><td><a href="/Hinekoras_Lock">Hinekora&#39;s Lock</a></td><td>6,000</td></tr>
          <tr><td><a href="/Breachstone">Breachstone</a></td><td>1,500</td></tr>
          <tr><td><a href="/Broken_Row">Broken Row</a></td><td>not-a-number</td></tr>
        </tbody>
      </table>
    </body></html>
  `;

  const parsed = parsePoe2dbGoldFeesHtml(sampleHtml);
  assert.equal(parsed['exalted orb'], 120);
  assert.equal(parsed['divine orb'], 800);
  assert.equal(parsed['mirror of kalandra'], 25000);
  assert.equal(parsed["hinekora's lock"], 6000);
  assert.equal(parsed['breachstone'], 1500);
  assert.equal(parsed['broken row'], undefined);

  // Empty / malformed HTML fails safely without throwing
  assert.deepEqual(parsePoe2dbGoldFeesHtml(''), {});
  assert.deepEqual(parsePoe2dbGoldFeesHtml('<div>no tables here</div>'), {});
});

test('buildLiveGraph attaches per-item goldFeePerUnit, goldFeeSource (poe2db vs fallback), and emits ANGE edges', () => {
  const records: ParsedUpstreamRecord[] = [
    {
      id: 'exalted',
      name: 'Exalted Orb',
      category: 'currency',
      refPriceEx: 1,
      hourlyVolumeEx: 5000,
    },
    {
      id: 'divine',
      name: 'Divine Orb',
      category: 'currency',
      refPriceEx: 360,
      hourlyVolumeEx: 8000,
    },
    {
      id: 'breachstone',
      name: 'Breachstone',
      category: 'fragments',
      refPriceEx: 60,
      hourlyVolumeEx: 1200,
    },
    {
      id: 'custom_essence',
      name: 'Greater Essence of Torment',
      category: 'essences',
      refPriceEx: 15,
      hourlyVolumeEx: 400,
    },
    {
      id: 'unknown_omen',
      name: 'Omen of Unseen Fate',
      category: 'omens',
      refPriceEx: 90,
      hourlyVolumeEx: 300,
    },
  ];

  const livePoe2dbMap: Record<string, number> = {
    'exalted orb': 125, // custom live value to prove live map overrides fallback
    'divine orb': 800,
  };

  const graph = buildLiveGraph(
    records,
    '2026-12-09T10:00:00.000Z',
    [],
    livePoe2dbMap
  );

  const byId = new Map(graph.items.map((i) => [i.id, i]));
  assert.equal(graph.goldFeesMatchedCount, 2);

  // Live poe2db matches
  assert.equal(byId.get('exalted')?.goldFeePerUnit, 125);
  assert.equal(byId.get('exalted')?.goldFeeSource, 'poe2db');
  assert.equal(byId.get('divine')?.goldFeePerUnit, 800);
  assert.equal(byId.get('divine')?.goldFeeSource, 'poe2db');

  // Verified fallback map match (Breachstone = 1500g)
  assert.equal(byId.get('breachstone')?.goldFeePerUnit, 1500);
  assert.equal(byId.get('breachstone')?.goldFeeSource, 'fallback');

  // Name-pattern match (Greater Essence = 500g)
  assert.equal(byId.get('custom_essence')?.goldFeePerUnit, 500);
  assert.equal(byId.get('custom_essence')?.goldFeeSource, 'fallback');

  // Category fallback match (omens = 600g)
  assert.equal(byId.get('unknown_omen')?.goldFeePerUnit, 600);
  assert.equal(byId.get('unknown_omen')?.goldFeeSource, 'fallback');

  // All emitted edges use ANGE
  assert.ok(graph.edges.length > 0);
  assert.ok(graph.edges.every((e) => e.market === 'ANGE'));
});

