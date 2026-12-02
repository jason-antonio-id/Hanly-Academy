import React, { useState, useEffect } from 'react';
import {
  AgendaEntity,
  AttendanceRecord,
  AttemptEntity,
  QuizEntity,
  StudentEntity,
} from '../../store/db';
import { Avatar } from '../Branding';
import { BottomSheet } from '../mobile/BottomSheet';
import { formatDateID, getWeekdayNameID, getWeeklySampleDates } from '../../lib/date';
import { Badge, Button, FormField, Input } from '../ui';

export type GuruSheetType =
  | 'none'
  | 'gradebook'
  | 'attendance'
  | 'people'
  | 'more'
  | 'assessment'
  | 'cancel';

interface GuruRuangSheetsProps {
  activeSheet: GuruSheetType;
  onClose: () => void;
  onOpenSheet: (sheet: GuruSheetType) => void;
  currentAgenda: AgendaEntity;
  resolvedClass?: import('../../store/db').ClassEntity | null;
  sessionDate: string;
  classmates: StudentEntity[];
  classQuizzes: QuizEntity[];
  attempts: AttemptEntity[];
  attendanceRecords: AttendanceRecord[];
  teacherName: string;
  onToggleAttendance: (studentId: string) => void;
  onMarkAllPresent: () => void;
  onCancelSession: (reason: string, choice: 'occurrence' | 'weekday' | 'series') => void;
  onNavigate: (path: string) => void;
}

