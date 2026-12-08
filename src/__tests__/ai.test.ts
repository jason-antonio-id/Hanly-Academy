import { describe, it, expect } from 'vitest';
import {
  assertNoStudentPrivacyLeak,
  buildAiCacheKey,
  buildLessonUserPrompt,
  buildQuestionsUserPrompt,
  checkLessonDurationSum,
  checkPinyinHasToneMarksNoDigits,
  checkQuestionQualityGates,
  computeLessonEditRatio,
  createAiGateway,
  findLatestCachedByFeature,
  getCachedAiResult,
  MAX_FREE_TEXT_CHARS,
  parseAndValidateLessonPlan,
  parseAndValidateQuestionsBatch,
  parseAndValidateReviewOutput,
  sanitizeFreeTextForPrompt,
  saveCachedAiResult,
} from '../services/ai';
import {
  filterApprovedStudentQuestions,
  getQuizUnapprovedAiQuestions,
} from '../store/aiStore';
import { saveQuiz } from '../store/quizzes';
import { getDbSnapshot, persistDb } from '../store/persistence';
import type { HanlyDatabase, LessonPlanSnapshot } from '../store/types';
import type { QuizQuestion } from '../types';
import { findForbiddenPrivacyKey, LessonRequestSchema } from '../../api/_lib/validation';

function installMemoryStorage() {
  const store = new Map<string, string>();
  const origStorage = (globalThis as Record<string, unknown>).localStorage;

  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  return () => {
    (globalThis as Record<string, unknown>).localStorage = origStorage;
  };
}

function makeEmptyDb(): HanlyDatabase {
  return {
    version: 2,
    students: [],
    classes: [],
    agendas: [],
    materials: [],
    quizzes: [],
    attempts: [],
    announcements: [],
    notifications: [],
    studentNotes: [],
    teacherNotes: [],
    certificates: [],
    messages: [],
    chatThreads: [],
    chatMessages: [],
    attendance: [],
    flashcards: [],
    settings: { minAttendancePercent: 75 },
    lessonPlans: [],
    questionBank: [],
    aiRuns: [],
    aiReports: [],
    aiCache: [],
    aiSettings: {
      enabled: true,
      dailyQuota: 30,
      language: 'Indonesia',
      defaultEducationLevel: 'sma',
    },
  };
}

function makeValidLessonSnapshot(durationMinutes = 60): LessonPlanSnapshot {
  return {
    title: 'Komunikasi Rapat Tim',
    topic: 'Komunikasi Rapat Kantor',
    hskLevel: 'HSK 3',
    educationLevel: 'sma',
    durationMinutes,
    teachingStyle: 'Komunikatif',
    focusSkills: ['Menyimak', 'Berbicara'],
    objectives: ['Memahami kosakata rapat kantor'],
    vocabulary: [
      { hanzi: '会议', pinyin: 'huìyì', meaning: 'Rapat' },
    ],
    grammarFocus: 'Pola 把字句',
    phases: [
      {
        id: 'p1',
        title: 'Pembukaan',
        durationMinutes: 20,
        role: 'A',
        teacherSteps: 'Sapa siswa',
        studentActivity: 'Menjawab sapaan',
        targetMandarin: '你好！',
      },
      {
        id: 'p2',
        title: 'Inti',
        durationMinutes: durationMinutes - 20,
        role: 'I',
        teacherSteps: 'Pantau dialog',
        studentActivity: 'Bermain peran',
        targetMandarin: '今天的会议几点开始？',
      },
    ],
    closingReflection: 'Tanya kesulitan nada',
    homeworkSuggestion: 'Tulis 3 kalimat dialog',
  };
}

