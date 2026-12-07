import React, { useCallback, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw, SearchX } from 'lucide-react';
import type {
  LoopOverrides,
  LoopSimulationResult,
  SortDirection,
  SortField,
} from '../types/market';
import {
  formatInt,
  formatProfitPer1kGold,
  formatSignedInt,
} from '../utils/formatters';
import { FloatingTooltip } from './FloatingTooltip';
import {
  OpportunityRow,
  type NormalizedMetricKind,
} from './OpportunityRow';

interface OpportunityTableProps {
  loops: LoopSimulationResult[];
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
}

export const OpportunityTable: React.FC<OpportunityTableProps> = ({
  loops,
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
        /* Empty State */
        <div className="py-12 px-6 text-center flex flex-col items-center gap-2.5">
          <div className="w-9 h-9 rounded-md border border-[#232836] bg-[#161a23] flex items-center justify-center text-[#647084]">
            <SearchX className="w-4 h-4" />
          </div>
          <div className="text-sm font-medium text-[#e5e7eb]">
            No arbitrage loops match your current filters
          </div>
          <p className="text-xs text-[#8b95a8] max-w-md">
            Try increasing your Budget, lowering Min Liq. (Ex/h), enabling more Item Categories or Base Currencies, or switching Market Strategy to Hybrid / Any.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-1 px-3 py-1.5 rounded border border-[#6e4e1c] bg-[#1a160e] hover:bg-[#241d11] text-[#e8b04b] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Filters to Default</span>
          </button>
        </div>
      ) : (
        /* Populated Table */
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#232836] bg-[#0f1218] text-[11px] font-semibold text-[#8b95a8]">
                <th className="py-2 pl-3.5 pr-2 whitespace-nowrap">Route</th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  Budget Used
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onChangeSort('netProfit')}
                    className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                  >
                    <span>Net Profit</span>
                    {renderSortIcon('netProfit')}
                  </button>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onChangeSort('realRoiPct')}
                    className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                  >
                    <span>ROI %</span>
                    {renderSortIcon('realRoiPct')}
                  </button>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onChangeSort('totalGold')}
                    className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                  >
                    <span>Gold Cost</span>
                    {renderSortIcon('totalGold')}
                  </button>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onChangeSort('profitPer1kGold')}
                    className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                  >
                    <span>Profit / 1k Gold</span>
                    {renderSortIcon('profitPer1kGold')}
                  </button>
                </th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onChangeSort('bottleneckVolumeEx')}
                    className="inline-flex items-center gap-1 hover:text-[#e5e7eb] cursor-pointer"
                  >
                    <span>Liquidity</span>
                    {renderSortIcon('bottleneckVolumeEx')}
                  </button>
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
        maxWidth={260}
      >
        {liqTip && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[#f87171]">
              Liquidity Slippage Risk
            </div>
            <p className="text-[11px] text-[#cbd5e1] leading-relaxed">
              Budget exceeds 20% of hourly volume on tightest step.
            </p>
            <div className="pt-1 border-t border-[#232836] text-[10px] num text-[#94a3b8]">
              Budget: {formatInt(liqTip.loop.budgetInEx)} Ex · 20% cap:{' '}
              {formatInt(liqTip.loop.bottleneckVolumeEx * 0.2)} Ex (vol{' '}
              {formatInt(liqTip.loop.bottleneckVolumeEx)} Ex/h)
            </div>
          </div>
        )}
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
