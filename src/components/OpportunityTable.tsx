import React, { useCallback, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw, SearchX } from 'lucide-react';
import type {
  EngineDiagnostics,
  LoopOverrides,
  LoopSimulationResult,
  RadarFilters,
  SortDirection,
  SortField,
} from '../types/market';
import {
  formatInt,
  formatProfitPer1kGold,
  formatSignedInt,
} from '../utils/formatters';
import { FloatingTooltip } from './FloatingTooltip';
import { HelpTooltip } from './HelpTooltip';
import {
  OpportunityRow,
  type NormalizedMetricKind,
} from './OpportunityRow';

interface OpportunityTableProps {
  loops: LoopSimulationResult[];
  diagnostics: EngineDiagnostics;
  filters: RadarFilters;
  divineRefPriceEx: number;
  selectedLoopKey: string | null;
  pinnedSet: Set<string>;
  loopOverridesMap: Record<string, LoopOverrides>;
  sortField: SortField;
  sortDirection: SortDirection;
  isRefreshing: boolean;
  onChangeSort: (field: SortField) => void;
  onSelectLoop: (loopKey: string) => void;
  onTogglePin: (loopKey: string) => void;
  onResetFilters: () => void;
  onQuickFixBudget: (budgetEx: number) => void;
  onQuickFixMinLiq: (minLiq: number) => void;
  onQuickClearMaxGold: () => void;
}

