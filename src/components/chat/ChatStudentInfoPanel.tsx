import React from 'react';
import { Link } from 'react-router-dom';
import {
  AttemptEntity,
  ClassEntity,
  HanlyDatabase,
  QuizEntity,
  StudentEntity,
  getStudentAttendanceStats,
  isVisibleTo,
} from '../../store/db';
import { formatDateID } from '../../lib/date';
import { Avatar } from '../Branding';
import { Badge } from '../ui';

interface ChatStudentInfoPanelProps {
  student: StudentEntity;
  db: HanlyDatabase;
  onClose?: () => void;
  embedded?: boolean;
}

export const ChatStudentInfoPanel: React.FC<ChatStudentInfoPanelProps> = ({
  student,
  db,
  onClose,
  embedded = false,
}) => {
  const stuClasses: ClassEntity[] = db.classes.filter((c) => c.studentIds.includes(student.id));
  const attStats = getStudentAttendanceStats(student.id, db);
  const stuAttempts: AttemptEntity[] = db.attempts
    .filter((a) => a.studentId === student.id && a.status !== 'berjalan')
    .sort((a, b) => (b.submittedAt || b.startedAt).localeCompare(a.submittedAt || a.startedAt));

  const visibleQuizzes: QuizEntity[] = db.quizzes.filter(
    (q) => q.status !== 'draft' && isVisibleTo(q.target, student, db)
  );
  const completedIds = new Set(stuAttempts.map((a) => a.quizId));
  const pendingQuizzes = visibleQuizzes.filter((q) => !completedIds.has(q.id));
  const completedQuizzes = visibleQuizzes.filter((q) => completedIds.has(q.id));

  const joinDates = stuClasses
    .map((c) => student.joinedClassAt?.[c.id])
    .filter(Boolean) as string[];
  const earliestJoin = joinDates.length > 0 ? joinDates.sort()[0] : student.createdAt;

  return (
    <aside
      className={
        embedded
          ? 'w-full flex flex-col'
          : 'w-full xl:w-80 border-l border-line bg-surface flex flex-col h-full overflow-hidden shrink-0'
      }
    >
      {!embedded && (
        <div className="p-4 border-b border-line flex items-center justify-between bg-canvas">
          <span className="text-xs font-semibold text-ink">Info Mahasiswa</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel info siswa"
              className="p-1 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          )}
        </div>
      )}

      <div
        className={
          embedded ? 'space-y-4 text-xs' : 'flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar text-xs'
        }
      >
        <div className="flex flex-col items-center text-center p-4 rounded-xl bg-primary-soft border border-primary-border space-y-1.5">
          <Avatar name={student.name} size="md" />
          <h4 className="font-semibold text-sm text-ink">
            {student.name}
            {student.hanzi && (
              <>
                {' '}
                <span className="font-chinese font-normal text-primary">({student.hanzi})</span>
              </>
            )}
          </h4>
          {student.univ && <p className="text-xs text-ink-muted">{student.univ}</p>}
          {(student.hskLevel || (student.placementResult && !student.placementResult.skipped)) && (
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {student.hskLevel && <Badge tone="primary">{student.hskLevel}</Badge>}
              {student.placementResult && !student.placementResult.skipped && (
                <Badge tone="neutral">Placement: {student.placementResult.recommendedLevel}</Badge>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="p-3 rounded-xl bg-canvas border border-line">
            <p className="text-xs font-medium text-ink-muted">Kehadiran</p>
            <p className="text-lg font-semibold text-ink mt-0.5 tabular-nums">{attStats.percentage}%</p>
            <p className="text-xs text-ink-subtle tabular-nums">{attStats.hadir} hadir</p>
          </div>
          <div className="p-3 rounded-xl bg-canvas border border-line">
            <p className="text-xs font-medium text-ink-muted">Bergabung</p>
            <p className="text-xs font-semibold text-ink mt-1">
              {earliestJoin ? formatDateID(earliestJoin.split(' ')[0], { withDayName: false, shortMonth: true }) : '-'}
            </p>
            <p className="text-xs text-ink-subtle">Pertama masuk</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink-muted">
            Kelas &amp; Jadwal ({stuClasses.length})
          </p>
          {stuClasses.length === 0 ? (
            <p className="text-xs text-ink-muted italic">Belum terdaftar di kelas</p>
          ) : (
            stuClasses.map((cls) => (
              <div key={cls.id} className="p-2.5 rounded-lg bg-canvas border border-line space-y-0.5">
                <p className="font-semibold text-ink">
                  {cls.code} · {cls.name}
                </p>
                <p className="text-xs text-ink-muted">{cls.scheduleText}</p>
              </div>
            ))
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink-muted">3 Nilai Terakhir</p>
          {stuAttempts.length === 0 ? (
            <p className="text-xs text-ink-muted italic">Belum ada hasil kuis</p>
          ) : (
            stuAttempts.slice(0, 3).map((att) => {
              const qz = db.quizzes.find((q) => q.id === att.quizId);
              const passed = att.percentage >= (qz?.passingGrade || 70);
              return (
                <div
                  key={att.id}
                  className="p-2.5 rounded-lg bg-canvas border border-line flex items-center justify-between gap-2"
                >
                  <span className="truncate font-medium text-ink">{qz?.title || 'Kuis HSK'}</span>
                  <Badge tone={passed ? 'success' : 'primary'}>{att.percentage}%</Badge>
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-ink-muted">Status Kuis &amp; PR</p>
          <div className="p-2.5 rounded-lg bg-primary-soft border border-primary-border space-y-1">
            <p className="font-semibold text-xs text-primary">
              Belum Dikerjakan ({pendingQuizzes.length})
            </p>
            {pendingQuizzes.slice(0, 3).map((q) => (
              <p key={q.id} className="text-xs text-ink truncate">
                • {q.title}
              </p>
            ))}
            {pendingQuizzes.length === 0 && (
              <p className="text-xs text-ink-muted">Semua kuis aktif sudah diselesaikan</p>
            )}
          </div>
          <div className="p-2.5 rounded-lg bg-canvas border border-line space-y-1">
            <p className="font-semibold text-xs text-ink">
              Sudah Dikerjakan ({completedQuizzes.length})
            </p>
            {completedQuizzes.slice(0, 3).map((q) => (
              <p key={q.id} className="text-xs text-ink-muted truncate">
                • {q.title}
              </p>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-line grid grid-cols-2 gap-2">
          <Link
            to="/guru/catatan"
            className="py-2 px-2.5 rounded-lg bg-canvas hover:bg-primary-soft border border-line text-center font-medium text-xs text-ink hover:text-primary transition-colors"
          >
            Catatan Siswa
          </Link>
          <Link
            to="/guru/penilaian"
            className="py-2 px-2.5 rounded-lg bg-canvas hover:bg-primary-soft border border-line text-center font-medium text-xs text-ink hover:text-primary transition-colors"
          >
            Penilaian
          </Link>
        </div>
      </div>
    </aside>
  );
};
