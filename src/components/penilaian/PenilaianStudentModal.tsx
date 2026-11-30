import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AttemptEntity, HanlyDatabase, StudentEntity, isVisibleTo } from '../../store/db';
import { Avatar } from '../Branding';
import { formatDateID } from '../../lib/date';
import { Badge, Button, Sheet } from '../ui';

interface PenilaianStudentModalProps {
  student: StudentEntity | null;
  db: HanlyDatabase;
  onClose: () => void;
  onInspectAttempt: (att: AttemptEntity) => void;
}

export const PenilaianStudentModal: React.FC<PenilaianStudentModalProps> = ({
  student,
  db,
  onClose,
  onInspectAttempt,
}) => {
  const navigate = useNavigate();

  const stuClasses = student ? db.classes.filter((c) => c.studentIds.includes(student.id)) : [];
  const stuClassIds = stuClasses.map((c) => c.id);
  const stuAgendas = student
    ? db.agendas
        .filter(
          (a) =>
            !a.cancelled &&
            (a.participantIds.includes(student.id) ||
              a.classIds.some((cid) => stuClassIds.includes(cid)))
        )
        .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`))
    : [];

  const stuAssignedQuizzes = student
    ? db.quizzes.filter((q) => q.status !== 'draft' && isVisibleTo(q.target, student, db))
    : [];
  const stuAttempts = student ? db.attempts.filter((a) => a.studentId === student.id) : [];
  const completedAttempts = stuAttempts.filter((a) => a.status === 'dikirim' || a.status === 'dinilai');
  const completedQuizIds = new Set(completedAttempts.map((a) => a.quizId));
  const pendingQuizzes = stuAssignedQuizzes.filter((q) => !completedQuizIds.has(q.id));

  return (
    <Sheet
      isOpen={Boolean(student)}
      onClose={onClose}
      title={student ? `Profil · ${student.name}` : 'Profil Mahasiswa'}
    >
      {student && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-primary-soft border border-primary-border flex items-center gap-3.5">
            <Avatar name={student.name} size="lg" />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="primary">{student.hskLevel}</Badge>
                <span className="text-xs font-medium text-ink-muted">NIM: {student.nim}</span>
              </div>
              <h3 className="text-base font-semibold text-ink truncate">
                {student.name}{' '}
                <span className="font-chinese font-normal text-primary">({student.hanzi})</span>
              </h3>
              <p className="text-xs text-ink-muted truncate">
                {student.univ} · {student.city}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border space-y-1">
              <span className="text-xs font-semibold text-primary">Pertama Bergabung</span>
              <p className="font-semibold text-sm text-ink">
                {student.createdAt ? formatDateID(student.createdAt) : '-'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-1">
              <span className="text-xs font-semibold text-ink-muted">Kontak</span>
              <p className="font-semibold text-ink truncate">{student.email}</p>
              <p className="text-xs text-ink-muted">WA: {student.whatsapp || '-'}</p>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink">
              Kelas yang Diikuti ({stuClasses.length})
            </h4>
            {stuClasses.map((cls) => (
              <div
                key={cls.id}
                className="p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">
                    {cls.code} · {cls.name}
                  </p>
                  <p className="text-xs text-ink-muted truncate">{cls.scheduleText}</p>
                </div>
                <Badge tone="primary">{cls.level}</Badge>
              </div>
            ))}
            {stuAgendas.length > 0 && (
              <p className="text-xs text-ink-muted">
                {stuAgendas.length} jadwal agenda aktif terdaftar untuk siswa ini.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-primary">
                Belum Dikerjakan ({pendingQuizzes.length})
              </h4>
              {pendingQuizzes.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-success-soft text-success font-medium flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">check_circle</span>
                  <span>Semua tugas &amp; kuis sudah diselesaikan!</span>
                </div>
              ) : (
                pendingQuizzes.map((qz) => (
                  <div key={qz.id} className="p-3 rounded-xl bg-primary-soft border border-primary-border">
                    <p className="font-semibold text-ink">{qz.title}</p>
                    <p className="text-xs text-ink-muted">{qz.questions.length} Soal</p>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-ink">
                Sudah Dikerjakan ({completedAttempts.length})
              </h4>
              {completedAttempts.map((att) => {
                const qz = db.quizzes.find((q) => q.id === att.quizId);
                const isPass = att.percentage >= (qz?.passingGrade || 70);
                return (
                  <div
                    key={att.id}
                    className="p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold text-ink truncate">{qz?.title || 'Kuis HSK'}</p>
                      <Badge tone={isPass ? 'success' : 'primary'}>{att.percentage}%</Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onClose();
                        onInspectAttempt(att);
                      }}
                    >
                      Tinjau
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-between sm:items-center gap-2.5">
            <Button
              variant="soft"
              icon="chat"
              onClick={() => {
                onClose();
                navigate(`/guru/chat/${student.id}`);
              }}
            >
              Kirim pesan
            </Button>
            <Button onClick={onClose}>Tutup Profil</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
};
