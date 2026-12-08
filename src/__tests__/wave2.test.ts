import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildLeaderboardRows,
  calculateLiveQuestionPoints,
  computeRemainingSeconds,
  computeRemainingTimeMs,
  generateJoinCode,
  JOIN_CODE_ALPHABET,
  localLiveRepo,
  localMediaRepo,
  sanitizeDisplayName,
} from '../store/live';
import {
  acceptStudentAiNotice,
  buildStudentPseudonym,
  checkAndIncrementStudentQuota,
  deleteMyAiData,
  getClassAiConsent,
  getStudentAiAcceptance,
  purgeExpiredSpeakingData,
  requiresParentOrSchoolConsent,
  revokeClassAiConsent,
  revokeStudentAiAcceptance,
  saveClassAiConsent,
  STUDENT_DAILY_LIMITS,
} from '../store/aiConsentStore';
import {
  saveSpeakingPracticeRecord,
  saveTutorShare,
} from '../store/interactiveStore';
import {
  assertNoStudentPrivacyLeak,
  createAiGateway,
  extractClassDocuments,
  MAX_CHUNK_CHARS,
  MAX_CONTEXT_CHUNKS,
  parseAndValidateSpeechOutput,
  parseAndValidateTutorOutput,
  retrieveTopBm25Chunks,
} from '../services/ai';
import { getDbSnapshot, persistDb } from '../store/persistence';
import type { HanlyDatabase, LessonPlanEntity, MaterialEntity, StudentEntity } from '../store/types';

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

function makeStudent(id: string, name: string, hskLevel = 'HSK 2'): StudentEntity {
  return {
    id,
    name,
    hanzi: name,
    email: `${id}@hanly.id`,
    nim: id,
    univ: '',
    city: 'Depok',
    hskLevel,
    avatarInitials: name.slice(0, 2).toUpperCase(),
    createdAt: '2026-01-01',
  };
}

function makeEmptyWave2Db(): HanlyDatabase {
  return {
    version: 2,
    students: [
      makeStudent('stu-1', 'Ayu Lestari', 'HSK 2'),
      makeStudent('stu-2', 'Budi Santoso', 'HSK 2'),
      makeStudent('stu-other', 'Citra Dewi', 'HSK 2'),
    ],
    classes: [
      {
        id: 'cls-adult',
        code: 'HSK2-UI',
        name: 'Mandarin Mahasiswa',
        level: 'HSK 2',
        educationLevel: 'mahasiswa',
        teacherId: 'tea-1',
        scheduleText: 'Senin 10:00',
        recurrence: { days: [1], start: '10:00', end: '11:30' },
        meetingLink: '',
        status: 'aktif',
        studentIds: ['stu-1', 'stu-2'],
        capacity: 25,
        progress: { done: 1, total: 10 },
      },
      {
        id: 'cls-sma',
        code: 'HSK1-SMA',
        name: 'Mandarin SMA',
        level: 'HSK 1',
        educationLevel: 'sma',
        teacherId: 'tea-1',
        scheduleText: 'Selasa 15:00',
        recurrence: { days: [2], start: '15:00', end: '16:00' },
        meetingLink: '',
        status: 'aktif',
        studentIds: ['stu-1'],
        capacity: 20,
        progress: { done: 1, total: 10 },
      },
    ],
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
    aiSettings: { enabled: true, dailyQuota: 60, language: 'Indonesia', defaultEducationLevel: 'mahasiswa' },
    classAiConsents: [],
    studentAiAcceptances: [],
    forumMessages: [],
    speakingRecords: [],
    tutorShares: [],
    tutorSessions: [],
    tutorMessages: [],
    studentAiUsage: [],
    aiConsentAudit: [],
  };
}

