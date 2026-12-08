import { describe, it, expect } from 'vitest';
import {
  addDays,
  isSameDay,
  parseLocalDate,
  startOfWeek,
  toLocalDateStr,
} from '../lib/date';
import { sanitizeHtml, splitSafeLinks } from '../lib/sanitize';
import {
  applyMarkDeliveredForRole,
  applyMarkThreadRead,
  applySendChatMessage,
} from '../store/chat';
import {
  computeQuizScore,
  expandAgendasInRange,
  getClassSessionsInRange,
  isNotificationVisibleTo,
  isVisibleTo,
  normalizeTargetSpec,
  pickDefaultSessionDate,
} from '../store/selectors';
import { createUniqueId, dedupeById } from '../lib/id';
import { normalizeAndSyncDb } from '../store/persistence';
import type { HanlyDatabase, StudentEntity } from '../store/types';

function makeStudent(id: string, joinedClassAt?: Record<string, string>): StudentEntity {
  return {
    id,
    name: `Siswa ${id}`,
    hanzi: '学生',
    email: `${id}@hanly.ac.id`,
    nim: '26020001',
    univ: 'UI',
    city: 'Jakarta',
    hskLevel: 'HSK 4',
    avatarInitials: 'SS',
    createdAt: '2026-10-01',
    joinedClassAt,
  };
}

