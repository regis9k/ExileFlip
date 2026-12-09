import {
  normalizeMarketStrategy,
  normalizeMarketType,
  resolveBaselineItemGoldFee,
  resolveEffectiveGoldFee,
} from '../data/goldFees';
import type {
  EngineDiagnostics,
  Item,
  ItemCategory,
  LoopOverrides,
  LoopSimulationResult,
  MarketEdge,
  MarketSnapshot,
  MarketType,
  RadarFilters,
  ScanResult,
  SimulatedStep,
  StepOverride,
} from '../types/market';
import {
  RATIO_MATCH_EPS,
  needsUnitNormalization,
  ratiosApproximatelyEqual,
} from '../utils/ratioFormat';

export interface GraphIndex {
  itemMap: Map<string, Item>;
  edgeMap: Map<string, MarketEdge>;
  adjacency: Map<string, MarketEdge[]>;
}

const EPS = 1e-9;

export function buildGraphIndex(snapshot: MarketSnapshot): GraphIndex {
  const itemMap = new Map<string, Item>();
  const edgeMap = new Map<string, MarketEdge>();
  const adjacency = new Map<string, MarketEdge[]>();

  for (const item of snapshot.items) {
    itemMap.set(item.id, item);
    adjacency.set(item.id, []);
  }

  for (const edge of snapshot.edges) {
    if (!itemMap.has(edge.from) || !itemMap.has(edge.to)) {
      continue;
    }
    edgeMap.set(edge.id, edge);
    const list = adjacency.get(edge.from);
    if (list) {
      list.push(edge);
    }
  }

  return { itemMap, edgeMap, adjacency };
}

export function getLoopKey(edges: MarketEdge[]): string {
  return edges.map((e) => e.id).join('>');
}

export const DEFAULT_LIQ_WARN_PCT = 20;

export function clampLiqWarnPct(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return DEFAULT_LIQ_WARN_PCT;
  }
  return Math.max(1, Math.min(1000, Math.round(val)));
}

export interface SimulateLoopParams {
  edges: MarketEdge[];
  itemMap: Map<string, Item>;
  budgetUnits: number;
  customGoldFees?: Record<string, number>;
  categoryGoldFees?: Partial<Record<ItemCategory, number>>;
  overrides?: LoopOverrides;
  liqWarnPct?: number;
}

