import React, { useEffect, useMemo, useState } from 'react';
import {
  AttendanceStatus,
  ClassEntity,
  ClassSessionInfo,
  dbActions,
  getClassSessionsInRange,
  getStudentAttendanceStats,
  HanlyDatabase,
  pickDefaultSessionDate,
  StudentEntity,
} from '../../store/db';
import {
  formatDateID,
  formatTimeRange,
  parseLocalDate,
  todayStr,
  toLocalDateStr,
} from '../../lib/date';
import { SCHEDULE_MONTH_NAMES } from '../schedule/scheduleConstants';
import { Avatar } from '../Branding';
import { showToast } from '../../utils/toast';
import { Badge, Button, Card, IconButton } from '../ui';

interface AttendanceSchedulePanelProps {
  db: HanlyDatabase;
  activeClass: ClassEntity | undefined;
  students: StudentEntity[];
  selectedDate: string;
  minThreshold: number;
  onSelectDate: (dateStr: string) => void;
}

const SHORT_DAY_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const AttendanceSchedulePanel: React.FC<AttendanceSchedulePanelProps> = ({
  db,
  activeClass,
  students,
  selectedDate,
  minThreshold,
  onSelectDate,
}) => {
  const [currentMonthDate, setCurrentMonthDate] = useState<Date>(() => {
    const base = selectedDate ? parseLocalDate(selectedDate) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [showMonthPicker, setShowMonthPicker] = useState(false);

  const year = currentMonthDate.getFullYear();
  const month = currentMonthDate.getMonth();
  const today = todayStr();
  const classId = activeClass?.id || '';

  const monthSessions: ClassSessionInfo[] = useMemo(() => {
    if (!classId) return [];
    const startStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const endStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return getClassSessionsInRange(db, classId, startStr, endStr);
  }, [db, classId, year, month]);

  const sessionMap = useMemo(() => {
    const map = new Map<string, ClassSessionInfo>();
    monthSessions.forEach((s) => map.set(s.date, s));
    return map;
  }, [monthSessions]);

  useEffect(() => {
    if (monthSessions.length === 0) {
      if (selectedDate !== '') onSelectDate('');
      return;
    }
    if (!selectedDate || !sessionMap.has(selectedDate)) {
      const next = pickDefaultSessionDate(monthSessions, selectedDate, today);
      if (next && next !== selectedDate) onSelectDate(next);
    }
  }, [monthSessions, sessionMap, selectedDate, today, onSelectDate]);

  const activeSession = selectedDate ? sessionMap.get(selectedDate) : undefined;

  const sessionStatsByDate = useMemo(() => {
    const map = new Map<string, { hadir: number; izin: number; alpa: number; marked: number; total: number }>();
    if (!classId) return map;
    monthSessions.forEach((sess) => {
      let hadir = 0;
      let izin = 0;
      let alpa = 0;
      let marked = 0;
      students.forEach((stu) => {
        const rec = db.attendance.find(
          (r) => r.classId === classId && r.date === sess.date && r.studentId === stu.id
        );
        if (rec && rec.status !== 'belum') {
          marked += 1;
          if (rec.status === 'hadir') hadir += 1;
          else if (rec.status === 'izin') izin += 1;
          else if (rec.status === 'alpa') alpa += 1;
        }
      });
      map.set(sess.date, { hadir, izin, alpa, marked, total: students.length });
    });
    return map;
  }, [db.attendance, classId, monthSessions, students]);

  const completedSessionsCount = useMemo(() => {
    if (students.length === 0) return 0;
    let count = 0;
    sessionStatsByDate.forEach((st) => {
      if (st.marked >= st.total) count += 1;
    });
    return count;
  }, [sessionStatsByDate, students.length]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = firstDay.getDay();

    const cells: { dateStr: string; dayNum: number; isCurrentMonth: boolean }[] = [];
    const prevLast = new Date(year, month, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevLast - i);
      cells.push({ dateStr: toLocalDateStr(d), dayNum: prevLast - i, isCurrentMonth: false });
    }
    for (let day = 1; day <= lastDay.getDate(); day++) {
      const d = new Date(year, month, day);
      cells.push({ dateStr: toLocalDateStr(d), dayNum: day, isCurrentMonth: true });
    }
    const rem = (7 - (cells.length % 7)) % 7;
    for (let day = 1; day <= rem; day++) {
      const d = new Date(year, month + 1, day);
      cells.push({ dateStr: toLocalDateStr(d), dayNum: day, isCurrentMonth: false });
    }
    return cells;
  }, [year, month]);

  const handleGoTodayOrNearest = () => {
    const now = new Date();
    setCurrentMonthDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setShowMonthPicker(false);
    const startStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const endStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const currentMonthSess = getClassSessionsInRange(db, classId, startStr, endStr);
    const target = pickDefaultSessionDate(currentMonthSess, undefined, today);
    onSelectDate(target);
  };

  const activeStats = selectedDate ? sessionStatsByDate.get(selectedDate) : undefined;
  const belumCount = activeStats ? Math.max(0, activeStats.total - activeStats.marked) : students.length;

  return (
    <div className="space-y-4">
      <Card padding="sm" className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button size="sm" variant="soft" onClick={handleGoTodayOrNearest}>
            Sesi Terdekat
          </Button>

          <div className="flex items-center gap-1">
            <IconButton
              icon="chevron_left"
              label="Bulan sebelumnya"
              size="sm"
              variant="outline"
              onClick={() => setCurrentMonthDate(new Date(year, month - 1, 1))}
            />
            <IconButton
              icon="chevron_right"
              label="Bulan berikutnya"
              size="sm"
              variant="outline"
              onClick={() => setCurrentMonthDate(new Date(year, month + 1, 1))}
            />
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMonthPicker((v) => !v)}
              className="px-3 min-h-[40px] rounded-lg hover:bg-canvas text-sm font-semibold text-ink flex items-center gap-1 cursor-pointer tap-press"
            >
              <span>
                {SCHEDULE_MONTH_NAMES[month]} {year}
              </span>
              <span className="material-symbols-outlined text-[18px] text-ink-subtle">expand_more</span>
            </button>

            {showMonthPicker && (
              <div className="absolute left-0 mt-2 w-64 bg-surface rounded-xl shadow-float border border-line p-3 z-30 space-y-3">
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <IconButton
                    icon="chevron_left"
                    label="Tahun sebelumnya"
                    size="sm"
                    onClick={() => setCurrentMonthDate(new Date(year - 1, month, 1))}
                  />
                  <span className="text-xs font-semibold text-ink">{year}</span>
                  <IconButton
                    icon="chevron_right"
                    label="Tahun berikutnya"
                    size="sm"
                    onClick={() => setCurrentMonthDate(new Date(year + 1, month, 1))}
                  />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {SCHEDULE_MONTH_NAMES.map((name, idx) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        setCurrentMonthDate(new Date(year, idx, 1));
                        setShowMonthPicker(false);
                      }}
                      className={`min-h-[36px] p-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        idx === month
                          ? 'bg-primary text-white font-semibold'
                          : 'text-ink-muted hover:bg-primary-soft hover:text-primary'
                      }`}
                    >
                      {name.slice(0, 3)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {activeClass && (
          <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-canvas border border-line text-xs font-medium text-ink-muted">
            <span className="material-symbols-outlined text-[16px] text-primary">event_repeat</span>
            <span>{activeClass.scheduleText}</span>
          </div>
        )}
      </Card>

      <div className="bg-surface rounded-xl border border-line overflow-hidden flex flex-col lg:flex-row">
        <div className="lg:w-[320px] shrink-0 border-b lg:border-b-0 lg:border-l border-line p-4 sm:p-5 bg-surface lg:bg-canvas flex flex-col justify-between order-1 lg:order-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                Jadwal {activeClass?.code || 'Kelas'}
              </span>
              <span className="text-xs font-semibold text-primary tabular-nums">
                {monthSessions.length} sesi bulan ini
              </span>
            </div>

            <div className="grid grid-cols-7 text-center">
              {SHORT_DAY_ID.map((d) => (
                <span key={d} className="text-xs font-medium text-ink py-1">
                  {d}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-1">
              {calendarCells.map((cell) => {
                const isSessionDay = cell.isCurrentMonth && sessionMap.has(cell.dateStr);
                const isSelected = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === today;
                const st = isSessionDay ? sessionStatsByDate.get(cell.dateStr) : undefined;
                const isComplete = Boolean(st && st.total > 0 && st.marked >= st.total);

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    disabled={!isSessionDay}
                    title={
                      isSessionDay
                        ? `${formatDateID(cell.dateStr)} (${st?.marked || 0}/${st?.total || 0} terisi)`
                        : 'Tidak ada jadwal kelas'
                    }
                    onClick={() => {
                      if (isSessionDay) onSelectDate(cell.dateStr);
                    }}
                    className="flex flex-col items-center justify-start py-1 min-h-[44px] disabled:cursor-default cursor-pointer tap-press"
                  >
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs tabular-nums transition-colors ${
                        !cell.isCurrentMonth
                          ? 'text-ink-subtle/40 font-normal'
                          : !isSessionDay
                          ? 'text-ink-subtle font-normal'
                          : isSelected
                          ? 'bg-primary text-white font-semibold'
                          : isToday
                          ? 'bg-primary-soft text-primary font-semibold ring-1 ring-primary-border'
                          : 'text-ink font-semibold hover:bg-primary-soft'
                      }`}
                    >
                      {cell.dayNum}
                    </span>

                    <div className="h-2 flex items-center justify-center mt-0.5">
                      {isSessionDay && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isComplete ? 'bg-success' : 'bg-primary'
                          }`}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted pt-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <span>Jadwal Pertemuan</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-success" />
                <span>Presensi Lengkap</span>
              </span>
            </div>
          </div>

          <div className="pt-3.5 mt-4 border-t border-line space-y-1.5 text-xs text-ink-muted">
            {activeClass && (
              <div className="flex items-start justify-between gap-2">
                <span className="shrink-0">Jadwal Rutin:</span>
                <span className="font-semibold text-ink text-right leading-snug">{activeClass.scheduleText}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span>Presensi Lengkap:</span>
              <span className="font-semibold text-ink tabular-nums">
                {completedSessionsCount} / {monthSessions.length} sesi
              </span>
            </div>
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col order-2 lg:order-1">
          {activeSession ? (
            <div className="p-4 sm:p-5 border-b border-line bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-ink truncate">
                    {formatDateID(activeSession.date)}
                  </h3>
                  {activeSession.date === today && <Badge tone="primary">Hari Ini</Badge>}
                </div>
                <p className="text-xs text-ink-muted truncate mt-0.5">
                  {activeSession.title} ·{' '}
                  <span className="tabular-nums font-medium">
                    {formatTimeRange(activeSession.start, activeSession.end)}
                  </span>
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 w-full sm:w-auto">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium tabular-nums">
                  <Badge tone="success">{activeStats?.hadir ?? 0} Hadir</Badge>
                  <Badge tone="primary">{activeStats?.izin ?? 0} Izin</Badge>
                  <Badge tone="neutral">
                    {activeStats?.alpa ?? 0} Alpa · {belumCount} Belum
                  </Badge>
                </div>

                {students.length > 0 && (
                  <Button
                    size="sm"
                    variant="soft"
                    icon="done_all"
                    onClick={() => {
                      dbActions.markBulkAttendance(
                        classId,
                        activeSession.date,
                        students.map((s) => s.id),
                        'hadir',
                        activeSession.agendaId
                      );
                      showToast(
                        `Semua ${students.length} siswa ditandai HADIR pada ${formatDateID(activeSession.date, {
                          withDayName: false,
                          shortMonth: true,
                        })}.`
                      );
                    }}
                  >
                    Tandai Semua Hadir
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="p-4 sm:p-5 border-b border-line bg-canvas text-xs text-ink-muted flex flex-wrap items-center justify-between gap-3">
              <span>
                Tidak ada jadwal pertemuan kelas ini pada bulan {SCHEDULE_MONTH_NAMES[month]} {year}.
              </span>
              <Button size="sm" variant="soft" onClick={handleGoTodayOrNearest}>
                Ke Bulan Aktif
              </Button>
            </div>
          )}

          <div className="divide-y divide-line flex-1">
            {!activeSession ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                Pilih tanggal pertemuan bertitik merah pada kalender untuk mengisi presensi.
              </div>
            ) : students.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                Belum ada siswa terdaftar pada kelas {activeClass?.code}.
              </div>
            ) : (
              students.map((stu) => {
                const rec = db.attendance.find(
                  (r) => r.classId === classId && r.date === activeSession.date && r.studentId === stu.id
                );
                const currentStatus: AttendanceStatus = rec?.status || 'belum';
                const stats = getStudentAttendanceStats(stu.id, db, classId);
                const meetsMin = stats.percentage >= minThreshold;

                return (
                  <div
                    key={stu.id}
                    className="p-3.5 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-canvas transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={stu.name} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-sm text-ink truncate">{stu.name}</p>
                          <span className="text-xs text-ink-subtle font-chinese shrink-0">({stu.hanzi})</span>
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                          Total Kehadiran:{' '}
                          <span className={`font-semibold ${meetsMin ? 'text-success' : 'text-primary'}`}>
                            {stats.percentage}%
                          </span>{' '}
                          ({stats.hadir} hadir, {stats.izin} izin, {stats.alpa} alpa)
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full md:w-auto">
                      {(['hadir', 'izin', 'alpa', 'belum'] as AttendanceStatus[]).map((st) => {
                        const active = currentStatus === st;
                        const style = active
                          ? st === 'hadir'
                            ? 'bg-success text-white border-success font-semibold'
                            : st === 'izin'
                            ? 'bg-primary text-white border-primary font-semibold'
                            : 'bg-ink text-white border-ink font-semibold'
                          : 'bg-canvas text-ink-muted border-line hover:border-primary/40';
                        const label = st.charAt(0).toUpperCase() + st.slice(1);
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              dbActions.markAttendance(classId, activeSession.date, stu.id, st, activeSession.agendaId);
                              showToast(`Presensi ${stu.name} ditandai "${label}"`);
                            }}
                            className={`min-h-[42px] px-2.5 sm:px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors tap-press ${style}`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
