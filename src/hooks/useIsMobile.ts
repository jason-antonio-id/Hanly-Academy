import { useEffect, useState } from 'react';

export type ViewportTier = 'phone' | 'tablet' | 'desktop';

const MOBILE_QUERY = '(max-width: 1023px)';
const PHONE_QUERY = '(max-width: 639px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function matchesQuery(query: string, fallback = false): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return fallback;
  }
  return window.matchMedia(query).matches;
}

/**
 * True when viewport width <= 1023px (phone + tablet mobile shell).
 * Desktop >= 1024px returns false.
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => matchesQuery(MOBILE_QUERY));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return isMobile;
}

/**
 * Returns viewport tier:
 * - 'phone': < 640px
 * - 'tablet': 640px .. 1023px (uses mobile shell with 2-col cards)
 * - 'desktop': >= 1024px
 */
export function useViewportTier(): ViewportTier {
  const [tier, setTier] = useState<ViewportTier>(() => {
    if (matchesQuery(PHONE_QUERY)) return 'phone';
    if (matchesQuery(MOBILE_QUERY)) return 'tablet';
    return 'desktop';
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const phoneMq = window.matchMedia(PHONE_QUERY);
    const mobileMq = window.matchMedia(MOBILE_QUERY);
    const update = () => {
      if (phoneMq.matches) setTier('phone');
      else if (mobileMq.matches) setTier('tablet');
      else setTier('desktop');
    };
    update();
    phoneMq.addEventListener('change', update);
    mobileMq.addEventListener('change', update);
    return () => {
      phoneMq.removeEventListener('change', update);
      mobileMq.removeEventListener('change', update);
    };
  }, []);

  return tier;
}

/**
 * True when user prefers reduced motion OR device has <= 4 CPU cores.
 * Used to disable heavy blurs, backdrop filters, and intense shadows.
 */
export function useIsLowPower(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => matchesQuery(REDUCED_MOTION_QUERY));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const lowCores =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency <= 4;

  return reduced || lowCores;
}
