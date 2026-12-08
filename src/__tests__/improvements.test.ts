import { describe, it, expect } from 'vitest';
import { buildSimulatedQuestionsBatch } from '../services/ai/simulationData';
import { parseAndValidateQuestionsBatch, normalizeQuestionStem } from '../services/ai/validators';
import { resolveReviewQuestions } from '../components/quiz/quizReviewHelpers';
import {
  clearClassTombstone,
  filterTombstonedClasses,
  markClassTombstones,
  markSimulationActive,
  markSimulationCleared,
  mergeSimulationDataOnHydrate,
  stripLegacyMarketSimData,
} from '../lib/supabase/repos/syncTombstones';
import { createEmptyDatabase } from '../store/persistence';
import { findBestChineseVoice } from '../utils/chineseAudio';

describe('AI simulation question quality and variety', () => {
  it('generates unique, varied workplace questions without repetitive phrasing, legacy apple items, or constant correctIndex 0', () => {
    const batch = buildSimulatedQuestionsBatch({
      topic: 'Komunikasi Rapat & Dunia Kerja',
      hskLevel: 'HSK 3',
      educationLevel: 'sma',
      count: 14,
      sections: ['Membaca', 'Menulis', 'Mendengar'],
      allowedKinds: ['multiple_choice', 'arrange_words', 'pinyin_type', 'listening'],
      difficultyMix: { easy: 40, medium: 40, hard: 20 },
      includePinyin: true,
      includeExplanation: true,
    });

    expect(batch.questions).toHaveLength(14);
    const stems = batch.questions.map((q) => normalizeQuestionStem(q.sentenceChinese));
    expect(new Set(stems).size).toBe(14);

    const serialized = JSON.stringify(batch.questions);
    const forbiddenFruit = String.fromCodePoint(0x82f9, 0x679c);
    expect(serialized).not.toContain(forbiddenFruit);
    expect(serialized).not.toContain(`Berbelanja di ${'Pasar'}`);

    const combinedText = batch.questions.map((q) => q.sentenceChinese).join(' ');
    expect(combinedText).not.toContain('（练习');
    expect(combinedText).not.toContain('今天第');

    const mcIndexes = batch.questions
      .filter((q) => q.questionKind === 'multiple_choice' || q.questionKind === 'listening')
      .map((q) => q.correctIndex);
    expect(new Set(mcIndexes).size).toBeGreaterThan(1);
  });

  it('respects existingStems when generating subsequent workplace batches', () => {
    const first = buildSimulatedQuestionsBatch({
      topic: 'Laporan & Email Bisnis',
      hskLevel: 'HSK 3',
      educationLevel: 'sma',
      count: 5,
      sections: ['Membaca'],
      allowedKinds: ['multiple_choice'],
      difficultyMix: { easy: 50, medium: 50, hard: 0 },
      includePinyin: true,
      includeExplanation: true,
    });
    const firstStems = first.questions.map((q) => q.sentenceChinese || '').filter(Boolean);

    const second = buildSimulatedQuestionsBatch({
      topic: 'Laporan & Email Bisnis',
      hskLevel: 'HSK 3',
      educationLevel: 'sma',
      count: 5,
      sections: ['Membaca'],
      allowedKinds: ['multiple_choice'],
      difficultyMix: { easy: 50, medium: 50, hard: 0 },
      includePinyin: true,
      includeExplanation: true,
      existingStems: firstStems,
    });

    const overlap = second.questions.filter((q) =>
      firstStems.some((s) => normalizeQuestionStem(s) === normalizeQuestionStem(q.sentenceChinese))
    );
    expect(overlap).toHaveLength(0);
  });
});

