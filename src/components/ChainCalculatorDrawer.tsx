import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Coins,
  Copy,
  ExternalLink,
  Loader2,
  Pin,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  LoopOverrides,
  LoopSimulationResult,
  SimulatedStep,
  StepOverride,
} from '../types/market';
import { openTradeSearch } from '../services/tradeLinkService';
import {
  formatGold,
  formatInt,
  formatPct,
  formatProfitPer1kGold,
  formatSignedInt,
  formatVolumeEx,
} from '../utils/formatters';

import type { ToastActionLink } from './ToastContainer';

interface ChainCalculatorDrawerProps {
  loop: LoopSimulationResult | null;
  baselineLoop: LoopSimulationResult | null;
  league: string;
  isPinned: boolean;
  overrides?: LoopOverrides;
  defaultBudgetUnits: number;
  onClose: () => void;
  onTogglePin: (loopKey: string) => void;
  onUpdateOverrides: (
    loopKey: string,
    updater: (prev: LoopOverrides | undefined) => LoopOverrides | undefined
  ) => void;
  onResetOverrides: (loopKey: string) => void;
  onNotify: (
    message: string,
    tone?: 'info' | 'success' | 'warning',
    actionLink?: ToastActionLink
  ) => void;
}

export const ChainCalculatorDrawer: React.FC<ChainCalculatorDrawerProps> = ({
  loop,
  baselineLoop,
  league,
  isPinned,
  overrides,
  defaultBudgetUnits,
  onClose,
  onTogglePin,
  onUpdateOverrides,
  onResetOverrides,
  onNotify,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openingTradeStep, setOpeningTradeStep] = useState<number | null>(null);

  useEffect(() => {
    if (!loop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loop, onClose]);

  if (!loop) return null;

  const hasOverrides = Boolean(
    overrides &&
      (overrides.customBudgetUnits !== undefined ||
        Object.keys(overrides.steps).length > 0)
  );

  const unit = loop.startItem.shortName;
  const isProfitable = loop.executable && loop.netProfit > 0;
  const baselineNet = baselineLoop ? baselineLoop.netProfit : loop.netProfit;
  const deltaVsSnapshot = loop.netProfit - baselineNet;

  const handleCopyNumber = async (id: string, value: number, label: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(value));
      }
      setCopiedId(id);
      onNotify(`Copied ${label}: ${value}`, 'info');
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
    } catch {
      onNotify(`Value: ${value}`, 'info');
    }
  };

  const handleBudgetChange = (raw: string) => {
    onUpdateOverrides(loop.loopKey, (prev) => {
      const steps = prev?.steps ?? {};
      if (raw.trim() === '') {
        return { customBudgetUnits: 0, steps };
      }
      const val = Number(raw);
      if (!Number.isFinite(val)) return prev;
      const clamped = Math.max(0, Math.min(1_000_000, Math.floor(val)));
      return { customBudgetUnits: clamped, steps };
    });
  };

  const handleStepFieldChange = (
    stepIndex: number,
    field: keyof StepOverride,
    raw: string
  ) => {
    onUpdateOverrides(loop.loopKey, (prev) => {
      const nextSteps = { ...(prev?.steps ?? {}) };
      const curStep = { ...(nextSteps[stepIndex] ?? {}) };

      if (raw.trim() === '') {
        curStep[field] = 0;
      } else {
        const num = Number(raw);
        if (!Number.isFinite(num)) return prev;
        curStep[field] = Math.max(0, num);
      }

      nextSteps[stepIndex] = curStep;
      return {
        customBudgetUnits: prev?.customBudgetUnits,
        steps: nextSteps,
      };
    });
  };

  const handleResetStep = (stepIndex: number) => {
    onUpdateOverrides(loop.loopKey, (prev) => {
      if (!prev) return undefined;
      const nextSteps = { ...prev.steps };
      delete nextSteps[stepIndex];
      if (
        prev.customBudgetUnits === undefined &&
        Object.keys(nextSteps).length === 0
      ) {
        return undefined;
      }
      return {
        customBudgetUnits: prev.customBudgetUnits,
        steps: nextSteps,
      };
    });
  };

  const handleOpenPoETrade = async (step: SimulatedStep) => {
    const neededQty = Math.max(1, step.received);
    setOpeningTradeStep(step.stepIndex);
    try {
      const res = await openTradeSearch({
        league,
        haveItem: step.fromItem,
        wantItem: step.toItem,
        spendAmount: step.spent,
        receiveAmount: step.received,
        minStock: neededQty,
        giveRatio: step.effectiveGive,
        getRatio: step.effectiveGet,
      });

      if (res.ok) {
        const countNote =
          typeof res.total === 'number' ? ` (${res.total} listings)` : '';
        onNotify(
          `Opened live PoE 2 Bulk Trade for ${neededQty} ${step.toItem.shortName}${countNote}`,
          'success',
          { href: res.url, label: 'Open Link' }
        );
      } else {
        const cause = res.blockedByCloudflare
          ? 'Cloudflare blocked direct query'
          : res.reason ?? 'Direct query unavailable';
        const copyNote = res.copiedToClipboard
          ? 'filter summary copied & opened Exchange'
          : 'opened Exchange';
        onNotify(
          `Plan B (${cause}): ${copyNote} (min. stack: ${neededQty} ${step.toItem.shortName})`,
          'warning',
          { href: res.url, label: 'Open Exchange' }
        );
      }
    } finally {
      setOpeningTradeStep((cur) => (cur === step.stepIndex ? null : cur));
    }
  };

  const routeShortSummary = [
    loop.startItem.shortName,
    ...loop.steps.map((s) => s.toItem.shortName),
  ].join(' → ');

  return (
    <>
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/55 z-30 transition-opacity"
      />

      {/* Slide-over Drawer (fixed right edge, zero shift to underlying table) */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Chain Calculator Drawer"
        className="fixed top-0 right-0 h-screen w-[440px] max-w-[95vw] z-40 bg-[#0f1219] border-l border-[#2a3142] shadow-2xl shadow-black/80 flex flex-col"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#232836] bg-[#131720] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-bold tracking-[0.08em] text-[#d99a38] uppercase whitespace-nowrap">
                CHAIN CALCULATOR
              </span>
              {hasOverrides && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider bg-[#0e2229] border border-[#1d5869] text-[#56c8e0] whitespace-nowrap shrink-0">
                  MODIFIED
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onTogglePin(loop.loopKey)}
                aria-pressed={isPinned}
                className={`px-2 py-1 rounded border text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                  isPinned
                    ? 'border-[#6e4e1c] bg-[#241c0e] text-[#e8b04b]'
                    : 'border-[#232836] bg-[#161a23] text-[#cbd5e1] hover:border-[#374156]'
                }`}
              >
                <Pin className="w-3 h-3 shrink-0" />
                <span>{isPinned ? 'Pinned' : 'Pin Loop'}</span>
              </button>

              <button
                type="button"
                onClick={() => onResetOverrides(loop.loopKey)}
                disabled={!hasOverrides}
                title="Reset all manual overrides"
                className="px-2 py-1 rounded border border-[#232836] bg-[#161a23] hover:bg-[#1e2431] disabled:opacity-40 text-[11px] text-[#cbd5e1] flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Chain Calculator"
                className="p-1 rounded border border-[#232836] bg-[#161a23] hover:bg-[#1e2431] text-[#8b95a8] hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded border border-[#232836] bg-[#161a23] num text-[10px] font-semibold text-[#94a3b8] whitespace-nowrap shrink-0">
              {loop.stepCount}-step
            </span>
            <h2 className="text-sm font-semibold text-[#f3f4f6] truncate">
              {routeShortSummary}
            </h2>
          </div>
        </div>

        {/* Native Loop Budget Control */}
        <div className="px-4 py-2.5 border-b border-[#1f2430] bg-[#11141c] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <label
              htmlFor="drawer-loop-budget"
              className="block text-xs font-medium text-[#cbd5e1]"
            >
              Loop Budget ({loop.startItem.name})
            </label>
            <div className="text-[11px] text-[#647084] num">
              Sidebar default: {formatInt(defaultBudgetUnits)} {unit} (≈{' '}
              {formatInt(loop.budgetInEx)} Ex)
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <input
              id="drawer-loop-budget"
              type="number"
              min={0}
              max={1000000}
              value={loop.budgetUnits}
              onChange={(e) => handleBudgetChange(e.target.value)}
              className="w-24 rounded border border-[#2b3142] bg-[#0b0d11] px-2.5 py-1 text-right text-xs num font-semibold text-[#f3f4f6] focus:border-[#d99a38] focus:outline-none"
            />
            <span className="num text-xs font-medium text-[#d99a38] w-10">
              {unit}
            </span>
          </div>
        </div>

        {/* Scrollable Step Cards */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {loop.steps.map((step) => {
            const isAlva = step.edge.market === 'ALVA';
            const stepModified = step.isRateModified || step.isGoldModified;
            const spendCopyId = `spend-${step.stepIndex}`;
            const recvCopyId = `recv-${step.stepIndex}`;

            return (
              <div
                key={step.stepIndex}
                className={`rounded-md border p-3 space-y-2.5 ${
                  !step.executable
                    ? 'border-[#6b2131] bg-[#1b1014]'
                    : stepModified
                      ? 'border-[#1d5869] bg-[#121922]'
                      : 'border-[#232836] bg-[#141822]'
                }`}
              >
                {/* Step Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="num text-[11px] font-bold text-[#8b95a8]">
                      Step {step.stepIndex + 1}
                    </span>
                    <span
                      className={`inline-flex items-center justify-center w-[44px] py-0.5 rounded text-[9px] font-bold tracking-wider border shrink-0 ${
                        isAlva
                          ? 'bg-[#241c0e] border-[#6e4e1c] text-[#e8b04b]'
                          : 'bg-[#0e2229] border-[#1d5869] text-[#56c8e0]'
                      }`}
                    >
                      {step.edge.market}
                    </span>
                    {stepModified && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider bg-[#0e2229] border border-[#1d5869] text-[#56c8e0]">
                        Modified
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="num text-[11px] text-[#8b95a8]">
                      {formatVolumeEx(step.edge.hourlyVolumeEx)}
                    </span>
                    {stepModified && (
                      <button
                        type="button"
                        onClick={() => handleResetStep(step.stepIndex)}
                        aria-label={`Reset Step ${step.stepIndex + 1} overrides`}
                        title="Reset step to snapshot rate"
                        className="p-1 rounded border border-[#1d5869] bg-[#0e2229] text-[#56c8e0] hover:bg-[#15323c] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Pair Title */}
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f3f4f6]">
                  <span className="truncate">{step.fromItem.name}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#647084] shrink-0" />
                  <span className="truncate text-[#e8b04b]">
                    {step.toItem.name}
                  </span>
                </div>

                {/* Manual Rate Correction (Alva Alt-Inspect Format) */}
                <div className="rounded border border-[#232836] bg-[#0c0f15] px-2.5 py-2">
                  <div className="flex items-center justify-between text-[10px] text-[#647084] mb-1.5">
                    <span>Exchange Ratio (Alt-Inspect Format)</span>
                    <span className="num">
                      Snapshot: {step.edge.instantGive} : {step.edge.instantGet}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 flex items-center gap-1.5">
                      <label
                        htmlFor={`step-${step.stepIndex}-give`}
                        className="text-[11px] text-[#8b95a8] shrink-0"
                      >
                        Give
                      </label>
                      <input
                        id={`step-${step.stepIndex}-give`}
                        type="number"
                        min={0}
                        step="any"
                        value={step.effectiveGive}
                        onChange={(e) =>
                          handleStepFieldChange(
                            step.stepIndex,
                            'give',
                            e.target.value
                          )
                        }
                        className="w-full rounded border border-[#2b3142] bg-[#121620] px-2 py-1 text-right text-xs num text-[#e5e7eb] focus:border-[#56c8e0] focus:outline-none"
                      />
                    </div>
                    <span className="num text-xs font-bold text-[#647084]">:</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <label
                        htmlFor={`step-${step.stepIndex}-get`}
                        className="text-[11px] text-[#8b95a8] shrink-0"
                      >
                        Get
                      </label>
                      <input
                        id={`step-${step.stepIndex}-get`}
                        type="number"
                        min={0}
                        step="any"
                        value={step.effectiveGet}
                        onChange={(e) =>
                          handleStepFieldChange(
                            step.stepIndex,
                            'get',
                            e.target.value
                          )
                        }
                        className="w-full rounded border border-[#2b3142] bg-[#121620] px-2 py-1 text-right text-xs num text-[#e5e7eb] focus:border-[#56c8e0] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Exact Integer Execution Readout */}
                {!step.executable ? (
                  <div className="rounded border border-[#6b2131] bg-[#271116] px-2.5 py-2 text-[11px] text-[#fca5a5] flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#f87171]" />
                    <span>
                      Insufficient input ({formatInt(step.inputUnits)}{' '}
                      {step.fromItem.shortName}) or invalid ratio — receives 0{' '}
                      {step.toItem.shortName}.
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded border border-[#1f2430] bg-[#0e1117] px-2.5 py-1.5 flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#647084]">Spend</div>
                        <div className="num text-xs font-semibold text-[#e5e7eb] truncate">
                          {formatInt(step.spent)} {step.fromItem.shortName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyNumber(
                            spendCopyId,
                            step.spent,
                            `Step ${step.stepIndex + 1} Spend`
                          )
                        }
                        aria-label={`Copy Step ${step.stepIndex + 1} spend amount`}
                        className="p-1 rounded hover:bg-[#1a202d] text-[#8b95a8] hover:text-white cursor-pointer shrink-0"
                      >
                        {copiedId === spendCopyId ? (
                          <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="rounded border border-[#1f2430] bg-[#0e1117] px-2.5 py-1.5 flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#647084]">Receive</div>
                        <div className="num text-xs font-semibold text-[#4ade80] truncate">
                          {formatInt(step.received)} {step.toItem.shortName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyNumber(
                            recvCopyId,
                            step.received,
                            `Step ${step.stepIndex + 1} Receive`
                          )
                        }
                        aria-label={`Copy Step ${step.stepIndex + 1} receive amount`}
                        className="p-1 rounded hover:bg-[#1a202d] text-[#8b95a8] hover:text-white cursor-pointer shrink-0"
                      >
                        {copiedId === recvCopyId ? (
                          <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Leftover / Stash Dust Display */}
                {step.executable && step.leftover > 0 && (
                  <div
                    className={`rounded px-2.5 py-1.5 text-[11px] num border ${
                      step.stepIndex === 0
                        ? 'border-[#232836] bg-[#10141d] text-[#94a3b8]'
                        : 'border-[#6e4e1c]/60 bg-[#241c0e]/70 text-[#e8b04b]'
                    }`}
                  >
                    {step.stepIndex === 0
                      ? `Kept in stash: ${formatInt(step.leftover)} ${step.fromItem.shortName}`
                      : `Stash dust (excluded from profit): ${formatInt(step.leftover)} ${step.fromItem.name}`}
                  </div>
                )}

                {/* Gold Fee Row */}
                <div className="pt-1.5 border-t border-[#1f2430] flex items-center justify-between gap-2 text-xs">
                  {isAlva ? (
                    <>
                      <div className="flex items-center gap-1.5">
                        <Coins className="w-3.5 h-3.5 text-[#d99a38] shrink-0" />
                        <label
                          htmlFor={`step-${step.stepIndex}-gold`}
                          className="text-[11px] text-[#8b95a8]"
                        >
                          Gold/unit
                        </label>
                        <input
                          id={`step-${step.stepIndex}-gold`}
                          type="number"
                          min={0}
                          value={step.effectiveGoldFeePerUnit}
                          onChange={(e) =>
                            handleStepFieldChange(
                              step.stepIndex,
                              'goldFeePerUnit',
                              e.target.value
                            )
                          }
                          className="w-20 rounded border border-[#2b3142] bg-[#0b0d11] px-2 py-0.5 text-right text-xs num text-[#e5c07b] focus:border-[#d99a38] focus:outline-none"
                        />
                      </div>
                      <span className="num text-xs font-medium text-[#e5c07b]">
                        {formatGold(step.stepGold)}
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] font-medium text-[#56c8e0]">
                      0 Gold (Bulk Trade)
                    </span>
                  )}
                </div>

                {/* TRADE-only CTA Button */}
                {!isAlva && (
                  <button
                    type="button"
                    onClick={() => handleOpenPoETrade(step)}
                    disabled={!step.executable || openingTradeStep === step.stepIndex}
                    className="w-full py-1.5 px-3 rounded border border-[#1d5869] bg-[#0e2229] hover:bg-[#13303a] hover:border-[#2a7990] disabled:opacity-40 text-[#7dd3fc] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {openingTradeStep === step.stepIndex ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ExternalLink className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {openingTradeStep === step.stepIndex
                        ? 'Building PoE Trade link…'
                        : 'Open PoE Trade (min. stack: '}
                      {openingTradeStep !== step.stepIndex && (
                        <>
                          <span className="num">
                            {formatInt(Math.max(1, step.received))}
                          </span>
                          )
                        </>
                      )}
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Sticky Bottom Summary Card */}
        <div
          className={`p-4 border-t shrink-0 space-y-2.5 ${
            isProfitable
              ? 'border-[#1a543a] bg-[#0c1c15]'
              : 'border-[#6b2131] bg-[#1e0f13]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-bold uppercase tracking-wider ${
                isProfitable ? 'text-[#4ade80]' : 'text-[#f87171]'
              }`}
            >
              {!loop.executable
                ? 'Chain Blocked (0 Units)'
                : isProfitable
                  ? 'Profitable Chain'
                  : 'Unprofitable / Break-Even'}
            </span>
            <span
              className={`num text-[11px] font-medium ${
                deltaVsSnapshot === 0
                  ? 'text-[#8b95a8]'
                  : deltaVsSnapshot > 0
                    ? 'text-[#4ade80]'
                    : 'text-[#f87171]'
              }`}
            >
              {deltaVsSnapshot === 0
                ? 'Matches snapshot'
                : `${formatSignedInt(deltaVsSnapshot)} ${unit} vs snapshot`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-white/10 bg-black/25 px-2.5 py-1.5">
              <div className="text-[10px] text-[#94a3b8]">Net Profit</div>
              <div
                data-testid="drawer-net-profit"
                className={`num text-sm font-bold ${
                  isProfitable ? 'text-[#4ade80]' : 'text-[#f87171]'
                }`}
              >
                {formatSignedInt(loop.netProfit)} {unit}
              </div>
            </div>

            <div className="rounded border border-white/10 bg-black/25 px-2.5 py-1.5">
              <div className="text-[10px] text-[#94a3b8]">Real ROI %</div>
              <div
                className={`num text-sm font-bold ${
                  isProfitable ? 'text-[#4ade80]' : 'text-[#f87171]'
                }`}
              >
                {formatPct(loop.realRoiPct)}
              </div>
            </div>

            <div className="rounded border border-white/10 bg-black/25 px-2.5 py-1.5">
              <div className="text-[10px] text-[#94a3b8]">Total Gold</div>
              <div className="num text-xs font-semibold text-[#e5c07b]">
                {formatGold(loop.totalGold)}
              </div>
            </div>

            <div className="rounded border border-white/10 bg-black/25 px-2.5 py-1.5">
              <div className="text-[10px] text-[#94a3b8]">Profit / 1k Gold</div>
              <div className="num text-xs font-semibold text-[#e5e7eb]">
                {formatProfitPer1kGold(
                  loop.profitPer1kGold,
                  loop.totalGold,
                  loop.netProfit,
                  unit
                )}
              </div>
            </div>
          </div>

          {loop.stashDust.length > 0 && (
            <div className="text-[11px] text-[#e8b04b] num">
              Excluded intermediate dust:{' '}
              {loop.stashDust
                .map((d) => `${formatInt(d.amount)} ${d.item.shortName}`)
                .join(', ')}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
