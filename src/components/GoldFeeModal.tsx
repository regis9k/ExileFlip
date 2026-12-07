import React, { useEffect, useMemo, useState } from 'react';
import { Coins, RotateCcw, Search, X } from 'lucide-react';
import { CATEGORY_LABELS, type Item } from '../types/market';

interface GoldFeeModalProps {
  open: boolean;
  items: Item[];
  customGoldFees: Record<string, number>;
  onUpdateGoldFee: (itemId: string, fee: number | null) => void;
  onResetAllGoldFees: () => void;
  onClose: () => void;
}

export const GoldFeeModal: React.FC<GoldFeeModalProps> = ({
  open,
  items,
  customGoldFees,
  onUpdateGoldFee,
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

  const customCount = Object.keys(customGoldFees).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Alva Gold Fee Table"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[82vh] rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#232836] bg-[#151923] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#d99a38]" />
            <h2 className="text-sm font-bold text-[#f3f4f6]">
              Alva Gold Fee Table (per unit received)
            </h2>
            {customCount > 0 && (
              <span className="num text-[11px] text-[#56c8e0]">
                · {customCount} custom
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetAllGoldFees}
              disabled={customCount === 0}
              className="px-2.5 py-1 rounded border border-[#232836] bg-[#161a23] hover:bg-[#1e2431] disabled:opacity-40 text-xs text-[#cbd5e1] flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset All</span>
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

        <div className="px-4 py-2.5 border-b border-[#1f2430] bg-[#0f1218] flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#647084] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item or category..."
              aria-label="Search gold fee table"
              className="w-full rounded border border-[#232836] bg-[#0b0d11] pl-8 pr-3 py-1.5 text-xs text-[#e5e7eb] placeholder:text-[#525c70] focus:border-[#d99a38] focus:outline-none"
            />
          </div>
          <span className="text-[11px] text-[#8b95a8] hidden sm:inline">
            Applies to all ALVA steps (persisted locally)
          </span>
        </div>

        <div className="flex-1 overflow-y-auto">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-[#12151c] border-b border-[#232836] text-[11px] text-[#8b95a8]">
              <tr>
                <th className="py-2 px-4">Item</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3 text-right">Default Fee</th>
                <th className="py-2 px-4 text-right">Active Gold / Unit</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const isCustom = customGoldFees[item.id] !== undefined;
                const value = isCustom
                  ? customGoldFees[item.id]
                  : item.defaultGoldFeePerUnit;

                return (
                  <tr
                    key={item.id}
                    className="border-b border-[#1b202b] hover:bg-[#161a23]"
                  >
                    <td className="py-2 px-4 text-xs text-[#e5e7eb]">
                      <span className="font-medium">{item.name}</span>{' '}
                      <span className="text-[#647084] text-[11px]">
                        ({item.shortName})
                      </span>
                    </td>
                    <td className="py-2 px-3 text-xs text-[#8b95a8]">
                      {CATEGORY_LABELS[item.category]}
                    </td>
                    <td className="py-2 px-3 text-right num text-xs text-[#647084]">
                      {item.defaultGoldFeePerUnit.toLocaleString('en-US')}g
                    </td>
                    <td className="py-2 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Gold fee for ${item.name}`}
                          value={value}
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
                            isCustom
                              ? 'border-[#1d5869] bg-[#0e2229] text-[#56c8e0]'
                              : 'border-[#2b3142] bg-[#0b0d11] text-[#e5c07b] focus:border-[#d99a38]'
                          }`}
                        />
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => onUpdateGoldFee(item.id, null)}
                            title="Reset to default"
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
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