export const OpportunityTable: React.FC<OpportunityTableProps> = ({
  loops,
  diagnostics,
  filters,
  divineRefPriceEx,
  selectedLoopKey,
  pinnedSet,
  loopOverridesMap,
  sortField,
  sortDirection,
  isRefreshing,
  onChangeSort,
  onSelectLoop,
  onTogglePin,
  onResetFilters,
  onQuickFixBudget,
  onQuickFixMinLiq,
  onQuickClearMaxGold,
}) => {
  const [liqTip, setLiqTip] = useState<{
    loop: LoopSimulationResult;
    rect: DOMRect;
  } | null>(null);

  const [normTip, setNormTip] = useState<{
    kind: NormalizedMetricKind;
    loop: LoopSimulationResult;
    rect: DOMRect;
  } | null>(null);

  const handleShowLiqTip = useCallback(
    (loop: LoopSimulationResult, rect: DOMRect) => {
      setLiqTip({ loop, rect });
    },
    []
  );

  const handleHideLiqTip = useCallback(() => {
    setLiqTip(null);
  }, []);

  const handleShowNormTip = useCallback(
    (
      kind: NormalizedMetricKind,
      loop: LoopSimulationResult,
      rect: DOMRect
    ) => {
      setNormTip({ kind, loop, rect });
    },
    []
  );

  const handleHideNormTip = useCallback(() => {
    setNormTip(null);
  }, []);

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-[#4b5568]" />;
    }
    return sortDirection === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-[#d99a38]" />
    ) : (
      <ArrowUp className="w-3 h-3 text-[#d99a38]" />
    );
  };

  return (
    <section
      aria-label="Opportunity Radar Table"
      className="rounded-md border border-[#232836] bg-[#11141b] overflow-hidden"
    >
      {/* Section Header matching ExileWeight BASE MODS bar */}
      <div className="px-3.5 py-2 bg-[#141822] border-b border-[#232836] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-xs font-bold tracking-[0.08em] text-[#d99a38] uppercase whitespace-nowrap">
            OPPORTUNITY RADAR
          </h1>
          <span className="num text-[11px] text-[#8b95a8] whitespace-nowrap">
            {loops.length} {loops.length === 1 ? 'loop' : 'loops'}
          </span>
        </div>
        <span className="text-[11px] text-[#647084] hidden sm:inline whitespace-nowrap">
          Click any row to open exact integer Chain Calculator
        </span>
      </div>

      {/* Loading State */}
      {isRefreshing ? (
        <div className="p-4 space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-9 rounded bg-[#161a23] animate-pulse border border-[#1f2430]"
            />
          ))}
        </div>
      ) : loops.length === 0 ? (
        /* Smart Actionable Empty State */
        (() => {
          const divineSelected = filters.selectedBaseCurrencies.includes('divine');
          const divineBlocked =
            divineSelected &&
            divineRefPriceEx > 0 &&
            filters.budgetEx < divineRefPriceEx;
          const twoDivEx = Math.max(100, Math.ceil(2 * divineRefPriceEx));
          const hiddenByMinLiq = diagnostics.hiddenByMinLiqCount ?? 0;
          const hiddenByMaxGold = diagnostics.hiddenByMaxGoldCount ?? 0;
          const blockedByBudget = diagnostics.blockedByBudgetCount ?? 0;
          const hiddenByLiqWarn = diagnostics.hiddenByLiqWarnCount ?? 0;

          const hints: Array<{
            id: string;
            message: string;
            actionLabel?: string;
            onAction?: () => void;
          }> = [];

          if (divineBlocked) {
            hints.push({
              id: 'divine-budget',
              message: `Current budget (${formatInt(filters.budgetEx)} Ex) is below 1 Divine (${formatInt(Math.round(divineRefPriceEx))} Ex) — Divine loops are blocked.`,
              actionLabel: `Set Budget to 2 Div (~${formatInt(twoDivEx)} Ex)`,
              onAction: () => onQuickFixBudget(twoDivEx),
            });
          } else if (blockedByBudget > 0) {
            const suggestedBudget = Math.max(
              300,
              Math.ceil(filters.budgetEx * 2 || twoDivEx)
            );
            hints.push({
              id: 'generic-budget',
              message: `${blockedByBudget} candidate ${blockedByBudget === 1 ? 'loop was' : 'loops were'} blocked by integer flooring at your current budget (${formatInt(filters.budgetEx)} Ex).`,
              actionLabel: `Raise Budget to ${formatInt(suggestedBudget)} Ex`,
              onAction: () => onQuickFixBudget(suggestedBudget),
            });
          }

          if (hiddenByMinLiq > 0 && filters.minHourlyVolumeEx > 10) {
            hints.push({
              id: 'min-liq',
              message: `${hiddenByMinLiq} profitable ${hiddenByMinLiq === 1 ? 'loop' : 'loops'} hidden by Min Liq. (${formatInt(filters.minHourlyVolumeEx)} Ex/h).`,
              actionLabel: 'Lower Min Liq to 10',
              onAction: () => onQuickFixMinLiq(10),
            });
          }

          if (hiddenByMaxGold > 0 && filters.maxGold !== null) {
            hints.push({
              id: 'max-gold',
              message: `${hiddenByMaxGold} ${hiddenByMaxGold === 1 ? 'loop' : 'loops'} hidden by Max Gold limit (${formatInt(filters.maxGold)}g).`,
              actionLabel: 'Clear Max Gold',
              onAction: onQuickClearMaxGold,
            });
          }

          if (hiddenByLiqWarn > 0 && filters.hideLiquidityWarnings) {
            hints.push({
              id: 'liq-warn',
              message: `${hiddenByLiqWarn} profitable ${hiddenByLiqWarn === 1 ? 'loop' : 'loops'} hidden by Hide Liq. Warn (budget > ${filters.liqWarnPct}% hourly flow).`,
            });
          }

          return (
            <div
              data-testid="empty-state-diagnostics"
              className="py-10 px-6 text-center flex flex-col items-center gap-3"
            >
              <div className="w-9 h-9 rounded-md border border-[#232836] bg-[#161a23] flex items-center justify-center text-[#647084]">
                <SearchX className="w-4 h-4" />
              </div>
              <div className="text-sm font-medium text-[#e5e7eb]">
                No arbitrage loops match your current filters
              </div>

              {hints.length > 0 ? (
                <div className="w-full max-w-xl space-y-2 text-left">
                  {hints.map((hint) => (
                    <div
                      key={hint.id}
                      className="rounded border border-[#262d3d] bg-[#141822] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="text-xs text-[#cbd5e1] leading-snug">
                        {hint.message}
                      </span>
                      {hint.actionLabel && hint.onAction && (
                        <button
                          type="button"
                          onClick={hint.onAction}
                          className="px-2.5 py-1 rounded border border-[#1d5869] bg-[#0e2229] hover:bg-[#13303a] text-[#7dd3fc] text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                        >
                          {hint.actionLabel}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#8b95a8] max-w-md">
                  Try increasing your Budget, lowering Min Liq. (Ex/h), enabling
                  more Item Categories or Base Currencies, or switching Market
                  Strategy to Hybrid / Any.
                </p>
              )}

              <button
                type="button"
                onClick={onResetFilters}
                className="mt-1 px-3 py-1.5 rounded border border-[#6e4e1c] bg-[#1a160e] hover:bg-[#241d11] text-[#e8b04b] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters to Default</span>
              </button>
            </div>
          );
        })()
      ) : (
        /* Populated Table */
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#232836] bg-[#0f1218] text-[11px] font-semibold text-[#8b95a8]">
                <th className="py-2 pl-3.5 pr-2 whitespace-nowrap">
                  <HelpTooltip tooltipKey="col_route" placement="bottom">
                    <span className="cursor-help">Route</span>
                  </HelpTooltip>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <HelpTooltip tooltipKey="col_budget_used" placement="bottom">
                    <span className="cursor-help">Budget Used</span>
                  </HelpTooltip>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <HelpTooltip tooltipKey="col_net_profit" placement="bottom">
                    <button
                      type="button"
                      onClick={() => onChangeSort('netProfit')}
                      className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                    >
                      <span>Net Profit</span>
                      {renderSortIcon('netProfit')}
                    </button>
                  </HelpTooltip>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <HelpTooltip tooltipKey="col_roi" placement="bottom">
                    <button
                      type="button"
                      onClick={() => onChangeSort('realRoiPct')}
                      className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                    >
                      <span>ROI %</span>
                      {renderSortIcon('realRoiPct')}
                    </button>
                  </HelpTooltip>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <HelpTooltip tooltipKey="col_gold_cost" placement="bottom">
                    <button
                      type="button"
                      onClick={() => onChangeSort('totalGold')}
                      className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                    >
                      <span>Gold Cost</span>
                      {renderSortIcon('totalGold')}
                    </button>
                  </HelpTooltip>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <HelpTooltip
                    tooltipKey="col_profit_per_1k_gold"
                    placement="bottom"
                  >
                    <button
                      type="button"
                      onClick={() => onChangeSort('profitPer1kGold')}
                      className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                    >
                      <span>Profit / 1k Gold</span>
                      {renderSortIcon('profitPer1kGold')}
                    </button>
                  </HelpTooltip>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <HelpTooltip
                    entry={{
                      title: 'Bottleneck Liquidity (Ex/h)',
                      description: `Lowest estimated hourly volume (Ex/h) across all hops in the chain. Warns when budget exceeds ${filters.liqWarnPct}% of hourly flow.`,
                    }}
                    placement="bottom"
                  >
                    <button
                      type="button"
                      onClick={() => onChangeSort('bottleneckVolumeEx')}
                      className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                    >
                      <span>Liquidity</span>
                      {renderSortIcon('bottleneckVolumeEx')}
                    </button>
                  </HelpTooltip>
                </th>
                <th className="py-2 pl-1 pr-3 w-[36px]" aria-label="Pin" />
              </tr>
            </thead>
            <tbody>
              {loops.map((loop) => {
                const ov = loopOverridesMap[loop.loopKey];
                const isModified = Boolean(
                  ov &&
                    (ov.customBudgetUnits !== undefined ||
                      Object.keys(ov.steps).length > 0)
                );
                return (
                  <OpportunityRow
                    key={loop.loopKey}
                    loop={loop}
                    isSelected={selectedLoopKey === loop.loopKey}
                    isPinned={pinnedSet.has(loop.loopKey)}
                    isModified={isModified}
                    onSelect={onSelectLoop}
                    onTogglePin={onTogglePin}
                    onShowLiquidityTip={handleShowLiqTip}
                    onHideLiquidityTip={handleHideLiqTip}
                    onShowNormTip={handleShowNormTip}
                    onHideNormTip={handleHideNormTip}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Liquidity Warning Floating Tooltip */}
      <FloatingTooltip
        anchorRect={liqTip?.rect ?? null}
        placement="left"
        maxWidth={320}
      >
        {liqTip &&
          (() => {
            const bottleneckStep =
              liqTip.loop.steps[liqTip.loop.bottleneckStepIndex] ??
              liqTip.loop.steps[0];
            const shareRounded = Math.round(liqTip.loop.budgetVolSharePct);
            return (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#f87171]">
                  Liquidity Slippage Risk
                </div>
                <p className="text-[11px] text-[#cbd5e1] leading-snug">
                  Your budget ({formatInt(liqTip.loop.budgetInEx)} Ex) is{' '}
                  <span className="num font-semibold text-[#f87171]">
                    {shareRounded}%
                  </span>{' '}
                  of this loop’s weakest hourly volume (
                  {formatInt(liqTip.loop.bottleneckVolumeEx)} Ex/h) — above your{' '}
                  <span className="num font-semibold text-[#f3d18d]">
                    {filters.liqWarnPct}%
                  </span>{' '}
                  limit.
                </p>
                <div className="rounded-r border-l-2 border-[#f87171]/70 bg-[#0a0c11] px-2 py-1.5 space-y-0.5 text-[10.5px]">
                  <div className="text-[#cbd5e1]">
                    Safe single-batch budget at{' '}
                    <span className="num">{filters.liqWarnPct}%</span>: up to{' '}
                    <span className="num font-semibold text-[#4ade80]">
                      {formatInt(liqTip.loop.safeBudgetCapEx)} Ex
                    </span>
                  </div>
                  {bottleneckStep && (
                    <div className="text-[#94a3b8]">
                      Bottleneck step:{' '}
                      <span className="text-[#e5e7eb] font-medium">
                        {bottleneckStep.fromItem.name} →{' '}
                        {bottleneckStep.toItem.name}
                      </span>
                    </div>
                  )}
                </div>
                <p className="text-[10px] text-[#94a3b8] leading-snug">
                  Buying all at once may move the price against you. Split into
                  smaller orders or raise &quot;Liq. Warn %&quot; in Quick
                  Filters.
                </p>
              </div>
            );
          })()}
      </FloatingTooltip>

      {/* Normalized Exalted Equivalent Tooltip for Non-Exalted Metrics */}
      <FloatingTooltip
        anchorRect={normTip?.rect ?? null}
        placement="top"
        maxWidth={300}
      >
        {normTip && (
          <div className="space-y-1">
            <div className="text-[11px] font-medium text-[#e5e7eb] num">
              Normalized for sorting:{' '}
              <span className="font-semibold text-[#e8b04b]">
                {normTip.kind === 'netProfit'
                  ? `≈ ${formatSignedInt(normTip.loop.netProfitEx)} Ex`
                  : normTip.loop.totalGold === 0 && normTip.loop.netProfit > 0
                    ? '0g (∞)'
                    : `≈ ${formatProfitPer1kGold(
                        normTip.loop.profitPer1kGoldEx,
                        normTip.loop.totalGold,
                        normTip.loop.netProfit,
                        'Ex'
                      )}`}
              </span>
            </div>
            <div className="text-[10px] num text-[#94a3b8]">
              (at 1 {normTip.loop.startItem.shortName} ={' '}
              {formatInt(normTip.loop.startItem.refPriceEx)} Ex)
            </div>
          </div>
        )}
      </FloatingTooltip>
    </section>
  );
};
