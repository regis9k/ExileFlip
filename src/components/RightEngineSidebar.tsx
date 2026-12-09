import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Info,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {
  ALL_CATEGORIES,
  CATEGORY_LABELS,
  type EngineDiagnostics,
  type ItemCategory,
  type LoopSimulationResult,
  type MarketStrategy,
  type RadarFilters,
} from '../types/market';
import { formatPct, formatSignedInt, formatTimestamp } from '../utils/formatters';
import { FloatingTooltip } from './FloatingTooltip';
import { HelpTooltip } from './HelpTooltip';

interface RightEngineSidebarProps {
  filters: RadarFilters;
  onChangeFilters: (updater: (prev: RadarFilters) => RadarFilters) => void;
  onResetFilters: () => void;
  topLoop: LoopSimulationResult | null;
  diagnostics: EngineDiagnostics;
  leagues: string[];
  selectedLeague: string;
  isRefreshingLeagues: boolean;
  onSelectLeague: (league: string) => void;
  onRefreshLeagues: () => void;
  isLiveAngeOnlySnapshot: boolean;
  liveTradeEdgeCount: number;
  liveTradeScannedAt: string | null;
  divineRefPriceEx: number;
}

const STRATEGY_OPTIONS: Array<{ id: MarketStrategy; label: string }> = [
  { id: 'HYBRID_MAX_1_TRADE', label: 'Hybrid ≤1T' },
  { id: 'ANGE_ONLY', label: 'Ange Only' },
  { id: 'ANY', label: 'Any' },
];

const SORT_OPTIONS: Array<{
  id: 'profitPer1kGold' | 'netProfit' | 'realRoiPct';
  label: string;
}> = [
  { id: 'profitPer1kGold', label: 'Profit/1k g' },
  { id: 'netProfit', label: 'Net Profit' },
  { id: 'realRoiPct', label: 'ROI %' },
];

const LIQ_WARN_PRESETS = [20, 50, 100, 200] as const;

