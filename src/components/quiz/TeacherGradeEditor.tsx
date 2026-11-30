import React from 'react';
import { Button, Card, FormField, Input, Textarea } from '../ui';

interface TeacherGradeEditorProps {
  score: number;
  percentage: number;
  maxPoints: number;
  autoScore: number;
  autoPercentage: number;
  overrideCount: number;
  isManuallyModified: boolean;
  adjustmentReason: string;
  feedback: string;
  onChangeScore: (nextScore: number) => void;
  onChangePercentage: (nextPercentage: number) => void;
  onChangeReason: (nextReason: string) => void;
  onChangeFeedback: (nextFeedback: string) => void;
  onResetToAuto: () => void;
  onSubmit: () => void;
}

export const TeacherGradeEditor: React.FC<TeacherGradeEditorProps> = ({
  score,
  percentage,
  maxPoints,
  autoScore,
  autoPercentage,
  overrideCount,
  isManuallyModified,
  adjustmentReason,
  feedback,
  onChangeScore,
  onChangePercentage,
  onChangeReason,
  onChangeFeedback,
  onResetToAuto,
  onSubmit,
}) => {
  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Edit Nilai &amp; Catatan Evaluasi Pengajar
          </h3>
          <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
            Nilai otomatis sistem: {autoPercentage}% ({autoScore}/{maxPoints} poin)
            {overrideCount > 0 ? ` · ${overrideCount} soal dikoreksi manual` : ''}
          </p>
        </div>

        {isManuallyModified && (
          <Button size="sm" variant="ghost" icon="restart_alt" onClick={onResetToAuto}>
            Reset ke Nilai Sistem
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <FormField label="Nilai Akhir (%)" hint="Rentang 0 – 100%">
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
        </FormField>

        <FormField label={`Skor Poin (Maks. ${maxPoints})`} hint="Tersinkronisasi ke Buku Nilai">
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
        </FormField>

        <FormField label="Alasan Penyesuaian (Opsional)">
          <Input
            type="text"
            value={adjustmentReason}
            onChange={(e) => onChangeReason(e.target.value)}
            placeholder="Misal: Kendala sistem / bonus"
          />
        </FormField>
      </div>

      <FormField label="Catatan Evaluasi Pengajar untuk Siswa">
        <Textarea
          rows={3}
          value={feedback}
          onChange={(e) => onChangeFeedback(e.target.value)}
          placeholder="Tuliskan catatan, alasan penyesuaian nilai, atau poin tata bahasa yang perlu diperdalam..."
        />
      </FormField>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-xs text-ink-muted">
          Perubahan nilai langsung tersinkronisasi ke Buku Nilai, Progres, dan Portal Siswa.
        </p>
        <Button icon="check_circle" onClick={onSubmit}>
          Simpan &amp; Rilis Nilai
        </Button>
      </div>
    </Card>
  );
};
