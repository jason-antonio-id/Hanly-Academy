import type { AttemptEntity, QuizAnswerValue } from '../../store/types';
import type { QuizQuestion } from '../../types';
import { getGradableQuestions } from '../../store/db';

export function getRawAnswer(
  answers: Record<number, QuizAnswerValue> | undefined,
  qIdx: number
): QuizAnswerValue | undefined {
  if (!answers) return undefined;
  const val =
    answers[qIdx] !== undefined
      ? answers[qIdx]
      : (answers as Record<string, QuizAnswerValue>)[String(qIdx)];
  if (val === undefined || val === null) return undefined;
  return val;
}

export function isAnswerPresent(val: QuizAnswerValue | undefined): boolean {
  if (val === undefined || val === null) return false;
  if (Array.isArray(val)) return val.length > 0;
  if (typeof val === 'string') return val.trim().length > 0;
  return !Number.isNaN(Number(val));
}

export function isQuestionKeyReady(
  q: QuizQuestion | undefined,
  qIdx: number,
  revealedKeys?: AttemptEntity['revealedKeys']
): boolean {
  if (!q) return false;
  if (revealedKeys?.some((k) => k.index === qIdx)) return true;
  const kind = q.questionKind || 'multiple_choice';
  if (kind === 'arrange_words') {
    return (Array.isArray(q.arrangedWords) && q.arrangedWords.length > 0) || q.correctIndex !== -1;
  }
  if (kind === 'pinyin_type') {
    return (Array.isArray(q.acceptedPinyin) && q.acceptedPinyin.length > 0) || q.correctIndex !== -1;
  }
  if (kind === 'multiple_choice' || kind === 'listening') {
    return typeof q.correctIndex === 'number' && q.correctIndex >= 0;
  }
  return q.correctIndex !== -1;
}

export function resolveReviewQuestions(
  rawQuestions: QuizQuestion[],
  userRole: 'siswa' | 'guru',
  revealedKeys?: AttemptEntity['revealedKeys']
): QuizQuestion[] {
  const base = getGradableQuestions(rawQuestions);
  if (userRole !== 'siswa' || !revealedKeys || revealedKeys.length === 0) {
    return base;
  }
  const keyMap = new Map(revealedKeys.map((k) => [k.index, k]));
  return base.map((q, idx) => {
    const rev = keyMap.get(idx);
    if (!rev) return q;
    const kind = q.questionKind || 'multiple_choice';
    const hasAccepted = Array.isArray(rev.acceptedAnswers) && rev.acceptedAnswers.length > 0;
    return {
      ...q,
      correctIndex: q.correctIndex === -1 ? rev.correctIndex : q.correctIndex,
      acceptedPinyin:
        kind === 'pinyin_type' && (!q.acceptedPinyin || q.acceptedPinyin.length === 0) && hasAccepted
          ? rev.acceptedAnswers
          : q.acceptedPinyin,
      arrangedWords:
        kind === 'arrange_words' && (!q.arrangedWords || q.arrangedWords.length === 0) && hasAccepted
          ? rev.acceptedAnswers
          : q.arrangedWords,
      explanation: !q.explanation && rev.explanation ? rev.explanation : q.explanation,
    };
  });
}
