import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getDbSnapshot, persistDb } from '../store/persistence';
import { expandAgendasInRange } from '../store/selectors';
import {
  buildClassSessionTiles,
  getEffectiveClassTotalSessions,
  resolveRoomSession,
} from '../store/sessionSelectors';
import {
  acceptStudentAiNotice,
  checkAndIncrementStudentQuota,
  getClassAiConsent,
  revokeClassAiConsent,
} from '../store/aiConsentStore';
import { createAiGateway } from '../services/ai';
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

function makeRoomDb(): HanlyDatabase {
  return {
    version: 2,
    students: [
      {
        id: 'stu-a',
        name: 'Ayu Lestari',
        hanzi: '阿玉',
        email: 'ayu@hanly.id',
        nim: 'stu-a',
        univ: '',
        city: 'Jakarta',
        hskLevel: 'HSK 2',
        avatarInitials: 'AL',
        createdAt: '2026-10-01',
      },
      {
        id: 'stu-unassigned',
        name: 'Bima Putra',
        hanzi: '比马',
        email: 'bima@hanly.id',
        nim: 'stu-u',
        univ: '',
        city: 'Bandung',
        hskLevel: 'HSK 1',
        avatarInitials: 'BP',
        createdAt: '2026-10-01',
      },
    ],
    classes: [
      {
        id: '7c81046f-70a1-4b6f-b672-3b630edb329d',
        code: 'I-A',
        name: 'Intermediate 5 Sesi',
        level: 'HSK 3',
        educationLevel: 'mahasiswa',
        teacherId: 'tea-1',
        scheduleText: 'Rabu 14:00 - 15:30',
        recurrence: {
          days: [3],
          startDate: '2026-11-04',
          until: '2026-12-09',
          start: '14:00',
          end: '15:30',
          excludedDates: ['2026-11-04'],
          excludedDateReasons: { '2026-11-04': 'Libur nasional' },
        },
        meetingLink: 'https://meet.hanly.id/ia',
        status: 'aktif',
        studentIds: ['stu-a'],
        capacity: 20,
        progress: { done: 1, total: 5, customTotal: true },
      },
    ],
    agendas: [
      {
        id: 'ag-nov4',
        type: 'live',
        title: 'Kelas I-A: Intermediate 5 Sesi',
        date: '2026-11-04',
        start: '14:00',
        end: '15:30',
        classIds: ['7c81046f-70a1-4b6f-b672-3b630edb329d'],
        participantIds: ['stu-a'],
        target: { mode: 'classes', classIds: ['7c81046f-70a1-4b6f-b672-3b630edb329d'], studentIds: [] },
        meetingLink: 'https://meet.hanly.id/ia',
        topic: 'Sesi Pembuka',
        notes: '',
        attachments: [],
        createdBy: 'Pengajar',
        cancelled: true,
        cancelReason: 'Libur nasional',
      },
    ],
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

describe('Room Session Count, Cancelled Nov 4 Exclusion, & Gemini AI Activation', () => {
  let restoreStorage: () => void;

  beforeEach(() => {
    restoreStorage = installMemoryStorage();
    persistDb(makeRoomDb());
  });

  afterEach(() => {
    restoreStorage();
  });

  it('excludes cancelled 2026-11-04 from calendar expansion, room resolution, and renders exact 5 sessions instead of 12', () => {
    const db = getDbSnapshot();
    const cls = db.classes[0];

    const expanded = expandAgendasInRange(db, '2026-11-01', '2026-12-15');
    const nov4Active = expanded.filter((a) => a.date === '2026-11-04' && !a.cancelled);
    expect(nov4Active.length).toBe(0);

    const resolved = resolveRoomSession(db, `live-${cls.id}`, '2026-11-04');
    expect(resolved).not.toBeNull();
    expect(resolved!.agenda.date).toBe('2026-11-11');
    expect(resolved!.agenda.cancelled).toBeFalsy();

    expect(getEffectiveClassTotalSessions(db, cls, '2026-11-04')).toBe(5);
    const tiles = buildClassSessionTiles(db, cls, resolved!.agenda, '2026-11-04');
    expect(tiles.length).toBe(5);
    expect(tiles.some((t) => t.date === '2026-11-04')).toBe(false);
    expect(tiles.map((t) => t.date)).toEqual([
      '2026-11-11',
      '2026-11-18',
      '2026-11-25',
      '2026-12-02',
      '2026-12-09',
    ]);
  });

  it('activates AI by default for enrolled & unassigned students and rejects HTML <!doctype responses cleanly', async () => {
    const db = getDbSnapshot();
    const cls = db.classes[0];

    expect(getClassAiConsent(cls.id).enabled).toBe(true);

    acceptStudentAiNotice('stu-unassigned', 'global');
    const qGlobal = checkAndIncrementStudentQuota('stu-unassigned', 'tutor');
    expect(qGlobal.allowed).toBe(true);

    revokeClassAiConsent(cls);
    acceptStudentAiNotice('stu-a', cls.id);
    const qRevoked = checkAndIncrementStudentQuota('stu-a', 'tutor', cls.id);
    expect(qRevoked.allowed).toBe(false);

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response('<!doctype html><html><body>SPA fallback</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })) as typeof fetch;

    try {
      const gw = createAiGateway('server');
      await expect(
        gw.generateLessonPlan(
          {
            topic: 'Salam & Perkenalan',
            hskLevel: 'HSK 1',
            educationLevel: 'mahasiswa',
            durationMinutes: 60,
            teachingStyle: 'Komunikatif',
            focusSkills: ['Kosakata'],
            language: 'Indonesia',
          },
          { teacherId: 'tea-1' }
        )
      ).rejects.toThrow(/HTML/i);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