describe('1. AI Schema Validation', () => {
  it('validates valid lesson plans, question batches, and review outputs, and rejects malformed JSON', () => {
    const validLesson = parseAndValidateLessonPlan(makeValidLessonSnapshot(60));
    expect(validLesson.title).toBe('Komunikasi Rapat Tim');
    expect(validLesson.phases).toHaveLength(2);

    expect(() => parseAndValidateLessonPlan({ title: 'Tanpa topik' })).toThrow();
    expect(() => parseAndValidateLessonPlan(null)).toThrow();

    const batch = parseAndValidateQuestionsBatch(
      {
        questions: [
          {
            section: 'Membaca',
            questionKind: 'multiple_choice',
            sentenceChinese: '我每天去 ____ 买水果。',
            sentencePinyin: 'Wǒ měitiān qù ____ mǎi shuǐguǒ.',
            translation: 'Saya setiap hari ke pasar membeli buah.',
            options: [
              { text: '市场', pinyin: 'shìchǎng' },
              { text: '图书馆', pinyin: 'túshūguǎn' },
              { text: '机场', pinyin: 'jīchǎng' },
              { text: '医院', pinyin: 'yīyuàn' },
            ],
            correctIndex: 0,
            points: 10,
            explanation: '市场 berarti pasar tempat membeli buah.',
          },
        ],
      },
      'run-1'
    );
    expect(batch).toHaveLength(1);
    expect(batch[0].source).toBe('ai');
    expect(batch[0].reviewStatus).toBe('draft');

    expect(() => parseAndValidateQuestionsBatch({ questions: [] }, 'run-1')).toThrow();

    const review = parseAndValidateReviewOutput(
      {
        items: [{ index: 0, severity: 'ok', reasons: [], confidence: 0.95 }],
        overallSummary: 'Semua baik.',
      },
      1
    );
    expect(review.items[0].confidence).toBe(0.95);
  });
});

describe('2. Question Quality Gates & Pinyin Tone Validation', () => {
  it('rejects numeric pinyin (ni3 hao3) and accepts diacritic pinyin (nǐ hǎo)', () => {
    expect(checkPinyinHasToneMarksNoDigits('ni3 hao3').valid).toBe(false);
    expect(checkPinyinHasToneMarksNoDigits('nǐ hǎo').valid).toBe(true);
    expect(checkPinyinHasToneMarksNoDigits('ma').valid).toBe(true);
  });

  it('checks 4 distinct options, exact single blank ____, < 70 words explanation, and duplicate stems', () => {
    const seen = new Set<string>();
    const longExplanation = Array.from({ length: 75 }, (_, i) => `kata${i}`).join(' ');
    const badQuestion: QuizQuestion = {
      section: 'Membaca',
      type: 'Kosakata',
      questionKind: 'multiple_choice',
      sentenceChinese: '请 ____ 这两个 ____ 给我。',
      sentencePinyin: 'qing3 ba3',
      translation: 'Tolong',
      options: [
        { text: 'A', pinyin: 'a1' },
        { text: 'A', pinyin: 'a1' },
      ],
      correctIndex: 0,
      points: 10,
      explanation: longExplanation,
    };

    const res = checkQuestionQualityGates(badQuestion, seen);
    expect(res.passed).toBe(false);
    expect(res.issues.some((i) => i.includes('4'))).toBe(true);
    expect(res.issues.some((i) => i.includes('____'))).toBe(true);
    expect(res.issues.some((i) => i.includes('70 kata'))).toBe(true);
    expect(res.issues.some((i) => i.includes('angka nada'))).toBe(true);

    // Duplicate stem check
    const goodQ: QuizQuestion = {
      section: 'Membaca',
      type: 'Kosakata',
      questionKind: 'multiple_choice',
      sentenceChinese: '同事们早上在 ____ 开会。',
      sentencePinyin: 'Tóngshìmen zǎoshang zài ____ kāihuì.',
      translation: 'Rekan kerja pagi hari rapat di kantor.',
      options: [
        { text: '办公室', pinyin: 'bàngōngshì' },
        { text: '学校', pinyin: 'xuéxiào' },
        { text: '宿舍', pinyin: 'sùshè' },
        { text: '医院', pinyin: 'yīyuàn' },
      ],
      correctIndex: 0,
      points: 10,
      explanation: '办公室 berarti kantor.',
    };
    const first = checkQuestionQualityGates(goodQ, seen);
    expect(first.passed).toBe(true);
    const second = checkQuestionQualityGates({ ...goodQ }, seen);
    expect(second.passed).toBe(false);
    expect(second.issues.some((i) => i.includes('duplikat'))).toBe(true);
  });
});

