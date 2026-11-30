import { describe, it, expect } from 'vitest';
import {
  getClassAnalytics,
  getStudentProgressStats,
} from '../store/analytics';
import { createAttempt, gradeAttempt, submitAttempt } from '../store/attempts';
import { deleteFeedback, saveFeedback } from '../store/feedbacks';
import { getDbSnapshot, normalizeAndSyncDb, persistDb } from '../store/persistence';
import type { HanlyDatabase, StudentEntity } from '../store/types';
import {
  applyAccessibilityPrefs,
  getAccessibilityPrefs,
  saveAccessibilityPrefs,
} from '../utils/prefs';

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
  return normalizeAndSyncDb({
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
        meetingLink: '',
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
  });
}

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

describe('Part 4.2 & 4.7: student progress stats & teacher class analytics', () => {
  it('computes student weak topics, skill breakdown, attendance, and certificate eligibility', () => {
    const db = makeBaseDb();
    db.quizzes.push({
      id: 'q-cls1',
      title: 'Ujian HSK 4',
      hskLevel: 'HSK 4',
      description: '',
      target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
      classIds: ['cls-1'],
      studentIds: [],
      timeLimitMinutes: 20,
      opensAt: '2026-10-01',
      closesAt: '2027-01-01',
      attemptsAllowed: 2,
      passingGrade: 70,
      shuffleQuestions: false,
      shuffleOptions: false,
      showAnswersAfter: 'immediately',
      allowExitResume: true,
      status: 'published',
      questions: [
        {
          section: 'Membaca',
          type: 'Tata Bahasa 把字句',
          sentenceChinese: '请 ____ 这本书给我。',
          sentencePinyin: 'Qing ba zhe ben shu gei wo.',
          translation: 'Tolong berikan buku ini padaku.',
          options: [
            { text: '把', pinyin: 'bǎ' },
            { text: '被', pinyin: 'bèi' },
          ],
          correctIndex: 0,
          points: 10,
          explanation: 'Ba',
        },
        {
          section: 'Menulis',
          type: 'Kosakata Kampus',
          sentenceChinese: '我去 ____ 看书。',
          sentencePinyin: 'Wo qu tushuguan kanshu.',
          translation: 'Saya ke perpustakaan membaca.',
          options: [
            { text: '图书馆', pinyin: 'túshūguǎn' },
            { text: '食堂', pinyin: 'shítáng' },
          ],
          correctIndex: 0,
          points: 10,
          explanation: 'Perpustakaan',
        },
      ],
    });
    db.attempts.push({
      id: 'att-1',
      quizId: 'q-cls1',
      studentId: 'stu-1',
      startedAt: '2026-11-10T08:00:00Z',
      deadlineAt: '2026-11-10T08:20:00Z',
      submittedAt: '2026-11-10T08:15:00Z',
      status: 'dinilai',
      answers: { 0: 0, 1: 1 },
      flagged: [],
      timeSpentSec: 900,
      score: 10,
      percentage: 50,
      sectionStats: { membaca: { correct: 1, total: 1 }, menulis: { correct: 0, total: 1 } },
    });
    db.attendance.push(
      { id: 'at1', classId: 'cls-1', date: '2026-11-02', studentId: 'stu-1', status: 'hadir', markedAt: '2026-11-02 08:00' },
      { id: 'at2', classId: 'cls-1', date: '2026-11-04', studentId: 'stu-1', status: 'hadir', markedAt: '2026-11-04 08:00' },
      { id: 'at3', classId: 'cls-1', date: '2026-11-09', studentId: 'stu-1', status: 'izin', markedAt: '2026-11-09 08:00' }
    );

    const stats = getStudentProgressStats('stu-1', db);
    expect(stats.attendancePercent).toBe(67);
    expect(stats.skillBreakdown.membaca).toBe(100);
    expect(stats.skillBreakdown.menulis).toBe(0);
    expect(stats.weakTopics.map((w) => w.tag)).toContain('Kosakata Kampus');
    expect(stats.eligibility[0].eligible).toBe(false);
  });

  it('flags too_hard (<30%), too_easy (>95%), and at-risk students in getClassAnalytics', () => {
    const db = makeBaseDb();
    db.classes[0].studentIds = ['stu-1', 'stu-2'];
    db.quizzes.push({
      id: 'q-item',
      title: 'Evaluasi HSK 4',
      hskLevel: 'HSK 4',
      description: '',
      target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
      classIds: ['cls-1'],
      studentIds: [],
      timeLimitMinutes: 20,
      opensAt: '2026-10-01',
      closesAt: '2027-01-01',
      attemptsAllowed: 3,
      passingGrade: 70,
      shuffleQuestions: false,
      shuffleOptions: false,
      showAnswersAfter: 'immediately',
      allowExitResume: true,
      status: 'published',
      questions: [
        {
          section: 'Membaca',
          type: 'Easy Q',
          sentenceChinese: '你好',
          sentencePinyin: 'ni hao',
          translation: 'Halo',
          options: [
            { text: 'Halo', pinyin: 'ni hao' },
            { text: 'Maaf', pinyin: 'duibuqi' },
          ],
          correctIndex: 0,
          points: 10,
          explanation: 'Mudah',
        },
        {
          section: 'Membaca',
          type: 'Hard Q',
          sentenceChinese: '把字句',
          sentencePinyin: 'ba zi ju',
          translation: 'Sulit',
          options: [
            { text: 'A', pinyin: 'a' },
            { text: 'B', pinyin: 'b' },
          ],
          correctIndex: 0,
          points: 10,
          explanation: 'Sulit',
        },
      ],
    });
    db.attempts.push(
      {
        id: 'att-s1-a',
        quizId: 'q-item',
        studentId: 'stu-1',
        startedAt: '2026-11-10T08:00:00Z',
        deadlineAt: '2026-11-10T08:20:00Z',
        submittedAt: '2026-11-10T08:10:00Z',
        status: 'dinilai',
        answers: { 0: 0, 1: 1 },
        flagged: [],
        timeSpentSec: 600,
        score: 10,
        percentage: 50,
      },
      {
        id: 'att-s1-b',
        quizId: 'q-item',
        studentId: 'stu-1',
        startedAt: '2026-11-11T08:00:00Z',
        deadlineAt: '2026-11-11T08:20:00Z',
        submittedAt: '2026-11-11T08:10:00Z',
        status: 'dinilai',
        answers: { 0: 0, 1: 1 },
        flagged: [],
        timeSpentSec: 600,
        score: 10,
        percentage: 50,
      },
      {
        id: 'att-s2-a',
        quizId: 'q-item',
        studentId: 'stu-2',
        startedAt: '2026-11-11T09:00:00Z',
        deadlineAt: '2026-11-11T09:20:00Z',
        submittedAt: '2026-11-11T09:10:00Z',
        status: 'dinilai',
        answers: { 0: 0, 1: 1 },
        flagged: [],
        timeSpentSec: 600,
        score: 10,
        percentage: 50,
      }
    );
    db.attendance.push({
      id: 'att-alpa',
      classId: 'cls-1',
      date: '2026-11-09',
      studentId: 'stu-2',
      status: 'alpa',
      markedAt: '2026-11-09 08:00',
    });

    const analytics = getClassAnalytics('cls-1', db);
    expect(analytics.averageScore).toBe(50);
    expect(analytics.itemAnalysis[0].flag).toBe('too_easy');
    expect(analytics.itemAnalysis[1].flag).toBe('too_hard');
    expect(analytics.atRiskStudents.some((r) => r.student.id === 'stu-1' && r.failingAttempts === 2)).toBe(true);
    expect(analytics.atRiskStudents.some((r) => r.student.id === 'stu-2' && r.attendancePercent === 0)).toBe(true);
  });
});

