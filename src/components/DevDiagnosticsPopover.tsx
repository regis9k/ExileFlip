import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  FileJson,
  FlaskConical,
  Loader2,
  RefreshCw,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import type {
  DataSourceMode,
  EngineDiagnostics,
  MarketSnapshot,
  TradeLinkResponse,
} from '../types/market';
import { getCacheStatus, type CacheStatus } from '../services/cacheDb';
import { requestTradeLink } from '../services/tradeLinkService';
import { formatTimestamp } from '../utils/formatters';

interface DevDiagnosticsPopoverProps {
  open: boolean;
  snapshot: MarketSnapshot;
  diagnostics: EngineDiagnostics;
  dataSourceMode: DataSourceMode;
  selectedLeague: string;
  onClose: () => void;
  onResetCache: () => void;
  onImportSnapshotJson: (
    raw: string
  ) => { ok: boolean; error?: string } | Promise<{ ok: boolean; error?: string }>;
}

function formatAgeMs(ageMs: number | null): string {
  if (ageMs === null || !Number.isFinite(ageMs)) return 'fresh';
  const secs = Math.max(0, Math.floor(ageMs / 1000));
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  if (mins < 60) return `${mins}m ${rem}s ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

async function copyTextReliable(text: string): Promise<boolean> {
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }

  if (!copied && typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch {
      copied = false;
    }
  }

  return copied;
}

export const DevDiagnosticsPopover: React.FC<DevDiagnosticsPopoverProps> = ({
  open,
  snapshot,
  diagnostics,
  dataSourceMode,
  selectedLeague,
  onClose,
  onResetCache,
  onImportSnapshotJson,
}) => {
  const [cacheStatus, setCacheStatus] = useState<CacheStatus | null>(null);
  const [showRawEdges, setShowRawEdges] = useState(false);
  const [showSchemaSample, setShowSchemaSample] = useState(false);
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  // GGG Trade API Probe state
  const [testingTradeApi, setTestingTradeApi] = useState(false);
  const [tradeProbeResult, setTradeProbeResult] =
    useState<TradeLinkResponse | null>(null);
  const [copiedTradeProbe, setCopiedTradeProbe] = useState(false);

  useEffect(() => {
    if (!open) return;
    const effectiveLeague = snapshot.league || selectedLeague;
    const effectiveMode: DataSourceMode =
      snapshot.source === 'mock' && dataSourceMode === 'MOCK'
        ? 'MOCK'
        : dataSourceMode;
    getCacheStatus(effectiveLeague, effectiveMode).then(setCacheStatus);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, snapshot, selectedLeague, dataSourceMode, onClose]);

  if (!open) return null;

  const apiDiag = snapshot.apiDiagnostics;
  const dualSideEdges = apiDiag?.dualSideEdges ?? 0;
  const realPairEdges = apiDiag?.realPairEdges ?? 0;
  const overviewFallbackEdges = apiDiag?.overviewFallbackEdges ?? 0;
  const detailsFetchedCount = apiDiag?.detailsFetchedCount ?? 0;
  const detailsSucceededCount = apiDiag?.detailsSucceededCount ?? 0;
  const stalePairsSkipped = apiDiag?.stalePairsSkipped ?? 0;
  const outlierPairsSkipped = apiDiag?.outlierPairsSkipped ?? 0;
  const synthesizedEdges = apiDiag?.synthesizedEdges ?? 0;

  const schemaExportPayload = {
    source: snapshot.source,
    league: snapshot.league,
    ...(snapshot.statusReason ? { statusReason: snapshot.statusReason } : {}),
    ...(snapshot.lastApiError ? { lastApiError: snapshot.lastApiError } : {}),
    counts: apiDiag
      ? {
          detailsFetchedCount: apiDiag.detailsFetchedCount ?? 0,
          detailsSucceededCount: apiDiag.detailsSucceededCount ?? 0,
          realPairEdges: apiDiag.realPairEdges ?? 0,
          dualSideEdges: apiDiag.dualSideEdges ?? 0,
          overviewFallbackEdges: apiDiag.overviewFallbackEdges ?? 0,
          stalePairsSkipped: apiDiag.stalePairsSkipped ?? 0,
          outlierPairsSkipped: apiDiag.outlierPairsSkipped ?? 0,
          synthesizedEdges: apiDiag.synthesizedEdges ?? 0,
        }
      : null,
    goldFeesMeta: apiDiag?.goldFeesMeta ?? null,
    samplePayloads: apiDiag?.samplePayloads ?? null,
    endpointResults: apiDiag?.endpointResults ?? [],
  };
  const schemaJsonString = JSON.stringify(schemaExportPayload, null, 2);

  const tradeProbeJsonString = tradeProbeResult
    ? JSON.stringify(
        {
          ok: tradeProbeResult.ok,
          status: tradeProbeResult.status,
          blockedByCloudflare: tradeProbeResult.blockedByCloudflare ?? false,
          ...(tradeProbeResult.total !== undefined
            ? { total: tradeProbeResult.total }
            : {}),
          ...(tradeProbeResult.url ? { url: tradeProbeResult.url } : {}),
          ...(tradeProbeResult.resolvedWantTag
            ? {
                resolvedWantTag: tradeProbeResult.resolvedWantTag,
                resolvedHaveTag: tradeProbeResult.resolvedHaveTag,
              }
            : {}),
          ...(tradeProbeResult.topOffersSample
            ? { topOffersSample: tradeProbeResult.topOffersSample }
            : {}),
          ...(tradeProbeResult.error ? { error: tradeProbeResult.error } : {}),
        },
        null,
        2
      )
    : '';

  const handleCopySchemaJson = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const copied = await copyTextReliable(schemaJsonString);
    if (copied) {
      setCopiedSchema(true);
      setTimeout(() => setCopiedSchema(false), 1500);
    }
  };

  const handleTestTradeApi = async () => {
    setTestingTradeApi(true);
    try {
      const res = await requestTradeLink({
        league: selectedLeague,
        wantName: 'Exalted Orb',
        wantId: 'exalted',
        haveName: 'Divine Orb',
        haveId: 'divine',
        minStock: 100,
      });
      setTradeProbeResult(res);
    } finally {
      setTestingTradeApi(false);
    }
  };

  const handleCopyTradeProbe = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!tradeProbeJsonString) return;
    const copied = await copyTextReliable(tradeProbeJsonString);
    if (copied) {
      setCopiedTradeProbe(true);
      setTimeout(() => setCopiedTradeProbe(false), 1500);
    }
  };

  const handleLoadJson = async () => {
    setPasteError(null);
    if (!rawJsonInput.trim()) {
      setPasteError('Paste a captured /api/prices JSON response first.');
      return;
    }
    const res = await onImportSnapshotJson(rawJsonInput);
    if (!res.ok) {
      setPasteError(res.error ?? 'Failed to import snapshot JSON.');
    } else {
      setRawJsonInput('');
      setShowPastePanel(false);
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 z-40"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Developer Diagnostics"
        className="fixed bottom-11 right-[331px] z-50 w-[480px] max-w-[92vw] max-h-[82vh] flex flex-col rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl shadow-black/80 overflow-hidden"
      >
      <div className="px-3.5 py-2.5 border-b border-[#232836] bg-[#151923] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-[#d99a38]" />
          <span className="text-xs font-bold text-[#f3f4f6]">
            Engine, API & Cache Diagnostics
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

      <div className="p-3.5 space-y-2.5 text-xs overflow-y-auto">
        {/* Provider & League Summary */}
        <div className="rounded border border-[#1f2430] bg-[#0d1016] px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
          <div className="min-w-0">
            <div className="text-[#647084] text-[10px]">
              Active Provider & League
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span
                className={`num font-semibold ${
                  snapshot.source === 'mock'
                    ? snapshot.isFallback
                      ? 'text-[#fbbf24]'
                      : 'text-[#94a3b8]'
                    : 'text-[#4ade80]'
                }`}
              >
                {snapshot.source}
              </span>
              {snapshot.isFallback && (
                <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-[#241c0e] border border-[#6e4e1c] text-[#fbbf24]">
                  FALLBACK
                </span>
              )}
              <span className="text-[#4b5568]">·</span>
              <span className="text-[#e5e7eb] truncate">{snapshot.league}</span>
            </div>
          </div>

          <div className="text-right shrink-0 num">
            <div className="text-[10px] text-[#647084]">Fetch Time</div>
            <div className="text-[#cbd5e1] font-semibold">
              {apiDiag?.elapsedMs !== undefined ? `${apiDiag.elapsedMs} ms` : 'local'}
            </div>
          </div>
        </div>

        {/* Engine & Edge Stats Grid */}
        <div className="grid grid-cols-2 gap-2 num text-[11px]">
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">Graph Edges (Dual / Synth)</div>
            <div className="text-[#e5e7eb] font-semibold mt-0.5">
              {diagnostics.eligibleEdges}/{diagnostics.totalEdges} e ·{' '}
              <span className="text-[#56c8e0]">{dualSideEdges} bid/ask</span>
              {apiDiag?.synthesizedEdges !== undefined && (
                <span className="text-[#647084]"> · {synthesizedEdges} synth</span>
              )}
            </div>
          </div>
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">Real Pairs / Details API</div>
            <div className="text-[#e5e7eb] font-semibold mt-0.5">
              <span className="text-[#4ade80]">{realPairEdges} real</span> ·{' '}
              <span className="text-[#94a3b8]">{overviewFallbackEdges} fb</span> ·{' '}
              <span className="text-[#e8b04b]">
                {detailsSucceededCount}/{detailsFetchedCount}
              </span>
            </div>
            {(stalePairsSkipped > 0 || outlierPairsSkipped > 0) && (
              <div className="text-[10px] text-[#647084] mt-0.5">
                Skipped: {stalePairsSkipped} stale · {outlierPairsSkipped} outlier
              </div>
            )}
          </div>
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">DFS Cycles Inspected</div>
            <div className="text-[#e5e7eb] font-semibold mt-0.5">
              {diagnostics.cyclesInspected} ({diagnostics.calcTimeMs.toFixed(2)} ms)
            </div>
          </div>
          <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2">
            <div className="text-[#647084]">Pruned / Filtered</div>
            <div className="text-[#e8b04b] font-semibold mt-0.5">
              {diagnostics.cyclesPrunedByMultiplier} raw ·{' '}
              <span className="text-[#94a3b8]">
                {diagnostics.cyclesFilteredOut} filt
              </span>
            </div>
          </div>
        </div>

        {/* poe2db Gold Fees Status */}
        <div
          data-testid="diagnostics-gold-fees"
          className="rounded border border-[#1f2430] bg-[#0d1016] px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-[#cbd5e1]">
                poe2db Gold Fees
              </span>
              <span
                className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                  apiDiag?.goldFeesMeta?.source === 'poe2db-live'
                    ? 'border-[#1f5a38] bg-[#0f2419] text-[#4ade80]'
                    : 'border-[#6e4e1c] bg-[#241c0e] text-[#e8b04b]'
                }`}
              >
                {apiDiag?.goldFeesMeta?.source ?? 'fallback'}
              </span>
            </div>
            <div className="text-[10px] num text-[#647084] mt-0.5 truncate">
              {apiDiag?.goldFeesMeta
                ? `${apiDiag.goldFeesMeta.matchedItemsCount}/${apiDiag.goldFeesMeta.totalItems} items matched · ${apiDiag.goldFeesMeta.parsedCount} poe2db rows`
                : `Built-in verified poe2db fallback (${snapshot.items.length} items)`}
            </div>
            {apiDiag?.goldFeesMeta?.error && (
              <div className="text-[10px] text-[#fbbf24] mt-0.5 truncate">
                {apiDiag.goldFeesMeta.error}
              </div>
            )}
          </div>
          {apiDiag?.goldFeesMeta?.fetchedAt && (
            <div className="text-right shrink-0 num text-[10px] text-[#647084]">
              {formatTimestamp(apiDiag.goldFeesMeta.fetchedAt)}
            </div>
          )}
        </div>

        {/* IndexedDB Cache Status */}
        <div className="rounded border border-[#1f2430] bg-[#0d1016] p-2.5 space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-medium text-[#cbd5e1]">
              <Database className="w-3 h-3 text-[#4ade80]" />
              IndexedDB Cache ({dataSourceMode})
            </span>
            <span className="num text-[10px] text-[#4ade80]">
              {cacheStatus?.hasSnapshot
                ? `v${cacheStatus.schemaVersion} · ${formatAgeMs(cacheStatus.ageMs)}`
                : 'Not cached'}
            </span>
          </div>
          <div className="text-[10px] num text-[#647084]">
            Snapshot:{' '}
            {formatTimestamp(
              cacheStatus?.cachedAt ?? snapshot.fetchedAt ?? snapshot.updatedAt
            )}
          </div>
          {snapshot.statusReason && (
            <div
              data-testid="diagnostics-status-reason"
              className={`text-[10px] pt-0.5 ${
                snapshot.lastApiError ? 'text-[#f87171]' : 'text-[#fbbf24]'
              }`}
            >
              {snapshot.statusReason}
            </div>
          )}
        </div>

        {/* Last Live API Error Details (when /api/prices fails with HTTP 5xx/4xx or invalid JSON) */}
        {snapshot.lastApiError && (
          <div
            data-testid="last-api-error-box"
            className="rounded border border-[#6b2131] bg-[#241015] p-2.5 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#fca5a5]">
                Last Live API Error
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold num bg-[#3b151e] border border-[#7f283c] text-[#f87171]">
                {typeof snapshot.lastApiError.status === 'number'
                  ? `HTTP ${snapshot.lastApiError.status}`
                  : snapshot.lastApiError.status}
              </span>
            </div>
            <div className="text-[10px] num text-[#cbd5e1] truncate" title={snapshot.lastApiError.url}>
              URL: {snapshot.lastApiError.url}
            </div>
            <pre className="max-h-24 overflow-auto rounded border border-[#4a1824] bg-[#140a0d] p-1.5 text-[10px] num text-[#fca5a5] leading-relaxed whitespace-pre-wrap break-all">
              {snapshot.lastApiError.snippet}
            </pre>
          </div>
        )}

        {/* GGG Trade API Server Probe */}
        <div className="rounded border border-[#1f2430] bg-[#0d1016] overflow-hidden">
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <FlaskConical className="w-3.5 h-3.5 text-[#56c8e0] shrink-0" />
              <span className="text-[11px] font-medium text-[#cbd5e1] truncate">
                GGG Trade API
              </span>
              <span className="px-1 py-0.2 rounded text-[9px] font-semibold border border-[#2b3142] bg-[#161a23] text-[#8b95a8] shrink-0">
                Server Probe
              </span>
              {tradeProbeResult && (
                <span
                  className={`num text-[10px] font-semibold shrink-0 ${
                    tradeProbeResult.ok
                      ? 'text-[#4ade80]'
                      : tradeProbeResult.blockedByCloudflare
                        ? 'text-[#f87171]'
                        : 'text-[#fbbf24]'
                  }`}
                >
                  {tradeProbeResult.ok
                    ? `ok (${tradeProbeResult.total ?? 0})`
                    : tradeProbeResult.blockedByCloudflare
                      ? `CF ${tradeProbeResult.status ?? ''}`
                      : `err ${tradeProbeResult.status ?? ''}`}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {tradeProbeResult && (
                <button
                  type="button"
                  onClick={handleCopyTradeProbe}
                  className="px-2 py-0.5 rounded border border-[#2b3142] bg-[#161a23] hover:bg-[#1e2432] text-[10px] font-medium text-[#cbd5e1] flex items-center gap-1 cursor-pointer"
                >
                  {copiedTradeProbe ? (
                    <>
                      <Check className="w-3 h-3 text-[#4ade80]" />
                      <span className="text-[#4ade80]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-[#8b95a8]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleTestTradeApi}
                disabled={testingTradeApi}
                className="px-2 py-0.5 rounded border border-[#1d5869] bg-[#0e2229] hover:bg-[#13303a] disabled:opacity-50 text-[10px] font-semibold text-[#7dd3fc] flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                {testingTradeApi && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Test GGG Trade API</span>
              </button>
            </div>
          </div>

          {tradeProbeResult && (
            <div className="border-t border-[#1f2430] p-2 bg-[#0a0c10]">
              <pre
                data-testid="trade-probe-output"
                className="max-h-36 overflow-auto text-[10px] num text-[#94a3b8] leading-relaxed whitespace-pre-wrap break-all"
              >
                {tradeProbeJsonString}
              </pre>
            </div>
          )}
        </div>

        {/* Per-Endpoint Status Table (from /api/prices) */}
        {apiDiag && apiDiag.endpointResults.length > 0 && (
          <div className="rounded border border-[#1f2430] bg-[#0d1016] overflow-hidden">
            <div className="px-2.5 py-1.5 border-b border-[#1f2430] flex items-center justify-between text-[10px] text-[#8b95a8] font-semibold uppercase tracking-wider">
              <span>Upstream Endpoints</span>
              <span className="num text-[#647084]">
                {apiDiag.endpointResults.length} calls
              </span>
            </div>
            <div className="max-h-32 overflow-y-auto">
              <table className="w-full text-[10px] num border-collapse">
                <thead>
                  <tr className="text-[#647084] border-b border-[#191e29]">
                    <th className="py-1 px-2 text-left font-medium">Category</th>
                    <th className="py-1 px-1.5 text-right font-medium">HTTP</th>
                    <th className="py-1 px-1.5 text-right font-medium">Items</th>
                    <th className="py-1 px-2 text-left font-medium">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {apiDiag.endpointResults.map((ep, idx) => {
                    const isOk =
                      typeof ep.status === 'number' &&
                      ep.status >= 200 &&
                      ep.status < 300;
                    return (
                      <tr
                        key={`${ep.url}-${ep.category}-${idx}`}
                        className="border-b border-[#141822] last:border-b-0"
                      >
                        <td
                          title={ep.url}
                          className="py-1 px-2 text-[#cbd5e1] truncate max-w-[140px]"
                        >
                          {ep.category}
                        </td>
                        <td
                          className={`py-1 px-1.5 text-right font-semibold ${
                            isOk ? 'text-[#4ade80]' : 'text-[#f87171]'
                          }`}
                        >
                          {ep.status}
                        </td>
                        <td className="py-1 px-1.5 text-right text-[#e5e7eb]">
                          {ep.itemCount}
                        </td>
                        <td className="py-1 px-2 text-[#94a3b8] truncate max-w-[130px]">
                          {ep.error ?? 'ok'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Collapsible Upstream Schema Sample + 1-Click Copy JSON */}
        <div className="rounded border border-[#1f2430] bg-[#0d1016] overflow-hidden">
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSchemaSample((v) => !v)}
              aria-expanded={showSchemaSample}
              className="flex items-center gap-1.5 text-[11px] font-medium text-[#cbd5e1] hover:text-white transition-colors cursor-pointer min-w-0"
            >
              {showSchemaSample ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#8b95a8] shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#8b95a8] shrink-0" />
              )}
              <span className="truncate">Upstream Schema Sample</span>
              {apiDiag?.samplePayloads?.detailsProbe && (
                <span className="num text-[10px] text-[#56c8e0] shrink-0">
                  (details {apiDiag.samplePayloads.detailsProbe.status})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopySchemaJson}
              className="px-2 py-0.5 rounded border border-[#2b3142] bg-[#161a23] hover:bg-[#1e2432] text-[10px] font-medium text-[#cbd5e1] flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
            >
              {copiedSchema ? (
                <>
                  <Check className="w-3 h-3 text-[#4ade80]" />
                  <span className="text-[#4ade80]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-[#8b95a8]" />
                  <span>Copy JSON</span>
                </>
              )}
            </button>
          </div>

          {showSchemaSample && (
            <div className="border-t border-[#1f2430] p-2 bg-[#0a0c10]">
              {apiDiag?.samplePayloads || (apiDiag?.endpointResults?.length ?? 0) > 0 ? (
                <pre className="max-h-44 overflow-auto text-[10px] num text-[#94a3b8] leading-relaxed whitespace-pre-wrap break-all">
                  {schemaJsonString}
                </pre>
              ) : (
                <div className="text-[10px] text-[#647084] py-1">
                  No upstream sample payloads in Mock mode. Fetch live data on Vercel or paste a captured /api/prices JSON response below.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Action Links Row */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowRawEdges((v) => !v)}
              className="text-[11px] text-[#7dd3fc] hover:underline cursor-pointer"
            >
              {showRawEdges
                ? 'Hide Raw Edges'
                : `Raw Edges (${snapshot.edges.length})`}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPastePanel((v) => !v);
                setPasteError(null);
              }}
              className="text-[11px] text-[#e8b04b] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <FileJson className="w-3 h-3" />
              <span>Paste Snapshot JSON</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onResetCache}
            className="px-2.5 py-1 rounded border border-[#6b2131] bg-[#271116] hover:bg-[#36171e] text-[#fca5a5] text-[11px] font-medium flex items-center gap-1 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Reset Cache</span>
          </button>
        </div>

        {/* Paste Snapshot JSON Panel */}
        {showPastePanel && (
          <div className="rounded border border-[#2a3142] bg-[#0b0d11] p-2.5 space-y-2">
            <div className="text-[10px] text-[#94a3b8]">
              Paste a captured <code className="text-[#e8b04b]">/api/prices</code>{' '}
              JSON payload to test live snapshots in preview:
            </div>
            <textarea
              aria-label="Paste snapshot JSON"
              rows={4}
              value={rawJsonInput}
              onChange={(e) => setRawJsonInput(e.target.value)}
              placeholder='{"source":"live-poeninja","league":"Forbidden Rites","items":[...],"edges":[...]}'
              className="w-full rounded border border-[#232836] bg-[#12151c] p-2 text-[10px] num text-[#e5e7eb] placeholder:text-[#4b5568] focus:border-[#d99a38] focus:outline-none resize-y"
            />
            {pasteError && (
              <div className="text-[10px] text-[#f87171]">{pasteError}</div>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPastePanel(false);
                  setPasteError(null);
                }}
                className="px-2 py-1 rounded border border-[#232836] bg-[#161a23] text-[#94a3b8] hover:text-[#e5e7eb] text-[11px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLoadJson}
                className="px-2.5 py-1 rounded bg-[#d99a38] hover:bg-[#e5a846] text-[#0b0d11] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>Load Snapshot</span>
              </button>
            </div>
          </div>
        )}

        {/* Raw Edges Preview */}
        {showRawEdges && (
          <div className="max-h-40 overflow-auto rounded border border-[#232836] bg-[#0b0d11] p-2 num text-[10px] text-[#94a3b8] space-y-1">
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
    </>
  );
};