describe('AI validator correctIndex parsing and consistency checks', () => {
  it('parses letter correctIndex ("B") and correctAnswer text without producing NaN', () => {
    const parsed = parseAndValidateQuestionsBatch(
      [
        {
          questionKind: 'multiple_choice',
          section: 'Membaca',
          sentenceChinese: '今天的____几点开始？',
          sentencePinyin: 'Jīntiān de ____ jǐ diǎn kāishǐ?',
          translation: 'Rapat hari ini mulai pukul berapa?',
          options: [
            { text: '哪里', pinyin: 'nǎlǐ' },
            { text: '会议', pinyin: 'huìyì' },
            { text: '什么', pinyin: 'shénme' },
            { text: '谁', pinyin: 'shéi' },
          ],
          correctIndex: 'B',
          explanation: 'Gunakan "会议" untuk menanyakan jadwal rapat.',
        },
        {
          questionKind: 'multiple_choice',
          section: 'Membaca',
          sentenceChinese: '同事们都应该____到办公室。',
          sentencePinyin: 'Tóngshìmen dōu yīnggāi ____ dào bàngōngshì.',
          translation: 'Semua rekan kerja harus tiba tepat waktu di kantor.',
          options: [
            { text: '桌子', pinyin: 'zhuōzi' },
            { text: '椅子', pinyin: 'yǐzi' },
            { text: '准时', pinyin: 'zhǔnshí' },
            { text: '手机', pinyin: 'shǒujī' },
          ],
          correctAnswer: '准时',
          explanation: 'Kata yang berarti tepat waktu di kantor adalah "准时".',
        },
      ],
      'run-test-1'
    );

    expect(parsed[0].correctIndex).toBe(1);
    expect(parsed[0].aiIssues).toBeUndefined();
    expect(parsed[1].correctIndex).toBe(2);
    expect(parsed[1].aiIssues).toBeUndefined();
  });

  it('flags explanation contradicting correctIndex and populates acceptedPinyin for pinyin_type', () => {
    const parsed = parseAndValidateQuestionsBatch(
      [
        {
          questionKind: 'multiple_choice',
          section: 'Membaca',
          sentenceChinese: '今天天气很____。',
          sentencePinyin: 'Jīntiān tiānqì hěn ____.',
          options: [
            { text: '热', pinyin: 'rè' },
            { text: '冷', pinyin: 'lěng' },
            { text: '好', pinyin: 'hǎo' },
            { text: '快', pinyin: 'kuài' },
          ],
          correctIndex: 0,
          explanation: 'Jawaban yang benar adalah Opsi B karena cuaca dingin.',
        },
        {
          questionKind: 'pinyin_type',
          section: 'Menulis',
          sentenceChinese: '菜单',
          sentencePinyin: 'càidān',
          explanation: '"菜单" dibaca càidān.',
        },
      ],
      'run-test-2'
    );

    expect(parsed[0].aiIssues?.some((i) => i.includes('Opsi B'))).toBe(true);
    expect(parsed[1].acceptedPinyin).toEqual(['càidān']);
    expect(parsed[1].aiIssues).toBeUndefined();
  });
});

describe('Quiz review revealedKeys hydration', () => {
  it('hydrates acceptedPinyin and arrangedWords from revealedKeys on student review', () => {
    const resolved = resolveReviewQuestions(
      [
        {
          section: 'Menulis',
          type: 'Ketik Pinyin',
          questionKind: 'pinyin_type',
          sentenceChinese: '图书馆',
          sentencePinyin: '',
          translation: 'Perpustakaan',
          options: [],
          correctIndex: -1,
          points: 10,
          explanation: '',
        },
        {
          section: 'Menulis',
          type: 'Susun Kalimat',
          questionKind: 'arrange_words',
          sentenceChinese: 'Susun kalimat',
          sentencePinyin: '',
          translation: 'Saya menulis laporan',
          options: [],
          correctIndex: -1,
          points: 15,
          explanation: '',
        },
      ],
      'siswa',
      [
        {
          index: 0,
          correctIndex: 0,
          explanation: 'Dibaca túshūguǎn.',
          acceptedAnswers: ['túshūguǎn', 'tu2shu1guan3'],
        },
        {
          index: 1,
          correctIndex: 0,
          explanation: 'Urutan S-P-O.',
          acceptedAnswers: ['我', '写', '报告'],
        },
      ]
    );

    expect(resolved[0].acceptedPinyin).toEqual(['túshūguǎn', 'tu2shu1guan3']);
    expect(resolved[0].explanation).toBe('Dibaca túshūguǎn.');
    expect(resolved[1].arrangedWords).toEqual(['我', '写', '报告']);
  });
});

