import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from './ui';

export interface ChecklistStep {
  id: string;
  label: string;
  description: string;
  done: boolean;
  actionLabel: string;
  onAction: () => void;
}

interface FirstRunChecklistProps {
  title: string;
  subtitle: string;
  steps: ChecklistStep[];
  compact?: boolean;
}

export const FirstRunChecklist: React.FC<FirstRunChecklistProps> = ({
  title,
  subtitle,
  steps,
  compact = false,
}) => {
  const completedCount = steps.filter((s) => s.done).length;
  if (steps.length === 0 || completedCount === steps.length) {
    return null;
  }

  const pct = Math.round((completedCount / steps.length) * 100);

  return (
    <Card padding={compact ? 'md' : 'lg'} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-line">
        <div className="space-y-0.5">
          <h2 className="text-sm sm:text-base font-semibold text-ink">{title}</h2>
          <p className="text-xs text-ink-muted">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-semibold text-primary tabular-nums">
            {completedCount}/{steps.length} selesai
          </span>
          <div className="w-20 h-1.5 rounded-full bg-surface-muted overflow-hidden">
            <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <div className={compact ? 'space-y-2' : 'grid grid-cols-1 md:grid-cols-2 gap-2.5'}>
        {steps.map((step) => (
          <div
            key={step.id}
            className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
              step.done ? 'bg-canvas border-line opacity-75' : 'bg-surface border-line'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className={`material-symbols-outlined text-[18px] mt-0.5 shrink-0 ${
                  step.done ? 'text-success' : 'text-ink-subtle'
                }`}
              >
                {step.done ? 'check_circle' : 'radio_button_unchecked'}
              </span>
              <div className="min-w-0">
                <p className={`text-xs sm:text-sm font-medium truncate ${step.done ? 'text-ink-muted line-through' : 'text-ink'}`}>
                  {step.label}
                </p>
                <p className="text-xs text-ink-muted line-clamp-1">{step.description}</p>
              </div>
            </div>

            {!step.done && (
              <Button size="sm" variant="secondary" onClick={step.onAction} className="shrink-0">
                {step.actionLabel}
              </Button>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
};

export const useTeacherChecklistSteps = (params: {
  hasClass: boolean;
  hasSharedCodeOrMember: boolean;
  hasMaterial: boolean;
  hasAgenda: boolean;
  hasQuiz: boolean;
  hasClassAiConsent: boolean;
}): ChecklistStep[] => {
  const navigate = useNavigate();
  return [
    {
      id: 'create-class',
      label: 'Buat kelas',
      description: 'Buka kelas pertama dengan kode bergabung otomatis.',
      done: params.hasClass,
      actionLabel: 'Buat Kelas',
      onAction: () => navigate('/guru/kelas'),
    },
    {
      id: 'share-code',
      label: 'Bagikan kode kelas',
      description: 'Undang siswa bergabung menggunakan kode kelas.',
      done: params.hasSharedCodeOrMember,
      actionLabel: 'Lihat Kode',
      onAction: () => navigate('/guru/kelas'),
    },
    {
      id: 'add-material',
      label: 'Tambah materi',
      description: 'Unggah modul belajar atau ringkasan HSK.',
      done: params.hasMaterial,
      actionLabel: 'Tambah',
      onAction: () => navigate('/guru/materi/baru'),
    },
    {
      id: 'create-agenda',
      label: 'Buat agenda',
      description: 'Jadwalkan sesi kelas tatap muka atau daring.',
      done: params.hasAgenda,
      actionLabel: 'Jadwalkan',
      onAction: () => navigate('/guru/jadwal'),
    },
    {
      id: 'create-quiz',
      label: 'Buat kuis',
      description: 'Susun latihan soal pilihan ganda atau isian.',
      done: params.hasQuiz,
      actionLabel: 'Buat Kuis',
      onAction: () => navigate('/guru/latihan/baru'),
    },
    {
      id: 'enable-ai',
      label: 'Aktifkan fitur AI',
      description: 'Atur persetujuan Asisten AI & fitur AI siswa per kelas.',
      done: params.hasClassAiConsent,
      actionLabel: 'Atur AI',
      onAction: () => navigate('/guru/ai'),
    },
  ];
};
