import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockSnapshot } from '../data/mockMarketData';
import {
  buildGraphIndex,
  clampLiqWarnPct,
  pruneMatchingOverrides,
  scanArbitrageLoops,
  simulateLoop,
} from './arbitrageEngine';
import type { RadarFilters } from '../types/market';

const DEFAULT_FILTERS: RadarFilters = {
  executionMode: 'INSTANT',
  maxSteps: 3,
  budgetEx: 300,
  marketStrategy: 'HYBRID_MAX_1_TRADE',
  sortField: 'profitPer1kGold',
  sortDirection: 'desc',
  minHourlyVolumeEx: 100,
  maxGold: null,
  liqWarnPct: 20,
  profitableOnly: true,
  hideLiquidityWarnings: false,
  enabledCategories: {
    currency: true,
    essences: true,
    omens: true,
    catalysts: true,
    distilled: true,
    fragments: true,
    runes: true,
  },
  selectedBaseCurrencies: ['exalted', 'divine'],
  routeSearch: '',
};

test('exact integer simulation preserves start leftover and excludes intermediate stash dust from profit', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  // Exalted -> [TRADE] Breachstone (36:1) -> [ANGE] Exalted (1:41)
  const e1 = snapshot.edges.find(
    (e) => e.from === 'exalted' && e.to === 'frag_breach' && e.market === 'TRADE'
  )!;
  const e2 = snapshot.edges.find(
    (e) => e.from === 'frag_breach' && e.to === 'exalted' && e.market === 'ANGE'
  )!;

  const sim = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 300,
  });

  assert.equal(sim.executable, true);
  assert.equal(sim.steps[0].received, 8);
  assert.equal(sim.steps[0].spent, 288);
  assert.equal(sim.leftoverStart, 12);
  assert.equal(sim.deployedCapital, 288);
  assert.equal(sim.steps[1].received, 328);
  assert.equal(sim.finalBaseUnits, 340); // 328 + 12 kept in stash
  assert.equal(sim.netProfit, 40); // 340 - 300
  assert.equal(sim.totalGold, 328 * 120); // 39,360g (Exalted = 120g/u on Ange; step 1 is TRADE = 0g)
  assert.equal(sim.liquidityWarning, false);
});

test('integer flooring eliminates high-value loop at small budget (100 Ex) but succeeds at 300 Ex', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  // Ex -> [TRADE] Simulacrum (68:1) -> [ANGE] Divine (2:1) -> [ANGE] Ex (1:148)
  const e1 = snapshot.edges.find(
    (e) => e.from === 'exalted' && e.to === 'frag_simu' && e.market === 'TRADE'
  )!;
  const e2 = snapshot.edges.find(
    (e) => e.from === 'frag_simu' && e.to === 'divine' && e.market === 'ANGE'
  )!;
  const e3 = snapshot.edges.find(
    (e) => e.from === 'divine' && e.to === 'exalted' && e.market === 'ANGE'
  )!;

  const sim100 = simulateLoop({
    edges: [e1, e2, e3],
    itemMap: graph.itemMap,
    budgetUnits: 100,
  });
  assert.equal(sim100.rawMultiplier > 1.08, true);
  assert.equal(sim100.executable, false);
  assert.equal(sim100.steps[1].received, 0);

  const sim300 = simulateLoop({
    edges: [e1, e2, e3],
    itemMap: graph.itemMap,
    budgetUnits: 300,
  });
  assert.equal(sim300.executable, true);
  assert.equal(sim300.steps[0].received, 4);
  assert.equal(sim300.steps[1].received, 2);
  assert.equal(sim300.netProfit, 24);
});

test('default scan returns hybrid and pure ANGE loops, respects strategy, 4-step toggle, and phantom traps', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  const defaultRes = scanArbitrageLoops(graph, DEFAULT_FILTERS);
  assert.ok(defaultRes.loops.length >= 6, `Expected >= 6 loops, got ${defaultRes.loops.length}`);
  assert.ok(defaultRes.loops.every((l) => l.tradeStepCount <= 1));
  assert.ok(defaultRes.loops.every((l) => l.bottleneckVolumeEx >= 100));
  assert.ok(defaultRes.diagnostics.calcTimeMs < 50);

  // Ange Only has zero TRADE steps
  const angeRes = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    marketStrategy: 'ANGE_ONLY',
  });
  assert.ok(angeRes.loops.length >= 2);
  assert.ok(angeRes.loops.every((l) => l.tradeStepCount === 0));

  // Max Steps 4 reveals 4-step loops
  const fourStepRes = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    maxSteps: 4,
  });
  assert.ok(fourStepRes.loops.some((l) => l.stepCount === 4));

  // Min Liq = 0 reveals phantom traps with > 120% ROI
  const phantomRes = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    minHourlyVolumeEx: 0,
  });
  assert.ok(
    phantomRes.loops.some((l) => l.realRoiPct > 120 && l.bottleneckVolumeEx < 30),
    'Expected phantom trap loops when minHourlyVolumeEx is 0'
  );

  // Market Strategy ANY sorts 0-Gold profitable loop to top under profitPer1kGold
  const anyRes = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    marketStrategy: 'ANY',
    sortField: 'profitPer1kGold',
    sortDirection: 'desc',
  });
  assert.equal(anyRes.loops[0].totalGold, 0);
  assert.equal(anyRes.loops[0].profitPer1kGold, null);
  assert.ok(anyRes.loops[0].netProfit > 0);
});

