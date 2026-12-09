import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Coins,
  Copy,
  ExternalLink,
  Pin,
  RotateCcw,
  Scale,
  X,
} from 'lucide-react';
import type {
  LoopOverrides,
  LoopSimulationResult,
  MarketType,
  SimulatedStep,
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
import {
  computeRateDeltaPct,
  formatAngeMarketRatio,
  formatUnitValue,
  needsUnitNormalization,
  normalizeToUnitRatio,
  parseDecimalInput,
} from '../utils/ratioFormat';

import { HelpTooltip } from './HelpTooltip';
import { ItemIcon } from './ItemIcon';
import type { ToastActionLink } from './ToastContainer';

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for iframe / restricted contexts
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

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
  const [ratioDrafts, setRatioDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setRatioDrafts({});
  }, [loop?.loopKey]);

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

  const handleCopyText = async (
    id: string,
    text: string,
    toastMessage: string
  ) => {
    await copyTextReliable(text);
    setCopiedId(id);
    onNotify(toastMessage, 'info');
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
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

  const clearStepDrafts = (stepIndex?: number) => {
    if (stepIndex === undefined) {
      setRatioDrafts({});
      return;
    }
    setRatioDrafts((prev) => {
      const next = { ...prev };
      delete next[`${stepIndex}:give`];
      delete next[`${stepIndex}:get`];
      return next;
    });
  };

  const handleRatioDraftChange = (
    stepIndex: number,
    field: 'give' | 'get',
    raw: string
  ) => {
    // Allow digits, at most one dot or comma, and whitespace while typing
    if (!/^[\d\s.,]*$/.test(raw)) return;
    const draftKey = `${stepIndex}:${field}`;
    setRatioDrafts((prev) => ({ ...prev, [draftKey]: raw }));

    const parsed = parseDecimalInput(raw);
    if (parsed === null) return;

    onUpdateOverrides(loop.loopKey, (prev) => {
      const nextSteps = { ...(prev?.steps ?? {}) };
      const curStep = { ...(nextSteps[stepIndex] ?? {}) };
      curStep[field] = parsed;
      nextSteps[stepIndex] = curStep;
      return {
        customBudgetUnits: prev?.customBudgetUnits,
        steps: nextSteps,
      };
    });
  };

  const handleRatioDraftBlur = (stepIndex: number, field: 'give' | 'get') => {
    const draftKey = `${stepIndex}:${field}`;
    setRatioDrafts((prev) => {
      if (!(draftKey in prev)) return prev;
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
  };

  const handleNormalizeStepRatio = (step: SimulatedStep) => {
    const norm = normalizeToUnitRatio(step.effectiveGive, step.effectiveGet);
    if (!norm.valid) return;
    clearStepDrafts(step.stepIndex);
    onUpdateOverrides(loop.loopKey, (prev) => {
      const nextSteps = { ...(prev?.steps ?? {}) };
      const curStep = { ...(nextSteps[step.stepIndex] ?? {}) };
      curStep.give = norm.unitGive;
      curStep.get = norm.unitGet;
      nextSteps[step.stepIndex] = curStep;
      return {
        customBudgetUnits: prev?.customBudgetUnits,
        steps: nextSteps,
      };
    });
  };

  const handleStepFieldChange = (
    stepIndex: number,
    field: 'give' | 'get' | 'goldFeePerUnit',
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

  const handleStepMarketChange = (stepIndex: number, market: MarketType) => {
    onUpdateOverrides(loop.loopKey, (prev) => {
      const nextSteps = { ...(prev?.steps ?? {}) };
      const curStep = { ...(nextSteps[stepIndex] ?? {}) };
      curStep.market = market;
      nextSteps[stepIndex] = curStep;
      return {
        customBudgetUnits: prev?.customBudgetUnits,
        steps: nextSteps,
      };
    });
  };

  const handleResetStep = (stepIndex: number) => {
    clearStepDrafts(stepIndex);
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

  const handleOpenPoETrade = (step: SimulatedStep) => {
    const neededQty = Math.max(1, step.received);
    const res = openTradeSearch({
      league,
      haveItem: step.fromItem,
      wantItem: step.toItem,
      minStock: neededQty,
    });
    onNotify(
      `Opened PoE 2 Bulk Trade: ${step.fromItem.shortName} → ${step.toItem.shortName} (min. stack: ${formatInt(res.minStock)})`,
      'success',
      { href: res.url, label: 'Open Link' }
    );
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
              <HelpTooltip tooltipKey="calc_pin" placement="left">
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
              </HelpTooltip>

              <HelpTooltip tooltipKey="calc_reset" placement="left">
                <button
                  type="button"
                  onClick={() => {
                    clearStepDrafts();
                    onResetOverrides(loop.loopKey);
                  }}
                  disabled={!hasOverrides}
                  className="px-2 py-1 rounded border border-[#232836] bg-[#161a23] hover:bg-[#1e2431] disabled:opacity-40 text-[11px] text-[#cbd5e1] flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  <span>Reset</span>
                </button>
              </HelpTooltip>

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
          <HelpTooltip tooltipKey="calc_budget" placement="left" className="block min-w-0">
            <label
              htmlFor="drawer-loop-budget"
              className="block text-xs font-medium text-[#cbd5e1] cursor-help"
            >
              Loop Budget ({loop.startItem.name})
            </label>
            <div className="text-[11px] text-[#647084] num">
              Sidebar default: {formatInt(defaultBudgetUnits)} {unit} (≈{' '}
              {formatInt(loop.budgetInEx)} Ex)
            </div>
          </HelpTooltip>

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
            const isAnge = step.effectiveMarket === 'ANGE';
            const stepModified =
              step.isRateModified ||
              step.isGoldModified ||
              step.isMarketModified;
            const spendCopyId = `spend-${step.stepIndex}`;
            const recvCopyId = `recv-${step.stepIndex}`;
            const fromNameCopyId = `from-name-${step.stepIndex}`;
            const toNameCopyId = `to-name-${step.stepIndex}`;

            const snapNorm = normalizeToUnitRatio(
              step.edge.instantGive,
              step.edge.instantGet
            );
            const currentNorm = normalizeToUnitRatio(
              step.effectiveGive,
              step.effectiveGet
            );
            const showNormalizeBtn = needsUnitNormalization(
              step.effectiveGive,
              step.effectiveGet
            );
            const rateDeltaPct = step.isRateModified
              ? computeRateDeltaPct(
                  step.effectiveGive,
                  step.effectiveGet,
                  step.edge.instantGive,
                  step.edge.instantGet
                )
              : null;

            const giveDraftKey = `${step.stepIndex}:give`;
            const getDraftKey = `${step.stepIndex}:get`;
            const giveInputValue =
              giveDraftKey in ratioDrafts
                ? ratioDrafts[giveDraftKey]
                : formatUnitValue(step.effectiveGive);
            const getInputValue =
              getDraftKey in ratioDrafts
                ? ratioDrafts[getDraftKey]
                : formatUnitValue(step.effectiveGet);

            const isGiveAnchor =
              !showNormalizeBtn &&
              currentNorm.valid &&
              currentNorm.variableSide === 'get';
            const isGetAnchor =
              !showNormalizeBtn &&
              currentNorm.valid &&
              currentNorm.variableSide === 'give';

            return (
              <div
                key={step.stepIndex}
                data-testid={`calc-step-card-${step.stepIndex}`}
                className={`rounded-md border p-3 space-y-2.5 ${
                  !step.executable
                    ? 'border-[#6b2131] bg-[#1b1014]'
                    : stepModified
                      ? 'border-[#1d5869] bg-[#121922]'
                      : 'border-[#232836] bg-[#141822]'
                }`}
              >
                {/* Step Header with Fixed-Width Clickable ANGE | TRADE Switcher */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="num text-[11px] font-bold text-[#8b95a8] whitespace-nowrap">
                      Step {step.stepIndex + 1}
                    </span>

                    <HelpTooltip tooltipKey="calc_market_switch" placement="left">
                      <div
                        role="group"
                        aria-label={`Step ${step.stepIndex + 1} execution market`}
                        className="inline-flex items-center rounded border border-[#232836] bg-[#0b0d11] p-0.5 shrink-0"
                      >
                        <button
                          type="button"
                          aria-pressed={isAnge}
                          onClick={() =>
                            handleStepMarketChange(step.stepIndex, 'ANGE')
                          }
                          className={`w-[42px] py-0.5 rounded-sm text-[9px] font-bold tracking-wider text-center transition-colors cursor-pointer ${
                            isAnge
                              ? 'bg-[#241c0e] border border-[#6e4e1c] text-[#e8b04b]'
                              : 'border border-transparent text-[#647084] hover:text-[#cbd5e1]'
                          }`}
                        >
                          ANGE
                        </button>
                        <button
                          type="button"
                          aria-pressed={!isAnge}
                          onClick={() =>
                            handleStepMarketChange(step.stepIndex, 'TRADE')
                          }
                          className={`w-[44px] py-0.5 rounded-sm text-[9px] font-bold tracking-wider text-center transition-colors cursor-pointer ${
                            !isAnge
                              ? 'bg-[#0e2229] border border-[#1d5869] text-[#56c8e0]'
                              : 'border border-transparent text-[#647084] hover:text-[#cbd5e1]'
                          }`}
                        >
                          TRADE
                        </button>
                      </div>
                    </HelpTooltip>

                    {stepModified && (
                      <span
                        data-testid={`step-modified-badge-${step.stepIndex}`}
                        className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider bg-[#0e2229] border border-[#1d5869] text-[#56c8e0] whitespace-nowrap"
                      >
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
                        title="Reset step to snapshot defaults"
                        className="p-1 rounded border border-[#1d5869] bg-[#0e2229] text-[#56c8e0] hover:bg-[#15323c] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Pair Title matching PoE 2 Ange 1:1 (LEFT = I WANT / toItem  ←  RIGHT = I HAVE / fromItem) */}
                <div
                  data-testid={`step-pair-header-${step.stepIndex}`}
                  className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs font-semibold min-w-0"
                >
                  {/* LEFT: I WANT (toItem — what you receive) */}
                  <span
                    data-testid={`step-want-header-${step.stepIndex}`}
                    className="inline-flex items-center gap-1 min-w-0 text-[#e8b04b]"
                  >
                    <ItemIcon item={step.toItem} />
                    <span className="truncate" title={`I Want: ${step.toItem.name}`}>
                      {step.toItem.name}
                    </span>
                    <HelpTooltip tooltipKey="calc_copy_item_name" placement="left">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            toNameCopyId,
                            step.toItem.name,
                            `Copied item name: ${step.toItem.name}`
                          )
                        }
                        aria-label={`Copy ${step.toItem.name} name`}
                        className="p-0.5 rounded text-[#647084] hover:text-[#f3d18d] hover:bg-[#1a202d] transition-colors cursor-pointer shrink-0"
                      >
                        {copiedId === toNameCopyId ? (
                          <Check className="w-3 h-3 text-[#4ade80]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </HelpTooltip>
                  </span>

                  {/* CENTER: Arrow pointing from I HAVE (right) to I WANT (left) */}
                  <ArrowLeft
                    className="w-3.5 h-3.5 text-[#647084] shrink-0"
                    aria-hidden="true"
                  />

                  {/* RIGHT: I HAVE (fromItem — what you pay) */}
                  <span
                    data-testid={`step-have-header-${step.stepIndex}`}
                    className="inline-flex items-center justify-end gap-1 min-w-0 text-[#f3f4f6]"
                  >
                    <ItemIcon item={step.fromItem} />
                    <span className="truncate" title={`I Have: ${step.fromItem.name}`}>
                      {step.fromItem.name}
                    </span>
                    <HelpTooltip tooltipKey="calc_copy_item_name" placement="left">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            fromNameCopyId,
                            step.fromItem.name,
                            `Copied item name: ${step.fromItem.name}`
                          )
                        }
                        aria-label={`Copy ${step.fromItem.name} name`}
                        className="p-0.5 rounded text-[#647084] hover:text-[#e5e7eb] hover:bg-[#1a202d] transition-colors cursor-pointer shrink-0"
                      >
                        {copiedId === fromNameCopyId ? (
                          <Check className="w-3 h-3 text-[#4ade80]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </HelpTooltip>
                  </span>
                </div>

                {/* Ange Market Ratio Preview + Unit-1 Editable Inputs + Profitability Direction */}
                <div className="rounded border border-[#232836] bg-[#0c0f15] px-2.5 py-2 space-y-2">
                  {/* Top Strip: Ange In-Game Market Ratio (Want : Have) */}
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#1b202c]">
                    <HelpTooltip
                      tooltipKey="calc_ange_market_ratio"
                      placement="left"
                    >
                      <span className="text-[10px] font-medium text-[#94a3b8] cursor-help whitespace-nowrap">
                        Ange Market Ratio (Want : Have)
                      </span>
                    </HelpTooltip>
                    <HelpTooltip
                      tooltipKey="calc_ange_market_ratio"
                      placement="left"
                    >
                      <span
                        data-testid={`step-ange-ratio-${step.stepIndex}`}
                        className="num text-xs font-bold text-[#f3d18d] bg-[#241c0e]/75 border border-[#6e4e1c]/65 px-1.5 py-0.5 rounded whitespace-nowrap cursor-help"
                      >
                        {formatAngeMarketRatio(
                          step.effectiveGive,
                          step.effectiveGet
                        )}
                      </span>
                    </HelpTooltip>
                  </div>

                  {/* Sub-header: Snapshot Reference (Want : Have) + Live Rate Delta Pill + Optional 1-Click Normalize Button */}
                  <div className="flex items-center justify-between gap-2 min-h-[20px] text-[10px] text-[#647084]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <HelpTooltip tooltipKey="calc_ratio" placement="left">
                        <span
                          data-testid={`step-snapshot-ratio-${step.stepIndex}`}
                          className="num cursor-help whitespace-nowrap"
                        >
                          Snapshot: {formatUnitValue(snapNorm.unitGet)} :{' '}
                          {formatUnitValue(snapNorm.unitGive)}
                        </span>
                      </HelpTooltip>
                      {rateDeltaPct !== null && rateDeltaPct > 0.05 && (
                        <span
                          data-testid={`step-rate-delta-${step.stepIndex}`}
                          className="px-1.5 py-0.5 rounded text-[9px] font-bold num tracking-tight bg-[#0d2419] border border-[#1a543a] text-[#4ade80] whitespace-nowrap"
                        >
                          Better (+{rateDeltaPct.toFixed(1)}%)
                        </span>
                      )}
                      {rateDeltaPct !== null && rateDeltaPct < -0.05 && (
                        <span
                          data-testid={`step-rate-delta-${step.stepIndex}`}
                          className="px-1.5 py-0.5 rounded text-[9px] font-bold num tracking-tight bg-[#2a1117] border border-[#6b2131] text-[#f87171] whitespace-nowrap"
                        >
                          Worse ({rateDeltaPct.toFixed(1)}%)
                        </span>
                      )}
                    </div>
                    {showNormalizeBtn && (
                      <button
                        type="button"
                        data-testid={`normalize-ratio-step-${step.stepIndex}`}
                        onClick={() => handleNormalizeStepRatio(step)}
                        title="Normalize both sides so the smaller side equals 1"
                        className="px-1.5 py-0.5 rounded border border-[#1d5869] bg-[#0e2229] hover:bg-[#14303a] text-[10px] font-medium text-[#7dd3fc] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Scale className="w-2.5 h-2.5 shrink-0" />
                        <span>Normalize to 1</span>
                      </button>
                    )}
                  </div>

                  {/* Unit-1 Editable Inputs matching PoE 2 Ange 1:1 (Left: I Want / Get : Right: I Have / Give) */}
                  <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
                    {/* Left: I Want (Get — what you receive) */}
                    <div className="min-w-0">
                      <label
                        htmlFor={`step-${step.stepIndex}-get`}
                        title={`I Want (${step.toItem.name})`}
                        className="block text-[10px] text-[#8b95a8] mb-0.5 truncate"
                      >
                        I Want ({step.toItem.shortName})
                      </label>
                      <input
                        id={`step-${step.stepIndex}-get`}
                        data-testid={`step-get-input-${step.stepIndex}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={getInputValue}
                        onChange={(e) =>
                          handleRatioDraftChange(
                            step.stepIndex,
                            'get',
                            e.target.value
                          )
                        }
                        onBlur={() =>
                          handleRatioDraftBlur(step.stepIndex, 'get')
                        }
                        className={`w-full rounded border px-2 py-1 text-right text-xs num focus:border-[#56c8e0] focus:text-[#f3f4f6] focus:outline-none transition-colors ${
                          isGetAnchor
                            ? 'border-[#1f2430] bg-[#0e1117] text-[#647084]'
                            : 'border-[#3a455d] bg-[#141925] text-[#f3f4f6] font-semibold'
                        }`}
                      />
                      {currentNorm.valid &&
                        currentNorm.variableSide === 'get' && (
                          <div
                            data-testid={`step-dir-hint-${step.stepIndex}`}
                            className="mt-1 flex items-center justify-end gap-1.5 text-[10px] leading-tight whitespace-nowrap"
                          >
                            <span className="text-[#4ade80] font-medium">
                              ↑ higher = better
                            </span>
                            <span className="text-[#f87171]/80">↓ worse</span>
                          </div>
                        )}
                    </div>

                    <span className="pt-5 num text-xs font-bold text-[#647084]">
                      :
                    </span>

                    {/* Right: I Have (Give — what you pay) */}
                    <div className="min-w-0">
                      <label
                        htmlFor={`step-${step.stepIndex}-give`}
                        title={`I Have (${step.fromItem.name})`}
                        className="block text-[10px] text-[#8b95a8] mb-0.5 truncate"
                      >
                        I Have ({step.fromItem.shortName})
                      </label>
                      <input
                        id={`step-${step.stepIndex}-give`}
                        data-testid={`step-give-input-${step.stepIndex}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={giveInputValue}
                        onChange={(e) =>
                          handleRatioDraftChange(
                            step.stepIndex,
                            'give',
                            e.target.value
                          )
                        }
                        onBlur={() =>
                          handleRatioDraftBlur(step.stepIndex, 'give')
                        }
                        className={`w-full rounded border px-2 py-1 text-right text-xs num focus:border-[#56c8e0] focus:text-[#f3f4f6] focus:outline-none transition-colors ${
                          isGiveAnchor
                            ? 'border-[#1f2430] bg-[#0e1117] text-[#647084]'
                            : 'border-[#3a455d] bg-[#141925] text-[#f3f4f6] font-semibold'
                        }`}
                      />
                      {currentNorm.valid &&
                        currentNorm.variableSide === 'give' && (
                          <div
                            data-testid={`step-dir-hint-${step.stepIndex}`}
                            className="mt-1 flex items-center justify-end gap-1.5 text-[10px] leading-tight whitespace-nowrap"
                          >
                            <span className="text-[#4ade80] font-medium">
                              ↓ lower = better
                            </span>
                            <span className="text-[#f87171]/80">↑ worse</span>
                          </div>
                        )}
                    </div>
                  </div>

                  {currentNorm.valid &&
                    currentNorm.variableSide === 'equal' && (
                      <div
                        data-testid={`step-dir-hint-${step.stepIndex}`}
                        className="text-center text-[10px] text-[#4ade80] font-medium leading-tight"
                      >
                        I Want ↑ / I Have ↓ better
                      </div>
                    )}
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
                    {/* LEFT: Receive (I Want — aligns vertically under I Want) */}
                    <div
                      data-testid={`step-receive-box-${step.stepIndex}`}
                      className="rounded border border-[#1f2430] bg-[#0e1117] px-2.5 py-1.5 flex items-center justify-between gap-1"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#647084]">
                          Receive (I Want)
                        </div>
                        <div className="num text-xs font-semibold text-[#4ade80] truncate">
                          {formatInt(step.received)} {step.toItem.shortName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            recvCopyId,
                            String(step.received),
                            `Copied Step ${step.stepIndex + 1} Receive: ${step.received}`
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

                    {/* RIGHT: Spend (I Have — aligns vertically under I Have) */}
                    <div
                      data-testid={`step-spend-box-${step.stepIndex}`}
                      className="rounded border border-[#1f2430] bg-[#0e1117] px-2.5 py-1.5 flex items-center justify-between gap-1"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#647084]">
                          Spend (I Have)
                        </div>
                        <div className="num text-xs font-semibold text-[#e5e7eb] truncate">
                          {formatInt(step.spent)} {step.fromItem.shortName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            spendCopyId,
                            String(step.spent),
                            `Copied Step ${step.stepIndex + 1} Spend: ${step.spent}`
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
                  </div>
                )}

                {/* Leftover / Stash Dust Display */}
                {step.executable && step.leftover > 0 && (
                  <HelpTooltip
                    tooltipKey={
                      step.stepIndex === 0
                        ? 'calc_kept_in_stash'
                        : 'calc_stash_dust'
                    }
                    placement="left"
                    className="block"
                  >
                    <div
                      className={`rounded px-2.5 py-1.5 text-[11px] num border cursor-help ${
                        step.stepIndex === 0
                          ? 'border-[#232836] bg-[#10141d] text-[#94a3b8]'
                          : 'border-[#6e4e1c]/60 bg-[#241c0e]/70 text-[#e8b04b]'
                      }`}
                    >
                      {step.stepIndex === 0
                        ? `Kept in stash: ${formatInt(step.leftover)} ${step.fromItem.shortName}`
                        : `Stash dust (excluded from profit): ${formatInt(step.leftover)} ${step.fromItem.name}`}
                    </div>
                  </HelpTooltip>
                )}

                {/* Gold Fee Row (+ compact Bulk Trade check on ANGE steps) */}
                <div className="pt-1.5 border-t border-[#1f2430] flex items-center justify-between gap-2 flex-wrap text-xs">
                  {isAnge ? (
                    <>
                      <HelpTooltip
                        tooltipKey="calc_gold_unit"
                        placement="left"
                        className="flex items-center gap-1.5 min-w-0"
                      >
                        <Coins className="w-3.5 h-3.5 text-[#d99a38] shrink-0" />
                        <label
                          htmlFor={`step-${step.stepIndex}-gold`}
                          className="text-[11px] text-[#8b95a8] whitespace-nowrap cursor-help"
                        >
                          Gold/u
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
                          className="w-16 rounded border border-[#2b3142] bg-[#0b0d11] px-1.5 py-0.5 text-right text-xs num text-[#e5c07b] focus:border-[#d99a38] focus:outline-none"
                        />
                        <span className="num text-[11px] font-medium text-[#e5c07b] whitespace-nowrap">
                          {formatGold(step.stepGold)}
                        </span>
                      </HelpTooltip>

                      <HelpTooltip
                        tooltipKey="calc_check_bulk_trade"
                        placement="left"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenPoETrade(step)}
                          disabled={!step.executable}
                          className="px-2 py-0.5 rounded border border-[#2a3142] bg-[#161a23] hover:bg-[#1e2433] hover:border-[#3b465e] hover:text-[#e5e7eb] disabled:opacity-40 text-[10px] font-medium text-[#94a3b8] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ExternalLink className="w-3 h-3 text-[#56c8e0] shrink-0" />
                          <span>
                            Check Bulk Trade (min.{' '}
                            <span className="num">
                              {formatInt(Math.max(1, step.received))}
                            </span>
                            )
                          </span>
                        </button>
                      </HelpTooltip>
                    </>
                  ) : (
                    <span className="text-[11px] font-medium text-[#56c8e0]">
                      0 Gold (Bulk Trade)
                    </span>
                  )}
                </div>

                {/* TRADE-only CTA Button */}
                {!isAnge && (
                  <button
                    type="button"
                    onClick={() => handleOpenPoETrade(step)}
                    disabled={!step.executable}
                    className="w-full py-1.5 px-3 rounded border border-[#1d5869] bg-[#0e2229] hover:bg-[#13303a] hover:border-[#2a7990] disabled:opacity-40 text-[#7dd3fc] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      Open PoE Trade (min. stack:{' '}
                      <span className="num">
                        {formatInt(Math.max(1, step.received))}
                      </span>
                      )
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