export const RightEngineSidebar: React.FC<RightEngineSidebarProps> = ({
  filters,
  onChangeFilters,
  onResetFilters,
  topLoop,
  diagnostics,
  leagues,
  selectedLeague,
  isRefreshingLeagues,
  onSelectLeague,
  onRefreshLeagues,
  isLiveAngeOnlySnapshot,
  liveTradeEdgeCount,
  liveTradeScannedAt,
  divineRefPriceEx,
}) => {
  const [payloadExpanded, setPayloadExpanded] = useState(false);
  const [strategyTipRect, setStrategyTipRect] = useState<DOMRect | null>(null);
  const [leagueMenuOpen, setLeagueMenuOpen] = useState(false);
  const [liqWarnDraft, setLiqWarnDraft] = useState<string>(
    String(filters.liqWarnPct)
  );
  const leagueDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLiqWarnDraft(String(filters.liqWarnPct));
  }, [filters.liqWarnPct]);

  const safeDivPrice =
    Number.isFinite(divineRefPriceEx) && divineRefPriceEx > 0
      ? divineRefPriceEx
      : 350;
  const budgetPresets = [
    { label: '300', value: 300 },
    { label: '1k', value: 1000 },
    { label: '2 Div', value: Math.max(100, Math.ceil(2 * safeDivPrice)) },
    { label: '5 Div', value: Math.max(250, Math.ceil(5 * safeDivPrice)) },
  ];
  const divEquivDisplay = (filters.budgetEx / safeDivPrice).toFixed(1);

  useEffect(() => {
    if (!leagueMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        leagueDropdownRef.current &&
        !leagueDropdownRef.current.contains(e.target as Node)
      ) {
        setLeagueMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLeagueMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [leagueMenuOpen]);

  const handleBudgetInput = (raw: string) => {
    if (raw === '') {
      onChangeFilters((prev) => ({ ...prev, budgetEx: 0 }));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChangeFilters((prev) => ({
      ...prev,
      budgetEx: Math.max(0, Math.min(1_000_000, Math.floor(parsed))),
    }));
  };

  const handleMinLiqInput = (raw: string) => {
    if (raw === '') {
      onChangeFilters((prev) => ({ ...prev, minHourlyVolumeEx: 0 }));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChangeFilters((prev) => ({
      ...prev,
      minHourlyVolumeEx: Math.max(0, Math.floor(parsed)),
    }));
  };

  const handleMaxGoldInput = (raw: string) => {
    if (raw.trim() === '') {
      onChangeFilters((prev) => ({ ...prev, maxGold: null }));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onChangeFilters((prev) => ({
      ...prev,
      maxGold: Math.max(0, Math.floor(parsed)),
    }));
  };

  const handleLiqWarnInput = (raw: string) => {
    setLiqWarnDraft(raw);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(1, Math.min(1000, Math.round(parsed)));
    onChangeFilters((prev) => ({ ...prev, liqWarnPct: clamped }));
  };

  const handleLiqWarnBlur = () => {
    const parsed = Number(liqWarnDraft);
    const clamped =
      Number.isFinite(parsed) && parsed > 0
        ? Math.max(1, Math.min(1000, Math.round(parsed)))
        : 20;
    setLiqWarnDraft(String(clamped));
    if (clamped !== filters.liqWarnPct) {
      onChangeFilters((prev) => ({ ...prev, liqWarnPct: clamped }));
    }
  };

  const toggleCategory = (cat: ItemCategory) => {
    onChangeFilters((prev) => ({
      ...prev,
      enabledCategories: {
        ...prev.enabledCategories,
        [cat]: !prev.enabledCategories[cat],
      },
    }));
  };

  const setAllCategories = (enabled: boolean) => {
    onChangeFilters((prev) => {
      const next = { ...prev.enabledCategories };
      for (const cat of ALL_CATEGORIES) {
        next[cat] = enabled;
      }
      return { ...prev, enabledCategories: next };
    });
  };

  const activeCategoryCount = ALL_CATEGORIES.filter(
    (c) => filters.enabledCategories[c]
  ).length;

  const payloadPreviewJson = JSON.stringify(
    {
      league: selectedLeague,
      mode: filters.executionMode,
      maxSteps: filters.maxSteps,
      budgetEx: filters.budgetEx,
      strategy: filters.marketStrategy,
      minLiqExH: filters.minHourlyVolumeEx,
      maxGold: filters.maxGold,
      liqWarnPct: filters.liqWarnPct,
      bases: filters.selectedBaseCurrencies,
      graph: {
        items: diagnostics.totalItems,
        edges: diagnostics.totalEdges,
        eligible: diagnostics.eligibleEdges,
      },
    },
    null,
    2
  );

  const uniqueLeagues = leagues.includes(selectedLeague)
    ? leagues
    : [selectedLeague, ...leagues];

  return (
    <aside
      aria-label="Arbitrage Engine and Quick Filters"
      className="w-[315px] shrink-0 sticky top-0 h-screen bg-[#0d1015] border-l border-[#1f2430] p-2 flex flex-col gap-1.5 overflow-y-auto"
    >
      {/* TOP CARD: ARBITRAGE ENGINE */}
      <section className="rounded-md border border-[#232836] bg-[#12151c] p-2 space-y-1.5 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold tracking-[0.08em] text-[#d99a38] uppercase">
            ARBITRAGE ENGINE
          </h2>
          <span className="num text-[11px] text-[#8b95a8]">
            {filters.maxSteps}-step DFS
          </span>
        </div>

        {/* Execution Mode */}
        <div className="space-y-1">
          <div className="text-[11px] text-[#8b95a8]">Execution Mode</div>
          <div className="grid grid-cols-2 gap-1.5">
            <HelpTooltip
              tooltipKey="eng_mode_instant"
              placement="left"
              className="block w-full"
            >
              <button
                type="button"
                aria-pressed="true"
                className="w-full py-1 px-2 rounded border border-[#c88a2e] bg-[#241c0e] text-[#f3d18d] text-[11px] font-semibold whitespace-nowrap cursor-default"
              >
                Instant (Taker)
              </button>
            </HelpTooltip>
            <HelpTooltip
              tooltipKey="eng_mode_limit"
              placement="left"
              className="block w-full"
            >
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="w-full py-1 px-2 rounded border border-[#1f2430] bg-[#0e1117] text-[#525c70] text-[11px] font-medium whitespace-nowrap cursor-not-allowed"
              >
                Limit (Soon)
              </button>
            </HelpTooltip>
          </div>
        </div>

        {/* Max Steps */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <HelpTooltip tooltipKey="eng_max_steps" placement="left">
              <span className="text-[#8b95a8] cursor-help">Max Steps</span>
            </HelpTooltip>
            <span className="num text-[#647084]">2–4 hops</span>
          </div>
          <HelpTooltip
            tooltipKey="eng_max_steps"
            placement="left"
            className="grid grid-cols-3 gap-1.5"
          >
            {([2, 3, 4] as const).map((steps) => {
              const active = filters.maxSteps === steps;
              return (
                <button
                  key={steps}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeFilters((prev) => ({ ...prev, maxSteps: steps }))
                  }
                  className={`py-0.5 rounded border text-xs num font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#d99a38] border-[#e8b04b] text-[#0b0d11]'
                      : 'bg-[#161a23] border-[#232836] text-[#cbd5e1] hover:border-[#374156]'
                  }`}
                >
                  {steps}
                </button>
              );
            })}
          </HelpTooltip>
        </div>

        {/* Budget (Ex equiv.) + same-line Divine conversion readout */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <HelpTooltip
              tooltipKey="eng_budget"
              placement="left"
              className="flex items-center gap-1.5 min-w-0"
            >
              <label
                htmlFor="engine-budget-input"
                className="text-[11px] text-[#8b95a8] whitespace-nowrap cursor-help"
              >
                Budget (Ex)
              </label>
              <span
                data-testid="budget-divine-equiv"
                className="num text-[10px] text-[#647084] whitespace-nowrap truncate"
              >
                ≈ {divEquivDisplay} Div
              </span>
            </HelpTooltip>
            <HelpTooltip tooltipKey="eng_budget" placement="left">
              <div className="relative flex items-center shrink-0">
                <input
                  id="engine-budget-input"
                  type="number"
                  min={0}
                  max={1000000}
                  value={filters.budgetEx === 0 ? '' : filters.budgetEx}
                  onChange={(e) => handleBudgetInput(e.target.value)}
                  placeholder="300"
                  className="w-[92px] rounded border border-[#2b3142] bg-[#0b0d11] px-2 py-0.5 pr-7 text-right text-xs num text-[#e5e7eb] focus:border-[#d99a38] focus:outline-none"
                />
                <span className="pointer-events-none absolute right-2 text-[10px] num text-[#647084]">
                  Ex
                </span>
              </div>
            </HelpTooltip>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {budgetPresets.map((preset) => {
              const active = filters.budgetEx === preset.value;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      budgetEx: preset.value,
                    }))
                  }
                  className={`py-0.5 rounded border text-[11px] num font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                      : 'border-[#232836] bg-[#161a23] text-[#94a3b8] hover:text-[#e5e7eb] hover:border-[#343c52]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Live KPI Strip */}
        <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-[#1f2430]">
          <HelpTooltip
            tooltipKey="eng_kpi_matching"
            placement="left"
            className="block"
          >
            <div className="h-full rounded bg-[#0e1117] border border-[#1f2430] px-2 py-1">
              <div className="text-[10px] text-[#647084] truncate">Matching</div>
              <div
                data-testid="kpi-matching-loops"
                className="num text-xs font-semibold text-[#e5e7eb] mt-0.5"
              >
                {diagnostics.matchingLoops} loops
              </div>
            </div>
          </HelpTooltip>
          <HelpTooltip
            tooltipKey="eng_kpi_top_net"
            placement="left"
            className="block"
          >
            <div className="h-full rounded bg-[#0e1117] border border-[#1f2430] px-2 py-1">
              <div className="text-[10px] text-[#647084] truncate">
                Top Net/ROI
              </div>
              <div className="num text-xs font-semibold text-[#4ade80] mt-0.5 truncate">
                {topLoop
                  ? `${formatSignedInt(topLoop.netProfit)} ${topLoop.startItem.shortName}`
                  : '—'}
              </div>
              {topLoop && (
                <div className="num text-[10px] text-[#8b95a8] leading-tight">
                  {formatPct(topLoop.realRoiPct)}
                </div>
              )}
            </div>
          </HelpTooltip>
          <HelpTooltip
            tooltipKey="eng_kpi_calc_time"
            placement="left"
            className="block"
          >
            <div className="h-full rounded bg-[#0e1117] border border-[#1f2430] px-2 py-1">
              <div className="text-[10px] text-[#647084] truncate">
                Calc Time
              </div>
              <div className="num text-xs font-semibold text-[#94a3b8] mt-0.5">
                {diagnostics.calcTimeMs.toFixed(1)} ms
              </div>
            </div>
          </HelpTooltip>
        </div>
      </section>

      {/* BOTTOM CARD: QUICK RADAR FILTERS */}
      <section className="rounded-md border border-[#232836] bg-[#12151c] p-2 flex flex-col gap-1.5 flex-1 min-h-0">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-bold tracking-[0.08em] text-[#d99a38] uppercase">
            QUICK RADAR FILTERS
          </h2>
          <HelpTooltip tooltipKey="flt_reset" placement="left">
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[11px] text-[#8b95a8] hover:text-[#e5e7eb] flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </HelpTooltip>
        </div>

        {/* Compact 1-Row League Picker (Custom Dark Dropdown matching ExileWeight) */}
        <div className="space-y-1" ref={leagueDropdownRef}>
          <div className="flex items-center justify-between text-[11px]">
            <HelpTooltip tooltipKey="flt_league" placement="left">
              <span className="text-[#8b95a8] cursor-help">League</span>
            </HelpTooltip>
            <HelpTooltip tooltipKey="flt_league_refresh" placement="left">
              <button
                type="button"
                onClick={onRefreshLeagues}
                disabled={isRefreshingLeagues}
                className="text-[10px] text-[#8b95a8] hover:text-[#e5e7eb] flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-2.5 h-2.5 ${isRefreshingLeagues ? 'animate-spin' : ''}`}
                />
                <span>Refresh</span>
              </button>
            </HelpTooltip>
          </div>

          <div className="relative">
            <HelpTooltip
              tooltipKey="flt_league"
              placement="left"
              className="block w-full"
              disabled={leagueMenuOpen}
            >
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={leagueMenuOpen}
                aria-label="Select PoE 2 League"
                onClick={() => setLeagueMenuOpen((v) => !v)}
                className="w-full rounded border border-[#2b3142] bg-[#0b0d11] hover:border-[#3c455c] px-2.5 py-1 text-xs text-[#e5e7eb] flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <span className="truncate font-medium">{selectedLeague}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#8b95a8] shrink-0 transition-transform ${
                    leagueMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </HelpTooltip>

            {leagueMenuOpen && (
              <ul
                role="listbox"
                aria-label="Available PoE 2 Leagues"
                className="absolute left-0 right-0 mt-1 z-30 rounded border border-[#2a3142] bg-[#141822] shadow-xl shadow-black/80 py-1 max-h-48 overflow-y-auto"
              >
                {uniqueLeagues.map((league) => {
                  const active = league === selectedLeague;
                  return (
                    <li key={league} role="option" aria-selected={active}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectLeague(league);
                          setLeagueMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#241c0e] text-[#f3d18d] font-semibold'
                            : 'text-[#cbd5e1] hover:bg-[#1b202d]'
                        }`}
                      >
                        <span className="truncate">{league}</span>
                        {active && (
                          <Check className="w-3 h-3 text-[#d99a38] shrink-0" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Market Strategy */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <HelpTooltip tooltipKey="flt_strategy" placement="left">
              <span className="text-[#8b95a8] cursor-help">Market Strategy</span>
            </HelpTooltip>
            {liveTradeEdgeCount > 0 ? (
              <span
                data-testid="sidebar-ange-trade-badge"
                onMouseEnter={(e) =>
                  setStrategyTipRect(e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => setStrategyTipRect(null)}
                className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded border border-[#1d5869] bg-[#0d2229] text-[10px] font-semibold text-[#7dd3fc] num cursor-help whitespace-nowrap"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#56c8e0] shrink-0" />
                <span>
                  ANGE + TRADE ({liveTradeEdgeCount}{' '}
                  {liveTradeEdgeCount === 1 ? 'pair' : 'pairs'})
                </span>
              </span>
            ) : (
              isLiveAngeOnlySnapshot && (
                <span
                  onMouseEnter={(e) =>
                    setStrategyTipRect(e.currentTarget.getBoundingClientRect())
                  }
                  onMouseLeave={() => setStrategyTipRect(null)}
                  className="inline-flex items-center gap-1 text-[10px] text-[#7dd3fc] cursor-help"
                >
                  <Info className="w-3 h-3" />
                  <span>ANGE live</span>
                </span>
              )
            )}
          </div>
          <HelpTooltip
            tooltipKey="flt_strategy"
            placement="left"
            className="grid grid-cols-3 gap-1"
          >
            {STRATEGY_OPTIONS.map((opt) => {
              const active = filters.marketStrategy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      marketStrategy: opt.id,
                    }))
                  }
                  className={`py-1 px-1 rounded border text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                      : 'border-[#232836] bg-[#161a23] text-[#94a3b8] hover:text-[#e5e7eb] hover:border-[#343c52]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </HelpTooltip>
        </div>

        {/* Sort Order */}
        <div className="space-y-1">
          <HelpTooltip tooltipKey="flt_sort_order" placement="left">
            <div className="text-[11px] text-[#8b95a8] cursor-help">
              Sort Order
            </div>
          </HelpTooltip>
          <HelpTooltip
            tooltipKey="flt_sort_order"
            placement="left"
            className="grid grid-cols-3 gap-1"
          >
            {SORT_OPTIONS.map((opt) => {
              const active = filters.sortField === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeFilters((prev) => ({
                      ...prev,
                      sortField: opt.id,
                      sortDirection: 'desc',
                    }))
                  }
                  className={`py-1 px-1 rounded border text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                      : 'border-[#232836] bg-[#161a23] text-[#94a3b8] hover:text-[#e5e7eb] hover:border-[#343c52]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </HelpTooltip>
        </div>

        {/* Compact 2-Column Numeric Grid */}
        <div className="grid grid-cols-2 gap-2">
          <HelpTooltip
            tooltipKey="flt_min_liq"
            placement="left"
            className="block space-y-1"
          >
            <label
              htmlFor="filter-min-liq"
              className="block text-[11px] text-[#8b95a8] truncate cursor-help"
            >
              Min Liq. (Ex/h)
            </label>
            <input
              id="filter-min-liq"
              type="number"
              min={0}
              value={filters.minHourlyVolumeEx}
              onChange={(e) => handleMinLiqInput(e.target.value)}
              className="w-full rounded border border-[#2b3142] bg-[#0b0d11] px-2 py-0.5 text-xs num text-[#e5e7eb] focus:border-[#d99a38] focus:outline-none"
            />
          </HelpTooltip>
          <HelpTooltip
            tooltipKey="flt_max_gold"
            placement="left"
            className="block space-y-1"
          >
            <label
              htmlFor="filter-max-gold"
              className="block text-[11px] text-[#8b95a8] truncate cursor-help"
            >
              Max Gold
            </label>
            <input
              id="filter-max-gold"
              type="number"
              min={0}
              value={filters.maxGold === null ? '' : filters.maxGold}
              onChange={(e) => handleMaxGoldInput(e.target.value)}
              placeholder="Any"
              className="w-full rounded border border-[#2b3142] bg-[#0b0d11] px-2 py-0.5 text-xs num text-[#e5e7eb] placeholder:text-[#525c70] focus:border-[#d99a38] focus:outline-none"
            />
          </HelpTooltip>
        </div>

        {/* Liquidity Warning Threshold (% of 1h Vol) + Quick Presets */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <HelpTooltip
              tooltipKey="flt_liq_warn_pct"
              placement="left"
              maxWidth={310}
            >
              <label
                htmlFor="filter-liq-warn"
                className="text-[11px] text-[#8b95a8] whitespace-nowrap cursor-help"
              >
                Liq. Warn (% of 1h Vol)
              </label>
            </HelpTooltip>
            <HelpTooltip
              tooltipKey="flt_liq_warn_pct"
              placement="left"
              maxWidth={310}
            >
              <div className="relative flex items-center shrink-0">
                <input
                  id="filter-liq-warn"
                  data-testid="filter-liq-warn-input"
                  type="number"
                  min={1}
                  max={1000}
                  value={liqWarnDraft}
                  onChange={(e) => handleLiqWarnInput(e.target.value)}
                  onBlur={handleLiqWarnBlur}
                  className="w-[64px] rounded border border-[#2b3142] bg-[#0b0d11] px-2 py-0.5 pr-5 text-right text-xs num text-[#e5e7eb] focus:border-[#d99a38] focus:outline-none"
                />
                <span className="pointer-events-none absolute right-2 text-[10px] num text-[#647084]">
                  %
                </span>
              </div>
            </HelpTooltip>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {LIQ_WARN_PRESETS.map((pct) => {
              const active = filters.liqWarnPct === pct;
              return (
                <button
                  key={pct}
                  type="button"
                  data-testid={`liq-warn-preset-${pct}`}
                  aria-pressed={active}
                  onClick={() =>
                    onChangeFilters((prev) => ({ ...prev, liqWarnPct: pct }))
                  }
                  className={`py-0.5 rounded border text-[11px] num font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                      : 'border-[#232836] bg-[#161a23] text-[#94a3b8] hover:text-[#e5e7eb] hover:border-[#343c52]'
                  }`}
                >
                  {pct}%
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact 2-Column Toggles */}
        <div className="grid grid-cols-2 gap-1.5">
          <HelpTooltip
            tooltipKey="flt_profitable_only"
            placement="left"
            className="block w-full"
          >
            <button
              type="button"
              role="switch"
              aria-checked={filters.profitableOnly}
              onClick={() =>
                onChangeFilters((prev) => ({
                  ...prev,
                  profitableOnly: !prev.profitableOnly,
                }))
              }
              className={`w-full px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                filters.profitableOnly
                  ? 'border-[#1a543a] bg-[#0d2219] text-[#4ade80]'
                  : 'border-[#232836] bg-[#161a23] text-[#8b95a8] hover:text-[#e5e7eb]'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                  filters.profitableOnly
                    ? 'border-[#4ade80] bg-[#166534] text-white'
                    : 'border-[#374156] bg-[#0b0d11]'
                }`}
              >
                {filters.profitableOnly && <Check className="w-2.5 h-2.5" />}
              </span>
              <span className="truncate">Profitable Only</span>
            </button>
          </HelpTooltip>

          <HelpTooltip
            entry={{
              title: 'Hide Liquidity Warnings',
              description: `Hides loops where your budget exceeds ${filters.liqWarnPct}% of the tightest step’s hourly volume (high slippage risk).`,
              defaultValue: 'OFF',
            }}
            placement="left"
            className="block w-full"
          >
            <button
              type="button"
              role="switch"
              aria-checked={filters.hideLiquidityWarnings}
              onClick={() =>
                onChangeFilters((prev) => ({
                  ...prev,
                  hideLiquidityWarnings: !prev.hideLiquidityWarnings,
                }))
              }
              className={`w-full px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                filters.hideLiquidityWarnings
                  ? 'border-[#6e4e1c] bg-[#241c0e] text-[#e8b04b]'
                  : 'border-[#232836] bg-[#161a23] text-[#8b95a8] hover:text-[#e5e7eb]'
              }`}
            >
              <span
                className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center shrink-0 ${
                  filters.hideLiquidityWarnings
                    ? 'border-[#e8b04b] bg-[#854d0e] text-white'
                    : 'border-[#374156] bg-[#0b0d11]'
                }`}
              >
                {filters.hideLiquidityWarnings && (
                  <Check className="w-2.5 h-2.5" />
                )}
              </span>
              <span className="truncate">Hide Liq. Warn</span>
            </button>
          </HelpTooltip>
        </div>

        {/* Item Categories 2-Column Fixed-Width Grid */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <HelpTooltip tooltipKey="flt_categories" placement="left">
              <span className="text-[#8b95a8] cursor-help">
                Item Categories{' '}
                <span className="num text-[#647084]">
                  ({activeCategoryCount}/{ALL_CATEGORIES.length})
                </span>
              </span>
            </HelpTooltip>
            <HelpTooltip tooltipKey="flt_categories_all_none" placement="left">
              <div className="flex items-center gap-2 text-[10px]">
                <button
                  type="button"
                  onClick={() => setAllCategories(true)}
                  className="text-[#8b95a8] hover:text-[#e8b04b] cursor-pointer"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setAllCategories(false)}
                  className="text-[#8b95a8] hover:text-[#f87171] cursor-pointer"
                >
                  None
                </button>
              </div>
            </HelpTooltip>
          </div>
          <HelpTooltip
            tooltipKey="flt_categories"
            placement="left"
            className="grid grid-cols-2 gap-1"
          >
            {ALL_CATEGORIES.map((cat) => {
              const active = filters.enabledCategories[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCategory(cat)}
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'border-[#374156] bg-[#181d29] text-[#e5e7eb]'
                      : 'border-[#1d222e] bg-[#0e1117] text-[#525c70] hover:text-[#8b95a8]'
                  }`}
                >
                  <span className="truncate">{CATEGORY_LABELS[cat]}</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      active ? 'bg-[#d99a38]' : 'bg-[#2b3142]'
                    }`}
                  />
                </button>
              );
            })}
          </HelpTooltip>
        </div>

        {/* Pinned Bottom 1-Line Collapsed Bar: Graph / Payload Preview */}
        <div className="mt-auto pt-1 border-t border-[#1f2430]">
          <HelpTooltip
            tooltipKey="flt_payload_preview"
            placement="left"
            className="block w-full"
          >
            <button
              type="button"
              onClick={() => setPayloadExpanded((v) => !v)}
              aria-expanded={payloadExpanded}
              className="w-full py-1 px-1.5 rounded hover:bg-[#161a23] flex items-center justify-between text-[11px] text-[#8b95a8] hover:text-[#e5e7eb] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                {payloadExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#647084] shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[#647084] shrink-0" />
                )}
                <Code2 className="w-3.5 h-3.5 text-[#647084] shrink-0" />
                <span className="truncate">Graph / Payload Preview</span>
              </span>
              <span className="num text-[10px] text-[#647084] shrink-0">
                {diagnostics.eligibleEdges}/{diagnostics.totalEdges} e
              </span>
            </button>
          </HelpTooltip>

          {payloadExpanded && (
            <pre className="mt-1.5 max-h-36 overflow-auto rounded border border-[#232836] bg-[#0b0d11] p-2 text-[10px] num text-[#94a3b8] leading-relaxed">
              {payloadPreviewJson}
            </pre>
          )}
        </div>
      </section>

      <FloatingTooltip anchorRect={strategyTipRect} placement="left" maxWidth={270}>
        {liveTradeEdgeCount > 0 ? (
          <div className="space-y-1 text-[11px] leading-relaxed">
            <div className="font-semibold text-[#7dd3fc]">
              Live ANGE + TRADE Hybrid Graph
            </div>
            <div className="text-[#cbd5e1]">
              <span className="num font-semibold text-[#e5e7eb]">
                {liveTradeEdgeCount}
              </span>{' '}
              live Bulk Trade{' '}
              {liveTradeEdgeCount === 1 ? 'pair' : 'pairs'} merged into the
              graph alongside Ange rates (
              <span className="text-[#4ade80] font-semibold">0 Gold</span> on
              TRADE hops).
            </div>
            {liveTradeScannedAt && (
              <div className="text-[10px] text-[#8b95a8] num pt-0.5 border-t border-[#1f2430]">
                Synced: {formatTimestamp(liveTradeScannedAt)}
              </div>
            )}
          </div>
        ) : (
          <div className="text-[11px] text-[#cbd5e1] leading-relaxed">
            Live <span className="font-semibold text-[#56c8e0]">TRADE</span> prices
            can be synced via <span className="font-semibold text-[#e8b04b]">Trade Sync</span>{' '}
            or tested per-step inside the Chain Calculator.
          </div>
        )}
      </FloatingTooltip>
    </aside>
  );
};
