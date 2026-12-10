import { beforeEach, describe, expect, it, vi } from 'vitest';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const mockState = vi.hoisted(() => ({
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  rpcImpl: null as ((fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>) | null,
  flushCalled: false,
  callOrder: [] as string[],
}));

vi.mock('../lib/sync/status', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/sync/status')>();
  return {
    ...actual,
    flushSyncOutbox: vi.fn(async () => {
      mockState.flushCalled = true;
      mockState.callOrder.push('flushSyncOutbox');
    }),
  };
});

vi.mock('../lib/supabase/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/supabase/client')>();
  return {
    ...actual,
    isSupabaseConfigured: true,
    supabase: {
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        mockState.rpcCalls.push({ fn, args });
        mockState.callOrder.push(`rpc:${fn}`);
        if (mockState.rpcImpl) {
          return mockState.rpcImpl(fn, args);
        }
        if (fn === 'live_start') {
          return {
            data: { sessionId: '99999999-9999-4999-8999-999999999999', joinCode: 'ABC123', questionCount: 5 },
            error: null,
          };
        }
        return { data: {}, error: null };
      }),
      from: vi.fn(() => ({
        update: () => ({
          eq: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
      })),
    },
  };
});

vi.mock('../store/live/supabaseLiveMappers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/live/supabaseLiveMappers')>();
  return {
    ...actual,
    fetchLiveSessionBundle: vi.fn(async (sessionId: string) => ({
      session: {
        id: sessionId,
        code: 'ABC123',
        quizId: 'mock-quiz-uuid',
        quizTitle: 'Kuis Demo',
        questionsSnapshot: [],
        teacherId: 'teacher-1',
        mode: 'individu',
        teamCount: 2,
        timePerQuestionSec: 30,
        speedBonus: true,
        leaderboardMode: 'top5',
        lateJoin: true,
        allowGuests: false,
        status: 'lobby',
        currentQuestionIndex: 0,
        paused: false,
        totalPausedMs: 0,
        extendedSeconds: 0,
        showAnswerReveal: false,
        soundEnabledByDefault: false,
        participants: {},
        responses: {},
        polls: [],
        savedToGradebook: false,
        createdAt: '2026-01-01 10:00',
        updatedAtMs: Date.now(),
      },
      rawStatus: 'lobby',
      answeredCount: 0,
      distribution: null,
      revealKey: null,
      myAnswer: null,
      leaderboard: [],
    })),
  };
});

import { toPgUuid } from '../lib/supabase/repos/shared';
import { supabaseLiveRepo, translateLiveStartError } from '../store/live/supabaseLiveRepo';

describe('supabaseLiveRepo UUID & live_start error handling', () => {
  beforeEach(() => {
    mockState.rpcCalls = [];
    mockState.rpcImpl = null;
    mockState.flushCalled = false;
    mockState.callOrder = [];
  });

  it('mengonversi sim-quiz-workplace-1 dan classId lokal ke UUID valid via toPgUuid serta flush outbox sebelum live_start', async () => {
    const session = await supabaseLiveRepo.createSession({
      quizId: 'sim-quiz-workplace-1',
      quizTitle: 'Simulasi Dunia Kerja',
      questionsSnapshot: [],
      classId: 'cls-local-1',
      teacherId: 'guru-1',
      mode: 'individu',
      timePerQuestionSec: 30,
      speedBonus: true,
      leaderboardMode: 'top5',
      lateJoin: true,
    });

    expect(mockState.flushCalled).toBe(true);
    expect(mockState.callOrder[0]).toBe('flushSyncOutbox');
    expect(mockState.callOrder[1]).toBe('rpc:live_start');

    const startCall = mockState.rpcCalls.find((c) => c.fn === 'live_start');
    expect(startCall).toBeDefined();
    expect(startCall?.args.p_quiz_id).toBe(toPgUuid('sim-quiz-workplace-1'));
    expect(String(startCall?.args.p_quiz_id)).toMatch(UUID_REGEX);
    expect(startCall?.args.p_class_id).toBe(toPgUuid('cls-local-1'));
    expect(String(startCall?.args.p_class_id)).toMatch(UUID_REGEX);
    expect(session.id).toBe('99999999-9999-4999-8999-999999999999');
  });

  it('membatalkan sesi dan melempar pesan jelas jika questionCount === 0', async () => {
    mockState.rpcImpl = async (fn) => {
      if (fn === 'live_start') {
        return {
          data: { sessionId: '88888888-8888-4888-8888-888888888888', joinCode: 'ZERO00', questionCount: 0 },
          error: null,
        };
      }
      return { data: {}, error: null };
    };

    await expect(
      supabaseLiveRepo.createSession({
        quizId: 'sim-quiz-empty',
        quizTitle: 'Kuis Kosong',
        questionsSnapshot: [],
        teacherId: 'guru-1',
        mode: 'individu',
        timePerQuestionSec: 30,
        speedBonus: true,
        leaderboardMode: 'top5',
        lateJoin: true,
      })
    ).rejects.toThrow('Kuis ini belum punya soal yang disetujui.');

    expect(mockState.rpcCalls.some((c) => c.fn === 'live_end')).toBe(true);
  });

  it('menerjemahkan error RPC live_start ke Bahasa Indonesia yang jelas', async () => {
    mockState.rpcImpl = async () => ({
      data: null,
      error: { message: 'Kuis tidak ditemukan atau bukan milik Anda.' },
    });

    await expect(
      supabaseLiveRepo.createSession({
        quizId: 'sim-quiz-workplace-1',
        quizTitle: 'Simulasi',
        questionsSnapshot: [],
        teacherId: 'guru-1',
        mode: 'individu',
        timePerQuestionSec: 30,
        speedBonus: true,
        leaderboardMode: 'top5',
        lateJoin: true,
      })
    ).rejects.toThrow('Kuis ini belum tersinkron ke server. Tunggu beberapa detik lalu coba lagi.');

    expect(translateLiveStartError('Hanya pengajar yang dapat memulai sesi Kuis Live.')).toBe(
      'Hanya akun guru yang bisa memulai Kuis Live.'
    );
    expect(translateLiveStartError('Kuis belum punya soal disetujui')).toBe(
      'Kuis ini belum punya soal yang disetujui.'
    );
    expect(translateLiveStartError('invalid input syntax for type uuid: "sim-x"')).toBe(
      'ID kuis atau kelas tidak valid untuk Kuis Live.'
    );
  });

  it('mengonversi participantId non-UUID dengan toPgUuid saat kickParticipant', async () => {
    await supabaseLiveRepo.kickParticipant('99999999-9999-4999-8999-999999999999', 'lp_local_123');
    const kickCall = mockState.rpcCalls.find((c) => c.fn === 'live_kick');
    expect(kickCall?.args.p_student_id).toBe(toPgUuid('lp_local_123'));
    expect(String(kickCall?.args.p_student_id)).toMatch(UUID_REGEX);
  });
});
