import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionSafe } from '../../lib/motion';

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  className?: string;
}

/**
 * Responsive Sheet:
 * - Mobile (<640px/1023px): BottomSheet with drag handle and rounded-t-sheet
 * - Desktop: Centered modal with rounded-sheet and shadow-float
 */
export const Sheet: React.FC<SheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'max-w-lg',
  className = '',
}) => {
  const reduced = useMotionSafe();

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    const orig = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = orig;
    };
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          key="hanly-sheet"
          className="fixed inset-0 z-[120] flex items-end lg:items-center justify-center p-0 lg:p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-ink/45"
          />

          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : 24 }}
            transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className={`relative z-10 w-full ${maxWidth} bg-surface rounded-t-sheet lg:rounded-sheet shadow-float border border-line flex flex-col max-h-[88dvh] overflow-hidden pb-safe ${className}`}
          >
            {/* Mobile Grab Handle */}
            <div className="lg:hidden pt-2.5 pb-1 flex justify-center shrink-0">
              <span className="w-10 h-1 rounded-full bg-line-strong" />
            </div>

            {(title || subtitle) && (
              <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-line flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {title && <h3 className="text-base font-semibold text-ink truncate">{title}</h3>}
                  {subtitle && <p className="text-xs text-ink-muted truncate mt-0.5">{subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup"
                  className="w-11 h-11 -mr-2 rounded-lg text-ink-muted hover:bg-primary-soft hover:text-primary flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar">
              {children}
            </div>

            {footer && (
              <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-line bg-canvas flex flex-wrap items-center justify-end gap-2">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
