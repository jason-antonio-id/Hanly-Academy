import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acceptStudentAiNotice,
  buildStudentPseudonym,
  saveClassAiConsent,
  STUDENT_DAILY_LIMITS,
} from '../store/aiConsentStore';
import {
  createAiGateway,
  parseAndValidateVisionOutput,
} from '../services/ai';
import { getDbSnapshot, persistDb } from '../store/persistence';
import type { HanlyDatabase } from '../store/types';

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

function makeVisionDb(): HanlyDatabase {
  return {
    version: 2,
    students: [
      {
        id: 'stu-1',
        name: 'Ayu Lestari',
        hanzi: 'Ayu Lestari',
        email: 'stu-1@hanly.id',
        nim: 'stu-1',
        univ: '',
        city: 'Depok',
        hskLevel: 'HSK 2',
        avatarInitials: 'AL',
        createdAt: '2026-01-01',
      },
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
        studentIds: ['stu-1'],
        capacity: 25,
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

describe('Foto Kata (AI Pengenalan Benda Mandarin)', () => {
  let restoreStorage: () => void;

  beforeEach(() => {
    restoreStorage = installMemoryStorage();
    persistDb(makeVisionDb());
  });

  afterEach(() => {
    restoreStorage();
  });

  it('memvalidasi skema Foto Kata, menolak foto sensitif, dan melacak kuota fotoKata', async () => {
    expect(STUDENT_DAILY_LIMITS.fotoKata).toBe(10);

    const refusedOut = parseAndValidateVisionOutput({
      refused: true,
      refusalReason: 'Terdeteksi kartu identitas.',
      hanzi: '卡',
      pinyin: 'kǎ',
      meaningId: 'kartu',
      confidence: 0.9,
    });
    expect(refusedOut.refused).toBe(true);
    expect(refusedOut.hanzi).toBe('');
    expect(refusedOut.confidence).toBe(0);

    const validOut = parseAndValidateVisionOutput({
      refused: false,
      hanzi: '杯子',
      pinyin: 'bēizi',
      meaningId: 'gelas',
      measureWord: '个 (gè)',
      confidence: 1.5,
    });
    expect(validOut.refused).toBe(false);
    expect(validOut.hanzi).toBe('杯子');
    expect(validOut.meaningId).toBe('gelas');
    expect(validOut.confidence).toBe(1);

    saveClassAiConsent(getDbSnapshot().classes[0], {
      enabled: true,
      teacherChecklist: { parentOrSchoolInformed: false, privacyReviewed: true, humanOversightAgreed: true },
    });
    acceptStudentAiNotice('stu-1', 'cls-adult');

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          refused: false,
          hanzi: '杯子',
          pinyin: 'bēizi',
          meaningId: 'gelas',
          measureWord: '个 (gè)',
          exampleSentence: '请给我一杯水。',
          examplePinyin: 'Qǐng gěi wǒ yī bēi shuǐ.',
          exampleMeaning: 'Tolong beri saya segelas air.',
          confidence: 0.94,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    try {
      const gw = createAiGateway('server');
      const visionRes = await gw.analyzePhoto(
        {
          pseudonymId: buildStudentPseudonym('stu-1', 'cls-adult'),
          classId: 'cls-adult',
          hskLevel: 'HSK 2',
          imageBase64: '',
          mimeType: 'image/jpeg',
          hintLabel: 'gelas kopi',
        },
        { studentId: 'stu-1' }
      );
      expect(visionRes.data.refused).toBe(false);
      expect(visionRes.data.hanzi).toBe('杯子');
      expect(getDbSnapshot().aiRuns?.[0]?.feature).toBe('vision_analyze');
      expect(getDbSnapshot().studentAiUsage?.[0]?.fotoKata).toBe(1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('menerima alias key (word, hanzi_text, meaning, arti) dan mencatat 300 karakter pertama saat parsing gagal', () => {
    const aliasWordArti = parseAndValidateVisionOutput({
      refused: false,
      word: '咖啡',
      pinyin: 'kāfēi',
      arti: 'kopi',
      confidence: 0.91,
    });
    expect(aliasWordArti.hanzi).toBe('咖啡');
    expect(aliasWordArti.meaningId).toBe('kopi');

    const aliasHanziTextMeaning = parseAndValidateVisionOutput({
      refused: false,
      hanzi_text: '电脑',
      pinyin: 'diànnǎo',
      meaning: 'komputer',
      confidence: 0.92,
    });
    expect(aliasHanziTextMeaning.hanzi).toBe('电脑');
    expect(aliasHanziTextMeaning.meaningId).toBe('komputer');

    const aliasNestedWords = parseAndValidateVisionOutput({
      words: [{ word: '书本', pinyin: 'shūběn', arti: 'buku' }],
      confidence: 0.87,
    });
    expect(aliasNestedWords.hanzi).toBe('书本');
    expect(aliasNestedWords.meaningId).toBe('buku');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const longRaw = 'X'.repeat(380);
      expect(() => parseAndValidateVisionOutput(longRaw)).toThrow();
      expect(errSpy).toHaveBeenCalled();
      const loggedArgs = errSpy.mock.calls[0]?.join(' ') || '';
      expect(loggedArgs).toContain('X'.repeat(300));
      expect(loggedArgs).not.toContain('X'.repeat(301));
    } finally {
      errSpy.mockRestore();
    }
  });
});
