import React, { useState } from 'react';
import { useSyncStatus } from '../lib/sync/status';
import { clearConflictNotice, useOfflineSyncStats } from '../lib/sync/outboxIdb';

const DISMISS_KEY = 'hanly.local_notice.dismissed.v1';

export const SyncStatusBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const status = useSyncStatus();
  const { pendingOutboxCount } = useOfflineSyncStats();

  const isSyncing = status === 'syncing' || (status === 'connected' && pendingOutboxCount > 0);
  const isOffline = status === 'reconnecting';
  const isLocal = status === 'local';

  const tone = isLocal
    ? 'bg-surface-muted text-ink-muted border-line'
    : isOffline
    ? 'bg-warning-soft text-warning border-warning-border'
    : isSyncing
    ? 'bg-primary-soft text-primary border-primary-border'
    : 'bg-success-soft text-success border-success-border';

  const label = isLocal
    ? 'Mode demo lokal (tidak tersinkron antar perangkat)'
    : isOffline
    ? 'Offline'
    : isSyncing
    ? pendingOutboxCount > 0
      ? `Menyinkronkan (${pendingOutboxCount})`
      : 'Menyinkronkan'
    : 'Tersinkron';

  const dotTone = isLocal
    ? 'bg-ink-subtle'
    : isOffline
    ? 'bg-warning'
    : isSyncing
    ? 'bg-primary animate-pulse'
    : 'bg-success';

  return (
    <span
      title={
        pendingOutboxCount > 0
          ? `Status sinkronisasi: ${label} · ${pendingOutboxCount} perubahan menunggu dikirim`
          : `Status sinkronisasi: ${label}`
      }
      className={`inline-flex items-center gap-1.5 rounded-full border text-xs font-medium max-w-full ${
        compact ? 'px-2 py-0.5 truncate max-w-[220px] sm:max-w-none' : 'px-2.5 py-1 whitespace-nowrap'
      } ${tone}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotTone}`} />
      <span className={compact ? 'truncate' : ''}>{label}</span>
    </span>
  );
};

export const ConflictNoticeBanner: React.FC = () => {
  const { lastConflictMessage } = useOfflineSyncStats();
  if (!lastConflictMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-3 px-3.5 py-2.5 rounded-xl bg-warning-soft border border-warning-border flex items-center justify-between gap-2 text-xs text-ink"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="material-symbols-outlined text-[16px] text-warning shrink-0">sync_problem</span>
        <span className="leading-relaxed">{lastConflictMessage}</span>
      </div>
      <button
        type="button"
        onClick={() => clearConflictNotice()}
        className="shrink-0 min-h-[32px] px-2 text-ink-muted hover:text-ink cursor-pointer font-medium"
        aria-label="Tutup pemberitahuan pembaruan server"
      >
        <span className="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>
  );
};

export const LocalModeNoticeBanner: React.FC = () => {
  const status = useSyncStatus();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (status !== 'local' || dismissed) return null;

  return (
    <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-surface border border-line flex items-center justify-between gap-2 text-xs text-ink-muted">
      <div className="flex items-center gap-2 min-w-0">
        <span className="material-symbols-outlined text-[16px] text-primary shrink-0">devices</span>
        <span className="truncate sm:whitespace-normal">
          Koneksi cloud belum aktif — perubahan disimpan sementara di perangkat.
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          setDismissed(true);
          try {
            localStorage.setItem(DISMISS_KEY, '1');
          } catch {}
        }}
        className="shrink-0 min-h-[32px] px-2 text-ink-subtle hover:text-ink cursor-pointer"
        aria-label="Tutup pemberitahuan mode lokal"
      >
        <span className="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>
  );
};