export function simulateLoop({
  edges,
  itemMap,
  budgetUnits,
  customGoldFees,
  categoryGoldFees,
  overrides,
  liqWarnPct = DEFAULT_LIQ_WARN_PCT,
}: SimulateLoopParams): LoopSimulationResult {
  const startItem = itemMap.get(edges[0].from)!;
  const safeBudget =
    Number.isFinite(budgetUnits) && budgetUnits > 0 ? Math.floor(budgetUnits) : 0;

  let currentUnits = safeBudget;
  let allExecutable = safeBudget > 0 && edges.length > 0;
  let totalGold = 0;
  let tradeStepCount = 0;
  let rawMultiplier = 1;
  let bottleneckVolumeEx = Number.POSITIVE_INFINITY;
  let bottleneckStepIndex = 0;

  const steps: SimulatedStep[] = [];
  const stashDust: Array<{ item: Item; amount: number; stepIndex: number }> = [];

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const fromItem = itemMap.get(edge.from)!;
    const toItem = itemMap.get(edge.to)!;
    const stepOverride = overrides?.steps?.[i];

    const baseEdgeMarket: MarketType = normalizeMarketType(edge.market);
    const effectiveMarket: MarketType =
      stepOverride?.market !== undefined
        ? normalizeMarketType(stepOverride.market)
        : baseEdgeMarket;
    const isMarketModified =
      stepOverride?.market !== undefined && effectiveMarket !== baseEdgeMarket;

    const effectiveGive =
      stepOverride?.give !== undefined ? stepOverride.give : edge.instantGive;
    const effectiveGet =
      stepOverride?.get !== undefined ? stepOverride.get : edge.instantGet;
    const hasRateOverride =
      stepOverride?.give !== undefined || stepOverride?.get !== undefined;
    const isRateModified =
      hasRateOverride &&
      (needsUnitNormalization(effectiveGive, effectiveGet) ||
        !ratiosApproximatelyEqual(
          effectiveGive,
          effectiveGet,
          edge.instantGive,
          edge.instantGet
        ));

    const baseGoldFee = resolveBaselineItemGoldFee(
      toItem,
      customGoldFees,
      categoryGoldFees
    );

    const resolvedAngeFee = resolveEffectiveGoldFee(toItem, {
      stepOverrideFee: stepOverride?.goldFeePerUnit,
      userItemGoldFees: customGoldFees,
      categoryGoldFees,
    });

    const effectiveGoldFeePerUnit =
      effectiveMarket === 'ANGE'
        ? Math.max(0, Number.isFinite(resolvedAngeFee) ? Math.round(resolvedAngeFee) : 0)
        : 0;

    const isGoldModified =
      effectiveMarket === 'ANGE' &&
      stepOverride?.goldFeePerUnit !== undefined &&
      Math.round(stepOverride.goldFeePerUnit) !== baseGoldFee;

    if (effectiveMarket === 'TRADE') {
      tradeStepCount += 1;
    }

    if (edge.hourlyVolumeEx < bottleneckVolumeEx) {
      bottleneckVolumeEx = edge.hourlyVolumeEx;
      bottleneckStepIndex = i;
    }

    const rateValid =
      Number.isFinite(effectiveGive) &&
      Number.isFinite(effectiveGet) &&
      effectiveGive > 0 &&
      effectiveGet > 0;

    if (rateValid) {
      rawMultiplier *= effectiveGet / effectiveGive;
    } else {
      rawMultiplier = 0;
    }

    const inputUnits = currentUnits;
    let received = 0;
    let spent = 0;
    let leftover = inputUnits;
    let stepGold = 0;
    let stepExecutable = false;

    if (allExecutable && rateValid && inputUnits > 0) {
      received = Math.floor((inputUnits * effectiveGet) / effectiveGive + EPS);
      if (received > 0) {
        spent = Math.min(
          inputUnits,
          Math.ceil((received * effectiveGive) / effectiveGet - EPS)
        );
        leftover = Math.max(0, inputUnits - spent);
        stepGold =
          effectiveMarket === 'ANGE' ? received * effectiveGoldFeePerUnit : 0;
        stepExecutable = true;
      } else {
        allExecutable = false;
      }
    } else {
      allExecutable = false;
    }

    totalGold += stepGold;

    steps.push({
      stepIndex: i,
      edge,
      fromItem,
      toItem,
      effectiveMarket,
      isMarketModified,
      effectiveGive,
      effectiveGet,
      isRateModified,
      effectiveGoldFeePerUnit,
      isGoldModified,
      inputUnits,
      spent,
      received,
      leftover,
      stepGold,
      executable: stepExecutable,
    });

    if (i >= 1 && leftover > 0 && stepExecutable) {
      stashDust.push({ item: fromItem, amount: leftover, stepIndex: i });
    }

    currentUnits = stepExecutable ? received : 0;
  }

  const leftoverStart = steps[0]?.leftover ?? safeBudget;
  const deployedCapital = steps[0]?.spent ?? 0;
  const finalBaseUnits = allExecutable
    ? (steps[steps.length - 1]?.received ?? 0) + leftoverStart
    : leftoverStart;

  const netProfit = finalBaseUnits - safeBudget;
  const netProfitEx = netProfit * startItem.refPriceEx;
  const realRoiPct = deployedCapital > 0 ? (netProfit / deployedCapital) * 100 : 0;
  const profitPer1kGold = totalGold > 0 ? (netProfit / totalGold) * 1000 : null;
  const profitPer1kGoldEx = totalGold > 0 ? (netProfitEx / totalGold) * 1000 : null;

  const safeBottleneck = Number.isFinite(bottleneckVolumeEx) ? bottleneckVolumeEx : 0;
  const budgetInEx = safeBudget * startItem.refPriceEx;
  const safeLiqPct = clampLiqWarnPct(liqWarnPct);
  const thresholdRatio = safeLiqPct / 100;
  const safeBudgetCapEx = Math.floor(safeBottleneck * thresholdRatio);
  const budgetVolSharePct =
    safeBottleneck > 0 ? (budgetInEx / safeBottleneck) * 100 : 9999;
  const liquidityWarning = budgetInEx > safeBottleneck * thresholdRatio;

  return {
    loopKey: getLoopKey(edges),
    startItem,
    edges,
    stepCount: edges.length,
    budgetUnits: safeBudget,
    budgetInEx,
    deployedCapital,
    leftoverStart,
    finalBaseUnits,
    netProfit,
    netProfitEx,
    realRoiPct,
    totalGold,
    profitPer1kGold,
    profitPer1kGoldEx,
    bottleneckVolumeEx: safeBottleneck,
    bottleneckStepIndex,
    safeBudgetCapEx,
    budgetVolSharePct,
    liquidityWarning,
    executable: allExecutable,
    tradeStepCount,
    rawMultiplier,
    steps,
    stashDust,
  };
}

