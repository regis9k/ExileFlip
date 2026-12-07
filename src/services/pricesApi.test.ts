import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POENINJA_CATEGORIES,
  buildLiveGraph,
  capSamplePayloads,
  decimalToRatio,
  inferCategory,
  mergeUpstreamRecords,
  orientRateWithSanityCheck,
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

test('decimalToRatio converts exact integers, fractions, and extreme rates within <0.25% error without 0 or NaN', () => {
  const cases = [18, 18.5, 1 / 15, 0.6, 153.02, 1 / 148.5, 1 / 32000, 32000, 1];
  for (const rate of cases) {
    const { give, get } = decimalToRatio(rate, 200);
    assert.ok(
      Number.isInteger(give) && give >= 1,
      `Invalid give for ${rate}: ${give}`
    );
    assert.ok(
      Number.isInteger(get) && get >= 1,
      `Invalid get for ${rate}: ${get}`
    );
    const approx = get / give;
    const relErr = Math.abs(approx - rate) / rate;
    assert.ok(
      relErr < 0.0025,
      `Error too large for ${rate}: ${get}/${give} (${relErr})`
    );
  }

  assert.deepEqual(decimalToRatio(1 / 15, 200), { give: 15, get: 1 });
  assert.deepEqual(decimalToRatio(0.6, 200), { give: 5, get: 3 });
  assert.deepEqual(decimalToRatio(18.5, 200), { give: 2, get: 37 });

  assert.deepEqual(decimalToRatio(0), { give: 1, get: 1 });
  assert.deepEqual(decimalToRatio(-4), { give: 1, get: 1 });
  assert.deepEqual(decimalToRatio(Number.NaN), { give: 1, get: 1 });
});

test('parsePoeNinjaCategory scales divine-primary values and volume by exPerPrimary and preserves metadata', () => {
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
        volumePrimaryValue: 120,
      },
      {
        id: 'chaos',
        primaryValue: 0.1,
        volumePrimaryValue: 50,
      },
      {
        id: 'alch',
        primaryValue: 0.01,
        volumePrimaryValue: 10,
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
  assert.equal(ex.hourlyVolumeEx, Math.round(120 * 358.6));

  assert.equal(div.refPriceEx, 358.6);
  assert.equal(div.detailsId, 'divine-orb');

  assert.ok(Math.abs(chaos.refPriceEx - 35.86) < 0.01);
  assert.equal(chaos.hourlyVolumeEx, Math.round(50 * 358.6));
  assert.equal(chaos.detailsId, 'chaos-orb');
  assert.equal(alch.detailsId, 'orb-of-alchemy');
});

test('orientRateWithSanityCheck flips inverted rates and discards >4x outliers', () => {
  // Expected: 1 Divine -> 358.6 Exalted
  const direct = orientRateWithSanityCheck(355, 358.6);
  assert.equal(direct, 355);

  // Inverted candidate (1 / 360) should be auto-oriented back to 360
  const flipped = orientRateWithSanityCheck(1 / 360, 358.6);
  assert.ok(flipped !== null && Math.abs(flipped - 360) < 1e-6);

  // Outlier > 4x off must be rejected
  assert.equal(orientRateWithSanityCheck(2000, 358.6), null);
  assert.equal(orientRateWithSanityCheck(50, 358.6), null);
  assert.equal(orientRateWithSanityCheck(0, 358.6), null);
});

test('selectTopLiquidForDetails guarantees core currency anchors, category diversity, and caps at limit', () => {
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
      hourlyVolumeEx: 100, // even with low vol, must be guaranteed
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
    ...Array.from({ length: 40 }, (_, i) => ({
      id: `essence_${i}`,
      name: `Essence ${i}`,
      detailsId: `essence-${i}`,
      overviewType: 'Essences',
      category: 'essences' as const,
      refPriceEx: 10 + i,
      hourlyVolumeEx: 10000 - i * 100,
    })),
  ];

  const selected = selectTopLiquidForDetails(records, 30);
  assert.equal(selected.length, 30);
  const selectedDetailsIds = new Set(selected.map((s) => s.detailsId));
  assert.ok(selectedDetailsIds.has('exalted-orb'));
  assert.ok(selectedDetailsIds.has('chaos-orb'));
  assert.ok(selectedDetailsIds.has('orb-of-alchemy'));
  assert.ok(selectedDetailsIds.has('vaal-orb'));
  assert.ok(selectedDetailsIds.has('omen-of-whittling'));
});

