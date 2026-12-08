import React, { useMemo, useState } from 'react';
import { useDb, getAttemptVisibility, getStudentAttendanceStats } from '../store/db';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../utils/toast';
import { CertificateDocument } from '../components/CertificateDocument';
import { Button, EmptyState, PageHeader, Sheet } from '../components/ui';
import { StickyActionBar } from '../components/mobile/ActionBars';

export const SiswaSertifikatScreen: React.FC = () => {
  const { user } = useAuth();
  const db = useDb((state) => state);
  const { certificates, classes, students, settings, quizzes, attempts } = db;

  const studentEmail = user?.email || '';
  const currentStudent = students.find(
    (s) =>
      (user?.studentId && s.id === user.studentId) ||
      (studentEmail && s.email.toLowerCase() === studentEmail.toLowerCase())
  );

  const myCertificates = certificates.filter(
    (c) => currentStudent && c.studentId === currentStudent.id
  );
  const activeCert = myCertificates[0];
  const activeClass = activeCert ? classes.find((c) => c.id === activeCert.classId) : classes[0];

  const minAttendance = settings?.minAttendancePercent ?? 75;
  const attdStats = currentStudent ? getStudentAttendanceStats(currentStudent.id, db) : null;
  const attdPct = attdStats?.percentage ?? 0;

  const [showTranscriptModal, setShowTranscriptModal] = useState(false);

  const realBreakdown = useMemo(() => {
    if (!currentStudent || !activeCert) return [];
    const classQuizIds = new Set(
      quizzes.filter((q) => q.classIds.includes(activeCert.classId)).map((q) => q.id)
    );
    const gradedAttempts = attempts.filter((a) => {
      if (a.studentId !== currentStudent.id) return false;
      if (classQuizIds.size > 0 && !classQuizIds.has(a.quizId)) return false;
      const quiz = quizzes.find((q) => q.id === a.quizId);
      return getAttemptVisibility(a, quiz).canSeeScore;
    });
    return gradedAttempts.map((a) => {
      const quiz = quizzes.find((q) => q.id === a.quizId);
      return {
        id: a.id,
        title: quiz?.title || 'Evaluasi Kelas',
        percentage: a.percentage,
      };
    });
  }, [currentStudent, activeCert, quizzes, attempts]);

  const handlePrint = () => {
    window.print();
  };

  const handleCopyLink = () => {
    if (!activeCert) return;
    const url = `${window.location.origin}/verifikasi/${activeCert.serial}`;
    navigator.clipboard.writeText(url);
    showToast('Tautan verifikasi sertifikat berhasil disalin.');
  };

  return (
    <div className="space-y-4 sm:space-y-5 max-w-5xl mx-auto pb-20 lg:pb-8">
      <PageHeader
        title="Sertifikat Penyelesaian Kelas"
        subtitle="Bukti penyelesaian kelas yang diterbitkan oleh pengajar Anda di Hanly Academy."
        actions={
          activeCert && (
            <div className="hidden lg:flex items-center gap-2">
              <Button variant="secondary" icon="link" onClick={handleCopyLink}>
                Salin Tautan
              </Button>
              <Button icon="print" onClick={handlePrint}>
                Unduh / Cetak PDF
              </Button>
            </div>
          )
        }
      />

      {!activeCert || !currentStudent ? (
        <EmptyState
          icon="lock"
          title="Sertifikat Belum Terbit"
          description={`Sertifikat penyelesaian kelas diterbitkan oleh pengajar saat progres kelas selesai, rata-rata nilai memenuhi syarat, dan kehadiran minimal ${minAttendance}% (saat ini: ${attdPct}%).`}
        />
      ) : (
        <CertificateDocument
          student={currentStudent}
          certificate={activeCert}
          classEntity={activeClass}
          hasTranscript={realBreakdown.length > 0}
          onShowTranscript={() => setShowTranscriptModal(true)}
        />
      )}

      {activeCert && currentStudent && (
        <StickyActionBar className="lg:hidden">
          <Button variant="secondary" icon="link" fullWidth onClick={handleCopyLink}>
            Salin Tautan
          </Button>
          <Button icon="print" fullWidth onClick={handlePrint}>
            Cetak PDF
          </Button>
        </StickyActionBar>
      )}

      <Sheet
        isOpen={showTranscriptModal && Boolean(activeCert) && Boolean(currentStudent)}
        onClose={() => setShowTranscriptModal(false)}
        title="Ringkasan Evaluasi Kelas"
        footer={
          <Button variant="secondary" onClick={() => setShowTranscriptModal(false)}>
            Tutup Ringkasan
          </Button>
        }
      >
        {activeCert && currentStudent && (
          <div className="space-y-3 text-sm">
            <div className="p-3 bg-canvas rounded-xl border border-line space-y-1 text-xs">
              <p>
                <span className="text-ink-muted">Nama:</span>{' '}
                <span className="font-medium text-ink">
                  {currentStudent.name}
                  {currentStudent.hanzi ? ` (${currentStudent.hanzi})` : ''}
                </span>
              </p>
              <p>
                <span className="text-ink-muted">Kelas:</span>{' '}
                <span className="font-medium text-ink">{activeClass?.name || '-'}</span>
              </p>
              <p>
                <span className="text-ink-muted">Nomor Seri:</span>{' '}
                <span className="font-mono font-medium text-ink">{activeCert.serial}</span>
              </p>
            </div>

            <div className="divide-y divide-line border border-line rounded-xl overflow-hidden text-xs">
              <div className="p-3 bg-canvas font-medium text-ink flex justify-between">
                <span>Evaluasi / Kuis</span>
                <span>Nilai</span>
              </div>
              {realBreakdown.map((item) => (
                <div key={item.id} className="p-3 bg-surface flex justify-between gap-2">
                  <span className="truncate">{item.title}</span>
                  <span className="font-semibold text-ink tabular-nums shrink-0">{item.percentage}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
};
