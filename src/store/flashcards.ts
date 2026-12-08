import { FlashcardEntity, FlashcardType } from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { addDays, toLocalDateStr, todayStr } from '../lib/date';
import { clearTombstone, markTombstone } from '../lib/supabase/repos/syncTombstones';

export type Sm2Rating = 0 | 1 | 2 | 3; // 0=Lagi, 1=Sulit, 2=Baik, 3=Mudah

export function getFlashcardType(card: Pick<FlashcardEntity, 'type'>): FlashcardType {
  if (card.type === 'kalimat' || card.type === 'soal' || card.type === 'kosakata') {
    return card.type;
  }
  return 'kosakata';
}

export function normalizeFlashcard(card: FlashcardEntity): FlashcardEntity {
  const type = getFlashcardType(card);
  const meaningId = card.meaningId || card.meaning;
  return {
    ...card,
    type,
    meaningId,
  };
}

export interface FlashcardTypeCountSummary {
  due: number;
  total: number;
  mastered: number;
}

export interface FlashcardCountsByType {
  kosakata: FlashcardTypeCountSummary;
  kalimat: FlashcardTypeCountSummary;
  soal: FlashcardTypeCountSummary;
  totalDue: number;
  totalAll: number;
}

export function getFlashcardCountsByType(
  cards: FlashcardEntity[],
  studentId: string,
  today: string = todayStr()
): FlashcardCountsByType {
  const summary: FlashcardCountsByType = {
    kosakata: { due: 0, total: 0, mastered: 0 },
    kalimat: { due: 0, total: 0, mastered: 0 },
    soal: { due: 0, total: 0, mastered: 0 },
    totalDue: 0,
    totalAll: 0,
  };
  for (const c of cards) {
    if (c.studentId !== studentId) continue;
    const t = getFlashcardType(c);
    summary[t].total += 1;
    summary.totalAll += 1;
    if (c.dueDate <= today) {
      summary[t].due += 1;
      summary.totalDue += 1;
    }
    if (c.intervalDays >= 6) {
      summary[t].mastered += 1;
    }
  }
  return summary;
}

/**
 * Pure SM-2 spaced repetition calculation.
 */
export function computeSm2Update(
  card: Pick<FlashcardEntity, 'repetition' | 'intervalDays' | 'easeFactor'>,
  rating: Sm2Rating,
  baseDateStr: string = todayStr()
): { repetition: number; intervalDays: number; easeFactor: number; dueDate: string } {
  // Map UI 0..3 -> SM-2 q (1, 3, 4, 5)
  const qMap: Record<Sm2Rating, number> = { 0: 1, 1: 3, 2: 4, 3: 5 };
  const q = qMap[rating];

  let ef = card.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (ef < 1.3) ef = 1.3;
  ef = Math.round(ef * 100) / 100;

  let repetition = card.repetition;
  let intervalDays = card.intervalDays;

  if (q < 3) {
    repetition = 0;
    intervalDays = 0;
  } else {
    if (repetition === 0) {
      intervalDays = 1;
    } else if (repetition === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.round(intervalDays * ef);
    }
    if (rating === 1) {
      intervalDays = Math.max(1, Math.round(intervalDays * 0.8));
    } else if (rating === 3) {
      intervalDays = Math.max(2, Math.round(intervalDays * 1.3));
    }
    repetition += 1;
  }

  const dueDate = toLocalDateStr(addDays(baseDateStr, intervalDays));
  return { repetition, intervalDays, easeFactor: ef, dueDate };
}

