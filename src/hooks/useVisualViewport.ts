import { useEffect, useState } from 'react';

export interface VisualViewportState {
  keyboardOffset: number;
  viewportHeight: number;
}

/**
 * Tracks mobile virtual keyboard height via window.visualViewport
 * so sticky chat composers and floating action bars sit cleanly above the keyboard.
 */
export function useVisualViewport(enabled = true): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>(() => ({
    keyboardOffset: 0,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
  }));

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const vv = window.visualViewport;
    if (!vv) return;

    const update = () => {
      const keyboard = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setState({
        keyboardOffset: keyboard > 80 ? keyboard : 0,
        viewportHeight: Math.round(vv.height),
      });
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);

    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [enabled]);

  return state;
}
