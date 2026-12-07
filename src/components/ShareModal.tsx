import React, { useEffect, useState } from 'react';
import { Check, Copy, Share2, X } from 'lucide-react';
import type { RadarFilters } from '../types/market';
import { encodeFiltersToHash } from '../services/storageService';

interface ShareModalProps {
  open: boolean;
  filters: RadarFilters;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success') => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  open,
  filters,
  onClose,
  onNotify,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hash = encodeFiltersToHash(filters);
  const fullUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${hash}`
      : hash;

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      }
      setCopiedUrl(true);
      onNotify('Shareable setup URL copied to clipboard', 'success');
      setTimeout(() => setCopiedUrl(false), 1600);
    } catch {
      onNotify('Select and copy the URL manually', 'info');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share Arbitrage Setup"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-md border border-[#2a3142] bg-[#12151c] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#232836] bg-[#151923] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#56c8e0]" />
            <h2 className="text-sm font-bold text-[#f3f4f6]">
              Share Current Setup
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="p-1 rounded border border-[#232836] text-[#8b95a8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <p className="text-xs text-[#94a3b8]">
            This URL encodes your active engine configuration, budget, market
            strategy, base currencies, and item category filters into the hash
            fragment (<code className="num text-[#cbd5e1]">#s=...</code>).
          </p>

          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={fullUrl}
              aria-label="Shareable setup URL"
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 rounded border border-[#2b3142] bg-[#0b0d11] px-2.5 py-1.5 text-xs num text-[#cbd5e1] focus:border-[#56c8e0] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded border border-[#1d5869] bg-[#0e2229] hover:bg-[#14303a] text-[#7dd3fc] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy URL</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
