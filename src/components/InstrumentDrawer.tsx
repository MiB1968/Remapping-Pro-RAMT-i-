import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface InstrumentDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  side?: 'left' | 'right';
  widthClass?: string;
  headerLeading?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  ariaLabel?: string;
  hideHeader?: boolean;
}

export const InstrumentDrawer: React.FC<InstrumentDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  side = 'right',
  widthClass = 'max-w-[480px]',
  headerLeading,
  footer,
  children,
  ariaLabel,
  hideHeader = false,
}) => {
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isLeft = side === 'left';

  return (
    <div
      className={`fixed inset-0 z-50 flex ${isLeft ? 'justify-start' : 'justify-end'}`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || title}
    >
      {/* Dimmed Scrim */}
      <div
        className="drawer-backdrop fixed inset-0 bg-[#040608]/80 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside
        className={`relative z-10 flex h-full w-full ${widthClass} flex-col bg-[#0D1117] ${
          isLeft
            ? 'drawer-panel-left border-r border-white/12'
            : 'drawer-panel-right border-l border-white/12'
        } shadow-[0_0_48px_rgba(0,0,0,0.65)]`}
      >
        {!hideHeader && (
          <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#11161E] px-5 py-3.5 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <div className="flex items-center gap-3 min-w-0">
              {headerLeading}
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold tracking-tight text-white truncate">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 text-[11px] font-mono text-[#8A96A9] truncate">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/10 bg-[#0D1117] text-[#98A4B8] hover:border-white/25 hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </header>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>

        {footer && (
          <footer className="border-t border-white/10 bg-[#0A0E14] px-5 py-3.5 shrink-0">
            {footer}
          </footer>
        )}
      </aside>
    </div>
  );
};
