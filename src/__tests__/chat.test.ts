import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  CHAT_PAGE_SIZE,
  buildDraftLessonSnapshotFromChat,
  formatDayDividerLabel,
  groupSessionsByDate,
  isNearBottom,
  parseMarkdownLiteBlocks,
  sliceVisibleMessages,
} from '../components/chat/aiChatUtils';
import {
  createTutorSession,
  deleteAllTutorSessions,
  deleteTutorSession,
  saveTutorMessage,
  updateTutorMessageFeedback,
  updateTutorSession,
} from '../store/interactiveStore';
import { getDbSnapshot, persistDb } from '../store/persistence';
import type { HanlyDatabase, TutorChatSession } from '../store/types';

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

function makeEmptyChatDb(): HanlyDatabase {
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
    tutorSessions: [],
    tutorMessages: [],
  };
}

describe('AI Chatbot Sessions, Pagination, Auto-scroll, & Rich Rendering', () => {
  let restoreStorage: () => void;

  beforeEach(() => {
    restoreStorage = installMemoryStorage();
    persistDb(makeEmptyChatDb());
  });

  afterEach(() => {
    restoreStorage();
  });

  it('mengelola CRUD sesi chat, pin, rename, pesan, umpan balik, dan hapus semua', () => {
    const s1 = createTutorSession({ ownerId: 'stu-1', role: 'siswa', title: 'Belajar Nada 3' });
    const s2 = createTutorSession({ ownerId: 'stu-1', role: 'siswa', title: 'Pola 把字句' });
    expect(getDbSnapshot().tutorSessions).toHaveLength(2);

    updateTutorSession(s1.id, { pinned: true, title: 'Nada 3 (Disematkan)' });
    const updatedS1 = getDbSnapshot().tutorSessions?.find((s) => s.id === s1.id);
    expect(updatedS1?.pinned).toBe(true);
    expect(updatedS1?.title).toBe('Nada 3 (Disematkan)');

    const m1 = saveTutorMessage({
      sessionId: s1.id,
      ownerId: 'stu-1',
      role: 'user',
      text: 'Jelaskan nada ke-3',
    });
    const m2 = saveTutorMessage({
      sessionId: s1.id,
      ownerId: 'stu-1',
      role: 'assistant',
      text: 'Nada ke-3 turun lalu naik.',
      socraticHint: 'Coba ucapkan 买 (mǎi).',
    });
    expect(getDbSnapshot().tutorMessages).toHaveLength(2);

    updateTutorMessageFeedback(m2.id, 'down', 'wrong_pinyin');
    expect(getDbSnapshot().tutorMessages?.find((m) => m.id === m2.id)?.feedback).toBe('down');
    expect(m1.sessionId).toBe(s1.id);

    deleteTutorSession(s1.id);
    expect(getDbSnapshot().tutorSessions?.map((s) => s.id)).toEqual([s2.id]);
    expect(getDbSnapshot().tutorMessages).toHaveLength(0);

    saveTutorMessage({ sessionId: s2.id, ownerId: 'stu-1', role: 'user', text: 'Tes' });
    deleteAllTutorSessions('stu-1', 'siswa');
    expect(getDbSnapshot().tutorSessions).toHaveLength(0);
    expect(getDbSnapshot().tutorMessages).toHaveLength(0);
  });

  it('mengelompokkan riwayat sesi per tanggal lokal dan merangkai label pembatas hari', () => {
    const now = new Date(2026, 10, 24, 15, 0, 0);
    const sessions: TutorChatSession[] = [
      {
        id: 'a',
        ownerId: 'u1',
        role: 'siswa',
        title: 'Hari Ini',
        createdAt: new Date(2026, 10, 24, 10, 0).toISOString(),
        updatedAt: new Date(2026, 10, 24, 10, 0).toISOString(),
      },
      {
        id: 'b',
        ownerId: 'u1',
        role: 'siswa',
        title: 'Kemarin',
        createdAt: new Date(2026, 10, 23, 10, 0).toISOString(),
        updatedAt: new Date(2026, 10, 23, 10, 0).toISOString(),
      },
      {
        id: 'c',
        ownerId: 'u1',
        role: 'siswa',
        title: 'Minggu Ini',
        createdAt: new Date(2026, 10, 20, 10, 0).toISOString(),
        updatedAt: new Date(2026, 10, 20, 10, 0).toISOString(),
      },
      {
        id: 'd',
        ownerId: 'u1',
        role: 'siswa',
        title: 'Lama',
        createdAt: new Date(2026, 9, 10, 10, 0).toISOString(),
        updatedAt: new Date(2026, 9, 10, 10, 0).toISOString(),
      },
    ];

    const grouped = groupSessionsByDate(sessions, now);
    expect(grouped.map((g) => g.group)).toEqual([
      'Hari ini',
      'Kemarin',
      '7 hari terakhir',
      'Lebih lama',
    ]);
    expect(formatDayDividerLabel(sessions[0].createdAt, now)).toBe('Hari ini');
    expect(formatDayDividerLabel(sessions[1].createdAt, now)).toBe('Kemarin');
  });

  it('memotong paginasi 40 pesan dan menghitung ambang batas auto-scroll 80px', () => {
    const msgs = Array.from({ length: 95 }, (_, idx) => ({ id: `m-${idx}` }));
    const page1 = sliceVisibleMessages(msgs, CHAT_PAGE_SIZE);
    expect(page1.visible).toHaveLength(40);
    expect(page1.hasOlder).toBe(true);
    expect(page1.olderCount).toBe(55);
    expect(page1.visible[0].id).toBe('m-55');

    expect(isNearBottom({ scrollHeight: 1000, clientHeight: 500, scrollTop: 430 }, 80)).toBe(true);
    expect(isNearBottom({ scrollHeight: 1000, clientHeight: 500, scrollTop: 400 }, 80)).toBe(false);
  });

  it('memparsing blok markdown-lite + kartu Hanzi/pinyin dan membuat draf pelajaran dari chat guru', () => {
    const blocks = parseMarkdownLiteBlocks(
      '### Kosakata Inti\n市场 (shìchǎng) — pasar buah\n- Gunakan kata ukur 斤 (jīn)\nKalimat penutup.'
    );
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'hanzi_card', 'list_item', 'paragraph']);
    expect(blocks[1]).toMatchObject({ hanzi: '市场', pinyin: 'shìchǎng', meaning: 'pasar buah' });

    const draft = buildDraftLessonSnapshotFromChat({
      promptText: 'Ajarkan pola 把字句',
      answerText: 'Gunakan objek tentu setelah 把.\nContoh: 请把门打开。',
      hskLevel: 'HSK 4',
    });
    expect(draft.phases.reduce((sum, p) => sum + p.durationMinutes, 0)).toBe(draft.durationMinutes);
    expect(draft.vocabulary[0].exampleHanzi).toBeTruthy();
  });
});
