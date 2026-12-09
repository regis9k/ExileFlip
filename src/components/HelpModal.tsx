import React, { useEffect } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="EXILEFLIP Help and Formulas"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#232836] bg-[#151923] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#d99a38]" />
            <h2 className="text-sm font-bold text-[#f3f4f6]">
              EXILEFLIP — Exact Integer Arbitrage & Strategy Guide
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help modal"
            className="p-1 rounded border border-[#232836] text-[#8b95a8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs text-[#cbd5e1] leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d99a38]">
              1. Instant (ANGE) vs. Hybrid Bulk Trade Arbitrage
            </h3>
            <p>
              <strong className="text-[#e8b04b]">ANGE</strong> steps execute
              immediately on Ange&apos;s Currency Exchange using live taker ratios
              and cost per-item Gold (synced from{' '}
              <span className="num text-[#cbd5e1]">poe2db.tw/Currency_Exchange</span>
              ) per received unit.{' '}
              <strong className="text-[#56c8e0]">TRADE</strong> steps use
              conventional bulk Trade (zero Gold fee, requires whispering or bulk
              buyout).{' '}
              <strong className="text-[#f3f4f6]">Hybrid ≤1T</strong> restricts
              chains to at most one bulk Trade step paired with instant Ange
              liquidation for fast execution.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d99a38]">
              2. Exact Integer Step-by-Step Math
            </h3>
            <p>
              Path of Exile 2 trades whole stackable items — fractional multipliers
              frequently overestimate profit at small budgets. For every step with
              Ange Market Ratio{' '}
              <code className="num text-[#e5e7eb]">I Want Y : I Have X</code>:
            </p>
            <div className="rounded border border-[#232836] bg-[#0b0d11] p-2.5 num text-[11px] text-[#94a3b8] space-y-1">
              <div>received = floor((inputUnits × Y) / X)</div>
              <div>spent = min(inputUnits, ceil((received × X) / Y))</div>
              <div>leftover = inputUnits − spent</div>
              <div>stepGold = ANGE ? received × goldFeePerUnit(toItem) : 0</div>
            </div>
            <p>
              Step 1 leftover stays safely in your stash in your starting base
              currency and is returned to your final balance. Intermediate
              leftovers (Steps 2+) are shown transparently as{' '}
              <strong className="text-[#e8b04b]">Stash Dust</strong> and are{' '}
              <em>never</em> counted toward Net Profit.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d99a38]">
              3. Profit / 1k Gold & Liquidity Warnings
            </h3>
            <ul className="list-disc pl-4 space-y-1 text-[#94a3b8]">
              <li>
                <strong className="text-[#e5e7eb]">Real ROI %</strong> ={' '}
                <span className="num">Net Profit / Deployed Capital × 100</span>.
              </li>
              <li>
                <strong className="text-[#e5e7eb]">Profit / 1k Gold</strong> ranks
                loops by Gold efficiency. Profitable 0-Gold pure Trade loops display{' '}
                <span className="num text-[#56c8e0]">0g (∞)</span> and rank first.
              </li>
              <li>
                <strong className="text-[#f87171]">Liquidity Warning</strong>{' '}
                triggers whenever your loop budget (in Ex equiv.) exceeds your
                configured{' '}
                <strong className="text-[#e5e7eb]">Liq. Warn (% of 1h Vol)</strong>{' '}
                limit (default <span className="num">20%</span>) on the tightest
                step, protecting against thin-market slippage traps.
              </li>
            </ul>
            <div className="rounded-r border-l-2 border-[#d99a38]/75 bg-[#0b0d11] px-3 py-2 text-[11px] text-[#cbd5e1] space-y-1">
              <div className="font-semibold text-[#e8b04b]">
                Example (at default 20%):
              </div>
              <p className="leading-snug">
                If a step trades <span className="num text-[#e5e7eb]">1,000 Ex/h</span>,
                budgets up to <span className="num text-[#4ade80]">200 Ex</span> are
                safe. A <span className="num text-[#f87171]">500 Ex</span> budget (
                <span className="num">50%</span> of hourly volume) triggers the warning.
                Raise the limit to <span className="num">50%–100%</span> on slower
                leagues (e.g. Standard) or if you plan to split trades into smaller
                batches.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
