import React, { useEffect, useState } from 'react';
import { Database, RefreshCw, Terminal, X } from 'lucide-react';
import type { EngineDiagnostics, MarketSnapshot } from '../types/market';
import { getCacheStatus, type CacheStatus } from '../services/cacheDb';
import { formatTimestamp } from '../utils/formatters';

interface DevDiagnosticsPopoverProps {
  open: boolean;
  snapshot: MarketSnapshot;
  diagnostics: EngineDiagnostics;
  onClose: () => void;
  onResetMockData: () => void;
}

export const DevDiagnosticsPopover: React.FC<DevDiagnosticsPopoverProps> = ({
  open,
  snapshot,
  diagnostics,
  onClose,
  onResetMockData,
}) => {
  const [cacheStatus, setCacheStatus] = useState<CacheStatus | null>(null);
  const [showRawEdges, setShowRawEdges] = useState(false);

  useEffect(() => {
    if (!open) return;
    getCacheStatus().then(setCacheStatus);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, snapshot, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Developer Diagnostics"
      className="fixed bottom-11 right-[331px] z-50 w-[420px] max-w-[92vw] rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl shadow-black/80 overflow-hidden"
    >
      <div className="px-3.5 py-2.5 border-b border-[#232836] bg-[#151923] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-[#d99a38]" />
          <span className="text-xs font-bold text-[#f3f4f6]">
            Engine & Cache Diagnostics
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Dev diagnostics"
          className="p-0.5 rounded text-[#8b95a8] hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3.5 space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2 num text-[11px]">
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">Graph Edges</div>
            <div className="text-[#e5e7eb] font-semibold mt-0.5">
              {diagnostics.eligibleEdges} eligible / {diagnostics.totalEdges} total
            </div>
          </div>
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">DFS Cycles Inspected</div>
            <div className="text-[#e5e7eb] font-semibold mt-0.5">
              {diagnostics.cyclesInspected} ({diagnostics.calcTimeMs.toFixed(2)} ms)
            </div>
          </div>
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">Pruned (≤1.00× raw)</div>
            <div className="text-[#e8b04b] font-semibold mt-0.5">
              {diagnostics.cyclesPrunedByMultiplier} cycles
            </div>
          </div>
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">Filtered (Liq/Gold/ROI)</div>
            <div className="text-[#94a3b8] font-semibold mt-0.5">
              {diagnostics.cyclesFilteredOut} cycles
            </div>
          </div>
        </div>

        {/* IndexedDB Cache Status */}
        <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2.5 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-medium text-[#cbd5e1]">
              <Database className="w-3 h-3 text-[#4ade80]" />
              IndexedDB Snapshot Cache
            </span>
            <span className="num text-[10px] text-[#4ade80]">
              {cacheStatus?.hasSnapshot ? `Active (v${cacheStatus.schemaVersion})` : 'Memory Fallback'}
            </span>
          </div>
          <div className="text-[10px] num text-[#647084]">
            Cached:{' '}
            {cacheStatus?.cachedAt
              ? formatTimestamp(cacheStatus.cachedAt)
              : formatTimestamp(snapshot.updatedAt)}
          </div>
        </div>

        {/* Toggle Raw Graph Edges */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowRawEdges((v) => !v)}
            className="text-[11px] text-[#7dd3fc] hover:underline cursor-pointer"
          >
            {showRawEdges ? 'Hide Raw Edges Sample' : `Inspect Raw Edges (${snapshot.edges.length})`}
          </button>

          <button
            type="button"
            onClick={onResetMockData}
            className="px-2.5 py-1 rounded border border-[#6b2131] bg-[#271116] hover:bg-[#36171e] text-[#fca5a5] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Reset Mock Cache</span>
          </button>
        </div>

        {showRawEdges && (
          <div className="max-h-44 overflow-auto rounded border border-[#232836] bg-[#0b0d11] p-2 num text-[10px] text-[#94a3b8] space-y-1">
            {snapshot.edges.slice(0, 40).map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {e.from} → {e.to} [{e.market}]
                </span>
                <span className="shrink-0 text-[#cbd5e1]">
                  {e.instantGive}:{e.instantGet} · {e.hourlyVolumeEx}Ex/h
                </span>
              </div>
            ))}
            {snapshot.edges.length > 40 && (
              <div className="text-[#647084] pt-1">
                ... +{snapshot.edges.length - 40} more edges
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
