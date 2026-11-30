import { supabase } from '../../lib/supabase/client';
import type { Json } from '../../lib/supabase/database.types';
import type {
  LiveLeaderboardRow,
  LiveParticipant,
  LivePollEntity,
  LiveResponseEntity,
  LiveSessionEntity,
} from '../wave2Types';
import type { QuizQuestion } from '../../types';

let serverClockOffsetMs = 0;

export function updateClockOffset(serverNowIso?: string | null): void {
  if (!serverNowIso) return;
  const parsed = Date.parse(serverNowIso);
  if (Number.isFinite(parsed)) {
    serverClockOffsetMs = parsed - Date.now();
  }
}

export function getLiveServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

export interface RawLiveSessionRow {
  id: string;
  class_id: string | null;
  quiz_id: string | null;
  quiz_title: string;
  host_id: string;
  join_code: string;
  status: 'lobby' | 'question' | 'reveal' | 'leaderboard' | 'ended';
  current_index: number;
  question_started_at: string | null;
  question_duration_s: number;
  paused_remaining_ms: number | null;
  settings: Json;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapSupabaseStatus(
  status: RawLiveSessionRow['status']
): LiveSessionEntity['status'] {
  if (status === 'lobby' || status === 'ended') return status;
  return 'running';
}

export function hydrateSessionEntity(params: {
  row: RawLiveSessionRow;
  questions: QuizQuestion[];
  participants: Array<{
    student_id: string;
    display_name: string;
    team: string;
    joined_at: string;
    last_seen: string;
    kicked: boolean;
  }>;
  leaderboardRows?: Array<{
    studentId: string;
    displayName: string;
    team?: string;
    totalPoints: number;
    correctCount: number;
    answeredCount: number;
  }>;
  myAnswers?: Array<{
    student_id: string;
    question_index: number;
    choice: number;
    is_correct: boolean;
    points: number;
    answered_at: string;
  }>;
}): LiveSessionEntity {
  const settings = (params.row.settings && typeof params.row.settings === 'object'
    ? params.row.settings
    : {}) as Record<string, unknown>;

  const lbMap = new Map(
    (params.leaderboardRows || []).map((r) => [r.studentId, r])
  );

  const participantsRecord: Record<string, LiveParticipant> = {};
  for (const p of params.participants) {
    const lb = lbMap.get(p.student_id);
    participantsRecord[p.student_id] = {
      id: p.student_id,
      studentId: p.student_id,
      displayName: p.display_name,
      teamId: p.team || undefined,
      teamName: p.team || undefined,
      joinedAtMs: Date.parse(p.joined_at) || Date.now(),
      score: lb?.totalPoints ?? 0,
      correctCount: lb?.correctCount ?? 0,
      streak: 0,
      lastActiveAtMs: Date.parse(p.last_seen) || Date.now(),
      kicked: p.kicked,
    };
  }

  const responsesRecord: Record<string, LiveResponseEntity> = {};
  for (const ans of params.myAnswers || []) {
    const id = `${params.row.id}_${ans.question_index}_${ans.student_id}`;
    responsesRecord[id] = {
      id,
      sessionId: params.row.id,
      questionIndex: ans.question_index,
      participantId: ans.student_id,
      selectedIndex: ans.choice,
      isCorrect: ans.is_correct,
      answeredAtMs: Date.parse(ans.answered_at) || Date.now(),
      elapsedMs: 0,
      pointsAwarded: ans.points,
    };
  }

  const mode = settings.mode === 'tim' ? 'tim' : 'individu';
  const showAnswerReveal =
    params.row.status === 'reveal' || params.row.status === 'leaderboard';
  const rawActivePoll =
    settings.activePoll && typeof settings.activePoll === 'object'
      ? (settings.activePoll as LivePollEntity)
      : null;
  const polls: LivePollEntity[] = rawActivePoll && rawActivePoll.id ? [rawActivePoll] : [];
  const activePollId =
    rawActivePoll && rawActivePoll.id && rawActivePoll.active ? rawActivePoll.id : undefined;

  return {
    id: params.row.id,
    code: params.row.join_code,
    quizId: params.row.quiz_id || '',
    quizTitle: params.row.quiz_title,
    questionsSnapshot: params.questions,
    classId: params.row.class_id || undefined,
    teacherId: params.row.host_id,
    mode,
    teamCount: Number(settings.teamCount || 2),
    timePerQuestionSec: params.row.question_duration_s,
    speedBonus: settings.speedBonus !== false,
    leaderboardMode: settings.showLeaderboard === false ? 'off' : 'top5',
    lateJoin: settings.allowLateJoin !== false,
    allowGuests: false,
    status: mapSupabaseStatus(params.row.status),
    currentQuestionIndex: params.row.current_index,
    questionStartedAtServerMs: params.row.question_started_at
      ? Date.parse(params.row.question_started_at)
      : undefined,
    paused: params.row.paused_remaining_ms !== null,
    pausedRemainingMs:
      typeof params.row.paused_remaining_ms === 'number'
        ? params.row.paused_remaining_ms
        : undefined,
    totalPausedMs: 0,
    extendedSeconds: 0,
    showAnswerReveal,
    soundEnabledByDefault: false,
    participants: participantsRecord,
    responses: responsesRecord,
    activePollId,
    polls,
    savedToGradebook: Boolean(settings.savedToGradebook),
    createdAt: params.row.created_at,
    updatedAtMs: Date.parse(params.row.updated_at) || Date.now(),
  };
}

export interface LiveSessionDetailBundle {
  session: LiveSessionEntity | null;
  rawStatus: RawLiveSessionRow['status'] | null;
  answeredCount: number;
  distribution: Record<string, number> | null;
  revealKey: { correctIndex: number; explanation: string } | null;
  myAnswer: { choice: number; isCorrect: boolean; points: number } | null;
  leaderboard: LiveLeaderboardRow[];
}

export async function fetchLiveSessionBundle(
  sessionId: string
): Promise<LiveSessionDetailBundle> {
  if (!supabase) {
    return {
      session: null,
      rawStatus: null,
      answeredCount: 0,
      distribution: null,
      revealKey: null,
      myAnswer: null,
      leaderboard: [],
    };
  }

  const [{ data: row }, { data: qRows }, { data: pRows }, { data: lbData }, { data: ansRows }] =
    await Promise.all([
      supabase.from('live_sessions').select('*').eq('id', sessionId).maybeSingle(),
      supabase
        .from('live_session_questions')
        .select('question_index, prompt_data')
        .eq('session_id', sessionId)
        .order('question_index', { ascending: true }),
      supabase
        .from('live_participants')
        .select('student_id, display_name, team, joined_at, last_seen, kicked')
        .eq('session_id', sessionId),
      supabase.rpc('live_leaderboard', { p_session_id: sessionId }),
      supabase
        .from('live_answers')
        .select('student_id, question_index, choice, is_correct, points, answered_at')
        .eq('session_id', sessionId),
    ]);

  if (!row) {
    return {
      session: null,
      rawStatus: null,
      answeredCount: 0,
      distribution: null,
      revealKey: null,
      myAnswer: null,
      leaderboard: [],
    };
  }

  const lbObj = (lbData && typeof lbData === 'object' ? lbData : {}) as {
    rows?: Array<{
      studentId: string;
      displayName: string;
      team?: string;
      totalPoints: number;
      correctCount: number;
      answeredCount: number;
    }>;
    counts?: { answeredCount?: number; distribution?: Record<string, number> | null };
    revealKey?: { correctIndex: number; explanation: string } | null;
    myAnswer?: { choice: number; isCorrect: boolean; points: number } | null;
    serverNow?: string;
  };

  updateClockOffset(lbObj.serverNow);

  const questions: QuizQuestion[] = (qRows || []).map((qr) => {
    const p = (qr.prompt_data && typeof qr.prompt_data === 'object'
      ? qr.prompt_data
      : {}) as Record<string, unknown>;
    const isCurrentReveal =
      lbObj.revealKey && qr.question_index === row.current_index;
    return {
      id: typeof p.id === 'string' ? p.id : `lq-${qr.question_index}`,
      section: (p.section as QuizQuestion['section']) || 'Membaca',
      type: String(p.type || 'Pilihan Ganda'),
      questionKind: (p.questionKind as QuizQuestion['questionKind']) || 'multiple_choice',
      sentenceChinese: String(p.sentenceChinese || ''),
      sentencePinyin: String(p.sentencePinyin || ''),
      ttsText: typeof p.ttsText === 'string' ? p.ttsText : undefined,
      translation: String(p.translation || ''),
      options: Array.isArray(p.options)
        ? (p.options as QuizQuestion['options'])
        : [],
      correctIndex: isCurrentReveal ? lbObj.revealKey!.correctIndex : -1,
      points: Number(p.points || 10),
      explanation: isCurrentReveal ? lbObj.revealKey!.explanation : '',
    };
  });

  const session = hydrateSessionEntity({
    row: row as RawLiveSessionRow,
    questions,
    participants: pRows || [],
    leaderboardRows: lbObj.rows || [],
    myAnswers: ansRows || [],
  });

  const leaderboard: LiveLeaderboardRow[] = (lbObj.rows || []).map((r, idx) => ({
    rank: idx + 1,
    participantId: r.studentId,
    displayName: r.displayName,
    teamName: r.team || undefined,
    score: r.totalPoints,
    correctCount: r.correctCount,
  }));

  return {
    session,
    rawStatus: row.status as RawLiveSessionRow['status'],
    answeredCount: Number(lbObj.counts?.answeredCount || 0),
    distribution: lbObj.counts?.distribution || null,
    revealKey: lbObj.revealKey || null,
    myAnswer: lbObj.myAnswer || null,
    leaderboard,
  };
}
