import React from 'react';
import { AlertTriangle, ArrowRight, Pin } from 'lucide-react';
import type { LoopSimulationResult } from '../types/market';
import {
  formatGold,
  formatInt,
  formatPct,
  formatProfitPer1kGold,
  formatSignedInt,
  formatVolumeEx,
} from '../utils/formatters';
import { ItemIcon } from './ItemIcon';

export type NormalizedMetricKind = 'netProfit' | 'profitPer1kGold';

interface OpportunityRowProps {
  loop: LoopSimulationResult;
  isSelected: boolean;
  isPinned: boolean;
  isModified: boolean;
  onSelect: (loopKey: string) => void;
  onTogglePin: (loopKey: string) => void;
  onShowLiquidityTip: (loop: LoopSimulationResult, rect: DOMRect) => void;
  onHideLiquidityTip: () => void;
  onShowNormTip: (
    kind: NormalizedMetricKind,
    loop: LoopSimulationResult,
    rect: DOMRect
  ) => void;
  onHideNormTip: () => void;
}

export const OpportunityRow = React.memo<OpportunityRowProps>(
  ({
    loop,
    isSelected,
    isPinned,
    isModified,
    onSelect,
    onTogglePin,
    onShowLiquidityTip,
    onHideLiquidityTip,
    onShowNormTip,
    onHideNormTip,
  }) => {
    const handleRowClick = () => {
      const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
      if (sel && sel.trim().length > 0) return;
      onSelect(loop.loopKey);
    };

    const unit = loop.startItem.shortName;
    const isNonExalted = loop.startItem.id !== 'exalted';
    const isProfitable = loop.executable && loop.netProfit > 0;
    const isZeroGoldProfit = loop.totalGold === 0 && loop.netProfit > 0;

    return (
      <tr
        onClick={handleRowClick}
        className={`border-b border-[#1b202b] transition-colors cursor-pointer ${
          isSelected
            ? 'bg-[#1d1911] hover:bg-[#231d13]'
            : 'bg-[#11141b] hover:bg-[#171c26]'
        }`}
      >
        {/* Route Visual Chain */}
        <td className="py-2.5 pl-3.5 pr-2 align-middle">
          <div className="flex flex-wrap items-center gap-1 text-xs leading-snug">
            <span className="inline-flex items-center gap-1 font-semibold text-[#f3f4f6] whitespace-nowrap">
              <ItemIcon item={loop.startItem} />
              <span>{loop.startItem.shortName}</span>
            </span>
            {loop.steps.map((step) => (
              <React.Fragment key={step.stepIndex}>
                <ArrowRight className="w-3 h-3 text-[#4b5568] shrink-0" />
                <span
                  className={`inline-flex items-center justify-center w-[42px] py-0.5 rounded text-[9px] font-bold tracking-wider border shrink-0 ${
                    step.effectiveMarket === 'ANGE'
                      ? 'bg-[#241c0e] border-[#6e4e1c] text-[#e8b04b]'
                      : 'bg-[#0e2229] border-[#1d5869] text-[#56c8e0]'
                  }`}
                >
                  {step.effectiveMarket}
                </span>
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap ${
                    step.stepIndex === loop.steps.length - 1
                      ? 'font-semibold text-[#f3f4f6]'
                      : 'text-[#cbd5e1]'
                  }`}
                >
                  <ItemIcon item={step.toItem} />
                  <span>
                    {step.stepIndex === loop.steps.length - 1
                      ? step.toItem.shortName
                      : step.toItem.name}
                  </span>
                </span>
              </React.Fragment>
            ))}

            {loop.stepCount === 4 && (
              <span className="ml-1 px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider bg-[#161b2e] border border-[#2f3d6e] text-[#818cf8] whitespace-nowrap">
                4-STEP
              </span>
            )}
            {isModified && (
              <span className="ml-1 px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider bg-[#0e2229] border border-[#1d5869] text-[#56c8e0] whitespace-nowrap">
                EDITED
              </span>
            )}
          </div>
        </td>

        {/* Budget Used */}
        <td className="py-2.5 px-2.5 text-right num text-xs text-[#cbd5e1] whitespace-nowrap">
          <span className="text-[#e5e7eb]">{formatInt(loop.deployedCapital)}</span>
          <span className="text-[#647084]">
            {' '}
            / {formatInt(loop.budgetUnits)} {unit}
          </span>
        </td>

        {/* Net Profit */}
        <td className="py-2.5 px-2.5 text-right num text-xs font-bold whitespace-nowrap">
          {!loop.executable ? (
            <span className="text-[#f87171]">0 {unit} (Blocked)</span>
          ) : (
            <span
              data-testid={isNonExalted ? 'non-ex-net-profit' : undefined}
              onMouseEnter={
                isNonExalted
                  ? (e) =>
                      onShowNormTip(
                        'netProfit',
                        loop,
                        e.currentTarget.getBoundingClientRect()
                      )
                  : undefined
              }
              onMouseLeave={isNonExalted ? onHideNormTip : undefined}
              className={`${
                isProfitable
                  ? 'text-[#4ade80]'
                  : loop.netProfit < 0
                    ? 'text-[#f87171]'
                    : 'text-[#8b95a8]'
              } ${
                isNonExalted
                  ? 'cursor-help underline decoration-dotted decoration-[#4b5568] underline-offset-2'
                  : ''
              }`}
            >
              {formatSignedInt(loop.netProfit)} {unit}
            </span>
          )}
        </td>

        {/* ROI % */}
        <td className="py-2.5 px-2.5 text-right num text-xs font-medium whitespace-nowrap">
          <span
            className={
              isProfitable
                ? 'text-[#4ade80]'
                : loop.realRoiPct < 0
                  ? 'text-[#f87171]'
                  : 'text-[#8b95a8]'
            }
          >
            {formatPct(loop.realRoiPct)}
          </span>
        </td>

        {/* Gold Cost */}
        <td className="py-2.5 px-2.5 text-right num text-xs whitespace-nowrap">
          <span
            className={
              loop.totalGold === 0 ? 'text-[#56c8e0] font-medium' : 'text-[#e5c07b]'
            }
          >
            {formatGold(loop.totalGold)}
          </span>
        </td>

        {/* Profit / 1k Gold */}
        <td className="py-2.5 px-2.5 text-right num text-xs font-medium whitespace-nowrap">
          <span
            data-testid={isNonExalted ? 'non-ex-profit-per-1k' : undefined}
            onMouseEnter={
              isNonExalted
                ? (e) =>
                    onShowNormTip(
                      'profitPer1kGold',
                      loop,
                      e.currentTarget.getBoundingClientRect()
                    )
                : undefined
            }
            onMouseLeave={isNonExalted ? onHideNormTip : undefined}
            className={`${
              isZeroGoldProfit
                ? 'text-[#56c8e0] font-semibold'
                : isProfitable
                  ? 'text-[#e5e7eb]'
                  : 'text-[#8b95a8]'
            } ${
              isNonExalted
                ? 'cursor-help underline decoration-dotted decoration-[#4b5568] underline-offset-2'
                : ''
            }`}
          >
            {formatProfitPer1kGold(
              loop.profitPer1kGold,
              loop.totalGold,
              loop.netProfit,
              unit
            )}
          </span>
        </td>

        {/* Liquidity */}
        <td className="py-2.5 px-2.5 text-right num text-xs whitespace-nowrap">
          <div className="inline-flex items-center justify-end gap-1.5">
            <span
              className={
                loop.liquidityWarning ? 'text-[#fbbf24]' : 'text-[#94a3b8]'
              }
            >
              {formatVolumeEx(loop.bottleneckVolumeEx)}
            </span>
            <span className="inline-flex w-4 justify-center">
              {loop.liquidityWarning && (
                <button
                  type="button"
                  aria-label="Liquidity warning details"
                  onClick={(e) => e.stopPropagation()}
                  onMouseEnter={(e) =>
                    onShowLiquidityTip(loop, e.currentTarget.getBoundingClientRect())
                  }
                  onMouseLeave={onHideLiquidityTip}
                  className="text-[#f87171] hover:text-[#fca5a5] cursor-help"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          </div>
        </td>

        {/* Pin Action */}
        <td className="py-2.5 pl-1 pr-3 text-right whitespace-nowrap w-[36px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(loop.loopKey);
            }}
            aria-label={isPinned ? 'Unpin loop' : 'Pin loop'}
            title={isPinned ? 'Unpin loop' : 'Pin loop'}
            className={`p-1 rounded border transition-colors cursor-pointer ${
              isPinned
                ? 'border-[#6e4e1c] bg-[#241c0e] text-[#e8b04b]'
                : 'border-transparent text-[#525c70] hover:text-[#cbd5e1] hover:border-[#232836] hover:bg-[#161a23]'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
        </td>
      </tr>
    );
  }
);

OpportunityRow.displayName = 'OpportunityRow';
