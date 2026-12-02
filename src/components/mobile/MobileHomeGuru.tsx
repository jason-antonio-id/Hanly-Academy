import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useDb,
  expandAgendasInRange,
  getEffectiveClassTotalSessions,
  isNotificationVisibleTo,
} from '../../store/db';
import { TEACHER_SHORTCUTS, TEACHER_NAV } from '../../config/nav';
import { BottomSheet } from './BottomSheet';
import { HomeHeader, ShortcutGrid } from './HomeHeader';
import { SectionList } from './ActionBars';
import { todayStr, formatDateID } from '../../lib/date';
import { FirstRunChecklist, useTeacherChecklistSteps } from '../FirstRunChecklist';
import { getClassAiConsent } from '../../store/aiConsentStore';

interface MobileHomeGuruProps {
  user: { name?: string; email?: string } | null;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}

export const MobileHomeGuru: React.FC<MobileHomeGuruProps> = ({
  user,
  onOpenNotifications,
  onOpenProfile,
}) => {
  const { db } = useDb();
  const navigate = useNavigate();
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  const userEmail = user?.email || '';
  const attempts = db.attempts;
  const today = todayStr();

  const unreadNotifCount = useMemo(
    () =>
      db.notifications.filter(
        (n) => isNotificationVisibleTo(n, 'guru', null, db) && !n.readBy.includes(userEmail)
      ).length,
    [db, userEmail]
  );

  const todayAgendas = expandAgendasInRange(db, today, today)
    .filter((a) => a.date === today && !a.cancelled)
    .sort((a, b) => a.start.localeCompare(b.start));

  const pendingAttempts = attempts.filter((a) => a.status === 'dikirim');
  const totalUnreadChat = db.chatThreads.reduce((acc, t) => acc + (t.unreadForTeacher || 0), 0);
  const aiEnabled = db.aiSettings?.enabled !== false;
  const pendingAiDrafts =
    (db.lessonPlans || []).filter((l) => l.status === 'draft_ai' || l.status === 'in_review').length +
    (db.questionBank || []).filter((q) => q.source === 'ai' && (!q.reviewStatus || q.reviewStatus === 'draft')).length;

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat Pagi';
    if (h < 15) return 'Selamat Siang';
    if (h < 18) return 'Selamat Sore';
    return 'Selamat Malam';
  };

  const checklistSteps = useTeacherChecklistSteps({
    hasClass: db.classes.length > 0,
    hasSharedCodeOrMember: db.classes.some((c) => Boolean(c.joinCode) && c.studentIds.length > 0),
    hasMaterial: db.materials.length > 0,
    hasAgenda: db.agendas.length > 0,
    hasQuiz: db.quizzes.length > 0,
    hasClassAiConsent: db.classes.some((c) => getClassAiConsent(c.id).enabled || c.aiStudentFeatures),
  });

  return (
    <div className="space-y-4 pb-20">
      <HomeHeader
        greeting={getGreeting()}
        displayName={user?.name || db.teacherProfile?.name || 'Pengajar'}
        selectorLabel="Portal Pengajar HSK"
        unreadNotifCount={unreadNotifCount}
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <ShortcutGrid
        items={TEACHER_SHORTCUTS}
        onSelect={(item) => {
          if (item.isMore) setMoreSheetOpen(true);
          else navigate(item.path);
        }}
      />

      <div className="px-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/guru/penilaian')}
          className="bg-surface p-4 rounded-xl border border-line cursor-pointer hover:border-primary transition-colors space-y-1 relative text-left tap-press"
        >
          <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]">fact_check</span>
          </div>
          <h4 className="font-semibold text-sm text-ink pt-1">Perlu Dinilai</h4>
          <p className="text-xs text-ink-muted">{pendingAttempts.length} lembar ujian</p>
          {pendingAttempts.length > 0 && (
            <span className="absolute top-3 right-3 min-w-5 h-5 px-1.5 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center tabular-nums">
              {pendingAttempts.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => navigate('/guru/chat')}
          className="bg-surface p-4 rounded-xl border border-line cursor-pointer hover:border-primary transition-colors space-y-1 relative text-left tap-press"
        >
          <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[20px]">chat</span>
          </div>
          <h4 className="font-semibold text-sm text-ink pt-1">Pesan Baru</h4>
          <p className="text-xs text-ink-muted">{totalUnreadChat} pesan siswa</p>
          {totalUnreadChat > 0 && (
            <span className="absolute top-3 right-3 min-w-5 h-5 px-1.5 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center tabular-nums">
              {totalUnreadChat}
            </span>
          )}
        </button>
      </div>

      {aiEnabled && (
        <div className="px-4">
          <button
            type="button"
            onClick={() => navigate('/guru/ai')}
            className="w-full bg-surface p-3.5 rounded-xl border border-line hover:border-primary transition-colors flex items-center justify-between gap-3 text-left cursor-pointer tap-press"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">auto_awesome</span>
              </div>
              <div className="min-w-0">
                <h4 className="font-semibold text-sm text-ink truncate">Asisten AI · Tinjauan Draf</h4>
                <p className="text-xs text-ink-muted truncate">
                  {pendingAiDrafts > 0
                    ? `Draf AI menunggu persetujuan (${pendingAiDrafts})`
                    : 'Susun rencana pelajaran atau soal HSK baru'}
                </p>
              </div>
            </div>
            <span className="material-symbols-outlined text-[20px] text-ink-subtle shrink-0">chevron_right</span>
          </button>
        </div>
      )}

      <div className="px-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/guru/live')}
          className="bg-surface p-3.5 rounded-xl border border-line hover:border-primary transition-colors flex items-center gap-2.5 text-left cursor-pointer tap-press"
        >
          <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">bolt</span>
          </div>
          <div className="min-w-0">
            <h4 className="font-semibold text-sm text-ink truncate">Kuis Live</h4>
            <p className="text-xs text-ink-muted truncate">Sesi sinkron kelas</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/guru/asisten')}
          className="bg-surface p-3.5 rounded-xl border border-line hover:border-primary transition-colors flex items-center gap-2.5 text-left cursor-pointer tap-press"
        >
          <div className="w-9 h-9 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">forum</span>
          </div>
          <div className="min-w-0">
            <h4 className="font-semibold text-sm text-ink truncate">Asisten Chat</h4>
            <p className="text-xs text-ink-muted truncate">Brainstorm &amp; draf</p>
          </div>
        </button>
      </div>

      <div className="px-4">
        <FirstRunChecklist
          compact
          title="Panduan Memulai Mengajar"
          subtitle="Siapkan kelas pertama dan bagikan kode bergabung."
          steps={checklistSteps}
        />
      </div>

      <div className="px-4 space-y-3">
        <SectionList
          title={`Jadwal Hari Ini (${formatDateID(today)})`}
          action={
            <button
              type="button"
              onClick={() => navigate('/guru/jadwal')}
              className="min-h-[36px] px-2 text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              Semua Jadwal
            </button>
          }
        >
          {todayAgendas.length === 0 ? (
            <div className="py-6 px-4 text-center text-xs text-ink-muted">
              Tidak ada sesi mengajar terjadwal hari ini.
            </div>
          ) : (
            todayAgendas.map((ag) => (
              <button
                key={ag.id}
                type="button"
                onClick={() => navigate(`/guru/ruang/${ag.id}`)}
                className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-canvas transition-colors text-left tap-press"
              >
                <div className="min-w-0">
                  <h4 className="text-sm font-medium text-ink truncate">{ag.title}</h4>
                  <p className="text-xs text-ink-muted tabular-nums mt-0.5">{ag.start} - {ag.end} WIB</p>
                </div>
                <span className="min-h-[36px] px-3.5 py-2 bg-primary text-white text-xs font-medium rounded-lg shrink-0 inline-flex items-center">
                  Buka
                </span>
              </button>
            ))
          )}
        </SectionList>

        <SectionList
          title="Progres Kelas Binaan"
          action={
            <button
              type="button"
              onClick={() => navigate('/guru/kelas')}
              className="min-h-[36px] px-2 text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              Kelola ({db.classes.length})
            </button>
          }
        >
          {db.classes.length === 0 ? (
            <div className="py-6 px-4 text-center space-y-2">
              <p className="text-xs text-ink-muted">Belum ada kelas aktif yang dibuat.</p>
              <button
                type="button"
                onClick={() => navigate('/guru/kelas')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-medium cursor-pointer"
              >
                Buat Kelas Pertama
              </button>
            </div>
          ) : (
            db.classes.slice(0, 3).map((cls) => {
              const effTotal = getEffectiveClassTotalSessions(db, cls);
              const pct = Math.min(
                100,
                Math.round(((cls.progress?.done || 0) / Math.max(1, effTotal)) * 100)
              );
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => navigate(`/guru/ruang/live-${cls.id}`)}
                  className="w-full min-h-[60px] px-4 py-3 text-left hover:bg-canvas transition-colors space-y-1.5 cursor-pointer tap-press"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">
                        {cls.code} · {cls.name}
                      </p>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {cls.level} · {cls.studentIds.length} Siswa · {cls.scheduleText}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-primary tabular-nums shrink-0">{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-surface-muted overflow-hidden">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </button>
              );
            })
          )}
        </SectionList>
      </div>

      <BottomSheet isOpen={moreSheetOpen} onClose={() => setMoreSheetOpen(false)} title="Semua Menu Pengajar">
        <div className="grid grid-cols-3 gap-3">
          {TEACHER_NAV.flatMap((sec) => sec.items)
            .filter((item) => item.path !== '/guru/ai' || aiEnabled)
            .map((item) => (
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
            </button>
          ))}
        </div>
      </BottomSheet>
    </div>
  );
};
