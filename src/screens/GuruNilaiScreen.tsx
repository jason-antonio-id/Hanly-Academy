import React, { useMemo, useState } from 'react';
import {
  AttemptEntity,
  dbActions,
  getClassSessionsInRange,
  getStudentAttendanceStats,
  isVisibleTo,
  pickDefaultSessionDate,
  useDb,
} from '../store/db';
import { Avatar } from '../components/Branding';
import { QuizReview } from '../components/QuizReview';
import { AttendanceSchedulePanel } from '../components/nilai/AttendanceSchedulePanel';
import { ClassAnalyticsTab } from '../components/nilai/ClassAnalyticsTab';
import { TeacherSpeakingTab } from '../components/nilai/TeacherSpeakingTab';
import { todayStr } from '../lib/date';
import { showToast } from '../utils/toast';
import { Badge, Button, Card, Input, PageHeader, Select, Sheet, Tabs, Toolbar } from '../components/ui';

function downloadCsv(filename: string, rows: string[][]) {
  const escape = (cell: string) => `"${String(cell).replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + rows.map((r) => r.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const GuruNilaiScreen: React.FC = () => {
  const { db } = useDb();
  const [activeTab, setActiveTab] = useState<'gradebook' | 'attendance' | 'analytics' | 'speaking'>('gradebook');
  const [selectedClassId, setSelectedClassId] = useState<string>(db.classes[0]?.id || 'ALL');
  const effectiveClassId = selectedClassId === 'ALL' ? db.classes[0]?.id || '' : selectedClassId;
  const activeClassObj = useMemo(
    () => db.classes.find((c) => c.id === effectiveClassId),
    [db.classes, effectiveClassId]
  );

  const [attDate, setAttDate] = useState<string>(() => {
    const now = new Date();
    const startStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const endStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const firstClassId = db.classes[0]?.id || '';
    const sessions = getClassSessionsInRange(db, firstClassId, startStr, endStr);
    return pickDefaultSessionDate(sessions, undefined, todayStr());
  });
  const [inspectingAttemptId, setInspectingAttemptId] = useState<string | null>(null);
  const [minThreshold, setMinThreshold] = useState<number>(db.settings?.minAttendancePercent ?? 75);

  const inspectingAttempt = inspectingAttemptId
    ? db.attempts.find((a) => a.id === inspectingAttemptId) || null
    : null;

  const visibleStudents = useMemo(() => {
    const targetClsId = activeTab === 'attendance' ? effectiveClassId : selectedClassId;
    if (targetClsId === 'ALL') return db.students;
    const cls = db.classes.find((c) => c.id === targetClsId);
    if (!cls) return db.students;
    return db.students.filter((s) => cls.studentIds.includes(s.id));
  }, [db.students, db.classes, selectedClassId, effectiveClassId, activeTab]);

  const activeQuizzes = useMemo(() => {
    const published = db.quizzes.filter((q) => q.status !== 'draft');
    if (selectedClassId === 'ALL') return published;
    return published.filter((q) => visibleStudents.some((stu) => isVisibleTo(q.target, stu, db)));
  }, [db, selectedClassId, visibleStudents]);

  const getLatestAttempt = (studentId: string, quizId: string): AttemptEntity | undefined => {
    const list = db.attempts.filter(
      (a) => a.studentId === studentId && a.quizId === quizId && a.status !== 'berjalan'
    );
    if (list.length === 0) return undefined;
    return list.sort((a, b) =>
      (b.submittedAt || b.startedAt).localeCompare(a.submittedAt || a.startedAt)
    )[0];
  };

  const handleExportGradebookCsv = () => {
    const header = [
      'NIM',
      'Nama Mahasiswa',
      ...activeQuizzes.map((q) => `${q.title} (%)`),
      'Rata-rata (%)',
    ];
    const rows = visibleStudents.map((stu) => {
      const scores: number[] = [];
      const cols = activeQuizzes.map((qz) => {
        const att = getLatestAttempt(stu.id, qz.id);
        if (!att) return '-';
        scores.push(att.percentage);
        return String(att.percentage);
      });
      const avg =
        scores.length > 0
          ? String(Math.round(scores.reduce((a, b) => a + b, 0) / scores.length))
          : '-';
      return [stu.nim, stu.name, ...cols, avg];
    });
    downloadCsv(`hanly-buku-nilai-${todayStr()}.csv`, [header, ...rows]);
    showToast('CSV Buku Nilai berhasil diunduh.');
  };

  const handleExportAttendanceCsv = () => {
    if (!attDate) {
      showToast('Pilih tanggal pertemuan kelas terlebih dahulu.');
      return;
    }
    const cls = db.classes.find((c) => c.id === effectiveClassId);
    const header = ['NIM', 'Nama Mahasiswa', 'Kelas', 'Tanggal', 'Status', 'Persentase Hadir (%)'];
    const rows = visibleStudents.map((stu) => {
      const rec = db.attendance.find(
        (r) => r.classId === effectiveClassId && r.date === attDate && r.studentId === stu.id
      );
      const stats = getStudentAttendanceStats(stu.id, db, effectiveClassId || undefined);
      return [
        stu.nim,
        stu.name,
        cls?.code || '-',
        attDate,
        rec?.status || 'belum',
        `${stats.percentage}%`,
      ];
    });
    downloadCsv(`hanly-presensi-${cls?.code || 'kelas'}-${attDate}.csv`, [header, ...rows]);
    showToast('CSV Presensi Kelas berhasil diunduh.');
  };

  const inspectedQuiz = inspectingAttempt
    ? db.quizzes.find((q) => q.id === inspectingAttempt.quizId)
    : undefined;
  const inspectedStudent = inspectingAttempt
    ? db.students.find((s) => s.id === inspectingAttempt.studentId)
    : undefined;

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 sm:pb-12">
      <PageHeader
        title="Nilai, Presensi & Analitik Kelas"
        subtitle="Pantau dan edit nilai kuis siswa, kelola presensi harian, analisis butir soal, dan ekspor CSV."
        actions={
          <Tabs
            value={activeTab}
            onChange={(v) => setActiveTab(v as typeof activeTab)}
            items={[
              { id: 'gradebook', label: 'Buku Nilai', icon: 'grading' },
              { id: 'attendance', label: 'Presensi', icon: 'how_to_reg' },
              { id: 'analytics', label: 'Analitik', icon: 'analytics' },
              { id: 'speaking', label: 'Ucapan', icon: 'record_voice_over' },
            ]}
          />
        }
      />

      <Toolbar className="flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <Select
            value={activeTab === 'attendance' ? effectiveClassId : selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="sm:w-64"
          >
            {activeTab !== 'attendance' && <option value="ALL">Semua Kelas Binaan</option>}
            {db.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
              </option>
            ))}
          </Select>

          {activeTab === 'attendance' && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-ink-muted font-medium">Min Hadir:</span>
              <Input
                type="number"
                min={0}
                max={100}
                value={minThreshold}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMinThreshold(v);
                  dbActions.updateAppSettings(v);
                }}
                className="w-20 text-center"
              />
              <span className="font-semibold text-ink">%</span>
            </div>
          )}
        </div>

        {(activeTab === 'gradebook' || activeTab === 'attendance') && (
          <Button
            variant="soft"
            icon="download"
            onClick={activeTab === 'gradebook' ? handleExportGradebookCsv : handleExportAttendanceCsv}
          >
            {activeTab === 'gradebook' ? 'Ekspor CSV Nilai' : 'Ekspor CSV Presensi'}
          </Button>
        )}
      </Toolbar>

      {activeTab === 'gradebook' && (
        <>
          <div className="md:hidden space-y-3">
            {visibleStudents.map((stu) => {
              const rowScores: number[] = [];
              const entries = activeQuizzes.map((qz) => {
                const att = getLatestAttempt(stu.id, qz.id);
                if (att) rowScores.push(att.percentage);
                return { qz, att };
              });
              const avg =
                rowScores.length > 0
                  ? Math.round(rowScores.reduce((a, b) => a + b, 0) / rowScores.length)
                  : null;

              return (
                <Card key={stu.id} padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-line">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={stu.name} size="sm" />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-ink truncate">{stu.name}</p>
                        <p className="text-xs text-ink-muted truncate">
                          NIM {stu.nim}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="block text-xs text-ink-muted">Rata-rata</span>
                      <span className="text-base font-semibold text-primary tabular-nums">
                        {avg !== null ? `${avg}%` : '-'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {entries.map(({ qz, att }) => {
                      const isPass = att ? att.percentage >= qz.passingGrade : false;
                      return (
                        <div
                          key={qz.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-canvas text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-ink truncate">{qz.title}</p>
                            <span className="text-xs font-medium text-primary">{qz.hskLevel}</span>
                          </div>
                          {att ? (
                            <Button
                              size="sm"
                              variant={isPass ? 'soft' : 'secondary'}
                              onClick={() => setInspectingAttemptId(att.id)}
                            >
                              {att.percentage}%{att.manualAdjustment ? ' · Diedit' : ''}
                              {att.dikerjakanOffline ? ' · Offline' : ''} · Edit/Tinjau
                            </Button>
                          ) : (
                            <span className="text-xs text-ink-muted px-2 shrink-0">Belum ada</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              );
            })}
          </div>

          <Card padding="none" className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-canvas border-b border-line text-ink-muted font-semibold">
                  <th className="p-4 sticky left-0 bg-canvas z-10 min-w-[200px]">Mahasiswa</th>
                  {activeQuizzes.map((qz) => (
                    <th key={qz.id} className="p-4 min-w-[140px]">
                      <div className="truncate max-w-[160px]" title={qz.title}>
                        {qz.title}
                      </div>
                      <span className="text-xs font-medium text-primary">{qz.hskLevel}</span>
                    </th>
                  ))}
                  <th className="p-4 text-center min-w-[100px]">Rata-rata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleStudents.map((stu) => {
                  const rowScores: number[] = [];
                  return (
                    <tr key={stu.id} className="hover:bg-canvas/60">
                      <td className="p-4 sticky left-0 bg-surface z-10 border-r border-line">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={stu.name} size="xs" />
                          <div className="min-w-0">
                            <p className="font-semibold text-ink truncate">{stu.name}</p>
                            <p className="text-xs text-ink-muted">NIM {stu.nim}</p>
                          </div>
                        </div>
                      </td>
                      {activeQuizzes.map((qz) => {
                        const att = getLatestAttempt(stu.id, qz.id);
                        if (!att) {
                          return (
                            <td key={qz.id} className="p-4 text-ink-muted text-center">
                              -
                            </td>
                          );
                        }
                        rowScores.push(att.percentage);
                        const isPass = att.percentage >= qz.passingGrade;
                        return (
                          <td key={qz.id} className="p-4">
                            <button
                              type="button"
                              onClick={() => setInspectingAttemptId(att.id)}
                              title="Klik untuk tinjau atau edit nilai siswa"
                              className="cursor-pointer inline-flex items-center gap-1"
                            >
                              <Badge tone={isPass ? 'success' : 'neutral'}>
                                {att.percentage}%{att.manualAdjustment ? '*' : ''}
                              </Badge>
                              {att.dikerjakanOffline && (
                                <Badge tone="warning">Dikerjakan Offline</Badge>
                              )}
                            </button>
                          </td>
                        );
                      })}
                      <td className="p-4 text-center font-semibold text-primary tabular-nums">
                        {rowScores.length > 0
                          ? `${Math.round(rowScores.reduce((a, b) => a + b, 0) / rowScores.length)}%`
                          : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-primary-soft border-t border-line font-semibold text-xs">
                  <td className="p-4 sticky left-0 bg-primary-soft z-10 text-ink">Rata-rata Kuis</td>
                  {activeQuizzes.map((qz) => {
                    const colScores = visibleStudents
                      .map((stu) => getLatestAttempt(stu.id, qz.id)?.percentage)
                      .filter((v): v is number => v !== undefined);
                    const avg =
                      colScores.length > 0
                        ? `${Math.round(colScores.reduce((a, b) => a + b, 0) / colScores.length)}%`
                        : '-';
                    return (
                      <td key={qz.id} className="p-4 text-ink tabular-nums">
                        {avg}
                      </td>
                    );
                  })}
                  <td className="p-4 text-center text-ink-muted">-</td>
                </tr>
              </tfoot>
            </table>
          </Card>
        </>
      )}

      {activeTab === 'attendance' && (
        <AttendanceSchedulePanel
          db={db}
          activeClass={activeClassObj}
          students={visibleStudents}
          selectedDate={attDate}
          minThreshold={minThreshold}
          onSelectDate={setAttDate}
        />
      )}

      {activeTab === 'analytics' && <ClassAnalyticsTab db={db} classId={selectedClassId} />}
      {activeTab === 'speaking' && <TeacherSpeakingTab classId={selectedClassId} />}

      <Sheet
        isOpen={Boolean(inspectingAttempt && inspectedQuiz)}
        onClose={() => setInspectingAttemptId(null)}
        title="Tinjauan & Edit Nilai Lembar Jawaban"
      >
        {inspectingAttempt && inspectedQuiz && (
          <QuizReview
            quiz={inspectedQuiz}
            attempt={inspectingAttempt}
            student={inspectedStudent}
            userRole="guru"
            onGradeSubmit={(fb, opts, releaseToStudent = true) => {
              dbActions.gradeAttempt(inspectingAttempt.id, fb, releaseToStudent, opts);
              if (releaseToStudent) {
                showToast('Nilai berhasil dirilis ke siswa.');
                setInspectingAttemptId(null);
              } else {
                showToast('Nilai tersimpan sebagai draf penilaian guru.');
              }
            }}
          />
        )}
      </Sheet>
    </div>
  );
};
