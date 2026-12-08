import { nowDateTimeStr, todayStr } from '../../lib/date';
import { getDbSnapshot, persistDb } from '../../store/persistence';
import type {
  FlashcardEntity,
  HanlyDatabase,
  LessonPlanEntity,
  MaterialEntity,
  QuestionBankItem,
  QuizEntity,
  SpeakingPracticeRecord,
  TutorChatMessage,
  TutorChatSession,
  TutorShareEntity,
} from '../../store/types';
import { buildSimulatedLessonPlan, buildSimulatedQuestionsBatch } from './simulationData';
import {
  clearTombstone,
  markSimulationActive,
  markSimulationCleared,
  stripLegacyMarketSimData,
} from '../../lib/supabase/repos/syncTombstones';

export const SIM_ID_PREFIX = 'sim-';

export function hasAiSimulationPackage(db?: HanlyDatabase): boolean {
  const snap = db || getDbSnapshot();
  return (
    (snap.classes || []).some((c) => c.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.agendas || []).some((a) => a.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.announcements || []).some((a) => a.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.notifications || []).some((n) => n.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.lessonPlans || []).some((l) => l.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.materials || []).some((m) => m.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.questionBank || []).some((q) => q.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.quizzes || []).some((q) => q.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.tutorSessions || []).some((s) => s.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.tutorMessages || []).some((m) => m.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.tutorShares || []).some((s) => s.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.speakingRecords || []).some((r) => r.id.startsWith(SIM_ID_PREFIX)) ||
    (snap.flashcards || []).some((f) => f.id.startsWith(SIM_ID_PREFIX))
  );
}

function upsertById<T extends { id: string }>(existing: T[] | undefined, incoming: T[]): T[] {
  const incomingIds = new Set(incoming.map((item) => item.id));
  const kept = (existing || []).filter((item) => !incomingIds.has(item.id));
  return [...incoming, ...kept];
}

