import { supabase } from '../../lib/supabase/client';
import type { Json } from '../../lib/supabase/database.types';
import { toPgUuid } from '../../lib/supabase/repos/shared';
import { flushSyncOutbox } from '../../lib/sync/status';
import type {
  LiveParticipant,
  LivePollChoice,
  LivePollEntity,
  LivePresenceEntry,
  LiveResponseEntity,
  LiveSessionEntity,
} from '../wave2Types';
import type {
  CreateLiveSessionInput,
  JoinLiveSessionInput,
  LiveRepo,
  SubmitLiveResponseInput,
} from './types';
import {
  fetchLiveSessionBundle,
  getLiveServerNowMs,
  hydrateSessionEntity,
  RawLiveSessionRow,
  updateClockOffset,
} from './supabaseLiveMappers';

export type { LiveSessionDetailBundle } from './supabaseLiveMappers';
export { fetchLiveSessionBundle, getLiveServerNowMs } from './supabaseLiveMappers';

export function translateLiveStartError(rawMessage?: string | null): string {
  const raw = (rawMessage || '').trim();
  if (!raw) return 'Gagal memulai sesi Kuis Live di server.';
  if (/kuis tidak ditemukan|bukan milik anda/i.test(raw)) {
    return 'Kuis ini belum tersinkron ke server. Tunggu beberapa detik lalu coba lagi.';
  }
  if (/hanya pengajar|hanya guru|is_guru/i.test(raw)) {
    return 'Hanya akun guru yang bisa memulai Kuis Live.';
  }
  if (/tanpa soal|belum punya soal|disetujui|no approved|review_status/i.test(raw)) {
    return 'Kuis ini belum punya soal yang disetujui.';
  }
  if (/invalid input syntax for type uuid/i.test(raw)) {
    return 'ID kuis atau kelas tidak valid untuk Kuis Live.';
  }
  return raw;
}

