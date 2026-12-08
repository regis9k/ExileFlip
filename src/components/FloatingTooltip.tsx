import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  maxWidth = 270,
}) => {
  const [mounted, setMounted] = useState(false);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    if (!mounted || !anchorRect) {
      setPos(null);
      return;
    }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1920;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 1080;
    const margin = 10;
    const gap = 8;

    const measured = tooltipRef.current?.getBoundingClientRect();
    const tw = measured && measured.width > 0 ? measured.width : maxWidth;
    const th = measured && measured.height > 0 ? measured.height : 72;

    let effectivePlacement = placement;
    if (placement === 'left' && anchorRect.left - gap - tw < margin) {
      effectivePlacement = 'right';
    } else if (placement === 'right' && anchorRect.right + gap + tw > vw - margin) {
      effectivePlacement = 'left';
    } else if (placement === 'bottom' && anchorRect.bottom + gap + th > vh - margin) {
      effectivePlacement = 'top';
    } else if (placement === 'top' && anchorRect.top - gap - th < margin) {
      effectivePlacement = 'bottom';
    }

    let left = margin;
    let top = margin;

    if (effectivePlacement === 'left') {
      left = anchorRect.left - gap - tw;
      top = anchorRect.top + anchorRect.height / 2 - th / 2;
    } else if (effectivePlacement === 'right') {
      left = anchorRect.right + gap;
      top = anchorRect.top + anchorRect.height / 2 - th / 2;
    } else if (effectivePlacement === 'bottom') {
      left = anchorRect.left + anchorRect.width / 2 - tw / 2;
      top = anchorRect.bottom + gap;
    } else {
      left = anchorRect.left + anchorRect.width / 2 - tw / 2;
      top = anchorRect.top - gap - th;
    }

    // Clamp cleanly inside viewport boundaries
    left = Math.max(margin, Math.min(vw - tw - margin, left));
    top = Math.max(margin, Math.min(vh - th - margin, top));

    setPos({ left: Math.round(left), top: Math.round(top) });
  }, [mounted, anchorRect, placement, maxWidth, children]);

  if (!mounted || !anchorRect) return null;

  return createPortal(
    <div
      ref={tooltipRef}
      role="tooltip"
      style={{
        position: 'fixed',
        left: pos?.left ?? -9999,
        top: pos?.top ?? -9999,
        maxWidth,
        zIndex: 60,
        visibility: pos ? 'visible' : 'hidden',
      }}
      className="pointer-events-none rounded-md border border-[#2a3142] bg-[#10131a] px-3 py-2 text-xs text-[#e5e7eb] shadow-2xl shadow-black/85"
    >
      {children}
    </div>,
    document.body
  );
};