/**
 * Removes any step or budget overrides that match original snapshot / default values.
 * Returns `undefined` when no effective overrides remain so MODIFIED/EDITED badges clear cleanly.
 */
export function pruneMatchingOverrides(
  overrides: LoopOverrides | undefined,
  edges: MarketEdge[],
  itemMap: Map<string, Item>,
  defaultBudgetUnits: number,
  customGoldFees?: Record<string, number>,
  categoryGoldFees?: Partial<Record<ItemCategory, number>>
): LoopOverrides | undefined {
  if (!overrides) return undefined;

  const cleanedBudget =
    overrides.customBudgetUnits !== undefined &&
    overrides.customBudgetUnits !== defaultBudgetUnits
      ? overrides.customBudgetUnits
      : undefined;

  const cleanedSteps: LoopOverrides['steps'] = {};
  for (const [idxStr, stepOv] of Object.entries(overrides.steps ?? {})) {
    const idx = Number(idxStr);
    const edge = edges[idx];
    if (!edge || !stepOv) continue;

    const toItem = itemMap.get(edge.to);
    const baseGoldFee = toItem
      ? resolveBaselineItemGoldFee(toItem, customGoldFees, categoryGoldFees)
      : 0;

    const baseEdgeMarket = normalizeMarketType(edge.market);
    const nextStepOv: StepOverride = {};
    if (stepOv.market !== undefined) {
      const normalizedOvMarket = normalizeMarketType(stepOv.market);
      if (normalizedOvMarket !== baseEdgeMarket) {
        nextStepOv.market = normalizedOvMarket;
      }
    }
    const effectiveMarket = nextStepOv.market ?? baseEdgeMarket;
    const hasRateOv = stepOv.give !== undefined || stepOv.get !== undefined;
    if (hasRateOv) {
      const candGive = stepOv.give ?? edge.instantGive;
      const candGet = stepOv.get ?? edge.instantGet;
      const keepRateOverride =
        needsUnitNormalization(candGive, candGet) ||
        !ratiosApproximatelyEqual(
          candGive,
          candGet,
          edge.instantGive,
          edge.instantGet
        );
      if (keepRateOverride) {
        if (
          stepOv.give !== undefined &&
          Math.abs(stepOv.give - edge.instantGive) > RATIO_MATCH_EPS
        ) {
          nextStepOv.give = stepOv.give;
        }
        if (
          stepOv.get !== undefined &&
          Math.abs(stepOv.get - edge.instantGet) > RATIO_MATCH_EPS
        ) {
          nextStepOv.get = stepOv.get;
        }
      }
    }
    if (
      effectiveMarket === 'ANGE' &&
      stepOv.goldFeePerUnit !== undefined &&
      Math.round(stepOv.goldFeePerUnit) !== baseGoldFee
    ) {
      nextStepOv.goldFeePerUnit = Math.round(stepOv.goldFeePerUnit);
    }

    if (Object.keys(nextStepOv).length > 0) {
      cleanedSteps[idx] = nextStepOv;
    }
  }

  if (cleanedBudget === undefined && Object.keys(cleanedSteps).length === 0) {
    return undefined;
  }

  return {
    ...(cleanedBudget !== undefined ? { customBudgetUnits: cleanedBudget } : {}),
    steps: cleanedSteps,
  };
}

function getSortableProfitPer1kGold(loop: LoopSimulationResult): number {
  if (loop.totalGold === 0) {
    if (loop.netProfit > 0) return Number.POSITIVE_INFINITY;
    return loop.netProfitEx;
  }
  return loop.profitPer1kGoldEx ?? Number.NEGATIVE_INFINITY;
}

