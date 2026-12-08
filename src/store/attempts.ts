import {
  AttemptEntity,
  GradeAttemptOptions,
  QuestionGradeOverride,
  QuizAnswerValue,
} from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { computeQuizScore } from './selectors';
import { getGradableQuestions } from './aiStore';
import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { isSupabaseConfigured } from '../lib/supabase/client';

export function createAttempt(quizId: string, studentId: string): AttemptEntity {
  const db = getDbSnapshot();
  const quiz = db.quizzes.find((q) => q.id === quizId);
  const limitMinutes = quiz?.timeLimitMinutes ?? 20;

  const startedAt = new Date().toISOString();
  const deadline =
    limitMinutes > 0
      ? new Date(Date.now() + limitMinutes * 60 * 1000).toISOString()
      : startedAt;

  const newAttempt: AttemptEntity = {
    id: createUniqueId('att'),
    quizId,
    studentId,
    startedAt,
    deadlineAt: deadline,
    status: 'berjalan',
    answers: {},
    flagged: [],
    timeSpentSec: 0,
    score: 0,
    percentage: 0,
  };

  persistDb({ ...db, attempts: [newAttempt, ...db.attempts] });
  return newAttempt;
}

export function updateAttemptProgress(
  attemptId: string,
  answers: Record<number, QuizAnswerValue>,
  flagged: number[],
  timeSpentSec: number
) {
  const db = getDbSnapshot();
  const attempts = db.attempts.map((a) =>
    a.id === attemptId && a.status === 'berjalan'
      ? { ...a, answers, flagged, timeSpentSec }
      : a
  );
  persistDb({ ...db, attempts });
}

export function submitAttempt(
  attemptId: string,
  answers: Record<number, QuizAnswerValue>,
  flagged: number[],
  timeSpentSec: number,
  options?: { dikerjakanOffline?: boolean }
): AttemptEntity | undefined {
  const db = getDbSnapshot();
  const attempt = db.attempts.find((a) => a.id === attemptId);
  if (!attempt) return;
  if (attempt.status !== 'berjalan') return attempt;

  const quiz = db.quizzes.find((q) => q.id === attempt.quizId);
  const student = db.students.find((s) => s.id === attempt.studentId);
  const gradableQuestions = getGradableQuestions(quiz);
  const hasServerKeys = Boolean(
    quiz &&
      isSupabaseConfigured &&
      gradableQuestions.length > 0 &&
      gradableQuestions.every((q) => q.correctIndex === -1)
  );
  const result =
    quiz && !hasServerKeys
      ? computeQuizScore({ questions: gradableQuestions }, answers)
      : { score: 0, totalPoints: 0, percentage: 0, sectionStats: undefined };

  const isAfterGrading = quiz?.showAnswersAfter === 'after-grading';
  const submittedAt = new Date().toISOString();
  const updatedAttempt: AttemptEntity = {
    ...attempt,
    answers,
    flagged,
    timeSpentSec,
    score: result.score,
    percentage: result.percentage,
    originalScore: result.score,
    originalPercentage: result.percentage,
    sectionStats: result.sectionStats,
    submittedAt,
    status: 'dikirim',
    releasedAt: undefined,
    ...(options?.dikerjakanOffline ? { dikerjakanOffline: true } : {}),
  };

  const attempts = db.attempts.map((a) => (a.id === attemptId ? updatedAttempt : a));
  const notifications = [
    {
      id: createUniqueId('notif'),
      audience: { role: 'guru' as const },
      title: `Lembar Ujian Masuk: ${student?.name || 'Siswa'}`,
      body: isAfterGrading
        ? `Menyelesaikan "${quiz?.title || 'Kuis'}". Menunggu penilaian dan rilis nilai.`
        : `Menyelesaikan "${quiz?.title || 'Kuis'}" dengan skor ${result.percentage}%. Menunggu tinjauan.`,
      type: 'nilai' as const,
      link: '/guru/penilaian',
      createdAt: nowDateTimeStr(),
      readBy: [],
    },
    ...db.notifications,
  ];

  persistDb({ ...db, attempts, notifications });
  return updatedAttempt;
}

