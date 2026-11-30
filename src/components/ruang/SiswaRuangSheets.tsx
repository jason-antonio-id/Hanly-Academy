import React from 'react';
import {
  AgendaEntity,
  AttendanceRecord,
  AttemptEntity,
  QuizEntity,
  StudentEntity,
  TeacherNoteEntity,
} from '../../store/db';
import { Avatar } from '../Branding';
import { BottomSheet } from '../mobile/BottomSheet';
import { formatDateID } from '../../lib/date';
import { ClassForumPanel } from './ClassForumPanel';

export type MobileSheetType =
  | 'none'
  | 'forum'
  | 'attendance'
  | 'assessment'
  | 'more'
  | 'people'
  | 'gradebook';

interface SiswaRuangSheetsProps {
  activeSheet: MobileSheetType;
  onClose: () => void;
  onOpenSheet: (sheet: MobileSheetType) => void;
  currentAgenda: AgendaEntity;
  currentStudent: StudentEntity | undefined;
  classmates: StudentEntity[];
  myTeacherNotes: TeacherNoteEntity[];
  attStats: { hadir: number; izin: number; alpa: number; percentage: number; total?: number; totalMarked?: number };
  minThreshold: number;
  myAttendanceRecords: AttendanceRecord[];
  myAttemptsForClass: Array<{ quiz: QuizEntity; attempt?: AttemptEntity }>;
  myMaterialsCount: number;
  gradebookAvg: number | null;
  teacherName?: string;
  onNavigate: (path: string) => void;
}

