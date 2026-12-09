import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Branding';
import { Button } from './ui';
import { StudentCareActions } from '../config/contact';
import {
  checkConnectivityNow,
  onConnectivityRestored,
  startConnectivityMonitor,
  useConnectivity,
} from '../lib/sync/connectivity';
import { clearConflictNotice, useOfflineSyncStats } from '../lib/sync/outboxIdb';
import { flushSyncOutbox, pullSyncDelta } from '../lib/sync/status';
import { flushOfflineAiQueue, listOfflineAiQueue } from '../lib/sync/offlineAiQueue';
import { isDynamicImportError, triggerChunkReloadOnce } from '../lib/lazyWithRetry';

export const LoadingScreen: React.FC<{ message?: string }> = ({
  message = 'Memuat ruang belajar Hanly Academy...',
}) => {
  return (
    <div className="min-h-[70vh] w-full flex flex-col items-center justify-center p-6 bg-canvas text-ink">
      <div className="w-full max-w-sm bg-surface rounded-xl border border-line p-7 flex flex-col items-center text-center space-y-5">
        <div className="relative flex items-center justify-center">
          <div className="w-16 h-16 rounded-xl bg-primary-soft border border-primary-border flex items-center justify-center animate-pulse">
            <img
              src="/hanly-logo.png"
              alt="Hanly Academy"
              className="w-11 h-11 object-contain"
            />
          </div>
          <span className="material-symbols-outlined animate-spin text-primary text-[20px] absolute -bottom-2 -right-2 bg-surface border border-line rounded-full p-0.5">
            progress_activity
          </span>
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-ink">{message}</p>
          <p className="font-chinese text-xs text-primary font-medium">
            正在加载课程内容...
          </p>
        </div>

        <div className="w-full space-y-2 pt-1 animate-pulse">
          <div className="h-2.5 bg-canvas rounded-full w-full" />
          <div className="h-2.5 bg-canvas rounded-full w-4/5 mx-auto" />
        </div>
      </div>
    </div>
  );
};

