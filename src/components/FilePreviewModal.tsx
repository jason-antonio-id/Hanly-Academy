import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useMotionSafe } from '../lib/motion';
import { downloadPrivateFileBlob, PrivateBucket } from '../lib/supabase/repos/storageRepo';
import { showToast } from '../utils/toast';
import { Button } from './ui';

interface FileAttachmentMeta {
  id: string;
  name: string;
  size: number;
  mime: string;
  blobKey: string;
}

interface FilePreviewModalProps {
  isOpen: boolean;
  file: FileAttachmentMeta | null;
  fallbackBucket?: PrivateBucket;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  isOpen,
  file,
  fallbackBucket = 'materials',
  onClose,
}) => {
  const reduced = useMotionSafe();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    let url: string | null = null;
    let active = true;
    if (isOpen && file) {
      setLoading(true);
      setLoadFailed(false);
      setBlobUrl(null);
      downloadPrivateFileBlob(file.blobKey, file.name, fallbackBucket)
        .then((blob) => {
          if (!active) return;
          if (blob) {
            url = URL.createObjectURL(blob);
            setBlobUrl(url);
          } else {
            setLoadFailed(true);
          }
        })
        .catch(() => {
          if (active) setLoadFailed(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setBlobUrl(null);
      setLoadFailed(false);
    }

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [isOpen, file, fallbackBucket, retryTick]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (document.activeElement && panel.contains(document.activeElement)) return;
      const bodyField = bodyRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"]'
      );
      if (bodyField) {
        bodyField.focus();
        return;
      }
      const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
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
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = origOverflow;
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus();
      }
      previousFocusRef.current = null;
    };
  }, [isOpen]);

  if (typeof document === 'undefined') return null;

  const activeFileName = file?.name || '';
  const activeFileMime = file?.mime || '';
  const handleDownload = () => {
    if (!file) return;
    if (!blobUrl) {
      showToast('Menyiapkan berkas unduhan...');
      return;
    }
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast(`Mengunduh ${file.name}`);
  };

  const isPdf = activeFileMime.includes('pdf') || activeFileName.toLowerCase().endsWith('.pdf');
  const isAudio = activeFileMime.includes('audio') || activeFileName.toLowerCase().endsWith('.mp3');

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return createPortal(
    <AnimatePresence>
      {isOpen && file && (
        <div
          key={file.id || file.blobKey || 'file-preview'}
          className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.01 : 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-ink/55"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            initial={{ opacity: 0, y: reduced ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : 12 }}
            transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 bg-surface rounded-none sm:rounded-sheet sm:border sm:border-line shadow-float w-full max-w-4xl h-dvh sm:h-auto sm:max-h-[92dvh] flex flex-col overflow-hidden focus:outline-none"
          >
            <div className="pt-safe px-4 sm:px-6 py-3 sm:py-4 border-b border-line flex items-center justify-between gap-2 bg-canvas">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">
                    {isPdf ? 'picture_as_pdf' : isAudio ? 'audio_file' : 'description'}
                  </span>
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm text-ink truncate" title={file.name}>
                    {file.name}
                  </h3>
                  <p className="text-xs text-ink-muted truncate">
                    {formatSize(file.size || 102400)} · Pratinjau Berkas
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isPdf && blobUrl && (
                  <a
                    href={blobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Buka di tab baru"
                    className="min-w-[44px] min-h-[44px] px-3 py-2 bg-surface border border-primary-border hover:bg-primary-soft text-primary text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                    <span className="hidden sm:inline">Tab Baru</span>
                  </a>
                )}
                <Button size="sm" icon="download" onClick={handleDownload}>
                  <span className="hidden sm:inline">Unduh</span>
                </Button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pratinjau"
                  className="w-11 h-11 rounded-lg text-ink-muted hover:text-ink hover:bg-surface flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            {isPdf && blobUrl && !loading && (
              <div className="px-4 sm:px-6 py-2 bg-primary-soft border-b border-primary-border flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-ink-muted">
                  <span className="material-symbols-outlined text-[16px] text-primary">visibility</span>
                  <span>Tampilan halaman asli PDF</span>
                </div>
                <a
                  href={blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline inline-flex items-center gap-1 py-1"
                >
                  <span>Buka langsung di tab browser</span>
                  <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                </a>
              </div>
            )}

            <div ref={bodyRef} className="flex-1 overflow-y-auto p-3 sm:p-6 pb-safe bg-surface-muted flex flex-col items-center custom-scrollbar">
              {loading && (
                <div className="py-20 flex flex-col items-center gap-2 text-xs text-ink-muted">
                  <span className="material-symbols-outlined animate-spin text-[24px] text-primary">
                    progress_activity
                  </span>
                  <span>Memuat dokumen pembelajaran...</span>
                </div>
              )}

              {!loading && (
                <>
                  {isPdf ? (
                    <div className="w-full max-w-4xl flex-1 flex flex-col gap-3">
                      <div className="w-full h-[calc(100dvh-11rem)] sm:h-[68dvh] rounded-xl overflow-hidden border border-line bg-surface">
                        {blobUrl ? (
                          <object data={blobUrl} type="application/pdf" className="w-full h-full">
                            <iframe
                              src={blobUrl}
                              title={file.name}
                              className="w-full h-full border-0"
                            />
                          </object>
                        ) : (
                          <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
                            <span className="material-symbols-outlined text-[24px] text-primary">
                              picture_as_pdf
                            </span>
                            <p className="text-xs text-ink-muted max-w-sm">
                              {loadFailed
                                ? 'Berkas PDF belum tersinkron atau gagal diunduh dari server. Pastikan pengajar sudah mengunggah ulang dan koneksi aktif.'
                                : 'Dokumen PDF belum siap ditampilkan di dalam jendela ini.'}
                            </p>
                            <div className="flex flex-wrap items-center justify-center gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                icon="refresh"
                                onClick={() => setRetryTick((t) => t + 1)}
                              >
                                Muat Ulang
                              </Button>
                              {blobUrl && (
                                <Button size="sm" onClick={handleDownload}>
                                  Unduh PDF
                                </Button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : isAudio ? (
                    <div className="bg-surface p-6 sm:p-8 rounded-xl border border-line flex flex-col items-center gap-4 text-center max-w-md w-full">
                      <div className="w-12 h-12 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                        <span className="material-symbols-outlined text-[22px]">headphones</span>
                      </div>
                      <div>
                        <h4 className="font-semibold text-sm text-ink">{file.name}</h4>
                        <p className="text-xs text-ink-muted mt-1">Pemutar Audio Pembelajaran Hanly</p>
                      </div>
                      <audio controls className="w-full mt-2" src={blobUrl || undefined}>
                        Browser Anda tidak mendukung pemutar audio.
                      </audio>
                    </div>
                  ) : (
                    <div className="bg-surface p-6 sm:p-8 rounded-xl border border-line text-center space-y-4 max-w-md">
                      <span className="material-symbols-outlined text-[24px] text-ink-muted">description</span>
                      <div>
                        <h4 className="font-semibold text-sm text-ink">{file.name}</h4>
                        <p className="text-xs text-ink-muted mt-1">
                          Format berkas ini dapat langsung diunduh ke komputer atau gawai Anda.
                        </p>
                      </div>
                      <Button icon="download" onClick={handleDownload}>
                        Unduh Berkas Sekarang
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
