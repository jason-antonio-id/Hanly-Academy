import React from 'react';
import { Badge, Card } from '../ui';
import { motion, useMotionSafe } from '../../lib/motion';
import { LiveTimerRing } from './LiveStudentViews';
import type { LiveResponseEntity, LiveSessionEntity } from '../../store/types';
import type { QuizQuestion } from '../../types';

interface LiveQuestionCardProps {
  session: LiveSessionEntity;
  activeQuestion: QuizQuestion;
  currentQIdx: number;
  totalQuestions: number;
  qAnsweredCount: number;
  activeParticipantsCount: number;
  remainMs: number;
  totalQuestionMs: number;
  progressPct: number;
  myResponse?: LiveResponseEntity;
  submitting: boolean;
  onAnswer: (choiceIdx: number) => void;
}

export const LiveQuestionCard: React.FC<LiveQuestionCardProps> = ({
  session,
  activeQuestion,
  currentQIdx,
  totalQuestions,
  qAnsweredCount,
  activeParticipantsCount,
  remainMs,
  totalQuestionMs,
  progressPct,
  myResponse,
  submitting,
  onAnswer,
}) => {
  const reduced = useMotionSafe();

  return (
    <Card padding="md" className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs gap-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-primary">
              Soal {currentQIdx + 1} / {totalQuestions || 1}
            </span>
            <span className="text-ink-muted tabular-nums">
              ({qAnsweredCount}/{activeParticipantsCount} menjawab)
            </span>
            {session.paused && <Badge tone="warning">Dijeda</Badge>}
          </div>
          {session.timePerQuestionSec > 0 && (
            <LiveTimerRing remainMs={remainMs} totalMs={totalQuestionMs} paused={session.paused} />
          )}
        </div>

        <div className="h-1.5 rounded-full bg-canvas overflow-hidden border border-line">
          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {session.paused && (
        <div className="p-2.5 rounded-xl bg-warning-soft border border-warning-border text-xs text-ink font-medium">
          Sesi sedang dijeda oleh Laoshi. Tunggu sebentar sebelum menjawab.
        </div>
      )}

      <div className="space-y-1">
        <p className="text-lg font-semibold text-ink font-chinese">
          {activeQuestion.sentenceChinese || activeQuestion.stemHanzi}
        </p>
        {activeQuestion.sentencePinyin && (
          <p className="text-xs text-ink-muted">{activeQuestion.sentencePinyin}</p>
        )}
      </div>

      <div className="space-y-2.5">
        {activeQuestion.options.map((opt, idx) => {
          const selected = myResponse?.selectedIndex === idx;
          const isCorrect = idx === activeQuestion.correctIndex;
          const revealTone =
            session.showAnswerReveal && isCorrect
              ? 'bg-success-soft border-success-border text-ink'
              : session.showAnswerReveal && selected && !isCorrect
              ? 'bg-danger-soft border-danger-border text-ink'
              : selected
              ? 'bg-primary-soft border-primary-border text-ink'
              : 'bg-surface border-line text-ink hover:border-line-strong';

          return (
            <button
              key={idx}
              type="button"
              disabled={Boolean(myResponse) || submitting || Boolean(session.paused)}
              onClick={() => onAnswer(idx)}
              className={`w-full min-h-[56px] px-4 py-3 rounded-xl border text-left text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${revealTone}`}
            >
              <span>
                {String.fromCharCode(65 + idx)}. {opt.text}
              </span>
              {selected && <span className="text-xs font-semibold text-primary">Pilihanmu</span>}
            </button>
          );
        })}
      </div>

      <p className="hidden sm:block text-xs text-ink-subtle">
        Pintasan keyboard: tekan tombol 1–4 atau A–D untuk memilih jawaban.
      </p>

      {myResponse && (
        <motion.div
          initial={{ opacity: reduced ? 1 : 0, scale: reduced ? 1 : 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reduced ? 0.01 : 0.18 }}
          className={`p-3 rounded-xl border text-xs space-y-1 ${
            session.showAnswerReveal
              ? myResponse.isCorrect
                ? 'bg-success-soft border-success-border text-ink'
                : 'bg-danger-soft border-danger-border text-ink'
              : 'bg-canvas border-line text-ink-muted'
          }`}
        >
          <p className="font-semibold">
            {session.showAnswerReveal
              ? myResponse.isCorrect
                ? `Jawaban Tepat! +${myResponse.pointsAwarded} poin${session.speedBonus ? ' (termasuk bonus kecepatan)' : ''}`
                : `Belum tepat. Kunci jawaban: ${String.fromCharCode(65 + activeQuestion.correctIndex)}.`
              : 'Jawabanmu terkunci. Menunggu pengajar menampilkan kunci...'}
          </p>
          {session.showAnswerReveal && activeQuestion.explanation && (
            <p className="text-ink-muted leading-relaxed">{activeQuestion.explanation}</p>
          )}
        </motion.div>
      )}
    </Card>
  );
};