export function gradeAttempt(
  attemptId: string,
  feedback: string,
  releaseToStudent = true,
  options?: GradeAttemptOptions
): AttemptEntity | undefined {
  const db = getDbSnapshot();
  const attempt = db.attempts.find((a) => a.id === attemptId);
  if (!attempt) return;

  const student = db.students.find((s) => s.id === attempt.studentId);
  const quiz = db.quizzes.find((q) => q.id === attempt.quizId);
  const studentQuestions = getGradableQuestions(quiz);
  const autoResult = quiz
    ? computeQuizScore({ questions: studentQuestions }, attempt.answers)
    : {
        score: attempt.originalScore ?? attempt.score,
        totalPoints: 100,
        percentage: attempt.originalPercentage ?? attempt.percentage,
        sectionStats: attempt.sectionStats,
      };

  const originalScore = attempt.originalScore ?? autoResult.score;
  const originalPercentage = attempt.originalPercentage ?? autoResult.percentage;

  let nextOverrides: Record<number, QuestionGradeOverride> | undefined;
  let nextScore = attempt.score;
  let nextPercentage = attempt.percentage;
  let nextSectionStats = attempt.sectionStats;
  let nextManualAdjustment = attempt.manualAdjustment;

  if (options?.resetToAuto) {
    nextOverrides = undefined;
    nextScore = autoResult.score;
    nextPercentage = autoResult.percentage;
    nextSectionStats = autoResult.sectionStats;
    nextManualAdjustment = undefined;
  } else {
    const candidateOverrides =
      options?.questionOverrides !== undefined ? options.questionOverrides : attempt.questionOverrides;
    nextOverrides =
      candidateOverrides && Object.keys(candidateOverrides).length > 0 ? candidateOverrides : undefined;

    const recalc = quiz
      ? computeQuizScore({ questions: studentQuestions }, attempt.answers, nextOverrides)
      : {
          score: attempt.score,
          totalPoints: 100,
          percentage: attempt.percentage,
          sectionStats: attempt.sectionStats,
        };

    nextScore = recalc.score;
    nextPercentage = recalc.percentage;
    nextSectionStats = recalc.sectionStats;

    const maxPoints = recalc.totalPoints || 100;
    const hasExplicitPct = typeof options?.percentage === 'number' && !Number.isNaN(options.percentage);
    const hasExplicitScore = typeof options?.score === 'number' && !Number.isNaN(options.score);

    if (hasExplicitPct && hasExplicitScore) {
      nextPercentage = Math.max(0, Math.min(100, Math.round(options!.percentage!)));
      nextScore = Math.max(0, Math.round(options!.score!));
    } else if (hasExplicitPct) {
      const clampedPct = Math.max(0, Math.min(100, Math.round(options!.percentage!)));
      if (clampedPct !== recalc.percentage) {
        nextPercentage = clampedPct;
        nextScore = Math.round((clampedPct / 100) * maxPoints);
      }
    } else if (hasExplicitScore) {
      const clampedScore = Math.max(0, Math.round(options!.score!));
      if (clampedScore !== recalc.score) {
        nextScore = clampedScore;
        nextPercentage = maxPoints > 0 ? Math.min(100, Math.round((clampedScore / maxPoints) * 100)) : attempt.percentage;
      }
    } else if (!options && attempt.manualAdjustment) {
      nextScore = attempt.manualAdjustment.score;
      nextPercentage = attempt.manualAdjustment.percentage;
    }

    const scoreChangedFromAuto = nextScore !== originalScore || nextPercentage !== originalPercentage;
    const hasQuestionOverride = Boolean(nextOverrides && Object.keys(nextOverrides).length > 0);
    const hasReasonInput = Boolean(options?.adjustmentReason?.trim());

    if (scoreChangedFromAuto || hasQuestionOverride || hasReasonInput) {
      nextManualAdjustment = {
        score: nextScore,
        percentage: nextPercentage,
        reason:
          options?.adjustmentReason?.trim() ||
          attempt.manualAdjustment?.reason ||
          'Penyesuaian nilai oleh pengajar',
        editedAt: nowDateTimeStr(),
        editedBy: options?.editedBy || db.teacherProfile?.name || 'Pengajar',
      };
    } else {
      nextManualAdjustment = undefined;
    }
  }

  const updatedAttempt: AttemptEntity = {
    ...attempt,
    score: nextScore,
    percentage: nextPercentage,
    originalScore,
    originalPercentage,
    questionOverrides: nextOverrides,
    manualAdjustment: nextManualAdjustment,
    sectionStats: nextSectionStats,
    feedback,
    status: 'dinilai',
    releasedAt: releaseToStudent ? new Date().toISOString() : attempt.releasedAt,
  };

  const attempts = db.attempts.map((a) => (a.id === attemptId ? updatedAttempt : a));
  const notifications = [...db.notifications];

  if (releaseToStudent && student) {
    const adjustmentNote = nextManualAdjustment
      ? ` (Disesuaikan dari ${originalPercentage}% menjadi ${nextPercentage}%${
          nextManualAdjustment.reason ? ` · ${nextManualAdjustment.reason}` : ''
        })`
      : '';

    notifications.unshift({
      id: createUniqueId('notif'),
      audience: { role: 'siswa', studentIds: [student.id] },
      title: `Hasil Kuis Dirilis: ${quiz?.title || 'Kuis'}`,
      body: `${db.teacherProfile?.name || 'Pengajar'} telah merilis hasil dan catatan evaluasi (Skor Anda: ${nextPercentage}%).${adjustmentNote}`,
      bodyHtml: `<p>Penilaian kuis Anda telah selesai diperiksa oleh pengajar.</p><p>Skor Akhir: <strong>${nextPercentage}%</strong> (${nextScore} poin).${
        adjustmentNote ? `<br/>Penyesuaian: ${adjustmentNote}` : ''
      }${feedback ? `<br/>Catatan: <em>${feedback}</em>` : ''}</p>`,
      sender: {
        name: db.teacherProfile?.name || 'Pengajar',
        role: db.teacherProfile?.titleRole || 'Pengajar Mandarin',
      },
      meta: [
        { label: 'Kuis', value: quiz?.title || 'Evaluasi HSK' },
        { label: 'Skor', value: `${nextPercentage}% (${nextScore} poin)` },
        { label: 'Catatan Guru', value: feedback || 'Lulus dengan baik' },
      ],
      actions: [{ label: 'Tinjau Hasil Kuis', link: `/siswa/ujian/${attempt.quizId}` }],
      type: 'nilai',
      link: `/siswa/ujian/${attempt.quizId}`,
      relatedType: 'attempt',
      relatedId: attempt.id,
      createdAt: nowDateTimeStr(),
      readBy: [],
    });
  }

  persistDb({ ...db, attempts, notifications });
  return updatedAttempt;
}
