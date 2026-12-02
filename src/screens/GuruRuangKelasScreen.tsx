import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useDb,
  dbActions,
  FileAttachment,
  buildClassSessionTiles,
  normalizeTargetSpec,
  resolveRoomSession,
} from '../store/db';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { Avatar } from '../components/Branding';
import { GuruRuangSheets, GuruSheetType } from '../components/ruang/GuruRuangSheets';
import { RuangSessionSection } from '../components/ruang/RuangSessionSection';
import { useIsMobile } from '../hooks/useIsMobile';
import { Badge, Button, Card, EmptyState, ListRow, ScrollArea } from '../components/ui';
import { showToast } from '../utils/toast';
import { formatDateID, parseLocalDate, todayStr } from '../lib/date';

export const GuruRuangKelasScreen: React.FC = () => {
  const { agendaId } = useParams<{ agendaId?: string }>();
  const db = useDb((state) => state);
  const { students, attendance, quizzes, attempts, materials } = db;
  const teacherName = db.teacherProfile?.name || 'Pengajar';
  const navigate = useNavigate();
  const isMobile = useIsMobile();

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
  const [activeSheet, setActiveSheet] = useState<GuruSheetType>('none');

  useEffect(() => {
    setSelectedSessionNum(initialSessionNum);
  }, [agendaId, initialSessionNum]);

  const activeSessionTile = sessionTiles.find((s) => s.num === selectedSessionNum) || sessionTiles[0];

  if (!currentAgenda) {
    return (
      <EmptyState
        icon="event_busy"
        title="Sesi Kelas Tidak Ditemukan"
        description="Agenda perkuliahan yang dituju mungkin telah dihapus."
        action={
          <Button onClick={() => navigate('/guru/kelas')}>
            Kembali ke Kelas Binaan
          </Button>
        }
      />
    );
  }

  const targetClassId = resolvedClass?.id || currentAgenda.classIds[0] || '';
  const participantIds = resolvedClass?.studentIds || currentAgenda.participantIds;
  const classmates = students.filter((s) => participantIds.includes(s.id));
  const sessionDate = activeSessionTile?.date || currentAgenda.date;

  const classAttendanceRecords = (attendance || []).filter(
    (r) => !targetClassId || r.classId === targetClassId
  );

  const presentSet = new Set(
    classAttendanceRecords
      .filter((r) => r.date === sessionDate && r.status === 'hadir')
      .map((r) => r.studentId)
  );

  const classQuizzes = quizzes.filter((q) => {
    const spec = q.target || normalizeTargetSpec(undefined, q.classIds, q.studentIds);
    return !targetClassId || spec.classIds.length === 0 || spec.classIds.includes(targetClassId);
  });

  const classMaterials = materials.filter(
    (m) =>
      m.status === 'published' &&
      (!targetClassId || m.classIds.length === 0 || m.classIds.includes(targetClassId))
  );

  const handleToggleAttendance = (studentId: string) => {
    if (!targetClassId) return;
    const currentlyPresent = presentSet.has(studentId);
    dbActions.markAttendance(
      targetClassId,
      sessionDate,
      studentId,
      currentlyPresent ? 'alpa' : 'hadir',
      currentAgenda.id
    );
    showToast('Presensi siswa diperbarui dan disinkronkan.');
  };

  const handleMarkAllPresent = () => {
    if (!targetClassId || participantIds.length === 0) return;
    dbActions.markBulkAttendance(targetClassId, sessionDate, participantIds, 'hadir', currentAgenda.id);
    showToast('Semua siswa pada sesi ini ditandai hadir.');
  };

  const handleCancelSession = (
    reason: string,
    choice: 'occurrence' | 'weekday' | 'series' = 'occurrence'
  ) => {
    const effectiveDate = activeSessionTile?.date || currentAgenda.date || sessionDate;
    const isClassBound =
      Boolean(resolvedClass) &&
      (currentAgenda.id.startsWith('rec-') ||
        currentAgenda.id.startsWith('live-') ||
        currentAgenda.type === 'live');
    const classTargetId = resolvedClass?.id || currentAgenda.classIds[0];

    if (choice === 'weekday') {
      const weekdayNum = parseLocalDate(effectiveDate).getDay();
      if (isClassBound && classTargetId) {
        dbActions.cancelClassWeekday(classTargetId, weekdayNum, effectiveDate, reason);
      } else {
        const seriesId = currentAgenda.recurrenceSeriesId || currentAgenda.id;
        dbActions.cancelAgendaWeekday(seriesId, weekdayNum, effectiveDate, reason);
      }
      showToast(`Seluruh jadwal setiap hari tersebut mulai ${formatDateID(effectiveDate)} dibatalkan.`);
      return;
    }
    if (choice === 'series') {
      if (isClassBound && classTargetId) {
        dbActions.cancelClass(classTargetId, reason);
        showToast('Seluruh jadwal kelas berulang dibatalkan dan notifikasi dikirim ke siswa.');
      } else {
        const seriesId = currentAgenda.recurrenceSeriesId || currentAgenda.id;
        dbActions.cancelAgendaSeries(seriesId, reason);
        showToast('Seluruh jadwal berulang dibatalkan dan notifikasi dikirim ke siswa.');
      }
      return;
    }
    dbActions.cancelAgenda(
      {
        ...currentAgenda,
        id: activeSessionTile?.agendaId || currentAgenda.id,
        date: effectiveDate,
      },
      reason
    );
    showToast(`Sesi tanggal ${formatDateID(effectiveDate)} dibatalkan dan notifikasi dikirim ke siswa.`);
  };

  const isCancelled = Boolean(
    resolvedClass?.cancelled ||
      (activeSessionTile ? activeSessionTile.isCancelled : currentAgenda.cancelled)
  );
  const cancelReason =
    activeSessionTile?.cancelReason || currentAgenda.cancelReason || resolvedClass?.cancelReason;

  const effectiveTargetAgenda = {
    ...currentAgenda,
    id: activeSessionTile?.agendaId || currentAgenda.id,
    date: sessionDate,
    cancelled: isCancelled,
    cancelReason,
  };

  const quickActions: Array<{ id: GuruSheetType; label: string; icon: string }> = [
    { id: 'gradebook', label: 'Gradebook', icon: 'grading' },
    { id: 'attendance', label: 'Presensi', icon: 'event_available' },
    { id: 'people', label: 'People', icon: 'groups' },
    { id: 'more', label: 'More', icon: 'grid_view' },
  ];

  const sheetsNode = (
    <GuruRuangSheets
      activeSheet={activeSheet}
      onClose={() => setActiveSheet('none')}
      onOpenSheet={(s) => setActiveSheet(s)}
      currentAgenda={effectiveTargetAgenda}
      resolvedClass={resolvedClass}
      sessionDate={sessionDate}
      classmates={classmates}
      classQuizzes={classQuizzes}
      attempts={attempts}
      attendanceRecords={classAttendanceRecords}
      teacherName={teacherName}
      onToggleAttendance={handleToggleAttendance}
      onMarkAllPresent={handleMarkAllPresent}
      onCancelSession={handleCancelSession}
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
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) navigate(-1);
                else navigate('/guru/kelas');
              }}
              className="min-h-[44px] -ml-1.5 px-1.5 inline-flex items-center gap-1 text-white font-semibold text-base cursor-pointer tap-press"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_left</span>
              <span>Ruang Kelas Pengajar</span>
            </button>
            {!isCancelled && (
              <button
                type="button"
                onClick={() => setActiveSheet('cancel')}
                className="min-h-[36px] px-3 rounded-lg bg-danger/85 hover:bg-danger text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer tap-press shrink-0"
              >
                <span className="material-symbols-outlined text-[15px]">cancel</span>
                <span>Batalkan</span>
              </button>
            )}
          </div>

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
            <p className="text-xs font-medium text-white/90">Pengajar &amp; Peserta Kelas</p>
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
              Sesi atau kelas ini dibatalkan{cancelReason ? `: ${cancelReason}` : '.'}
            </div>
          )}

          <RuangSessionSection
            role="guru"
            resolvedClass={resolvedClass}
            currentAgenda={currentAgenda}
            sessionTiles={sessionTiles}
            activeSessionTile={activeSessionTile}
            selectedSessionNum={selectedSessionNum}
            currentSessionIndex={currentSessionIndex}
            totalSessionsCount={totalSessionsCount}
            classMaterials={classMaterials}
            teacherName={teacherName}
            onSelectSessionNum={setSelectedSessionNum}
            onJoinRoom={() => showToast('Membuka ruang live pengajar.')}
            onRequestCancel={!isCancelled ? () => setActiveSheet('cancel') : undefined}
            onPreviewFile={setPreviewFile}
            onOpenLibrary={() => navigate('/guru/materi')}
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
              <Button
                variant="secondary"
                size="sm"
                icon="arrow_back"
                onClick={() => navigate(-1)}
              >
                Kembali
              </Button>
              <span className="text-xs font-medium text-white/85">
                {resolvedClass?.code || 'HSK Live'} · {resolvedClass?.level || 'Mandarin'}
              </span>
              {isCancelled && <Badge tone="danger" dot>Dibatalkan</Badge>}
            </div>
            <h1 className="text-[22px] font-semibold tracking-tight">
              {resolvedClass?.name || currentAgenda.title}
            </h1>
            <p className="text-white/85 text-xs tabular-nums">
              {formatDateID(sessionDate)} · {activeSessionTile?.start || currentAgenda.start} -{' '}
              {activeSessionTile?.end || currentAgenda.end} WIB · {teacherName}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isCancelled && (
              <Button
                variant="danger"
                icon="cancel"
                onClick={() => setActiveSheet('cancel')}
              >
                Batalkan Sesi
              </Button>
            )}
            <Button
              variant="secondary"
              icon="live_tv"
              onClick={() => navigate(`/guru/live?classId=${targetClassId}`)}
            >
              Buat Kuis Live
            </Button>
            {currentAgenda.meetingLink && !isCancelled && (
              <a
                href={currentAgenda.meetingLink}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-lg bg-surface text-primary hover:bg-primary-soft text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors tap-press"
              >
                <span className="material-symbols-outlined text-[18px]">videocam</span>
                <span>Masuk Ruang Live Pengajar</span>
              </a>
            )}
          </div>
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
              role="guru"
              resolvedClass={resolvedClass}
              currentAgenda={currentAgenda}
              sessionTiles={sessionTiles}
              activeSessionTile={activeSessionTile}
              selectedSessionNum={selectedSessionNum}
              currentSessionIndex={currentSessionIndex}
              totalSessionsCount={totalSessionsCount}
              classMaterials={classMaterials}
              teacherName={teacherName}
              onSelectSessionNum={setSelectedSessionNum}
              onJoinRoom={() => showToast('Membuka ruang live pengajar.')}
              onRequestCancel={!isCancelled ? () => setActiveSheet('cancel') : undefined}
              onPreviewFile={setPreviewFile}
              onOpenLibrary={() => navigate('/guru/materi')}
            />
          </Card>

          <Card padding="none" className="overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-line flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Presensi Kehadiran Siswa ({formatDateID(sessionDate, { withDayName: false, shortMonth: true })})
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Hadir: <span className="font-semibold text-primary tabular-nums">{presentSet.size}</span> dari{' '}
                  <span className="tabular-nums">{classmates.length}</span> mahasiswa
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleMarkAllPresent}>
                Tandai Semua Hadir
              </Button>
            </div>

            <ScrollArea
              maxHeight="340px"
              restoreKey={`guru-ruang-att-${currentAgenda.id}-${sessionDate}`}
              innerClassName="divide-y divide-line"
              ariaLabel="Daftar presensi siswa"
            >
              {classmates.length === 0 ? (
                <p className="p-6 text-xs text-ink-muted text-center">
                  Belum ada siswa yang terdaftar pada sesi ini.
                </p>
              ) : (
                classmates.map((st) => {
                  const isPresent = presentSet.has(st.id);
                  return (
                    <ListRow
                      key={st.id}
                      leading={<Avatar name={st.name} size="sm" />}
                      title={
                        <span className="inline-flex items-center gap-1.5">
                          <span>{st.name}</span>
                          {st.hanzi && <span className="text-xs text-ink-muted font-chinese">({st.hanzi})</span>}
                        </span>
                      }
                      subtitle={[st.univ, st.hskLevel].filter(Boolean).join(' · ') || 'Mahasiswa Terdaftar'}
                      trailing={
                        <button
                          type="button"
                          onClick={() => handleToggleAttendance(st.id)}
                          className="cursor-pointer tap-press"
                        >
                          <Badge tone={isPresent ? 'success' : 'danger'} dot>
                            {isPresent ? 'Hadir' : 'Absen'}
                          </Badge>
                        </button>
                      }
                    />
                  );
                })
              )}
            </ScrollArea>
          </Card>
        </div>

        <div className="space-y-6">
          <Card padding="md" className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Topik &amp; Silabus Sesi</h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              {currentAgenda.topic || 'Sesi perkuliahan standar.'}
            </p>
            <div className="pt-3 border-t border-line flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon="grading" onClick={() => setActiveSheet('gradebook')}>
                Gradebook
              </Button>
              <Button variant="secondary" size="sm" icon="groups" onClick={() => setActiveSheet('people')}>
                People ({classmates.length})
              </Button>
              <Button variant="secondary" size="sm" icon="assignment" onClick={() => setActiveSheet('assessment')}>
                Asesmen ({classQuizzes.length})
              </Button>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">Unggah PDF Cepat</h2>
              <Button variant="secondary" size="sm" icon="upload_file" onClick={() => navigate('/guru/materi/baru')}>
                Unggah
              </Button>
            </div>
            <p className="text-xs text-ink-muted">
              Modul PDF yang diunggah ke kelas ini otomatis muncul di bagian Pustaka Materi pada Aktivitas Sesi Siswa.
            </p>
          </Card>
        </div>
      </div>

      {sheetsNode}
      {previewNode}
    </div>
  );
};
