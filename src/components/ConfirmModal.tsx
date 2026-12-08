import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionSafe } from '../lib/motion';
import { Button, Input } from './ui';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  requireTypedText?: string;
  confirming?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  variant = 'danger',
  requireTypedText,
  confirming = false,
  onConfirm,
  onCancel,
}) => {
  const reduced = useMotionSafe();
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setTypedText('');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirming) onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = origOverflow;
    };
  }, [isOpen, confirming, onCancel]);

  if (typeof document === 'undefined') return null;

  const isConfirmAllowed =
    !confirming && (!requireTypedText || typedText.trim() === requireTypedText);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          key="confirm-modal"
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.16 }}
            onClick={() => {
              if (!confirming) onCancel();
            }}
            className="fixed inset-0 bg-ink/45"
          />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: reduced ? 0 : 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : 18 }}
            transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 bg-surface rounded-t-sheet sm:rounded-sheet p-5 sm:p-6 pb-safe max-w-md w-full border border-line shadow-float space-y-4"
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-line-strong mx-auto -mt-1 mb-1" />
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    variant === 'warning'
                      ? 'bg-warning-soft text-warning'
                      : 'bg-danger-soft text-danger'
                  }`}
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {variant === 'danger' ? 'warning' : variant === 'warning' ? 'help' : 'info'}
                  </span>
                </div>
                <h3 className="font-semibold text-base text-ink leading-snug">{title}</h3>
              </div>
              <button
                type="button"
                disabled={confirming}
                onClick={onCancel}
                aria-label="Tutup"
                className="w-11 h-11 -mr-2 -mt-2 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <p className="text-sm text-ink-muted leading-relaxed">{message}</p>

            {requireTypedText && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-ink">
                  Ketik <span className="font-bold text-danger">{requireTypedText}</span> untuk konfirmasi:
                </label>
                <Input
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder={requireTypedText}
                  disabled={confirming}
                  autoFocus
                  className="text-base sm:text-sm"
                />
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t border-line">
              <Button variant="secondary" onClick={onCancel} disabled={confirming}>
                {cancelLabel}
              </Button>
              <Button
                variant={variant === 'danger' ? 'danger' : 'primary'}
                onClick={onConfirm}
                disabled={!isConfirmAllowed}
              >
                {confirmLabel}
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
