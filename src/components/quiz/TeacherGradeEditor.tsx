import React, { useState } from 'react';
import type { QuizEntity } from '../../store/types';
import { Badge, Button, Card, FormField, Input, Textarea } from '../ui';

interface TeacherGradeEditorProps {
  score: number;
  percentage: number;
  maxPoints: number;
  autoScore: number;
  autoPercentage: number;
  autoCorrectCount: number;
  totalQuestions: number;
  overrideCount: number;
  isManuallyModified: boolean;
  adjustmentReason: string;
  feedback: string;
  showAnswersAfter: QuizEntity['showAnswersAfter'];
  releasedAt?: string;
  onChangeScore: (nextScore: number) => void;
  onChangePercentage: (nextPercentage: number) => void;
  onChangeReason: (nextReason: string) => void;
  onChangeFeedback: (nextFeedback: string) => void;
  onResetToAuto: () => void;
  onSubmit: (releaseToStudent: boolean) => void;
}

export const TeacherGradeEditor: React.FC<TeacherGradeEditorProps> = ({
  score,
  percentage,
  maxPoints,
  autoPercentage,
  autoCorrectCount,
  totalQuestions,
  overrideCount,
  isManuallyModified,
  adjustmentReason,
  feedback,
  showAnswersAfter,
  releasedAt,
  onChangeScore,
  onChangePercentage,
  onChangeReason,
  onChangeFeedback,
  onResetToAuto,
  onSubmit,
}) => {
  const [showManualPoints, setShowManualPoints] = useState(false);
  const canRelease = showAnswersAfter !== 'immediately';
  const isWaitingRelease = showAnswersAfter === 'after-grading' && !releasedAt;

  return (
    <>
      <Card padding="lg" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-ink">Penilaian Pengajar</h3>
              {isManuallyModified && <Badge tone="primary">Diedit</Badge>}
              {isWaitingRelease && <Badge tone="warning">Belum dirilis ke siswa</Badge>}
              {showAnswersAfter === 'after-grading' && releasedAt && (
                <Badge tone="success">Sudah dirilis</Badge>
              )}
            </div>
            <p className="text-xs text-ink-muted tabular-nums">
              Nilai sistem: {autoPercentage}% ({autoCorrectCount}/{totalQuestions} soal benar)
              {overrideCount > 0 ? ` · ${overrideCount} soal dikoreksi manual` : ''}
            </p>
          </div>

          {isManuallyModified && (
            <Button size="sm" variant="ghost" icon="restart_alt" onClick={onResetToAuto}>
              Reset ke Nilai Sistem
            </Button>
          )}
        </div>

        <div className="space-y-4">
          <FormField
            label="Nilai Akhir (%)"
            hint={`Setara ${score} / ${maxPoints} poin di Buku Nilai`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-full sm:w-44">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={percentage}
                  onChange={(e) => {
                    const raw = Number(e.target.value);
                    if (!Number.isNaN(raw)) {
                      onChangePercentage(Math.max(0, Math.min(100, Math.round(raw))));
                    }
                  }}
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                icon={showManualPoints ? 'expand_less' : 'tune'}
                onClick={() => setShowManualPoints((prev) => !prev)}
              >
                {showManualPoints ? 'Sembunyikan poin manual' : 'Atur poin manual'}
              </Button>
            </div>
          </FormField>

          {showManualPoints && (
            <FormField label={`Skor Poin Manual (Maks. ${maxPoints})`}>
              <div className="w-full sm:w-44">
                <Input
                  type="number"
                  min={0}
                  max={Math.max(maxPoints * 2, 100)}
                  value={score}
                  onChange={(e) => {
                    const raw = Number(e.target.value);
                    if (!Number.isNaN(raw)) {
                      onChangeScore(Math.max(0, Math.round(raw)));
                    }
                  }}
                />
              </div>
            </FormField>
          )}

          {isManuallyModified && (
            <FormField label="Alasan penyesuaian">
              <Input
                type="text"
                value={adjustmentReason}
                onChange={(e) => onChangeReason(e.target.value)}
                placeholder="Misal: Jawaban benar secara konteks / kendala teknis"
              />
            </FormField>
          )}

          <FormField label="Catatan untuk siswa">
            <Textarea
              rows={3}
              value={feedback}
              onChange={(e) => onChangeFeedback(e.target.value)}
              placeholder="Tuliskan apresiasi atau bagian materi yang perlu dipelajari kembali..."
            />
          </FormField>
        </div>

        <div className="hidden sm:flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
          <p className="text-xs text-ink-muted">
            {canRelease
              ? isWaitingRelease
                ? 'Simpan draf dulu atau klik Rilis ke Siswa untuk membuka nilai dan pembahasan.'
                : 'Simpan pembaruan nilai atau kirim ulang pemberitahuan rilis ke siswa.'
              : 'Nilai tersinkronisasi langsung ke Buku Nilai dan Portal Siswa.'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant={canRelease ? 'secondary' : 'primary'}
              icon="save"
              onClick={() => onSubmit(false)}
            >
              {canRelease ? 'Simpan Nilai (Draf)' : 'Simpan Nilai'}
            </Button>
            {canRelease && (
              <Button icon="send" onClick={() => onSubmit(true)}>
                Rilis ke Siswa
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line px-4 py-3 pb-safe flex items-center gap-2 shadow-float">
        <Button
          variant={canRelease ? 'secondary' : 'primary'}
          icon="save"
          className="flex-1"
          onClick={() => onSubmit(false)}
        >
          {canRelease ? 'Simpan Nilai (Draf)' : 'Simpan Nilai'}
        </Button>
        {canRelease && (
          <Button icon="send" className="flex-1" onClick={() => onSubmit(true)}>
            Rilis ke Siswa
          </Button>
        )}
      </div>
    </>
  );
};
