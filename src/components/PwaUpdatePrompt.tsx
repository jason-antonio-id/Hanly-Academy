import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { showToast } from '../utils/toast';
import { Button } from './ui';

export const PwaUpdatePrompt: React.FC = () => {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError() {},
  });

  useEffect(() => {
    if (offlineReady) {
      showToast('Aplikasi siap digunakan secara offline.');
      setOfflineReady(false);
    }
  }, [offlineReady, setOfflineReady]);

  if (!needRefresh || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Pembaruan aplikasi tersedia"
      className="fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto sm:w-96 z-[110] bg-surface border border-line-strong rounded-xl p-4 flex flex-col gap-3"
    >
      <div className="flex items-start gap-2.5">
        <span className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5">
          system_update
        </span>
        <div className="space-y-0.5 min-w-0">
          <p className="text-sm font-semibold text-ink">Versi baru Hanly Academy tersedia</p>
          <p className="text-xs text-ink-muted leading-relaxed">
            Muat ulang untuk mendapatkan pembaruan fitur dan perbaikan offline terbaru.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
          Nanti
        </Button>
        <Button size="sm" icon="refresh" onClick={() => void updateServiceWorker(true)}>
          Muat Ulang
        </Button>
      </div>
    </div>,
    document.body
  );
};