export const GuruRuangSheets: React.FC<GuruRuangSheetsProps> = ({
  activeSheet,
  onClose,
  onOpenSheet,
  currentAgenda,
  resolvedClass,
  sessionDate,
  classmates,
  classQuizzes,
  attempts,
  attendanceRecords,
  teacherName,
  onToggleAttendance,
  onMarkAllPresent,
  onCancelSession,
  onNavigate,
}) => {
  const [cancelReason, setCancelReason] = useState('');
  const [cancelChoice, setCancelChoice] = useState<'occurrence' | 'weekday' | 'series'>('occurrence');

  const isRecurring = Boolean(
    currentAgenda.recurrence?.frequency === 'weekly' ||
      currentAgenda.recurrence?.frequency === 'daily' ||
      currentAgenda.recurrenceSeriesId ||
      currentAgenda.id.startsWith('rec-') ||
      currentAgenda.id.startsWith('recag-') ||
      currentAgenda.id.startsWith('live-') ||
      (resolvedClass?.recurrence?.days?.length || 0) > 0
  );
  const effectiveDate = sessionDate || currentAgenda.date;
  const shortDate = formatDateID(effectiveDate, { withDayName: false, shortMonth: true });
  const weekdayName = getWeekdayNameID(effectiveDate);
  const sampleDates = getWeeklySampleDates(effectiveDate, 4).join(', ');

  useEffect(() => {
    if (activeSheet === 'cancel') {
      setCancelReason(currentAgenda.cancelReason || '');
      setCancelChoice('occurrence');
    }
  }, [activeSheet, currentAgenda.cancelReason]);

  const presentIds = new Set(
    attendanceRecords
      .filter((r) => r.date === sessionDate && r.status === 'hadir')
      .map((r) => r.studentId)
  );

  const quizIds = new Set(classQuizzes.map((q) => q.id));
  const classAttempts = attempts.filter(
    (a) => quizIds.has(a.quizId) && a.status === 'dinilai'
  );
  const classAvg =
    classAttempts.length > 0
      ? Math.round(classAttempts.reduce((acc, a) => acc + a.percentage, 0) / classAttempts.length)
      : null;

  return (
    <>
      <BottomSheet
        isOpen={activeSheet === 'gradebook'}
        onClose={onClose}
        title="Gradebook · Rekap Nilai Kelas"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-canvas border border-line">
              <p className="text-xs font-medium text-ink-muted">Rata-rata Kelas</p>
              <p className="text-[22px] font-semibold text-primary tabular-nums mt-0.5">
                {classAvg !== null ? `${classAvg}%` : '-'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-canvas border border-line">
              <p className="text-xs font-medium text-ink-muted">Total Kuis</p>
              <p className="text-[22px] font-semibold text-ink tabular-nums mt-0.5">
                {classQuizzes.length}
              </p>
            </div>
          </div>

          <div className="divide-y divide-line rounded-xl border border-line overflow-hidden bg-surface">
            {classmates.length === 0 ? (
              <p className="text-xs text-ink-muted text-center py-4">Belum ada siswa terdaftar.</p>
            ) : (
              classmates.map((st) => {
                const stAttempts = classAttempts.filter((a) => a.studentId === st.id);
                const stAvg =
                  stAttempts.length > 0
                    ? Math.round(
                        stAttempts.reduce((acc, a) => acc + a.percentage, 0) / stAttempts.length
                      )
                    : null;
                return (
                  <div key={st.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={st.name} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink truncate">{st.name}</p>
                        <p className="text-xs text-ink-muted">
                          {stAttempts.length} tugas/kuis dinilai
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-primary tabular-nums shrink-0">
                      {stAvg !== null ? `${stAvg}%` : '-'}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <Button
            fullWidth
            icon="grading"
            onClick={() => {
              onClose();
              onNavigate('/guru/penilaian');
            }}
          >
            Buka Buku Nilai Lengkap
          </Button>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'attendance'}
        onClose={onClose}
        title="Presensi Sesi Siswa"
      >
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-canvas border border-line">
            <span className="text-xs text-ink-muted">
              Hadir: <strong className="text-primary tabular-nums">{presentIds.size}</strong> / {classmates.length} siswa
            </span>
            <Button size="sm" variant="secondary" onClick={onMarkAllPresent}>
              Tandai Semua Hadir
            </Button>
          </div>

          <div className="divide-y divide-line rounded-xl border border-line overflow-hidden bg-surface">
            {classmates.map((st) => {
              const isPresent = presentIds.has(st.id);
              return (
                <div key={st.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={st.name} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{st.name}</p>
                      <p className="text-xs text-ink-muted truncate">{st.univ || 'Siswa Terdaftar'}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onToggleAttendance(st.id)}
                    className="cursor-pointer tap-press shrink-0"
                  >
                    <Badge tone={isPresent ? 'success' : 'danger'} dot>
                      {isPresent ? 'Hadir' : 'Belum'}
                    </Badge>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'people'}
        onClose={onClose}
        title="People · Pengajar & Peserta"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border flex items-center gap-3">
            <Avatar name={teacherName} size="md" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink truncate">{teacherName}</p>
              <p className="text-xs text-primary font-medium">Pengajar Kelas</p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-muted">
              Peserta Kelas ({classmates.length})
            </p>
            <div className="divide-y divide-line rounded-xl border border-line overflow-hidden bg-surface">
              {classmates.map((st) => (
                <div key={st.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={st.name} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{st.name}</p>
                      <p className="text-xs text-ink-muted truncate">
                        {st.univ || 'Umum'}
                        {st.hskLevel ? ` · ${st.hskLevel}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('/guru/chat');
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-canvas border border-line text-xs font-medium text-primary cursor-pointer"
                  >
                    Chat
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'assessment'}
        onClose={onClose}
        title="Asesmen & Kuis Kelas"
      >
        <div className="space-y-3">
          {classQuizzes.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-4">
              Belum ada kuis atau asesmen aktif pada kelas ini.
            </p>
          ) : (
            classQuizzes.map((qz) => (
              <div
                key={qz.id}
                className="p-3.5 rounded-xl bg-canvas border border-line flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{qz.title}</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {qz.hskLevel} · {qz.questions.length} Soal · KKM {qz.passingGrade}%
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onClose();
                    onNavigate('/guru/penilaian');
                  }}
                >
                  Nilai
                </Button>
              </div>
            ))
          )}
          <Button
            fullWidth
            icon="add"
            onClick={() => {
              onClose();
              onNavigate('/guru/kuis/baru');
            }}
          >
            Buat Kuis Baru
          </Button>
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
            onClick={() => onOpenSheet('assessment')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-left hover:bg-canvas cursor-pointer tap-press"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">assignment</span>
              </span>
              <div>
                <p className="text-sm font-medium text-ink">Asesmen &amp; Kuis</p>
                <p className="text-xs text-ink-muted">{classQuizzes.length} kuis &amp; asesmen</p>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-ink-subtle">chevron_right</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate(`/guru/live?classId=${currentAgenda.classIds[0] || ''}`);
            }}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-left hover:bg-canvas cursor-pointer tap-press"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]">live_tv</span>
              </span>
              <div>
                <p className="text-sm font-medium text-ink">Buat Kuis Live</p>
                <p className="text-xs text-ink-muted">Mulai sesi kuis interaktif langsung</p>
              </div>
            </div>
            <span className="material-symbols-outlined text-[18px] text-ink-subtle">chevron_right</span>
          </button>

          {!currentAgenda.cancelled && (
            <button
              type="button"
              onClick={() => onOpenSheet('cancel')}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between text-left hover:bg-danger-soft cursor-pointer tap-press"
            >
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-lg bg-danger-soft text-danger flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">cancel</span>
                </span>
                <div>
                  <p className="text-sm font-medium text-danger">Batalkan Sesi Ini</p>
                  <p className="text-xs text-ink-muted">Beritahu siswa tentang pembatalan sesi</p>
                </div>
              </div>
              <span className="material-symbols-outlined text-[18px] text-danger">chevron_right</span>
            </button>
          )}
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activeSheet === 'cancel'}
        onClose={onClose}
        title="Batalkan Sesi Pertemuan?"
      >
        <div className="space-y-4">
          {isRecurring && (
            <FormField label="Pilih Opsi Pembatalan Jadwal">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setCancelChoice('occurrence')}
                  aria-pressed={cancelChoice === 'occurrence'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    cancelChoice === 'occurrence'
                      ? 'bg-primary-soft border-primary text-ink'
                      : 'bg-surface border-line text-ink-muted hover:bg-canvas'
                  }`}
                >
                  <p className="text-xs font-semibold text-ink">Khusus {shortDate} saja</p>
                  <p className="text-[11px] text-ink-muted mt-1">
                    Hanya membatalkan sesi tanggal ini. Jadwal hari {weekdayName} minggu berikutnya tetap aktif.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setCancelChoice('weekday')}
                  aria-pressed={cancelChoice === 'weekday'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    cancelChoice === 'weekday'
                      ? 'bg-danger-soft border-danger text-ink'
                      : 'bg-surface border-line text-ink-muted hover:bg-canvas'
                  }`}
                >
                  <p className="text-xs font-semibold text-ink">Setiap hari {weekdayName}</p>
                  <p className="text-[11px] text-ink-muted mt-1">
                    Batalkan tiap {weekdayName} ({sampleDates}, dst.) mulai {shortDate}.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setCancelChoice('series')}
                  aria-pressed={cancelChoice === 'series'}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    cancelChoice === 'series'
                      ? 'bg-danger-soft border-danger text-ink'
                      : 'bg-surface border-line text-ink-muted hover:bg-canvas'
                  }`}
                >
                  <p className="text-xs font-semibold text-ink">Semua jadwal berulang</p>
                  <p className="text-[11px] text-ink-muted mt-1">
                    Batalkan seluruh rangkaian jadwal kelas/agenda ini secara penuh.
                  </p>
                </button>
              </div>
            </FormField>
          )}

          <p className="text-xs text-ink-muted">
            {isRecurring && cancelChoice === 'weekday'
              ? `Semua jadwal setiap hari ${weekdayName} (${sampleDates}, dst.) mulai ${shortDate} akan dibatalkan dan siswa akan menerima notifikasi.`
              : isRecurring && cancelChoice === 'series'
              ? 'Seluruh rangkaian jadwal berulang akan dibatalkan dan semua siswa menerima notifikasi.'
              : `Sesi khusus tanggal ${shortDate} (${currentAgenda.title}) akan dibatalkan dan seluruh siswa akan menerima notifikasi.`}
          </p>
          <FormField label="Catatan / Alasan Pembatalan untuk Siswa">
            <Input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Contoh: Pengajar berhalangan hadir, diganti ke pekan depan"
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="secondary" onClick={onClose}>
              Tutup
            </Button>
            <Button
              variant="danger"
              icon="cancel"
              onClick={() => {
                onCancelSession(cancelReason, cancelChoice);
                onClose();
              }}
            >
              {isRecurring && cancelChoice === 'weekday'
                ? `Batalkan Tiap Hari ${weekdayName}`
                : isRecurring && cancelChoice === 'series'
                ? 'Batalkan Semua Jadwal'
                : `Batalkan ${shortDate} Saja`}
            </Button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
};
