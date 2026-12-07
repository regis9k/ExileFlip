import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface FloatingTooltipProps {
  anchorRect: DOMRect | null;
  placement?: 'right' | 'top' | 'bottom' | 'left';
  children: React.ReactNode;
  maxWidth?: number;
}

export const FloatingTooltip: React.FC<FloatingTooltipProps> = ({
  anchorRect,
  placement = 'top',
  children,
  maxWidth = 280,
}) => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !anchorRect) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1920;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 1080;
  const gap = 8;

  let left = anchorRect.left;
  let top = anchorRect.top;
  let transform = '';

  if (placement === 'right') {
    left = Math.min(vw - maxWidth - 12, anchorRect.right + gap);
    top = Math.min(vh - 96, Math.max(12, anchorRect.top));
  } else if (placement === 'left') {
    left = Math.max(12, anchorRect.left - gap);
    top = Math.min(vh - 96, Math.max(12, anchorRect.top));
    transform = 'translateX(-100%)';
  } else if (placement === 'bottom') {
    left = Math.min(vw - maxWidth / 2 - 12, Math.max(maxWidth / 2 + 12, anchorRect.left + anchorRect.width / 2));
    top = Math.min(vh - 80, anchorRect.bottom + gap);
    transform = 'translateX(-50%)';
  } else {
    left = Math.min(vw - maxWidth / 2 - 12, Math.max(maxWidth / 2 + 12, anchorRect.left + anchorRect.width / 2));
    top = Math.max(12, anchorRect.top - gap);
    transform = 'translate(-50%, -100%)';
  }

  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        left,
        top,
        transform: transform || undefined,
        maxWidth,
        zIndex: 60,
      }}
      className="pointer-events-none rounded-md border border-[#343c52] bg-[#141822] px-2.5 py-2 text-xs text-[#e5e7eb] shadow-xl shadow-black/60"
    >
      {children}
    </div>,
    document.body
  );
};
