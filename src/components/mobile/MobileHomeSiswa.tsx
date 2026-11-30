import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useDb,
  expandAgendasInRange,
  isAgendaVisibleToStudent,
  isNotificationVisibleTo,
  isVisibleTo,
  normalizeTargetSpec,
} from '../../store/db';
import { STUDENT_SHORTCUTS, STUDENT_NAV } from '../../config/nav';
import { BottomSheet } from './BottomSheet';
import { HomeHeader, ShortcutGrid } from './HomeHeader';
import { UpcomingCard } from './UpcomingCard';
import { SectionList } from './ActionBars';
import { todayStr, addDays, toLocalDateStr } from '../../lib/date';
import { getStudentClassesEnabledForFeature } from '../../store/aiConsentStore';
import { getLiveRepo } from '../../store/live';
import type { LiveSessionEntity } from '../../store/types';
import { FirstRunChecklist } from '../FirstRunChecklist';
import { JoinClassSheet } from '../kelas/JoinClassSheet';

interface MobileHomeSiswaProps {
  user: { name?: string; email?: string; studentId?: string } | null;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}

export const MobileHomeSiswa: React.FC<MobileHomeSiswaProps> = ({
  user,
  onOpenNotifications,
  onOpenProfile,
}) => {
  const { db } = useDb();
  const navigate = useNavigate();
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [classSheetOpen, setClassSheetOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  const userEmail = user?.email || '';
  const currentStudent = user
    ? db.students.find(
        (s) => s.id === user.studentId || (user.email && s.email.toLowerCase() === user.email.toLowerCase())
      ) || db.students[0]
    : db.students[0];

  const enrolledClasses = currentStudent
    ? db.classes.filter((c) => c.studentIds.includes(currentStudent.id))
    : [];
  const enrolledClassIds = useMemo(() => new Set(enrolledClasses.map((c) => c.id)), [enrolledClasses]);
  const [activeLiveSession, setActiveLiveSession] = useState<LiveSessionEntity | null>(null);

  useEffect(() => {
    let active = true;
    const loadActiveLive = () => {
      getLiveRepo()
        .listSessions()
        .then((sessions) => {
          if (!active) return;
          const match =
            sessions.find(
              (s) =>
                (s.status === 'lobby' || s.status === 'running') &&
                (!s.classId || enrolledClassIds.has(s.classId))
            ) || null;
          setActiveLiveSession(match);
        })
        .catch(() => {});
    };
    loadActiveLive();
    const timer = window.setInterval(loadActiveLive, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enrolledClassIds]);

  const unreadNotifCount = useMemo(
    () =>
      db.notifications.filter(
        (n) => isNotificationVisibleTo(n, 'siswa', currentStudent, db) && !n.readBy.includes(userEmail)
      ).length,
    [db, currentStudent, userEmail]
  );

  const today = todayStr();
  const twoWeeksLater = toLocalDateStr(addDays(today, 14));
  const nowStr = new Date().toTimeString().slice(0, 5);

  const studentAgendas = expandAgendasInRange(db, today, twoWeeksLater).filter((a) =>
    isAgendaVisibleToStudent(a, currentStudent, db)
  );

  const upcomingAgendas = studentAgendas
    .filter((a) => {
      if (a.date > today) return true;
      if (a.date === today && a.end >= nowStr) return true;
      return false;
    })
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const nextAgenda = upcomingAgendas[0] || null;
  const nextClass = nextAgenda
    ? db.classes.find((c) => nextAgenda.classIds.includes(c.id))
    : null;

  let minutesUntilStart = 9999;
  let canEnterLive = false;
  let countdownText = 'Segera hadir';

  if (nextAgenda) {
    const sessionDate = new Date(`${nextAgenda.date}T${nextAgenda.start}:00`);
    minutesUntilStart = Math.floor((sessionDate.getTime() - Date.now()) / 60000);
    if (minutesUntilStart <= 15 && minutesUntilStart >= -120) {
      canEnterLive = true;
      countdownText = minutesUntilStart <= 0 ? 'Sedang berlangsung' : `Dimulai ${minutesUntilStart}m lagi`;
    } else if (minutesUntilStart > 15) {
      const h = Math.floor(minutesUntilStart / 60);
      countdownText = h > 24 ? `${Math.floor(h / 24)} hari lagi` : `${h} jam lagi`;
    }
  }

  const targetedQuizzes = db.quizzes.filter((q) => {
    if (q.status !== 'published') return false;
    const target = q.target || normalizeTargetSpec(undefined, q.classIds, q.studentIds);
    return isVisibleTo(target, currentStudent, db);
  });

  const studentAttempts = db.attempts.filter((a) => currentStudent && a.studentId === currentStudent.id);
  const pendingQuizzes = targetedQuizzes.filter(
    (q) => !studentAttempts.some((att) => att.quizId === q.id && att.status === 'dinilai')
  );

  const announcements = db.announcements
    .filter((a) => a.status === 'sent' && isVisibleTo(a.target, currentStudent, db))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 2);

  const enabledSpeaking = currentStudent ? getStudentClassesEnabledForFeature(currentStudent.id, 'speakingCoach').length > 0 : false;
  const enabledTutor = currentStudent ? getStudentClassesEnabledForFeature(currentStudent.id, 'tutor').length > 0 : false;
  const enabledFotoKata = currentStudent ? getStudentClassesEnabledForFeature(currentStudent.id, 'fotoKata').length > 0 : false;

  const unreadChatCount = currentStudent
    ? db.chatThreads.find((t) => t.id === currentStudent.id)?.unreadForStudent || 0
    : 0;

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat Pagi';
    if (h < 15) return 'Selamat Siang';
    if (h < 18) return 'Selamat Sore';
    return 'Selamat Malam';
  };

  return (
    <div className="space-y-4 pb-20">
      <HomeHeader
        greeting={getGreeting()}
        displayName={currentStudent?.name || user?.name || 'Siswa Hanly'}
        selectorLabel={enrolledClasses[0]?.code || currentStudent?.hskLevel || 'Portal Siswa'}
        onSelectorClick={() => setClassSheetOpen(true)}
        unreadNotifCount={unreadNotifCount}
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <ShortcutGrid
        items={STUDENT_SHORTCUTS}
        onSelect={(item) => {
          if (item.isMore) setMoreSheetOpen(true);
          else navigate(item.path);
        }}
      />

      <div className="px-4 space-y-3">
        <FirstRunChecklist
          compact
          title="Langkah Awal Belajar"
          subtitle="Gabung kelas dan lengkapi profil sebelum mulai belajar."
          steps={[
            {
              id: 'join-class',
              label: 'Gabung kelas dengan kode',
              description: 'Masukkan kode kelas dari pengajar.',
              done: enrolledClasses.length > 0,
              actionLabel: 'Gabung',
              onAction: () => setJoinOpen(true),
            },
            {
              id: 'complete-profile',
              label: 'Lengkapi profil',
              description: 'Perbarui profil di Pengaturan Akun.',
              done: Boolean((currentStudent?.name || user?.name) && (currentStudent?.whatsapp || currentStudent?.univ)),
              actionLabel: 'Atur',
              onAction: () => navigate('/siswa/pengaturan'),
            },
          ]}
        />

        <UpcomingCard
          agenda={nextAgenda}
          countdownText={countdownText}
          todayStr={today}
          locationLabel={nextClass?.name || 'Ruang Belajar'}
          canEnterLive={canEnterLive}
          onEnterLive={(agenda) => navigate(`/siswa/ruang/${agenda.id}`)}
          onViewSchedule={() => navigate('/siswa/jadwal')}
        />

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => navigate('/siswa/kelas')}
            className="bg-surface p-4 rounded-xl border border-line cursor-pointer hover:border-primary transition-colors space-y-1 text-left tap-press"
          >
            <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">menu_book</span>
            </div>
            <h4 className="font-semibold text-sm text-ink pt-1">Kelas Saya</h4>
            <p className="text-xs text-ink-muted">{enrolledClasses.length} kelas aktif</p>
          </button>

          <button
            type="button"
            onClick={() => navigate('/siswa/chat')}
            className="bg-surface p-4 rounded-xl border border-line cursor-pointer hover:border-primary transition-colors space-y-1 relative text-left tap-press"
          >
            <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">chat</span>
            </div>
            <h4 className="font-semibold text-sm text-ink pt-1">Chat Laoshi</h4>
            <p className="text-xs text-ink-muted">Konsultasi langsung</p>
            {unreadChatCount > 0 && (
              <span className="absolute top-3 right-3 min-w-5 h-5 px-1.5 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center tabular-nums">
                {unreadChatCount}
              </span>
            )}
          </button>
        </div>

        <SectionList title="Belajar Interaktif">
          {activeLiveSession ? (
            <button
              type="button"
              onClick={() => navigate(`/siswa/live/${activeLiveSession.code}`)}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 bg-primary-soft/50 hover:bg-primary-soft text-left cursor-pointer"
            >
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-ink truncate">Kuis live sedang berlangsung</h4>
                <p className="text-xs text-primary truncate">
                  {activeLiveSession.quizTitle} · Kode {activeLiveSession.code}
                </p>
              </div>
              <span className="material-symbols-outlined text-[18px] text-primary shrink-0">bolt</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/siswa/live')}
              className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-canvas text-left cursor-pointer"
            >
              <div className="min-w-0">
                <h4 className="text-sm font-medium text-ink">Gabung Kuis Live</h4>
                <p className="text-xs text-ink-muted">Masukkan kode 6 karakter dari Laoshi</p>
              </div>
              <span className="material-symbols-outlined text-[18px] text-primary shrink-0">bolt</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/siswa/xiaobao')}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-canvas text-left cursor-pointer"
          >
            <div className="min-w-0">
              <h4 className="text-sm font-medium text-ink truncate">Tutor Xiao Bao (AI)</h4>
              <p className="text-xs text-ink-muted truncate">
                {enabledTutor ? 'Tanya kosakata & tata bahasa Mandarin' : 'Menunggu izin pengajar kelas'}
              </p>
            </div>
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">forum</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/siswa/latihan/ucapan')}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-canvas text-left cursor-pointer"
          >
            <div className="min-w-0">
              <h4 className="text-sm font-medium text-ink truncate">AI Speaking Coach</h4>
              <p className="text-xs text-ink-muted truncate">
                {enabledSpeaking ? 'Latih pelafalan & nada Mandarin' : 'Menunggu izin pengajar kelas'}
              </p>
            </div>
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">mic</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/siswa/fotokata')}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-canvas text-left cursor-pointer"
          >
            <div className="min-w-0">
              <h4 className="text-sm font-medium text-ink truncate">Foto Kata (AI)</h4>
              <p className="text-xs text-ink-muted truncate">
                {enabledFotoKata ? 'Foto benda untuk tahu arti Mandarinnya' : 'Menunggu izin pengajar kelas'}
              </p>
            </div>
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">photo_camera</span>
          </button>
        </SectionList>

        <SectionList
          title="Tenggat & Kuis"
          action={
            <button
              type="button"
              onClick={() => navigate('/siswa/latihan')}
              className="min-h-[36px] px-2 text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              Lihat semua
            </button>
          }
        >
          {pendingQuizzes.length === 0 ? (
            <div className="text-center py-5 px-4 text-xs text-ink-muted">
              Semua kuis telah diselesaikan dengan baik.
            </div>
          ) : (
            pendingQuizzes.slice(0, 3).map((quiz) => (
              <button
                key={quiz.id}
                type="button"
                onClick={() => navigate(`/siswa/ujian/${quiz.id}`)}
                className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-canvas transition-colors text-left tap-press"
              >
                <div className="min-w-0">
                  <h4 className="text-sm font-medium text-ink truncate">{quiz.title}</h4>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {quiz.hskLevel} · {quiz.questions.length} Soal · {quiz.timeLimitMinutes} menit
                  </p>
                </div>
                <span className="material-symbols-outlined text-[18px] text-primary shrink-0">chevron_right</span>
              </button>
            ))
          )}
        </SectionList>

        {announcements.length > 0 && (
          <SectionList
            title="Pengumuman Guru"
            action={
              <button
                type="button"
                onClick={onOpenNotifications}
                className="min-h-[36px] px-2 text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                Lihat semua
              </button>
            }
          >
            {announcements.map((ann) => (
              <button
                key={ann.id}
                type="button"
                onClick={onOpenNotifications}
                className="w-full px-4 py-3 text-left hover:bg-canvas transition-colors space-y-1 cursor-pointer"
              >
                <h4 className="text-sm font-medium text-ink">{ann.title}</h4>
                <p className="text-xs text-ink-muted line-clamp-2">{ann.body}</p>
              </button>
            ))}
          </SectionList>
        )}
      </div>

      <BottomSheet isOpen={moreSheetOpen} onClose={() => setMoreSheetOpen(false)} title="Semua Menu Siswa">
        <div className="grid grid-cols-3 gap-3">
          {STUDENT_NAV.flatMap((sec) => sec.items).map((item) => {
            const isAiLocked =
              (item.path === '/siswa/latihan/ucapan' && !enabledSpeaking) ||
              ((item.path === '/siswa/fotokata' || item.path === '/siswa/foto') && !enabledFotoKata) ||
              (item.path === '/siswa/xiaobao' && !enabledTutor);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  setMoreSheetOpen(false);
                  navigate(item.path);
                }}
                className="flex flex-col items-center p-3 min-h-[84px] rounded-xl bg-canvas border border-line hover:bg-primary-soft hover:border-primary transition-colors cursor-pointer tap-press"
              >
                <div className="w-10 h-10 rounded-lg bg-surface text-primary flex items-center justify-center mb-1.5 border border-line">
                  <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                </div>
                <span className="text-xs font-medium text-ink text-center leading-tight">{item.title}</span>
                {isAiLocked && (
                  <span className="text-xs text-ink-subtle mt-0.5 leading-none">Perlu izin</span>
                )}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      <BottomSheet isOpen={classSheetOpen} onClose={() => setClassSheetOpen(false)} title="Kelas Aktif Saya">
        <div className="divide-y divide-line -mx-1">
          {enrolledClasses.length === 0 ? (
            <p className="text-xs text-ink-muted py-4 text-center">Belum terdaftar di kelas aktif.</p>
          ) : (
            enrolledClasses.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setClassSheetOpen(false);
                  navigate('/siswa/kelas');
                }}
                className="w-full min-h-[56px] px-2 py-3 flex items-center justify-between text-left hover:bg-canvas transition-colors cursor-pointer"
              >
                <div>
                  <h4 className="text-sm font-medium text-ink">{c.name}</h4>
                  <p className="text-xs text-ink-muted">{c.code} · {c.level}</p>
                </div>
                <span className="text-xs font-medium text-primary">Aktif</span>
              </button>
            ))
          )}
        </div>
      </BottomSheet>
      <JoinClassSheet isOpen={joinOpen} onClose={() => setJoinOpen(false)} />
    </div>
  );
};
