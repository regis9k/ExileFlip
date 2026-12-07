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
import type { MarketSnapshot } from '../types/market';
import { formatTimestamp } from '../utils/formatters';
import { FloatingTooltip } from './FloatingTooltip';

interface CenterTopBarProps {
  leftSidebarCollapsed: boolean;
  onExpandLeftSidebar: () => void;
  snapshot: MarketSnapshot;
  isRefreshing: boolean;
  hasBestLoop: boolean;
  onInspectBestLoop: () => void;
  onOpenGoldFees: () => void;
  onCopyLink: () => void;
  onOpenShareModal: () => void;
  onOpenSavePreset: () => void;
  onOpenHelp: () => void;
  onUpdateData: () => void;
}

export const CenterTopBar: React.FC<CenterTopBarProps> = ({
  leftSidebarCollapsed,
  onExpandLeftSidebar,
  snapshot,
  isRefreshing,
  hasBestLoop,
  onInspectBestLoop,
  onOpenGoldFees,
  onCopyLink,
  onOpenShareModal,
  onOpenSavePreset,
  onOpenHelp,
  onUpdateData,
}) => {
  const [statusRect, setStatusRect] = useState<DOMRect | null>(null);

  return (
    <header className="sticky top-0 z-20 h-[46px] bg-[#0e1117]/95 backdrop-blur-sm border-b border-[#1f2430] px-3 2xl:px-4 flex items-center justify-between gap-2 overflow-hidden">
      {/* Left: Sidebar restore (if collapsed) + Compact Status Badge */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        {leftSidebarCollapsed && (
          <button
            type="button"
            onClick={onExpandLeftSidebar}
            aria-label="Expand saved presets sidebar"
            title="Expand sidebar"
            className="p-1.5 rounded border border-[#232836] bg-[#12151c] text-[#cbd5e1] hover:border-[#374156] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <PanelLeftOpen className="w-3.5 h-3.5" />
          </button>
        )}

        <div
          onMouseEnter={(e) => setStatusRect(e.currentTarget.getBoundingClientRect())}
          onMouseLeave={() => setStatusRect(null)}
          className="flex items-center gap-1.5 2xl:gap-2 rounded border border-[#1f2430] bg-[#12151c] px-2 2xl:px-2.5 py-1 text-[11px] 2xl:text-xs cursor-default min-w-0"
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-[#4ade80] whitespace-nowrap shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4ade80]" />
            {snapshot.source === 'mock' ? 'Mock Data' : 'Live Data'}
          </span>
          <span className="text-[#343c52] shrink-0">|</span>
          <span className="num text-[#94a3b8] whitespace-nowrap truncate">
            <span className="hidden 2xl:inline">
              {snapshot.items.length} items · {snapshot.edges.length} edges
            </span>
            <span className="2xl:hidden">
              {snapshot.items.length}i · {snapshot.edges.length}e
            </span>
          </span>
        </div>
      </div>

      {/* Right: Primary Gold CTA + Action Buttons */}
      <div className="flex items-center gap-1 2xl:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onInspectBestLoop}
          disabled={!hasBestLoop}
          className="px-2.5 2xl:px-3 py-1.5 rounded bg-[#d99a38] hover:bg-[#e5a846] disabled:bg-[#2a2417] disabled:text-[#6b5d3f] text-[#0b0d11] text-[11px] 2xl:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          <Radar className="w-3.5 h-3.5 shrink-0" />
          <span>Inspect Best Loop</span>
        </button>

        <button
          type="button"
          onClick={onOpenGoldFees}
          className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#cbd5e1] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Coins className="w-3.5 h-3.5 text-[#d99a38] shrink-0" />
          <span>Gold Fees</span>
        </button>

        <button
          type="button"
          onClick={onCopyLink}
          className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#cbd5e1] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Link2 className="w-3.5 h-3.5 text-[#8b95a8] shrink-0" />
          <span>Copy Link</span>
        </button>

        <button
          type="button"
          onClick={onOpenShareModal}
          className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#1d5869]/60 bg-[#0e1c24] hover:bg-[#132630] hover:border-[#2a7990] text-[#7dd3fc] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>Share Setup</span>
        </button>

        <button
          type="button"
          onClick={onOpenSavePreset}
          className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#6e4e1c]/70 bg-[#1a160e] hover:bg-[#241d11] text-[#e8b04b] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Bookmark className="w-3.5 h-3.5 shrink-0" />
          <span>Save Preset</span>
        </button>

        <button
          type="button"
          onClick={onOpenHelp}
          aria-label="Open formulas and arbitrage help"
          title="Help & Formulas"
          className="p-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#8b95a8] hover:text-[#e5e7eb] shrink-0 transition-colors cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onUpdateData}
          disabled={isRefreshing}
          className="px-2 2xl:px-2.5 py-1.5 rounded border border-[#232836] bg-[#141822] hover:bg-[#1b202d] hover:border-[#374156] text-[#cbd5e1] text-[11px] 2xl:text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#d99a38] shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Update Data</span>
        </button>
      </div>

      <FloatingTooltip anchorRect={statusRect} placement="bottom" maxWidth={290}>
        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-[#e5e7eb]">
            {snapshot.league}
          </div>
          <div className="text-[11px] text-[#94a3b8]">
            Snapshot Timestamp:{' '}
            <span className="num text-[#cbd5e1]">
              {formatTimestamp(snapshot.updatedAt)}
            </span>
          </div>
          <div className="text-[10px] text-[#647084]">
            Stage 1 deterministic PoE 2 snapshot cached in IndexedDB.
          </div>
        </div>
      </FloatingTooltip>
    </header>
  );
};
