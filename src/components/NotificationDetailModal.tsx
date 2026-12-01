import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useMotionSafe } from '../lib/motion';
import { NotificationEntity, FileAttachment, dbActions, useDb } from '../store/db';
import { RichText } from './RichText';
import { FilePreviewModal } from './FilePreviewModal';
import { formatPostedAt } from '../lib/date';
import { useAuth } from '../context/AuthContext';

interface NotificationDetailModalProps {
  notification: NotificationEntity | null;
  userEmail: string;
  userId?: string;
  onClose: () => void;
}

const TYPE_ICONS: Record<string, string> = {
  agenda: 'event',
  materi: 'auto_stories',
  kuis: 'assignment',
  nilai: 'fact_check',
  pengumuman: 'campaign',
  kelas: 'groups',
  sertifikat: 'workspace_premium',
  pesan: 'chat',
};

export const NotificationDetailModal: React.FC<NotificationDetailModalProps> = ({
  notification,
  userEmail,
  userId,
  onClose,
}) => {
  const { user } = useAuth();
  const readKey = userId ?? user?.id ?? userEmail;
  const navigate = useNavigate();
  const teacherProfile = useDb((db) => db.teacherProfile);
  const reduced = useMotionSafe();
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);

  useEffect(() => {
    if (!notification) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = origOverflow;
    };
  }, [notification, onClose]);

  if (typeof document === 'undefined') return null;

  const iconName = notification ? (TYPE_ICONS[notification.type] || 'notifications') : 'notifications';

  const handleToggleUnread = () => {
    if (!notification) return;
    dbActions.markNotificationUnread(notification.id, readKey);
    onClose();
  };

  const handleActionClick = (link: string) => {
    onClose();
    if (link) navigate(link);
  };

  return createPortal(
    <>
      <AnimatePresence>
        {notification && (
          <div key={notification.id} className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0.01 : 0.18 }}
              onClick={onClose}
              className="fixed inset-0 bg-ink/45"
            />

            <motion.div
              initial={{ opacity: 0, y: reduced ? 0 : 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduced ? 0 : 16 }}
              transition={{ duration: reduced ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 bg-surface rounded-t-sheet sm:rounded-sheet border border-line shadow-float max-w-lg w-full max-h-[90dvh] flex flex-col overflow-hidden"
            >
              <div className="p-5 sm:p-6 border-b border-line bg-canvas flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0 mt-0.5">
                    <span className="material-symbols-outlined text-[20px]">{iconName}</span>
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-base text-ink leading-snug">{notification.title}</h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted mt-1">
                      {notification.sender && (
                        <>
                          <span className="font-medium text-ink">{notification.sender.name}</span>
                          <span>·</span>
                        </>
                      )}
                      <span>{formatPostedAt(notification.createdAt)}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup"
                  className="w-11 h-11 -mr-2 -mt-2 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface flex items-center justify-center cursor-pointer shrink-0"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 custom-scrollbar">
                <div className="text-sm text-ink leading-relaxed">
                  <RichText html={notification.bodyHtml || notification.body} />
                </div>

                {(notification.sender?.name || notification.audience.role !== 'guru') && (
                  <div className="flex justify-end pt-1">
                    <span className="text-xs font-medium text-ink-subtle">
                      Diposting oleh:{' '}
                      <span className="font-semibold text-ink">
                        {notification.sender?.name || teacherProfile?.name || 'Pengajar'}
                      </span>
                    </span>
                  </div>
                )}

                {notification.meta && notification.meta.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-2 text-xs">
                    {notification.meta.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between">
                        <span className="text-ink-muted">{item.label}:</span>
                        <span className="font-semibold text-ink">{item.value}</span>
                      </div>
                    ))}
                  </div>
                )}

                {notification.attachments && notification.attachments.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-ink-muted">Lampiran Berkas</h4>
                    <div className="space-y-2">
                      {notification.attachments.map((file) => (
                        <div
                          key={file.id}
                          className="p-3 rounded-lg border border-line bg-surface flex items-center justify-between gap-2 min-h-[48px]"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span className="material-symbols-outlined text-[18px] text-primary">
                              {file.name.toLowerCase().endsWith('.pdf') ? 'picture_as_pdf' : 'description'}
                            </span>
                            <span className="text-xs font-medium text-ink truncate">{file.name}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreviewFile(file)}
                            className="min-h-[40px] px-3 bg-primary-soft hover:bg-primary-border text-primary text-xs font-medium rounded-lg cursor-pointer shrink-0"
                          >
                            Buka
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 pb-safe border-t border-line bg-canvas flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleToggleUnread}
                  className="min-h-[44px] px-2 text-xs font-medium text-ink-muted hover:text-primary cursor-pointer"
                >
                  Tandai belum dibaca
                </button>

                <div className="flex items-center gap-2">
                  {notification.actions && notification.actions.length > 0 ? (
                    notification.actions.map((act, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleActionClick(act.link)}
                        className="min-h-[44px] px-4 py-2 bg-primary hover:bg-primary-dark text-white text-sm font-medium rounded-lg transition-colors cursor-pointer tap-press"
                      >
                        {act.label}
                      </button>
                    ))
                  ) : notification.link ? (
                    <button
                      type="button"
                      onClick={() => handleActionClick(notification.link)}
                      className="min-h-[44px] px-4 py-2 bg-primary hover:bg-primary-dark text-white text-sm font-medium rounded-lg transition-colors cursor-pointer tap-press"
                    >
                      Buka Halaman
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] px-4 py-2 bg-surface border border-line text-ink text-sm font-medium rounded-lg cursor-pointer tap-press"
                    >
                      Tutup
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />
    </>,
    document.body
  );
};
