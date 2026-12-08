// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyDatabase,
  getDbSnapshot,
  persistDb,
  wipeAllHanlyData,
} from '../store/persistence';
import { deleteClass } from '../store/classes';
import { deleteMaterial } from '../store/materials';
import { deleteQuiz } from '../store/quizzes';
import { createAttempt, submitAttempt } from '../store/attempts';
import { isVisibleTo, normalizeTargetSpec } from '../store/selectors';
import {
  applyHydrateSnapshotWithTombstones,
  applyRealtimeSharedDocsWithTombstones,
} from '../lib/supabase/repos/syncBridge';
import {
  isLegacyMarketSimItem,
  isTombstoned,
  resetAllTombstonesInMemory,
} from '../lib/supabase/repos/syncTombstones';
import {
  fetchChineseTtsBlobUrl,
  getAudioGain,
  hasMandarinVoiceAvailable,
  setAudioGain,
  speakChineseText,
  stopChineseAudio,
} from '../utils/chineseAudio';
import { createAiGateway } from '../services/ai';
import type { HanlyDatabase } from '../store/types';

function makeOverhaulDb(): HanlyDatabase {
  const db = createEmptyDatabase();
  db.classes = [
    {
      id: 'cls-r1',
      code: 'MAND-3A',
      name: 'Mandarin Dunia Kerja',
      level: 'HSK 3',
      educationLevel: 'mahasiswa',
      teacherId: 'guru-1',
      scheduleText: 'Senin 09:00',
      recurrence: { days: [1], start: '09:00', end: '10:30' },
      meetingLink: '',
      status: 'aktif',
      studentIds: ['stu-enrolled'],
      capacity: 25,
      progress: { done: 0, total: 5, customTotal: true },
    },
  ];
  db.students = [
    {
      id: 'stu-enrolled',
      name: 'Budi Pratama',
      hanzi: '文迪',
      email: 'budi@hanly.id',
      nim: '202610',
      univ: 'UI',
      city: 'Jakarta',
      hskLevel: 'HSK 3',
      avatarInitials: 'BP',
      createdAt: '2026-12-01',
    },
    {
      id: 'stu-outsider',
      name: 'Sari Dewi',
      hanzi: '莎莉',
      email: 'sari@hanly.id',
      nim: '202611',
      univ: 'UI',
      city: 'Jakarta',
      hskLevel: 'HSK 3',
      avatarInitials: 'SD',
      createdAt: '2026-12-01',
    },
  ];
  db.materials = [
    {
      id: 'mat-r1',
      title: 'Kosakata Rapat Kantor',
      hanzi: '会议',
      level: 'HSK 3',
      category: 'Kosakata',
      type: 'Modul',
      classIds: ['cls-r1'],
      studentIds: [],
      target: { mode: 'classes', classIds: ['cls-r1'], studentIds: [] },
      status: 'published',
      description: 'Materi komunikasi rapat.',
      attachments: [],
      views: 0,
      likes: 0,
      createdAt: '2026-12-01 09:00',
    },
  ];
  db.quizzes = [
    {
      id: 'quiz-r1',
      title: 'Latihan Rapat Kantor',
      hskLevel: 'HSK 3',
      description: 'Kuis tanpa batas waktu.',
      classIds: ['cls-r1'],
      studentIds: [],
      target: { mode: 'classes', classIds: ['cls-r1'], studentIds: [] },
      status: 'published',
      timeLimitMinutes: 0,
      opensAt: '2026-12-01 00:00',
      closesAt: '2026-12-31 23:59',
      attemptsAllowed: 3,
      passingGrade: 70,
      shuffleQuestions: false,
      shuffleOptions: false,
      showAnswersAfter: 'immediately',
      allowExitResume: true,
      questions: [
        {
          id: 'q1',
          section: 'Membaca',
          type: 'Pilihan Ganda',
          questionKind: 'multiple_choice',
          sentenceChinese: '今天的____准时开始。',
          sentencePinyin: 'Jīntiān de ____ zhǔnshí kāishǐ.',
          translation: 'Rapat hari ini dimulai tepat waktu.',
          options: [
            { text: '会议', pinyin: 'huìyì' },
            { text: '医院', pinyin: 'yīyuàn' },
          ],
          correctIndex: 0,
          points: 100,
          explanation: '会议 berarti rapat.',
        },
      ],
    },
  ];
  return db;
}

