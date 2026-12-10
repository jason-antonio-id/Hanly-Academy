import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionSafe } from '../../lib/motion';

interface FullScreenSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  rightAction?: React.ReactNode;
  className?: string;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const FullScreenSheet: React.FC<FullScreenSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  rightAction,
  className = '',
}) => {
  const shouldReduceMotion = useMotionSafe();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (document.activeElement && panel.contains(document.activeElement)) return;
      const bodyField = bodyRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"]'
      );
      if (bodyField) {
        bodyField.focus();
        return;
      }
      const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        panel.focus();
      }
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = origOverflow;
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus();
      }
      previousFocusRef.current = null;
    };
  }, [isOpen]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div key="mobile-fullscreen-sheet" className="fixed inset-0 z-[130] flex flex-col bg-canvas">
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: shouldReduceMotion ? 0 : 14 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={`flex-1 flex flex-col w-full h-dvh bg-canvas overflow-hidden focus:outline-none ${className}`}
          >
            {/* Slim Top Bar */}
            <header className="shrink-0 pt-safe bg-surface border-b border-line px-4 min-h-[52px] py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Kembali"
                  className="w-11 h-11 -ml-1.5 rounded-lg bg-canvas text-ink hover:bg-primary-soft hover:text-primary flex items-center justify-center transition-colors cursor-pointer tap-press shrink-0"
                >
                  <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                </button>
                <div className="min-w-0">
                  <h2 className="font-semibold text-base text-ink truncate">{title}</h2>
                  {subtitle && <p className="text-xs text-ink-muted truncate">{subtitle}</p>}
                </div>
              </div>

              {rightAction && <div className="shrink-0">{rightAction}</div>}
            </header>

            {/* Scrollable Content */}
            <div ref={bodyRef} className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 pb-safe custom-scrollbar">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
