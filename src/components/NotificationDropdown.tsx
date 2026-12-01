import React, { useState } from 'react';
import {
  useDb,
  dbActions,
  NotificationEntity,
  isNotificationVisibleTo,
} from '../store/db';
import { useAuth } from '../context/AuthContext';
import { NotificationDetailModal } from './NotificationDetailModal';
import { NotificationCenterModal } from './NotificationCenterModal';
import { formatPostedAt } from '../lib/date';
import { ScrollArea } from './ui';

interface NotificationDropdownProps {
  userRole: 'siswa' | 'guru';
  userEmail?: string;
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

export const NotificationDropdown: React.FC<NotificationDropdownProps> = ({
  userRole,
  userEmail = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeDetailItem, setActiveDetailItem] = useState<NotificationEntity | null>(null);
  const [isCenterOpen, setIsCenterOpen] = useState(false);

  const { user } = useAuth();
  const { db } = useDb();
  const allNotifications = db.notifications;
  const teacherProfile = db.teacherProfile;
  const userId = user?.id || '';
  const readKey = userId || userEmail;
  const currentStudent = db.students.find(
    (s) =>
      (userId && s.id === userId) ||
      (user?.studentId && s.id === user.studentId) ||
      (userEmail && s.email.toLowerCase() === userEmail.toLowerCase())
  );
  const visibilityStudent =
    currentStudent || (userRole === 'siswa' && userId ? { id: userId } : null);

  const userNotifications = allNotifications.filter((n) =>
    isNotificationVisibleTo(n, userRole, visibilityStudent, db)
  );

  const isNotifRead = (n: NotificationEntity) =>
    (userId ? n.readBy.includes(userId) : false) ||
    (userEmail ? n.readBy.includes(userEmail) : false);

  const unreadCount = userNotifications.filter((n) => !isNotifRead(n)).length;

  const handleItemClick = (item: NotificationEntity) => {
    dbActions.markNotificationRead(item.id, readKey);
    setIsOpen(false);
    setActiveDetailItem(item);
  };

  const handleMarkAllRead = () => {
    dbActions.markAllNotificationsRead(readKey);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 rounded-lg text-ink-muted hover:bg-canvas hover:text-primary transition-colors cursor-pointer"
        aria-label="Pusat Notifikasi"
        title="Pusat Notifikasi"
      >
        <span className="material-symbols-outlined text-[20px]">notifications</span>
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-surface rounded-sheet shadow-float border border-line z-50 overflow-hidden">
          <div className="p-4 border-b border-line flex items-center justify-between bg-canvas">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-ink">Pemberitahuan</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-primary-soft text-primary text-xs font-medium">
                  {unreadCount} baru
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                Tandai semua dibaca
              </button>
            )}
          </div>

          <ScrollArea maxHeight="320px" innerClassName="divide-y divide-line" ariaLabel="Daftar pemberitahuan">
            {userNotifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-subtle space-y-1">
                <span className="material-symbols-outlined text-[20px] text-ink-subtle">
                  notifications_off
                </span>
                <p>Belum ada pemberitahuan baru.</p>
              </div>
            ) : (
              userNotifications.slice(0, 6).map((n) => {
                const isUnread = !isNotifRead(n);
                const icon = TYPE_ICONS[n.type] || 'notifications';

                return (
                  <button
                    type="button"
                    key={n.id}
                    onClick={() => handleItemClick(n)}
                    className={`w-full text-left p-3.5 flex items-start gap-3 cursor-pointer transition-colors ${
                      isUnread ? 'bg-primary-soft/45 hover:bg-primary-soft' : 'bg-surface hover:bg-canvas'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isUnread ? 'bg-primary-soft text-primary' : 'bg-canvas text-ink-subtle'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">{icon}</span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <h4
                          className={`text-xs truncate ${
                            isUnread ? 'font-semibold text-ink' : 'font-medium text-ink-muted'
                          }`}
                        >
                          {n.title}
                        </h4>
                        <span className="text-xs text-ink-subtle shrink-0">{formatPostedAt(n.createdAt)}</span>
                      </div>
                      <p className="text-xs text-ink-muted line-clamp-2 mt-0.5 leading-relaxed">{n.body}</p>

                      {(() => {
                        const senderName =
                          n.sender?.name ||
                          (n.audience.role !== 'guru' ? teacherProfile?.name || 'Pengajar' : '');
                        const hasAttachments = n.attachments && n.attachments.length > 0;
                        if (!hasAttachments && !senderName) return null;
                        return (
                          <div className="flex items-center justify-between gap-2 mt-1.5">
                            {hasAttachments ? (
                              <div className="flex items-center gap-1 text-xs font-medium text-primary">
                                <span className="material-symbols-outlined text-[14px]">picture_as_pdf</span>
                                <span>{n.attachments!.length} Lampiran PDF</span>
                              </div>
                            ) : (
                              <span />
                            )}
                            {senderName && (
                              <span className="text-xs text-ink-subtle truncate max-w-[160px] text-right">
                                Oleh: {senderName}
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
          </ScrollArea>

          <div className="p-3 bg-canvas border-t border-line text-center">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setIsCenterOpen(true);
              }}
              className="text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              Lihat Semua Pemberitahuan ({userNotifications.length})
            </button>
          </div>
        </div>
      )}

      <NotificationDetailModal
        notification={activeDetailItem}
        userEmail={userEmail}
        userId={userId}
        onClose={() => setActiveDetailItem(null)}
      />

      <NotificationCenterModal
        isOpen={isCenterOpen}
        notifications={userNotifications}
        userEmail={userEmail}
        userId={userId}
        onClose={() => setIsCenterOpen(false)}
      />
    </div>
  );
};
