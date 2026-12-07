import React from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Info, X } from 'lucide-react';

export interface ToastActionLink {
  href: string;
  label: string;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning';
  actionLink?: ToastActionLink;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-center gap-2 rounded-md border px-3 py-2 text-xs shadow-xl shadow-black/70 max-w-lg ${
            toast.tone === 'success'
              ? 'border-[#1a543a] bg-[#0e2017] text-[#bbf7d0]'
              : toast.tone === 'warning'
                ? 'border-[#6e4e1c] bg-[#241c0e] text-[#fde68a]'
                : 'border-[#2a3142] bg-[#141822] text-[#e5e7eb]'
          }`}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#4ade80] shrink-0" />
          ) : toast.tone === 'warning' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-[#e8b04b] shrink-0" />
          ) : (
            <Info className="w-3.5 h-3.5 text-[#56c8e0] shrink-0" />
          )}
          <span className="leading-snug">{toast.message}</span>
          {toast.actionLink && (
            <a
              href={toast.actionLink.href}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 inline-flex items-center gap-1 rounded border border-white/15 bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-[#7dd3fc] hover:text-white hover:border-white/30 whitespace-nowrap shrink-0 transition-colors"
            >
              <span>{toast.actionLink.label}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="ml-1 text-[#8b95a8] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