export const SiswaRuangSheets: React.FC<SiswaRuangSheetsProps> = ({
  activeSheet,
  onClose,
  onOpenSheet,
  currentAgenda,
  currentStudent,
  classmates,
  myTeacherNotes,
  attStats,
  minThreshold,
  myAttendanceRecords,
  myAttemptsForClass,
  myMaterialsCount,
  gradebookAvg,
  teacherName = 'Pengajar',
  onNavigate,
}) => {
  return (
    <>
      <BottomSheet
        isOpen={activeSheet === 'forum'}
        onClose={onClose}
        title="Forum & Catatan Pengajar"
      >
        <div className="space-y-3">
          {currentAgenda.notes && (
            <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border space-y-1">
              <p className="text-xs font-semibold text-primary">Arahan Sesi Laoshi</p>
              <p className="text-xs text-ink leading-relaxed">{currentAgenda.notes}</p>
            </div>
          )}

          {myTeacherNotes.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink">Catatan Evaluasi Untuk Anda</p>
              {myTeacherNotes.map((n) => (
                <div key={n.id} className="p-3 rounded-xl bg-canvas border border-line space-y-1">
                  <span className="text-xs font-medium text-primary">
                    {n.category} · {n.createdAt}
                  </span>
                  <p className="text-xs text-ink leading-relaxed">&ldquo;{n.body}&rdquo;</p>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-line space-y-2">
            <p className="text-xs font-semibold text-ink">Forum Diskusi Kelas</p>
            <ClassForumPanel
              classId={currentAgenda.classIds[0] || ''}
              agendaId={currentAgenda.id}
              viewerId={currentStudent?.id || ''}
              viewerName={currentStudent?.name || 'Siswa'}
              viewerRole="siswa"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('/siswa/chat');
            }}
            className="w-full min-h-[44px] py-2.5 rounded-lg bg-primary text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer tap-press"
          >
            <span className="material-symbols-outlined text-[18px]">chat</span>
            <span>Diskusi di Chat Laoshi</span>
          </button>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'attendance'}
        onClose={onClose}
        title="Presensi Kelas Saya"
      >
        <div className="space-y-3.5">
          <div className="p-4 rounded-xl bg-canvas border border-line flex items-center justify-between">
            <div>
              <p className="text-xs text-ink-muted font-medium">Persentase Kehadiran</p>
              <p className="text-[22px] font-semibold text-ink tabular-nums mt-0.5">{attStats.percentage}%</p>
              <p className="text-xs text-ink-muted mt-0.5">
                Minimal syarat sertifikasi: {minThreshold}%
              </p>
            </div>
            <div className="text-right text-xs space-y-0.5 tabular-nums">
              <p className="font-semibold text-success">{attStats.hadir} Hadir</p>
              <p className="font-semibold text-primary">{attStats.izin} Izin</p>
              <p className="font-medium text-ink-muted">{attStats.alpa} Alpa</p>
            </div>
          </div>

          {myAttendanceRecords.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-4">
              Belum ada riwayat presensi tercatat untuk kelas ini. Masuk sesi kelas untuk mencatat kehadiran.
            </p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line overflow-hidden">
              {myAttendanceRecords.map((rec) => (
                <div key={rec.id} className="px-3.5 py-2.5 min-h-[48px] flex items-center justify-between text-xs bg-surface">
                  <span className="font-medium text-ink">{formatDateID(rec.date)}</span>
                  <span
                    className={`font-semibold text-xs capitalize ${
                      rec.status === 'hadir'
                        ? 'text-success'
                        : rec.status === 'izin'
                        ? 'text-primary'
                        : 'text-ink-muted'
                    }`}
                  >
                    {rec.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'assessment'}
        onClose={onClose}
        title="Asesmen & Kuis Kelas"
      >
        <div className="space-y-2.5">
          {myAttemptsForClass.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-4">
              Belum ada asesmen atau kuis aktif pada kelas ini.
            </p>
          ) : (
            myAttemptsForClass.map(({ quiz, attempt }) => (
              <div
                key={quiz.id}
                className="p-3.5 rounded-xl bg-canvas border border-line flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{quiz.title}</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {quiz.hskLevel} · {quiz.questions.length} Soal · KKM {quiz.passingGrade}%
                  </p>
                </div>
                {attempt ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('/siswa/latihan');
                    }}
                    className="min-h-[44px] px-3 rounded-lg bg-surface border border-line text-xs font-semibold text-primary shrink-0 cursor-pointer tabular-nums"
                  >
                    {attempt.percentage}%
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate(`/siswa/ujian/${quiz.id}`);
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg bg-primary text-white text-xs font-medium shrink-0 cursor-pointer"
                  >
                    Kerjakan
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'more'}
        onClose={onClose}
        title="Menu Kelas Lainnya"
      >
        <div className="divide-y divide-line rounded-xl border border-line overflow-hidden bg-surface">
          <button
            type="button"
            onClick={() => onOpenSheet('people')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-left hover:bg-canvas cursor-pointer tap-press"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">groups</span>
              </span>
              <div>
                <p className="text-sm font-medium text-ink">People</p>
                <p className="text-xs text-ink-muted">Pengajar &amp; {classmates.length} teman sekelas</p>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-ink-subtle">chevron_right</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSheet('gradebook')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-left hover:bg-canvas cursor-pointer tap-press"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">grading</span>
              </span>
              <div>
                <p className="text-sm font-medium text-ink">Gradebook</p>
                <p className="text-xs text-ink-muted">
                  {gradebookAvg !== null ? `Rata-rata nilai ${gradebookAvg}%` : 'Rekap nilai kuis & evaluasi'}
                </p>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-ink-subtle">chevron_right</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('/siswa/materi');
            }}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-left hover:bg-canvas cursor-pointer tap-press"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">menu_book</span>
              </span>
              <div>
                <p className="text-sm font-medium text-ink">Pustaka Materi</p>
                <p className="text-xs text-ink-muted">{myMaterialsCount} modul pembelajaran</p>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-ink-subtle">chevron_right</span>
          </button>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'people'}
        onClose={onClose}
        title="People · Pengajar & Peserta"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-muted">Pengajar</p>
            <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={teacherName} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink truncate">{teacherName}</p>
                  <p className="text-xs text-primary font-medium">Pengajar Mandarin</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate('/siswa/chat');
                }}
                className="min-h-[44px] px-3.5 rounded-lg bg-surface border border-primary-border text-xs font-medium text-primary shrink-0 cursor-pointer"
              >
                Chat
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-muted">
              Mahasiswa Terdaftar ({classmates.length})
            </p>
            <div className="divide-y divide-line rounded-xl border border-line overflow-hidden bg-surface">
              {classmates.map((st) => (
                <div key={st.id} className="px-3.5 py-2.5 min-h-[48px] flex items-center gap-3">
                  <Avatar name={st.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink truncate">
                      {st.name} {currentStudent?.id === st.id ? '(Anda)' : ''}
                    </p>
                    <p className="text-xs text-ink-muted truncate">
                      {st.univ || 'Umum'}
                      {st.hskLevel ? ` · ${st.hskLevel}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'gradebook'}
        onClose={onClose}
        title="Gradebook · Nilai Saya"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-canvas border border-line">
              <p className="text-xs font-medium text-ink-muted">Rata-rata Nilai</p>
              <p className="text-[22px] font-semibold text-primary tabular-nums mt-0.5">
                {gradebookAvg !== null ? `${gradebookAvg}%` : '-'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-canvas border border-line">
              <p className="text-xs font-medium text-ink-muted">Kehadiran Kelas</p>
              <p className="text-[22px] font-semibold text-success tabular-nums mt-0.5">{attStats.percentage}%</p>
            </div>
          </div>

          {myAttemptsForClass.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-4">
              Belum ada komponen penilaian untuk kelas ini.
            </p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line overflow-hidden bg-surface">
              {myAttemptsForClass.map(({ quiz, attempt }) => {
                const passed = attempt ? attempt.percentage >= quiz.passingGrade : false;
                return (
                  <div key={quiz.id} className="px-3.5 py-3 min-h-[52px] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{quiz.title}</p>
                      <p className="text-xs text-ink-muted mt-0.5">
                        KKM {quiz.passingGrade}% ·{' '}
                        {attempt
                          ? attempt.status === 'dinilai'
                            ? 'Sudah Dinilai'
                            : 'Menunggu Review'
                          : 'Belum Dikerjakan'}
                      </p>
                    </div>
                    {attempt ? (
                      <span
                        className={`text-sm font-semibold tabular-nums shrink-0 ${
                          passed ? 'text-success' : 'text-primary'
                        }`}
                      >
                        {attempt.percentage}%
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate(`/siswa/ujian/${quiz.id}`);
                        }}
                        className="min-h-[44px] px-3 rounded-lg bg-primary-soft text-primary text-xs font-medium shrink-0 cursor-pointer"
                      >
                        Mulai
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BottomSheet>
    </>
  );
};
