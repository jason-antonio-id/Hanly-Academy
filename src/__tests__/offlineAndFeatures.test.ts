import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearOutboxStore,
  enqueueOutboxOrdered,
  getOfflineSyncStats,
  readOrderedOutbox,
  recordConflictNotice,
  clearConflictNotice,
} from '../lib/sync/outboxIdb';
import {
  clearOfflineAiQueue,
  listOfflineAiQueue,
  MAX_OFFLINE_MEDIA_BYTES,
  MAX_OFFLINE_MEDIA_ITEMS,
  MAX_OFFLINE_TUTOR_PROMPTS,
  queueOfflineSpeaking,
  queueOfflineTutorPrompt,
  queueOfflineVision,
} from '../lib/sync/offlineAiQueue';
import {
  clearOfflineMaterialsCache,
  listOfflineMaterials,
  removeMaterialOffline,
  saveMaterialOffline,
} from '../lib/sync/offlineMaterials';
import { __setConnectivityForTest, getConnectivityStatus } from '../lib/sync/connectivity';
import { createAttempt, submitAttempt } from '../store/attempts';
import { createEmptyDatabase, persistDb } from '../store/persistence';
import type { HanlyDatabase } from '../store/types';

function makeOfflineTestDb(): HanlyDatabase {
  const db = createEmptyDatabase();
  db.students = [
    {
      id: 'stu-test-1',
      name: 'Siswa Uji',
      hanzi: '',
      email: 'siswa@hanly.id',
      nim: '',
      univ: 'UI',
      city: 'Depok',
      hskLevel: 'HSK 2',
      avatarInitials: 'SU',
      createdAt: '2026-11-01',
    },
  ];
  db.quizzes = [
    {
      id: 'quiz-test-1',
      title: 'Kuis Offline Test',
      hskLevel: 'HSK 2',
      description: 'Test',
      classIds: [],
      timeLimitMinutes: 15,
      opensAt: '2026-11-01',
      closesAt: '2027-01-01',
      attemptsAllowed: 1,
      passingGrade: 70,
      shuffleQuestions: false,
      shuffleOptions: false,
      showAnswersAfter: 'immediately',
      allowExitResume: true,
      status: 'published',
      questions: [
        {
          id: 'q1',
          section: 'Membaca',
          type: 'Pilihan Ganda',
          sentenceChinese: '你好',
          sentencePinyin: 'Nǐ hǎo',
          options: [
            { text: 'Halo', pinyin: 'Halo' },
            { text: 'Selamat tinggal', pinyin: 'Selamat tinggal' },
          ],
          correctIndex: 0,
          explanation: '你好 berarti Halo.',
        },
      ],
    },
  ];
  return db;
}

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