describe('3. Phase Duration Matching', () => {
  it('validates sum of phase minutes matches target duration', () => {
    const valid = checkLessonDurationSum(
      [
        { durationMinutes: 15 },
        { durationMinutes: 30 },
        { durationMinutes: 15 },
      ],
      60
    );
    expect(valid.valid).toBe(true);
    expect(valid.diff).toBe(0);

    const mismatched = checkLessonDurationSum(
      [
        { durationMinutes: 15 },
        { durationMinutes: 25 },
      ],
      90
    );
    expect(mismatched.valid).toBe(false);
    expect(mismatched.totalMinutes).toBe(40);
  });
});

describe('4. Teacher Approval Publish Gate & Student Filtering', () => {
  it('blocks publishing quiz containing draft or rejected AI questions and filters them out from students', () => {
    const restore = installMemoryStorage();
    try {
      persistDb(makeEmptyDb());

      const draftAiQ: QuizQuestion = {
        id: 'q-draft',
        section: 'Membaca',
        type: 'Kosakata',
        sentenceChinese: '我去 ____。',
        sentencePinyin: 'Wǒ qù ____.',
        translation: 'Saya pergi ke...',
        options: [
          { text: '市场', pinyin: 'shìchǎng' },
          { text: '学校', pinyin: 'xuéxiào' },
        ],
        correctIndex: 0,
        points: 10,
        explanation: 'Pasar.',
        source: 'ai',
        reviewStatus: 'draft',
      };
      const approvedAiQ: QuizQuestion = { ...draftAiQ, id: 'q-app', reviewStatus: 'approved' };
      const manualQ: QuizQuestion = { ...draftAiQ, id: 'q-man', source: 'manual', reviewStatus: 'approved' };

      expect(getQuizUnapprovedAiQuestions([draftAiQ, approvedAiQ])).toHaveLength(1);
      expect(filterApprovedStudentQuestions([draftAiQ, approvedAiQ, manualQ]).map((q) => q.id)).toEqual([
        'q-app',
        'q-man',
      ]);

      expect(() =>
        saveQuiz({
          title: 'Kuis Belum Disetujui',
          hskLevel: 'HSK 3',
          description: 'Tes',
          classIds: [],
          studentIds: [],
          timeLimitMinutes: 20,
          opensAt: '2026-11-01',
          closesAt: '2026-12-30',
          attemptsAllowed: 2,
          passingGrade: 70,
          shuffleQuestions: false,
          shuffleOptions: false,
          showAnswersAfter: 'immediately',
          allowExitResume: true,
          status: 'published',
          questions: [draftAiQ, approvedAiQ],
        })
      ).toThrow(/UNAPPROVED_AI_QUESTIONS/);

      // Saving as draft is allowed
      const draftSaved = saveQuiz({
        title: 'Kuis Draf AI',
        hskLevel: 'HSK 3',
        description: 'Tes',
        classIds: [],
        studentIds: [],
        timeLimitMinutes: 20,
        opensAt: '2026-11-01',
        closesAt: '2026-12-30',
        attemptsAllowed: 2,
        passingGrade: 70,
        shuffleQuestions: false,
        shuffleOptions: false,
        showAnswersAfter: 'immediately',
        allowExitResume: true,
        status: 'draft',
        questions: [draftAiQ, approvedAiQ],
      });
      expect(draftSaved.status).toBe('draft');
      expect(getDbSnapshot().quizzes).toHaveLength(1);
    } finally {
      restore();
    }
  });
});

