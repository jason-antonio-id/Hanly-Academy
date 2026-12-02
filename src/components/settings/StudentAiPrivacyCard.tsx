import React, { useState } from 'react';
import { Badge, Button, Card } from '../ui';
import { ConfirmModal } from '../ConfirmModal';
import { useDb } from '../../store/db';
import {
  deleteMyAiData,
  getClassAiConsent,
  getStudentAiAcceptance,
  getStudentDailyUsage,
  revokeStudentAiAcceptance,
  STUDENT_DAILY_LIMITS,
} from '../../store/aiConsentStore';
import { showToast } from '../../utils/toast';

interface StudentAiPrivacyCardProps {
  studentId: string;
}

export const StudentAiPrivacyCard: React.FC<StudentAiPrivacyCardProps> = ({ studentId }) => {
  const { db } = useDb();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const enrolledClasses = db.classes.filter((c) => c.studentIds.includes(studentId));
  const usage = getStudentDailyUsage(studentId);
  const speakingCount = (db.speakingRecords || []).filter((r) => r.studentId === studentId).length;
  const tutorShareCount = (db.tutorShares || []).filter((t) => t.studentId === studentId).length;
  const sessionCount = (db.tutorSessions || []).filter((s) => s.ownerId === studentId).length;

  const handleDeleteAll = async () => {
    setBusy(true);
    try {
      const res = await deleteMyAiData(studentId);
      showToast(`Data AI dihapus (${res.deletedMediaCount} rekaman audio & ${res.deletedRunsCount} log).`);
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card padding="md" className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-ink">Privasi &amp; Persetujuan Fitur AI</h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Anda memegang kendali penuh atas data latihan ucapan dan riwayat tanya jawab Xiao Bao.
          </p>
        </div>

        <div className="p-3 rounded-xl bg-canvas border border-line grid grid-cols-3 gap-2 text-center text-xs">
          <div>
            <p className="text-ink-subtle">Speaking Coach</p>
            <p className="font-semibold text-ink mt-0.5 tabular-nums">
              {usage.speakingCoach}/{STUDENT_DAILY_LIMITS.speakingCoach}
            </p>
          </div>
          <div>
            <p className="text-ink-subtle">Tutor Xiao Bao</p>
            <p className="font-semibold text-ink mt-0.5 tabular-nums">
              {usage.tutor}/{STUDENT_DAILY_LIMITS.tutor}
            </p>
          </div>
          <div>
            <p className="text-ink-subtle">Foto Kata</p>
            <p className="font-semibold text-ink mt-0.5 tabular-nums">
              {usage.fotoKata ?? 0}/{STUDENT_DAILY_LIMITS.fotoKata}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-ink">Status Izin per Kelas</p>
          {enrolledClasses.length === 0 ? (
            (() => {
              const globalAccepted = getStudentAiAcceptance(studentId, 'global');
              return (
                <div className="p-3 rounded-xl bg-surface border border-line flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-ink">Belajar Mandiri (Umum)</p>
                    <p className="text-xs text-ink-muted">
                      Layanan AI Gemini aktif · {globalAccepted ? 'Anda menyetujui' : 'Belum disetujui'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={globalAccepted ? 'success' : 'neutral'}>
                      {globalAccepted ? 'Aktif' : 'Menunggu persetujuan'}
                    </Badge>
                    {globalAccepted && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          revokeStudentAiAcceptance(studentId, 'global');
                          showToast('Persetujuan AI mandiri dicabut.');
                        }}
                      >
                        Cabut
                      </Button>
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            enrolledClasses.map((cls) => {
              const clsConsent = getClassAiConsent(cls.id);
              const accepted = getStudentAiAcceptance(studentId, cls.id);
              return (
                <div
                  key={cls.id}
                  className="p-3 rounded-xl bg-surface border border-line flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-medium text-ink">{cls.code} — {cls.name}</p>
                    <p className="text-xs text-ink-muted">
                      {clsConsent.enabled ? 'Diizinkan oleh pengajar' : 'Dinonaktifkan pengajar'} ·{' '}
                      {accepted ? 'Anda menyetujui' : 'Belum disetujui'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={clsConsent.enabled && accepted ? 'success' : 'neutral'}>
                      {clsConsent.enabled && accepted ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                    {accepted && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          revokeStudentAiAcceptance(studentId, cls.id);
                          showToast(`Persetujuan AI untuk ${cls.code} dicabut.`);
                        }}
                      >
                        Cabut
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      <Card padding="md" className="space-y-3 border-danger-border bg-danger-soft/30">
        <div className="flex items-start gap-2.5">
          <span className="material-symbols-outlined text-[20px] text-danger shrink-0">delete_sweep</span>
          <div>
            <h4 className="text-sm font-semibold text-ink">Hapus Data AI Saya</h4>
            <p className="text-xs text-ink-muted leading-relaxed mt-0.5">
              Menghapus seluruh ringkasan latihan ucapan ({speakingCount}), rekaman audio yang tersimpan, sesi chat Xiao Bao ({sessionCount}), pertanyaan yang dibagikan ({tutorShareCount}), serta menarik seluruh persetujuan pribadi. Nilai kuis dan materi kelas Anda tidak akan terhapus.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <Button variant="secondary" icon="delete" disabled={busy} onClick={() => setConfirmDelete(true)}>
            Hapus data AI saya
          </Button>
        </div>
      </Card>

      <ConfirmModal
        isOpen={confirmDelete}
        title="Hapus Seluruh Data AI Saya"
        message="Semua ringkasan latihan ucapan, rekaman audio opsional, dan riwayat Tutor Xiao Bao Anda akan dihapus permanen. Lanjutkan?"
        confirmLabel="Ya, Hapus Data AI"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDeleteAll}
      />
    </div>
  );
};