describe('Offline mode, ordered outbox, AI queue, and offline quizzes', () => {
  let restoreStorage: () => void;

  beforeEach(async () => {
    restoreStorage = installMemoryStorage();
    persistDb(makeOfflineTestDb());
    await clearOutboxStore();
    await clearOfflineAiQueue();
    await clearOfflineMaterialsCache();
    clearConflictNotice();
    __setConnectivityForTest('online');
  });

  afterEach(async () => {
    await clearOutboxStore();
    await clearOfflineAiQueue();
    await clearOfflineMaterialsCache();
    restoreStorage();
  });

  it('persists ordered outbox mutations and records conflict notices', async () => {
    await enqueueOutboxOrdered([
      { collection: 'attempts', id: 'att-1', data: { id: 'att-1', score: 10 } },
      { collection: 'flashcards', id: 'fc-1', data: { id: 'fc-1', hanzi: '水' } },
    ]);
    await enqueueOutboxOrdered([
      { collection: 'attempts', id: 'att-1', data: { id: 'att-1', score: 90 } },
    ]);

    const items = await readOrderedOutbox();
    expect(items).toHaveLength(2);
    expect(items[0].id).toBe('fc-1');
    expect(items[1].id).toBe('att-1');
    expect(items[1].data.score).toBe(90);
    expect(getOfflineSyncStats().pendingOutboxCount).toBe(2);

    recordConflictNotice('1 perubahan diperbarui dari versi terbaru server.');
    expect(getOfflineSyncStats().lastConflictMessage).toContain('versi terbaru server');

    await clearOutboxStore();
    expect(await readOrderedOutbox()).toHaveLength(0);
    expect(getOfflineSyncStats().pendingOutboxCount).toBe(0);
  });

  it('enforces offline AI queue caps (3 tutor prompts, 3 media items < 1 MB)', async () => {
    for (let i = 0; i < MAX_OFFLINE_TUTOR_PROMPTS; i++) {
      await queueOfflineTutorPrompt({
        sessionId: 'sess-1',
        ownerId: 'stu-1',
        role: 'siswa',
        pseudonymId: 'P-1',
        hskLevel: 'HSK 4',
        message: `Pertanyaan ${i + 1}`,
        mode: 'chat',
        turns: [],
        contextChunks: [],
      });
    }
    await expect(
      queueOfflineTutorPrompt({
        sessionId: 'sess-1',
        ownerId: 'stu-1',
        role: 'siswa',
        pseudonymId: 'P-1',
        hskLevel: 'HSK 4',
        message: 'Pertanyaan ke-4',
        mode: 'chat',
        turns: [],
        contextChunks: [],
      })
    ).rejects.toThrow();

    const oversizedBlob = new Blob([new Uint8Array(MAX_OFFLINE_MEDIA_BYTES + 10)], { type: 'audio/webm' });
    await expect(
      queueOfflineSpeaking({
        studentId: 'stu-1',
        pseudonymId: 'P-1',
        hskLevel: 'HSK 4',
        targetText: '你好',
        targetPinyin: 'nǐ hǎo',
        audioBlob: oversizedBlob,
      })
    ).rejects.toThrow(/1 MB/);

    const smallBlob = new Blob([new Uint8Array(2048)], { type: 'audio/webm' });
    for (let i = 0; i < MAX_OFFLINE_MEDIA_ITEMS; i++) {
      await queueOfflineSpeaking({
        studentId: 'stu-1',
        pseudonymId: 'P-1',
        hskLevel: 'HSK 4',
        targetText: '你好',
        targetPinyin: 'nǐ hǎo',
        audioBlob: smallBlob,
      });
    }
    await expect(
      queueOfflineVision({
        studentId: 'stu-1',
        pseudonymId: 'P-1',
        hskLevel: 'HSK 4',
        imageBase64: 'ZmFrZQ==',
        mimeType: 'image/jpeg',
        hintLabel: 'gelas',
      })
    ).rejects.toThrow();

    expect((await listOfflineAiQueue()).length).toBe(MAX_OFFLINE_TUTOR_PROMPTS + MAX_OFFLINE_MEDIA_ITEMS);
  });

  it('marks submitted quiz attempts with dikerjakanOffline when offline', () => {
    __setConnectivityForTest('offline');
    expect(getConnectivityStatus()).toBe('offline');

    const db = makeOfflineTestDb();
    const quiz = db.quizzes[0];
    const stu = db.students[0];
    const running = createAttempt(quiz.id, stu.id);
    const submitted = submitAttempt(running.id, { 0: 0 }, [], 42, { dikerjakanOffline: true });
    expect(submitted?.dikerjakanOffline).toBe(true);
    expect(submitted?.status).toBe('dikirim');
  });

  it('saves, lists, removes, and clears per-material offline cache', async () => {
    await saveMaterialOffline({
      id: 'mat-off-1',
      title: 'Kosakata Pasar',
      hanzi: '买东西',
      level: 'HSK 3',
      category: 'Kosakata',
      description: 'Materi belanja.',
      createdAt: '2026-11-01',
      authorName: 'Chen Laoshi',
      attachments: [],
    });

    const list1 = await listOfflineMaterials();
    expect(list1).toHaveLength(1);
    expect(list1[0].id).toBe('mat-off-1');

    await removeMaterialOffline('mat-off-1');
    expect(await listOfflineMaterials()).toHaveLength(0);
  });
});