describe('Overhaul Regression Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAllTombstonesInMemory();
    persistDb(makeOverhaulDb());
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    stopChineseAudio();
    localStorage.clear();
    resetAllTombstonesInMemory();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('wipes all hanly storage keys, tombstones, and store snapshot via wipeAllHanlyData', async () => {
    localStorage.setItem('hanly_deleted_classes_v1_guru1', JSON.stringify({ 'cls-x': 1 }));
    localStorage.setItem('hanly_sim_cleared_v1_guru1', '1');
    localStorage.setItem('hanly_tombstones_v1_guru1', JSON.stringify({ quiz: { 'q-1': 1 } }));
    localStorage.setItem('hanly.audio_gain.v1', '2.5');
    localStorage.setItem('unrelated_key', 'keep-me');

    await wipeAllHanlyData({ reload: false });

    const snap = getDbSnapshot();
    expect(snap.classes).toHaveLength(0);
    expect(snap.materials).toHaveLength(0);
    expect(snap.quizzes).toHaveLength(0);
    expect(localStorage.getItem('hanly.db.v2')).toBeNull();
    expect(localStorage.getItem('hanly_deleted_classes_v1_guru1')).toBeNull();
    expect(localStorage.getItem('hanly_sim_cleared_v1_guru1')).toBeNull();
    expect(localStorage.getItem('hanly_tombstones_v1_guru1')).toBeNull();
    expect(localStorage.getItem('hanly.audio_gain.v1')).toBeNull();
    expect(localStorage.getItem('unrelated_key')).toBe('keep-me');
  });

  it('keeps deleted material, quiz, and class gone across hydrate and realtime shared_docs events, then prunes on server absence', () => {
    const staleRemoteSnapshot = makeOverhaulDb();

    deleteMaterial('mat-r1');
    deleteQuiz('quiz-r1');
    deleteClass('cls-r1');

    expect(isTombstoned('material', 'mat-r1')).toBe(true);
    expect(isTombstoned('quiz', 'quiz-r1')).toBe(true);
    expect(isTombstoned('class', 'cls-r1')).toBe(true);

    // 1. Simulated Supabase hydrate still containing the deleted items
    const hydrated = applyHydrateSnapshotWithTombstones(
      getDbSnapshot(),
      staleRemoteSnapshot,
      'guru-1'
    );
    expect(hydrated.nextDb.materials).toHaveLength(0);
    expect(hydrated.nextDb.quizzes).toHaveLength(0);
    expect(hydrated.nextDb.classes).toHaveLength(0);
    expect(hydrated.resurrected.sharedDocIds).toContain('mat-r1');
    expect(hydrated.resurrected.quizIds).toContain('quiz-r1');
    expect(hydrated.resurrected.classes.map((c) => c.id)).toContain('cls-r1');

    // 2. Simulated Realtime shared_docs refetch still carrying the deleted material
    const afterRealtimeSharedDocs = applyRealtimeSharedDocsWithTombstones(
      hydrated.nextDb,
      {
        materials: staleRemoteSnapshot.materials,
        agendas: [],
        announcements: [],
        lessonPlans: [],
        questionBank: [],
        updatedAtByKey: {},
      },
      'guru-1'
    );
    expect(afterRealtimeSharedDocs.materials).toHaveLength(0);

    // 3. Once server confirms items are gone (empty arrays returned), tombstones are pruned
    const emptyServerSnapshot = createEmptyDatabase();
    applyHydrateSnapshotWithTombstones(afterRealtimeSharedDocs, emptyServerSnapshot, 'guru-1');
    expect(isTombstoned('material', 'mat-r1')).toBe(false);
    expect(isTombstoned('quiz', 'quiz-r1')).toBe(false);
    expect(isTombstoned('class', 'cls-r1')).toBe(false);
  });

  it('strips legacy market/apple items even without sim- prefix during Supabase hydrate filtering', () => {
    const legacyPhrase = String.fromCodePoint(0x82f9, 0x679c);
    const fakeRemote = createEmptyDatabase();
    fakeRemote.materials = [
      {
        id: 'server-uuid-legacy-mat',
        title: `Berbelanja di ${'Pasar'}`,
        hanzi: legacyPhrase,
        level: 'HSK 2',
        category: 'Kosakata',
        type: 'Modul',
        classIds: [],
        studentIds: [],
        target: { mode: 'all', classIds: [], studentIds: [] },
        status: 'published',
        description: 'Legacy',
        attachments: [],
        views: 0,
        likes: 0,
        createdAt: '2026-12-01 09:00',
      },
      {
        id: 'server-uuid-valid-mat',
        title: 'Komunikasi Tim Proyek',
        hanzi: '报告',
        level: 'HSK 3',
        category: 'Kosakata',
        type: 'Modul',
        classIds: [],
        studentIds: [],
        target: { mode: 'all', classIds: [], studentIds: [] },
        status: 'published',
        description: 'Materi valid dunia kerja.',
        attachments: [],
        views: 0,
        likes: 0,
        createdAt: '2026-12-01 09:00',
      },
    ];

    expect(isLegacyMarketSimItem(fakeRemote.materials[0])).toBe(true);
    expect(isLegacyMarketSimItem(fakeRemote.materials[1])).toBe(false);

    const hydrated = applyHydrateSnapshotWithTombstones(getDbSnapshot(), fakeRemote, 'guru-1');
    expect(hydrated.nextDb.materials.map((m) => m.id)).toEqual(['server-uuid-valid-mat']);
  });

  it('filters class-targeted material & quiz accurately using hydrated class membership', () => {
    const db = getDbSnapshot();
    const matTarget = normalizeTargetSpec(db.materials[0].target, db.materials[0].classIds, db.materials[0].studentIds);
    const quizTarget = normalizeTargetSpec(db.quizzes[0].target, db.quizzes[0].classIds, db.quizzes[0].studentIds);

    expect(isVisibleTo(matTarget, { id: 'stu-enrolled' }, db)).toBe(true);
    expect(isVisibleTo(quizTarget, { id: 'stu-enrolled' }, db)).toBe(true);

    expect(isVisibleTo(matTarget, { id: 'stu-outsider' }, db)).toBe(false);
    expect(isVisibleTo(quizTarget, { id: 'stu-outsider' }, db)).toBe(false);
  });

  it('respects unlimited quiz duration (timeLimitMinutes === 0) and guards against double submission', () => {
    const attempt = createAttempt('quiz-r1', 'stu-enrolled');
    expect(attempt.deadlineAt).toBe(attempt.startedAt);

    const beforeNotifs = getDbSnapshot().notifications.length;
    const firstSubmit = submitAttempt(attempt.id, { 0: 0 }, [], 42);
    expect(firstSubmit?.status).toBe('dikirim');
    expect(firstSubmit?.percentage).toBe(100);
    expect(getDbSnapshot().notifications.length).toBe(beforeNotifs + 1);

    const secondSubmit = submitAttempt(attempt.id, { 0: 1 }, [], 50);
    expect(secondSubmit?.status).toBe('dikirim');
    expect(secondSubmit?.percentage).toBe(100);
    expect(getDbSnapshot().notifications.length).toBe(beforeNotifs + 1);
  });

  it('uses Web Speech API synchronously without hitting /api/ai/tts by default and persists audio gain (0-3)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const spokenTexts: string[] = [];
    const speakMock = vi.fn((utt: { text: string; onstart?: () => void; onend?: () => void }) => {
      spokenTexts.push(utt.text);
      utt.onstart?.();
      utt.onend?.();
    });
    const cancelMock = vi.fn();

    class FakeUtterance {
      text: string;
      lang = '';
      rate = 1;
      volume = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(t: string) {
        this.text = t;
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [{ lang: 'zh-CN', name: 'Tingting', localService: true }],
        speak: speakMock,
        cancel: cancelMock,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    expect(hasMandarinVoiceAvailable()).toBe(true);
    expect(await fetchChineseTtsBlobUrl('今天的会议几点开始？')).toBeNull();

    setAudioGain(2.4);
    expect(getAudioGain()).toBe(2.4);
    setAudioGain(9);
    expect(getAudioGain()).toBe(3);

    const ok = await speakChineseText('今天的会议几点开始？');
    expect(ok).toBe(true);
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(spokenTexts[0]).toContain('会议');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('routes createAiGateway("server") to local simulation with zero network calls when VITE_DEMO_MODE=true', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'true');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const gateway = createAiGateway('server');
    const res = await gateway.generateLessonPlan(
      {
        topic: 'Komunikasi Rapat',
        hskLevel: 'HSK 3',
        educationLevel: 'mahasiswa',
        durationMinutes: 60,
        teachingStyle: 'Komunikatif',
        focusSkills: ['Berbicara'],
      },
      { teacherId: 'guru-1' }
    );

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.data.vocabulary.length).toBeGreaterThan(0);
  });
});