describe('Sync tombstones for deleted classes and simulation preservation', () => {
  it('filters tombstoned classes so deleted classes cannot reappear during hydrate', () => {
    markClassTombstones(['cls-del-1'], 'guru-1');
    const res = filterTombstonedClasses(
      [{ id: 'cls-del-1', name: 'Deleted' }, { id: 'cls-keep-2', name: 'Active' }],
      'guru-1'
    );
    expect(res.kept.map((c) => c.id)).toEqual(['cls-keep-2']);
    expect(res.resurrected.map((c) => c.id)).toEqual(['cls-del-1']);
    clearClassTombstone('cls-del-1', 'guru-1');
  });

  it('preserves sim-* items across remote hydration until explicitly cleared', () => {
    markSimulationActive('guru-2');
    const localDb = createEmptyDatabase();
    localDb.materials.push({
      id: 'sim-mat-1',
      title: 'Simulasi Materi',
      hanzi: '你好',
      level: 'HSK 1',
      category: 'Percakapan',
      type: 'Modul',
      classIds: [],
      studentIds: [],
      target: { mode: 'all', classIds: [], studentIds: [] },
      status: 'published',
      description: 'Konten',
      attachments: [],
      views: 0,
      likes: 0,
      createdAt: '2026-12-03 10:00',
      authorName: 'Laoshi',
    });

    const remoteDb = createEmptyDatabase();
    const hydratedWhileActive = mergeSimulationDataOnHydrate(localDb, remoteDb, 'guru-2');
    expect(hydratedWhileActive.materials.some((m) => m.id === 'sim-mat-1')).toBe(true);

    markSimulationCleared('guru-2');
    const hydratedAfterClear = mergeSimulationDataOnHydrate(localDb, remoteDb, 'guru-2');
    expect(hydratedAfterClear.materials.some((m) => m.id === 'sim-mat-1')).toBe(false);
  });

  it('strips legacy sim-quiz-market even when local DB still holds old cached market data', () => {
    const dirty = createEmptyDatabase();
    dirty.quizzes.push({
      id: 'sim-quiz-market',
      title: 'Kuis Pasar Lama',
      hskLevel: 'HSK 3',
      description: 'Legacy',
      classIds: [],
      studentIds: [],
      target: { mode: 'all', classIds: [], studentIds: [] },
      status: 'published',
      timeLimitMinutes: 10,
      opensAt: '2026-12-01 00:00',
      closesAt: '2026-12-31 23:59',
      attemptsAllowed: 1,
      passingGrade: 70,
      shuffleQuestions: false,
      shuffleOptions: false,
      showAnswersAfter: 'immediately',
      allowExitResume: true,
      questions: [],
    });
    const cleaned = stripLegacyMarketSimData(dirty);
    expect(cleaned.quizzes).toHaveLength(0);
  });
});

describe('Chinese voice selection helper', () => {
  it('prefers neural zh-CN Mandarin voice and excludes Cantonese zh-HK voices', () => {
    const en = { lang: 'en-US', name: 'Samantha' } as SpeechSynthesisVoice;
    const yue = { lang: 'zh-HK', name: 'Sin-ji Cantonese' } as SpeechSynthesisVoice;
    const zhTw = { lang: 'zh-TW', name: 'Mei-Jia' } as SpeechSynthesisVoice;
    const zhCn = { lang: 'zh-CN', name: 'Tingting' } as SpeechSynthesisVoice;
    const zhNeural = { lang: 'zh-CN', name: 'Microsoft Xiaoxiao Online (Natural) - Chinese' } as SpeechSynthesisVoice;

    expect(findBestChineseVoice([en, yue])?.name).toBeUndefined();
    expect(findBestChineseVoice([en, yue, zhTw, zhCn, zhNeural])?.name).toBe(
      'Microsoft Xiaoxiao Online (Natural) - Chinese'
    );
    expect(findBestChineseVoice([en])?.name).toBeUndefined();
  });
});
