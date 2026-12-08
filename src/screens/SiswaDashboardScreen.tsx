import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  useDb,
  FileAttachment,
  expandAgendasInRange,
  getAttemptVisibility,
  getGradableQuestions,
  isAgendaVisibleToStudent,
  isVisibleTo,
  normalizeTargetSpec,
  getStudentAttendanceStats,
  getFlashcardCountsByType,
} from '../store/db';
import { getLiveRepo } from '../store/live';
import type { LiveSessionEntity } from '../store/types';
import { AnimatedCounter } from '../lib/motion';
import {
  todayStr as getTodayStr,
  addDays,
  toLocalDateStr,
  formatDateID,
} from '../lib/date';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { SiswaDashboardSidebar } from '../components/siswa/SiswaDashboardSidebar';
import { Badge, Button, Card, EmptyState, ListRow, Section, Stat } from '../components/ui';
import { FirstRunChecklist } from '../components/FirstRunChecklist';
import { JoinClassSheet } from '../components/kelas/JoinClassSheet';

export const SiswaDashboardScreen: React.FC = () => {
  const { user } = useAuth();
  const { db } = useDb();
  const navigate = useNavigate();

  const [currentTime, setCurrentTime] = useState(new Date());
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [joinOpen, setJoinOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const currentStudent = user
    ? db.students.find(
        (s) => s.id === user.studentId || s.email.toLowerCase() === user.email.toLowerCase()
      )
    : null;

  const enrolledClasses = currentStudent
    ? db.classes.filter((c) => c.studentIds.includes(currentStudent.id))
    : [];
  const enrolledClassIds = useMemo(() => new Set(enrolledClasses.map((c) => c.id)), [enrolledClasses]);
  const [activeLiveSession, setActiveLiveSession] = useState<LiveSessionEntity | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      getLiveRepo()
        .listSessions()
        .then((list) => {
          if (!active) return;
          const match =
            list.find(
              (s) =>
                (s.status === 'lobby' || s.status === 'running') &&
                (!s.classId || enrolledClassIds.has(s.classId))
            ) || null;
          setActiveLiveSession(match);
        })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enrolledClassIds]);

  const today = getTodayStr();
  const twoWeeksLater = toLocalDateStr(addDays(today, 14));
  const currentHourMin = currentTime.toTimeString().slice(0, 5);

  const studentAgendas = expandAgendasInRange(db, today, twoWeeksLater).filter((a) =>
    isAgendaVisibleToStudent(a, currentStudent, db)
  );

  const todayAgendas = studentAgendas
    .filter((a) => a.date === today)
    .sort((a, b) => a.start.localeCompare(b.start));

  const upcomingAgendas = studentAgendas
    .filter((a) => {
      if (a.date > today) return true;
      if (a.date === today && a.end >= currentHourMin) return true;
      return false;
    })
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const nextAgenda = upcomingAgendas[0] || null;
  const nextClass = nextAgenda
    ? db.classes.find((c) => nextAgenda.classIds.includes(c.id))
    : null;

  const remainingTodayAgendas = todayAgendas.filter(
    (a) => !nextAgenda || a.id !== nextAgenda.id
  );

  let minutesUntilStart = 9999;
  let canEnterLive = false;
  let countdownText = '';

  if (nextAgenda) {
    const sessionDate = new Date(`${nextAgenda.date}T${nextAgenda.start}:00`);
    const diffMs = sessionDate.getTime() - currentTime.getTime();
    minutesUntilStart = Math.floor(diffMs / 60000);

    if (minutesUntilStart <= 15 && minutesUntilStart >= -120) {
      canEnterLive = true;
      countdownText =
        minutesUntilStart <= 0 ? 'Sedang berlangsung' : `Dalam ${minutesUntilStart} menit`;
    } else if (minutesUntilStart > 15) {
      const hours = Math.floor(minutesUntilStart / 60);
      const mins = minutesUntilStart % 60;
      countdownText =
        hours > 24
          ? `${Math.floor(hours / 24)} hari lagi (${
              nextAgenda.date === today ? 'Hari Ini' : formatDateID(nextAgenda.date)
            })`
          : `${hours} jam ${mins} mnt lagi`;
    } else {
      countdownText = 'Sesi telah usai';
    }
  }

  const targetedQuizzes = db.quizzes.filter((q) => {
    if (q.status !== 'published') return false;
    const target = q.target || normalizeTargetSpec(undefined, q.classIds, q.studentIds);
    return isVisibleTo(target, currentStudent, db);
  });

  const studentAttempts = db.attempts
    .filter((att) => currentStudent && att.studentId === currentStudent.id)
    .sort((a, b) => (b.submittedAt || b.startedAt).localeCompare(a.submittedAt || a.startedAt));

  const pendingQuizzes = targetedQuizzes.map((q) => {
    const attempt = studentAttempts.find((att) => att.quizId === q.id);
    return {
      quiz: q,
      attempt,
      status: attempt ? attempt.status : 'belum_mulai',
    };
  });

  const latestEvaluatedAttempt =
    studentAttempts
      .filter((att) => att.status === 'dinilai' || att.status === 'dikirim')
      .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''))[0] || null;

  const latestQuiz = latestEvaluatedAttempt
    ? db.quizzes.find((q) => q.id === latestEvaluatedAttempt.quizId)
    : null;

  const recentAnnouncements = db.announcements
    .filter((ann) => ann.status === 'sent' && isVisibleTo(ann.target, currentStudent, db))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);

  const attendanceStats = currentStudent ? getStudentAttendanceStats(currentStudent.id, db) : null;
  const flashcardCounts = currentStudent
    ? getFlashcardCountsByType(db.flashcards || [], currentStudent.id, today)
    : null;
  const dueFlashcardsCount = flashcardCounts?.totalDue ?? 0;
  const totalFlashcardsCount = flashcardCounts?.totalAll ?? 0;

  const dateFormatted = formatDateID(today);
  const pendingQuizCount = pendingQuizzes.filter((p) => p.status !== 'dinilai').length;

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-8">
      <Card padding="lg" className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
            <span className="material-symbols-outlined text-[16px]">calendar_today</span>
            <span>{dateFormatted}</span>
          </div>
          <h1 className="text-[20px] lg:text-[22px] font-semibold text-ink">
            Selamat Datang, {currentStudent?.name || user?.name}{' '}
            <span className="font-chinese font-normal text-primary">你好</span>
          </h1>
          <p className="text-sm text-ink-muted">
            {todayAgendas.length} agenda hari ini · {pendingQuizCount} kuis menunggu
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 shrink-0">
          <Stat label="Kehadiran" value={`${attendanceStats?.percentage ?? 100}%`} accent="primary" />
          <Stat label="Kelas Aktif" value={<AnimatedCounter value={enrolledClasses.length} />} />
        </div>
      </Card>

      <FirstRunChecklist
        title="Langkah Awal Belajar"
        subtitle="Gabung ke kelas pengajar dengan kode dan lengkapi profil akunmu."
        steps={[
          {
            id: 'join-class',
            label: 'Gabung kelas dengan kode',
            description: 'Masukkan kode kelas yang dibagikan Laoshi.',
            done: enrolledClasses.length > 0,
            actionLabel: 'Gabung Kelas',
            onAction: () => setJoinOpen(true),
          },
          {
            id: 'complete-profile',
            label: 'Lengkapi profil',
            description: 'Isi nama lengkap dan kontak WhatsApp/kampus Anda.',
            done: Boolean((currentStudent?.name || user?.name) && (currentStudent?.whatsapp || user?.whatsapp || currentStudent?.univ || user?.university)),
            actionLabel: 'Lengkapi',
            onAction: () => navigate('/siswa/pengaturan'),
          },
        ]}
      />

      {enrolledClasses.length === 0 ? (
        <EmptyState
          icon="school"
          title="Kamu belum terdaftar di kelas mana pun"
          description="Masukkan kode kelas dari pengajar untuk bergabung dan mulai mengakses materi serta latihan."
          action={
            <Button icon="group_add" onClick={() => setJoinOpen(true)}>
              Gabung Kelas dengan Kode
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 space-y-5">
            <Section
              title="Agenda Belajar"
              action={
                <Link to="/siswa/jadwal" className="text-xs font-medium text-primary hover:underline">
                  Kalender Penuh
                </Link>
              }
            >
              <Card padding="md" className="space-y-4">
                {nextAgenda ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="primary" dot>
                        Agenda Berikutnya
                      </Badge>
                      <span className="text-xs font-medium text-primary">{countdownText}</span>
                    </div>

                    <div>
                      <h3 className="text-base font-semibold text-ink">{nextAgenda.title}</h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {nextAgenda.topic || 'Sesi perkuliahan interaktif bersama Laoshi'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-ink-muted pt-1 border-t border-line">
                      <div>
                        <span className="text-ink-subtle block">Kelas</span>
                        <span className="font-medium text-ink">{nextClass?.name || 'HSK Mandiri'}</span>
                      </div>
                      <div>
                        <span className="text-ink-subtle block">Jadwal</span>
                        <span className="font-medium text-ink tabular-nums">
                          {nextAgenda.date === today ? 'Hari Ini' : formatDateID(nextAgenda.date)}, {nextAgenda.start}–{nextAgenda.end} WIB
                        </span>
                      </div>
                      <div>
                        <span className="text-ink-subtle block">Pengajar</span>
                        <span className="font-medium text-ink">{nextAgenda.createdBy || db.teacherProfile?.name || 'Pengajar'}</span>
                      </div>
                    </div>

                    <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-ink-muted">
                        {nextAgenda.type === 'live'
                          ? canEnterLive
                            ? 'Ruang kelas siap dimasuki.'
                            : 'Dibuka 15 menit sebelum sesi dimulai.'
                          : 'Buka jadwal untuk detail materi.'}
                      </p>

                      {nextAgenda.type === 'live' ? (
                        <Button
                          icon="videocam"
                          disabled={!canEnterLive}
                          onClick={() => navigate(`/siswa/ruang/${nextAgenda.id}`)}
                        >
                          Masuk Ruang Kelas
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          icon="calendar_month"
                          onClick={() => navigate('/siswa/jadwal')}
                        >
                          Lihat di Jadwal
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted text-center py-4">
                    Tidak ada agenda mendatang yang terjadwal.
                  </p>
                )}

                {remainingTodayAgendas.length > 0 && (
                  <div className="pt-3 border-t border-line space-y-2">
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span className="font-medium">Selanjutnya Hari Ini</span>
                      <span>{remainingTodayAgendas.length} sesi</span>
                    </div>
                    <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                      {remainingTodayAgendas.map((agenda) => (
                        <ListRow
                          key={agenda.id}
                          leading={
                            <span
                              className={`w-2.5 h-2.5 rounded-full block ${
                                agenda.type === 'live' ? 'bg-primary' : 'bg-ink-subtle'
                              }`}
                            />
                          }
                          title={agenda.title}
                          subtitle={`${agenda.start} – ${agenda.end} WIB`}
                          trailing={
                            <Button
                              size="sm"
                              variant={agenda.type === 'live' ? 'primary' : 'secondary'}
                              onClick={() =>
                                navigate(agenda.type === 'live' ? `/siswa/ruang/${agenda.id}` : '/siswa/jadwal')
                              }
                            >
                              {agenda.type === 'live' ? 'Buka' : 'Detail'}
                            </Button>
                          }
                        />
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            </Section>

            <Section
              title="Tenggat & Kuis Terbuka"
              action={
                <Link to="/siswa/latihan" className="text-xs font-medium text-primary hover:underline">
                  Semua Kuis
                </Link>
              }
            >
              {pendingQuizzes.length === 0 ? (
                <Card padding="md" className="text-center text-sm text-ink-muted">
                  Belum ada kuis yang ditugaskan saat ini.
                </Card>
              ) : (
                <div className="bg-surface rounded-xl border border-line divide-y divide-line overflow-hidden">
                  {pendingQuizzes.slice(0, 3).map(({ quiz, attempt, status }) => {
                    const vis = getAttemptVisibility(attempt, quiz);
                    return (
                      <ListRow
                        key={quiz.id}
                        title={quiz.title}
                        subtitle={`${quiz.hskLevel} · ${getGradableQuestions(quiz).length} soal · ${
                          quiz.timeLimitMinutes > 0 ? `${quiz.timeLimitMinutes} mnt` : 'Bebas'
                        }`}
                        trailing={
                          attempt && status !== 'berjalan' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => navigate(`/siswa/latihan?attemptId=${encodeURIComponent(attempt.id)}`)}
                            >
                              {vis.canSeeScore ? `Nilai ${attempt.score}` : 'Menunggu Nilai'}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => navigate(`/siswa/ujian/${quiz.id}`)}
                            >
                              {status === 'berjalan' ? 'Lanjutkan' : 'Mulai'}
                            </Button>
                          )
                        }
                      />
                    );
                  })}
                </div>
              )}
            </Section>

            <Section
              title="Belajar Interaktif"
              action={
                <Link to="/siswa/live" className="text-xs font-medium text-primary hover:underline">
                  Gabung Kuis Live
                </Link>
              }
            >
              {activeLiveSession && (
                <Card padding="sm" className="mb-3 bg-primary-soft/60 border-primary-border flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">Kuis live sedang berlangsung</p>
                    <p className="text-xs text-primary truncate">
                      {activeLiveSession.quizTitle} · Kode {activeLiveSession.code}
                    </p>
                  </div>
                  <Button size="sm" icon="bolt" onClick={() => navigate(`/siswa/live/${activeLiveSession.code}`)}>
                    Masuk Kuis Live
                  </Button>
                </Card>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/siswa/live')}
                  className="bg-surface p-4 rounded-xl border border-line hover:border-primary text-left space-y-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">bolt</span>
                  <p className="text-sm font-semibold text-ink">Kuis Live</p>
                  <p className="text-xs text-ink-muted">Gabung sesi kuis kelas</p>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/siswa/xiaobao')}
                  className="bg-surface p-4 rounded-xl border border-line hover:border-primary text-left space-y-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">forum</span>
                  <p className="text-sm font-semibold text-ink">Tutor Xiao Bao</p>
                  <p className="text-xs text-ink-muted">Tanya kosakata &amp; tata bahasa</p>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/siswa/latihan/ucapan')}
                  className="bg-surface p-4 rounded-xl border border-line hover:border-primary text-left space-y-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">mic</span>
                  <p className="text-sm font-semibold text-ink">AI Speaking Coach</p>
                  <p className="text-xs text-ink-muted">Latih pelafalan &amp; nada Mandarin</p>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/siswa/fotokata')}
                  className="bg-surface p-4 rounded-xl border border-line hover:border-primary text-left space-y-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">photo_camera</span>
                  <p className="text-sm font-semibold text-ink">Foto Kata (AI)</p>
                  <p className="text-xs text-ink-muted">Foto benda jadi kata Mandarin</p>
                </button>
              </div>
            </Section>
          </div>

          <SiswaDashboardSidebar
            dueFlashcardsCount={dueFlashcardsCount}
            totalFlashcardsCount={totalFlashcardsCount}
            flashcardCounts={flashcardCounts}
            enrolledClasses={enrolledClasses}
            latestEvaluatedAttempt={latestEvaluatedAttempt}
            latestQuiz={latestQuiz || null}
            recentAnnouncements={recentAnnouncements}
            onPreviewFile={setPreviewFile}
          />
        </div>
      )}

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />
      <JoinClassSheet isOpen={joinOpen} onClose={() => setJoinOpen(false)} />
    </div>
  );
};