test('zero, negative, and NaN manual overrides never produce NaN or crash', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);
  const e1 = snapshot.edges[0];
  const e2 = snapshot.edges[1];

  const badRateSim = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 300,
    overrides: {
      steps: { 0: { give: 0, get: -5 } },
    },
  });
  assert.equal(badRateSim.executable, false);
  assert.equal(Number.isNaN(badRateSim.netProfit), false);
  assert.equal(Number.isNaN(badRateSim.realRoiPct), false);

  const zeroBudgetSim = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 0,
  });
  assert.equal(zeroBudgetSim.executable, false);
  assert.equal(zeroBudgetSim.netProfit, 0);
  assert.equal(zeroBudgetSim.realRoiPct, 0);
});

test('pruneMatchingOverrides removes overrides matching original snapshot/defaults and returns undefined when clean', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  const e1 = snapshot.edges.find(
    (e) => e.from === 'exalted' && e.to === 'frag_breach' && e.market === 'TRADE'
  )!;
  const e2 = snapshot.edges.find(
    (e) => e.from === 'frag_breach' && e.to === 'exalted' && e.market === 'ANGE'
  )!;

  // All matching values -> returns undefined
  const allMatching = pruneMatchingOverrides(
    {
      customBudgetUnits: 300,
      steps: {
        0: { give: e1.instantGive, get: e1.instantGet },
        1: {
          give: e2.instantGive,
          get: e2.instantGet,
          goldFeePerUnit: graph.itemMap.get(e2.to)!.defaultGoldFeePerUnit,
        },
      },
    },
    [e1, e2],
    graph.itemMap,
    300
  );
  assert.equal(allMatching, undefined);

  // One differing field stays while matching fields are stripped
  const partial = pruneMatchingOverrides(
    {
      customBudgetUnits: 300,
      steps: {
        0: { give: e1.instantGive + 1, get: e1.instantGet },
        1: { give: e2.instantGive, get: e2.instantGet },
      },
    },
    [e1, e2],
    graph.itemMap,
    300
  );
  assert.deepEqual(partial, {
    steps: {
      0: { give: e1.instantGive + 1 },
    },
  });

  // Custom global gold fee override acts as baseline for goldFeePerUnit
  const withCustomGold = pruneMatchingOverrides(
    {
      steps: {
        1: { goldFeePerUnit: 60 },
      },
    },
    [e1, e2],
    graph.itemMap,
    300,
    { [e2.to]: 60 }
  );
  assert.equal(withCustomGold, undefined);
});

test('per-step ANGE <-> TRADE market override updates gold to 0g and pruneMatchingOverrides clears when switched back', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  // Pick a pure ANGE loop (both steps ANGE)
  const angeScan = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    marketStrategy: 'ANGE_ONLY',
  });
  assert.ok(angeScan.loops.length > 0);
  const baseLoop = angeScan.loops[0];
  assert.equal(baseLoop.tradeStepCount, 0);
  assert.ok(baseLoop.totalGold > 0);

  // Switch Step 0 from ANGE -> TRADE
  const switched = simulateLoop({
    edges: baseLoop.edges,
    itemMap: graph.itemMap,
    budgetUnits: baseLoop.budgetUnits,
    overrides: {
      steps: {
        0: { market: 'TRADE' },
      },
    },
  });

  assert.equal(switched.steps[0].effectiveMarket, 'TRADE');
  assert.equal(switched.steps[0].isMarketModified, true);
  assert.equal(switched.steps[0].stepGold, 0);
  assert.equal(switched.steps[0].effectiveGoldFeePerUnit, 0);
  assert.equal(switched.tradeStepCount, 1);
  assert.ok(switched.totalGold < baseLoop.totalGold);

  // Switch all ANGE steps to TRADE -> totalGold becomes 0
  const allTradeSteps: Record<number, { market: 'TRADE' }> = {};
  baseLoop.edges.forEach((_, idx) => {
    allTradeSteps[idx] = { market: 'TRADE' };
  });
  const allTrade = simulateLoop({
    edges: baseLoop.edges,
    itemMap: graph.itemMap,
    budgetUnits: baseLoop.budgetUnits,
    overrides: { steps: allTradeSteps },
  });
  assert.equal(allTrade.totalGold, 0);
  assert.equal(allTrade.profitPer1kGold, null);

  // Switching back to original market ('ANGE') prunes override completely
  const prunedBack = pruneMatchingOverrides(
    { steps: { 0: { market: 'ANGE' } } },
    baseLoop.edges,
    graph.itemMap,
    baseLoop.budgetUnits
  );
  assert.equal(prunedBack, undefined);

  // Keeping modified market ('TRADE') preserves override
  const prunedDiff = pruneMatchingOverrides(
    { steps: { 0: { market: 'TRADE' } } },
    baseLoop.edges,
    graph.itemMap,
    baseLoop.budgetUnits
  );
  assert.deepEqual(prunedDiff, { steps: { 0: { market: 'TRADE' } } });
});

