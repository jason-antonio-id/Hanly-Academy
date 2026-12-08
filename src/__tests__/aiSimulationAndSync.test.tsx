import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAiPresentationPackage,
  createAiGateway,
  extractClassDocuments,
  getTodayAiUsageCount,
  hasAiSimulationPackage,
  loadAiPresentationPackage,
  parseAndValidateLessonPlan,
  parseAndValidateQuestionsBatch,
  parseAndValidateSpeechOutput,
  parseAndValidateTutorOutput,
  parseAndValidateVisionOutput,
  retrieveTopBm25Chunks,
  runSimulatedLessonPlan,
  runSimulatedLessonRefinement,
  runSimulatedQuestionsBatch,
  runSimulatedSpeechAnalysis,
  runSimulatedVisionAnalysis,
  streamSimulatedAiChat,
} from '../services/ai';
import { stripLegacyMarketSimData } from '../lib/supabase/repos/syncTombstones';
import { createEmptyDatabase, getDbSnapshot, persistDb } from '../store/persistence';
import { isVisibleTo, normalizeTargetSpec } from '../store/selectors';

describe('AI Simulation Mode & Guru-Siswa Sync', () => {
  beforeEach(() => {
    const base = createEmptyDatabase();
    base.classes = [
      {
        id: 'cls-sync-1',
        code: 'HSK-3A',
        name: 'Kelas Mandarin HSK 3',
        level: 'HSK 3',
        educationLevel: 'sma',
        scheduleText: 'Senin 10:00 - 11:30',
        recurrence: {
          days: [1],
          start: '10:00',
          end: '11:30',
          startDate: '2026-12-01',
        },
        meetingLink: 'https://meet.google.com/abc-defg-hij',
        teacherId: 'guru-1',
        status: 'aktif',
        studentIds: ['stu-1'],
        capacity: 25,
        aiStudentFeatures: true,
        progress: { done: 0, total: 5, customTotal: true },
      },
    ];
    base.students = [
      {
        id: 'stu-1',
        name: 'Lin Ming',
        hanzi: '林明',
        email: 'lin@example.com',
        whatsapp: '08123456789',
        nim: '2026001',
        univ: 'SMA',
        city: 'Jakarta',
        hskLevel: 'HSK 3',
        avatarInitials: 'LM',
        createdAt: '2026-12-01',
      },
    ];
    persistDb(base);
    vi.restoreAllMocks();
  });

  it('produces valid workplace simulation outputs across Guru and Siswa AI features without calling fetch or burning Gemini quota', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const lessonRes = await runSimulatedLessonPlan(
      {
        classId: 'cls-sync-1',
        topic: 'Komunikasi Rapat & Dunia Kerja',
        hskLevel: 'HSK 3',
        educationLevel: 'sma',
        durationMinutes: 90,
        teachingStyle: 'Komunikatif & Simulasi Dunia Kerja',
        focusSkills: ['Menyimak', 'Berbicara'],
      },
      { teacherId: 'guru-1' }
    );
    const validatedLesson = parseAndValidateLessonPlan(lessonRes.data, {
      topic: 'Komunikasi Rapat & Dunia Kerja',
      hskLevel: 'HSK 3',
      durationMinutes: 90,
    });
    expect(validatedLesson.phases.reduce((sum, p) => sum + p.durationMinutes, 0)).toBe(90);
    expect(validatedLesson.vocabulary.length).toBeGreaterThanOrEqual(4);

    const refinedRes = await runSimulatedLessonRefinement(
      {
        snapshot: validatedLesson,
        section: 'objectives',
        action: 'shorten',
      },
      { teacherId: 'guru-1' }
    );
    expect(refinedRes.data.objectives?.length).toBe(2);

    const qRes = await runSimulatedQuestionsBatch(
      {
        topic: 'Komunikasi Rapat & Dunia Kerja',
        hskLevel: 'HSK 3',
        educationLevel: 'sma',
        count: 5,
        sections: ['Membaca', 'Menulis', 'Mendengar'],
        allowedKinds: ['multiple_choice', 'arrange_words', 'pinyin_type', 'listening'],
        difficultyMix: { easy: 40, medium: 40, hard: 20 },
        includePinyin: true,
        includeExplanation: true,
      },
      { teacherId: 'guru-1' }
    );
    const validatedQuestions = parseAndValidateQuestionsBatch(qRes.data.questions, qRes.meta.runId);
    expect(validatedQuestions).toHaveLength(5);
    const forbiddenFruit = String.fromCodePoint(0x82f9, 0x679c);
    expect(JSON.stringify(validatedQuestions)).not.toContain(forbiddenFruit);

    const speechRes = await runSimulatedSpeechAnalysis({
      classId: 'cls-sync-1',
      pseudonymId: 'stu-p1',
      hskLevel: 'HSK 3',
      targetText: '请问，今天上午的会议几点开始？',
      targetPinyin: 'Qǐngwèn, jīntiān shàngwǔ de huìyì jǐ diǎn kāishǐ?',
      mimeType: 'audio/webm',
      audioBase64: '',
    });
    const validatedSpeech = parseAndValidateSpeechOutput(speechRes.data);
    expect(validatedSpeech.wordMatches.length).toBeGreaterThan(0);
    expect(validatedSpeech.estimatedScore.low).toBeGreaterThanOrEqual(70);

    const visionRes = await runSimulatedVisionAnalysis({
      classId: 'cls-sync-1',
      pseudonymId: 'stu-p1',
      hskLevel: 'HSK 3',
      imageBase64: '',
      mimeType: 'image/jpeg',
      hintLabel: 'gelas kopi',
    });
    const validatedVision = parseAndValidateVisionOutput(visionRes.data);
    expect(validatedVision.hanzi).toBe('杯子');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getTodayAiUsageCount('guru-1')).toBe(0);
  });

  it('syncs simulated Guru workplace lessons, materials, and quizzes to Siswa views and grounds Tutor Xiao Bao replies', async () => {
    const loaded = loadAiPresentationPackage({ role: 'guru', userId: 'guru-1' });
    expect(loaded.lessonsCount).toBe(2);
    expect(loaded.materialsCount).toBe(2);
    expect(loaded.quizzesCount).toBe(1);
    expect(hasAiSimulationPackage()).toBe(true);

    const db = getDbSnapshot();
    const stu = { id: 'stu-1' };
    const studentMaterials = db.materials.filter(
      (m) =>
        m.status === 'published' &&
        isVisibleTo(normalizeTargetSpec(m.target, m.classIds, m.studentIds), stu, db)
    );
    const studentQuizzes = db.quizzes.filter(
      (q) =>
        q.status === 'published' &&
        isVisibleTo(normalizeTargetSpec(q.target, q.classIds, q.studentIds), stu, db)
    );
    expect(studentMaterials.length).toBeGreaterThanOrEqual(2);
    expect(studentQuizzes.some((q) => q.id === 'sim-quiz-workplace')).toBe(true);
    const forbiddenFruit = String.fromCodePoint(0x82f9, 0x679c);
    expect(JSON.stringify(db)).not.toContain(forbiddenFruit);

    const docs = extractClassDocuments({
      lessons: db.lessonPlans || [],
      materials: db.materials || [],
      classId: 'cls-sync-1',
    });
    expect(docs.length).toBeGreaterThanOrEqual(2);

    const { chunks, grounded } = retrieveTopBm25Chunks('会议 rapat 负责 proyek', docs, 4);
    expect(grounded).toBe(true);
    expect(chunks.length).toBeGreaterThan(0);

    const tokens: string[] = [];
    const reply = await streamSimulatedAiChat({
      input: {
        pseudonymId: 'stu-p1',
        role: 'siswa',
        classId: 'cls-sync-1',
        hskLevel: 'HSK 3',
        message: 'Kapan memakai 负责 dibandingkan 参加 di kantor?',
        mode: 'chat',
        turns: [],
        contextChunks: chunks,
      },
      onToken: (acc) => tokens.push(acc),
    });
    const validatedTutor = parseAndValidateTutorOutput(reply, chunks.map((c) => c.title));
    expect(validatedTutor.grounded).toBe(true);
    expect(validatedTutor.citations.length).toBeGreaterThan(0);
    expect(tokens.length).toBeGreaterThan(0);

    loadAiPresentationPackage({ role: 'siswa', userId: 'stu-1' });
    const afterStudentSim = getDbSnapshot();
    expect((afterStudentSim.flashcards || []).length).toBeGreaterThanOrEqual(2);
    expect((afterStudentSim.speakingRecords || []).some((r) => r.sharedWithTeacher === true)).toBe(true);

    clearAiPresentationPackage();
    const afterClear = getDbSnapshot();
    expect(hasAiSimulationPackage(afterClear)).toBe(false);
    expect(afterClear.classes).toHaveLength(1);
    expect(afterClear.students).toHaveLength(1);
  });

  it('purges legacy market and sim records even without sim- prefix via stripLegacyMarketSimData', () => {
    const legacyPhrase = `${String.fromCodePoint(0x8fd9, 0x4e2a, 0x82f9, 0x679c, 0x591a, 0x5c11, 0x94b1)}?`;
    const db = createEmptyDatabase();
    db.quizzes = [
      {
        id: 'legacy-quiz-no-prefix',
        title: `Kuis Tawar-${'Menawar'} Pasar HSK 3`,
        hskLevel: 'HSK 3',
        description: 'Legacy',
        classIds: [],
        studentIds: [],
        target: { mode: 'all', classIds: [], studentIds: [] },
        status: 'published',
        timeLimitMinutes: 15,
        opensAt: '2026-12-01 00:00',
        closesAt: '2026-12-31 23:59',
        attemptsAllowed: 3,
        passingGrade: 70,
        shuffleQuestions: false,
        shuffleOptions: false,
        showAnswersAfter: 'immediately',
        allowExitResume: true,
        questions: [],
      },
      {
        id: 'sim-quiz-workplace',
        title: 'Kuis Dunia Kerja HSK 3: Rapat, Email & Proyek',
        hskLevel: 'HSK 3',
        description: 'Workplace',
        classIds: [],
        studentIds: [],
        target: { mode: 'all', classIds: [], studentIds: [] },
        status: 'published',
        timeLimitMinutes: 15,
        opensAt: '2026-12-01 00:00',
        closesAt: '2026-12-31 23:59',
        attemptsAllowed: 3,
        passingGrade: 70,
        shuffleQuestions: false,
        shuffleOptions: false,
        showAnswersAfter: 'immediately',
        allowExitResume: true,
        questions: [],
      },
    ];
    db.speakingRecords = [
      {
        id: 'spk-legacy-no-prefix',
        studentId: 'stu-1',
        pseudonymId: 'stu-p1',
        classId: 'cls-1',
        targetText: legacyPhrase,
        targetPinyin: 'Legacy pinyin',
        transcript: legacyPhrase,
        transcriptPinyin: '',
        wordMatches: [],
        rangeScore: { low: 80, high: 90 },
        confidence: 0.9,
        toneFlags: [],
        fluencyNote: '',
        tips: [],
        suggestion: '',
        requestedTeacherReview: false,
        sharedWithTeacher: false,
        createdAt: '2026-12-01 09:00',
      },
    ];

    const cleaned = stripLegacyMarketSimData(db);
    expect(cleaned.quizzes.map((q) => q.id)).toEqual(['sim-quiz-workplace']);
    expect(cleaned.speakingRecords).toHaveLength(0);
  });

  it('preserves live Gemini API path on createAiGateway when Gemini AI button is used', async () => {
    const gateway = createAiGateway('server');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          title: 'Komunikasi Rapat & Dunia Kerja',
          topic: 'Komunikasi Rapat',
          hskLevel: 'HSK 3',
          educationLevel: 'sma',
          durationMinutes: 60,
          teachingStyle: 'Komunikatif',
          focusSkills: ['Berbicara'],
          objectives: ['Menanyakan jadwal rapat dalam bahasa Mandarin.'],
          vocabulary: [{ hanzi: '会议', pinyin: 'huìyì', meaning: 'rapat' }],
          grammarFocus: 'Pola 几点开始',
          phases: [
            {
              id: 'p1',
              title: 'Inti',
              durationMinutes: 60,
              role: 'AI',
              teacherSteps: 'Latihan dialog.',
              studentActivity: 'Berpasangan.',
              targetMandarin: '会议几点开始？',
            },
          ],
          closingReflection: 'Refleksi kelas.',
          homeworkSuggestion: 'Latihan 3 kalimat.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await gateway.generateLessonPlan(
      {
        topic: 'Komunikasi Rapat',
        hskLevel: 'HSK 3',
        educationLevel: 'sma',
        durationMinutes: 60,
        teachingStyle: 'Komunikatif',
        focusSkills: ['Berbicara'],
      },
      { teacherId: 'guru-1' }
    );

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/ai/lesson',
      expect.objectContaining({ method: 'POST' })
    );
    expect(res.data.title).toBe('Komunikasi Rapat & Dunia Kerja');
    expect(getTodayAiUsageCount('guru-1')).toBe(1);
  });
});
