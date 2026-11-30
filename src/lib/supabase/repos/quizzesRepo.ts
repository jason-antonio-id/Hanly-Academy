import { supabase } from '../client';
import type { Json } from '../database.types';
import type {
  AttemptEntity,
  QuizAnswerValue,
  QuizEntity,
  TargetSpec,
} from '../../../store/types';
import type { QuizQuestion } from '../../../types';
import { getDbSnapshot, persistDb } from '../../../store/persistence';
import { withApplyingRemoteSync } from '../../sync/status';
import { recordConflictNotice } from '../../sync/outboxIdb';
import { normalizeUuidArray, toPgUuid } from './shared';

export async function fetchQuizzesAndAttempts(options: {
  role: 'siswa' | 'guru';
  userId: string;
  cursor?: string;
  limit?: number;
}): Promise<{
  quizzes: QuizEntity[];
  attempts: AttemptEntity[];
  updatedAtByKey: Record<string, string>;
}> {
  const empty = { quizzes: [], attempts: [], updatedAtByKey: {} };
  if (!supabase) return empty;

  const limit = options.limit ?? 50;
  let qQuery = supabase
    .from('quizzes')
    .select('*')
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (options.cursor) {
    qQuery = qQuery.lt('updated_at', options.cursor);
  }

  const { data: quizRows, error: qErr } = await qQuery;
  if (qErr || !quizRows) return empty;

  const quizIds = quizRows.map((q) => q.id);
  const questionsByQuiz = new Map<string, QuizQuestion[]>();
  const keysByQuestionId = new Map<
    string,
    { correct_index: number; accepted_answers: Json; explanation: string }
  >();

  if (quizIds.length > 0) {
    const { data: qRows } = await supabase
      .from('quiz_questions')
      .select('*')
      .in('quiz_id', quizIds)
      .order('order_index', { ascending: true });

    // Security enforcement: answer keys are queried ONLY when role === 'guru'
    if (options.role === 'guru') {
      const { data: keyRows } = await supabase
        .from('quiz_question_keys')
        .select('question_id, correct_index, accepted_answers, explanation')
        .in('quiz_id', quizIds);

      for (const k of keyRows || []) {
        keysByQuestionId.set(k.question_id, {
          correct_index: k.correct_index,
          accepted_answers: k.accepted_answers,
          explanation: k.explanation,
        });
      }
    }

    for (const qr of qRows || []) {
      const prompt = (qr.prompt_data && typeof qr.prompt_data === 'object'
        ? qr.prompt_data
        : {}) as Record<string, unknown>;
      const key = options.role === 'guru' ? keysByQuestionId.get(qr.id) : undefined;
      const mappedQ: QuizQuestion = {
        id: qr.id,
        section: (qr.section as QuizQuestion['section']) || 'Membaca',
        type: String(prompt.type || 'Pilihan Ganda'),
        questionKind: (qr.question_kind as QuizQuestion['questionKind']) || 'multiple_choice',
        stemHanzi: typeof prompt.stemHanzi === 'string' ? prompt.stemHanzi : undefined,
        stemPinyin: typeof prompt.stemPinyin === 'string' ? prompt.stemPinyin : undefined,
        sentenceChinese: typeof prompt.sentenceChinese === 'string' ? prompt.sentenceChinese : '',
        sentencePinyin: typeof prompt.sentencePinyin === 'string' ? prompt.sentencePinyin : '',
        fullSentenceSpeech:
          typeof prompt.fullSentenceSpeech === 'string' ? prompt.fullSentenceSpeech : undefined,
        translation: typeof prompt.translation === 'string' ? prompt.translation : '',
        ttsText: typeof prompt.ttsText === 'string' ? prompt.ttsText : undefined,
        options: Array.isArray(prompt.options) ? (prompt.options as QuizQuestion['options']) : [],
        arrangedWords: Array.isArray(prompt.arrangedWords)
          ? (prompt.arrangedWords as string[])
          : undefined,
        audioAttachment:
          prompt.audioAttachment && typeof prompt.audioAttachment === 'object'
            ? (prompt.audioAttachment as QuizQuestion['audioAttachment'])
            : undefined,
        replayLimit: typeof prompt.replayLimit === 'number' ? prompt.replayLimit : undefined,
        points: typeof prompt.points === 'number' ? prompt.points : 10,
        difficulty: typeof prompt.difficulty === 'string' ? prompt.difficulty : undefined,
        tags: Array.isArray(prompt.tags) ? (prompt.tags as string[]) : undefined,
        source: prompt.source === 'ai' ? 'ai' : 'manual',
        reviewStatus: qr.review_status,
        aiRunId: typeof prompt.aiRunId === 'string' ? prompt.aiRunId : undefined,
        editedFromAi: Boolean(prompt.editedFromAi),
        // Never leak answer key to student client before submission
        correctIndex: key ? key.correct_index : -1,
        acceptedPinyin:
          key && Array.isArray(key.accepted_answers)
            ? (key.accepted_answers as string[])
            : undefined,
        explanation: key ? key.explanation : '',
      };
      const arr = questionsByQuiz.get(qr.quiz_id) || [];
      arr.push(mappedQ);
      questionsByQuiz.set(qr.quiz_id, arr);
    }
  }

  const updatedAtByKey: Record<string, string> = {};
  const quizzes: QuizEntity[] = quizRows.map((row) => {
    updatedAtByKey[`quiz:${row.id}`] = row.updated_at;
    const mode: TargetSpec['mode'] =
      row.target_mode === 'classes' || row.target_mode === 'students' ? row.target_mode : 'all';
    return {
      id: row.id,
      title: row.title,
      hskLevel: row.hsk_level,
      description: row.description,
      target: {
        mode,
        classIds: row.class_ids || [],
        studentIds: row.student_ids || [],
      },
      classIds: row.class_ids || [],
      studentIds: row.student_ids || [],
      timeLimitMinutes: row.time_limit_minutes,
      opensAt: row.opens_at,
      closesAt: row.closes_at,
      attemptsAllowed: row.attempts_allowed,
      passingGrade: row.passing_grade,
      shuffleQuestions: row.shuffle_questions,
      shuffleOptions: row.shuffle_options,
      showAnswersAfter: row.show_answers_after,
      allowExitResume: row.allow_exit_resume,
      status: row.status,
      questions: questionsByQuiz.get(row.id) || [],
      aiAssisted: row.ai_assisted,
      aiRunId: row.ai_run_id || undefined,
    };
  });

  // Batch fetch attempts
  let aQuery = supabase
    .from('attempts')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(200);
  if (options.role === 'siswa') {
    aQuery = aQuery.eq('student_id', options.userId);
  } else if (quizIds.length > 0) {
    aQuery = aQuery.in('quiz_id', quizIds);
  }

  const { data: attemptRows } = await aQuery;
  const attempts: AttemptEntity[] = (attemptRows || []).map((a) => {
    updatedAtByKey[`attempt:${a.id}`] = a.updated_at;
    return {
      id: a.id,
      quizId: a.quiz_id,
      studentId: a.student_id,
      startedAt: a.started_at,
      deadlineAt: a.deadline_at,
      submittedAt: a.submitted_at || undefined,
      answers: (a.answers && typeof a.answers === 'object' ? a.answers : {}) as Record<
        number,
        QuizAnswerValue
      >,
      flagged: a.flagged || [],
      timeSpentSec: a.time_spent_sec || 0,
      score: a.score || 0,
      percentage: a.percentage || 0,
      originalScore: a.original_score ?? undefined,
      originalPercentage: a.original_percentage ?? undefined,
      questionOverrides: (a.question_overrides as unknown as AttemptEntity['questionOverrides']) ?? undefined,
      manualAdjustment: (a.manual_adjustment as unknown as AttemptEntity['manualAdjustment']) ?? undefined,
      sectionStats: (a.section_stats as unknown as AttemptEntity['sectionStats']) ?? undefined,
      feedback: a.feedback ?? undefined,
      releasedAt: a.released_at ?? undefined,
      status: a.status,
      dikerjakanOffline: a.offline,
    };
  });

  return { quizzes, attempts, updatedAtByKey };
}

