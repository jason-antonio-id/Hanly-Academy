import React, { useState } from 'react';
import { QuizEntity } from '../../store/db';
import { Badge, Button, Card } from '../ui';
import { AiBadge, AiTransparencySheet } from '../ai/AiTransparencySheet';

interface ExamIntroViewProps {
  quiz: QuizEntity;
  totalQuestions: number;
  onStart: () => void;
  onBack: () => void;
}

export const ExamIntroView: React.FC<ExamIntroViewProps> = ({
  quiz,
  totalQuestions,
  onStart,
  onBack,
}) => {
  const [showTransparency, setShowTransparency] = useState(false);

  return (
    <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-4 font-sans">
      <Card padding="lg" className="max-w-lg w-full space-y-5">
        <div className="space-y-2 border-b border-line pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">{quiz.hskLevel} · Simulasi Resmi</Badge>
            {quiz.aiAssisted && (
              <AiBadge
                label="Dibantu AI, dicek guru"
                variant="subtle"
                onClick={() => setShowTransparency(true)}
              />
            )}
          </div>
          <h1 className="text-[20px] sm:text-[22px] font-semibold text-ink pt-1">{quiz.title}</h1>
          <p className="text-sm text-ink-muted leading-relaxed">{quiz.description}</p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 p-3.5 bg-canvas rounded-xl border border-line text-center text-xs">
          <div>
            <p className="text-ink-muted">Butir Soal</p>
            <p className="text-lg font-semibold text-ink mt-0.5 tabular-nums">{totalQuestions}</p>
          </div>
          <div>
            <p className="text-ink-muted">Durasi</p>
            <p className="text-lg font-semibold text-ink mt-0.5 tabular-nums">
              {quiz.timeLimitMinutes > 0 ? `${quiz.timeLimitMinutes} mnt` : 'Bebas'}
            </p>
          </div>
          <div>
            <p className="text-ink-muted">Target</p>
            <p className="text-lg font-semibold text-primary mt-0.5 tabular-nums">
              {quiz.passingGrade}%
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-primary-soft border border-primary-border text-xs text-ink space-y-1.5 leading-relaxed">
          <p className="font-semibold text-primary flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[18px]">info</span>
            <span>Tata Tertib Simulasi</span>
          </p>
          <p>1. Timer berjalan mundur selama ujian berlangsung.</p>
          <p>2. Jawaban tersimpan otomatis setiap kali menjawab soal.</p>
          <p>3. Kamu dapat mengumpulkan lembar jawaban kapan saja.</p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <Button variant="ghost" onClick={onBack}>
            Kembali
          </Button>
          <Button onClick={onStart}>Mulai Ujian Sekarang</Button>
        </div>
      </Card>

      <AiTransparencySheet
        isOpen={showTransparency}
        onClose={() => setShowTransparency(false)}
        viewerRole="siswa"
      />
    </div>
  );
};
