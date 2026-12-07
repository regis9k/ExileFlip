import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveGraph,
  decimalToRatio,
  parsePoe2ScoutCategory,
  parsePoeNinjaCategory,
} from './prices';

test('decimalToRatio converts exact integers, fractions, and extreme rates within <0.25% error without 0 or NaN', () => {
  const cases = [18, 18.5, 1 / 15, 0.6, 153.02, 1 / 148.5, 1 / 32000, 32000, 1];
  for (const rate of cases) {
    const { give, get } = decimalToRatio(rate, 200);
    assert.ok(Number.isInteger(give) && give >= 1, `Invalid give for ${rate}: ${give}`);
    assert.ok(Number.isInteger(get) && get >= 1, `Invalid get for ${rate}: ${get}`);
    const approx = get / give;
    const relErr = Math.abs(approx - rate) / rate;
    assert.ok(relErr < 0.0025, `Error too large for ${rate}: ${get}/${give} (${relErr})`);
  }

  // Specific clean ratio expectations
  assert.deepEqual(decimalToRatio(1 / 15, 200), { give: 15, get: 1 });
  assert.deepEqual(decimalToRatio(0.6, 200), { give: 5, get: 3 });
  assert.deepEqual(decimalToRatio(18.5, 200), { give: 2, get: 37 });

  // Guard invalid inputs
  assert.deepEqual(decimalToRatio(0), { give: 1, get: 1 });
  assert.deepEqual(decimalToRatio(-4), { give: 1, get: 1 });
  assert.deepEqual(decimalToRatio(Number.NaN), { give: 1, get: 1 });
});

test('parsePoeNinjaCategory extracts dual-side pay/receive edges and primaryValue fallback cleanly', () => {
  const mockNinjaPayload = {
    core: {
      primary: 'exalted',
      items: [
        { id: 'divine', name: 'Divine Orb' },
        { id: 'breachstone', name: 'Breachstone' },
      ],
    },
    lines: [
      {
        id: 'divine',
        currencyTypeName: 'Divine Orb',
        receive: { value: 148, count: 400 }, // Sell 1 Div -> 148 Ex
        pay: { value: 1 / 154, count: 380 }, // Pay 1 Ex -> 1/154 Div (154 Ex per Div)
        volumePrimaryValue: 120000,
      },
      {
        id: 'breachstone',
        primaryValue: 40,
        volumePrimaryValue: 48000,
      },
    ],
  };

  const parsed = parsePoeNinjaCategory(mockNinjaPayload, 'currency');
  assert.equal(parsed.length, 2);

  const graph = buildLiveGraph(parsed, '2026-12-07T12:00:00.000Z');
  assert.equal(graph.dualSideEdges, 2); // Divine has explicit pay & receive edges
  assert.ok(graph.items.some((i) => i.id === 'exalted' && i.isBaseCurrency));
  assert.ok(graph.items.some((i) => i.id === 'divine' && i.isBaseCurrency));
  assert.ok(graph.items.some((i) => i.id === 'breachstone' && i.category === 'fragments'));

  const exToDiv = graph.edges.find((e) => e.from === 'exalted' && e.to === 'divine');
  const divToEx = graph.edges.find((e) => e.from === 'divine' && e.to === 'exalted');
  assert.ok(exToDiv && divToEx);
  assert.equal(exToDiv.instantGive, 154);
  assert.equal(exToDiv.instantGet, 1);
  assert.equal(divToEx.instantGive, 1);
  assert.equal(divToEx.instantGet, 148);
});

test('parsePoe2ScoutCategory normalizes items and volume logs', () => {
  const scoutPayload = {
    items: [
      {
        text: 'Greater Essence of Electricity',
        currentPrice: 16,
        priceLogs: [{ quantity: 400 }, { quantity: 560 }],
      },
      {
        text: 'Divine Orb',
        currentPrice: 150,
        volume: 2400,
      },
    ],
  };

  const parsed = parsePoe2ScoutCategory(scoutPayload, 'essences');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].category, 'essences');
  assert.equal(parsed[0].hourlyVolumeEx, Math.round((960 * 16) / 24));
  assert.equal(parsed[1].id, 'divine');
  assert.equal(parsed[1].category, 'currency');
});
