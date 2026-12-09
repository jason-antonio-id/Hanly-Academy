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
import { getAttemptVisibility } from '../../../store/selectors';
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

  const simQuizIdByRowId = new Map<string, string>();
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
      if (typeof prompt.simQuizId === 'string' && prompt.simQuizId.startsWith('sim-')) {
        simQuizIdByRowId.set(qr.quiz_id, prompt.simQuizId);
      }
      const key = options.role === 'guru' ? keysByQuestionId.get(qr.id) : undefined;
      const mappedQ: QuizQuestion = {
        id:
          typeof prompt.simOriginalId === 'string' && prompt.simOriginalId.startsWith('sim-')
            ? prompt.simOriginalId
            : qr.id,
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
      const resolvedQuizId = simQuizIdByRowId.get(qr.quiz_id) || qr.quiz_id;
      const arr = questionsByQuiz.get(resolvedQuizId) || questionsByQuiz.get(qr.quiz_id) || [];
      arr.push(mappedQ);
      questionsByQuiz.set(qr.quiz_id, arr);
    }
  }

  const updatedAtByKey: Record<string, string> = {};
  const quizzes: QuizEntity[] = quizRows.map((row) => {
    const resolvedId = simQuizIdByRowId.get(row.id) || row.id;
    updatedAtByKey[`quiz:${resolvedId}`] = row.updated_at;
    const mode: TargetSpec['mode'] =
      row.target_mode === 'classes' || row.target_mode === 'students' ? row.target_mode : 'all';
    return {
      id: resolvedId,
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

  // Batch fetch attempts (students read via release-gating RPC so unreleased scores/keys are never exposed)
  const quizById = new Map(quizzes.map((q) => [toPgUuid(q.id), q]));
  let attempts: AttemptEntity[] = [];

  if (options.role === 'siswa') {
    const { data: safeRows, error: safeErr } = await supabase.rpc('get_student_attempts_safe', {
      p_limit: 200,
    });
    if (!safeErr && Array.isArray(safeRows)) {
      attempts = (safeRows as Array<Record<string, unknown>>).map((a) => {
        const id = String(a.id || '');
        const updatedAt = String(a.updated_at || '');
        if (id && updatedAt) updatedAtByKey[`attempt:${id}`] = updatedAt;
        const revealedKeysRaw = Array.isArray(a.revealed_keys)
          ? (a.revealed_keys as AttemptEntity['revealedKeys'])
          : undefined;
        return {
          id,
          quizId: simQuizIdByRowId.get(String(a.quiz_id || '')) || String(a.quiz_id || ''),
          studentId: String(a.student_id || ''),
          startedAt: String(a.started_at || ''),
          deadlineAt: String(a.deadline_at || ''),
          submittedAt: typeof a.submitted_at === 'string' ? a.submitted_at : undefined,
          answers: (a.answers && typeof a.answers === 'object' ? a.answers : {}) as Record<
            number,
            QuizAnswerValue
          >,
          flagged: Array.isArray(a.flagged) ? (a.flagged as number[]) : [],
          timeSpentSec: typeof a.time_spent_sec === 'number' ? a.time_spent_sec : 0,
          score: typeof a.score === 'number' ? a.score : 0,
          percentage: typeof a.percentage === 'number' ? a.percentage : 0,
          originalScore: typeof a.original_score === 'number' ? a.original_score : undefined,
          originalPercentage:
            typeof a.original_percentage === 'number' ? a.original_percentage : undefined,
          questionOverrides:
            (a.question_overrides as unknown as AttemptEntity['questionOverrides']) ?? undefined,
          manualAdjustment:
            (a.manual_adjustment as unknown as AttemptEntity['manualAdjustment']) ?? undefined,
          sectionStats: (a.section_stats as unknown as AttemptEntity['sectionStats']) ?? undefined,
          feedback: typeof a.feedback === 'string' ? a.feedback : undefined,
          releasedAt: typeof a.released_at === 'string' ? a.released_at : undefined,
          status: (a.status as AttemptEntity['status']) || 'dikirim',
          dikerjakanOffline: Boolean(a.offline),
          revealedKeys:
            revealedKeysRaw && revealedKeysRaw.length > 0 ? revealedKeysRaw : undefined,
        };
      });
    } else {
      const { data: attemptRows } = await supabase
        .from('attempts')
        .select('*')
        .eq('student_id', options.userId)
        .order('updated_at', { ascending: false })
        .limit(200);
      attempts = (attemptRows || []).map((a) => {
        updatedAtByKey[`attempt:${a.id}`] = a.updated_at;
        const quiz = quizById.get(a.quiz_id);
        const mapped: AttemptEntity = {
          id: a.id,
          quizId: simQuizIdByRowId.get(a.quiz_id) || a.quiz_id,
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
          questionOverrides:
            (a.question_overrides as unknown as AttemptEntity['questionOverrides']) ?? undefined,
          manualAdjustment:
            (a.manual_adjustment as unknown as AttemptEntity['manualAdjustment']) ?? undefined,
          sectionStats: (a.section_stats as unknown as AttemptEntity['sectionStats']) ?? undefined,
          feedback: a.feedback ?? undefined,
          releasedAt: a.released_at ?? undefined,
          status: a.status,
          dikerjakanOffline: a.offline,
        };
        const vis = getAttemptVisibility(mapped, quiz);
        if (!vis.canSeeScore) {
          return {
            ...mapped,
            score: 0,
            percentage: 0,
            originalScore: undefined,
            originalPercentage: undefined,
            questionOverrides: undefined,
            manualAdjustment: undefined,
            sectionStats: undefined,
            feedback: undefined,
            releasedAt: undefined,
          };
        }
        if (!vis.canSeeReview) {
          return {
            ...mapped,
            questionOverrides: undefined,
            sectionStats: undefined,
          };
        }
        return mapped;
      });
    }
  } else {
    let aQuery = supabase
      .from('attempts')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(200);
    if (quizIds.length > 0) {
      aQuery = aQuery.in('quiz_id', quizIds);
    }
    const { data: attemptRows } = await aQuery;
    attempts = (attemptRows || []).map((a) => {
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
        questionOverrides:
          (a.question_overrides as unknown as AttemptEntity['questionOverrides']) ?? undefined,
        manualAdjustment:
          (a.manual_adjustment as unknown as AttemptEntity['manualAdjustment']) ?? undefined,
        sectionStats: (a.section_stats as unknown as AttemptEntity['sectionStats']) ?? undefined,
        feedback: a.feedback ?? undefined,
        releasedAt: a.released_at ?? undefined,
        status: a.status,
        dikerjakanOffline: a.offline,
      };
    });
  }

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
      ...(quiz.id.startsWith('sim-') && idx === 0 ? { simQuizId: quiz.id } : {}),
      ...(q.id && q.id.startsWith('sim-') ? { simOriginalId: q.id } : {}),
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

  // Touch updated_at AFTER questions and keys are written so Realtime subscribers always read complete quiz
  const { data: finalized } = await supabase
    .from('quizzes')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', quizId)
    .select('updated_at')
    .maybeSingle();

  return finalized?.updated_at || upsertedQuiz?.updated_at || null;
}

export async function softDeleteQuizInSupabase(quizId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('quizzes')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', toPgUuid(quizId));
  if (error) throw new Error(error.message);
}

export async function deleteAllGuruQuizzesInSupabase(guruId: string): Promise<void> {
  if (!supabase || !guruId) return;
  const { data: quizzes, error: qFetchErr } = await supabase
    .from('quizzes')
    .select('id')
    .eq('author_id', guruId);
  if (qFetchErr) {
    throw new Error(`Gagal membaca daftar kuis: ${qFetchErr.message}`);
  }
  const quizIds = (quizzes || []).map((q) => q.id);
  if (quizIds.length > 0) {
    const { error: attErr } = await supabase
      .from('attempts')
      .delete()
      .in('quiz_id', quizIds);
    if (attErr) {
      throw new Error(`Gagal menghapus riwayat percobaan kuis: ${attErr.message}`);
    }

    const { error: keyErr } = await supabase
      .from('quiz_question_keys')
      .delete()
      .in('quiz_id', quizIds);
    if (keyErr) {
      throw new Error(`Gagal menghapus kunci soal kuis: ${keyErr.message}`);
    }

    const { error: qqErr } = await supabase
      .from('quiz_questions')
      .delete()
      .in('quiz_id', quizIds);
    if (qqErr) {
      throw new Error(`Gagal menghapus butir soal kuis: ${qqErr.message}`);
    }
  }

  const { error: qDelErr } = await supabase.from('quizzes').delete().eq('author_id', guruId);
  if (qDelErr) {
    throw new Error(`Gagal menghapus kuis: ${qDelErr.message}`);
  }
}

export interface SubmitAttemptRpcResult {
  attemptId: string;
  score: number | null;
  total: number | null;
  percentage: number | null;
  status: 'dikirim' | 'dinilai';
  releasedAt?: string | null;
  keys: Array<{
    index: number;
    correctIndex: number;
    explanation: string;
    acceptedAnswers?: string[];
  }>;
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
  const isGradedAndVisible =
    (res.status === 'dinilai' || (!res.status && typeof res.score === 'number')) &&
    typeof res.score === 'number' &&
    typeof res.percentage === 'number';
  withApplyingRemoteSync(() => {
    const db = getDbSnapshot();
    const updatedAttempts = db.attempts.map((a) =>
      a.id === params.localAttemptId
        ? {
            ...a,
            id: res.attemptId || a.id,
            score: isGradedAndVisible ? (res.score as number) : 0,
            percentage: isGradedAndVisible ? (res.percentage as number) : 0,
            originalScore: isGradedAndVisible ? (res.score as number) : undefined,
            originalPercentage: isGradedAndVisible ? (res.percentage as number) : undefined,
            status: res.status || (isGradedAndVisible ? ('dinilai' as const) : ('dikirim' as const)),
            releasedAt: res.releasedAt ?? (isGradedAndVisible ? new Date().toISOString() : undefined),
            submittedAt: a.submittedAt || new Date().toISOString(),
            revealedKeys:
              Array.isArray(res.keys) && res.keys.length > 0 ? res.keys : a.revealedKeys,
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