test('parsePoeNinjaDetailsPairs extracts real pairs, rejects outliers, and overrides overview fallbacks in buildLiveGraph', () => {
  const records: ParsedUpstreamRecord[] = [
    {
      id: 'exalted',
      name: 'Exalted Orb',
      poeNinjaId: 'exalted',
      detailsId: 'exalted-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 1,
      hourlyVolumeEx: 50000,
    },
    {
      id: 'divine',
      name: 'Divine Orb',
      poeNinjaId: 'divine',
      detailsId: 'divine-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 350,
      hourlyVolumeEx: 80000,
    },
    {
      id: 'chaos',
      name: 'Chaos Orb',
      poeNinjaId: 'chaos',
      detailsId: 'chaos-orb',
      overviewType: 'Currency',
      category: 'currency',
      refPriceEx: 35,
      hourlyVolumeEx: 40000,
    },
    {
      id: 'breachstone',
      name: 'Breachstone',
      poeNinjaId: 'breachstone',
      detailsId: 'breachstone',
      overviewType: 'Breach',
      category: 'fragments',
      refPriceEx: 70,
      hourlyVolumeEx: 12000,
    },
  ];

  const merged = mergeUpstreamRecords(records);
  const lookup = new Map<string, string>();
  for (const r of merged.values()) {
    lookup.set(r.id, r.id);
    if (r.poeNinjaId) lookup.set(r.poeNinjaId, r.id);
    if (r.detailsId) lookup.set(r.detailsId, r.id);
  }

  // Details payload for Chaos Orb with real pairs to Exalted (dual-side), Divine (single inverted rate), and corrupted outlier Breachstone
  const detailsPayload = {
    pairs: [
      {
        id: 'exalted',
        receive: { value: 34.5 }, // Chaos -> Exalted
        pay: { value: 1 / 35.5 }, // Exalted -> Chaos
        volumePrimaryValue: 30,
      },
      {
        id: 'divine',
        rate: 10.2, // inverted (10.2 chaos per div -> expected chaos->div is 1/10 = 0.1 -> auto-flips to 1/10.2)
        volumePrimaryValue: 20,
      },
      {
        id: 'breachstone',
        rate: 9999, // >4x outlier, must be discarded
        volumePrimaryValue: 5,
      },
    ],
  };

  const pairs = parsePoeNinjaDetailsPairs(
    detailsPayload,
    merged.get('chaos')!,
    merged,
    lookup,
    350
  );

  assert.equal(pairs.length, 2);
  const chaosEx = pairs.find((p) => p.toId === 'exalted');
  const chaosDiv = pairs.find((p) => p.toId === 'divine');
  assert.ok(chaosEx && chaosDiv);
  assert.equal(chaosEx.isDualSide, true);
  assert.ok(Math.abs(chaosDiv.rate - 1 / 10.2) < 1e-6);

  const graph = buildLiveGraph(records, '2026-12-07T12:00:00.000Z', pairs);
  assert.equal(graph.realPairEdges, 4); // chaos<->exalted (2) + chaos<->divine (2)
  assert.equal(graph.dualSideEdges, 2); // chaos<->exalted dual-side
  assert.equal(graph.overviewFallbackEdges, 4); // divine<->exalted (2) + breachstone<->exalted (2); chaos<->exalted NOT duplicated!
  assert.equal(graph.synthesizedEdges, 0);
  assert.equal(graph.edges.length, 8);

  // Verify chaos <-> exalted has only 1 edge per direction (no fallback duplication)
  assert.equal(
    graph.edges.filter((e) => e.from === 'chaos' && e.to === 'exalted').length,
    1
  );
  assert.equal(
    graph.edges.filter((e) => e.from === 'exalted' && e.to === 'chaos').length,
    1
  );
  // Real independent chaos <-> divine edges now exist
  assert.equal(
    graph.edges.filter((e) => e.from === 'chaos' && e.to === 'divine').length,
    1
  );
  assert.equal(
    graph.edges.filter((e) => e.from === 'divine' && e.to === 'chaos').length,
    1
  );
  // Breachstone <-> divine must NOT be synthesized
  assert.equal(
    graph.edges.some(
      (e) =>
        (e.from === 'breachstone' && e.to === 'divine') ||
        (e.from === 'divine' && e.to === 'breachstone')
    ),
    false
  );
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

test('trade-link helpers parse static tags, resolve exchange tags, build payload, and summarize offers', () => {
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
  // Fallback when static cache is null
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
    offer_2: {
      listing: {
        account: { name: 'ExileTrader2' },
        offers: [
          {
            exchange: { currency: 'divine', amount: 1 },
            item: { currency: 'exalted', amount: 358, stock: 500 },
          },
        ],
      },
    },
  });

  assert.equal(offers.length, 2);
  assert.equal(offers[0].priceCurrency, 'divine');
  assert.equal(offers[0].priceAmount, 1);
  assert.equal(offers[0].stock, 1200);
  assert.equal(offers[0].account, 'ExileTrader1');
});
