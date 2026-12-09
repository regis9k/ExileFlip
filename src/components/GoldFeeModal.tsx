import React, { useEffect, useMemo, useState } from 'react';
import { Coins, RotateCcw, Search, X } from 'lucide-react';
import {
  ALL_CATEGORIES,
  CATEGORY_LABELS,
  type GoldFeesMeta,
  type Item,
  type ItemCategory,
} from '../types/market';
import {
  DEFAULT_CATEGORY_GOLD_FEES,
  hasItemSpecificGoldFee,
  resolveBaselineItemGoldFee,
} from '../data/goldFees';
import { ItemIcon } from './ItemIcon';

interface GoldFeeModalProps {
  open: boolean;
  items: Item[];
  customGoldFees: Record<string, number>;
  categoryGoldFees: Partial<Record<ItemCategory, number>>;
  goldFeesMeta?: GoldFeesMeta;
  onUpdateGoldFee: (itemId: string, fee: number | null) => void;
  onUpdateCategoryGoldFee: (category: ItemCategory, fee: number | null) => void;
  onResetAllGoldFees: () => void;
  onClose: () => void;
}

export const GoldFeeModal: React.FC<GoldFeeModalProps> = ({
  open,
  items,
  customGoldFees,
  categoryGoldFees,
  goldFeesMeta,
  onUpdateGoldFee,
  onUpdateCategoryGoldFee,
  onResetAllGoldFees,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.shortName.toLowerCase().includes(q) ||
        CATEGORY_LABELS[i.category].toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!open) return null;

  const customItemCount = Object.keys(customGoldFees).length;
  const customCategoryCount = Object.keys(categoryGoldFees).length;
  const totalCustomCount = customItemCount + customCategoryCount;

  const isLivePoe2db = goldFeesMeta?.source === 'poe2db-live';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ange Gold Fee Table"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[85vh] rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#232836] bg-[#151923] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Coins className="w-4 h-4 text-[#d99a38] shrink-0" />
            <h2 className="text-sm font-bold text-[#f3f4f6]">
              Ange Gold Fee Table (per unit received)
            </h2>
            <span
              data-testid="gold-fee-source-badge"
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold num border ${
                isLivePoe2db
                  ? 'border-[#1f5a38] bg-[#0f2419] text-[#4ade80]'
                  : 'border-[#6e4e1c] bg-[#241c0e] text-[#e8b04b]'
              }`}
            >
              {isLivePoe2db && goldFeesMeta
                ? `poe2db live · ${goldFeesMeta.matchedItemsCount}/${goldFeesMeta.totalItems}`
                : 'poe2db fallback catalog'}
            </span>
            {totalCustomCount > 0 && (
              <span className="num text-[11px] text-[#56c8e0]">
                · {totalCustomCount} custom
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="reset-all-gold-fees-btn"
              onClick={onResetAllGoldFees}
              disabled={totalCustomCount === 0}
              className="px-2.5 py-1 rounded border border-[#232836] bg-[#161a23] hover:bg-[#1e2431] disabled:opacity-40 text-xs text-[#cbd5e1] flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset to poe2db Defaults</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gold Fee Table"
              className="p-1 rounded border border-[#232836] text-[#8b95a8] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Fallback Defaults Section */}
        <div
          data-testid="category-gold-fees-section"
          className="px-4 py-2.5 border-b border-[#1f2430] bg-[#0d1016] space-y-2"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-[#cbd5e1]">
              Category Fallback Defaults
            </span>
            <span className="text-[10px] text-[#647084]">
              Used only when an item has no poe2db or item-specific Gold fee
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {ALL_CATEGORIES.map((cat) => {
              const isCustomCat = categoryGoldFees[cat] !== undefined;
              const val = isCustomCat
                ? categoryGoldFees[cat]!
                : DEFAULT_CATEGORY_GOLD_FEES[cat];

              return (
                <div
                  key={cat}
                  className="flex items-center justify-between gap-1.5 rounded border border-[#1f2430] bg-[#12151c] px-2 py-1"
                >
                  <span className="text-[11px] text-[#94a3b8] truncate">
                    {CATEGORY_LABELS[cat]}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min={0}
                      aria-label={`Category fallback gold fee for ${CATEGORY_LABELS[cat]}`}
                      value={val}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          onUpdateCategoryGoldFee(cat, 0);
                          return;
                        }
                        const num = Number(raw);
                        if (!Number.isFinite(num)) return;
                        onUpdateCategoryGoldFee(cat, Math.max(0, Math.round(num)));
                      }}
                      className={`w-16 rounded border px-1.5 py-0.5 text-right text-[11px] num focus:outline-none ${
                        isCustomCat
                          ? 'border-[#1d5869] bg-[#0e2229] text-[#56c8e0]'
                          : 'border-[#2b3142] bg-[#0b0d11] text-[#e5c07b] focus:border-[#d99a38]'
                      }`}
                    />
                    {isCustomCat && (
                      <button
                        type="button"
                        onClick={() => onUpdateCategoryGoldFee(cat, null)}
                        title="Reset category fallback"
                        aria-label={`Reset category fallback for ${CATEGORY_LABELS[cat]}`}
                        className="p-0.5 rounded text-[#56c8e0] hover:bg-[#15323c] cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Search & Info Bar */}
        <div className="px-4 py-2 border-b border-[#1f2430] bg-[#0f1218] flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#647084] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item, ticker, or category..."
              aria-label="Search gold fee table"
              className="w-full rounded border border-[#232836] bg-[#0b0d11] pl-8 pr-3 py-1.5 text-xs text-[#e5e7eb] placeholder:text-[#525c70] focus:border-[#d99a38] focus:outline-none"
            />
          </div>
          <span className="text-[11px] text-[#8b95a8] hidden sm:inline shrink-0">
            Applies to ANGE steps (TRADE = 0g) · Persisted locally
          </span>
        </div>

        {/* Per-Item Table */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-[#12151c] border-b border-[#232836] text-[11px] text-[#8b95a8] z-10">
              <tr>
                <th className="py-2 px-4">Item</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3">Source</th>
                <th className="py-2 px-3 text-right">Baseline</th>
                <th className="py-2 px-4 text-right">Active Gold / Unit</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const isCustom = customGoldFees[item.id] !== undefined;
                const usesCustomCategory =
                  !isCustom &&
                  !hasItemSpecificGoldFee(item) &&
                  categoryGoldFees[item.category] !== undefined;
                const baselineFee =
                  item.goldFeePerUnit ?? item.defaultGoldFeePerUnit;
                const activeValue = resolveBaselineItemGoldFee(
                  item,
                  customGoldFees,
                  categoryGoldFees
                );

                const sourceLabel = isCustom
                  ? 'custom'
                  : item.goldFeeSource === 'poe2db'
                    ? 'poe2db'
                    : usesCustomCategory
                      ? 'cat. custom'
                      : 'fallback';

                const sourceBadgeClass =
                  isCustom || usesCustomCategory
                    ? 'border-[#1d5869] bg-[#0e2229] text-[#56c8e0]'
                    : item.goldFeeSource === 'poe2db'
                      ? 'border-[#1f5a38] bg-[#0f2419] text-[#4ade80]'
                      : 'border-[#6e4e1c] bg-[#241c0e] text-[#e8b04b]';

                return (
                  <tr
                    key={item.id}
                    data-testid={`gold-fee-row-${item.id}`}
                    className="border-b border-[#1b202b] hover:bg-[#161a23]"
                  >
                    <td className="py-2 px-4 text-xs text-[#e5e7eb]">
                      <div className="flex items-center gap-2 min-w-0">
                        <ItemIcon item={item} />
                        <span className="font-medium truncate">{item.name}</span>
                        <span className="text-[#647084] text-[11px] shrink-0">
                          ({item.shortName})
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-xs text-[#8b95a8]">
                      {CATEGORY_LABELS[item.category]}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border ${sourceBadgeClass}`}
                      >
                        {sourceLabel}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right num text-xs text-[#647084]">
                      {baselineFee.toLocaleString('en-US')}g
                    </td>
                    <td className="py-2 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Gold fee for ${item.name}`}
                          value={activeValue}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              onUpdateGoldFee(item.id, 0);
                              return;
                            }
                            const num = Number(raw);
                            if (!Number.isFinite(num)) return;
                            onUpdateGoldFee(item.id, Math.max(0, Math.round(num)));
                          }}
                          className={`w-24 rounded border px-2 py-1 text-right text-xs num focus:outline-none ${
                            isCustom || usesCustomCategory
                              ? 'border-[#1d5869] bg-[#0e2229] text-[#56c8e0]'
                              : 'border-[#2b3142] bg-[#0b0d11] text-[#e5c07b] focus:border-[#d99a38]'
                          }`}
                        />
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => onUpdateGoldFee(item.id, null)}
                            title="Reset to poe2db default"
                            aria-label={`Reset gold fee for ${item.name}`}
                            className="p-1 rounded text-[#56c8e0] hover:bg-[#15323c] cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-xs text-[#647084]"
                  >
                    No items match &ldquo;{query}&rdquo;
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
