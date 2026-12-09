import React, { useState } from 'react';
import { AttemptEntity, getAttemptVisibility, QuizEntity, StudentEntity } from '../../store/db';
import { Avatar } from '../Branding';
import { Badge, Card } from '../ui';
import { AiBadge, AiTransparencySheet } from '../ai/AiTransparencySheet';

interface QuizReviewHeroProps {
  quiz: QuizEntity;
  attempt: AttemptEntity;
  student?: StudentEntity;
  userRole?: 'guru' | 'siswa';
}

const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins} mnt ${secs} dtk`;
};

export const QuizReviewHero: React.FC<QuizReviewHeroProps> = ({
  quiz,
  attempt,
  student,
  userRole = 'siswa',
}) => {
  const [showTransparency, setShowTransparency] = useState(false);

  const visibility =
    userRole === 'guru'
      ? { canSeeScore: true, canSeeReview: true }
      : getAttemptVisibility(attempt, quiz);

  if (!visibility.canSeeScore) {
    return (
      <Card tone="soft" padding="lg" className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="warning">Menunggu Penilaian Guru</Badge>
              <span className="text-ink-muted font-medium">
                {quiz.hskLevel} · {quiz.title}
              </span>
            </div>

            <h2 className="text-[20px] sm:text-[22px] font-semibold text-ink">
              Jawaban Kamu Sudah Diterima
            </h2>

            <p className="text-sm text-ink-muted leading-relaxed">
              Nilai akhir dan pembahasan akan tersedia setelah guru selesai memeriksa dan merilis hasil evaluasi ini.
            </p>
          </div>

          <Card padding="md" className="shrink-0 space-y-1.5 text-xs min-w-[200px]">
            <p className="text-ink-muted flex justify-between gap-4">
              <span>Status:</span>
              <span className="font-medium text-warning">Menunggu rilis nilai</span>
            </p>
            <p className="text-ink-muted flex justify-between gap-4">
              <span>Waktu Pengerjaan:</span>
              <span className="font-medium text-ink">{formatTime(attempt.timeSpentSec || 0)}</span>
            </p>
            <p className="text-ink-muted flex justify-between gap-4">
              <span>Target Lulus:</span>
              <span className="font-medium text-ink tabular-nums">{quiz.passingGrade}%</span>
            </p>
          </Card>
        </div>
      </Card>
    );
  }

  const isPassed = attempt.percentage >= quiz.passingGrade;
  const isAllCorrect = attempt.percentage === 100;

  return (
    <Card tone="soft" padding="lg" className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2 max-w-xl">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge tone={isAllCorrect ? 'success' : 'primary'}>
              {isAllCorrect ? 'Semua Jawaban Benar' : 'Hasil Evaluasi'}
            </Badge>
            <span className="text-ink-muted font-medium">
              {quiz.hskLevel} · {quiz.title}
            </span>
            {quiz.aiAssisted && (
              <AiBadge
                label="Dibantu AI, dicek guru"
                variant="subtle"
                onClick={() => setShowTransparency(true)}
              />
            )}
          </div>

          <h2 className="text-[20px] sm:text-[22px] font-semibold text-ink">
            {isAllCorrect
              ? 'Selamat! Semua Jawaban Kamu Benar'
              : isPassed
              ? 'Selamat, Kamu Lulus Evaluasi'
              : 'Perlu Pendalaman Materi'}
          </h2>

          <p className="text-sm text-ink-muted leading-relaxed">
            {isAllCorrect
              ? attempt.feedback
                ? `Semua jawaban benar (100%). ${attempt.feedback}`
                : 'Semua jawaban benar (100%). Penguasaan tata bahasa dan kosakata kamu sangat baik.'
              : attempt.feedback ||
                (visibility.canSeeReview
                  ? attempt.percentage >= 80
                    ? 'Penguasaan tata bahasa dan kosakata sudah sangat baik. Pertahankan ketelitian.'
                    : 'Pelajari pembahasan detail di bawah untuk memperkuat pemahaman.'
                  : 'Skor evaluasi Anda telah tercatat oleh sistem dan pengajar.')}
          </p>

          {(attempt.manualAdjustment ||
            (attempt.questionOverrides && Object.keys(attempt.questionOverrides).length > 0)) && (
            <div className="p-2.5 rounded-lg bg-surface border border-primary-border text-xs text-ink space-y-0.5">
              <p className="font-medium text-primary">
                Nilai disesuaikan oleh pengajar
                {attempt.originalPercentage !== undefined &&
                attempt.originalPercentage !== attempt.percentage
                  ? ` (dari ${attempt.originalPercentage}% menjadi ${attempt.percentage}%)`
                  : ''}
              </p>
              {attempt.manualAdjustment?.reason && (
                <p className="text-ink-muted">Alasan: {attempt.manualAdjustment.reason}</p>
              )}
            </div>
          )}

          {student && (
            <div className="flex items-center gap-2 pt-1 text-xs text-ink flex-wrap">
              <Avatar name={student.name} size="xs" />
              <span className="font-medium">
                {student.name} ({student.hanzi})
              </span>
              <span className="text-ink-muted">· NIM {student.nim}</span>
            </div>
          )}
        </div>

        <Card padding="md" className="flex flex-col sm:flex-row sm:items-center gap-4 shrink-0">
          <div className="flex sm:block items-baseline justify-between gap-3 sm:text-center">
            <div>
              <p className="text-xs text-ink-muted">Skor Perolehan</p>
              <p className="text-3xl sm:text-4xl font-semibold text-primary-dark tabular-nums">
                {attempt.score}
              </p>
            </div>
            <p className={`text-xs font-medium ${isPassed ? 'text-success' : 'text-primary'}`}>
              Nilai Akhir: {attempt.percentage}%
            </p>
          </div>
          <div className="hidden sm:block w-px h-14 bg-line" />
          <div className="pt-2.5 sm:pt-0 border-t sm:border-t-0 border-line space-y-1 text-xs">
            <p className="text-ink-muted flex justify-between sm:block gap-4">
              <span>Target Lulus:</span>{' '}
              <span className="font-medium text-ink tabular-nums">{quiz.passingGrade}%</span>
            </p>
            <p className="text-ink-muted flex justify-between sm:block gap-4">
              <span>Waktu:</span>{' '}
              <span className="font-medium text-ink">{formatTime(attempt.timeSpentSec || 600)}</span>
            </p>
            <p className="text-ink-muted flex justify-between sm:block gap-4">
              <span>Status:</span>{' '}
              <span className={`font-medium ${isPassed ? 'text-success' : 'text-primary'}`}>
                {attempt.status === 'dinilai'
                  ? 'Sudah Dinilai'
                  : attempt.status === 'dikirim'
                  ? 'Terkirim'
                  : attempt.status}
              </span>
            </p>
          </div>
        </Card>
      </div>

      {visibility.canSeeReview ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-primary-border">
          <div className="p-3 bg-surface rounded-xl border border-line flex items-center justify-between">
            <div>
              <p className="text-xs text-ink-muted">Menyimak (听力)</p>
              <p className="text-sm font-semibold text-ink tabular-nums mt-0.5">
                {attempt.sectionStats?.mendengar?.correct ?? 0} /{' '}
                {attempt.sectionStats?.mendengar?.total ?? 0} Benar
              </p>
            </div>
            <span className="material-symbols-outlined text-[20px] text-primary">headphones</span>
          </div>

          <div className="p-3 bg-surface rounded-xl border border-line flex items-center justify-between">
            <div>
              <p className="text-xs text-ink-muted">Membaca (阅读)</p>
              <p className="text-sm font-semibold text-ink tabular-nums mt-0.5">
                {attempt.sectionStats?.membaca?.correct ?? 0} /{' '}
                {attempt.sectionStats?.membaca?.total ?? 0} Benar
              </p>
            </div>
            <span className="material-symbols-outlined text-[20px] text-primary">menu_book</span>
          </div>

          <div className="p-3 bg-surface rounded-xl border border-line flex items-center justify-between">
            <div>
              <p className="text-xs text-ink-muted">Menulis (书写)</p>
              <p className="text-sm font-semibold text-ink tabular-nums mt-0.5">
                {attempt.sectionStats?.menulis?.correct ?? 0} /{' '}
                {attempt.sectionStats?.menulis?.total ?? 0} Benar
              </p>
            </div>
            <span className="material-symbols-outlined text-[20px] text-primary">edit_note</span>
          </div>
        </div>
      ) : (
        <div className="pt-3 border-t border-primary-border text-xs text-ink-muted">
          Rincian pembahasan dan kunci jawaban tidak ditampilkan sesuai pengaturan pengajar untuk kuis ini.
        </div>
      )}

      <AiTransparencySheet
        isOpen={showTransparency}
        onClose={() => setShowTransparency(false)}
        viewerRole={userRole}
      />
    </Card>
  );
};