export const supabaseLiveRepo: LiveRepo = {
  async createSession(input: CreateLiveSessionInput): Promise<LiveSessionEntity> {
    if (!supabase) throw new Error('Supabase belum dikonfigurasi.');

    await flushSyncOutbox().catch(() => undefined);

    const settingsPayload: Json = {
      mode: input.mode,
      teamCount: input.teamCount || 2,
      questionDurationS: input.timePerQuestionSec || 30,
      speedBonus: input.speedBonus,
      showLeaderboard: input.leaderboardMode !== 'off',
      allowLateJoin: input.lateJoin,
    };

    const { data, error } = await supabase.rpc('live_start', {
      p_quiz_id: toPgUuid(input.quizId),
      p_class_id: input.classId ? toPgUuid(input.classId) : null,
      p_settings: settingsPayload,
    });
    if (error || !data || typeof data !== 'object') {
      throw new Error(translateLiveStartError(error?.message));
    }
    const res = data as { sessionId?: string; questionCount?: number };
    if (!res.sessionId) throw new Error('ID sesi Kuis Live tidak ditemukan.');
    if (typeof res.questionCount === 'number' && res.questionCount === 0) {
      await supabase.rpc('live_end', { p_session_id: res.sessionId }).then(() => undefined, () => undefined);
      throw new Error('Kuis ini belum punya soal yang disetujui.');
    }
    const bundle = await fetchLiveSessionBundle(res.sessionId);
    if (!bundle.session) throw new Error('Gagal memuat sesi Kuis Live.');
    return bundle.session;
  },

  async getSession(sessionId: string): Promise<LiveSessionEntity | null> {
    const bundle = await fetchLiveSessionBundle(sessionId);
    return bundle.session;
  },

  async listSessions(): Promise<LiveSessionEntity[]> {
    if (!supabase) return [];
    const { data } = await supabase
      .from('live_sessions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);
    return (data || []).map((row) =>
      hydrateSessionEntity({
        row: row as RawLiveSessionRow,
        questions: [],
        participants: [],
      })
    );
  },

  async findSessionByCode(code: string): Promise<LiveSessionEntity | null> {
    if (!supabase) return null;
    const clean = code.trim().toUpperCase();
    if (!clean) return null;
    const { data } = await supabase
      .from('live_sessions')
      .select('id')
      .ilike('join_code', clean)
      .neq('status', 'ended')
      .maybeSingle();
    if (!data?.id) return null;
    return this.getSession(data.id);
  },

  async updateSession(sessionId, patch): Promise<LiveSessionEntity | null> {
    if (!supabase) return null;
    if (patch.status === 'ended') {
      await supabase.rpc('live_end', { p_session_id: sessionId });
    } else if (patch.showAnswerReveal === true) {
      await supabase.rpc('live_reveal', {
        p_session_id: sessionId,
        p_show_leaderboard: false,
      });
    } else if (
      patch.currentQuestionIndex !== undefined ||
      patch.status === 'running'
    ) {
      await supabase.rpc('live_next', {
        p_session_id: sessionId,
        p_target_index: patch.currentQuestionIndex ?? null,
      });
    } else if (patch.extendSec && patch.extendSec > 0) {
      await supabase.rpc('live_extend', {
        p_session_id: sessionId,
        p_seconds: patch.extendSec,
      });
    } else if (patch.paused !== undefined) {
      await supabase.rpc('live_pause', {
        p_session_id: sessionId,
        p_paused: patch.paused,
      });
    } else if (patch.savedToGradebook !== undefined) {
      const { data: current } = await supabase
        .from('live_sessions')
        .select('settings')
        .eq('id', sessionId)
        .maybeSingle();
      const curSettings =
        current?.settings && typeof current.settings === 'object'
          ? (current.settings as Record<string, unknown>)
          : {};
      await supabase
        .from('live_sessions')
        .update({
          settings: { ...curSettings, savedToGradebook: patch.savedToGradebook } as Json,
        })
        .eq('id', sessionId);
    }
    return this.getSession(sessionId);
  },

  subscribeSession(sessionId, cb): () => void {
    if (!supabase) return () => {};
    let active = true;
    const refresh = async () => {
      const s = await this.getSession(sessionId).catch(() => null);
      if (active) cb(s);
    };
    void refresh();

    const ch = supabase
      .channel(`live-session-${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_sessions', filter: `id=eq.${sessionId}` },
        () => void refresh()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_participants',
          filter: `session_id=eq.${sessionId}`,
        },
        () => void refresh()
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'live_answers',
          filter: `session_id=eq.${sessionId}`,
        },
        () => void refresh()
      )
      .subscribe();

    return () => {
      active = false;
      void supabase?.removeChannel(ch);
    };
  },

  async joinParticipant(input: JoinLiveSessionInput): Promise<LiveParticipant> {
    if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
    const { data: sess } = await supabase
      .from('live_sessions')
      .select('join_code')
      .eq('id', input.sessionId)
      .maybeSingle();
    if (!sess?.join_code) throw new Error('Sesi Kuis Live tidak ditemukan.');

    const { data, error } = await supabase.rpc('live_join', {
      p_code: sess.join_code,
      p_display_name: input.displayName.trim() || null,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Gagal bergabung ke sesi Kuis Live.');
    }
    const res = data as { serverNow?: string };
    updateClockOffset(res.serverNow);

    const uid = input.studentId || 'me';
    return {
      id: uid,
      studentId: uid,
      displayName: input.displayName.trim() || 'Peserta',
      joinedAtMs: Date.now(),
      score: 0,
      correctCount: 0,
      streak: 0,
      lastActiveAtMs: Date.now(),
    };
  },

  async kickParticipant(sessionId: string, participantId: string): Promise<void> {
    if (!supabase) return;
    await supabase.rpc('live_kick', {
      p_session_id: sessionId,
      p_student_id: toPgUuid(participantId),
    });
  },

  async submitResponse(
    input: SubmitLiveResponseInput
  ): Promise<{ accepted: boolean; response: LiveResponseEntity }> {
    if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
    const { data, error } = await supabase.rpc('live_submit_answer', {
      p_session_id: input.sessionId,
      p_question_index: input.questionIndex,
      p_choice: input.selectedIndex,
    });
    if (error) {
      throw new Error(error.message || 'Gagal mengirim jawaban Kuis Live.');
    }
    const res = (data || {}) as { accepted?: boolean };
    return {
      accepted: res.accepted !== false,
      response: {
        id: `${input.sessionId}_${input.questionIndex}_${input.participantId}`,
        sessionId: input.sessionId,
        questionIndex: input.questionIndex,
        participantId: input.participantId,
        selectedIndex: input.selectedIndex,
        isCorrect: false,
        answeredAtMs: getLiveServerNowMs(),
        elapsedMs: 0,
        pointsAwarded: 0,
      },
    };
  },

  async setPoll(sessionId: string, questionIndex: number, prompt: string): Promise<LivePollEntity> {
    if (!supabase) {
      return {
        id: `${sessionId}-poll-${questionIndex}`,
        questionIndex,
        prompt,
        active: true,
        createdAtMs: Date.now(),
        votes: {},
      };
    }
    const { data, error } = await supabase.rpc('live_set_poll', {
      p_session_id: sessionId,
      p_question_index: questionIndex,
      p_prompt: prompt,
      p_active: true,
    });
    if (error || !data || typeof data !== 'object') {
      throw new Error(error?.message || 'Gagal membuka quick poll.');
    }
    return data as unknown as LivePollEntity;
  },

  async closePoll(sessionId: string): Promise<void> {
    if (!supabase) return;
    await supabase.rpc('live_set_poll', {
      p_session_id: sessionId,
      p_question_index: 0,
      p_prompt: '',
      p_active: false,
    });
  },

  async submitPollVote(
    sessionId: string,
    pollId: string,
    _participantId: string,
    choice: LivePollChoice
  ): Promise<void> {
    if (!supabase) return;
    await supabase.rpc('live_vote_poll', {
      p_session_id: sessionId,
      p_poll_id: pollId,
      p_choice: choice,
    });
  },

  async updatePresence(entry: Omit<LivePresenceEntry, 'lastSeenAtMs'>): Promise<void> {
    if (!supabase) return;
    await supabase
      .from('live_participants')
      .update({ last_seen: new Date().toISOString() })
      .eq('session_id', entry.sessionId)
      .eq('student_id', toPgUuid(entry.participantId));
  },

  subscribePresence(sessionId: string, cb: (entries: LivePresenceEntry[]) => void): () => void {
    if (!supabase) return () => {};
    let active = true;
    const ch = supabase.channel(`session:${sessionId}`, {
      config: { presence: { key: sessionId } },
    });

    const syncFromParticipants = async () => {
      const { data } = await supabase!
        .from('live_participants')
        .select('student_id, display_name, last_seen, kicked')
        .eq('session_id', sessionId)
        .eq('kicked', false);
      if (!active) return;
      cb(
        (data || []).map((p) => ({
          sessionId,
          participantId: p.student_id,
          displayName: p.display_name,
          role: 'siswa' as const,
          lastSeenAtMs: Date.parse(p.last_seen) || Date.now(),
          status: 'active' as const,
        }))
      );
    };

    void syncFromParticipants();
    ch.on('presence', { event: 'sync' }, () => void syncFromParticipants())
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_participants', filter: `session_id=eq.${sessionId}` },
        () => void syncFromParticipants()
      )
      .subscribe();

    return () => {
      active = false;
      void supabase?.removeChannel(ch);
    };
  },

  subscribeLeaderboard(sessionId, cb): () => void {
    if (!supabase) return () => {};
    let active = true;
    const refresh = async () => {
      const bundle = await fetchLiveSessionBundle(sessionId).catch(() => null);
      if (active && bundle) {
        cb(bundle.leaderboard, bundle.session);
      }
    };
    void refresh();

    const ch = supabase
      .channel(`live-lb-${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_sessions', filter: `id=eq.${sessionId}` },
        () => void refresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_participants', filter: `session_id=eq.${sessionId}` },
        () => void refresh()
      )
      .subscribe();

    return () => {
      active = false;
      void supabase?.removeChannel(ch);
    };
  },

  getServerNowMs(): number {
    return getLiveServerNowMs();
  },
};
