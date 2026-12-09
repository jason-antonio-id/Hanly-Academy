// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  createAttempt,
  createEmptyDatabase,
  dbActions,
  getAttemptVisibility,
  getGradableQuestions,
  getStudentProgressStats,
  gradeAttempt,
  persistDb,
  submitAttempt,
} from '../store/db';
import type { User } from '../types';
import { ACTIVE_EXAM_REFUSAL } from '../lib/xiaoBaoGuard';

let mockAuthUser: User | null = {
  id: 'stu-test-1',
  studentId: 'stu-test-1',
  name: 'Nadia Tester',
  email: 'nadia@example.test',
  role: 'siswa',
  avatarInitials: 'NT',
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    authLoading: false,
    isConfigured: false,
    needsOnboarding: false,
    signInWithPassword: vi.fn(),
    signUpWithPassword: vi.fn(),
    resendConfirmation: vi.fn(),
    sendPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    signInWithGoogle: vi.fn(),
    completeOnboarding: vi.fn(),
    refreshProfile: vi.fn(),
    logout: vi.fn(),
  }),
  saveOAuthReturnPath: vi.fn(),
  consumeOAuthReturnPath: vi.fn(() => null),
}));

const speakSpy = vi.fn(async (_text: string, _opts?: unknown) => true);
vi.mock('../utils/chineseAudio', async () => {
  const actual = await vi.importActual<typeof import('../utils/chineseAudio')>('../utils/chineseAudio');
  return {
    ...actual,
    speakChineseText: (text: string, opts?: unknown) => speakSpy(text, opts),
    stopChineseAudio: vi.fn(),
  };
});

import { QuizPreviewSection } from '../screens/home/QuizPreviewSection';
import { SiswaUjianScreen } from '../screens/SiswaUjianScreen';
import { QuizReview } from '../components/QuizReview';
import { TeacherGradeEditor } from '../components/quiz/TeacherGradeEditor';
import { AiChatView } from '../components/chat/AiChatView';
import { quizQuestions } from '../data/quizData';

const originalAnimate = typeof Element !== 'undefined' ? Element.prototype.animate : undefined;

