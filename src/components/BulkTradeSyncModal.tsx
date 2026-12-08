import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  BRIDGE_SCRIPT_FILENAME,
  TAMPERMONKEY_BRIDGE_SCRIPT,
} from '../data/tampermonkeyBridgeScript';
import {
  estimateScanDurationSeconds,
  formatDurationEstimate,
  type BulkTradeScanConfig,
  type BulkTradeScanProgress,
  type TradeHubChoice,
  type TradeScanDirection,
  type TradeScanScope,
} from '../services/bulkTradeScanner';
import type { BridgeStatus } from '../services/tradeBridgeService';
import { formatTimestamp } from '../utils/formatters';
import { HelpTooltip } from './HelpTooltip';

interface BulkTradeSyncModalProps {
  open: boolean;
  league: string;
  bridgeStatus: BridgeStatus;
  checkingBridge: boolean;
  staticTagCount: number;
  config: BulkTradeScanConfig;
  estimatedPairCount: number;
  progress: BulkTradeScanProgress;
  activeTradeEdgeCount: number;
  lastScannedAt: string | null;
  onChangeConfig: (
    updater: (prev: BulkTradeScanConfig) => BulkTradeScanConfig
  ) => void;
  onRecheckBridge: () => void;
  onStartScan: () => void;
  onAbortScan: () => void;
  onClearTradeData: () => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'warning') => void;
  onClose: () => void;
}

const SCOPE_OPTIONS: Array<{ id: TradeScanScope; label: string; hint: string }> = [
  { id: 'FAST_SAFE', label: 'Fast Safe', hint: '12 max · ~22s · 0 cooldown' },
  { id: 'STANDARD', label: 'Standard', hint: '24 max · ~2m w/ cooldown' },
  { id: 'DEEP_ACTIVE', label: 'Deep / Active', hint: '36 max · ~3.5m · sidebar' },
];

const DIRECTION_OPTIONS: Array<{ id: TradeScanDirection; label: string }> = [
  { id: 'BUY_ONLY', label: 'Buy on Trade (0g Entry)' },
  { id: 'BOTH', label: 'Both Directions' },
];

const HUB_OPTIONS: Array<{ id: TradeHubChoice; label: string }> = [
  { id: 'EX_DIV', label: 'Ex + Div' },
  { id: 'EX_ONLY', label: 'Ex Only' },
  { id: 'DIV_ONLY', label: 'Div Only' },
];