describe('Kuis Live, Timer, & LocalLiveRepo', () => {
  let restoreStorage: () => void;

  beforeEach(() => {
    restoreStorage = installMemoryStorage();
    persistDb(makeEmptyWave2Db());
  });

  afterEach(() => {
    restoreStorage();
  });

  it('menghasilkan kode gabung 6 karakter tanpa I/O/0/1 dan menyaring nama peserta', () => {
    for (let i = 0; i < 30; i++) {
      const code = generateJoinCode();
      expect(code).toHaveLength(6);
      expect(code).not.toMatch(/[IO01]/);
      for (const ch of code) {
        expect(JOIN_CODE_ALPHABET.includes(ch)).toBe(true);
      }
    }
    expect(sanitizeDisplayName('   Budi   Santoso  ')).toBe('Budi Santoso');
    expect(sanitizeDisplayName('')).toBe('Peserta');
    expect(sanitizeDisplayName('tolol banget')).toBe('Peserta Hanly');
  });

  it('menghitung skor soal live beserta bonus kecepatan dan sisa waktu sinkron', () => {
    expect(
      calculateLiveQuestionPoints({ isCorrect: false, timePerQuestionSec: 20, elapsedMs: 1000, speedBonus: true })
    ).toBe(0);
    expect(
      calculateLiveQuestionPoints({ isCorrect: true, timePerQuestionSec: 20, elapsedMs: 0, speedBonus: true })
    ).toBe(150);
    expect(
      calculateLiveQuestionPoints({ isCorrect: true, timePerQuestionSec: 20, elapsedMs: 10000, speedBonus: true })
    ).toBe(125);
    expect(
      calculateLiveQuestionPoints({ isCorrect: true, timePerQuestionSec: 20, elapsedMs: 1000, speedBonus: false })
    ).toBe(100);

    expect(
      computeRemainingSeconds({ questionStartedAtServerMs: 100_000, timePerQuestionSec: 20, serverNowMs: 105_200 })
    ).toBe(15);
    expect(
      computeRemainingTimeMs({ startedAtServerMs: 100_000, nowServerMs: 105_000, timePerQuestionSec: 20 })
    ).toBe(15_000);
  });

  it('menyimpan questionsSnapshot, memvalidasi keanggotaan kelas, dan menolak kiriman ganda', async () => {
    const session = await localLiveRepo.createSession({
      quizId: 'quiz-1',
      quizTitle: 'Kuis HSK 2',
      questionsSnapshot: [
        {
          id: 'q-snap-1',
          section: 'Membaca',
          type: 'Kosakata',
          sentenceChinese: '我每天早上在 ____ 开会。',
          sentencePinyin: 'Wǒ měitiān zǎoshang zài ____ kāihuì.',
          translation: 'Saya setiap pagi rapat di kantor.',
          options: [
            { text: '办公室', pinyin: 'bàngōngshì' },
            { text: '医院', pinyin: 'yīyuàn' },
          ],
          correctIndex: 0,
          points: 10,
          explanation: '办公室 berarti kantor.',
        },
      ],
      classId: 'cls-adult',
      teacherId: 'tea-1',
      mode: 'individu',
      timePerQuestionSec: 20,
      speedBonus: true,
      leaderboardMode: 'top5',
      lateJoin: true,
    });
    expect(session.questionsSnapshot).toHaveLength(1);

    await expect(
      localLiveRepo.joinParticipant({ sessionId: session.id, studentId: 'stu-other', displayName: 'Citra' })
    ).rejects.toThrow(/tidak terdaftar/i);

    const p1 = await localLiveRepo.joinParticipant({ sessionId: session.id, studentId: 'stu-1', displayName: 'Ayu' });
    const p2 = await localLiveRepo.joinParticipant({ sessionId: session.id, studentId: 'stu-2', displayName: 'Budi' });

    const first = await localLiveRepo.submitResponse({
      sessionId: session.id,
      questionIndex: 0,
      participantId: p1.id,
      selectedIndex: 0,
      isCorrect: true,
      questionStartedAtServerMs: 1_000_000,
      timePerQuestionSec: 20,
      speedBonus: true,
      answeredAtServerMs: 1_002_000,
    });
    expect(first.accepted).toBe(true);

    const dup = await localLiveRepo.submitResponse({
      sessionId: session.id,
      questionIndex: 0,
      participantId: p1.id,
      selectedIndex: 1,
      isCorrect: false,
      questionStartedAtServerMs: 1_000_000,
      timePerQuestionSec: 20,
      speedBonus: true,
      answeredAtServerMs: 1_004_000,
    });
    expect(dup.accepted).toBe(false);

    await localLiveRepo.submitResponse({
      sessionId: session.id,
      questionIndex: 0,
      participantId: p2.id,
      selectedIndex: 0,
      isCorrect: true,
      questionStartedAtServerMs: 1_000_000,
      timePerQuestionSec: 20,
      speedBonus: true,
      answeredAtServerMs: 1_015_000,
    });

    const latest = await localLiveRepo.getSession(session.id);
    const board = buildLeaderboardRows(latest);
    expect(board.slice(0, 5).map((r) => r.displayName)).toEqual(['Ayu', 'Budi']);
    expect(board[0].score).toBeGreaterThan(board[1].score);
  });
});