test('empty-state diagnostics report blocked Divine budget, hiddenByMinLiqCount, and hiddenByMaxGoldCount accurately', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  // 1. Divine-only with budget below 1 Divine
  const divBlocked = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    selectedBaseCurrencies: ['divine'],
    budgetEx: 50,
  });
  assert.equal(divBlocked.loops.length, 0);
  assert.ok((divBlocked.diagnostics.blockedByBudgetCount ?? 0) >= 1);
  assert.deepEqual(divBlocked.diagnostics.blockedBaseCurrencyIds, ['divine']);

  // 2. Very strict Max Gold hides loops and reports hiddenByMaxGoldCount > 0
  const maxGoldBlocked = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    marketStrategy: 'ANGE_ONLY',
    maxGold: 10,
  });
  assert.equal(maxGoldBlocked.loops.length, 0);
  assert.ok((maxGoldBlocked.diagnostics.hiddenByMaxGoldCount ?? 0) > 0);

  // 3. Extremely high Min Liq hides loops and fallback probe reports hiddenByMinLiqCount > 0
  const minLiqBlocked = scanArbitrageLoops(graph, {
    ...DEFAULT_FILTERS,
    minHourlyVolumeEx: 999999,
  });
  assert.equal(minLiqBlocked.loops.length, 0);
  assert.ok((minLiqBlocked.diagnostics.hiddenByMinLiqCount ?? 0) > 0);
});

test('configurable liqWarnPct computes safeBudgetCapEx, budgetVolSharePct, bottleneckStepIndex, and toggles liquidityWarning', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  // Pick a 2-step loop where we construct explicit volumes: step 0 = 4000 Ex/h, step 1 = 1000 Ex/h
  const baseE1 = snapshot.edges.find(
    (e) => e.from === 'exalted' && e.to === 'frag_breach' && e.market === 'TRADE'
  )!;
  const baseE2 = snapshot.edges.find(
    (e) => e.from === 'frag_breach' && e.to === 'exalted' && e.market === 'ANGE'
  )!;

  const e1 = { ...baseE1, hourlyVolumeEx: 4000 };
  const e2 = { ...baseE2, hourlyVolumeEx: 1000 };

  // At budget = 500 Ex & liqWarnPct = 20%: safe cap = 200 Ex, share = 50%, warning = true, bottleneck = step 1
  const sim20 = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 500,
    liqWarnPct: 20,
  });
  assert.equal(sim20.bottleneckVolumeEx, 1000);
  assert.equal(sim20.bottleneckStepIndex, 1);
  assert.equal(sim20.safeBudgetCapEx, 200);
  assert.equal(Math.round(sim20.budgetVolSharePct), 50);
  assert.equal(sim20.liquidityWarning, true);

  // At liqWarnPct = 50%: safe cap = 500 Ex, 500 > 500 is false -> warning clears!
  const sim50 = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 500,
    liqWarnPct: 50,
  });
  assert.equal(sim50.safeBudgetCapEx, 500);
  assert.equal(sim50.liquidityWarning, false);

  // At liqWarnPct = 100%: safe cap = 1000 Ex -> warning false
  const sim100 = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 500,
    liqWarnPct: 100,
  });
  assert.equal(sim100.safeBudgetCapEx, 1000);
  assert.equal(sim100.liquidityWarning, false);

  // Clamping edge cases (1..1000, default 20)
  assert.equal(clampLiqWarnPct(0), 1);
  assert.equal(clampLiqWarnPct(-25), 1);
  assert.equal(clampLiqWarnPct(2500), 1000);
  assert.equal(clampLiqWarnPct(Number.NaN), 20);
  assert.equal(clampLiqWarnPct(undefined), 20);
  assert.equal(clampLiqWarnPct(75.4), 75);
});