export function addFlashcard(data: {
  studentId: string;
  type?: FlashcardType;
  hanzi: string;
  pinyin: string;
  meaning: string;
  meaningId?: string;
  example?: string;
  sourceQuizId?: string;
  sourceLabel?: string;
  tags?: string[];
  kalimat?: FlashcardEntity['kalimat'];
  soal?: FlashcardEntity['soal'];
}): FlashcardEntity {
  const db = getDbSnapshot();
  const list = db.flashcards || [];
  const type = data.type || 'kosakata';
  const cleanHanzi = data.hanzi.trim();

  const dup = list.find((c) => {
    if (c.studentId !== data.studentId) return false;
    if (getFlashcardType(c) !== type) return false;
    if (type === 'soal' && data.soal?.questionPrompt) {
      return (
        c.soal?.questionPrompt?.trim() === data.soal.questionPrompt.trim() &&
        c.hanzi.trim() === cleanHanzi
      );
    }
    return c.hanzi.trim() === cleanHanzi;
  });
  if (dup) return dup;

  const cleanMeaning = data.meaning.trim();
  const cleanMeaningId = (data.meaningId || cleanMeaning).trim();

  const newCard: FlashcardEntity = {
    id: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    studentId: data.studentId,
    type,
    hanzi: cleanHanzi,
    pinyin: data.pinyin.trim(),
    meaning: cleanMeaning,
    meaningId: cleanMeaningId,
    example: (data.example || '').trim(),
    sourceLabel: data.sourceLabel,
    tags: data.tags,
    kalimat:
      data.kalimat ||
      (type === 'kalimat'
        ? {
            hanzi: cleanHanzi,
            pinyin: data.pinyin.trim(),
            meaningId: cleanMeaningId,
            grammarNote: (data.example || '').trim() || undefined,
          }
        : undefined),
    soal: data.soal,
    repetition: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    dueDate: todayStr(),
    sourceQuizId: data.sourceQuizId,
    createdAt: todayStr(),
  };

  clearTombstone('flashcard', newCard.id);
  persistDb({ ...db, flashcards: [newCard, ...list] });
  return newCard;
}

export function updateFlashcard(
  cardId: string,
  patch: Partial<
    Pick<
      FlashcardEntity,
      'type' | 'hanzi' | 'pinyin' | 'meaning' | 'meaningId' | 'example' | 'sourceLabel' | 'tags' | 'kalimat' | 'soal'
    >
  >
): FlashcardEntity | null {
  const db = getDbSnapshot();
  let updated: FlashcardEntity | null = null;
  const flashcards = (db.flashcards || []).map((c) => {
    if (c.id !== cardId) return c;
    const nextType = patch.type ?? getFlashcardType(c);
    const nextHanzi = patch.hanzi !== undefined ? patch.hanzi.trim() : c.hanzi;
    const nextPinyin = patch.pinyin !== undefined ? patch.pinyin.trim() : c.pinyin;
    const nextMeaning = patch.meaning !== undefined ? patch.meaning.trim() : c.meaning;
    const nextMeaningId = patch.meaningId !== undefined ? patch.meaningId.trim() : nextMeaning;
    const nextExample = patch.example !== undefined ? patch.example.trim() : c.example;
    updated = {
      ...c,
      ...patch,
      type: nextType,
      hanzi: nextHanzi,
      pinyin: nextPinyin,
      meaning: nextMeaning,
      meaningId: nextMeaningId,
      example: nextExample,
    };
    return updated;
  });
  if (updated) {
    persistDb({ ...db, flashcards });
  }
  return updated;
}

export function moveFlashcardType(cardId: string, nextType: FlashcardType): FlashcardEntity | null {
  const db = getDbSnapshot();
  const target = (db.flashcards || []).find((c) => c.id === cardId);
  if (!target) return null;

  const patch: Partial<FlashcardEntity> = { type: nextType };
  if (nextType === 'kalimat' && !target.kalimat) {
    patch.kalimat = {
      hanzi: target.hanzi,
      pinyin: target.pinyin,
      meaningId: target.meaningId || target.meaning,
      grammarNote: target.example || undefined,
    };
  }
  if (nextType === 'soal' && !target.soal) {
    patch.soal = {
      questionPrompt: target.example || 'Apa arti atau penggunaan yang tepat dari ungkapan berikut?',
      hanzi: target.hanzi,
      pinyin: target.pinyin,
      correctAnswer: target.meaningId || target.meaning,
      explanation: target.example || `${target.hanzi} (${target.pinyin}) berarti "${target.meaning}".`,
    };
  }
  return updateFlashcard(cardId, patch);
}

export function reviewFlashcard(cardId: string, rating: Sm2Rating) {
  const db = getDbSnapshot();
  const today = todayStr();
  const flashcards = (db.flashcards || []).map((c) => {
    if (c.id !== cardId) return c;
    const next = computeSm2Update(c, rating, today);
    return {
      ...c,
      ...next,
      lastReviewedAt: new Date().toISOString(),
    };
  });
  persistDb({ ...db, flashcards });
}

export function deleteFlashcard(cardId: string) {
  markTombstone('flashcard', cardId);
  const db = getDbSnapshot();
  const flashcards = (db.flashcards || []).filter((c) => c.id !== cardId);
  persistDb({ ...db, flashcards });
}
