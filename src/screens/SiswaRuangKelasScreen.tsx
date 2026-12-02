import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useDb,
  dbActions,
  FileAttachment,
  buildClassSessionTiles,
  getStudentAttendanceStats,
  isVisibleTo,
  normalizeTargetSpec,
  resolveRoomSession,
} from '../store/db';
import { useAuth } from '../context/AuthContext';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { Avatar } from '../components/Branding';
import { SiswaRuangSheets, MobileSheetType } from '../components/ruang/SiswaRuangSheets';
import { RuangSessionSection } from '../components/ruang/RuangSessionSection';
import { useIsMobile } from '../hooks/useIsMobile';
import { Badge, Button, Card, ScrollArea } from '../components/ui';
import { showToast } from '../utils/toast';
import { todayStr } from '../lib/date';

export const SiswaRuangKelasScreen: React.FC = () => {
  const { agendaId } = useParams<{ agendaId: string }>();
  const { user } = useAuth();
  const db = useDb((state) => state);
  const { classes, students, teacherNotes, attendance, quizzes, attempts, materials, settings } = db;
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const teacherName = db.teacherProfile?.name || 'Pengajar';

  const today = todayStr();
  const resolved = resolveRoomSession(db, agendaId, today);
  const currentAgenda = resolved?.agenda || null;
  const resolvedClass = resolved?.cls || null;

  const sessionTiles = useMemo(
    () => buildClassSessionTiles(db, resolvedClass, currentAgenda, today),
    [db, resolvedClass, currentAgenda, today]
  );

  const totalSessionsCount = Math.max(1, sessionTiles.length);
  const currentSessionIndex = Math.min(totalSessionsCount, Math.max(1, resolvedClass?.progress?.done || 1));

  const initialSessionNum = useMemo(() => {
    if (currentAgenda?.date) {
      const matched = sessionTiles.find((s) => s.date === currentAgenda.date);
      if (matched) return matched.num;
    }
    return Math.min(totalSessionsCount, currentSessionIndex);
  }, [currentAgenda?.date, sessionTiles, currentSessionIndex, totalSessionsCount]);

  const [selectedSessionNum, setSelectedSessionNum] = useState<number>(initialSessionNum);
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [activeSheet, setActiveSheet] = useState<MobileSheetType>('none');

  useEffect(() => {
    setSelectedSessionNum(initialSessionNum);
  }, [agendaId, initialSessionNum]);

  const activeSessionTile = sessionTiles.find((s) => s.num === selectedSessionNum) || sessionTiles[0];

  if (!currentAgenda) {
    return (
      <div className="bg-surface p-8 rounded-xl border border-line text-center space-y-3">
        <h2 className="text-lg font-semibold text-ink">Sesi Kelas Tidak Ditemukan</h2>
        <p className="text-xs text-ink-muted">
          Ruang perkuliahan yang dituju tidak aktif atau telah dihapus.
        </p>
        <button
          type="button"
          onClick={() => navigate('/siswa/kelas')}
          className="min-h-[44px] px-5 py-2.5 bg-primary text-white text-sm font-medium rounded-lg cursor-pointer tap-press"
        >
          Kembali ke Kelas Saya
        </button>
      </div>
    );
  }

  const targetClassId = resolvedClass?.id || currentAgenda.classIds?.[0] || '';
  const currentStudent = students.find(
    (s) =>
      (user?.studentId && s.id === user.studentId) ||
      s.email.toLowerCase() === (user?.email || '').toLowerCase()
  );

  const myTeacherNotes = teacherNotes.filter(
    (n) => currentStudent && n.studentId === currentStudent.id && n.visibleToStudent
  );

  const participantIds = resolvedClass?.studentIds || currentAgenda.participantIds;
  const classmates = students.filter((s) => participantIds.includes(s.id));

  const classQuizzes = quizzes.filter((q) => {
    if (q.status === 'draft') return false;
    const spec = q.target || normalizeTargetSpec(undefined, q.classIds, q.studentIds);
    if (targetClassId && spec.classIds.length > 0 && !spec.classIds.includes(targetClassId)) return false;
    return isVisibleTo(spec, currentStudent, db);
  });

  const myClassMaterials = materials.filter(
    (m) =>
      m.status === 'published' &&
      (!targetClassId || m.classIds.length === 0 || m.classIds.includes(targetClassId))
  );

  const myAttendanceRecords = (attendance || [])
    .filter((r) => currentStudent && r.studentId === currentStudent.id && (!targetClassId || r.classId === targetClassId))
    .sort((a, b) => b.date.localeCompare(a.date));

  const attStats = currentStudent
    ? getStudentAttendanceStats(currentStudent.id, db, targetClassId || undefined)
    : { hadir: 0, izin: 0, alpa: 0, total: 0, percentage: 100 };

  const minThreshold = settings?.minAttendancePercent ?? 75;

  const myAttemptsForClass = classQuizzes.map((qz) => {
    const latest = attempts
      .filter((a) => currentStudent && a.studentId === currentStudent.id && a.quizId === qz.id && a.status !== 'berjalan')
      .sort((a, b) => (b.submittedAt || b.startedAt).localeCompare(a.submittedAt || a.startedAt))[0];
    return { quiz: qz, attempt: latest };
  });

  const gradedScores = myAttemptsForClass
    .map((x) => x.attempt?.percentage)
    .filter((v): v is number => v !== undefined);
  const gradebookAvg =
    gradedScores.length > 0
      ? Math.round(gradedScores.reduce((a, b) => a + b, 0) / gradedScores.length)
      : null;

  const isMarkedPresentToday = Boolean(
    currentStudent &&
      targetClassId &&
      (attendance || []).some(
        (r) =>
          r.studentId === currentStudent.id &&
          r.classId === targetClassId &&
          r.date === (activeSessionTile?.date || currentAgenda.date) &&
          r.status === 'hadir'
      )
  );

  const isCancelled = Boolean(
    resolvedClass?.cancelled ||
      (activeSessionTile ? activeSessionTile.isCancelled : currentAgenda.cancelled)
  );
  const cancelReason =
    activeSessionTile?.cancelReason || currentAgenda.cancelReason || resolvedClass?.cancelReason;

  const handleJoinRoom = () => {
    if (isCancelled) return;
    const sessDate = activeSessionTile?.date || currentAgenda.date;
    if (currentStudent && targetClassId) {
      dbActions.autoMarkRoomAttendance(
        currentStudent.id,
        targetClassId,
        currentAgenda.id,
        sessDate
      );
      showToast('Membuka sesi meeting dan kehadiran otomatis tercatat (Hadir).');
    } else {
      showToast('Membuka sesi perkuliahan.');
    }
  };

  const quickActions: Array<{ id: MobileSheetType; label: string; icon: string }> = [
    { id: 'gradebook', label: 'Gradebook', icon: 'grading' },
    { id: 'attendance', label: 'Presensi', icon: 'event_available' },
    { id: 'people', label: 'People', icon: 'groups' },
    { id: 'more', label: 'More', icon: 'grid_view' },
  ];

  const sheetsNode = (
    <SiswaRuangSheets
      activeSheet={activeSheet}
      onClose={() => setActiveSheet('none')}
      onOpenSheet={(s) => setActiveSheet(s)}
      currentAgenda={currentAgenda}
      currentStudent={currentStudent}
      classmates={classmates}
      myTeacherNotes={myTeacherNotes}
      attStats={attStats}
      minThreshold={minThreshold}
      myAttendanceRecords={myAttendanceRecords}
      myAttemptsForClass={myAttemptsForClass}
      gradebookAvg={gradebookAvg}
      teacherName={teacherName}
      onNavigate={(path) => navigate(path)}
    />
  );

  const previewNode = (
    <FilePreviewModal
      isOpen={!!previewFile}
      file={previewFile}
      onClose={() => setPreviewFile(null)}
    />
  );

  if (isMobile) {
    return (
      <div className="min-h-dvh bg-surface pb-12">
        <div className="bg-primary text-white pt-safe px-4 pt-3 pb-14">
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) navigate(-1);
              else navigate('/siswa/kelas');
            }}
            className="min-h-[44px] -ml-1.5 px-1.5 inline-flex items-center gap-1 text-white font-semibold text-base cursor-pointer tap-press"
          >
            <span className="material-symbols-outlined text-[20px]">chevron_left</span>
            <span>Ruang Kelas</span>
          </button>

          <div className="mt-2 space-y-1">
            <p className="text-xs font-medium text-white/85">
              {resolvedClass?.code || 'HSK Live'} · {resolvedClass?.level || 'Mandarin'}
            </p>
            <h1 className="text-[20px] font-semibold text-white leading-snug">
              {resolvedClass?.name || currentAgenda.title}
            </h1>
          </div>

          <div className="border-t border-white/25 my-3" />

          <div className="space-y-2">
            <p className="text-xs font-medium text-white/90">Pengajar &amp; Rekan Kelas</p>
            <div className="flex items-center gap-2">
              <div className="rounded-full ring-2 ring-white/80">
                <Avatar name={teacherName} size="md" className="rounded-full" />
              </div>
              {classmates.slice(0, 3).map((st) => (
                <div key={st.id} className="rounded-full ring-2 ring-white/50">
                  <Avatar name={st.name} size="md" variant="neutral" className="rounded-full" />
                </div>
              ))}
              <button
                type="button"
                onClick={() => setActiveSheet('people')}
                aria-label="Lihat semua pengajar dan peserta"
                className="w-10 h-10 rounded-full bg-surface text-ink flex items-center justify-center cursor-pointer tap-press shrink-0"
              >
                <span className="material-symbols-outlined text-[20px]">expand_more</span>
              </button>
            </div>
          </div>
        </div>

        <div className="px-4 -mt-9 relative z-20">
          <div className="bg-surface rounded-xl border border-line py-3 px-2 grid grid-cols-4 gap-1 text-center">
            {quickActions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSheet(item.id)}
                className="flex flex-col items-center justify-center py-1 rounded-lg hover:bg-canvas cursor-pointer tap-press"
              >
                <span className="w-10 h-10 rounded-full bg-primary text-white flex items-center justify-center mb-1.5">
                  <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                </span>
                <span className="text-xs font-medium text-ink">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-surface rounded-t-sheet -mt-4 pt-8 px-4 space-y-4">
          {isCancelled && (
            <div className="p-3.5 rounded-xl bg-danger-soft border border-danger/30 text-xs text-danger">
              Sesi/kelas ini sedang dibatalkan oleh pengajar{cancelReason ? `: ${cancelReason}` : '.'}
            </div>
          )}

          <RuangSessionSection
            role="siswa"
            resolvedClass={resolvedClass}
            currentAgenda={currentAgenda}
            sessionTiles={sessionTiles}
            activeSessionTile={activeSessionTile}
            selectedSessionNum={selectedSessionNum}
            currentSessionIndex={currentSessionIndex}
            totalSessionsCount={totalSessionsCount}
            classMaterials={myClassMaterials}
            teacherName={teacherName}
            isMarkedPresentToday={isMarkedPresentToday}
            onSelectSessionNum={setSelectedSessionNum}
            onJoinRoom={handleJoinRoom}
            onPreviewFile={setPreviewFile}
            onOpenLibrary={() => navigate('/siswa/materi')}
          />
        </div>

        {sheetsNode}
        {previewNode}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="bg-primary rounded-xl p-6 sm:p-8 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-white/85">
                {resolvedClass?.code || 'HSK Live'} · {resolvedClass?.level || 'Mandarin'}
              </span>
              {isMarkedPresentToday && !isCancelled && (
                <Badge tone="success" dot>Hadir Tercatat</Badge>
              )}
              {isCancelled && <Badge tone="danger" dot>Dibatalkan</Badge>}
            </div>
            <h1 className="text-[22px] font-semibold tracking-tight">
              {resolvedClass?.name || currentAgenda.title}
            </h1>
            <p className="text-white/85 text-xs tabular-nums">
              Jadwal: {activeSessionTile?.date || currentAgenda.date} · {activeSessionTile?.start || currentAgenda.start} - {activeSessionTile?.end || currentAgenda.end} WIB · Pengajar:{' '}
              {teacherName}
            </p>
          </div>

          {!isCancelled && (
            <div className="flex items-center gap-3 shrink-0 w-full lg:w-auto">
              <a
                href={currentAgenda.meetingLink || '#'}
                target={currentAgenda.meetingLink ? '_blank' : undefined}
                rel="noreferrer"
                onClick={(e) => {
                  if (!currentAgenda.meetingLink) e.preventDefault();
                  handleJoinRoom();
                }}
                className="w-full lg:w-auto min-h-[44px] px-5 py-3 bg-surface text-primary hover:bg-primary-soft font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-colors tap-press"
              >
                <span className="material-symbols-outlined text-[18px]">videocam</span>
                <span>Masuk Ruang Live Perkuliahan</span>
              </a>
            </div>
          )}
        </div>
      </div>

      {isCancelled && (
        <div className="p-4 rounded-xl bg-danger-soft border border-danger/30 text-sm text-danger">
          Sesi atau kelas ini sedang dibatalkan{cancelReason ? `: ${cancelReason}` : '.'}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {quickActions.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveSheet(item.id)}
            className="bg-surface rounded-xl border border-line p-4 flex items-center gap-3 hover:border-primary/60 cursor-pointer tap-press text-left"
          >
            <span className="w-10 h-10 rounded-full bg-primary text-white flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
            </span>
            <span className="text-sm font-semibold text-ink">{item.label}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-6">
          <Card padding="md">
            <RuangSessionSection
              role="siswa"
              resolvedClass={resolvedClass}
              currentAgenda={currentAgenda}
              sessionTiles={sessionTiles}
              activeSessionTile={activeSessionTile}
              selectedSessionNum={selectedSessionNum}
              currentSessionIndex={currentSessionIndex}
              totalSessionsCount={totalSessionsCount}
              classMaterials={myClassMaterials}
              teacherName={teacherName}
              isMarkedPresentToday={isMarkedPresentToday}
              onSelectSessionNum={setSelectedSessionNum}
              onJoinRoom={handleJoinRoom}
              onPreviewFile={setPreviewFile}
              onOpenLibrary={() => navigate('/siswa/materi')}
            />
          </Card>

          <Card padding="md" className="space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="font-semibold text-base text-ink">
                  People · Teman Sekelas ({classmates.length})
                </h3>
                <p className="text-xs text-ink-muted">Rekan belajar dalam kelas ini</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setActiveSheet('gradebook')}>
                Lihat Gradebook
              </Button>
            </div>
            <ScrollArea maxHeight="280px" restoreKey={`ruang-classmates-${agendaId || 'default'}`} ariaLabel="Daftar teman sekelas">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-1">
                {classmates.map((st) => (
                  <div
                    key={st.id}
                    className="p-3 rounded-xl bg-canvas border border-line flex items-center gap-3 text-xs min-w-0"
                  >
                    <Avatar name={st.name} size="sm" variant="terracotta" />
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate text-sm">{st.name}</p>
                      {st.univ && <p className="text-xs text-ink-muted truncate">{st.univ}</p>}
                      {st.hskLevel && <span className="text-xs text-primary font-medium">{st.hskLevel}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </Card>
        </div>

        <div className="space-y-6">
          <Card padding="md" className="space-y-4">
            <div className="flex items-center gap-3">
              <Avatar name={teacherName} size="lg" variant="terracotta" />
              <div>
                <h3 className="font-semibold text-base text-ink">{teacherName}</h3>
                <p className="text-xs text-primary font-medium">
                  {db.teacherProfile?.titleRole || 'Pengajar Mandarin'}
                </p>
                {db.teacherProfile?.univBg && (
                  <p className="text-xs text-ink-muted">{db.teacherProfile.univBg}</p>
                )}
              </div>
            </div>
            {db.teacherProfile?.bio && (
              <p className="text-xs text-ink-muted leading-relaxed">{db.teacherProfile.bio}</p>
            )}
          </Card>

          <Card padding="md" className="space-y-3">
            <h4 className="font-semibold text-base text-ink">Ringkasan Gradebook &amp; Presensi</h4>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-canvas border border-line">
                <p className="text-xs text-ink-muted">Rata-rata</p>
                <p className="text-lg font-semibold text-primary tabular-nums">
                  {gradebookAvg !== null ? `${gradebookAvg}%` : '-'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-canvas border border-line">
                <p className="text-xs text-ink-muted">Kehadiran</p>
                <p className="text-lg font-semibold text-success tabular-nums">{attStats.percentage}%</p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {sheetsNode}
      {previewNode}
    </div>
  );
};
