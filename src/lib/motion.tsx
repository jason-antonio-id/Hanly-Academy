import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import type { Variants } from 'motion/react';

export const calmTransition = {
  duration: 0.2,
  ease: [0.22, 1, 0.36, 1] as const,
};

export const easeOutCubic: readonly [number, number, number, number] = [0.22, 1, 0.36, 1];

export function useMotionSafe(): boolean {
  const sysReduced = useReducedMotion();
  const [prefReduced, setPrefReduced] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.dataset.reducedMotion === 'true';
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const obs = new MutationObserver(() => {
      setPrefReduced(document.documentElement.dataset.reducedMotion === 'true');
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-reduced-motion'] });
    return () => obs.disconnect();
  }, []);

  return Boolean(sysReduced || prefReduced);
}

export const pageVariants: Variants = {
  initial: (reducedMotion: boolean) => ({
    opacity: 0,
    y: reducedMotion ? 0 : 6,
  }),
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.18,
      ease: easeOutCubic,
    },
  },
  exit: (reducedMotion: boolean) => ({
    opacity: 0,
    y: reducedMotion ? 0 : -4,
    transition: {
      duration: 0.14,
      ease: easeOutCubic,
    },
  }),
};

export const modalBackdropVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.18, ease: easeOutCubic } },
  exit: { opacity: 0, transition: { duration: 0.15, ease: easeOutCubic } },
};

export const modalPanelVariants: Variants = {
  initial: (reducedMotion: boolean) => ({
    opacity: 0,
    scale: reducedMotion ? 1 : 0.98,
    y: reducedMotion ? 0 : 8,
  }),
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: 0.2, ease: easeOutCubic },
  },
  exit: (reducedMotion: boolean) => ({
    opacity: 0,
    scale: reducedMotion ? 1 : 0.98,
    y: reducedMotion ? 0 : 6,
    transition: { duration: 0.15, ease: easeOutCubic },
  }),
};

export const cardHoverMotion = {
  whileTap: { scale: 0.97, transition: { duration: 0.12 } },
};

export const buttonTapMotion = {
  whileTap: { scale: 0.97, transition: { duration: 0.12 } },
};

export const containerStagger: Variants = {
  animate: {
    transition: {
      staggerChildren: 0.03,
      delayChildren: 0.01,
    },
  },
};

export const itemFadeUp: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: easeOutCubic },
  },
};

export const AnimatedCounter: React.FC<{
  value: number;
  duration?: number;
  formatter?: (n: number) => string;
}> = ({ value, duration = 220, formatter = (n) => String(Math.round(n)) }) => {
  const shouldReduceMotion = useMotionSafe();
  const [displayVal, setDisplayVal] = useState(shouldReduceMotion ? value : 0);

  useEffect(() => {
    if (shouldReduceMotion) {
      setDisplayVal(value);
      return;
    }
    let startTimestamp: number | null = null;
    const startVal = displayVal;
    let animFrame: number;

    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      setDisplayVal(startVal + (value - startVal) * ease);

      if (progress < 1) {
        animFrame = requestAnimationFrame(step);
      } else {
        setDisplayVal(value);
      }
    };

    animFrame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animFrame);
  }, [value, duration, shouldReduceMotion]);

  return <span>{formatter(displayVal)}</span>;
};

const MODAL_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const AnimatedModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
  className?: string;
}> = ({ isOpen, onClose, children, maxWidth = 'max-w-lg', className = '' }) => {
  const shouldReduceMotion = useMotionSafe();
  const panelRef = useRef<HTMLDivElement>(null);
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
      const bodyField = panel.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"]'
      );
      if (bodyField) {
        bodyField.focus();
        return;
      }
      const focusables = panel.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR);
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
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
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
        <div key="animated-modal" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <motion.div
            className="fixed inset-0 bg-ink/45 backdrop-blur-xs"
            variants={modalBackdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            custom={shouldReduceMotion}
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`relative z-10 w-full ${maxWidth} bg-surface rounded-t-sheet sm:rounded-sheet shadow-float border border-line overflow-hidden max-h-[92dvh] overflow-y-auto pb-safe focus:outline-none ${className}`}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export const ScreenSkeleton: React.FC = () => {
  return (
    <div className="space-y-4 p-4 max-w-6xl mx-auto">
      <div className="h-7 bg-line/70 rounded-lg w-1/3" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-28 bg-surface border border-line rounded-xl" />
        <div className="h-28 bg-surface border border-line rounded-xl" />
        <div className="h-28 bg-surface border border-line rounded-xl" />
      </div>
      <div className="h-56 bg-surface border border-line rounded-xl" />
    </div>
  );
};

export const SectionReveal: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const shouldReduceMotion = useMotionSafe();

  if (shouldReduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.28, ease: easeOutCubic }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export { motion, AnimatePresence, useReducedMotion };
export type { Variants };
