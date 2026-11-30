import React, { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useDb,
  dbActions,
  FileAttachment,
  expandAgendasInRange,
  getClassSessionsInRange,
  getStudentAttendanceStats,
  isVisibleTo,
  normalizeTargetSpec,
} from '../store/db';
import { useAuth } from '../context/AuthContext';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { Avatar } from '../components/Branding';
import { SiswaRuangSheets, MobileSheetType } from '../components/ruang/SiswaRuangSheets';
import { useIsMobile } from '../hooks/useIsMobile';
import { ScrollArea, SnapRow } from '../components/ui';
import { showToast } from '../utils/toast';
import { formatDateID, todayStr, addDays, toLocalDateStr } from '../lib/date';

export const SiswaRuangKelasScreen: React.FC = () => {
  const { agendaId } = useParams<{ agendaId: string }>();
  const { user } = useAuth();
  const db = useDb((state) => state);
  const { agendas, classes, students, teacherNotes, attendance, quizzes, attempts, materials, settings } = db;
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const teacherName = db.teacherProfile?.name || 'Pengajar';

  const today = todayStr();
  let currentAgenda =
    agendas.find((a) => a.id === agendaId) ||
    expandAgendasInRange(db, today, today).find((a) => a.id === agendaId);
  let currentClass = currentAgenda
    ? classes.find((c) => currentAgenda!.classIds.includes(c.id))
    : null;

  if (!currentAgenda && agendaId?.startsWith('live-')) {
    const classId = agendaId.replace('live-', '');
    currentClass = classes.find((c) => c.id === classId) || classes[0];
    if (currentClass) {
      currentAgenda = {
        id: agendaId,
        type: 'live',
        title: `Kelas ${currentClass.code}: ${currentClass.name}`,
        date: today,
        start: currentClass.recurrence?.start || '14:00',
        end: currentClass.recurrence?.end || '16:00',
        classIds: [currentClass.id],
        participantIds: currentClass.studentIds,
        meetingLink: currentClass.meetingLink,
        topic: 'Sesi Pembelajaran Tatap Muka Online',
        notes: 'Sesi terjadwal kelas bimbingan resmi',
        attachments: [],
        createdBy: teacherName,
      };
    }
  }

  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [activeSheet, setActiveSheet] = useState<MobileSheetType>('none');

  const currentStudent = students.find(
    (s) => (user?.studentId && s.id === user.studentId) || s.email.toLowerCase() === (user?.email || '').toLowerCase()
  );

  const targetClassId = currentClass?.id || currentAgenda?.classIds?.[0] || '';
  const resolvedClass = currentClass || classes.find((c) => c.id === targetClassId) || null;

  const totalSessionsCount = resolvedClass?.progress?.total || 12;
  const currentSessionIndex = Math.min(totalSessionsCount, Math.max(1, resolvedClass?.progress?.done || 1));
  const [selectedSessionNum, setSelectedSessionNum] = useState<number>(currentSessionIndex);

  const upcomingSessions = useMemo(() => {
    if (!targetClassId) return [];
    const startRange = toLocalDateStr(addDays(today, -14));
    const endRange = toLocalDateStr(addDays(today, 45));
    return getClassSessionsInRange(db, targetClassId, startRange, endRange);
  }, [db, targetClassId, today]);

  const sessionTiles = useMemo(() => {
    const list: Array<{
      num: number;
      date: string;
      start: string;
      end: string;
      title: string;
      hasDot: boolean;
    }> = [];

    const startTime = resolvedClass?.recurrence?.start || currentAgenda?.start || '14:00';
    const endTime = resolvedClass?.recurrence?.end || currentAgenda?.end || '16:00';

    for (let i = 1; i <= totalSessionsCount; i++) {
      const matched = upcomingSessions[i - 1];
      const fallbackDate = toLocalDateStr(addDays(today, (i - currentSessionIndex) * 3));
      const sessDate = matched?.date || (i === currentSessionIndex && currentAgenda ? currentAgenda.date : fallbackDate);
      list.push({
        num: i,
        date: sessDate,
        start: matched?.start || startTime,
        end: matched?.end || endTime,
        title:
          i === currentSessionIndex && currentAgenda?.topic
            ? currentAgenda.topic
            : matched?.title || `Pertemuan ${i} · ${resolvedClass?.level || 'HSK'}`,
        hasDot: i >= currentSessionIndex,
      });
    }
    return list;
  }, [totalSessionsCount, upcomingSessions, today, currentSessionIndex, currentAgenda, resolvedClass]);

  const activeSessionTile = sessionTiles.find((s) => s.num === selectedSessionNum) || sessionTiles[0];

  if (!currentAgenda) {
    return (
      <div className="bg-surface p-8 rounded-xl border border-line text-center space-y-3">
        <h2 className="text-lg font-semibold text-ink">Sesi Kelas Tidak Ditemukan</h2>
        <p className="text-xs text-ink-muted">
          Ruang perkuliahan yang dituju tidak aktif atau telah selesai.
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
          r.date === (activeSessionTile?.date || currentAgenda!.date) &&
          r.status === 'hadir'
      )
  );

  const handleJoinRoom = () => {
    const sessDate = activeSessionTile?.date || currentAgenda!.date;
    if (currentStudent && targetClassId) {
      dbActions.autoMarkRoomAttendance(
        currentStudent.id,
        targetClassId,
        currentAgenda!.id,
        sessDate
      );
      showToast('Membuka sesi meeting dan kehadiran otomatis tercatat (Hadir).');
    } else {
      showToast('Membuka sesi perkuliahan.');
    }
  };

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
            {[
              { id: 'forum' as MobileSheetType, label: 'Forum', icon: 'forum' },
              { id: 'attendance' as MobileSheetType, label: 'Presensi', icon: 'event_available' },
              { id: 'assessment' as MobileSheetType, label: 'Asesmen', icon: 'assignment' },
              { id: 'more' as MobileSheetType, label: 'More', icon: 'grid_view' },
            ].map((item) => (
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
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Sesi Pertemuan</h2>
            <span className="text-xs font-medium text-ink-muted tabular-nums">
              {currentSessionIndex} / {totalSessionsCount} Bab
            </span>
          </div>

          <SnapRow desktopGridClassName="" className="items-center gap-2.5 -mx-4 px-4" ariaLabel="Sesi Pertemuan">
            {sessionTiles.map((tile) => {
              const isSelected = tile.num === activeSessionTile?.num;
              return (
                <button
                  key={tile.num}
                  type="button"
                  onClick={() => setSelectedSessionNum(tile.num)}
                  className={`relative w-12 h-12 rounded-xl flex items-center justify-center text-base font-semibold shrink-0 snap-start transition-colors cursor-pointer tap-press tabular-nums ${
                    isSelected
                      ? 'bg-primary text-white'
                      : 'bg-surface-muted text-ink-muted hover:bg-line'
                  }`}
                >
                  <span>{tile.num}</span>
                  {tile.hasDot && !isSelected && (
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-primary" />
                  )}
                </button>
              );
            })}
          </SnapRow>

          {activeSessionTile && (
            <div className="rounded-xl bg-primary text-white p-4 sm:p-5 space-y-3.5">
              <h3 className="text-base font-semibold leading-snug">{activeSessionTile.title}</h3>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-xs font-medium text-white/80">Mulai</p>
                  <p className="font-semibold mt-0.5">
                    {formatDateID(activeSessionTile.date, { withDayName: false, shortMonth: true })}
                  </p>
                  <p className="tabular-nums text-white/95">{activeSessionTile.start} WIB</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-white/80">Selesai</p>
                  <p className="font-semibold mt-0.5">
                    {formatDateID(activeSessionTile.date, { withDayName: false, shortMonth: true })}
                  </p>
                  <p className="tabular-nums text-white/95">{activeSessionTile.end} WIB</p>
                </div>
              </div>

              <div className="text-xs">
                <p className="text-xs font-medium text-white/80">Mode Kelas</p>
                <p className="font-semibold mt-0.5">
                  {currentAgenda.meetingLink ? 'Kelas Online · Interaktif' : 'Tatap Muka (F2F)'}
                </p>
              </div>

              <div className="border-t border-white/25 pt-3 space-y-2.5">
                <p className="text-xs font-medium text-white/95">Aktivitas di sesi ini</p>

                <a
                  href={currentAgenda.meetingLink || '#'}
                  target="_blank"
                  rel="noreferrer"
                  onClick={handleJoinRoom}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-surface/15 hover:bg-surface/20 transition-colors cursor-pointer tap-press"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-surface text-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px]">
                        {isMarkedPresentToday ? 'verified' : 'videocam'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {isMarkedPresentToday ? 'Hadir Tercatat · Buka Ruang Live' : 'Masuk Ruang Live & Catat Hadir'}
                      </p>
                      <p className="text-xs text-white/80 tabular-nums">1j 40m · {teacherName}</p>
                    </div>
                  </div>
                  <span className="w-7 h-7 rounded-full bg-surface/25 text-white flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                  </span>
                </a>

                {currentAgenda.attachments && currentAgenda.attachments.length > 0 && (
                  <div className="space-y-1.5">
                    {currentAgenda.attachments.map((file) => (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => setPreviewFile(file)}
                        className="w-full min-h-[44px] flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface/10 hover:bg-surface/20 text-left text-xs cursor-pointer tap-press"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="material-symbols-outlined text-[16px] text-white shrink-0">picture_as_pdf</span>
                          <span className="font-medium text-white truncate">{file.name}</span>
                        </div>
                        <span className="text-xs font-medium text-white/90 shrink-0">Buka</span>
                      </button>
                    ))}
                  </div>
                )}

                {myClassMaterials.length > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate('/siswa/materi')}
                    className="w-full min-h-[44px] flex items-center justify-between gap-2 p-2.5 rounded-lg bg-surface/10 hover:bg-surface/20 text-left text-xs cursor-pointer tap-press"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="material-symbols-outlined text-[16px] text-white shrink-0">menu_book</span>
                      <span className="font-medium text-white truncate">
                        Modul Kelas ({myClassMaterials.length} Materi HSK)
                      </span>
                    </div>
                    <span className="material-symbols-outlined text-[16px] text-white shrink-0">chevron_right</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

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
          myMaterialsCount={myClassMaterials.length}
          gradebookAvg={gradebookAvg}
          teacherName={teacherName}
          onNavigate={(path) => navigate(path)}
        />

        <FilePreviewModal
          isOpen={!!previewFile}
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-primary rounded-xl p-6 sm:p-8 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-surface/20 text-xs font-medium">
                Ruang kelas live mahasiswa
              </span>
              {isMarkedPresentToday && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface text-success text-xs font-semibold">
                  <span className="material-symbols-outlined text-[16px]">check_circle</span>
                  Hadir Tercatat
                </span>
              )}
            </div>
            <h1 className="text-[22px] font-semibold tracking-tight">{currentAgenda.title}</h1>
            <p className="text-white/85 text-xs tabular-nums">
              Jadwal: {currentAgenda.date} · {currentAgenda.start} - {currentAgenda.end} WIB · Pengajar:{' '}
              {teacherName}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 w-full lg:w-auto">
            <a
              href={currentAgenda.meetingLink || '#'}
              target="_blank"
              rel="noreferrer"
              onClick={handleJoinRoom}
              className="w-full lg:w-auto min-h-[44px] px-5 py-3 bg-surface text-primary hover:bg-primary-soft font-semibold text-sm rounded-lg flex items-center justify-center gap-2 transition-colors tap-press"
            >
              <span className="material-symbols-outlined text-[18px]">videocam</span>
              <span>Masuk Ruang Live Perkuliahan</span>
            </a>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-surface rounded-xl p-6 border border-line space-y-3 text-sm">
            <h3 className="font-semibold text-base text-ink">Topik Perkuliahan Hari Ini</h3>
            <p className="text-ink-muted leading-relaxed bg-canvas p-4 rounded-xl border border-line text-sm">
              {currentAgenda.topic || 'Pembahasan materi silabus dan latihan soal interaktif.'}
            </p>
            {currentAgenda.notes && (
              <p className="text-ink-muted text-xs">Catatan Laoshi: &ldquo;{currentAgenda.notes}&rdquo;</p>
            )}
          </div>

          <div className="bg-surface rounded-xl p-6 border border-line space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div>
                <h3 className="font-semibold text-base text-ink">
                  Teman Sekelas ({classmates.length} Mahasiswa)
                </h3>
                <p className="text-xs text-ink-muted">Rekan belajar dalam sesi perkuliahan ini</p>
              </div>
            </div>

            <ScrollArea maxHeight="320px" restoreKey={`ruang-classmates-${agendaId || 'default'}`} ariaLabel="Daftar teman sekelas">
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
          </div>

          {myTeacherNotes.length > 0 && (
            <div className="bg-warning-soft border border-warning-border rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-ink font-semibold text-sm">
                <span className="material-symbols-outlined text-[18px] text-warning">school</span>
                <span>Catatan Khusus Pengajar Untuk Anda</span>
              </div>
              <div className="space-y-2">
                {myTeacherNotes.map((n) => (
                  <p
                    key={n.id}
                    className="text-xs text-ink bg-surface p-3 rounded-lg border border-warning-border"
                  >
                    &ldquo;{n.body}&rdquo;
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-surface rounded-xl p-6 border border-line space-y-4">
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
          </div>

          <div className="bg-surface rounded-xl p-6 border border-line space-y-3">
            <h4 className="font-semibold text-base text-ink">Materi &amp; Modul Sesi Ini</h4>
            {currentAgenda.attachments && currentAgenda.attachments.length > 0 ? (
              <div className="space-y-2">
                {currentAgenda.attachments.map((file) => (
                  <div
                    key={file.id}
                    className="p-3 rounded-lg bg-canvas border border-line flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="material-symbols-outlined text-[18px] text-primary">picture_as_pdf</span>
                      <span className="font-medium text-ink truncate">{file.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewFile(file)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-surface border border-line text-primary font-medium text-xs hover:bg-primary-soft cursor-pointer shrink-0 tap-press"
                    >
                      Buka
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Tidak ada berkas PDF tambahan untuk sesi ini.</p>
            )}
          </div>
        </div>
      </div>

      <FilePreviewModal
        isOpen={!!previewFile}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />
    </div>
  );
};
