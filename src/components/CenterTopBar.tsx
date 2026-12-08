import React, { useState } from 'react';
import {
  Bookmark,
  Coins,
  HelpCircle,
  Link2,
  PanelLeftOpen,
  Radar,
  RefreshCw,
  Share2,
} from 'lucide-react';
import type { DataSourceMode, MarketSnapshot } from '../types/market';
import { formatTimestamp } from '../utils/formatters';
import { FloatingTooltip } from './FloatingTooltip';
import { HelpTooltip } from './HelpTooltip';

interface CenterTopBarProps {
  leftSidebarCollapsed: boolean;
  onExpandLeftSidebar: () => void;
  snapshot: MarketSnapshot;
  dataSourceMode: DataSourceMode;
  onChangeDataSourceMode: (mode: DataSourceMode) => void;
  isRefreshing: boolean;
  hasBestLoop: boolean;
  onInspectBestLoop: () => void;
  onOpenGoldFees: () => void;
  onCopyLink: () => void;
  onOpenShareModal: () => void;
  onOpenSavePreset: () => void;
  onOpenHelp: () => void;
  onUpdateData: () => void;
  liveTradeEdgeCount: number;
  isScanningTrade: boolean;
  bridgeConnected: boolean;
  onOpenTradeSync: () => void;
}

