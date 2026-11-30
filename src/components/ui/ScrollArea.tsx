import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface ScrollAreaProps {
  children: React.ReactNode;
  maxHeight?: string;
  className?: string;
  innerClassName?: string;
  stickyHeader?: React.ReactNode;
  restoreKey?: string;
  fadeTone?: 'surface' | 'canvas';
  ariaLabel?: string;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

export const ScrollArea: React.FC<ScrollAreaProps> = ({
  children,
  maxHeight = '320px',
  className = '',
  innerClassName = '',
  stickyHeader,
  restoreKey,
  fadeTone = 'surface',
  ariaLabel,
  scrollRef: externalRef,
}) => {
  const internalRef = useRef<HTMLDivElement>(null);
  const scrollRef = externalRef || internalRef;
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const updateFades = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    setCanScrollUp(scrollTop > 4);
    setCanScrollDown(scrollTop + clientHeight < scrollHeight - 4);
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    if (restoreKey && typeof sessionStorage !== 'undefined') {
      const saved = sessionStorage.getItem(`hanly_scroll_${restoreKey}`);
      if (saved) {
        const y = Number(saved);
        if (Number.isFinite(y) && y > 0) {
          el.scrollTop = y;
        }
      }
    }

    updateFades();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateFades());
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [restoreKey, updateFades, children, scrollRef]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    updateFades();
    if (restoreKey && typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`hanly_scroll_${restoreKey}`, String(el.scrollTop));
    }
  };

  const fadeFromClass = fadeTone === 'canvas' ? 'from-canvas' : 'from-surface';

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div
        ref={scrollRef}
        tabIndex={0}
        aria-label={ariaLabel}
        onScroll={handleScroll}
        style={maxHeight && maxHeight !== 'none' ? { maxHeight } : undefined}
        className={`overflow-y-auto overscroll-contain custom-scrollbar focus:outline-none ${innerClassName}`}
      >
        {stickyHeader && (
          <div className="sticky top-0 z-10 bg-surface border-b border-line">
            {stickyHeader}
          </div>
        )}
        {children}
      </div>

      {canScrollUp && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 ${stickyHeader ? 'top-9' : 'top-0'} h-6 bg-gradient-to-b ${fadeFromClass} to-transparent z-10`}
        />
      )}
      {canScrollDown && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t ${fadeFromClass} to-transparent z-10`}
        />
      )}
    </div>
  );
};