describe('Part 4.4 & 4.5: accessibility preferences & user feedback CRUD', () => {
  it('saves accessibility prefs to storage and applies dataset attributes to document', () => {
    const restore = installMemoryStorageAndDom();
    try {
      const saved = saveAccessibilityPrefs('stu-1', {
        fontSize: 'large',
        reduceMotion: true,
      });
      expect(saved).toEqual({ fontSize: 'large', reduceMotion: true });
      expect(getAccessibilityPrefs('stu-1')).toEqual(saved);

      applyAccessibilityPrefs(saved);
      const ds = (globalThis as { document: { documentElement: { dataset: Record<string, string> } } }).document
        .documentElement.dataset;
      expect(ds.fontScale).toBe('large');
      expect(ds.reducedMotion).toBe('true');
    } finally {
      restore();
    }
  });

  it('saves and deletes feedback entries cleanly', () => {
    const restore = installMemoryStorageAndDom();
    try {
      persistDb(makeBaseDb());
      const created = saveFeedback({
        userId: 'stu-1',
        userName: 'Mahasiswa Uji',
        role: 'siswa',
        category: 'Saran Fitur',
        message: 'Tambahkan latihan nada HSK 3 lagi.',
      });
      expect(getDbSnapshot().feedbacks?.some((f) => f.id === created.id)).toBe(true);

      deleteFeedback(created.id);
      expect(getDbSnapshot().feedbacks?.some((f) => f.id === created.id)).toBe(false);
    } finally {
      restore();
    }
  });
});