test('decimal unit-1 ratios compute exact integer spent/received/leftover, keep mock snapshot unit-1, and prune within 1e-4 epsilon', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  // Every mock snapshot edge must be unit-1 normalized
  for (const edge of snapshot.edges) {
    assert.equal(
      Math.min(edge.instantGive, edge.instantGet),
      1,
      `Expected unit-1 ratio on ${edge.id}, got ${edge.instantGive}:${edge.instantGet}`
    );
  }

  // Simulate 300 Ex at Give 8.89 : Get 1 -> received = 33, spent = ceil(33 * 8.89) = 294, leftover = 6
  const baseE1 = snapshot.edges.find(
    (e) => e.from === 'exalted' && e.to === 'frag_breach' && e.market === 'TRADE'
  )!;
  const baseE2 = snapshot.edges.find(
    (e) => e.from === 'frag_breach' && e.to === 'exalted' && e.market === 'ANGE'
  )!;

  const decimalE1 = { ...baseE1, instantGive: 8.89, instantGet: 1 };
  const decimalE2 = { ...baseE2, instantGive: 1, instantGet: 10 };

  const sim = simulateLoop({
    edges: [decimalE1, decimalE2],
    itemMap: graph.itemMap,
    budgetUnits: 300,
  });

  assert.equal(sim.executable, true);
  assert.equal(sim.steps[0].received, 33);
  assert.equal(sim.steps[0].spent, 294);
  assert.equal(sim.leftoverStart, 6);
  assert.equal(sim.steps[0].isRateModified, false);

  // Override matching within 1e-4 epsilon auto-clears completely
  const withinEps = pruneMatchingOverrides(
    { steps: { 0: { give: 8.89004, get: 1 } } },
    [decimalE1, decimalE2],
    graph.itemMap,
    300
  );
  assert.equal(withinEps, undefined);

  // Two non-1 manual inputs (e.g. 80:9 vs 8.89:1) stay intact until user clicks Normalize to 1
  const nonUnitManual = pruneMatchingOverrides(
    { steps: { 0: { give: 80, get: 9 } } },
    [decimalE1, decimalE2],
    graph.itemMap,
    300
  );
  assert.deepEqual(nonUnitManual, { steps: { 0: { give: 80, get: 9 } } });
});

test('4-level Ange Gold fee priority: step override > user item override > poe2db/verified item fee > user category fallback (TRADE = 0g)', () => {
  const snapshot = createMockSnapshot();
  const graph = buildGraphIndex(snapshot);

  // Pick a pure ANGE loop involving an item without item-specific fee (Omen of Whittling, category = omens, fallback 600g)
  // and Exalted Orb (verified item-specific 120g)
  const e1 = snapshot.edges.find(
    (e) => e.from === 'exalted' && e.to === 'omen_whittling' && e.market === 'ANGE'
  )!;
  const e2 = snapshot.edges.find(
    (e) => e.from === 'omen_whittling' && e.to === 'exalted' && e.market === 'ANGE'
  )!;
  assert.ok(e1 && e2);

  // Level 4: Category fallback override applies to Omen (no item-specific fee), NOT Exalted (has verified 120g)
  const simCat = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 300,
    categoryGoldFees: { omens: 999, currency: 555 },
  });
  assert.equal(simCat.steps[0].effectiveGoldFeePerUnit, 999);
  assert.equal(simCat.steps[1].effectiveGoldFeePerUnit, 120);

  // Level 2: User per-item override beats BOTH poe2db/verified fee and category fallback
  const simUserItem = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 300,
    customGoldFees: { omen_whittling: 777, exalted: 222 },
    categoryGoldFees: { omens: 999, currency: 555 },
  });
  assert.equal(simUserItem.steps[0].effectiveGoldFeePerUnit, 777);
  assert.equal(simUserItem.steps[1].effectiveGoldFeePerUnit, 222);

  // Level 1: Manual step override in Chain Calculator beats everything
  const simStepOverride = simulateLoop({
    edges: [e1, e2],
    itemMap: graph.itemMap,
    budgetUnits: 300,
    customGoldFees: { omen_whittling: 777, exalted: 222 },
    categoryGoldFees: { omens: 999, currency: 555 },
    overrides: {
      steps: {
        0: { goldFeePerUnit: 333 },
        1: { market: 'TRADE', goldFeePerUnit: 444 },
      },
    },
  });
  assert.equal(simStepOverride.steps[0].effectiveGoldFeePerUnit, 333);
  // TRADE step ALWAYS costs 0 Gold regardless of overrides
  assert.equal(simStepOverride.steps[1].effectiveGoldFeePerUnit, 0);
  assert.equal(simStepOverride.steps[1].stepGold, 0);
});