export function sortLoops(
  loops: LoopSimulationResult[],
  sortField: RadarFilters['sortField'],
  sortDirection: RadarFilters['sortDirection']
): LoopSimulationResult[] {
  const dir = sortDirection === 'asc' ? 1 : -1;
  return [...loops].sort((a, b) => {
    let cmp = 0;
    switch (sortField) {
      case 'profitPer1kGold': {
        const va = getSortableProfitPer1kGold(a);
        const vb = getSortableProfitPer1kGold(b);
        if (va === vb) {
          cmp = a.netProfitEx - b.netProfitEx;
        } else {
          cmp = va > vb ? 1 : -1;
        }
        break;
      }
      case 'netProfit':
        cmp = a.netProfitEx - b.netProfitEx;
        break;
      case 'realRoiPct':
        cmp = a.realRoiPct - b.realRoiPct;
        break;
      case 'totalGold':
        cmp = a.totalGold - b.totalGold;
        break;
      case 'bottleneckVolumeEx':
        cmp = a.bottleneckVolumeEx - b.bottleneckVolumeEx;
        break;
    }
    if (cmp !== 0) return cmp * dir;
    if (a.netProfitEx !== b.netProfitEx) return b.netProfitEx - a.netProfitEx;
    return a.loopKey.localeCompare(b.loopKey);
  });
}