export function loadAiPresentationPackage(opts: {
  role: 'guru' | 'siswa';
  userId: string;
}): {
  lessonsCount: number;
  materialsCount: number;
  questionsCount: number;
  quizzesCount: number;
} {
  const db = stripLegacyMarketSimData(getDbSnapshot());
  markSimulationActive(opts.userId);
  const now = nowDateTimeStr();
  const nowIso = new Date().toISOString();
  const today = todayStr();

  const activeClasses = db.classes || [];
  const classIds = activeClasses.map((c) => c.id);
  const primaryClassId = classIds[0];
  const targetSpec =
    classIds.length > 0
      ? { mode: 'classes' as const, classIds, studentIds: [] }
      : { mode: 'all' as const, classIds: [], studentIds: [] };

  if (opts.role === 'siswa') {
    const enrolledCls = activeClasses.find((c) => c.studentIds.includes(opts.userId)) || activeClasses[0];
    const sid = opts.userId || 'siswa-sim';
    const sessionId = `${SIM_ID_PREFIX}tutor-siswa-${sid}`;
    const matRef =
      (db.materials || []).find((m) => m.status === 'published') ||
      (db.lessonPlans || []).find((l) => l.status === 'approved');

    const studentSession: TutorChatSession = {
      id: sessionId,
      ownerId: sid,
      role: 'siswa',
      classId: enrolledCls?.id,
      title: 'Mandarin Dunia Kerja: Rapat & Email (Simulasi)',
      pinned: true,
      contextTopic: 'Komunikasi Rapat & Kantor',
      sharedWithTeacher: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const studentMsgs: TutorChatMessage[] = [
      {
        id: `${SIM_ID_PREFIX}tmsg-u-${sid}`,
        sessionId,
        ownerId: sid,
        role: 'user',
        text: 'Xiao Bao, kapan memakai 负责 (fùzé) vs 参加 (cānjiā) saat berbicara tentang proyek kantor?',
        createdAt: nowIso,
      },
      {
        id: `${SIM_ID_PREFIX}tmsg-a-${sid}`,
        sessionId,
        ownerId: sid,
        role: 'assistant',
        text: [
          matRef
            ? `Mengacu pada materi kelas **${matRef.title}**:`
            : 'Mari bedakan kedua kata kerja dunia kerja ini:',
          '',
          '- Gunakan **参加 (cānjiā)** untuk menyatakan hadir atau ikut serta dalam rapat/kegiatan: *今天上午我要参加项目会议。*',
          '- Gunakan **负责 (fùzé)** untuk menyatakan tanggung jawab utama atau penanggung jawab tugas: *这个新项目由市场部负责。*',
        ].join('\n'),
        socraticHint: 'Coba susun 1 kalimat tentang tugas yang kamu tangani dengan kata 负责!',
        grounded: Boolean(matRef),
        topicTag: 'dunia_kerja',
        sources: matRef
          ? [{ id: matRef.id, title: matRef.title, sourceType: 'vocabulary' in matRef ? 'lesson' : 'material' }]
          : [],
        createdAt: nowIso,
      },
    ];

    const speakingRecord: SpeakingPracticeRecord = {
      id: `${SIM_ID_PREFIX}spk-${sid}`,
      studentId: sid,
      pseudonymId: `stu-sim-${sid.slice(0, 6)}`,
      classId: enrolledCls?.id || 'global',
      targetText: '我已经把项目报告发送到您的邮箱里了。',
      targetPinyin: 'Wǒ yǐjīng bǎ xiàngmù bàogào fāsòng dào nín de yóuxiāng lǐ le.',
      transcript: '我已经把项目报告发送到您的邮箱里了。',
      transcriptPinyin: 'Wǒ yǐjīng bǎ xiàngmù bàogào fāsòng dào nín de yóuxiāng lǐ le.',
      wordMatches: [
        { word: '我', pinyin: 'wǒ', status: 'match' },
        { word: '已经', pinyin: 'yǐjīng', status: 'match' },
        { word: '把', pinyin: 'bǎ', status: 'match' },
        { word: '项目', pinyin: 'xiàngmù', status: 'match' },
        { word: '报告', pinyin: 'bàogào', status: 'close', note: 'Nada ke-4 pada 报 dan 告 perlu ditegaskan' },
        { word: '发送', pinyin: 'fāsòng', status: 'match' },
        { word: '邮箱', pinyin: 'yóuxiāng', status: 'match' },
      ],
      rangeScore: { low: 85, high: 93 },
      confidence: 0.92,
      toneFlags: ['Nada ke-4 berurutan pada 报告 (bàogào) terdengar cukup jelas.'],
      fluencyNote: 'Tempo pelafalan stabil dan terdengar sopan untuk komunikasi profesional.',
      tips: ['Tegaskan nada ke-4 pada 项目 (xiàngmù) dan 报告 (bàogào).'],
      suggestion: 'Bagus! Kalimat laporan pengiriman email sudah siap dipakai di lingkungan kerja.',
      requestedTeacherReview: true,
      sharedWithTeacher: true,
      createdAt: now,
    };

    const sampleFlashcards: FlashcardEntity[] = [
      {
        id: `${SIM_ID_PREFIX}fc-work-1-${sid}`,
        studentId: sid,
        type: 'kosakata',
        hanzi: '会议',
        pinyin: 'huìyì',
        meaning: 'rapat / meeting',
        example: '请问，今天上午的会议几点开始？ (Permisi, rapat pagi ini dimulai pukul berapa?)',
        sourceLabel: 'Modul Dunia Kerja (Simulasi)',
        tags: ['Dunia Kerja'],
        repetition: 0,
        intervalDays: 1,
        easeFactor: 2.5,
        dueDate: today,
        createdAt: now,
      },
      {
        id: `${SIM_ID_PREFIX}fc-work-2-${sid}`,
        studentId: sid,
        type: 'kosakata',
        hanzi: '负责',
        pinyin: 'fùzé',
        meaning: 'bertanggung jawab',
        example: '这个新项目由市场部负责。',
        sourceLabel: 'Tutor Xiao Bao (Simulasi)',
        tags: ['HSK 3', 'Dunia Kerja'],
        repetition: 2,
        intervalDays: 6,
        easeFactor: 2.6,
        dueDate: today,
        createdAt: now,
      },
    ];

    for (const fc of sampleFlashcards) {
      clearTombstone('flashcard', fc.id, opts.userId);
    }

    persistDb({
      ...db,
      tutorSessions: upsertById(db.tutorSessions, [studentSession]),
      tutorMessages: upsertById(db.tutorMessages, studentMsgs),
      speakingRecords: upsertById(db.speakingRecords, [speakingRecord]),
      flashcards: upsertById(db.flashcards, sampleFlashcards),
    });

    return { lessonsCount: 0, materialsCount: 0, questionsCount: 0, quizzesCount: 0 };
  }

  const approvedSnapshot = buildSimulatedLessonPlan({
    classId: primaryClassId,
    topic: 'Komunikasi Rapat & Koordinasi Kantor',
    hskLevel: 'HSK 3',
    educationLevel: db.aiSettings?.defaultEducationLevel || 'dewasa',
    durationMinutes: 90,
    teachingStyle: 'Komunikatif & Simulasi Dunia Kerja',
    focusSkills: ['Menyimak', 'Berbicara', 'Kosakata'],
  });

  const draftSnapshot = buildSimulatedLessonPlan({
    classId: primaryClassId,
    topic: 'Laporan Proyek, Email Bisnis & Kontrak',
    hskLevel: 'HSK 4',
    educationLevel: db.aiSettings?.defaultEducationLevel || 'dewasa',
    durationMinutes: 60,
    teachingStyle: 'Studi Kasus Profesional',
    focusSkills: ['Membaca', 'Menulis', 'Tata Bahasa'],
  });

  const teacherName = db.teacherProfile?.name || 'Laoshi';

  const simLessons: LessonPlanEntity[] = [
    {
      ...approvedSnapshot,
      id: `${SIM_ID_PREFIX}lesson-work-meeting`,
      classId: primaryClassId,
      status: 'approved',
      source: 'ai',
      aiRunId: `${SIM_ID_PREFIX}run-work-lesson-1`,
      aiInitialSnapshot: approvedSnapshot,
      editRatio: 0.08,
      reviewedBy: teacherName,
      reviewedAt: now,
      approvedChecklist: {
        objectivesChecked: true,
        mandarinAccurate: true,
        pacingBalanced: true,
      },
      history: [
        {
          version: 1,
          savedAt: now,
          savedBy: teacherName,
          note: 'Modul simulasi Dunia Kerja disetujui dan tersinkronisasi ke siswa',
          snapshot: approvedSnapshot,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      ...draftSnapshot,
      id: `${SIM_ID_PREFIX}lesson-work-report`,
      classId: primaryClassId,
      status: 'draft_ai',
      source: 'ai',
      aiRunId: `${SIM_ID_PREFIX}run-work-lesson-2`,
      aiInitialSnapshot: draftSnapshot,
      history: [
        {
          version: 1,
          savedAt: now,
          savedBy: teacherName,
          note: 'Draf modul korespondensi bisnis siap ditinjau guru',
          snapshot: draftSnapshot,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const simMaterials: MaterialEntity[] = [
    {
      id: `${SIM_ID_PREFIX}mat-work-meeting`,
      title: 'Modul Dunia Kerja: Komunikasi Rapat & Jadwal Tim',
      hanzi: '会议 · 准时 · 负责',
      level: 'HSK 3',
      category: 'Dunia Kerja',
      type: 'Modul Simulasi AI',
      classIds,
      studentIds: [],
      target: targetSpec,
      status: 'published',
      description:
        '<p><strong>Kosakata Inti Dunia Kerja:</strong></p><ul><li><strong>会议</strong> (huìyì) — rapat / meeting</li><li><strong>负责</strong> (fùzé) — bertanggung jawab atas tugas</li><li><strong>准时</strong> (zhǔnshí) — tepat waktu tiba di kantor atau rapat</li></ul><p>Latih kalimat <em>请问，今天上午的会议几点开始？</em> pada AI Speaking Coach.</p>',
      attachments: [],
      views: 0,
      likes: 0,
      aiAssisted: true,
      aiRunId: `${SIM_ID_PREFIX}run-work-lesson-1`,
      createdAt: now,
      authorName: teacherName,
    },
    {
      id: `${SIM_ID_PREFIX}mat-work-email`,
      title: 'Panduan Email Bisnis: Mengirim Laporan & Kontrak Kerja',
      hanzi: '邮件 · 报告 · 合同',
      level: 'HSK 4',
      category: 'Korespondensi Bisnis',
      type: 'Modul Simulasi AI',
      classIds,
      studentIds: [],
      target: targetSpec,
      status: 'published',
      description:
        '<p>Gunakan struktur resmi saat melapor ke atasan atau klien: <strong>我已经把项目报告发送到您的邮箱里了</strong> (Saya sudah mengirimkan laporan proyek ke email Anda) serta <strong>请仔细检查合同细节</strong>.</p>',
      attachments: [],
      views: 0,
      likes: 0,
      aiAssisted: true,
      createdAt: now,
      authorName: teacherName,
    },
  ];

  const batch = buildSimulatedQuestionsBatch({
    topic: 'Komunikasi Rapat & Dunia Kerja',
    hskLevel: 'HSK 3',
    educationLevel: db.aiSettings?.defaultEducationLevel || 'dewasa',
    count: 8,
    sections: ['Membaca', 'Menulis', 'Mendengar'],
    allowedKinds: ['multiple_choice', 'arrange_words', 'pinyin_type', 'listening'],
    difficultyMix: { easy: 40, medium: 40, hard: 20 },
    includePinyin: true,
    includeExplanation: true,
  });

  const simBankItems: QuestionBankItem[] = batch.questions.map((q, idx) => ({
    ...q,
    id: `${SIM_ID_PREFIX}qb-work-${idx + 1}`,
    hskLevel: 'HSK 3',
    topic: 'Komunikasi Dunia Kerja',
    lessonPlanId: `${SIM_ID_PREFIX}lesson-work-meeting`,
    reviewStatus: 'approved',
    reviewedBy: teacherName,
    reviewedAt: now,
    createdAt: now,
    updatedAt: now,
  }));

  const simQuiz: QuizEntity = {
    id: `${SIM_ID_PREFIX}quiz-workplace`,
    title: 'Kuis Dunia Kerja HSK 3: Rapat, Email & Proyek',
    hskLevel: 'HSK 3',
    description: 'Paket latihan kosakata perkantoran, rapat, email bisnis, dan komunikasi klien yang tersinkronisasi ke siswa.',
    classIds,
    studentIds: [],
    target: targetSpec,
    status: 'published',
    timeLimitMinutes: 15,
    opensAt: `${today} 00:00`,
    closesAt: `${today} 23:59`,
    attemptsAllowed: 3,
    passingGrade: 70,
    shuffleQuestions: false,
    shuffleOptions: false,
    showAnswersAfter: 'immediately',
    allowExitResume: true,
    aiAssisted: true,
    aiRunId: `${SIM_ID_PREFIX}run-work-q-1`,
    questions: simBankItems,
  };

  const guruSessionId = `${SIM_ID_PREFIX}tutor-guru-${opts.userId}`;
  const guruSession: TutorChatSession = {
    id: guruSessionId,
    ownerId: opts.userId,
    role: 'guru',
    classId: primaryClassId,
    title: 'Aktivitas Rapat & Email Bisnis (Simulasi)',
    pinned: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const guruMsgs: TutorChatMessage[] = [
    {
      id: `${SIM_ID_PREFIX}tmsg-g-u`,
      sessionId: guruSessionId,
      ownerId: opts.userId,
      role: 'user',
      text: 'Berikan ide simulasi rapat kantor 15 menit untuk materi Mandarin Dunia Kerja.',
      createdAt: nowIso,
    },
    {
      id: `${SIM_ID_PREFIX}tmsg-g-a`,
      sessionId: guruSessionId,
      ownerId: opts.userId,
      role: 'assistant',
      text: '1. **Pembukaan Rapat (5 menit):** Siswa menanyakan jadwal dan ruang rapat dengan **请问今天上午的会议几点开始？**\n2. **Laporan Email (5 menit):** Pasangan melaporkan pengiriman dokumen memakai **我已经把报告发送到您的邮箱里了。**\n3. **Umpan Balik Cepat (5 menit):** Evaluasi ketepatan nada pada 负责 (fùzé) dan 准时 (zhǔnshí).',
      socraticHint: 'Klik "Kirim ke Rancang Pelajaran" untuk menjadikannya modul resmi kelas.',
      grounded: true,
      topicTag: 'pedagogi_dunia_kerja',
      sources: [{ id: simLessons[0].id, title: simLessons[0].title, sourceType: 'lesson' }],
      createdAt: nowIso,
    },
  ];

  const sampleShare: TutorShareEntity = {
    id: `${SIM_ID_PREFIX}share-work-1`,
    studentId: db.students[0]?.id || 'siswa-sim',
    classId: primaryClassId,
    question: 'Kapan memakai 负责 dibanding 参加 dalam rapat kantor?',
    aiSummary: 'Gunakan 参加 untuk menghadiri rapat, dan 负责 untuk peran sebagai penanggung jawab utama proyek.',
    citations: [simMaterials[0].title],
    topicTag: 'dunia_kerja',
    createdAt: now,
  };

  for (const l of simLessons) clearTombstone('lessonPlan', l.id, opts.userId);
  for (const m of simMaterials) clearTombstone('material', m.id, opts.userId);
  for (const q of simBankItems) clearTombstone('questionBank', q.id, opts.userId);
  clearTombstone('quiz', simQuiz.id, opts.userId);

  persistDb({
    ...db,
    lessonPlans: upsertById(db.lessonPlans, simLessons),
    materials: upsertById(db.materials, simMaterials),
    questionBank: upsertById(db.questionBank, simBankItems),
    quizzes: upsertById(db.quizzes, [simQuiz]),
    tutorSessions: upsertById(db.tutorSessions, [guruSession]),
    tutorMessages: upsertById(db.tutorMessages, guruMsgs),
    tutorShares: upsertById(db.tutorShares, [sampleShare]),
  });

  return {
    lessonsCount: simLessons.length,
    materialsCount: simMaterials.length,
    questionsCount: simBankItems.length,
    quizzesCount: 1,
  };
}

export function clearAiPresentationPackage(userId = ''): void {
  markSimulationCleared(userId);
  const db = getDbSnapshot();
  const keep = <T extends { id: string }>(arr: T[] | undefined): T[] =>
    (arr || []).filter((item) => !item.id.startsWith(SIM_ID_PREFIX));

  persistDb({
    ...db,
    classes: keep(db.classes),
    agendas: keep(db.agendas),
    announcements: keep(db.announcements),
    notifications: keep(db.notifications),
    lessonPlans: keep(db.lessonPlans),
    materials: keep(db.materials),
    questionBank: keep(db.questionBank),
    quizzes: keep(db.quizzes),
    tutorSessions: keep(db.tutorSessions),
    tutorMessages: keep(db.tutorMessages),
    tutorShares: keep(db.tutorShares),
    speakingRecords: keep(db.speakingRecords),
    flashcards: keep(db.flashcards),
    aiRuns: keep(db.aiRuns),
  });
}