describe('5. Teacher Edit Ratio Tracking', () => {
  it('returns 0 when untouched and > 0 when teacher edits lesson plan snapshot', () => {
    const base = makeValidLessonSnapshot(60);
    expect(computeLessonEditRatio(base, base)).toBe(0);

    const edited: LessonPlanSnapshot = {
      ...base,
      title: 'Komunikasi Rapat Kantor Internasional',
      grammarFocus: 'Pola 把字句 dan pelengkap arah.',
    };
    const ratio = computeLessonEditRatio(base, edited);
    expect(ratio).toBeGreaterThan(0);
    expect(ratio).toBeLessThanOrEqual(1);
  });
});

describe('6. Deterministic Cache & Offline Recovery', () => {
  it('returns cached output with fromCache=true on repeated identical gateway requests', async () => {
    const restore = installMemoryStorage();
    const origFetch = globalThis.fetch;
    try {
      persistDb(makeEmptyDb());
      const gw = createAiGateway('server');
      const lessonSnapshot = makeValidLessonSnapshot(90);
      globalThis.fetch = (async () =>
        new Response(JSON.stringify(lessonSnapshot), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as typeof fetch;

      const input = {
        topic: 'Komunikasi Rapat Kantor',
        hskLevel: 'HSK 3',
        educationLevel: 'sma' as const,
        durationMinutes: 90,
        teachingStyle: 'Komunikatif',
        focusSkills: ['Menyimak', 'Berbicara'],
      };

      const first = await gw.generateLessonPlan(input, { teacherId: 'tea-1' });
      expect(first.meta.fromCache).toBe(false);
      expect(first.data.phases.reduce((s, p) => s + p.durationMinutes, 0)).toBe(90);

      const second = await gw.generateLessonPlan(input, { teacherId: 'tea-1' });
      expect(second.meta.fromCache).toBe(true);
      expect(second.data.title).toBe(first.data.title);

      const key = buildAiCacheKey('lesson_generate', { topic: 'a' }, 'model-x');
      saveCachedAiResult(key, 'lesson_generate', 'model-x', { hello: 'world' });
      expect(getCachedAiResult(key)?.output).toEqual({ hello: 'world' });
      expect(findLatestCachedByFeature('lesson_generate')).toBeDefined();
    } finally {
      globalThis.fetch = origFetch;
      restore();
    }
  });
});

describe('7. Server Gateway Validation & Deduplication', () => {
  it('validates server lesson plans and generated questions in server mode', async () => {
    const restore = installMemoryStorage();
    const origFetch = globalThis.fetch;
    try {
      persistDb(makeEmptyDb());
      const gw = createAiGateway('server');

      globalThis.fetch = (async (url: string | URL | Request) => {
        const u = String(url);
        if (u.includes('/api/ai/lesson')) {
          return new Response(JSON.stringify(makeValidLessonSnapshot(75)), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (u.includes('/api/ai/questions')) {
          const questions = Array.from({ length: 12 }, (_, idx) => ({
            id: `q-${idx + 1}`,
            section: idx % 3 === 0 ? 'Mendengar' : idx % 3 === 1 ? 'Membaca' : 'Menulis',
            questionType: 'multiple_choice',
            prompt: `Soal kantor ${idx + 1}`,
            sentenceChinese: `同事准时参加会议 ${idx + 1}`,
            sentencePinyin: `Tóngshì zhǔnshí cānjiā huìyì ${idx + 1}`,
            translation: 'Rekan kerja mengikuti rapat tepat waktu',
            options: [
              { text: '会议' },
              { text: '报告' },
              { text: '准时' },
              { text: '办公室' },
            ],
            correctIndex: 0,
            explanation: '会议 berarti rapat.',
          }));
          return new Response(JSON.stringify(questions), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            overallNotes: 'Semua soal jelas dan sesuai HSK 3.',
            items: Array.from({ length: 12 }, (_, idx) => ({
              index: idx,
              ambiguityFlag: false,
              pinyinOk: true,
              suggestion: '',
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      for (const topic of [
        'Komunikasi Rapat Kantor',
        'Memperkenalkan Diri',
        'Arah dan Lokasi',
      ]) {
        const res = await gw.generateLessonPlan(
          {
            topic,
            hskLevel: 'HSK 2',
            educationLevel: 'mahasiswa',
            durationMinutes: 75,
            teachingStyle: 'Interaktif',
            focusSkills: ['Berbicara'],
          },
          { teacherId: 'tea-1' }
        );
        expect(res.data.phases.reduce((s, p) => s + p.durationMinutes, 0)).toBe(75);
        expect(res.data.vocabulary.length).toBeGreaterThanOrEqual(1);
      }

      const qRes = await gw.generateQuestions(
        {
          topic: 'Komunikasi Rapat Kantor',
          hskLevel: 'HSK 3',
          educationLevel: 'sma',
          count: 12,
          sections: ['Membaca', 'Menulis', 'Mendengar'],
          allowedKinds: ['multiple_choice', 'arrange_words', 'pinyin_type', 'listening'],
          difficultyMix: { easy: 40, medium: 40, hard: 20 },
          includePinyin: true,
          includeExplanation: true,
        },
        { teacherId: 'tea-1' }
      );
      expect(qRes.data.questions).toHaveLength(12);
      expect(qRes.data.questions.every((q) => q.reviewStatus === 'draft')).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
      restore();
    }
  });
});

describe('8. Privacy & Security Guards', () => {
  it('blocks forbidden student PII keys client-side and server-side, and redacts emails & clamps length', () => {
    for (const badKey of ['student', 'students', 'email', 'score', 'scores', 'attempt', 'attempts', 'chat', 'messages']) {
      expect(() => assertNoStudentPrivacyLeak({ topic: 'HSK 3', [badKey]: 'secret' })).toThrow();
      expect(findForbiddenPrivacyKey({ nested: { [badKey]: 123 } })).toBe(badKey);
    }

    const sanitized = sanitizeFreeTextForPrompt('Hubungi budi@binus.ac.id untuk detail.');
    expect(sanitized).not.toContain('budi@binus.ac.id');
    expect(sanitized).toContain('[redacted-email]');

    const longText = 'a'.repeat(MAX_FREE_TEXT_CHARS + 500);
    expect(sanitizeFreeTextForPrompt(longText)).toHaveLength(MAX_FREE_TEXT_CHARS);

    const lessonPrompt = buildLessonUserPrompt({
      topic: 'Keluarga',
      hskLevel: 'HSK 1',
      educationLevel: 'sd',
      durationMinutes: 60,
      teachingStyle: 'Cerita',
      focusSkills: ['Kosakata'],
      sourceNotes: 'Kirim catatan ke guru@hanly.id',
    });
    expect(lessonPrompt).not.toContain('guru@hanly.id');

    const questionPrompt = buildQuestionsUserPrompt({
      topic: 'Keluarga',
      hskLevel: 'HSK 1',
      educationLevel: 'sd',
      count: 5,
      sections: ['Membaca'],
      allowedKinds: ['multiple_choice'],
      difficultyMix: { easy: 50, medium: 50, hard: 0 },
      includePinyin: true,
      includeExplanation: true,
    });
    expect(questionPrompt).toContain('Keluarga');

    const badPayload = {
      topic: 'Pasar',
      hskLevel: 'HSK 3',
      educationLevel: 'sma',
      durationMinutes: 60,
      students: ['Ayu'],
    };
    expect(findForbiddenPrivacyKey(badPayload)).toBe('students');
    expect(LessonRequestSchema.safeParse(badPayload).success).toBe(true);
    expect(LessonRequestSchema.safeParse({ topic: '', hskLevel: 'HSK 3' }).success).toBe(false);
  });
});