export async function upsertQuizToSupabase(
  quiz: QuizEntity,
  authorId: string,
  baseUpdatedAt?: string
): Promise<string | null> {
  if (!supabase) return null;
  const quizId = toPgUuid(quiz.id);
  const targetMode = quiz.target?.mode || 'all';
  const classIds = normalizeUuidArray(quiz.target?.classIds || quiz.classIds);
  const studentIds = normalizeUuidArray(quiz.target?.studentIds || quiz.studentIds);

  if (baseUpdatedAt) {
    const { data: updatedRows, error: uErr } = await supabase
      .from('quizzes')
      .update({
        title: quiz.title,
        hsk_level: quiz.hskLevel,
        description: quiz.description,
        target_mode: targetMode,
        class_ids: classIds,
        student_ids: studentIds,
        time_limit_minutes: quiz.timeLimitMinutes,
        opens_at: quiz.opensAt,
        closes_at: quiz.closesAt,
        attempts_allowed: quiz.attemptsAllowed,
        passing_grade: quiz.passingGrade,
        shuffle_questions: quiz.shuffleQuestions,
        shuffle_options: quiz.shuffleOptions,
        show_answers_after: quiz.showAnswersAfter,
        allow_exit_resume: quiz.allowExitResume,
        status: quiz.status,
        ai_assisted: Boolean(quiz.aiAssisted),
        ai_run_id: quiz.aiRunId || null,
      })
      .eq('id', quizId)
      .eq('updated_at', baseUpdatedAt)
      .select('updated_at');

    if (uErr) throw new Error(uErr.message);
    if (!updatedRows || updatedRows.length === 0) {
      const { data: remote } = await supabase
        .from('quizzes')
        .select('updated_at')
        .eq('id', quizId)
        .maybeSingle();
      if (remote && remote.updated_at !== baseUpdatedAt) {
        recordConflictNotice(
          `Perubahan terbaru dari pengajar lain diterapkan untuk kuis "${quiz.title}".`
        );
        return remote.updated_at;
      }
    }
  }

  const { data: upsertedQuiz, error: qErr } = await supabase
    .from('quizzes')
    .upsert(
      {
        id: quizId,
        author_id: authorId,
        title: quiz.title,
        hsk_level: quiz.hskLevel,
        description: quiz.description,
        target_mode: targetMode,
        class_ids: classIds,
        student_ids: studentIds,
        time_limit_minutes: quiz.timeLimitMinutes,
        opens_at: quiz.opensAt,
        closes_at: quiz.closesAt,
        attempts_allowed: quiz.attemptsAllowed,
        passing_grade: quiz.passingGrade,
        shuffle_questions: quiz.shuffleQuestions,
        shuffle_options: quiz.shuffleOptions,
        show_answers_after: quiz.showAnswersAfter,
        allow_exit_resume: quiz.allowExitResume,
        status: quiz.status,
        ai_assisted: Boolean(quiz.aiAssisted),
        ai_run_id: quiz.aiRunId || null,
      },
      { onConflict: 'id' }
    )
    .select('updated_at')
    .maybeSingle();

  if (qErr) throw new Error(qErr.message);

  // Replace questions and keys cleanly for this quiz
  await supabase.from('quiz_questions').delete().eq('quiz_id', quizId);

  const qInserts = (quiz.questions || []).map((q, idx) => {
    const qId = toPgUuid(q.id || `${quizId}-q-${idx}`);
    const promptData: Record<string, unknown> = {
      type: q.type,
      stemHanzi: q.stemHanzi,
      stemPinyin: q.stemPinyin,
      sentenceChinese: q.sentenceChinese,
      sentencePinyin: q.sentencePinyin,
      fullSentenceSpeech: q.fullSentenceSpeech,
      translation: q.translation,
      ttsText: q.ttsText,
      options: q.options || [],
      arrangedWords: q.arrangedWords,
      audioAttachment: q.audioAttachment,
      replayLimit: q.replayLimit,
      points: q.points ?? 10,
      difficulty: q.difficulty,
      tags: q.tags,
      source: q.source || 'manual',
      aiRunId: q.aiRunId,
      editedFromAi: q.editedFromAi,
    };
    return {
      questionRow: {
        id: qId,
        quiz_id: quizId,
        author_id: authorId,
        order_index: idx,
        section: q.section || 'Membaca',
        question_kind: q.questionKind || 'multiple_choice',
        prompt_data: promptData as Json,
        review_status: q.reviewStatus || 'approved',
      },
      keyRow: {
        question_id: qId,
        quiz_id: quizId,
        author_id: authorId,
        correct_index: typeof q.correctIndex === 'number' ? q.correctIndex : 0,
        accepted_answers: (q.acceptedPinyin || q.arrangedWords || []) as Json,
        explanation: q.explanation || '',
      },
    };
  });

  if (qInserts.length > 0) {
    const { error: qiErr } = await supabase
      .from('quiz_questions')
      .insert(qInserts.map((x) => x.questionRow));
    if (qiErr) throw new Error(qiErr.message);

    const { error: kiErr } = await supabase
      .from('quiz_question_keys')
      .insert(qInserts.map((x) => x.keyRow));
    if (kiErr) throw new Error(kiErr.message);
  }

  return upsertedQuiz?.updated_at || null;
}

