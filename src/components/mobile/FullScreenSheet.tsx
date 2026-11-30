import React, { useEffect } from 'react';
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

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = origOverflow;
    };
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div key="mobile-fullscreen-sheet" className="fixed inset-0 z-[130] flex flex-col bg-canvas">
          <motion.div
            initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: shouldReduceMotion ? 0 : 14 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={`flex-1 flex flex-col w-full h-dvh bg-canvas overflow-hidden ${className}`}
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
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 pb-safe custom-scrollbar">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