export function scanArbitrageLoops(
  graph: GraphIndex,
  filters: RadarFilters,
  customGoldFees?: Record<string, number>,
  loopOverridesMap?: Record<string, LoopOverrides>,
  skipFallbackProbe = false,
  categoryGoldFees?: Partial<Record<ItemCategory, number>>
): ScanResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const { itemMap, adjacency } = graph;
  const minVol = Math.max(0, Number.isFinite(filters.minHourlyVolumeEx) ? filters.minHourlyVolumeEx : 0);
  const maxSteps = filters.maxSteps;
  const safeBudgetEx = Number.isFinite(filters.budgetEx) && filters.budgetEx > 0 ? filters.budgetEx : 0;
  const strategy = normalizeMarketStrategy(filters.marketStrategy);
  const maxTradeSteps =
    strategy === 'ANGE_ONLY'
      ? 0
      : strategy === 'HYBRID_MAX_1_TRADE'
        ? 1
        : Number.POSITIVE_INFINITY;

  // Pre-filter eligible adjacency list for O(1) DFS traversal
  const eligibleAdjacency = new Map<string, MarketEdge[]>();
  let eligibleEdgesCount = 0;

  for (const [fromId, edges] of adjacency.entries()) {
    const fromItem = itemMap.get(fromId);
    if (!fromItem || !filters.enabledCategories[fromItem.category]) continue;

    const filtered: MarketEdge[] = [];
    for (const edge of edges) {
      const toItem = itemMap.get(edge.to);
      if (!toItem || !filters.enabledCategories[toItem.category]) continue;
      if (edge.hourlyVolumeEx < minVol) continue;
      if (strategy === 'ANGE_ONLY' && normalizeMarketType(edge.market) === 'TRADE') continue;
      if (edge.instantGive <= 0 || edge.instantGet <= 0) continue;
      filtered.push(edge);
      eligibleEdgesCount += 1;
    }
    if (filtered.length > 0) {
      eligibleAdjacency.set(fromId, filtered);
    }
  }

  let cyclesInspected = 0;
  let cyclesPrunedByMultiplier = 0;
  let cyclesSkippedByBudget = 0;
  let cyclesFilteredOut = 0;
  let blockedByBudgetCount = 0;
  const blockedBaseCurrencyIds: string[] = [];
  let hiddenByMaxGoldCount = 0;
  let hiddenByUnprofitableCount = 0;
  let hiddenByLiqWarnCount = 0;

  const discovered: LoopSimulationResult[] = [];
  const seenKeys = new Set<string>();
  const searchTerms = filters.routeSearch
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  for (const startId of filters.selectedBaseCurrencies) {
    const startItem = itemMap.get(startId);
    if (!startItem || !filters.enabledCategories[startItem.category]) continue;

    const baseBudgetUnits =
      startItem.refPriceEx > 0 ? Math.floor(safeBudgetEx / startItem.refPriceEx) : 0;

    if (baseBudgetUnits < 1) {
      cyclesSkippedByBudget += 1;
      blockedByBudgetCount += 1;
      blockedBaseCurrencyIds.push(startId);
      continue;
    }

    const pathEdges: MarketEdge[] = [];
    const visitedIntermediates = new Set<string>();

    const dfs = (
      currentId: string,
      depth: number,
      tradeCount: number,
      prod: number
    ) => {
      const outgoing = eligibleAdjacency.get(currentId);
      if (!outgoing) return;

      for (let i = 0; i < outgoing.length; i++) {
        const edge = outgoing[i];
        const nextTradeCount = tradeCount + (edge.market === 'TRADE' ? 1 : 0);
        if (nextTradeCount > maxTradeSteps) continue;

        const nextProd = prod * (edge.instantGet / edge.instantGive);

        if (edge.to === startId) {
          if (depth >= 2) {
            cyclesInspected += 1;
            pathEdges.push(edge);
            const key = getLoopKey(pathEdges);
            const loopOverride = loopOverridesMap?.[key];
            const hasManualRateOverride = Boolean(
              loopOverride &&
                Object.values(loopOverride.steps).some(
                  (s) => s.give !== undefined || s.get !== undefined
                )
            );

            if (nextProd <= 1.0 && !hasManualRateOverride) {
              cyclesPrunedByMultiplier += 1;
            } else if (!seenKeys.has(key)) {
              seenKeys.add(key);
              const effectiveBudget =
                loopOverride?.customBudgetUnits !== undefined
                  ? loopOverride.customBudgetUnits
                  : baseBudgetUnits;

              const sim = simulateLoop({
                edges: [...pathEdges],
                itemMap,
                budgetUnits: effectiveBudget,
                customGoldFees,
                categoryGoldFees,
                overrides: loopOverride,
                liqWarnPct: filters.liqWarnPct,
              });

              let keep = true;
              if (filters.profitableOnly && (!sim.executable || sim.netProfit <= 0)) {
                keep = false;
                if (!sim.executable) {
                  blockedByBudgetCount += 1;
                } else {
                  hiddenByUnprofitableCount += 1;
                }
              }

              let matchesSearch = true;
              if (searchTerms.length > 0) {
                const routeHaystack = [
                  sim.startItem.name,
                  sim.startItem.shortName,
                  ...sim.steps.map(
                    (s) =>
                      `${s.toItem.name} ${s.toItem.shortName} ${s.effectiveMarket}`
                  ),
                ]
                  .join(' ')
                  .toLowerCase();
                for (const term of searchTerms) {
                  if (!routeHaystack.includes(term)) {
                    matchesSearch = false;
                    break;
                  }
                }
              }

              if (keep && !matchesSearch) {
                keep = false;
              }
              if (
                keep &&
                filters.maxGold !== null &&
                Number.isFinite(filters.maxGold) &&
                sim.totalGold > filters.maxGold
              ) {
                keep = false;
                hiddenByMaxGoldCount += 1;
              }
              if (keep && filters.hideLiquidityWarnings && sim.liquidityWarning) {
                keep = false;
                hiddenByLiqWarnCount += 1;
              }

              if (keep) {
                discovered.push(sim);
              } else {
                cyclesFilteredOut += 1;
              }
            }
            pathEdges.pop();
          }
          continue;
        }

        if (depth < maxSteps && !visitedIntermediates.has(edge.to)) {
          visitedIntermediates.add(edge.to);
          pathEdges.push(edge);
          dfs(edge.to, depth + 1, nextTradeCount, nextProd);
          pathEdges.pop();
          visitedIntermediates.delete(edge.to);
        }
      }
    };

    dfs(startId, 1, 0, 1);
  }

  let hiddenByMinLiqCount = 0;
  if (!skipFallbackProbe && discovered.length === 0 && minVol > 10) {
    const probe = scanArbitrageLoops(
      graph,
      { ...filters, minHourlyVolumeEx: 10 },
      customGoldFees,
      loopOverridesMap,
      true,
      categoryGoldFees
    );
    hiddenByMinLiqCount = probe.loops.length;
  }

  const sorted = sortLoops(discovered, filters.sortField, filters.sortDirection);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const diagnostics: EngineDiagnostics = {
    totalItems: itemMap.size,
    totalEdges: graph.edgeMap.size,
    eligibleEdges: eligibleEdgesCount,
    cyclesInspected,
    cyclesPrunedByMultiplier,
    cyclesSkippedByBudget,
    cyclesFilteredOut,
    matchingLoops: sorted.length,
    calcTimeMs: Number((t1 - t0).toFixed(2)),
    blockedByBudgetCount,
    blockedBaseCurrencyIds,
    hiddenByMinLiqCount,
    hiddenByMaxGoldCount,
    hiddenByUnprofitableCount,
    hiddenByLiqWarnCount,
  };

  return { loops: sorted, diagnostics };
}
