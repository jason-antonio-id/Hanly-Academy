import type { AttemptEntity, QuizAnswerValue } from '../../store/types';
import type { QuizQuestion } from '../../types';
import { filterApprovedStudentQuestions } from '../../store/db';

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

export function resolveReviewQuestions(
  rawQuestions: QuizQuestion[],
  userRole: 'siswa' | 'guru',
  revealedKeys?: AttemptEntity['revealedKeys']
): QuizQuestion[] {
  const base = userRole === 'siswa' ? filterApprovedStudentQuestions(rawQuestions) : rawQuestions;
  if (userRole !== 'siswa' || !revealedKeys || revealedKeys.length === 0) {
    return base;
  }
  const keyMap = new Map(revealedKeys.map((k) => [k.index, k]));
  return base.map((q, idx) => {
    const rev = keyMap.get(idx);
    if (!rev) return q;
    return {
      ...q,
      correctIndex: q.correctIndex === -1 ? rev.correctIndex : q.correctIndex,
      explanation: !q.explanation && rev.explanation ? rev.explanation : q.explanation,
    };
  });
}