export async function softDeleteQuizInSupabase(quizId: string): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('quizzes')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', toPgUuid(quizId));
}

export interface SubmitAttemptRpcResult {
  attemptId: string;
  score: number;
  total: number;
  percentage: number;
  status: 'dinilai';
  keys: Array<{ index: number; correctIndex: number; explanation: string }>;
}

export async function submitQuizAttemptToSupabase(params: {
  localAttemptId: string;
  quizId: string;
  answers: Record<number, QuizAnswerValue>;
  flagged: number[];
  timeSpentSec: number;
  offline: boolean;
}): Promise<SubmitAttemptRpcResult | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('submit_attempt', {
    p_quiz_id: toPgUuid(params.quizId),
    p_answers: params.answers as unknown as Json,
    p_flagged: params.flagged,
    p_time_spent_sec: Math.max(0, Math.round(params.timeSpentSec)),
    p_offline: params.offline,
  });

  if (error || !data || typeof data !== 'object') {
    throw new Error(error?.message || 'Gagal mengirimkan jawaban kuis ke server.');
  }

  const res = data as unknown as SubmitAttemptRpcResult;
  withApplyingRemoteSync(() => {
    const db = getDbSnapshot();
    const updatedAttempts = db.attempts.map((a) =>
      a.id === params.localAttemptId
        ? {
            ...a,
            id: res.attemptId || a.id,
            score: res.score,
            percentage: res.percentage,
            originalScore: res.score,
            originalPercentage: res.percentage,
            status: 'dinilai' as const,
            submittedAt: a.submittedAt || new Date().toISOString(),
            revealedKeys: Array.isArray(res.keys) ? res.keys : a.revealedKeys,
          }
        : a
    );
    persistDb({ ...db, attempts: updatedAttempts });
  });

  return res;
}

export async function gradeAttemptInSupabase(attempt: AttemptEntity): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('attempts')
    .update({
      score: attempt.score,
      percentage: attempt.percentage,
      original_score: attempt.originalScore ?? attempt.score,
      original_percentage: attempt.originalPercentage ?? attempt.percentage,
      question_overrides: (attempt.questionOverrides ?? null) as Json,
      manual_adjustment: (attempt.manualAdjustment ?? null) as Json,
      section_stats: (attempt.sectionStats ?? null) as Json,
      feedback: attempt.feedback ?? null,
      released_at: attempt.releasedAt ?? null,
      status: attempt.status,
    })
    .eq('id', toPgUuid(attempt.id));
}