describe('AI Consent Tunggal, Kuota 40/hari, Retention 30 Hari, BM25, & Speaking Coach v2', () => {
  let restoreStorage: () => void;

  beforeEach(() => {
    restoreStorage = installMemoryStorage();
    persistDb(makeEmptyWave2Db());
  });

  afterEach(() => {
    restoreStorage();
  });

  it('menggunakan satu toggle "Fitur AI untuk siswa", memblokir kelas minor tanpa checkbox ortu/sekolah, & menghapus data AI', async () => {
    const db = getDbSnapshot();
    expect(getClassAiConsent('cls-adult').enabled).toBe(true);
    expect(requiresParentOrSchoolConsent('sma')).toBe(true);
    expect(requiresParentOrSchoolConsent('mahasiswa')).toBe(false);

    const smaClass = db.classes[1];
    revokeClassAiConsent(smaClass);
    expect(getClassAiConsent('cls-sma').enabled).toBe(false);
    expect(() =>
      saveClassAiConsent(smaClass, {
        enabled: true,
        teacherChecklist: {
          parentOrSchoolInformed: false,
          privacyReviewed: true,
          humanOversightAgreed: true,
        },
      })
    ).toThrow();

    const adultClass = db.classes[0];
    saveClassAiConsent(adultClass, {
      enabled: true,
      teacherChecklist: {
        parentOrSchoolInformed: false,
        privacyReviewed: true,
        humanOversightAgreed: true,
      },
    });
    expect(getClassAiConsent('cls-adult').enabled).toBe(true);

    const preNotice = checkAndIncrementStudentQuota('stu-1', 'speakingCoach', 'cls-adult');
    expect(preNotice.allowed).toBe(false);

    acceptStudentAiNotice('stu-1', 'cls-adult');
    expect(getStudentAiAcceptance('stu-1', 'cls-adult')).not.toBeNull();

    expect(STUDENT_DAILY_LIMITS.tutor).toBe(40);
    for (let i = 0; i < STUDENT_DAILY_LIMITS.speakingCoach; i++) {
      const q = checkAndIncrementStudentQuota('stu-1', 'speakingCoach', 'cls-adult');
      expect(q.allowed).toBe(true);
    }
    expect(checkAndIncrementStudentQuota('stu-1', 'speakingCoach', 'cls-adult').allowed).toBe(false);

    const pseudo = buildStudentPseudonym('stu-1', 'cls-adult');
    expect(pseudo.startsWith('stu-')).toBe(true);
    expect(pseudo).not.toContain('Ayu');

    const nowMs = Date.now();
    await localMediaRepo.put('spk-expired', new Blob(['audio']), {
      contentType: 'audio/webm',
      size: 5,
      ownerId: 'stu-1',
      createdAtMs: nowMs - 31 * 86400 * 1000,
      expiresAtMs: nowMs - 1000,
      recordType: 'speaking',
    });
    saveSpeakingPracticeRecord({
      studentId: 'stu-1',
      pseudonymId: pseudo,
      classId: 'cls-adult',
      targetText: '你好',
      targetPinyin: 'Nǐ hǎo',
      transcript: '你好',
      rangeScore: { low: 78, high: 86 },
      confidence: 0.9,
      toneFlags: ['Bagus'],
      fluencyNote: 'Lancar',
      suggestion: 'Pertahankan',
      audioMediaKey: 'spk-expired',
      audioExpiresAtMs: nowMs - 1000,
    });

    const purgedCount = await purgeExpiredSpeakingData(nowMs);
    expect(purgedCount).toBe(1);
    expect(getDbSnapshot().speakingRecords?.[0]?.audioMediaKey).toBeUndefined();

    await deleteMyAiData('stu-1');
    expect(getDbSnapshot().speakingRecords?.length).toBe(0);

    revokeStudentAiAcceptance('stu-1', 'cls-adult');
    expect(getStudentAiAcceptance('stu-1', 'cls-adult')).toBeNull();
  });

  it('menjalankan BM25 retriever (maks 6 x 800) serta AI Gateway Speaking Coach v2 & Xiao Bao', async () => {
    const lessons: LessonPlanEntity[] = [
      {
        id: 'lp-1',
        title: 'Komunikasi Rapat Kantor',
        topic: 'Menyiapkan Jadwal Rapat',
        hskLevel: 'HSK 2',
        educationLevel: 'mahasiswa',
        durationMinutes: 60,
        teachingStyle: 'Komunikatif',
        focusSkills: ['Berbicara', 'Kosakata'],
        objectives: ['Mampu hadir rapat tepat waktu'],
        grammarFocus: '会议准时 (rapat tepat waktu)',
        vocabulary: [
          {
            hanzi: '准时',
            pinyin: 'zhǔnshí',
            meaning: 'tepat waktu',
            exampleHanzi: '请大家准时参加会议。',
            examplePinyin: 'Qǐng dàjiā zhǔnshí cānjiā huìyì.',
            exampleMeaning: 'Mohon semuanya hadir rapat tepat waktu.',
          },
        ],
        phases: [
          {
            id: 'ph-1',
            title: 'Inti',
            durationMinutes: 20,
            role: 'I',
            teacherSteps: 'Peragakan dialog',
            studentActivity: 'Latihan dialog rapat',
            targetMandarin: '会议准时开始，请准备报告',
          },
        ],
        closingReflection: 'Ulangi kosakata utama',
        homeworkSuggestion: 'Latihan dialog di rumah',
        source: 'manual',
        status: 'approved',
        history: [],
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      },
    ];
    const materials: MaterialEntity[] = [
      {
        id: 'mat-1',
        title: 'Nada Mandarin Dasar',
        hanzi: '声调',
        level: 'HSK 1',
        category: 'Pelafalan',
        type: 'Ringkasan',
        description: 'Nada kedua naik seperti pertanyaan, nada ketiga turun lalu naik. ' + 'x'.repeat(1200),
        classIds: ['cls-adult'],
        attachments: [],
        status: 'published',
        createdAt: '2026-01-01',
        views: 1,
        likes: 0,
      },
    ];

    const docs = extractClassDocuments({ lessons, materials, classId: 'cls-adult' });
    expect(docs).toHaveLength(2);
    docs.forEach((d) => expect(d.text.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS));

    const emptyRes = retrieveTopBm25Chunks('rapat', []);
    expect(emptyRes.grounded).toBe(false);

    const hitRes = retrieveTopBm25Chunks('rapat tepat waktu', docs);
    expect(hitRes.grounded).toBe(true);
    expect(hitRes.chunks.length).toBeLessThanOrEqual(MAX_CONTEXT_CHUNKS);
    expect(hitRes.chunks[0].id).toBe('lp-1');

    saveClassAiConsent(getDbSnapshot().classes[0], {
      enabled: true,
      teacherChecklist: { parentOrSchoolInformed: false, privacyReviewed: true, humanOversightAgreed: true },
    });
    acceptStudentAiNotice('stu-1', 'cls-adult');

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('/api/ai/speech')) {
        return new Response(
          JSON.stringify({
            transcriptHanzi: '我想买一杯冰茶',
            transcriptPinyin: 'Wǒ xiǎng mǎi yī bēi bīngchá',
            wordMatches: [
              { word: '我', pinyin: 'wǒ', expectedPinyin: 'wǒ', status: 'match' },
              { word: '茶', pinyin: 'chá', expectedPinyin: 'chá', status: 'close', note: 'Nada 2' },
            ],
            estimatedScore: { low: 76, high: 88 },
            overallConfidence: 0.86,
            toneFlags: ['Perjelas naik nada 2'],
            fluencyNote: 'Alur kalimat cukup lancar.',
            tips: ['Ulangi frasa 冰茶 perlahan.'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          answer: 'Fokus saya adalah membantu Anda belajar bahasa Mandarin.',
          isOffTopic: true,
          citations: hitRes.chunks.map((c) => c.title),
          grounded: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const gw = createAiGateway('server');
      const pseudo = buildStudentPseudonym('stu-1', 'cls-adult');

      const speechRes = await gw.analyzeSpeech(
        {
          pseudonymId: pseudo,
          classId: 'cls-adult',
          hskLevel: 'HSK 2',
          targetText: '我想买一杯冰茶',
          targetPinyin: 'Wǒ xiǎng mǎi yī bēi bīngchá',
          audioBase64: 'AAAA'.repeat(60),
          mimeType: 'audio/webm',
        },
        { studentId: 'stu-1' }
      );
      expect(speechRes.data.estimatedScore.low).toBeLessThanOrEqual(speechRes.data.estimatedScore.high);
      expect(speechRes.data.wordMatches.length).toBeGreaterThan(0);
      expect(speechRes.data.tips.length).toBeLessThanOrEqual(3);

      const offTopicTutor = await gw.askTutor(
        {
          pseudonymId: pseudo,
          classId: 'cls-adult',
          hskLevel: 'HSK 2',
          message: 'Bagaimana cara menyelesaikan matematika integral dan beli saham bitcoin?',
          turns: [],
          contextChunks: hitRes.chunks,
        },
        { studentId: 'stu-1' }
      );
      expect(offTopicTutor.data.isOffTopic).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('memvalidasi skema Speaking Coach v2 & Xiao Bao, menolak payload PII, dan menjaga tutorShares opt-in', async () => {
    expect(() => parseAndValidateSpeechOutput(null)).toThrow();
    expect(() => parseAndValidateTutorOutput('bad')).toThrow();

    const spValid = parseAndValidateSpeechOutput({
      transcriptHanzi: '你好',
      transcriptPinyin: 'Nǐ hǎo',
      wordMatches: [
        { word: '你', pinyin: 'nǐ', expectedPinyin: 'nǐ', status: 'match' },
        { word: '好', pinyin: 'hǎo', expectedPinyin: 'hǎo', status: 'close', note: 'Nada 3' },
      ],
      estimatedScore: { low: 70, high: 85 },
      overallConfidence: 0.85,
      toneFlags: ['Nada 3 stabil'],
      fluencyNote: 'Baik',
      tips: ['Ulangi 1x', 'Fokus nada 3', 'Rekam di tempat tenang', 'Tip keempat dipotong'],
    });
    expect(spValid.estimatedScore).toEqual({ low: 70, high: 85 });
    expect(spValid.wordMatches).toHaveLength(2);
    expect(spValid.tips).toHaveLength(3);

    const tutValid = parseAndValidateTutorOutput(
      { answer: 'Penjelasan', socraticHint: 'Pikirkan subjeknya', topicTag: 'bazi' },
      ['Bab 1']
    );
    expect(tutValid.citations).toEqual(['Bab 1']);
    expect(tutValid.grounded).toBe(true);

    const tutQuiz = parseAndValidateTutorOutput(
      {
        answer: 'Berikut 3 latihan singkat.',
        miniQuiz: [
          { question: 'Arti 水?', options: ['Air', 'Teh', 'Kopi', 'Susu'], correctIndex: 0 },
          { question: 'Arti 茶?', options: ['Air', 'Teh', 'Kopi', 'Susu'], correctIndex: 1 },
          { question: 'Arti 买?', options: ['Jual', 'Beli', 'Minum', 'Makan'], correctIndex: 1 },
        ],
      },
      []
    );
    expect(tutQuiz.miniQuiz?.length).toBe(3);

    expect(() =>
      assertNoStudentPrivacyLeak({ pseudonymId: 'stu-abc', studentEmail: 'ayu@binus.ac.id' })
    ).toThrow();
    expect(() =>
      assertNoStudentPrivacyLeak({ pseudonymId: 'stu-abc', studentId: 'stu-1' })
    ).toThrow();

    saveTutorShare({
      studentId: 'stu-1',
      classId: 'cls-adult',
      question: 'Arti kata 准时?',
      aiSummary: 'Artinya tepat waktu.',
      citations: ['Bab Rapat'],
      topicTag: 'kosakata_rapat',
    });
    expect(getDbSnapshot().tutorShares?.length).toBe(1);
    await deleteMyAiData('stu-1');
    expect(getDbSnapshot().tutorShares?.length).toBe(0);
    expect(getDbSnapshot().aiConsentAudit?.some((e) => e.action === 'student_deleted_data')).toBe(true);
  });
});