const SKIP_TOP_OPTIONS: Array<0 | 2 | 3 | 5> = [0, 2, 3, 5];

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const BulkTradeSyncModal: React.FC<BulkTradeSyncModalProps> = ({
  open,
  league,
  bridgeStatus,
  checkingBridge,
  staticTagCount,
  config,
  estimatedPairCount,
  progress,
  activeTradeEdgeCount,
  lastScannedAt,
  onChangeConfig,
  onRecheckBridge,
  onStartScan,
  onAbortScan,
  onClearTradeData,
  onNotify,
  onClose,
}) => {
  const [showInstallSection, setShowInstallSection] = useState(
    !bridgeStatus.connected
  );
  const [showScriptPreview, setShowScriptPreview] = useState(false);
  const [showScanLog, setShowScanLog] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  // Auto-open install guide when modal opens and bridge is not connected
  useEffect(() => {
    if (open) {
      setShowInstallSection(!bridgeStatus.connected);
    }
  }, [open, bridgeStatus.connected]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleDownloadScript = () => {
    const blob = new Blob([TAMPERMONKEY_BRIDGE_SCRIPT], {
      type: 'application/javascript;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = BRIDGE_SCRIPT_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${BRIDGE_SCRIPT_FILENAME}`, 'success');
  };

  const handleCopyScript = async () => {
    const ok = await copyTextReliable(TAMPERMONKEY_BRIDGE_SCRIPT);
    if (ok) {
      setCopiedScript(true);
      onNotify('Copied Tampermonkey bridge script to clipboard', 'success');
      setTimeout(() => setCopiedScript(false), 1800);
    } else {
      onNotify('Could not copy script — use Download .user.js instead', 'warning');
    }
  };

  const pct =
    progress.totalPairs > 0
      ? Math.min(100, Math.round((progress.completedPairs / progress.totalPairs) * 100))
      : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bulk Trade Sync"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] max-h-[88vh] flex flex-col rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl shadow-black/80 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#232836] bg-[#151923] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowLeftRight className="w-4 h-4 text-[#56c8e0] shrink-0" />
            <h2 className="text-sm font-bold text-[#f3f4f6] whitespace-nowrap">
              Bulk Trade Sync
            </h2>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold border border-[#1d5869] bg-[#0d2229] text-[#7dd3fc] whitespace-nowrap">
              TRADE ↔ ALVA
            </span>
            <span className="text-[11px] text-[#647084] truncate">
              · {league}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Bulk Trade Sync modal"
            className="p-1 rounded text-[#8b95a8] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto text-xs">
          {/* Connection Status Banner */}
          <div
            data-testid="bridge-status-banner"
            className={`rounded border px-3 py-2.5 flex items-center justify-between gap-3 ${
              bridgeStatus.connected
                ? 'border-[#1a543a] bg-[#0c1d15]'
                : 'border-[#6e4e1c] bg-[#1f170b]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {bridgeStatus.connected ? (
                <CheckCircle2 className="w-4 h-4 text-[#4ade80] shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#fbbf24] shrink-0" />
              )}
              <div className="min-w-0">
                <div
                  className={`text-xs font-semibold ${
                    bridgeStatus.connected ? 'text-[#4ade80]' : 'text-[#fbbf24]'
                  }`}
                >
                  {bridgeStatus.connected
                    ? `Bridge Connected (v${bridgeStatus.version ?? '1.0.0'})`
                    : 'Tampermonkey Bridge Not Detected'}
                </div>
                <div className="text-[11px] text-[#94a3b8] mt-0.5">
                  {bridgeStatus.connected ? (
                    <>
                      Proxies read-only official PoE 2 Bulk Exchange queries via your
                      browser session
                      {staticTagCount > 0 ? (
                        <span className="text-[#7dd3fc] num">
                          {' '}
                          · {staticTagCount} GGG tags synced
                        </span>
                      ) : null}
                      .
                    </>
                  ) : (
                    'Install the ~70-line userscript below so EXILEFLIP can read live PoE 2 Bulk Trade rates without Cloudflare 403.'
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onRecheckBridge}
              disabled={checkingBridge}
              className="px-2.5 py-1 rounded border border-[#2b3142] bg-[#141822] hover:bg-[#1c2230] text-[#cbd5e1] text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3 h-3 text-[#d99a38] ${
                  checkingBridge ? 'animate-spin' : ''
                }`}
              />
              <span>Re-check</span>
            </button>
          </div>

          {/* Collapsible Install / View Userscript */}
          <div className="rounded border border-[#232836] bg-[#0e1117] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowInstallSection((v) => !v)}
              aria-expanded={showInstallSection}
              className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[#141822] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#cbd5e1]">
                {showInstallSection ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#8b95a8]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[#8b95a8]" />
                )}
                <ShieldCheck className="w-3.5 h-3.5 text-[#d99a38]" />
                <span>Install / View Userscript ({BRIDGE_SCRIPT_FILENAME})</span>
              </span>
              <span className="text-[10px] text-[#647084]">
                Read-only · @connect www.pathofexile.com
              </span>
            </button>

            {showInstallSection && (
              <div className="px-3 pb-3 pt-2 border-t border-[#1f2430] space-y-2.5">
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#cbd5e1] leading-relaxed">
                  <li>
                    Install{' '}
                    <span className="font-semibold text-[#f3f4f6]">Tampermonkey</span>{' '}
                    (or Violentmonkey) in your browser and ensure you are signed in on{' '}
                    <span className="text-[#7dd3fc]">pathofexile.com/trade2</span>.
                  </li>
                  <li>
                    Click{' '}
                    <span className="font-semibold text-[#e8b04b]">
                      Download .user.js
                    </span>{' '}
                    or <span className="font-semibold text-[#cbd5e1]">Copy Script</span>{' '}
                    and add it as a new userscript in Tampermonkey.
                  </li>
                  <li>
                    Reload this tab or click{' '}
                    <span className="font-semibold text-[#4ade80]">Re-check</span> above
                    to verify the bridge connection.
                  </li>
                </ol>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadScript}
                      className="px-2.5 py-1.5 rounded bg-[#d99a38] hover:bg-[#e5a846] text-[#0b0d11] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .user.js</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyScript}
                      className="px-2.5 py-1.5 rounded border border-[#2b3142] bg-[#161a23] hover:bg-[#1e2432] text-[#cbd5e1] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {copiedScript ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                          <span className="text-[#4ade80]">Copied Script</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#8b95a8]" />
                          <span>Copy Script</span>
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowScriptPreview((v) => !v)}
                    className="text-[11px] text-[#7dd3fc] hover:underline cursor-pointer"
                  >
                    {showScriptPreview ? 'Hide source' : 'Inspect source (~70 lines)'}
                  </button>
                </div>

                {showScriptPreview && (
                  <pre className="max-h-44 overflow-auto rounded border border-[#232836] bg-[#0a0c10] p-2.5 text-[10px] num text-[#94a3b8] leading-relaxed">
                    {TAMPERMONKEY_BRIDGE_SCRIPT}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* Scanner Configuration Grid */}
          <div className="rounded border border-[#232836] bg-[#0e1117] p-3 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold tracking-[0.06em] uppercase text-[#d99a38]">
                Scanner Configuration
              </h3>
              <span
                data-testid="modal-scan-estimate"
                className="num text-[11px] text-[#8b95a8]"
              >
                Est.{' '}
                <span className="text-[#e5e7eb] font-semibold">
                  {estimatedPairCount}
                </span>{' '}
                pairs ({formatDurationEstimate(estimateScanDurationSeconds(estimatedPairCount))})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Scan Scope */}
              <div className="space-y-1.5 sm:col-span-2">
                <HelpTooltip tooltipKey="sync_scan_scope" placement="top">
                  <span className="text-[11px] text-[#8b95a8] cursor-help">
                    Scan Scope
                  </span>
                </HelpTooltip>
                <div className="grid grid-cols-3 gap-1.5">
                  {SCOPE_OPTIONS.map((opt) => {
                    const active = config.scope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={progress.running}
                        aria-pressed={active}
                        onClick={() =>
                          onChangeConfig((prev) => ({ ...prev, scope: opt.id }))
                        }
                        className={`px-2 py-1.5 rounded border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                            : 'border-[#232836] bg-[#141822] text-[#cbd5e1] hover:border-[#374156]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold truncate">
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-[#8b95a8] truncate">
                          {opt.hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Direction */}
              <div className="space-y-1.5">
                <HelpTooltip tooltipKey="sync_direction" placement="top">
                  <span className="text-[11px] text-[#8b95a8] cursor-help">
                    Direction
                  </span>
                </HelpTooltip>
                <div className="grid grid-cols-1 gap-1">
                  {DIRECTION_OPTIONS.map((opt) => {
                    const active = config.direction === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={progress.running}
                        aria-pressed={active}
                        onClick={() =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            direction: opt.id,
                          }))
                        }
                        className={`px-2.5 py-1 rounded border text-[11px] font-medium text-left transition-colors cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'border-[#1d5869] bg-[#0e2229] text-[#7dd3fc]'
                            : 'border-[#232836] bg-[#141822] text-[#94a3b8] hover:text-[#e5e7eb]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hub Currencies */}
              <div className="space-y-1.5">
                <HelpTooltip tooltipKey="sync_hubs" placement="top">
                  <span className="text-[11px] text-[#8b95a8] cursor-help">
                    Hub Currencies
                  </span>
                </HelpTooltip>
                <div className="grid grid-cols-3 gap-1">
                  {HUB_OPTIONS.map((opt) => {
                    const active = config.hubs === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={progress.running}
                        aria-pressed={active}
                        onClick={() =>
                          onChangeConfig((prev) => ({ ...prev, hubs: opt.id }))
                        }
                        className={`py-1 rounded border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                            : 'border-[#232836] bg-[#141822] text-[#94a3b8] hover:text-[#e5e7eb]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[10px] text-[#647084]">
                  Always includes Ex ↔ Div & Chaos pairs.
                </div>
              </div>

              {/* Skip Top Offers */}
              <div className="space-y-1.5">
                <HelpTooltip tooltipKey="sync_skip_top" placement="top">
                  <span className="text-[11px] text-[#8b95a8] cursor-help">
                    Skip Top Offers (Anti-Pricefixer)
                  </span>
                </HelpTooltip>
                <div className="grid grid-cols-4 gap-1">
                  {SKIP_TOP_OPTIONS.map((n) => {
                    const active = config.skipTopOffers === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={progress.running}
                        aria-pressed={active}
                        onClick={() =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            skipTopOffers: n,
                          }))
                        }
                        className={`py-1 rounded border text-[11px] num font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                          active
                            ? 'border-[#c88a2e] bg-[#241c0e] text-[#f3d18d]'
                            : 'border-[#232836] bg-[#141822] text-[#94a3b8] hover:text-[#e5e7eb]'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Skip AFK Sellers */}
              <div className="space-y-1.5 flex flex-col justify-end">
                <HelpTooltip tooltipKey="sync_skip_afk" placement="top" className="block">
                  <label className="flex items-center gap-2 px-2.5 py-1.5 rounded border border-[#232836] bg-[#141822] hover:border-[#374156] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={progress.running}
                      checked={config.skipAfk}
                      onChange={(e) =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          skipAfk: e.target.checked,
                        }))
                      }
                      className="accent-[#d99a38] rounded cursor-pointer"
                    />
                    <span className="text-[11px] font-medium text-[#e5e7eb]">
                      Skip AFK Sellers
                    </span>
                  </label>
                </HelpTooltip>
              </div>
            </div>
          </div>

          {/* Live Scan Progress & Controls */}
          <div className="rounded border border-[#232836] bg-[#0e1117] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                {progress.running ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 text-[#56c8e0] animate-spin shrink-0" />
                    <span className="font-semibold text-[#e5e7eb] num whitespace-nowrap">
                      Scanning {progress.completedPairs} / {progress.totalPairs || estimatedPairCount} pairs…
                    </span>
                    {progress.currentPairLabel && (
                      <span className="text-[#94a3b8] truncate">
                        {progress.currentPairLabel}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[#94a3b8]">
                    Active live TRADE edges for{' '}
                    <span className="text-[#e5e7eb] font-medium">{league}</span>:{' '}
                    <span
                      data-testid="modal-active-trade-edges"
                      className="num font-semibold text-[#56c8e0]"
                    >
                      {activeTradeEdgeCount}
                    </span>
                    {lastScannedAt && (
                      <span className="text-[#647084] num">
                        {' '}
                        · synced {formatTimestamp(lastScannedAt)}
                      </span>
                    )}
                  </span>
                )}
              </div>

              {progress.rateLimitText && (
                <span className="num text-[10px] px-1.5 py-0.5 rounded border border-[#232836] bg-[#141822] text-[#94a3b8] shrink-0">
                  RL: {progress.rateLimitText}
                </span>
              )}
            </div>

            {/* Progress Bar */}
            {(progress.running || progress.totalPairs > 0) && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-[#1a1f2c] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      progress.stopTone === 'error'
                        ? 'bg-[#f87171]'
                        : progress.cooldownSeconds > 0
                          ? 'bg-[#fbbf24]'
                          : 'bg-[#56c8e0]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {progress.cooldownSeconds > 0 && (
                  <div
                    data-testid="scan-cooldown-message"
                    className="text-[11px] num text-[#fbbf24]"
                  >
                    Waiting for GGG {progress.cooldownWindowSeconds ?? 90}s
                    rate-limit window: {progress.cooldownSeconds}s...
                  </div>
                )}
              </div>
            )}

            {/* Live Counters */}
            <div className="grid grid-cols-3 gap-2 num text-[11px]">
              <div className="rounded border border-[#1f2430] bg-[#12151c] px-2.5 py-1.5">
                <div className="text-[10px] text-[#647084]">Offers Found</div>
                <div className="font-semibold text-[#e5e7eb] mt-0.5">
                  {progress.offersFoundTotal}
                </div>
              </div>
              <div className="rounded border border-[#1f2430] bg-[#12151c] px-2.5 py-1.5">
                <div className="text-[10px] text-[#647084]">TRADE Edges Added</div>
                <div className="font-semibold text-[#56c8e0] mt-0.5">
                  {progress.edgesAddedCount}
                </div>
              </div>
              <div className="rounded border border-[#1f2430] bg-[#12151c] px-2.5 py-1.5">
                <div className="text-[10px] text-[#647084]">Skipped / Errors</div>
                <div className="font-semibold text-[#cbd5e1] mt-0.5">
                  {progress.skippedCount} /{' '}
                  <span
                    className={
                      progress.errorCount > 0 ? 'text-[#f87171]' : 'text-[#8b95a8]'
                    }
                  >
                    {progress.errorCount}
                  </span>
                </div>
              </div>
            </div>

            {/* Stop / Outcome Banner */}
            {progress.stopReason && (
              <div
                data-testid="scan-stop-reason"
                className={`rounded border px-2.5 py-1.5 text-[11px] leading-relaxed ${
                  progress.stopTone === 'error'
                    ? 'border-[#6b2131] bg-[#271116] text-[#fca5a5]'
                    : progress.stopTone === 'warning'
                      ? 'border-[#6e4e1c] bg-[#21190d] text-[#fbbf24]'
                      : 'border-[#1a543a] bg-[#0c1d15] text-[#4ade80]'
                }`}
              >
                {progress.stopReason}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2">
                {!progress.running ? (
                  <button
                    type="button"
                    onClick={onStartScan}
                    disabled={!bridgeStatus.connected}
                    className="px-3 py-1.5 rounded bg-[#d99a38] hover:bg-[#e5a846] disabled:bg-[#2a2417] disabled:text-[#6b5d3f] text-[#0b0d11] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Start Bulk Trade Scan</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onAbortScan}
                    className="px-3 py-1.5 rounded border border-[#6b2131] bg-[#271116] hover:bg-[#381820] text-[#fca5a5] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Abort Scan</span>
                  </button>
                )}
              </div>

              {activeTradeEdgeCount > 0 && !progress.running && (
                <button
                  type="button"
                  onClick={onClearTradeData}
                  className="px-2.5 py-1.5 rounded border border-[#2b3142] bg-[#161a23] hover:border-[#6b2131] hover:text-[#fca5a5] text-[#94a3b8] text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Trade Data</span>
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Last Scan Log */}
          {progress.logs.length > 0 && (
            <div className="rounded border border-[#232836] bg-[#0e1117] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowScanLog((v) => !v)}
                aria-expanded={showScanLog}
                className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[#141822] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#cbd5e1]">
                  {showScanLog ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#8b95a8]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#8b95a8]" />
                  )}
                  <span>Last Scan Log ({progress.logs.length} pairs)</span>
                </span>
                <span className="num text-[10px] text-[#647084]">
                  {progress.edgesAddedCount} added · {progress.skippedCount} skipped
                </span>
              </button>

              {showScanLog && (
                <div className="border-t border-[#1f2430] max-h-44 overflow-y-auto">
                  <table className="w-full text-[10px] num border-collapse">
                    <thead>
                      <tr className="text-[#647084] border-b border-[#191e29] bg-[#11141c]">
                        <th className="py-1 px-2.5 text-left font-medium">Pair</th>
                        <th className="py-1 px-1.5 text-right font-medium">Min</th>
                        <th className="py-1 px-1.5 text-right font-medium">Offers</th>
                        <th className="py-1 px-2 text-right font-medium">Median Ratio</th>
                        <th className="py-1 px-2.5 text-left font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {progress.logs.map((entry) => (
                        <tr
                          key={entry.id}
                          className="border-b border-[#141822] last:border-b-0"
                        >
                          <td className="py-1 px-2.5 text-[#cbd5e1] truncate max-w-[175px]">
                            {entry.pairLabel}
                          </td>
                          <td className="py-1 px-1.5 text-right text-[#8b95a8]">
                            {entry.minBulkStock}
                          </td>
                          <td className="py-1 px-1.5 text-right text-[#94a3b8]">
                            {entry.offersFound}
                          </td>
                          <td className="py-1 px-2 text-right text-[#56c8e0] font-semibold">
                            {entry.ratioText ?? '—'}
                          </td>
                          <td className="py-1 px-2.5">
                            {entry.status === 'added' ? (
                              <span className="text-[#4ade80]">Added</span>
                            ) : entry.status === 'error' ? (
                              <span className="text-[#f87171]">
                                {entry.reason ?? 'Error'}
                              </span>
                            ) : (
                              <span className="text-[#8b95a8]">
                                {entry.reason ?? 'Skipped'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
