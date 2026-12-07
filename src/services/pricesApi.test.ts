import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveGraph,
  capSamplePayloads,
  decimalToRatio,
  inferCategory,
  parsePoeNinjaCategory,
  parsePoeNinjaIndexStateLeagues,
  parsePoeTrade2Leagues,
} from '../../api/prices';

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

test('parsePoeNinjaCategory extracts dual-side pay/receive edges and buildLiveGraph never synthesizes cross-edges', () => {
  const mockNinjaPayload = {
    core: {
      primary: 'exalted',
      items: [
        { id: 'divine', name: 'Divine Orb' },
        { id: 'breachstone', name: 'Breachstone' },
        { id: 'chaos', name: 'Chaos Orb' },
      ],
    },
    lines: [
      {
        id: 'divine',
        currencyTypeName: 'Divine Orb',
        receive: { value: 148, count: 400 },
        pay: { value: 1 / 154, count: 380 },
        volumePrimaryValue: 120000,
      },
      {
        id: 'breachstone',
        primaryValue: 40,
        volumePrimaryValue: 48000,
      },
      {
        id: 'chaos',
        primaryValue: 4,
        volumePrimaryValue: 96000,
      },
    ],
  };

  const parsed = parsePoeNinjaCategory(mockNinjaPayload, 'currency');
  assert.equal(parsed.length, 3);

  const graph = buildLiveGraph(parsed, '2026-12-07T12:00:00.000Z');
  assert.equal(graph.dualSideEdges, 2);
  assert.equal(graph.synthesizedEdges, 0);

  // Must NOT synthesize breachstone <-> divine or breachstone <-> chaos edges
  assert.equal(
    graph.edges.some(
      (e) =>
        (e.from === 'divine' && e.to === 'breachstone') ||
        (e.from === 'breachstone' && e.to === 'divine') ||
        (e.from === 'chaos' && e.to === 'breachstone') ||
        (e.from === 'breachstone' && e.to === 'chaos')
    ),
    false
  );

  // Only genuine Exalted hub edges exist (3 items x 2 directions = 6 edges)
  assert.equal(graph.edges.length, 6);

  const exToDiv = graph.edges.find(
    (e) => e.from === 'exalted' && e.to === 'divine'
  );
  const divToEx = graph.edges.find(
    (e) => e.from === 'divine' && e.to === 'exalted'
  );
  assert.ok(exToDiv && divToEx);
  assert.equal(exToDiv.instantGive, 154);
  assert.equal(exToDiv.instantGet, 1);
  assert.equal(divToEx.instantGive, 1);
  assert.equal(divToEx.instantGet, 148);
});

test('category mapping covers Ritual/Breach/Ultimatum/Delirium slugs and deduplicates overlapping items', () => {
  assert.equal(inferCategory('Omen of Whittling', 'omens'), 'omens');
  assert.equal(inferCategory('Flesh Catalyst', 'catalysts'), 'catalysts');
  assert.equal(inferCategory('Soul Core of Azcapa', 'runes'), 'runes');
  assert.equal(inferCategory('Distilled Isolation', 'distilled'), 'distilled');
  assert.equal(inferCategory('Audience with the King', 'omens'), 'fragments');

  const ritualDup1 = parsePoeNinjaCategory(
    { lines: [{ name: 'Omen of Whittling', primaryValue: 220, volumePrimaryValue: 2400 }] },
    'omens'
  );
  const omensDup2 = parsePoeNinjaCategory(
    { lines: [{ name: 'Omen of Whittling', primaryValue: 220, volumePrimaryValue: 4800 }] },
    'omens'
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

test('capSamplePayloads bounds diagnostic samples to ~3 KB safely', () => {
  const hugeSample = {
    detailsProbe: {
      url: 'https://poe.ninja/poe2/api/economy/exchange/current/details?id=divine',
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
  const capped = capSamplePayloads(hugeSample, 3000);
  assert.ok(JSON.stringify(capped).length <= 3000);
});
