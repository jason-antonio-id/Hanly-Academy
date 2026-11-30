// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createEmptyDatabase, getDbSnapshot, persistDb } from '../store/persistence';
import { addFlashcard, reviewFlashcard } from '../store/flashcards';
import { resolveReviewQuestions } from '../components/quiz/quizReviewHelpers';
import { buildDiffMutations } from '../lib/supabase/repos/syncDiff';
import { computeRemainingTimeMs } from '../store/live/utils';
import { cleanJoinCode } from '../components/live/LiveQuizSubcards';
import {
  LiveEndedPodiumView,
  LiveKickedNotice,
  LiveLobbyView,
} from '../components/live/LiveStudentViews';
import type { User } from '../types';
import type { LiveParticipant, LiveSessionEntity } from '../store/types';

let mockUser: User | null = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    authLoading: false,
    isConfigured: true,
    needsOnboarding: false,
  }),
}));

import { TargetPicker } from '../components/TargetPicker';
import { GuruWaitlistScreen } from '../screens/GuruWaitlistScreen';

describe('Supabase Data Layer, SM-2, Quiz Keys, TargetPicker, Kuis Live & Waitlist Admin', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUser = null;
    persistDb(createEmptyDatabase());
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('computes SM-2 intervals accurately and resets repetition when rated 0 (Lagi)', () => {
    const card = addFlashcard({
      studentId: 'stu-1',
      type: 'kosakata',
      hanzi: '学习',
      pinyin: 'xuéxí',
      meaning: 'belajar',
      example: '我每天学习汉语。',
    });

    reviewFlashcard(card.id, 3);
    const afterFirst = getDbSnapshot().flashcards?.[0];
    expect(afterFirst?.repetition).toBe(1);
    expect(afterFirst?.intervalDays).toBeGreaterThanOrEqual(1);

    reviewFlashcard(card.id, 0);
    const afterAgain = getDbSnapshot().flashcards?.[0];
    expect(afterAgain?.repetition).toBe(0);
    expect(afterAgain?.intervalDays).toBe(0);
  });

  it('hides quiz answer keys for students until server revealedKeys are attached', () => {
    const studentQuestions = [
      {
        id: 'q1',
        section: 'Membaca' as const,
        type: 'Pilihan Ganda' as const,
        sentenceChinese: '你好',
        sentencePinyin: 'Nǐ hǎo',
        options: [{ text: 'Halo', pinyin: '' }, { text: 'Terima kasih', pinyin: '' }],
        correctIndex: -1,
        explanation: '',
        source: 'ai' as const,
        reviewStatus: 'approved' as const,
      },
      {
        id: 'q2',
        section: 'Membaca' as const,
        type: 'Pilihan Ganda' as const,
        sentenceChinese: '谢谢',
        sentencePinyin: 'Xièxie',
        options: [{ text: 'Maaf', pinyin: '' }, { text: 'Terima kasih', pinyin: '' }],
        correctIndex: -1,
        explanation: '',
        source: 'ai' as const,
        reviewStatus: 'draft' as const,
      },
    ];

    const locked = resolveReviewQuestions(studentQuestions, 'siswa', undefined);
    expect(locked).toHaveLength(1);
    expect(locked[0].correctIndex).toBe(-1);

    const unlocked = resolveReviewQuestions(studentQuestions, 'siswa', [
      { index: 0, correctIndex: 0, explanation: '你好 berarti Halo.' },
    ]);
    expect(unlocked[0].correctIndex).toBe(0);
    expect(unlocked[0].explanation).toBe('你好 berarti Halo.');
  });

  it('orders causal outbox diff mutations with classes before dependent attempts', () => {
    const prev = createEmptyDatabase();
    const next = createEmptyDatabase();
    const teacherUser: User = {
      id: 'guru-1',
      teacherId: 'guru-1',
      name: 'Guru Satu',
      email: 'guru@example.test',
      role: 'guru',
      avatarInitials: 'GS',
    };
    next.classes = [
      {
        id: 'cls-1',
        code: 'HSK1-A',
        name: 'Kelas Pagi',
        level: 'HSK 1',
        educationLevel: 'mahasiswa',
        teacherId: 'guru-1',
        scheduleText: 'Senin 09:00',
        recurrence: { days: [1], start: '09:00', end: '10:30' },
        meetingLink: '',
        status: 'aktif',
        studentIds: ['stu-1'],
        capacity: 25,
        progress: { done: 0, total: 10 },
      },
    ];
    next.attempts = [
      {
        id: 'att-1',
        quizId: 'quiz-1',
        studentId: 'stu-1',
        startedAt: '2026-11-28T01:00:00Z',
        deadlineAt: '2026-11-28T01:30:00Z',
        answers: {},
        flagged: [],
        timeSpentSec: 0,
        score: 0,
        percentage: 0,
        status: 'berjalan',
      },
    ];

    const mutations = buildDiffMutations(prev, next, teacherUser, {});
    expect(mutations.map((m) => m.collection)).toEqual(['class', 'attempt']);
  });

  it('scopes TargetPicker students strictly to classes owned by the current teacher', () => {
    const db = createEmptyDatabase();
    db.students = [
      {
        id: 'stu-a',
        name: 'Siswa Kelas A',
        hanzi: '',
        email: 'a@example.test',
        nim: '',
        univ: 'UI',
        city: '',
        hskLevel: 'HSK 1',
        avatarInitials: 'SA',
        createdAt: '2026-11-01',
      },
      {
        id: 'stu-other',
        name: 'Siswa Guru Lain',
        hanzi: '',
        email: 'b@example.test',
        nim: '',
        univ: 'ITB',
        city: '',
        hskLevel: 'HSK 2',
        avatarInitials: 'SG',
        createdAt: '2026-11-01',
      },
    ];
    db.classes = [
      {
        id: 'cls-mine',
        code: 'CLS-1',
        name: 'Kelas Saya',
        level: 'HSK 1',
        educationLevel: 'mahasiswa',
        teacherId: 'guru-1',
        scheduleText: '',
        recurrence: { days: [1], start: '09:00', end: '10:30' },
        meetingLink: '',
        status: 'aktif',
        studentIds: ['stu-a'],
        capacity: 20,
        progress: { done: 0, total: 8 },
      },
      {
        id: 'cls-other',
        code: 'CLS-2',
        name: 'Kelas Guru Lain',
        level: 'HSK 2',
        educationLevel: 'mahasiswa',
        teacherId: 'guru-2',
        scheduleText: '',
        recurrence: { days: [2], start: '10:00', end: '11:30' },
        meetingLink: '',
        status: 'aktif',
        studentIds: ['stu-other'],
        capacity: 20,
        progress: { done: 0, total: 8 },
      },
    ];
    persistDb(db);
    mockUser = {
      id: 'guru-1',
      teacherId: 'guru-1',
      name: 'Guru Satu',
      email: 'guru1@example.test',
      role: 'guru',
      avatarInitials: 'GS',
    };

    const { container } = render(
      <MemoryRouter>
        <TargetPicker
          value={{ mode: 'students', classIds: [], studentIds: [] }}
          onChange={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(container.textContent).toContain('Siswa Kelas A');
    expect(container.textContent).not.toContain('Siswa Guru Lain');
  });

  it('handles Kuis Live join code normalization, pausedRemainingMs timer freeze, and student live views', () => {
    expect(cleanJoinCode('  ab-9#x ')).toBe('AB9X');

    const frozen = computeRemainingTimeMs({
      startedAtServerMs: 1000,
      nowServerMs: 50000,
      timePerQuestionSec: 30,
      paused: true,
      pausedRemainingMs: 14200,
    });
    expect(frozen).toBe(14200);

    const participant: LiveParticipant = {
      id: 'stu-1',
      studentId: 'stu-1',
      displayName: 'Peserta Satu',
      joinedAtMs: 1000,
      score: 1850,
      correctCount: 2,
      streak: 2,
      lastActiveAtMs: 2000,
    };

    const session: LiveSessionEntity = {
      id: 'live-1',
      code: 'ABC123',
      quizId: 'q1',
      quizTitle: 'Latihan Nada',
      teacherId: 'guru-1',
      mode: 'individu',
      teamCount: 2,
      timePerQuestionSec: 30,
      speedBonus: true,
      leaderboardMode: 'top5',
      lateJoin: true,
      status: 'lobby',
      currentQuestionIndex: 0,
      questionStartedAtServerMs: 0,
      showAnswerReveal: false,
      paused: false,
      totalPausedMs: 0,
      extendedSeconds: 0,
      participants: { 'stu-1': participant },
      responses: {},
      polls: [],
      createdAt: '2026-11-28',
      updatedAtMs: 2000,
    };

    const { rerender } = render(
      <MemoryRouter>
        <LiveLobbyView
          session={session}
          participants={[participant]}
          myParticipantId="stu-1"
          initialDisplayName="Peserta Satu"
          onUpdateDisplayName={vi.fn().mockResolvedValue(undefined)}
        />
      </MemoryRouter>
    );
    expect(screen.getByText(/Menunggu Pengajar Memulai/i)).toBeTruthy();

    rerender(
      <MemoryRouter>
        <LiveKickedNotice isGuestMode={false} onExit={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.getByText(/Anda Dikeluarkan dari Sesi/i)).toBeTruthy();

    rerender(
      <MemoryRouter>
        <LiveEndedPodiumView
          session={{ ...session, status: 'ended' }}
          leaderboard={[
            {
              participantId: 'stu-1',
              displayName: 'Peserta Satu',
              score: 1850,
              correctCount: 2,
              rank: 1,
            },
          ]}
          myParticipantId="stu-1"
          myParticipant={participant}
          questions={[]}
          responses={{}}
          isGuestMode={false}
          onExit={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText(/Peringkat #1/i)).toBeTruthy();
    expect(screen.getByText(/Podium Juara/i)).toBeTruthy();
  });

  it('renders GuruWaitlistScreen cleanly with stats, filters, and empty state', async () => {
    mockUser = {
      id: 'guru-1',
      teacherId: 'guru-1',
      name: 'Pengajar',
      email: 'guru@example.test',
      role: 'guru',
      avatarInitials: 'PG',
    };
    render(
      <MemoryRouter>
        <GuruWaitlistScreen />
      </MemoryRouter>
    );
    expect(screen.getByText(/Daftar Waitlist Rilis/i)).toBeTruthy();
    expect(await screen.findByText(/Belum ada pendaftar waitlist/i)).toBeTruthy();
  });
});
