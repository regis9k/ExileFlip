import React, { useEffect, useRef } from 'react';
import { ExternalLink, Terminal } from 'lucide-react';

export interface DevProjectLink {
  label: string;
  href: string;
}

export const DEV_PROJECT_LINKS: DevProjectLink[] = [
  {
    label: 'Gemini Chat',
    href: 'https://gemini.google.com/app/bbf6f91afbe23476?hl=pl',
  },
  {
    label: 'Google AI Studio',
    href: 'https://aistudio.google.com/apps/53a09d81-b14d-4344-ab3c-d44bcd120657?showPreview=true&showAssistant=true',
  },
  {
    label: 'Vercel',
    href: 'https://vercel.com/regis9k/exileflip',
  },
  {
    label: 'GitHub',
    href: 'https://github.com/regis9k/ExileFlip',
  },
];

interface DevMenuPopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onOpenDiagnostics: () => void;
}

export const DevMenuPopover: React.FC<DevMenuPopoverProps> = ({
  open,
  anchorRef,
  onClose,
  onOpenDiagnostics,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open, anchorRef, onClose]);

  if (!open) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Developer quick menu"
      className="absolute bottom-full right-0 mb-2 z-50 w-[220px] rounded-lg border border-[#232836] bg-[#12151c] shadow-xl shadow-black/80 py-1 text-xs overflow-hidden"
    >
      <div className="py-0.5">
        {DEV_PROJECT_LINKS.map((link) => (
          <a
            key={link.label}
            role="menuitem"
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="flex items-center justify-between gap-2 px-3 py-1.5 text-[#cbd5e1] hover:bg-[#1a1f2b] hover:text-[#f3f4f6] transition-colors"
          >
            <span className="truncate">{link.label}</span>
            <ExternalLink className="w-3 h-3 text-[#647084] shrink-0" />
          </a>
        ))}
      </div>

      <div className="my-1 border-t border-[#232836]" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onOpenDiagnostics();
        }}
        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-[#e8b04b] hover:bg-[#1a1f2b] hover:text-[#f5c76b] font-medium transition-colors cursor-pointer"
      >
        <Terminal className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">Diagnostics &amp; API Console</span>
      </button>
    </div>
  );
};
