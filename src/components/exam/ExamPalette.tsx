import React from 'react';
import { QuizAnswerValue } from '../../store/db';
import { QuizQuestion } from '../../types';
import { Card, Sheet } from '../ui';

export function isExamAnswerPresent(val: QuizAnswerValue | undefined): boolean {
  if (val === undefined || val === null) return false;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === 'string') return val.trim().length > 0;
  return !Number.isNaN(Number(val));
}

interface ExamPaletteProps {
  questions: QuizQuestion[];
  answers: Record<number, QuizAnswerValue>;
  flagged: number[];
  currentIndex: number;
  answeredCount: number;
  showSheet: boolean;
  onSelectIndex: (idx: number) => void;
  onCloseSheet: () => void;
}

export const ExamPalette: React.FC<ExamPaletteProps> = ({
  questions,
  answers,
  flagged,
  currentIndex,
  answeredCount,
  showSheet,
  onSelectIndex,
  onCloseSheet,
}) => {
  const totalQuestions = questions.length;

  const renderGrid = (closeAfterSelect: boolean) => (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-2">
        {questions.map((_, idx) => {
          const isAnswered = isExamAnswerPresent(answers[idx]);
          const isFlag = flagged.includes(idx);
          const isCurrent = currentIndex === idx;

          let cellStyle = 'bg-canvas text-ink border-line';
          if (isAnswered) cellStyle = 'bg-primary-soft text-primary border-primary-border font-semibold';
          if (isFlag) cellStyle = 'bg-warning-soft text-warning border-warning-border font-semibold';
          if (isCurrent) cellStyle += ' ring-2 ring-primary';

          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                onSelectIndex(idx);
                if (closeAfterSelect) onCloseSheet();
              }}
              className={`min-h-[44px] rounded-lg border flex flex-col items-center justify-center text-xs transition-colors relative cursor-pointer tap-press ${cellStyle}`}
            >
              <span>{idx + 1}</span>
              {isFlag && (
                <span className="w-1.5 h-1.5 rounded-full bg-warning absolute top-1 right-1" />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted pt-2 border-t border-line">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-primary-soft border border-primary-border" /> Terjawab
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-warning" /> Ragu-Ragu
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-canvas border border-line" /> Kosong
        </span>
      </div>
    </div>
  );

  return (
    <>
      <div className="hidden lg:block space-y-4">
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm text-ink">Palet Soal Ujian</h4>
            <span className="text-xs text-primary font-medium tabular-nums">
              {answeredCount} / {totalQuestions} Terjawab
            </span>
          </div>
          {renderGrid(false)}
        </Card>
      </div>

      <Sheet
        isOpen={showSheet}
        onClose={onCloseSheet}
        title={`Palet Soal (${answeredCount}/${totalQuestions} Terjawab)`}
      >
        {renderGrid(true)}
      </Sheet>
    </>
  );
};