describe('Teacher grade editing & question override sync', () => {
  it('supports manual score/percentage adjustment, preserves original score, and updates student notification', () => {
    const restore = installMemoryStorageAndDom();
    try {
      const db = makeBaseDb();
      db.quizzes.push({
        id: 'q-manual',
        title: 'Latihan HSK 4 Audio',
        hskLevel: 'HSK 4',
        description: 'Tes audio',
        target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
        classIds: ['cls-1'],
        studentIds: [],
        timeLimitMinutes: 20,
        opensAt: '2026-10-01',
        closesAt: '2027-01-01',
        attemptsAllowed: 2,
        passingGrade: 70,
        shuffleQuestions: false,
        shuffleOptions: false,
        showAnswersAfter: 'immediately',
        allowExitResume: true,
        status: 'published',
        questions: [
          {
            questionKind: 'listening',
            section: 'Mendengar',
            type: 'Menyimak',
            sentenceChinese: '听录音',
            sentencePinyin: '',
            translation: 'Dengarkan',
            options: [
              { text: '图书馆', pinyin: 'túshūguǎn' },
              { text: '食堂', pinyin: 'shítáng' },
            ],
            correctIndex: 0,
            points: 10,
            explanation: 'Audio',
          },
          {
            questionKind: 'multiple_choice',
            section: 'Membaca',
            type: 'Kosakata',
            sentenceChinese: '你好',
            sentencePinyin: 'nǐ hǎo',
            translation: 'Halo',
            options: [
              { text: 'Halo', pinyin: 'nǐ hǎo' },
              { text: 'Maaf', pinyin: 'duìbuqǐ' },
            ],
            correctIndex: 0,
            points: 10,
            explanation: 'Dasar',
          },
        ],
      });
      persistDb(db);

      const att = createAttempt('q-manual', 'stu-1');
      const submitted = submitAttempt(att.id, { 0: 1, 1: 0 }, [], 120);
      expect(submitted?.score).toBe(10);
      expect(submitted?.percentage).toBe(50);
      expect(submitted?.originalScore).toBe(10);
      expect(submitted?.originalPercentage).toBe(50);

      const updated = gradeAttempt(att.id, 'Koreksi sistem audio.', true, {
        percentage: 85,
        adjustmentReason: 'Soal nomor 1 sempat gangguan audio',
      });

      expect(updated?.status).toBe('dinilai');
      expect(updated?.percentage).toBe(85);
      expect(updated?.score).toBe(17);
      expect(updated?.originalScore).toBe(10);
      expect(updated?.originalPercentage).toBe(50);
      expect(updated?.manualAdjustment?.reason).toBe('Soal nomor 1 sempat gangguan audio');
      expect(updated?.manualAdjustment?.score).toBe(17);
      expect(updated?.manualAdjustment?.percentage).toBe(85);

      const notif = getDbSnapshot().notifications.find(
        (n) => n.audience.role === 'siswa' && n.title.includes('Latihan HSK 4 Audio')
      );
      expect(notif?.body).toContain('85%');
      expect(notif?.body).toContain('Disesuaikan dari 50% menjadi 85%');
      expect(notif?.body).toContain('Soal nomor 1 sempat gangguan audio');
    } finally {
      restore();
    }
  });

  it('recalculates score, sectionStats, student weak topics, and class analytics on questionOverrides and resets cleanly', () => {
    const restore = installMemoryStorageAndDom();
    try {
      const db = makeBaseDb();
      db.quizzes.push({
        id: 'q-override',
        title: 'PR HSK 4 Override',
        hskLevel: 'HSK 4',
        description: '',
        target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
        classIds: ['cls-1'],
        studentIds: [],
        timeLimitMinutes: 20,
        opensAt: '2026-10-01',
        closesAt: '2027-01-01',
        attemptsAllowed: 2,
        passingGrade: 70,
        shuffleQuestions: false,
        shuffleOptions: false,
        showAnswersAfter: 'immediately',
        allowExitResume: true,
        status: 'published',
        questions: [
          {
            questionKind: 'listening',
            section: 'Mendengar',
            type: 'Menyimak HSK 4',
            sentenceChinese: '请听录音',
            sentencePinyin: '',
            translation: 'Dengarkan',
            options: [
              { text: 'A', pinyin: 'a' },
              { text: 'B', pinyin: 'b' },
            ],
            correctIndex: 0,
            points: 30,
            explanation: 'Listening',
          },
          {
            questionKind: 'multiple_choice',
            section: 'Membaca',
            type: 'Kosakata Kampus',
            sentenceChinese: '去学校',
            sentencePinyin: 'qù xuéxiào',
            translation: 'Ke sekolah',
            options: [
              { text: 'Sekolah', pinyin: 'xuéxiào' },
              { text: 'Kantin', pinyin: 'shítáng' },
            ],
            correctIndex: 0,
            points: 10,
            explanation: 'Sekolah',
          },
        ],
      });
      persistDb(db);

      const att = createAttempt('q-override', 'stu-1');
      const submitted = submitAttempt(att.id, { 0: 1, 1: 0 }, [], 90);
      expect(submitted?.score).toBe(10);
      expect(submitted?.percentage).toBe(25);

      const beforeStats = getStudentProgressStats('stu-1', getDbSnapshot());
      expect(beforeStats.weakTopics.map((w) => w.tag)).toContain('Menyimak HSK 4');
      expect(getClassAnalytics('cls-1', getDbSnapshot()).itemAnalysis[0].correctRate).toBe(0);

      const overridden = gradeAttempt(att.id, 'Jawaban siswa diterima.', true, {
        questionOverrides: {
          0: { isCorrect: true, reason: 'Pengecualian pelafalan' },
        },
        adjustmentReason: 'Tandai benar soal menyimak',
      });

      expect(overridden?.score).toBe(40);
      expect(overridden?.percentage).toBe(100);
      expect(overridden?.sectionStats).toEqual({
        mendengar: { correct: 1, total: 1 },
        membaca: { correct: 1, total: 1 },
        menulis: { correct: 0, total: 0 },
      });

      const afterStats = getStudentProgressStats('stu-1', getDbSnapshot());
      expect(afterStats.weakTopics.map((w) => w.tag)).not.toContain('Menyimak HSK 4');
      expect(afterStats.skillBreakdown.mendengar).toBe(100);
      expect(getClassAnalytics('cls-1', getDbSnapshot()).itemAnalysis[0].correctRate).toBe(100);

      const reset = gradeAttempt(att.id, '', true, { resetToAuto: true });
      expect(reset?.score).toBe(10);
      expect(reset?.percentage).toBe(25);
      expect(reset?.questionOverrides).toBeUndefined();
      expect(reset?.manualAdjustment).toBeUndefined();
      expect(reset?.sectionStats).toEqual({
        mendengar: { correct: 0, total: 1 },
        membaca: { correct: 1, total: 1 },
        menulis: { correct: 0, total: 0 },
      });
    } finally {
      restore();
    }
  });
});
