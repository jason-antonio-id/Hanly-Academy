import { RefObject, useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const scrollPositions = new Map<string, number>();

/**
 * Preserves and restores per-route scroll positions inside the portal scroll container.
 * - POP (back/forward): restores saved scrollTop
 * - PUSH / REPLACE: resets scrollTop to 0 cleanly
 */
export function useScrollRestoration(containerRef: RefObject<HTMLElement | null>) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const key = `${location.pathname}${location.search}`;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onScroll = () => {
      scrollPositions.set(key, el.scrollTop);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scrollPositions.set(key, el.scrollTop);
      el.removeEventListener('scroll', onScroll);
    };
  }, [containerRef, key]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const rafId = window.requestAnimationFrame(() => {
      if (navigationType === 'POP') {
        const saved = scrollPositions.get(key);
        el.scrollTop = typeof saved === 'number' ? saved : 0;
      } else {
        el.scrollTop = 0;
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [containerRef, key, navigationType]);
}