describe('Bagian A, B, C, F UI & Grading Lifecycle', () => {
  beforeEach(() => {
    localStorage.clear();
    speakSpy.mockClear();
    mockAuthUser = {
      id: 'stu-test-1',
      studentId: 'stu-test-1',
      name: 'Nadia Tester',
      email: 'nadia@example.test',
      role: 'siswa',
      avatarInitials: 'NT',
    };
    const db = createEmptyDatabase();
    db.students = [
      {
        id: 'stu-test-1',
        name: 'Nadia Tester',
        hanzi: '娜迪亚',
        email: 'nadia@example.test',
        nim: '2026001',
        univ: 'UI',
        city: 'Jakarta',
        hskLevel: 'HSK 3',
        avatarInitials: 'NT',
        createdAt: '2026-12-01',
      },
    ];
    db.classes = [
      {
        id: 'cls-test-1',
        name: 'Mandarin Bisnis HSK 3',
        code: 'MB-301',
        level: 'HSK 3',
        teacherId: 'tea-1',
        scheduleText: 'Senin 19:00',
        recurrence: { days: [1], start: '19:00', end: '20:30' },
        meetingLink: '',
        status: 'aktif',
        capacity: 20,
        studentIds: ['stu-test-1'],
        aiStudentFeatures: true,
        progress: { done: 0, total: 8 },
      },
    ];
    persistDb(db);

    if (typeof Element !== 'undefined') {
      Element.prototype.animate = (() => ({
        cancel: () => {},
        finish: () => {},
        pause: () => {},
        play: () => {},
        reverse: () => {},
        commitStyles: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        finished: Promise.resolve(),
        currentTime: 0,
        playbackRate: 1,
      })) as unknown as typeof Element.prototype.animate;
      Element.prototype.scrollIntoView = vi.fn();
      Element.prototype.scrollTo = vi.fn();
    }
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    if (typeof Element !== 'undefined' && originalAnimate) {
      Element.prototype.animate = originalAnimate;
    }
  });

  it('Bagian A UI: QuizPreviewSection memutar kalimat berjeda & menyembunyikan terjemahan sebelum dijawab, lalu menampilkannya setelah dijawab', () => {
    render(
      <MemoryRouter>
        <QuizPreviewSection />
      </MemoryRouter>
    );

    expect(screen.queryByText(new RegExp(quizQuestions[0].translation || ''))).toBeNull();

    const audioBtn = screen.getByRole('button', { name: /Dengarkan pelafalan kalimat/i });
    fireEvent.click(audioBtn);
    expect(speakSpy).toHaveBeenCalledTimes(1);
    const firstText = String(speakSpy.mock.calls[0]?.[0] || '');
    expect(firstText).not.toContain(quizQuestions[0].options[quizQuestions[0].correctIndex].text);

    fireEvent.click(screen.getByText(quizQuestions[0].options[quizQuestions[0].correctIndex].text));
    expect(screen.getByText(new RegExp(quizQuestions[0].translation || ''))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Dengarkan pelafalan kalimat/i }));
    expect(speakSpy).toHaveBeenCalledTimes(2);
    expect(speakSpy.mock.calls[1]?.[0]).toBe(quizQuestions[0].fullSentenceSpeech);
  });

  it('Bagian B UI: mengerjakan seluruh tipe soal dengan soal draf AI di awal menghasilkan skor 100% di review siswa & guru', async () => {
    const db = dbActions.getDbSnapshot();
    db.quizzes = [
      {
        id: 'quiz-mixed-1',
        title: 'Evaluasi Campuran HSK 3',
        description: 'Uji konsistensi indeks & penilaian semua tipe soal.',
        hskLevel: 'HSK 3',
        classIds: ['cls-test-1'],
        questions: [
          {
            id: 'q-draft-ai',
            type: 'Draf AI',
            questionKind: 'multiple_choice',
            sentenceChinese: 'Soal draf AI belum disetujui ____',
            sentencePinyin: '',
            translation: 'Harus diabaikan oleh getGradableQuestions',
            options: [
              { text: '会议', pinyin: 'huìyì' },
              { text: '报告', pinyin: 'bàogào' },
            ],
            correctIndex: 0,
            explanation: 'Draf belum disetujui.',
            points: 10,
            source: 'ai',
            reviewStatus: 'draft',
          },
          {
            id: 'q-mcq-1',
            type: 'Kosakata',
            questionKind: 'multiple_choice',
            sentenceChinese: '今天上午的 ____ 十点开始。',
            sentencePinyin: 'Jīntiān shàngwǔ de ____ shí diǎn kāishǐ.',
            fullSentenceSpeech: '今天上午的会议十点开始。',
            translation: 'Rapat pagi ini dimulai pukul sepuluh.',
            options: [
              { text: '休息', pinyin: 'xiūxi' },
              { text: '会议', pinyin: 'huìyì' },
            ],
            correctIndex: 1,
            explanation: '会议 berarti rapat.',
            points: 10,
          },
          {
            id: 'q-arr-1',
            type: 'Susun Kalimat',
            questionKind: 'arrange_words',
            sentenceChinese: 'Susun kalimat: Saya harus bekerja tepat waktu.',
            sentencePinyin: '',
            translation: 'Susun kalimat dengan benar.',
            options: [],
            correctIndex: 0,
            arrangedWords: ['我', '准时', '上班'],
            explanation: 'Urutan S + Keterangan + Predikat.',
            points: 10,
          },
          {
            id: 'q-pin-1',
            type: 'Ketik Pinyin',
            questionKind: 'pinyin_type',
            sentenceChinese: '会议',
            sentencePinyin: 'huì yì',
            acceptedPinyin: ['huì yì', 'hui4 yi4'],
            translation: 'Ketik pinyin untuk kata rapat.',
            options: [],
            correctIndex: 0,
            explanation: 'Pinyin untuk 会议 adalah huì yì.',
            points: 10,
          },
          {
            id: 'q-lis-1',
            type: 'Menyimak',
            questionKind: 'listening',
            sentenceChinese: 'Dengarkan rekaman lalu pilih jawabannya.',
            sentencePinyin: '',
            ttsText: '请把报告发到邮箱。',
            translation: 'Pilih kata kerja yang sesuai.',
            options: [
              { text: '报告', pinyin: 'bàogào' },
              { text: '机场', pinyin: 'jīchǎng' },
            ],
            correctIndex: 0,
            explanation: '报告 berarti laporan.',
            points: 10,
          },
        ],
        timeLimitMinutes: 0,
        passingGrade: 70,
        opensAt: '2026-12-01T00:00:00Z',
        closesAt: '2026-12-31T23:59:59Z',
        attemptsAllowed: 1,
        shuffleQuestions: false,
        allowExitResume: true,
        shuffleOptions: false,
        showAnswersAfter: 'immediately',
        status: 'published',
      },
    ];
    persistDb(db);

    render(
      <MemoryRouter initialEntries={['/siswa/ujian/quiz-mixed-1']}>
        <Routes>
          <Route path="/siswa/ujian/:quizId" element={<SiswaUjianScreen />} />
          <Route path="/siswa/latihan" element={<div data-testid="latihan-done">Selesai</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Mulai Ujian Sekarang/i }));

    // 1. Multiple Choice (terjemahan penuh harus disembunyikan saat mengerjakan soal)
    expect(screen.queryByText('Rapat pagi ini dimulai pukul sepuluh.')).toBeNull();
    fireEvent.click(screen.getByText('会议'));
    fireEvent.click(screen.getByRole('button', { name: 'Soal Berikutnya' }));

    // 2. Arrange words (audio dan terjemahan jawaban disembunyikan saat ujian)
    expect(screen.queryByRole('button', { name: /Dengarkan soal/i })).toBeNull();
    expect(screen.queryByText('Susun kalimat dengan benar.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '我' }));
    fireEvent.click(screen.getByRole('button', { name: '准时' }));
    fireEvent.click(screen.getByRole('button', { name: '上班' }));
    fireEvent.click(screen.getByRole('button', { name: 'Soal Berikutnya' }));

    // 3. Pinyin type (audio disembunyikan, instruksi non-pinyin tetap terlihat)
    expect(screen.queryByRole('button', { name: /Dengarkan soal/i })).toBeNull();
    expect(screen.getByText('Ketik pinyin untuk kata rapat.')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Contoh: ni3 hao3/i), {
      target: { value: 'hui4 yi4' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Soal Berikutnya' }));

    // 4. Listening (terjemahan transkrip disembunyikan saat ujian)
    expect(screen.queryByText('Pilih kata kerja yang sesuai.')).toBeNull();
    fireEvent.click(screen.getByText('报告'));
    fireEvent.click(screen.getAllByRole('button', { name: /Kumpulkan/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Kumpulkan Sekarang/i }));

    await waitFor(() => {
      expect(screen.getByTestId('latihan-done')).toBeTruthy();
    });

    const latestDb = dbActions.getDbSnapshot();
    expect(latestDb.attempts).toHaveLength(1);
    const savedAttempt = latestDb.attempts[0];
    expect(savedAttempt.status).toBe('dikirim');
    expect(savedAttempt.percentage).toBe(100);
    expect(savedAttempt.score).toBe(40);

    // Verifikasi tampilan review siswa & guru
    cleanup();
    const { container: stuContainer } = render(
      <MemoryRouter>
        <QuizReview quiz={latestDb.quizzes[0]} attempt={savedAttempt} userRole="siswa" />
      </MemoryRouter>
    );
    expect(stuContainer.textContent).toContain('100%');
    expect(stuContainer.textContent).toContain('Benar (+10)');

    cleanup();
    const { container: guruContainer } = render(
      <MemoryRouter>
        <QuizReview quiz={latestDb.quizzes[0]} attempt={savedAttempt} userRole="guru" />
      </MemoryRouter>
    );
    expect(guruContainer.textContent).toContain('100%');
    expect(guruContainer.textContent).toContain('1 soal draf AI tidak dimasukkan');

    // Verifikasi: saat guru sudah menilai 100% (walau revealedKeys belum tersinkron), tampilkan "Semua Jawaban Kamu Benar" bukan "Menunggu penilaian"
    cleanup();
    const maskedQuiz = {
      ...latestDb.quizzes[0],
      questions: getGradableQuestions(latestDb.quizzes[0]).map((q) => ({
        ...q,
        correctIndex: -1,
      })),
    };
    const { container: gradedPerfectContainer } = render(
      <MemoryRouter>
        <QuizReview
          quiz={maskedQuiz}
          attempt={{ ...savedAttempt, status: 'dinilai', percentage: 100, revealedKeys: undefined }}
          userRole="siswa"
        />
      </MemoryRouter>
    );
    expect(gradedPerfectContainer.textContent).toContain('Selamat! Semua Jawaban Kamu Benar');
    expect(gradedPerfectContainer.textContent).toContain('Semua jawaban benar!');
    expect(gradedPerfectContainer.textContent).not.toContain('Menunggu penilaian');

    // Verifikasi: saat status sudah dinilai (< 100%) tanpa revealedKeys, tampilkan "Sudah Dinilai" bukan "Menunggu penilaian"
    cleanup();
    const { container: gradedPartialContainer } = render(
      <MemoryRouter>
        <QuizReview
          quiz={maskedQuiz}
          attempt={{ ...savedAttempt, status: 'dinilai', percentage: 75, score: 30, revealedKeys: undefined }}
          userRole="siswa"
        />
      </MemoryRouter>
    );
    expect(gradedPartialContainer.textContent).toContain('Sudah Dinilai');
    expect(gradedPartialContainer.textContent).not.toContain('Menunggu penilaian');

    // Verifikasi: "Menunggu penilaian" hanya muncul jika status belum dinilai ('dikirim') dan kunci belum tersedia
    cleanup();
    const { container: ungradedMaskedContainer } = render(
      <MemoryRouter>
        <QuizReview
          quiz={maskedQuiz}
          attempt={{ ...savedAttempt, status: 'dikirim', revealedKeys: undefined }}
          userRole="siswa"
        />
      </MemoryRouter>
    );
    expect(ungradedMaskedContainer.textContent).toContain('Menunggu penilaian');
  });

  it('Bagian C: menahan nilai hingga Rilis ke Siswa pada mode after-grading dan menyembunyikan tombol rilis pada mode immediately', () => {
    const db = dbActions.getDbSnapshot();
    const quizAfter = {
      id: 'quiz-after-1',
      title: 'UTS HSK 3',
      description: 'Menunggu rilis guru.',
      hskLevel: 'HSK 3',
      classIds: ['cls-test-1'],
      questions: [
        {
          id: 'qa-1',
          type: 'Kosakata',
          questionKind: 'multiple_choice' as const,
          sentenceChinese: '请 ____ 参加会议。',
          sentencePinyin: 'Qǐng ____ cānjiā huìyì.',
          translation: 'Silakan hadiri rapat tepat waktu.',
          options: [
            { text: '准时', pinyin: 'zhǔnshí' },
            { text: '忘记', pinyin: 'wàngjì' },
          ],
          correctIndex: 0,
          explanation: '准时 berarti tepat waktu.',
          points: 10,
        },
      ],
      timeLimitMinutes: 15,
      passingGrade: 70,
      opensAt: '2026-12-01T00:00:00Z',
      closesAt: '2026-12-31T23:59:59Z',
      attemptsAllowed: 1,
      shuffleQuestions: false,
      allowExitResume: true,
      shuffleOptions: false,
      showAnswersAfter: 'after-grading' as const,
      status: 'published' as const,
    };
    persistDb({ ...db, quizzes: [quizAfter] });

    const created = createAttempt('quiz-after-1', 'stu-test-1');
    const submitted = submitAttempt(created.id, { 0: 0 }, [], 45)!;

    expect(submitted.status).toBe('dikirim');
    expect(submitted.releasedAt).toBeUndefined();
    expect(getAttemptVisibility(submitted, quizAfter)).toEqual({
      canSeeScore: false,
      canSeeReview: false,
    });
    expect(getStudentProgressStats('stu-test-1', dbActions.getDbSnapshot()).recentAttempts).toHaveLength(0);

    // Simpan Nilai (releaseToStudent = false) -> nilai belum dirilis ke siswa, 0 notif rilis
    const savedDraft = gradeAttempt(submitted.id, 'Bagus, sebentar lagi dirilis', false)!;
    expect(savedDraft.status).toBe('dinilai');
    expect(savedDraft.releasedAt).toBeUndefined();
    expect(getAttemptVisibility(savedDraft, quizAfter)).toEqual({
      canSeeScore: false,
      canSeeReview: false,
    });
    expect(
      dbActions
        .getDbSnapshot()
        .notifications.filter((n) => n.title.startsWith('Hasil Kuis Dirilis'))
    ).toHaveLength(0);

    // Rilis ke Siswa (releaseToStudent = true) -> nilai & pembahasan terbuka + notif rilis terkirim
    const released = gradeAttempt(submitted.id, 'Nilai sudah dirilis', true)!;
    expect(released.releasedAt).toBeTruthy();
    expect(getAttemptVisibility(released, quizAfter)).toEqual({
      canSeeScore: true,
      canSeeReview: true,
    });
    expect(getStudentProgressStats('stu-test-1', dbActions.getDbSnapshot()).recentAttempts).toHaveLength(1);
    expect(
      dbActions
        .getDbSnapshot()
        .notifications.filter((n) => n.title.startsWith('Hasil Kuis Dirilis'))
    ).toHaveLength(1);

    // Mode 'never' menampilkan skor, menutup pembahasan
    expect(getAttemptVisibility(released, { ...quizAfter, showAnswersAfter: 'never' })).toEqual({
      canSeeScore: true,
      canSeeReview: false,
    });

    // TeacherGradeEditor tombol Simpan Nilai vs Rilis ke Siswa
    const onSubmitSpy = vi.fn();
    render(
      <TeacherGradeEditor
        score={10}
        percentage={100}
        maxPoints={10}
        autoScore={10}
        autoPercentage={100}
        autoCorrectCount={1}
        totalQuestions={1}
        overrideCount={0}
        isManuallyModified={false}
        adjustmentReason=""
        feedback=""
        showAnswersAfter="after-grading"
        onChangeScore={vi.fn()}
        onChangePercentage={vi.fn()}
        onChangeReason={vi.fn()}
        onChangeFeedback={vi.fn()}
        onResetToAuto={vi.fn()}
        onSubmit={onSubmitSpy}
      />
    );
    expect(screen.getAllByRole('button', { name: /Simpan Nilai/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /Rilis ke Siswa/i }).length).toBeGreaterThan(0);

    cleanup();
    render(
      <TeacherGradeEditor
        score={10}
        percentage={100}
        maxPoints={10}
        autoScore={10}
        autoPercentage={100}
        autoCorrectCount={1}
        totalQuestions={1}
        overrideCount={0}
        isManuallyModified={false}
        adjustmentReason=""
        feedback=""
        showAnswersAfter="immediately"
        onChangeScore={vi.fn()}
        onChangePercentage={vi.fn()}
        onChangeReason={vi.fn()}
        onChangeFeedback={vi.fn()}
        onResetToAuto={vi.fn()}
        onSubmit={onSubmitSpy}
      />
    );
    expect(screen.queryByRole('button', { name: /Rilis ke Siswa/i })).toBeNull();
  });

  it('Bagian F UI: AiChatView mengunci Tutor Xiao Bao saat siswa memiliki ujian berstatus berjalan', () => {
    const db = dbActions.getDbSnapshot();
    db.attempts = [
      {
        id: 'att-active-1',
        quizId: 'quiz-1',
        studentId: 'stu-test-1',
        startedAt: '2026-12-04T01:00:00Z',
        deadlineAt: '2026-12-04T02:00:00Z',
        status: 'berjalan',
        answers: {},
        flagged: [],
        timeSpentSec: 30,
        score: 0,
        percentage: 0,
      },
    ];
    persistDb(db);

    const { container } = render(
      <MemoryRouter>
        <AiChatView
          role="siswa"
          ownerId="stu-test-1"
          pseudonymId="anon-stu-1"
          defaultClassId="cls-test-1"
          defaultHskLevel="HSK 3"
        />
      </MemoryRouter>
    );

    expect(container.textContent).toContain(ACTIVE_EXAM_REFUSAL);
    const textarea = screen.getByPlaceholderText(/Tanya Xiao Bao/i) as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: /Kirim dengan Gemini AI/i }) as HTMLButtonElement).disabled
    ).toBe(true);
  });
});
