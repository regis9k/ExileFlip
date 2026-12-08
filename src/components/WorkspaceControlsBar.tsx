import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Pin,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { Item, LoopSimulationResult } from '../types/market';
import { formatPct, formatSignedInt } from '../utils/formatters';
import { HelpTooltip } from './HelpTooltip';
import { ItemIcon } from './ItemIcon';

interface WorkspaceControlsBarProps {
  baseCurrencies: Item[];
  selectedBaseCurrencies: string[];
  routeSearch: string;
  pinnedAndEditedLoops: Array<{
    loop: LoopSimulationResult;
    isPinned: boolean;
    isModified: boolean;
  }>;
  onToggleBaseCurrency: (itemId: string) => void;
  onChangeRouteSearch: (value: string) => void;
  onOpenLoop: (loopKey: string) => void;
  onTogglePin: (loopKey: string) => void;
  onResetLoopOverrides: (loopKey: string) => void;
  onClearAllPinnedAndEdited: () => void;
}

const PRIMARY_BASE_IDS = new Set(['exalted', 'divine']);

export const WorkspaceControlsBar: React.FC<WorkspaceControlsBarProps> = ({
  baseCurrencies,
  selectedBaseCurrencies,
  routeSearch,
  pinnedAndEditedLoops,
  onToggleBaseCurrency,
  onChangeRouteSearch,
  onOpenLoop,
  onTogglePin,
  onResetLoopOverrides,
  onClearAllPinnedAndEdited,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [pinnedStripExpanded, setPinnedStripExpanded] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [dropdownOpen]);

  const selectedSet = new Set(selectedBaseCurrencies);
  const primaryBases = baseCurrencies.filter((i) => PRIMARY_BASE_IDS.has(i.id));
  const optionalBases = baseCurrencies.filter(
    (i) => !PRIMARY_BASE_IDS.has(i.id)
  );
  const activeOptionalCount = optionalBases.filter((i) =>
    selectedSet.has(i.id)
  ).length;

  return (
    <div className="space-y-2.5">
      {/* Row 1: Base Currencies + Filter Route/Item */}
      <div className="rounded-md border border-[#232836] bg-[#12151c] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Base Currencies (Start & End) */}
        <div className="flex flex-wrap items-center gap-2">
          <HelpTooltip tooltipKey="ws_base_currencies" placement="bottom">
            <span className="text-[11px] font-medium text-[#8b95a8] whitespace-nowrap mr-0.5 cursor-help">
              Base Currencies:
            </span>
          </HelpTooltip>

          {primaryBases.map((item) => {
            const active = selectedSet.has(item.id);
            return (
              <HelpTooltip
                key={item.id}
                tooltipKey={
                  item.id === 'exalted' ? 'ws_base_exalted' : 'ws_base_divine'
                }
                placement="bottom"
              >
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleBaseCurrency(item.id)}
                  className={`min-w-[86px] py-1 px-2.5 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                      : 'border-[#232836] bg-[#161a23] text-[#8b95a8] hover:text-[#e5e7eb] hover:border-[#343c52]'
                  }`}
                >
                  <ItemIcon item={item} />
                  <span>{item.id === 'exalted' ? 'Exalted' : 'Divine'}</span>
                </button>
              </HelpTooltip>
            );
          })}

          {/* Custom Dark Dropdown for Optional Base Currencies */}
          <div className="relative" ref={dropdownRef}>
            <HelpTooltip tooltipKey="ws_base_other" placement="bottom">
              <button
                type="button"
                aria-expanded={dropdownOpen}
                aria-haspopup="listbox"
                onClick={() => setDropdownOpen((v) => !v)}
                className={`py-1 px-2.5 rounded border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  activeOptionalCount > 0 || dropdownOpen
                    ? 'border-[#374156] bg-[#181d29] text-[#e5e7eb]'
                    : 'border-[#232836] bg-[#161a23] text-[#94a3b8] hover:text-[#e5e7eb] hover:border-[#343c52]'
                }`}
              >
                <span>+ Other Base Currencies</span>
                {activeOptionalCount > 0 && (
                  <span className="num text-[11px] font-bold text-[#e8b04b]">
                    ({activeOptionalCount})
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#647084] transition-transform ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </HelpTooltip>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="Optional base currencies"
                className="absolute left-0 top-full mt-1.5 w-64 rounded-md border border-[#343c52] bg-[#131722] shadow-2xl shadow-black/80 py-1.5 z-30"
              >
                <div className="px-3 py-1 border-b border-[#1f2430] text-[10px] text-[#647084] flex items-center justify-between">
                  <span>Start &amp; end loop in selected currency</span>
                  <span className="num">Ref (Ex)</span>
                </div>
                <div className="max-h-64 overflow-y-auto py-1">
                  {optionalBases.map((item) => {
                    const active = selectedSet.has(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => onToggleBaseCurrency(item.id)}
                        className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#241c0e]/70 text-[#f3d18d]'
                            : 'text-[#cbd5e1] hover:bg-[#1a202e]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                              active
                                ? 'border-[#d99a38] bg-[#d99a38] text-[#0b0d11]'
                                : 'border-[#374156] bg-[#0b0d11]'
                            }`}
                          >
                            {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </span>
                          <ItemIcon item={item} />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="num text-[11px] text-[#647084] shrink-0">
                          {item.refPriceEx >= 1
                            ? item.refPriceEx.toLocaleString('en-US')
                            : item.refPriceEx}{' '}
                          Ex
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Filter Route / Item Search Input */}
        <HelpTooltip
          tooltipKey="ws_route_search"
          placement="bottom"
          className="relative block w-full sm:w-64 lg:w-72"
        >
          <Search className="w-3.5 h-3.5 text-[#647084] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={routeSearch}
            onChange={(e) => onChangeRouteSearch(e.target.value)}
            placeholder="Filter Route / Item (e.g. Breach, Div)..."
            aria-label="Filter Route or Item"
            className="w-full rounded border border-[#232836] bg-[#0b0d11] pl-8 pr-7 py-1.5 text-xs text-[#e5e7eb] placeholder:text-[#525c70] focus:border-[#d99a38] focus:outline-none"
          />
          {routeSearch && (
            <button
              type="button"
              onClick={() => onChangeRouteSearch('')}
              aria-label="Clear route search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#647084] hover:text-[#e5e7eb] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </HelpTooltip>
      </div>

      {/* Row 2: Collapsed-by-default single-line strip matching ExileWeight's Selected Mods bar */}
      <div className="rounded-md border border-[#232836] bg-[#12151c] overflow-hidden">
        <div className="px-3.5 py-2 flex items-center justify-between gap-2">
          <HelpTooltip tooltipKey="ws_pinned_strip" placement="bottom">
            <button
              type="button"
              aria-expanded={pinnedStripExpanded}
              onClick={() => setPinnedStripExpanded((v) => !v)}
              className="flex items-center gap-2 text-xs font-medium text-[#cbd5e1] hover:text-white cursor-pointer"
            >
              {pinnedStripExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#8b95a8]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#8b95a8]" />
              )}
              <span>
                Pinned / Manually Edited Loops{' '}
                <span className="num text-[#e8b04b]">
                  ({pinnedAndEditedLoops.length})
                </span>
              </span>
              {pinnedAndEditedLoops.length > 0 && !pinnedStripExpanded && (
                <span className="text-[11px] text-[#647084] hidden md:inline">
                  · Click to expand
                </span>
              )}
            </button>
          </HelpTooltip>

          {pinnedAndEditedLoops.length > 0 && (
            <button
              type="button"
              onClick={onClearAllPinnedAndEdited}
              className="text-[11px] text-[#8b95a8] hover:text-[#f87171] transition-colors cursor-pointer"
            >
              Clear All
            </button>
          )}
        </div>

        {pinnedStripExpanded && (
          <div className="border-t border-[#1f2430] px-3.5 py-2 bg-[#0e1117]">
            {pinnedAndEditedLoops.length === 0 ? (
              <p className="text-xs text-[#647084] py-1">
                No pinned or manually overridden loops yet. Click the pin icon
                on any row or edit step ratios inside the Chain Calculator.
              </p>
            ) : (
              <div className="space-y-1.5">
                {pinnedAndEditedLoops.map(({ loop, isPinned, isModified }) => {
                  const unit = loop.startItem.shortName;
                  const summary = [
                    loop.startItem.shortName,
                    ...loop.steps.map((s) => s.toItem.shortName),
                  ].join(' → ');
                  const profitable = loop.executable && loop.netProfit > 0;

                  return (
                    <div
                      key={loop.loopKey}
                      className="rounded border border-[#232836] bg-[#12151c] px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenLoop(loop.loopKey)}
                        className="flex items-center gap-2 min-w-0 text-left hover:text-[#e8b04b] cursor-pointer"
                      >
                        <span className="font-medium text-[#e5e7eb] truncate">
                          {summary}
                        </span>
                        {isPinned && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#241c0e] border border-[#6e4e1c] text-[#e8b04b] shrink-0">
                            PINNED
                          </span>
                        )}
                        {isModified && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#0e2229] border border-[#1d5869] text-[#56c8e0] shrink-0">
                            EDITED
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`num text-xs font-semibold ${
                            profitable ? 'text-[#4ade80]' : 'text-[#f87171]'
                          }`}
                        >
                          {formatSignedInt(loop.netProfit)} {unit} (
                          {formatPct(loop.realRoiPct)})
                        </span>

                        {isModified && (
                          <button
                            type="button"
                            onClick={() => onResetLoopOverrides(loop.loopKey)}
                            title="Reset manual overrides"
                            aria-label={`Reset overrides for ${summary}`}
                            className="p-1 rounded text-[#56c8e0] hover:bg-[#15323c] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isPinned && (
                          <button
                            type="button"
                            onClick={() => onTogglePin(loop.loopKey)}
                            title="Unpin loop"
                            aria-label={`Unpin ${summary}`}
                            className="p-1 rounded text-[#e8b04b] hover:bg-[#241c0e] cursor-pointer"
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
