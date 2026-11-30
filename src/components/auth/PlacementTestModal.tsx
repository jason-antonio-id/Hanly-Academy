import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HSK_PLACEMENT_QUESTIONS } from '../../data/placementData';
import { dbActions, useDb } from '../../store/db';
import { Button } from '../ui';

interface PlacementTestModalProps {
  isOpen: boolean;
  studentId: string;
  studentName: string;
  onComplete: () => void;
}

export const PlacementTestModal: React.FC<PlacementTestModalProps> = ({
  isOpen,
  studentId,
  studentName,
  onComplete,
}) => {
  const { db } = useDb();
  const [stage, setStage] = useState<'intro' | 'testing' | 'result'>('intro');
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [summary, setSummary] = useState<{
    score: number;
    recommendedLevel: string;
    recommendedClassName?: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || stage !== 'testing') return;
    if (secondsLeft <= 0) {
      finishTest();
      return;
    }
    const t = window.setInterval(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [isOpen, stage, secondsLeft]);

  if (!isOpen) return null;

  const finishTest = () => {
    let score = 0;
    HSK_PLACEMENT_QUESTIONS.forEach((q, i) => {
      if (answers[i] === q.correctIndex) score++;
    });

    const recommendedLevel =
      score <= 2 ? 'HSK 1' : score <= 4 ? 'HSK 2' : score <= 6 ? 'HSK 3' : score <= 8 ? 'HSK 4' : 'HSK 5';

    const matchedClass =
      db.classes.find((c) => c.status === 'aktif' && c.level === recommendedLevel) ||
      db.classes.find((c) => c.status === 'aktif');

    dbActions.savePlacementResult(
      studentId,
      {
        score,
        maxScore: HSK_PLACEMENT_QUESTIONS.length,
        recommendedLevel,
        recommendedClassId: matchedClass?.id,
        completedAt: new Date().toISOString(),
      },
      matchedClass?.id
    );

    setSummary({
      score,
      recommendedLevel,
      recommendedClassName: matchedClass ? `${matchedClass.code} · ${matchedClass.name}` : undefined,
    });
    setStage('result');
  };

  const handleSkip = () => {
    dbActions.savePlacementResult(studentId, {
      score: 0,
      maxScore: HSK_PLACEMENT_QUESTIONS.length,
      recommendedLevel: '',
      completedAt: new Date().toISOString(),
      skipped: true,
    });
    onComplete();
  };

  const q = HSK_PLACEMENT_QUESTIONS[idx];
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tes Penempatan Level HSK"
      className="fixed inset-0 z-[60] bg-ink/50 flex items-center justify-center p-4"
    >
      <div className="bg-surface rounded-sheet max-w-xl w-full border border-line shadow-float overflow-hidden">
        {stage === 'intro' && (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">psychology_alt</span>
              </div>
              <div>
                <span className="text-xs font-medium text-primary">
                  Opsional untuk {studentName}
                </span>
                <h3 className="text-lg font-semibold text-ink">
                  Tes Penempatan Level (10 Soal, 5 Menit)
                </h3>
              </div>
            </div>
            <p className="text-sm text-ink-muted leading-relaxed">
              Tes singkat ini mencakup materi adaptif dari HSK 1 hingga HSK 5 untuk merekomendasikan level dan kelas Hanly Academy yang paling sesuai untuk Anda.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <Button onClick={() => setStage('testing')} className="flex-1">
                Mulai Tes Penempatan
              </Button>
              <Button variant="secondary" onClick={handleSkip}>
                Lewati Sekarang
              </Button>
            </div>
          </div>
        )}

        {stage === 'testing' && q && (
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between text-xs border-b border-line pb-3">
              <span className="font-semibold text-primary">
                Soal {idx + 1} / {HSK_PLACEMENT_QUESTIONS.length} · HSK {q.hskTier}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-primary-soft text-primary font-semibold tabular-nums">
                {mins}:{secs}
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-ink-muted">{q.prompt}</p>
              <p className="font-chinese font-semibold text-2xl text-ink">{q.hanzi}</p>
              <p className="text-xs text-primary font-medium">{q.pinyin}</p>
            </div>

            <div className="space-y-2">
              {q.options.map((opt, oIdx) => {
                const selected = answers[idx] === oIdx;
                return (
                  <button
                    key={oIdx}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [idx]: oIdx }))}
                    className={`w-full min-h-[48px] p-3.5 rounded-xl border text-left text-sm flex items-center gap-3 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-primary-soft border-primary text-ink font-medium'
                        : 'bg-canvas border-line hover:border-primary/50 text-ink'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-semibold text-xs shrink-0 ${
                        selected ? 'bg-primary text-white' : 'bg-surface border border-line text-ink-muted'
                      }`}
                    >
                      {String.fromCharCode(65 + oIdx)}
                    </span>
                    <div>
                      <span className="font-medium">{opt.text}</span>
                      {opt.pinyin && <span className="text-ink-muted ml-2">({opt.pinyin})</span>}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-line">
              <Button
                variant="secondary"
                disabled={idx === 0}
                onClick={() => setIdx((i) => Math.max(0, i - 1))}
              >
                Sebelumnya
              </Button>
              {idx < HSK_PLACEMENT_QUESTIONS.length - 1 ? (
                <Button onClick={() => setIdx((i) => i + 1)}>
                  Berikutnya
                </Button>
              ) : (
                <Button onClick={finishTest}>
                  Selesai &amp; Lihat Hasil
                </Button>
              )}
            </div>
          </div>
        )}

        {stage === 'result' && summary && (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-success-soft text-success flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]">verified</span>
            </div>
            <h3 className="text-xl font-semibold text-ink">
              Rekomendasi Level: {summary.recommendedLevel}
            </h3>
            <p className="text-sm text-ink-muted">
              Anda menjawab benar <span className="font-semibold text-ink">{summary.score} dari {HSK_PLACEMENT_QUESTIONS.length}</span> soal.
              {summary.recommendedClassName && (
                <> Kami merekomendasikan kelas <span className="font-semibold text-ink">{summary.recommendedClassName}</span>.</>
              )}
            </p>
            <Button fullWidth onClick={onComplete}>
              Masuk ke Portal Siswa
            </Button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
