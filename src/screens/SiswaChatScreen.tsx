import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  DEFAULT_TEACHER_PROFILE,
  MessageQuestionContext,
  isRoleOnline,
  isWithinConsultationHours,
  useDb,
  usePresenceMap,
} from '../store/db';
import { Avatar } from '../components/Branding';
import { ChatConversationPane } from '../components/chat/ChatConversationPane';
import { ChatTeacherInfoModal } from '../components/chat/ChatTeacherInfoModal';
import { useVisualViewport } from '../hooks/useVisualViewport';
import { formatPostedAt } from '../lib/date';
import { Badge, IconButton } from '../components/ui';

export const SiswaChatScreen: React.FC = () => {
  const { user } = useAuth();
  const { db } = useDb();
  const location = useLocation();
  const navigate = useNavigate();
  const { keyboardOffset } = useVisualViewport();
  usePresenceMap();

  const [showTeacherInfo, setShowTeacherInfo] = useState(false);

  const currentStudent = useMemo(() => {
    if (!user) return db.students[0] || null;
    return (
      db.students.find(
        (s) => s.id === user.studentId || s.email.toLowerCase() === user.email.toLowerCase()
      ) || db.students[0] || null
    );
  }, [db.students, user]);

  const enrolledClasses = useMemo(() => {
    if (!currentStudent) return [];
    return db.classes.filter((c) => c.studentIds.includes(currentStudent.id));
  }, [db.classes, currentStudent]);

  const teacherProfile = db.teacherProfile || DEFAULT_TEACHER_PROFILE;
  const isTeacherOnline = isRoleOnline('guru');
  const isWithinHours = isWithinConsultationHours(teacherProfile.consultationHours);

  const taughtStudentCount = useMemo(() => {
    const ids = new Set<string>();
    db.classes.forEach((c) => c.studentIds.forEach((id) => ids.add(id)));
    return ids.size;
  }, [db.classes]);

  const thread = currentStudent
    ? db.chatThreads.find((t) => t.id === currentStudent.id)
    : undefined;

  const statePayload = location.state as { draftQuestionContext?: MessageQuestionContext } | null;

  const teacherLastMsg = useMemo(() => {
    if (!currentStudent) return undefined;
    const msgs = db.chatMessages.filter(
      (m) => m.threadId === currentStudent.id && m.senderRole === 'guru'
    );
    return msgs[msgs.length - 1];
  }, [db.chatMessages, currentStudent]);

  if (!currentStudent) return null;

  const hasEnrolledClass = enrolledClasses.length > 0;
  const needsBottomTabClearance = keyboardOffset === 0;

  return (
    <div
      className={`bg-surface flex-1 min-h-0 h-full lg:h-[calc(100dvh-7rem)] lg:min-h-[480px] rounded-none lg:rounded-xl border-0 lg:border lg:border-line overflow-hidden flex flex-col ${
        needsBottomTabClearance ? 'pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0' : ''
      }`}
    >
      {/* Mobile Header (< lg) */}
      <div className="lg:hidden bg-primary text-white px-3 pt-safe py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => navigate('/siswa')}
            aria-label="Kembali ke beranda"
            className="w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center transition-colors cursor-pointer tap-press shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTeacherInfo(true)}
            className="flex items-center gap-2.5 text-left min-w-0 flex-1 min-h-[44px] py-1 pr-2 rounded-xl active:bg-surface/10 transition-colors cursor-pointer tap-press"
          >
            <div className="relative shrink-0">
              <Avatar name={teacherProfile.name} size="sm" />
              {isTeacherOnline && (
                <span className="w-2.5 h-2.5 rounded-full bg-success ring-2 ring-primary-dark absolute bottom-0 right-0" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-semibold text-sm text-white truncate">{teacherProfile.name}</h1>
              <p className="text-xs text-white/80 truncate">
                {isTeacherOnline
                  ? 'Online · Konsultasi aktif'
                  : teacherLastMsg
                  ? `Aktif ${formatPostedAt(teacherLastMsg.createdAt)}`
                  : teacherProfile.consultationHours?.summaryText || 'Pengajar Hanly Academy'}
              </p>
            </div>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowTeacherInfo(true)}
          aria-label="Info pengajar"
          className="w-11 h-11 rounded-full bg-surface/15 hover:bg-surface/25 text-white flex items-center justify-center transition-colors cursor-pointer tap-press shrink-0"
        >
          <span className="material-symbols-outlined text-[20px]">info</span>
        </button>
      </div>

      {/* Desktop Header (>= lg) */}
      <div className="hidden lg:flex p-4 bg-surface border-b border-line items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setShowTeacherInfo(true)}
          className="flex items-center gap-3 text-left group hover:bg-canvas p-1.5 -ml-1.5 pr-3 rounded-xl transition-colors cursor-pointer min-w-0"
        >
          <div className="relative shrink-0">
            <Avatar name={teacherProfile.name} size="sm" />
            {isTeacherOnline && (
              <span className="w-2.5 h-2.5 rounded-full bg-success ring-2 ring-surface absolute bottom-0 right-0" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="font-semibold text-sm text-ink truncate group-hover:text-primary transition-colors">
                {teacherProfile.name}
              </h1>
              <span className="material-symbols-outlined text-[16px] text-ink-muted group-hover:text-primary">
                info
              </span>
            </div>
            <p className="text-xs text-ink-muted truncate">
              {isTeacherOnline
                ? 'online'
                : teacherLastMsg
                ? `terakhir dilihat ${formatPostedAt(teacherLastMsg.createdAt)}`
                : 'Pengajar Hanly Academy'}{' '}
              · {teacherProfile.consultationHours?.summaryText || 'Senin - Sabtu, 08:00 - 20:00 WIB'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {!isWithinHours && (
            <Badge tone="neutral" dot>
              Di luar jam konsultasi
            </Badge>
          )}
          <IconButton icon="info" label="Profil pengajar" variant="ghost" onClick={() => setShowTeacherInfo(true)} />
        </div>
      </div>

      <ChatConversationPane
        db={db}
        threadId={currentStudent.id}
        userRole="siswa"
        userId={currentStudent.id}
        thread={thread}
        disabledComposer={!hasEnrolledClass}
        disabledEmptyNotice={
          hasEnrolledClass ? undefined : 'Kamu belum terdaftar di kelas mana pun'
        }
        initialQuestionContext={statePayload?.draftQuestionContext || null}
      />

      <ChatTeacherInfoModal
        isOpen={showTeacherInfo}
        onClose={() => setShowTeacherInfo(false)}
        profile={teacherProfile}
        classes={db.classes.filter((c) => c.status === 'aktif')}
        taughtStudentCount={taughtStudentCount}
      />
    </div>
  );
};