function makeBaseDb(): HanlyDatabase {
  const s1 = makeStudent('stu-1', { 'cls-1': '2026-10-01 08:00' });
  const s2 = makeStudent('stu-2');
  return {
    version: 2,
    students: [s1, s2],
    classes: [
      {
        id: 'cls-1',
        code: 'HSK4-A',
        name: 'Kelas Intensif HSK 4',
        level: 'HSK 4',
        teacherId: 'tea-1',
        scheduleText: 'Senin & Rabu 14:00 - 16:00 WIB',
        recurrence: { days: [1, 3], start: '14:00', end: '16:00', until: '2027-06-30' },
        meetingLink: 'https://zoom.us/j/123',
        status: 'aktif',
        studentIds: ['stu-1'],
        capacity: 15,
        progress: { done: 4, total: 12 },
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
  };
}

describe('lib/date.ts (local WIB safety)', () => {
  it('formats 00:30 local WIB time to the same local calendar day without UTC drift', () => {
    const earlyMorningLocal = new Date(2026, 10, 13, 0, 30, 0); // 13 Nov 2026 00:30 local
    expect(toLocalDateStr(earlyMorningLocal)).toBe('2026-11-13');
    expect(isSameDay(earlyMorningLocal, '2026-11-13')).toBe(true);
  });

  it('adds days and finds Monday startOfWeek across month boundary', () => {
    const d = parseLocalDate('2026-11-30');
    expect(toLocalDateStr(addDays(d, 2))).toBe('2026-12-02');
    const sunday = parseLocalDate('2026-11-15');
    expect(toLocalDateStr(startOfWeek(sunday))).toBe('2026-11-09');
  });
});

describe('isVisibleTo & normalizeTargetSpec (single visibility rule)', () => {
  it('strips inactive target arrays during normalization', () => {
    expect(normalizeTargetSpec({ mode: 'all', classIds: ['cls-1'], studentIds: ['stu-1'] })).toEqual({
      mode: 'all',
      classIds: [],
      studentIds: [],
    });
    expect(normalizeTargetSpec({ mode: 'classes', classIds: ['cls-1'], studentIds: ['stu-1'] })).toEqual({
      mode: 'classes',
      classIds: ['cls-1'],
      studentIds: [],
    });
    expect(normalizeTargetSpec({ mode: 'students', classIds: ['cls-1'], studentIds: ['stu-2'] })).toEqual({
      mode: 'students',
      classIds: [],
      studentIds: ['stu-2'],
    });
  });

  it('resolves all, classes, and students modes including newly registered students', () => {
    const db = makeBaseDb();
    const s1 = db.students[0];
    const s2 = db.students[1];
    const newStudent = makeStudent('stu-new');

    expect(isVisibleTo({ mode: 'all', classIds: [], studentIds: [] }, newStudent, db)).toBe(true);
    expect(isVisibleTo({ mode: 'classes', classIds: ['cls-1'], studentIds: [] }, s1, db)).toBe(true);
    expect(isVisibleTo({ mode: 'classes', classIds: ['cls-1'], studentIds: [] }, s2, db)).toBe(false);
    expect(isVisibleTo({ mode: 'students', classIds: [], studentIds: ['stu-2'] }, s2, db)).toBe(true);
    expect(isVisibleTo({ mode: 'students', classIds: [], studentIds: ['stu-2'] }, s1, db)).toBe(false);
  });

  it('resolves dynamic notifications for new students and post-join class notifications', () => {
    const db = makeBaseDb();
    const lateJoiner = makeStudent('stu-late', { 'cls-1': '2026-11-10 09:00' });
    db.classes[0].studentIds.push('stu-late');

    expect(
      isNotificationVisibleTo(
        {
          id: 'n-all',
          audience: { role: 'siswa', all: true },
          title: 'Global',
          body: 'Hi',
          type: 'pengumuman',
          link: '/siswa',
          createdAt: '2026-10-01 08:00',
          readBy: [],
        },
        'siswa',
        lateJoiner,
        db
      )
    ).toBe(true);

    expect(
      isNotificationVisibleTo(
        {
          id: 'n-old',
          audience: { role: 'siswa', classIds: ['cls-1'] },
          title: 'Old Class Info',
          body: 'Old',
          type: 'materi',
          link: '/siswa',
          createdAt: '2026-10-15 08:00',
          readBy: [],
        },
        'siswa',
        lateJoiner,
        db
      )
    ).toBe(false);

    expect(
      isNotificationVisibleTo(
        {
          id: 'n-new',
          audience: { role: 'siswa', classIds: ['cls-1'] },
          title: 'New Class Info',
          body: 'New',
          type: 'materi',
          link: '/siswa',
          createdAt: '2026-11-12 08:00',
          readBy: [],
        },
        'siswa',
        lateJoiner,
        db
      )
    ).toBe(true);
  });
});

describe('expandAgendasInRange across month and year boundaries', () => {
  it('expands Mon/Wed recurring classes cleanly across Nov-Dec and Dec-Jan boundaries', () => {
    const db = makeBaseDb();
    // 2026-11-30 is Monday, 2026-12-02 is Wednesday
    const monthBoundary = expandAgendasInRange(db, '2026-11-29', '2026-12-03');
    expect(monthBoundary.map((a) => a.date)).toEqual(['2026-11-30', '2026-12-02']);

    // 2026-12-28 Mon, 2026-12-30 Wed, 2027-01-04 Mon
    const yearBoundary = expandAgendasInRange(db, '2026-12-28', '2027-01-04');
    expect(yearBoundary.map((a) => a.date)).toEqual(['2026-12-28', '2026-12-30', '2027-01-04']);
  });
});

describe('computeQuizScore', () => {
  it('computes weighted points accurately without double counting', () => {
    const quiz = {
      questions: [
        {
          id: 'q1',
          section: 'Membaca' as const,
          type: 'Kosakata',
          sentenceChinese: 'Q1',
          sentencePinyin: 'Q1',
          translation: 'T1',
          options: [
            { text: 'A', pinyin: 'A' },
            { text: 'B', pinyin: 'B' },
          ],
          correctIndex: 1,
          points: 15,
          explanation: 'E1',
        },
        {
          id: 'q2',
          section: 'Menulis' as const,
          type: 'Tata Bahasa',
          sentenceChinese: 'Q2',
          sentencePinyin: 'Q2',
          translation: 'T2',
          options: [
            { text: 'A', pinyin: 'A' },
            { text: 'B', pinyin: 'B' },
          ],
          correctIndex: 0,
          points: 25,
          explanation: 'E2',
        },
      ],
    };

    const res = computeQuizScore(quiz, { 0: 1, 1: 1 });
    expect(res.score).toBe(15);
    expect(res.totalPoints).toBe(40);
    expect(res.percentage).toBe(38);
    expect(res.sectionStats.membaca).toEqual({ correct: 1, total: 1 });
    expect(res.sectionStats.menulis).toEqual({ correct: 0, total: 1 });
  });
});

describe('sanitize.ts XSS protection', () => {
  it('strips script tags, onerror handlers, javascript: URLs, and style attributes', () => {
    const dirty =
      '<p style="color:red">Halo <strong>Siswa</strong></p>' +
      '<script>alert("xss")</script>' +
      '<img src="x" onerror="alert(1)" />' +
      '<a href="javascript:alert(2)">klik</a>';

    const clean = sanitizeHtml(dirty);
    expect(clean).not.toMatch(/script/i);
    expect(clean).not.toMatch(/onerror/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).not.toMatch(/style=/i);
    expect(clean).toContain('<p>Halo <strong>Siswa</strong></p>');
  });

  it('safely splits only https/http URLs in plain text chat messages', () => {
    const segments = splitSafeLinks('Lihat https://hanly.ac.id atau javascript:alert(1)');
    expect(segments.some((s) => s.type === 'link' && s.value === 'https://hanly.ac.id')).toBe(true);
    expect(segments.some((s) => s.type === 'link' && s.value.includes('javascript'))).toBe(false);
  });
});

describe('chat unread counters & delivery states', () => {
  it('increments unread counts, marks delivered when recipient online, and resets unread on read', () => {
    const db = makeBaseDb();
    const { nextDb: db1, sentMessage } = applySendChatMessage(
      db,
      {
        threadId: 'stu-1',
        senderRole: 'siswa',
        senderId: 'stu-1',
        text: 'Halo Laoshi, izin bertanya.',
      },
      { recipientOnline: false, now: new Date('2026-11-13T10:00:00Z') }
    );

    expect(sentMessage.status).toBe('sent');
    expect(db1.chatThreads.find((t) => t.id === 'stu-1')?.unreadForTeacher).toBe(1);

    const db2 = applyMarkDeliveredForRole(db1, 'guru');
    expect(db2.chatMessages.find((m) => m.id === sentMessage.id)?.status).toBe('delivered');

    const db3 = applyMarkThreadRead(db2, 'stu-1', 'guru');
    expect(db3.chatMessages.find((m) => m.id === sentMessage.id)?.status).toBe('read');
    expect(db3.chatThreads.find((t) => t.id === 'stu-1')?.unreadForTeacher).toBe(0);
  });
});

describe('unique ID generation and entity deduplication', () => {
  it('generates distinct IDs in a synchronous loop', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 100; i++) {
      ids.add(createUniqueId('notif'));
    }
    expect(ids.size).toBe(100);
  });

  it('deduplicates repeated IDs in dedupeById, expandAgendasInRange, and normalizeAndSyncDb', () => {
    expect(dedupeById([{ id: 'a' }, { id: 'b' }, { id: 'a' }])).toEqual([{ id: 'a' }, { id: 'b' }]);

    const db = makeBaseDb();
    db.agendas = [
      {
        id: 'ag-dup',
        type: 'live',
        title: 'Sesi 1',
        date: '2026-11-30',
        start: '14:00',
        end: '16:00',
        classIds: ['cls-1'],
        participantIds: [],
        target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
        meetingLink: '',
        topic: 'T',
        notes: '',
        attachments: [],
        createdBy: 'Guru',
      },
      {
        id: 'ag-dup',
        type: 'live',
        title: 'Sesi 1 Duplicate',
        date: '2026-11-30',
        start: '14:00',
        end: '16:00',
        classIds: ['cls-1'],
        participantIds: [],
        target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
        meetingLink: '',
        topic: 'T',
        notes: '',
        attachments: [],
        createdBy: 'Guru',
      },
    ];

    const expanded = expandAgendasInRange(db, '2026-11-29', '2026-12-03');
    expect(expanded.filter((a) => a.id === 'ag-dup')).toHaveLength(1);

    db.notifications = [
      {
        id: 'notif-dup',
        audience: { role: 'siswa', all: true },
        title: 'A',
        body: 'A',
        type: 'pengumuman',
        link: '/siswa',
        createdAt: '2026-11-13 08:00',
        readBy: [],
      },
      {
        id: 'notif-dup',
        audience: { role: 'siswa', all: true },
        title: 'A2',
        body: 'A2',
        type: 'pengumuman',
        link: '/siswa',
        createdAt: '2026-11-13 08:00',
        readBy: [],
      },
    ];
    const normalized = normalizeAndSyncDb(db);
    expect(normalized.notifications.filter((n) => n.id === 'notif-dup')).toHaveLength(1);
    expect(normalized.agendas.filter((a) => a.id === 'ag-dup')).toHaveLength(1);
  });
});

