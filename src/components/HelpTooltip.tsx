import React, { useCallback, useEffect, useRef, useState } from 'react';
import { UI_TOOLTIPS, type UiTooltipEntry, type UiTooltipKey } from '../data/uiTooltips';
import { FloatingTooltip } from './FloatingTooltip';

export interface HelpTooltipProps {
  tooltipKey?: UiTooltipKey;
  entry?: UiTooltipEntry;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  delayMs?: number;
  maxWidth?: number;
  className?: string;
  disabled?: boolean;
  children: React.ReactNode;
}

/**
 * Lightweight zero-shift hover guide wrapper:
 * - Waits `250ms` on hover to avoid mouse-sweep flicker
 * - Immediately hides (`0ms`) on mouse leave or click
 * - Renders inside top-level portal (`z-[60]`, `pointer-events-none`) via FloatingTooltip
 */
export const HelpTooltip: React.FC<HelpTooltipProps> = ({
  tooltipKey,
  entry,
  placement = 'top',
  delayMs = 250,
  maxWidth = 270,
  className = 'inline-flex',
  disabled = false,
  children,
}) => {
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const resolvedEntry: UiTooltipEntry | null =
    entry ?? (tooltipKey ? UI_TOOLTIPS[tooltipKey] : null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hideNow = useCallback(() => {
    clearTimer();
    setAnchorRect(null);
  }, [clearTimer]);

  const handleMouseEnter = useCallback(() => {
    if (disabled || !resolvedEntry) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      if (triggerRef.current) {
        setAnchorRect(triggerRef.current.getBoundingClientRect());
      }
      timerRef.current = null;
    }, delayMs);
  }, [clearTimer, delayMs, disabled, resolvedEntry]);

  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  if (!resolvedEntry) {
    return <>{children}</>;
  }

  const effectiveMaxWidth = resolvedEntry.example
    ? Math.max(maxWidth, 305)
    : maxWidth;

  return (
    <span
      ref={triggerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={hideNow}
      onMouseDown={hideNow}
      className={className}
    >
      {children}
      <FloatingTooltip
        anchorRect={anchorRect}
        placement={placement}
        maxWidth={effectiveMaxWidth}
      >
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#f3d18d] leading-snug">
            {resolvedEntry.title}
          </div>
          <p className="text-[11px] text-[#cbd5e1] leading-snug">
            {resolvedEntry.description}
          </p>
          {resolvedEntry.example && (
            <div className="rounded-r border-l-2 border-[#d99a38]/75 bg-[#0a0c11] px-2 py-1.5 space-y-1">
              <div className="text-[10px] font-semibold text-[#e8b04b] leading-snug">
                {resolvedEntry.example.heading}
              </div>
              <p className="text-[10.5px] text-[#cbd5e1] leading-snug">
                {resolvedEntry.example.body}
              </p>
              {resolvedEntry.example.tip && (
                <p className="text-[10px] text-[#94a3b8] leading-snug">
                  {resolvedEntry.example.tip}
                </p>
              )}
            </div>
          )}
          {resolvedEntry.defaultValue && (
            <div className="pt-1 border-t border-[#1f2430] text-[10px] text-[#8b95a8]">
              Default:{' '}
              <span className="text-[#cbd5e1] font-medium">
                {resolvedEntry.defaultValue}
              </span>
            </div>
          )}
        </div>
      </FloatingTooltip>
    </span>
  );
};
