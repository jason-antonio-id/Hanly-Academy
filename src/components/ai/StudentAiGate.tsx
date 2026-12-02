import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../store/db';
import {
  acceptStudentAiNotice,
  buildStudentPseudonym,
  getStudentAiAcceptance,
  getStudentClassesEnabledForFeature,
  getStudentDailyUsage,
  requestClassAiActivation,
  STUDENT_DAILY_LIMITS,
} from '../../store/aiConsentStore';
import { showToast } from '../../utils/toast';
import type { StudentAiFeatureKey } from '../../store/types';

export interface StudentAiContextValue {
  studentId: string;
  classId: string;
  hskLevel: string;
  pseudonymId: string;
  remainingQuota: number;
  dailyLimit: number;
}

interface StudentAiGateProps {
  feature: StudentAiFeatureKey;
  featureTitle: string;
  children: (ctx: StudentAiContextValue) => React.ReactNode;
}

export const StudentAiGate: React.FC<StudentAiGateProps> = ({ feature, featureTitle, children }) => {
  const { user } = useAuth();
  const { db } = useDb();
  const navigate = useNavigate();
  const [refreshTick, setRefreshTick] = useState(0);
  const [requestSent, setRequestSent] = useState(false);

  const student = useMemo(() => {
    if (!user) return undefined;
    return db.students.find(
      (s) => (user.studentId && s.id === user.studentId) || s.email.toLowerCase() === (user.email || '').toLowerCase()
    );
  }, [db.students, user]);

  const studentId = student?.id || user?.studentId || user?.id || '';
  const globalAiDisabled = db.aiSettings?.enabled === false;
  const enrolledClasses = useMemo(
    () => db.classes.filter((c) => c.studentIds.includes(studentId)),
    [db.classes, studentId]
  );
  const enabledClasses = useMemo(
    () => getStudentClassesEnabledForFeature(studentId, feature),
    [studentId, feature, db.classes, db.classAiConsents, db.aiSettings, refreshTick]
  );

  const primaryClass = enabledClasses[0];
  const scopeId = primaryClass?.id || 'global';
  const scopeLabel = primaryClass ? `Kelas ${primaryClass.code}` : 'Belajar Mandiri';
  const acceptance = !globalAiDisabled ? getStudentAiAcceptance(studentId, scopeId) : null;
  const usage = getStudentDailyUsage(studentId);
  const dailyLimit = STUDENT_DAILY_LIMITS[feature];
  const remainingQuota = Math.max(0, dailyLimit - (usage[feature] || 0));

  if (globalAiDisabled) {
    return (
      <Card padding="lg" className="max-w-xl mx-auto text-center space-y-3 my-4">
        <span className="material-symbols-outlined text-[32px] text-ink-subtle">lock</span>
        <h2 className="text-base font-semibold text-ink">Layanan AI sedang dinonaktifkan sementara</h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          {featureTitle} sedang dinonaktifkan sementara oleh pengelola sistem. Anda tetap dapat belajar mandiri lewat Materi, Flashcard, dan Latihan Soal.
        </p>
        <div className="flex justify-center pt-1">
          <Button variant="secondary" onClick={() => navigate('/siswa')}>
            Kembali ke Beranda
          </Button>
        </div>
      </Card>
    );
  }

  if (enrolledClasses.length > 0 && !primaryClass) {
    return (
      <Card padding="lg" className="max-w-xl mx-auto text-center space-y-3 my-4">
        <span className="material-symbols-outlined text-[32px] text-ink-subtle">lock</span>
        <h2 className="text-base font-semibold text-ink">Fitur ini sedang dinonaktifkan oleh Laoshi</h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          {featureTitle} saat ini dinonaktifkan untuk kelas Anda. Anda tetap dapat belajar mandiri lewat Materi, Flashcard, dan Latihan Soal.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <Button variant="secondary" onClick={() => navigate('/siswa')}>
            Kembali ke Beranda
          </Button>
          <Button
            icon={requestSent ? 'check' : 'campaign'}
            disabled={requestSent}
            onClick={() => {
              const res = requestClassAiActivation(
                { id: studentId, name: student?.name || user?.name || 'Siswa' },
                featureTitle
              );
              setRequestSent(true);
              showToast(`Permintaan aktivasi untuk ${res.classCode} telah dikirim ke Laoshi.`);
            }}
          >
            {requestSent ? 'Permintaan terkirim ke Laoshi' : 'Minta Laoshi mengaktifkan'}
          </Button>
        </div>
      </Card>
    );
  }

  if (!acceptance) {
    return (
      <Card padding="md" className="max-w-xl mx-auto space-y-4 my-4">
        <div className="flex items-start gap-3">
          <span className="material-symbols-outlined text-[24px] text-primary shrink-0">verified_user</span>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-ink">Pemberitahuan Privasi {featureTitle}</h2>
            <p className="text-xs text-ink-muted">
              {scopeLabel} mengizinkan penggunaan fitur AI Gemini ini secara sukarela.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-2 text-xs text-ink-muted leading-relaxed">
          <p><strong className="text-ink font-medium">1. Tanpa Data Identitas Asli:</strong> Permintaan Anda dikirim menggunakan ID samaran, tanpa nama lengkap, email, maupun nomor telepon.</p>
          <p><strong className="text-ink font-medium">2. Perkiraan Latihan, Bukan Nilai Resmi:</strong> Umpan balik AI membantu Anda berlatih dan tidak otomatis mengubah nilai rapor.</p>
          <p><strong className="text-ink font-medium">3. Kontrol Penuh:</strong> Audio latihan hanya dianalisis sementara dan foto benda pada Foto Kata tidak disimpan di server. Anda dapat menghapus semua data AI kapan saja melalui Pengaturan.</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={() => navigate('/siswa')}>
            Nanti Saja
          </Button>
          <Button
            icon="check"
            onClick={() => {
              acceptStudentAiNotice(studentId, scopeId);
              setRefreshTick((n) => n + 1);
            }}
          >
            Setuju &amp; Lanjutkan
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3 flex-1 min-h-0 flex flex-col">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface border border-line text-xs">
        <div className="flex flex-wrap items-center gap-2 text-ink-muted">
          <span className="material-symbols-outlined text-[16px] text-primary">verified_user</span>
          <span>{scopeLabel} · ID Samaran Aktif</span>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={remainingQuota > 0 ? 'neutral' : 'warning'}>
            Sisa kuota hari ini: {remainingQuota}/{dailyLimit}
          </Badge>
          <button
            type="button"
            onClick={() => navigate('/siswa/pengaturan')}
            className="text-primary hover:underline font-medium cursor-pointer"
          >
            Privasi AI
          </button>
        </div>
      </div>

      {children({
        studentId,
        classId: primaryClass?.id || '',
        hskLevel: primaryClass?.level || student?.hskLevel || 'HSK 2',
        pseudonymId: buildStudentPseudonym(studentId, scopeId),
        remainingQuota,
        dailyLimit,
      })}
    </div>
  );
};