describe('class-scoped presensi dates', () => {
  it('returns only scheduled session dates belonging to the selected class and ignores other days/classes', () => {
    const db = makeBaseDb();
    db.classes.push({
      id: 'cls-2',
      code: 'HSK4-B',
      name: 'Selasa Kamis',
      level: 'HSK 4',
      teacherId: 'tea-1',
      scheduleText: 'Selasa & Kamis 10:00 - 12:00 WIB',
      recurrence: { days: [2, 4], start: '10:00', end: '12:00', until: '2027-06-30' },
      meetingLink: 'https://zoom.us/j/456',
      status: 'aktif',
      studentIds: ['stu-2'],
      capacity: 15,
      progress: { done: 2, total: 12 },
    });

    // Nov 9 (Mon), 10 (Tue), 11 (Wed), 12 (Thu), 13 (Fri), 14 (Sat), 15 (Sun)
    const cls1Sessions = getClassSessionsInRange(db, 'cls-1', '2026-11-09', '2026-11-15');
    expect(cls1Sessions.map((s) => s.date)).toEqual(['2026-11-09', '2026-11-11']);

    const cls2Sessions = getClassSessionsInRange(db, 'cls-2', '2026-11-09', '2026-11-15');
    expect(cls2Sessions.map((s) => s.date)).toEqual(['2026-11-10', '2026-11-12']);

    // Default date picks today if scheduled, otherwise nearest past session
    expect(pickDefaultSessionDate(cls1Sessions, undefined, '2026-11-11')).toBe('2026-11-11');
    expect(pickDefaultSessionDate(cls1Sessions, undefined, '2026-11-13')).toBe('2026-11-11');
    expect(pickDefaultSessionDate(cls1Sessions, undefined, '2026-11-01')).toBe('2026-11-09');
  });
});