export const CenterTopBar: React.FC<CenterTopBarProps> = ({
  leftSidebarCollapsed,
  onExpandLeftSidebar,
  snapshot,
  dataSourceMode,
  onChangeDataSourceMode,
  isRefreshing,
  hasBestLoop,
  onInspectBestLoop,
  onOpenGoldFees,
  onCopyLink,
  onOpenShareModal,
  onOpenSavePreset,
  onOpenHelp,
  onUpdateData,
  liveTradeEdgeCount,
  isScanningTrade,
  bridgeConnected,
  onOpenTradeSync,
}) => {
  const [statusRect, setStatusRect] = useState<DOMRect | null>(null);

  const isLiveSuccess = snapshot.source !== 'mock';
  const isMockFallback =
    !isLiveSuccess && dataSourceMode === 'LIVE' && Boolean(snapshot.isFallback);

  const statusLabel = isLiveSuccess
    ? 'Live · Alva'
    : isMockFallback
      ? 'Mock Fallback'
      : 'Mock Data';

  const statusPillStyle = isLiveSuccess
    ? 'border-[#1a543a] bg-[#0c1d15] text-[#4ade80]'
    : isMockFallback
      ? 'border-[#6e4e1c] bg-[#21190d] text-[#fbbf24]'
      : 'border-[#262c3b] bg-[#12151c] text-[#94a3b8]';

  const statusDotColor = isLiveSuccess
    ? 'bg-[#4ade80]'
    : isMockFallback
      ? 'bg-[#fbbf24]'
      : 'bg-[#647084]';

  const providerLabel =
    snapshot.source === 'live-poeninja'
      ? 'poe.ninja (Live Alva Exchange)'
      : snapshot.source === 'live-poe2scout'
        ? 'poe2scout (Live Alva Exchange)'
        : isMockFallback
          ? 'Deterministic Mock Snapshot (Fallback)'
          : 'Deterministic Mock Snapshot';

  return (
    <header className="sticky top-0 z-20 h-[46px] bg-[#0e1117]/95 backdrop-blur-sm border-b border-[#1f2430] px-2.5 2xl:px-4 flex items-center justify-between gap-2 overflow-hidden">
      {/* Left: Sidebar restore (if collapsed) + Fixed-Width Source Status Badge + Live/Mock Toggle */}
      <div className="flex items-center gap-1.5 2xl:gap-2 min-w-0 shrink">
        {leftSidebarCollapsed && (
          <HelpTooltip tooltipKey="top_expand_sidebar" placement="bottom">
            <button
              type="button"
              onClick={onExpandLeftSidebar}
              aria-label="Expand saved presets sidebar"
              className="p-1.5 rounded border border-[#232836] bg-[#12151c] text-[#cbd5e1] hover:border-[#374156] hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
            </button>
          </HelpTooltip>
        )}

        <div
          data-testid="source-status-pill"
          onMouseEnter={(e) => setStatusRect(e.currentTarget.getBoundingClientRect())}
          onMouseLeave={() => setStatusRect(null)}
          className={`flex items-center gap-1.5 2xl:gap-2 rounded border px-2 2xl:px-2.5 py-1 text-[11px] 2xl:text-xs cursor-default shrink-0 ${statusPillStyle}`}
        >
          <span className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap w-[96px] 2xl:w-[104px] shrink-0">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotColor}`} />
            <span className="truncate">{statusLabel}</span>
          </span>
          <span className="text-[#343c52] hidden min-[1560px]:inline shrink-0">|</span>
          <span className="num text-[#94a3b8] whitespace-nowrap hidden min-[1560px]:inline">
            <span className="hidden 2xl:inline">
              {snapshot.items.length} items · {snapshot.edges.length} edges
            </span>
            <span className="2xl:hidden">
              {snapshot.items.length}i · {snapshot.edges.length}e
            </span>
          </span>
        </div>

        {/* Compact Fixed-Width Live / Mock Segmented Toggle */}
        <HelpTooltip tooltipKey="top_data_mode" placement="bottom">
          <div
            role="group"
            aria-label="Data source mode"
            className="inline-flex items-center rounded border border-[#232836] bg-[#0b0d11] p-0.5 shrink-0"
          >
            <button
              type="button"
              aria-pressed={dataSourceMode === 'LIVE'}
              onClick={() => onChangeDataSourceMode('LIVE')}
              className={`w-[36px] 2xl:w-[40px] py-0.5 rounded-sm text-[10px] 2xl:text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                dataSourceMode === 'LIVE'
                  ? 'bg-[#241c0e] text-[#f3d18d] border border-[#6e4e1c]'
                  : 'text-[#647084] hover:text-[#cbd5e1] border border-transparent'
              }`}
            >
              Live
            </button>
            <button
              type="button"
              aria-pressed={dataSourceMode === 'MOCK'}
              onClick={() => onChangeDataSourceMode('MOCK')}
              className={`w-[38px] 2xl:w-[42px] py-0.5 rounded-sm text-[10px] 2xl:text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                dataSourceMode === 'MOCK'
                  ? 'bg-[#1c2230] text-[#e5e7eb] border border-[#374156]'
                  : 'text-[#647084] hover:text-[#cbd5e1] border border-transparent'
              }`}
            >
              Mock
            </button>
          </div>
        </HelpTooltip>
      </div>

      {/* Right: Primary Gold CTA + Action Buttons */}
      <div className="flex items-center gap-1 2xl:gap-1.5 shrink-0">
        <HelpTooltip tooltipKey="top_inspect_best" placement="bottom">
          <button
            type="button"
            onClick={onInspectBestLoop}
            disabled={!hasBestLoop}
            className="px-2 2xl:px-3 py-1.5 rounded bg-[#d99a38] hover:bg-[#e5a846] disabled:bg-[#2a2417] disabled:text-[#6b5d3f] text-[#0b0d11] text-[11px] 2xl:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Radar className="w-3.5 h-3.5 shrink-0" />
            <span>Inspect Best Loop</span>
          </button>
        </HelpTooltip>

        <HelpTooltip tooltipKey="top_gold_fees" placement="bottom">
          <button
            type="button"
            onClick={onOpenGoldFees}
            className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#cbd5e1] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5 text-[#d99a38] shrink-0" />
            <span>Gold Fees</span>
          </button>
        </HelpTooltip>

        <HelpTooltip tooltipKey="top_copy_link" placement="bottom">
          <button
            type="button"
            onClick={onCopyLink}
            className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#cbd5e1] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-[#8b95a8] shrink-0" />
            <span>Copy Link</span>
          </button>
        </HelpTooltip>

        <HelpTooltip tooltipKey="top_share_setup" placement="bottom">
          <button
            type="button"
            onClick={onOpenShareModal}
            className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#1d5869]/60 bg-[#0e1c24] hover:bg-[#132630] hover:border-[#2a7990] text-[#7dd3fc] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span>Share Setup</span>
          </button>
        </HelpTooltip>

        <HelpTooltip tooltipKey="top_save_preset" placement="bottom">
          <button
            type="button"
            onClick={onOpenSavePreset}
            className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#6e4e1c]/70 bg-[#1a160e] hover:bg-[#241d11] text-[#e8b04b] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            <span>Save Preset</span>
          </button>
        </HelpTooltip>

        <HelpTooltip tooltipKey="top_help" placement="bottom">
          <button
            type="button"
            onClick={onOpenHelp}
            aria-label="Open formulas and arbitrage help"
            className="p-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#8b95a8] hover:text-[#e5e7eb] shrink-0 transition-colors cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
        </HelpTooltip>

        <HelpTooltip tooltipKey="top_update_data" placement="bottom">
          <button
            type="button"
            onClick={onUpdateData}
            disabled={isRefreshing}
            className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#cbd5e1] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#d99a38] shrink-0 ${
                isRefreshing ? 'animate-spin' : ''
              }`}
            />
            <span>Update Data</span>
          </button>
        </HelpTooltip>

        <HelpTooltip tooltipKey="top_trade_sync" placement="bottom">
          <button
            type="button"
            data-testid="top-trade-sync-btn"
            onClick={onOpenTradeSync}
            className={`px-2 2xl:px-2.5 py-1.5 rounded border text-[11px] 2xl:text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer min-w-[104px] 2xl:min-w-[114px] ${
              liveTradeEdgeCount > 0 || isScanningTrade
                ? 'border-[#1d5869] bg-[#0d2229] hover:bg-[#122f38] text-[#7dd3fc]'
                : 'border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#cbd5e1]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isScanningTrade
                  ? 'bg-[#56c8e0] animate-pulse'
                  : liveTradeEdgeCount > 0
                    ? 'bg-[#56c8e0]'
                    : bridgeConnected
                      ? 'bg-[#4ade80]'
                      : 'bg-[#647084]'
              }`}
            />
            <span className="num">
              {liveTradeEdgeCount > 0
                ? `Trade: ${liveTradeEdgeCount} ${liveTradeEdgeCount === 1 ? 'pair' : 'pairs'}`
                : 'Trade Sync'}
            </span>
          </button>
        </HelpTooltip>
      </div>

      <FloatingTooltip anchorRect={statusRect} placement="bottom" maxWidth={310}>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#e5e7eb]">
              {snapshot.league}
            </span>
            <span className="num text-[10px] text-[#94a3b8]">
              {snapshot.items.length} items · {snapshot.edges.length} edges
            </span>
          </div>
          <div className="text-[11px] text-[#cbd5e1]">{providerLabel}</div>
          <div className="text-[11px] text-[#94a3b8]">
            Updated:{' '}
            <span className="num text-[#cbd5e1]">
              {formatTimestamp(snapshot.fetchedAt ?? snapshot.updatedAt)}
            </span>
          </div>
          {snapshot.statusReason && (
            <div
              className={`pt-1 border-t border-[#232836] text-[10px] leading-relaxed space-y-0.5 ${
                snapshot.lastApiError ? 'text-[#f87171]' : 'text-[#fbbf24]'
              }`}
            >
              <div>{snapshot.statusReason}</div>
              {snapshot.lastApiError?.snippet && (
                <div className="num text-[9px] text-[#fca5a5] break-all">
                  {snapshot.lastApiError.snippet.slice(0, 140)}
                </div>
              )}
            </div>
          )}
        </div>
      </FloatingTooltip>
    </header>
  );
};
