import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useMotionSafe } from '../lib/motion';
import { NotificationEntity, FileAttachment, dbActions, useDb } from '../store/db';
import { RichText } from './RichText';
import { FilePreviewModal } from './FilePreviewModal';
import { formatPostedAt } from '../lib/date';
import { useAuth } from '../context/AuthContext';

interface NotificationCenterModalProps {
  isOpen: boolean;
  notifications: NotificationEntity[];
  userEmail: string;
  userId?: string;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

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

const CATEGORIES = [
  { id: 'all', label: 'Semua' },
  { id: 'unread', label: 'Belum Dibaca' },
  { id: 'kelas', label: 'Kelas' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'materi', label: 'Materi' },
  { id: 'kuis', label: 'Kuis' },
  { id: 'nilai', label: 'Nilai' },
  { id: 'pengumuman', label: 'Pengumuman' },
];

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  notifications,
  userEmail,
  userId,
  onClose,
}) => {
  const { user } = useAuth();
  const effectiveUserId = userId ?? user?.id ?? '';
  const readKey = effectiveUserId || userEmail;
  const isNotifRead = (n: NotificationEntity) =>
    (effectiveUserId ? n.readBy.includes(effectiveUserId) : false) ||
    (userEmail ? n.readBy.includes(userEmail) : false);

  const navigate = useNavigate();
  const teacherProfile = useDb((db) => db.teacherProfile);
  const reduced = useMotionSafe();
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNotificationId, setSelectedNotificationId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [isMobileDetailOpen, setIsMobileDetailOpen] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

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

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      const matchSearch =
        !searchQuery ||
        n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        n.body.toLowerCase().includes(searchQuery.toLowerCase());

      let matchFilter = true;
      if (selectedFilter === 'unread') {
        matchFilter = !isNotifRead(n);
      } else if (selectedFilter !== 'all') {
        matchFilter = n.type === selectedFilter;
      }

      return matchSearch && matchFilter;
    });
  }, [notifications, searchQuery, selectedFilter, userEmail, effectiveUserId]);

  useEffect(() => {
    if (filtered.length > 0 && (!selectedNotificationId || !filtered.some((n) => n.id === selectedNotificationId))) {
      setSelectedNotificationId(filtered[0].id);
    }
  }, [filtered, selectedNotificationId]);

  if (typeof document === 'undefined') return null;

  const activeNotification = notifications.find((n) => n.id === selectedNotificationId) || filtered[0] || null;

  const handleSelect = (n: NotificationEntity) => {
    setSelectedNotificationId(n.id);
    dbActions.markNotificationRead(n.id, readKey);
    setIsMobileDetailOpen(true);
  };

  const handleActionClick = (link: string) => {
    onClose();
    if (link) navigate(link);
  };

  return createPortal(
    <>
      <AnimatePresence>
        {isOpen && (
          <div key="notification-center-modal" className="fixed inset-0 z-[100] flex items-center justify-center p-0 lg:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0.01 : 0.18 }}
              onClick={onClose}
              className="fixed inset-0 bg-ink/45"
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
              className="relative z-10 bg-canvas lg:bg-surface rounded-none lg:rounded-sheet lg:border lg:border-line shadow-float w-full max-w-5xl h-dvh lg:h-[85dvh] flex flex-col overflow-hidden focus:outline-none"
            >
              {/* Mobile Top Header */}
              <div className="lg:hidden shrink-0 bg-primary pt-safe px-4 pt-3 pb-7 text-white">
                <div className="flex items-center justify-between gap-2">
                  {isMobileDetailOpen ? (
                    <button
                      type="button"
                      onClick={() => setIsMobileDetailOpen(false)}
                      className="inline-flex items-center gap-1.5 bg-surface text-ink rounded-full px-3.5 py-2 min-h-[44px] text-xs font-medium cursor-pointer tap-press"
                    >
                      <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                      <span>Semua Pemberitahuan</span>
                    </button>
                  ) : (
                    <h3 className="text-[20px] font-semibold text-white">Pemberitahuan</h3>
                  )}

                  <div className="flex items-center gap-2">
                    {!isMobileDetailOpen && (
                      <button
                        type="button"
                        onClick={() => dbActions.markAllNotificationsRead(readKey)}
                        aria-label="Tandai semua dibaca"
                        className="w-11 h-11 rounded-full bg-surface text-ink flex items-center justify-center cursor-pointer tap-press"
                      >
                        <span className="material-symbols-outlined text-[20px]">done_all</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Tutup pemberitahuan"
                      className="w-11 h-11 rounded-full bg-surface text-ink flex items-center justify-center cursor-pointer tap-press"
                    >
                      <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                  </div>
                </div>

                {!isMobileDetailOpen && (
                  <div className="mt-3.5 space-y-2.5">
                    <div className="relative flex items-center">
                      <span className="material-symbols-outlined absolute left-3 text-ink-subtle text-[18px] pointer-events-none">
                        search
                      </span>
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari notifikasi..."
                        className="w-full min-h-[44px] pl-10 pr-4 py-2 text-base rounded-lg bg-surface text-ink placeholder:text-ink-subtle focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {CATEGORIES.map((cat) => (
                        <button
                          type="button"
                          key={cat.id}
                          onClick={() => setSelectedFilter(cat.id)}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                            selectedFilter === cat.id
                              ? 'bg-surface text-primary'
                              : 'bg-surface/15 text-white hover:bg-surface/25'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Desktop Top Bar */}
              <div className="hidden lg:flex p-5 border-b border-line items-center justify-between bg-canvas">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">notifications</span>
                  </div>
                  <div>
                    <h3 className="font-semibold text-base text-ink">Pusat Pemberitahuan</h3>
                    <p className="text-xs text-ink-muted">
                      Semua pengumuman, modul, kuis, dan pembaruan kelas
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => dbActions.markAllNotificationsRead(readKey)}
                    className="text-xs font-medium text-primary hover:underline px-2 py-1 cursor-pointer"
                  >
                    Tandai Semua Dibaca
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup pemberitahuan"
                    className="p-2 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>
              </div>

              {/* Master-Detail Body */}
              <div ref={bodyRef} className="flex-1 flex overflow-hidden -mt-4 lg:mt-0 rounded-t-sheet lg:rounded-none bg-surface">
                <div
                  className={`w-full lg:w-[380px] shrink-0 lg:border-r lg:border-line flex flex-col bg-surface overflow-hidden ${
                    isMobileDetailOpen ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  <div className="hidden lg:block p-3.5 border-b border-line space-y-2.5 bg-canvas">
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-3 top-2.5 text-ink-subtle text-[16px] pointer-events-none">
                        search
                      </span>
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari notifikasi..."
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-surface border border-line focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                      {CATEGORIES.map((cat) => (
                        <button
                          type="button"
                          key={cat.id}
                          onClick={() => setSelectedFilter(cat.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                            selectedFilter === cat.id
                              ? 'bg-primary text-white'
                              : 'bg-surface border border-line text-ink-muted hover:text-ink'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto divide-y divide-line pb-safe custom-scrollbar">
                    {filtered.length === 0 ? (
                      <div className="p-10 text-center space-y-2">
                        <span className="material-symbols-outlined text-[22px] text-ink-subtle">
                          notifications_none
                        </span>
                        <p className="text-xs font-medium text-ink-muted">
                          Tidak ada pemberitahuan pada kategori ini.
                        </p>
                      </div>
                    ) : (
                      filtered.map((item) => {
                        const isSelected = activeNotification?.id === item.id;
                        const isUnread = !isNotifRead(item);
                        const icon = TYPE_ICONS[item.type] || 'notifications';

                        return (
                          <button
                            type="button"
                            key={item.id}
                            onClick={() => handleSelect(item)}
                            className={`w-full text-left p-4 lg:p-3.5 min-h-[68px] flex items-start gap-3 cursor-pointer transition-colors ${
                              isSelected
                                ? 'lg:bg-primary-soft bg-surface active:bg-primary-soft'
                                : isUnread
                                ? 'bg-primary-soft/40 hover:bg-canvas'
                                : 'hover:bg-canvas'
                            }`}
                          >
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                                isUnread ? 'bg-primary-soft text-primary' : 'bg-canvas text-ink-subtle'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[20px]">{icon}</span>
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <h4
                                  className={`text-sm lg:text-xs truncate ${
                                    isUnread ? 'font-semibold text-ink' : 'font-medium text-ink-muted'
                                  }`}
                                >
                                  {item.title}
                                </h4>
                                <span className="text-xs text-ink-subtle shrink-0">
                                  {formatPostedAt(item.createdAt)}
                                </span>
                              </div>
                              <p className="text-xs text-ink-muted line-clamp-2 mt-0.5 leading-snug">
                                {item.body}
                              </p>
                              {(() => {
                                const senderName =
                                  item.sender?.name ||
                                  (item.audience.role !== 'guru'
                                    ? teacherProfile?.name || 'Pengajar'
                                    : '');
                                const hasAttachments = item.attachments && item.attachments.length > 0;
                                if (!hasAttachments && !senderName) return null;
                                return (
                                  <div className="flex items-center justify-between gap-2 mt-1.5">
                                    {hasAttachments ? (
                                      <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                                        <span className="material-symbols-outlined text-[14px]">picture_as_pdf</span>
                                        <span>{item.attachments!.length} PDF</span>
                                      </span>
                                    ) : (
                                      <span />
                                    )}
                                    {senderName && (
                                      <span className="text-xs font-medium text-ink-subtle truncate max-w-[165px] text-right">
                                        {senderName}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>

                            {isUnread && <span className="w-2 h-2 rounded-full bg-primary shrink-0 mt-1.5" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div
                  className={`flex-1 flex flex-col bg-surface lg:bg-canvas overflow-hidden ${
                    !isMobileDetailOpen ? 'hidden lg:flex' : 'flex'
                  }`}
                >
                  {activeNotification ? (
                    <>
                      <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 custom-scrollbar">
                        <div className="pb-4 border-b border-line lg:p-5 lg:rounded-xl lg:bg-surface lg:border lg:border-line space-y-2">
                          <div className="flex items-center gap-2 text-xs text-ink-subtle">
                            <span className="font-semibold text-primary capitalize">
                              {activeNotification.type}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatPostedAt(activeNotification.createdAt)}</span>
                          </div>

                          <h2 className="text-lg font-semibold text-ink">{activeNotification.title}</h2>

                          {activeNotification.sender && (
                            <p className="text-xs text-ink-muted">
                              Dari <span className="font-semibold text-ink">{activeNotification.sender.name}</span> ({activeNotification.sender.role})
                            </p>
                          )}
                        </div>

                        <div className="lg:p-5 lg:rounded-xl lg:bg-surface lg:border lg:border-line text-sm leading-relaxed text-ink space-y-3">
                          <RichText html={activeNotification.bodyHtml || activeNotification.body} />
                          {(activeNotification.sender?.name || activeNotification.audience.role !== 'guru') && (
                            <div className="pt-3 border-t border-line flex justify-end">
                              <span className="text-xs font-medium text-ink-subtle">
                                Diposting oleh:{' '}
                                <span className="font-semibold text-ink">
                                  {activeNotification.sender?.name || teacherProfile?.name || 'Pengajar'}
                                </span>
                              </span>
                            </div>
                          )}
                        </div>

                        {activeNotification.meta && activeNotification.meta.length > 0 && (
                          <div className="pt-3 border-t border-line lg:p-4 lg:rounded-xl lg:bg-surface lg:border lg:border-line space-y-2 text-xs">
                            <h4 className="text-xs font-semibold text-ink-muted mb-2">Rincian</h4>
                            {activeNotification.meta.map((m, idx) => (
                              <div key={idx} className="flex items-center justify-between py-1.5 border-b border-line last:border-0">
                                <span className="text-ink-muted">{m.label}</span>
                                <span className="font-semibold text-ink">{m.value}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {activeNotification.attachments && activeNotification.attachments.length > 0 && (
                          <div className="pt-3 border-t border-line space-y-2">
                            <h4 className="text-xs font-semibold text-ink-muted">Lampiran Berkas</h4>
                            <div className="space-y-2">
                              {activeNotification.attachments.map((file) => (
                                <div
                                  key={file.id}
                                  className="p-3 rounded-xl border border-line bg-canvas lg:bg-surface flex items-center justify-between gap-2 min-h-[52px]"
                                >
                                  <div className="flex items-center gap-2.5 truncate">
                                    <span className="material-symbols-outlined text-[18px] text-primary">picture_as_pdf</span>
                                    <span className="text-xs font-medium text-ink truncate">{file.name}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setPreviewFile(file)}
                                    className="min-h-[40px] px-3.5 py-1.5 bg-primary-soft hover:bg-primary-border text-primary text-xs font-medium rounded-lg cursor-pointer shrink-0"
                                  >
                                    Buka
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="p-4 pb-safe border-t border-line bg-surface flex flex-wrap items-center justify-end gap-2.5">
                        {activeNotification.actions && activeNotification.actions.length > 0 ? (
                          activeNotification.actions.map((act, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleActionClick(act.link)}
                              className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-medium rounded-lg transition-colors cursor-pointer tap-press"
                            >
                              {act.label}
                            </button>
                          ))
                        ) : activeNotification.link ? (
                          <button
                            type="button"
                            onClick={() => handleActionClick(activeNotification.link)}
                            className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-medium rounded-lg transition-colors cursor-pointer tap-press"
                          >
                            Buka Halaman
                          </button>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <div className="flex-1 flex items-center justify-center p-8 text-xs text-ink-muted">
                      Pilih notifikasi untuk melihat rincian lengkap.
                    </div>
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