export const OfflineScreen: React.FC<{
  onRetry: () => void;
  onContinueOffline?: () => void;
  checking?: boolean;
}> = ({ onRetry, onContinueOffline, checking = false }) => {
  return (
    <div className="fixed inset-0 z-[120] bg-canvas text-ink flex items-center justify-center p-5 overflow-y-auto">
      <div className="w-full max-w-md bg-surface rounded-sheet border border-line shadow-float p-6 sm:p-8 text-center space-y-5">
        <div className="flex justify-center">
          <Logo size="md" showSubtext={false} />
        </div>

        <div className="w-12 h-12 rounded-xl bg-primary-soft border border-primary-border text-primary flex items-center justify-center mx-auto">
          <span className="material-symbols-outlined text-[22px]">wifi_off</span>
        </div>

        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-lg bg-primary-soft text-primary text-xs font-medium">
            Koneksi Terputus
          </span>
          <h1 className="text-xl font-semibold text-ink">Tidak Ada Koneksi Internet</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Periksa jaringan Wi-Fi atau data seluler Anda. Materi dan catatan yang sudah tersimpan tetap bisa diakses secara lokal.
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-canvas border border-line text-left space-y-2 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-primary">router</span>
            <span>Pastikan Wi-Fi atau paket data aktif</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] text-primary">airplanemode_inactive</span>
            <span>Matikan mode pesawat pada perangkat Anda</span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          <Button
            fullWidth
            icon="refresh"
            loading={checking}
            disabled={checking}
            onClick={onRetry}
          >
            {checking ? 'Memeriksa Koneksi...' : 'Coba Hubungkan Ulang'}
          </Button>

          {onContinueOffline && (
            <Button variant="secondary" fullWidth onClick={onContinueOffline}>
              Lanjutkan Mode Offline (Data Lokal)
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export const SupabaseConfigErrorScreen: React.FC = () => {
  return (
    <div className="min-h-dvh w-full bg-canvas text-ink flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-surface rounded-sheet border border-line p-6 sm:p-8 text-center space-y-5">
        <div className="flex justify-center">
          <Logo size="md" showSubtext={false} />
        </div>

        <div className="w-12 h-12 rounded-xl bg-danger-soft border border-danger-border text-danger flex items-center justify-center mx-auto">
          <span className="material-symbols-outlined text-[22px]">settings_alert</span>
        </div>

        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-lg bg-danger-soft text-danger text-xs font-medium">
            Konfigurasi Belum Lengkap
          </span>
          <h1 className="text-xl font-semibold text-ink">Koneksi Database Belum Dikonfigurasi</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Variabel lingkungan <code className="font-mono text-xs text-ink">VITE_SUPABASE_URL</code> dan{' '}
            <code className="font-mono text-xs text-ink">VITE_SUPABASE_ANON_KEY</code> belum tersedia. Hubungi pengelola sistem atau periksa pengaturan deployment.
          </p>
        </div>

        <div className="pt-3 border-t border-line space-y-2 text-center">
          <p className="text-xs text-ink-muted">Butuh bantuan teknis? Hubungi Student Care:</p>
          <StudentCareActions compact className="justify-center" />
        </div>
      </div>
    </div>
  );
};

export const NetworkStatusGuard: React.FC<{ children: ReactNode }> = ({ children }) => {
  const status = useConnectivity();
  const stats = useOfflineSyncStats();
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const stopMonitor = startConnectivityMonitor();
    void listOfflineAiQueue();
    const unsubRestore = onConnectivityRestored(() => {
      void flushSyncOutbox();
      void pullSyncDelta(false);
      void flushOfflineAiQueue();
    });
    return () => {
      unsubRestore();
      stopMonitor();
    };
  }, []);

  const handleRetryConnection = async () => {
    setChecking(true);
    try {
      const ok = await checkConnectivityNow();
      if (ok) {
        await flushSyncOutbox();
        await pullSyncDelta(false);
        await flushOfflineAiQueue();
      }
    } finally {
      setChecking(false);
    }
  };

  const pendingTotal = stats.pendingOutboxCount + stats.pendingAiCount;

  return (
    <>
      {status !== 'online' && (
        <div
          role="status"
          aria-live="polite"
          className="sticky top-0 z-[95] w-full bg-warning-soft text-ink px-4 py-2 pt-safe border-b border-warning-border flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[18px] text-warning shrink-0">
              {status === 'reconnecting' ? 'sync' : 'wifi_off'}
            </span>
            <span className="font-medium truncate">
              {status === 'reconnecting'
                ? 'Menyambung ulang ke server Hanly...'
                : 'Mode offline aktif — perubahan disimpan di perangkat dan akan disinkronkan saat tersambung kembali.'}
              {pendingTotal > 0 ? ` (${pendingTotal} menunggu sinkron)` : ''}
            </span>
          </div>
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleRetryConnection()}
            className="shrink-0 min-h-[32px] px-3 py-1 rounded-lg bg-surface border border-line hover:border-line-strong text-ink font-medium text-xs cursor-pointer disabled:opacity-60"
          >
            {checking ? 'Memeriksa...' : 'Periksa koneksi'}
          </button>
        </div>
      )}

      {stats.lastConflictMessage && (
        <div
          role="alert"
          className="sticky top-0 z-[94] w-full bg-primary-soft text-ink px-4 py-2 border-b border-primary-border flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">sync_problem</span>
            <span className="font-medium truncate">{stats.lastConflictMessage}</span>
          </div>
          <button
            type="button"
            onClick={clearConflictNotice}
            className="shrink-0 min-h-[30px] px-2.5 rounded-lg border border-primary-border bg-surface text-xs font-medium text-ink cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {children}
    </>
  );
};

export const ErrorScreen: React.FC<{
  error?: Error | null;
  onReset?: () => void;
}> = ({ error, onReset }) => {
  const [showDetails, setShowDetails] = useState(false);
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const isChunkError = isDynamicImportError(error);

  const handleRetry = () => {
    if (isChunkError) {
      window.location.reload();
      return;
    }
    if (onReset) {
      onReset();
      return;
    }
    window.location.reload();
  };

  return (
    <div className="min-h-[70vh] w-full bg-canvas text-ink flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-surface rounded-sheet border border-line shadow-float p-6 sm:p-8 text-center space-y-5">
        <div className="flex justify-center">
          <Logo size="md" showSubtext={false} />
        </div>

        <div className="w-12 h-12 rounded-xl bg-primary-soft border border-primary-border text-primary flex items-center justify-center mx-auto">
          <span className="material-symbols-outlined text-[22px]">
            {isOffline || isChunkError ? 'cloud_off' : 'error_outline'}
          </span>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-primary">
            {isOffline ? 'Masalah Jaringan' : 'Kendala Sistem'}
          </span>
          <h1 className="text-xl font-semibold text-ink">
            {isOffline
              ? 'Gagal Memuat Karena Offline'
              : isChunkError
              ? 'Pembaruan Aplikasi Tersedia'
              : 'Terjadi Kesalahan Tak Terduga'}
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            {isOffline
              ? 'Halaman ini membutuhkan koneksi internet untuk dimuat pertama kali. Silakan periksa koneksi Anda lalu muat ulang.'
              : 'Bagian halaman ini mengalami gangguan sementara. Data pembelajaran Anda tetap aman tersimpan.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Button icon="refresh" onClick={handleRetry} className="flex-1">
            Coba Lagi
          </Button>
          <Button
            variant="secondary"
            icon="restart_alt"
            onClick={() => window.location.reload()}
            className="flex-1"
          >
            Muat Ulang Halaman
          </Button>
        </div>

        <div className="pt-3 border-t border-line space-y-2 text-center">
          <p className="text-xs text-ink-muted">Butuh bantuan? Hubungi Student Care:</p>
          <StudentCareActions compact className="justify-center" />
        </div>

        {error && (
          <div className="pt-2 border-t border-line text-left">
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              className="text-xs font-medium text-ink-subtle hover:text-ink flex items-center gap-1 mx-auto cursor-pointer"
            >
              <span>{showDetails ? 'Sembunyikan Rincian' : 'Rincian Teknis'}</span>
              <span className="material-symbols-outlined text-[16px]">
                {showDetails ? 'expand_less' : 'expand_more'}
              </span>
            </button>
            {showDetails && (
              <pre className="mt-2 p-3 rounded-lg bg-canvas border border-line text-xs text-ink-muted overflow-x-auto whitespace-pre-wrap">
                {error.message || 'Unknown error'}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Hanly App ErrorBoundary:', error, info);
    if (isDynamicImportError(error)) {
      triggerChunkReloadOnce();
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorScreen
          error={this.state.error}
          onReset={() => this.setState({ hasError: false, error: null })}
        />
      );
    }
    return this.props.children;
  }
}

export const NotFoundScreen: React.FC = () => {
  return (
    <div className="min-h-dvh w-full bg-canvas text-ink flex items-center justify-center p-5">
      <div className="w-full max-w-md bg-surface rounded-sheet border border-line shadow-float p-6 sm:p-8 text-center space-y-5">
        <div className="flex justify-center">
          <Logo size="md" showSubtext={false} />
        </div>

        <div className="space-y-1">
          <p className="text-4xl font-semibold text-primary tabular-nums">404</p>
          <h1 className="text-xl font-semibold text-ink">Halaman Tidak Ditemukan</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Tautan yang Anda buka mungkin telah dipindahkan atau alamat URL tidak tersedia.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Link
            to="/"
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-primary hover:bg-primary-dark text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">home</span>
            <span>Kembali ke Beranda</span>
          </Link>
          <Link
            to="/login"
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-canvas hover:bg-primary-soft border border-line text-ink text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">login</span>
            <span>Masuk Portal</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export const PortalNotFoundScreen: React.FC<{ role: 'siswa' | 'guru' }> = ({ role }) => {
  const homePath = role === 'guru' ? '/guru' : '/siswa';
  const schedulePath = role === 'guru' ? '/guru/jadwal' : '/siswa/jadwal';

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface rounded-xl border border-line p-6 sm:p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-primary-soft border border-primary-border text-primary flex items-center justify-center mx-auto">
          <span className="material-symbols-outlined text-[22px]">explore_off</span>
        </div>
        <div className="space-y-1">
          <p className="text-2xl font-semibold text-primary tabular-nums">404</p>
          <h1 className="text-lg font-semibold text-ink">Halaman Portal Tidak Ditemukan</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Rute yang Anda akses tidak tersedia di Portal {role === 'guru' ? 'Guru' : 'Siswa'}.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Link
            to={homePath}
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-primary hover:bg-primary-dark text-white text-sm font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">space_dashboard</span>
            <span>Dashboard {role === 'guru' ? 'Guru' : 'Siswa'}</span>
          </Link>
          <Link
            to={schedulePath}
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-canvas hover:bg-primary-soft border border-line text-ink text-sm font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">calendar_month</span>
            <span>Buka Jadwal</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