import { isQuestionAnswerCorrect } from '../store/analytics';
import { createAttempt, submitAttempt } from '../store/attempts';
import { getDbSnapshot, persistDb } from '../store/persistence';

function installMemoryStorageAndDom() {
  const store = new Map<string, string>();
  const origStorage = (globalThis as Record<string, unknown>).localStorage;
  const origDoc = (globalThis as Record<string, unknown>).document;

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

  if (!origDoc) {
    (globalThis as Record<string, unknown>).document = {
      documentElement: { dataset: {} as Record<string, string> },
    };
  }

  return () => {
    (globalThis as Record<string, unknown>).localStorage = origStorage;
    (globalThis as Record<string, unknown>).document = origDoc;
  };
}

describe('Part 4.1 & 4.3: multi-type quiz grading and attempt submission', () => {
  it('grades multiple_choice, arrange_words, pinyin_type, and listening questions accurately', () => {
    const arrangeQ = {
      questionKind: 'arrange_words' as const,
      section: 'Menulis' as const,
      type: 'Susun Kalimat',
      sentenceChinese: 'Susun kalimat',
      sentencePinyin: '',
      translation: 'Saya belajar Mandarin',
      options: [],
      correctIndex: 0,
      arrangedWords: ['我', '学习', '汉语'],
      points: 20,
      explanation: 'S-V-O',
    };
    expect(isQuestionAnswerCorrect(arrangeQ, ['我', '学习', '汉语'])).toBe(true);
    expect(isQuestionAnswerCorrect(arrangeQ, ['我', '汉语', '学习'])).toBe(false);

    const pinyinQ = {
      questionKind: 'pinyin_type' as const,
      section: 'Menulis' as const,
      type: 'Ketik Pinyin',
      sentenceChinese: '图书馆',
      sentencePinyin: 'túshūguǎn',
      translation: 'Perpustakaan',
      options: [],
      correctIndex: 0,
      acceptedPinyin: ['túshūguǎn', 'tu2 shu1 guan3'],
      points: 15,
      explanation: 'Nada',
    };
    expect(isQuestionAnswerCorrect(pinyinQ, 'tu2shu1guan3')).toBe(true);
    expect(isQuestionAnswerCorrect(pinyinQ, 'tú shū guǎn')).toBe(true);
    expect(isQuestionAnswerCorrect(pinyinQ, 'tushuguan')).toBe(false);
    expect(isQuestionAnswerCorrect(pinyinQ, 'nihao')).toBe(false);

    const listeningQ = {
      questionKind: 'listening' as const,
      section: 'Mendengar' as const,
      type: 'Menyimak',
      sentenceChinese: '听录音选答案',
      sentencePinyin: '',
      translation: 'Dengarkan audio',
      options: [
        { text: '图书馆', pinyin: 'túshūguǎn' },
        { text: '咖啡店', pinyin: 'kāfēidiàn' },
      ],
      correctIndex: 1,
      points: 15,
      explanation: 'Audio',
    };
    expect(isQuestionAnswerCorrect(listeningQ, 1)).toBe(true);
    expect(isQuestionAnswerCorrect(listeningQ, 0)).toBe(false);

    const mixedResult = computeQuizScore(
      { questions: [arrangeQ, pinyinQ, listeningQ] },
      { 0: ['我', '学习', '汉语'], 1: 'túshūguǎn', 2: 0 }
    );
    expect(mixedResult.score).toBe(35);
    expect(mixedResult.totalPoints).toBe(50);
    expect(mixedResult.percentage).toBe(70);
    expect(mixedResult.sectionStats.menulis).toEqual({ correct: 2, total: 2 });
    expect(mixedResult.sectionStats.mendengar).toEqual({ correct: 0, total: 1 });
  });

  it('persists graded attempt and notifies teacher on submitAttempt', () => {
    const restore = installMemoryStorageAndDom();
    try {
      const db = makeBaseDb();
      db.quizzes.push({
        id: 'quiz-mix',
        title: 'Kuis Campuran',
        hskLevel: 'HSK 3',
        description: 'Tes',
        target: { mode: 'all', classIds: [], studentIds: [] },
        classIds: [],
        studentIds: [],
        timeLimitMinutes: 15,
        opensAt: '2026-11-01',
        closesAt: '2026-12-30',
        attemptsAllowed: 3,
        passingGrade: 70,
        shuffleQuestions: false,
        shuffleOptions: false,
        showAnswersAfter: 'immediately',
        allowExitResume: true,
        status: 'published',
        questions: [
          {
            questionKind: 'arrange_words',
            section: 'Menulis',
            type: 'Susun Kalimat',
            sentenceChinese: 'Susun',
            sentencePinyin: '',
            translation: 'Dia menulis laporan',
            options: [],
            correctIndex: 0,
            arrangedWords: ['他', '写', '报告'],
            points: 10,
            explanation: 'S-V-O',
          },
        ],
      });
      persistDb(db);

      const att = createAttempt('quiz-mix', 'stu-1');
      const submitted = submitAttempt(att.id, { 0: ['他', '写', '报告'] }, [], 45);
      expect(submitted?.status).toBe('dikirim');
      expect(submitted?.percentage).toBe(100);
      expect(getDbSnapshot().notifications.some((n) => n.audience.role === 'guru')).toBe(true);
    } finally {
      restore();
    }
  });
});
