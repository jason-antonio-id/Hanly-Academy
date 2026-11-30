import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

interface OverflowInfo {
  scrollWidth: number;
  innerWidth: number;
  offenders: string[];
}

const ATTR = 'data-overflow-debug';

/**
 * Dev debug overlay enabled via ?debug=overflow.
 * Logs a console warning whenever document.scrollingElement.scrollWidth > window.innerWidth
 * and outlines overflowing elements with a visible danger outline.
 */
function buildSelectorPath(el: HTMLElement): string {
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  let depth = 0;
  while (cur && cur !== document.body && depth < 3) {
    const tag = cur.tagName.toLowerCase();
    const id = cur.id ? `#${cur.id}` : '';
    const cls =
      typeof cur.className === 'string'
        ? cur.className
            .split(/\s+/)
            .filter((c) => c && !c.startsWith('['))
            .slice(0, 2)
            .join('.')
        : '';
    parts.unshift(`${tag}${id}${cls ? `.${cls}` : ''}`);
    cur = cur.parentElement;
    depth += 1;
  }
  return parts.join(' > ');
}

export const OverflowDebugOverlay: React.FC = () => {
  const location = useLocation();
  const enabled = new URLSearchParams(location.search).get('debug') === 'overflow';
  const [info, setInfo] = useState<OverflowInfo | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') {
      document.querySelectorAll(`[${ATTR}]`).forEach((el) => {
        (el as HTMLElement).style.outline = '';
        el.removeAttribute(ATTR);
      });
      setInfo(null);
      return;
    }

    const scan = () => {
      const vw = window.innerWidth;
      const se = document.scrollingElement || document.documentElement;
      const sw = se ? se.scrollWidth : vw;

      const offenders: string[] = [];
      document.querySelectorAll<HTMLElement>('body *').forEach((el) => {
        if (el.hasAttribute('data-overflow-hud')) return;
        const carouselAncestor = el.closest('[data-snap-carousel]');
        if (carouselAncestor && carouselAncestor !== el) {
          if (el.hasAttribute(ATTR)) {
            el.removeAttribute(ATTR);
            el.style.outline = '';
          }
          return;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && (rect.right > vw + 1 || rect.left < -1)) {
          el.setAttribute(ATTR, '1');
          el.style.outline = '2px solid var(--color-danger)';
          if (offenders.length < 8) {
            const diffRight = Math.round(rect.right - vw);
            const diffLeft = Math.round(rect.left);
            const diffLabel = diffRight > 1 ? `+${diffRight}px R` : `${diffLeft}px L`;
            offenders.push(`${buildSelectorPath(el)} (${diffLabel}, w=${Math.round(rect.width)}px)`);
          }
        } else if (el.hasAttribute(ATTR)) {
          el.removeAttribute(ATTR);
          el.style.outline = '';
        }
      });

      if (sw > vw) {
        console.warn(
          `[OverflowDebug] Horizontal overflow detected on ${location.pathname}: scrollWidth=${sw}px > innerWidth=${vw}px (+${sw - vw}px)`,
          offenders
        );
      }

      setInfo({ scrollWidth: sw, innerWidth: vw, offenders });
    };

    const timer = window.setTimeout(scan, 150);
    window.addEventListener('resize', scan);
    const mo = new MutationObserver(() => {
      window.setTimeout(scan, 120);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', scan);
      mo.disconnect();
      document.querySelectorAll(`[${ATTR}]`).forEach((el) => {
        (el as HTMLElement).style.outline = '';
        el.removeAttribute(ATTR);
      });
    };
  }, [enabled, location.pathname, location.search]);

  if (!enabled || !info) return null;

  const hasOverflow = info.scrollWidth > info.innerWidth;

  return (
    <div
      data-overflow-hud="1"
      className={`fixed bottom-16 right-3 z-[200] max-w-[260px] rounded-xl px-3 py-2 text-xs font-mono shadow-float border pointer-events-none ${
        hasOverflow
          ? 'bg-danger text-surface border-danger-border'
          : 'bg-ink/90 text-canvas border-line/20'
      }`}
    >
      <div className="font-semibold">
        Overflow Check: {info.scrollWidth}/{info.innerWidth}px {hasOverflow ? 'OVERFLOW' : 'OK'}
      </div>
      {hasOverflow && info.offenders.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs opacity-90">
          {info.offenders.slice(0, 4).map((o, i) => (
            <li key={i} className="truncate">{o}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
