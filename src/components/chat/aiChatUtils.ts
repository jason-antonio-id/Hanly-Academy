import { addDays, formatDateID, parseLocalDate, toLocalDateStr } from '../../lib/date';
import type { LessonPlanSnapshot, TutorChatSession } from '../../store/types';

export const CHAT_PAGE_SIZE = 40;

export type DateGroupLabel = 'Hari ini' | 'Kemarin' | '7 hari terakhir' | 'Lebih lama';

export function isNearBottom(
  el: { scrollHeight: number; scrollTop: number; clientHeight: number },
  threshold = 80
): boolean {
  const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
  return distance <= threshold;
}

export function sliceVisibleMessages<T>(
  messages: T[],
  visibleCount: number
): { visible: T[]; hasOlder: boolean; olderCount: number } {
  if (messages.length <= visibleCount) {
    return { visible: messages, hasOlder: false, olderCount: 0 };
  }
  const start = messages.length - visibleCount;
  return {
    visible: messages.slice(start),
    hasOlder: true,
    olderCount: start,
  };
}

export function toLocalCalendarKey(isoOrDate: string): string {
  if (!isoOrDate) return toLocalDateStr(new Date());
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const parsed = new Date(isoOrDate);
  if (!Number.isNaN(parsed.getTime())) {
    return toLocalDateStr(parsed);
  }
  return toLocalDateStr(parseLocalDate(isoOrDate));
}

export function formatDayDividerLabel(isoOrDate: string, now = new Date()): string {
  const targetKey = toLocalCalendarKey(isoOrDate);
  const todayKey = toLocalDateStr(now);
  const yesterdayKey = toLocalDateStr(addDays(now, -1));
  if (targetKey === todayKey) return 'Hari ini';
  if (targetKey === yesterdayKey) return 'Kemarin';
  return formatDateID(targetKey, { withDayName: true, shortMonth: true });
}

export function groupSessionsByDate(
  sessions: TutorChatSession[],
  now = new Date()
): Array<{ group: DateGroupLabel; items: TutorChatSession[] }> {
  const todayKey = toLocalDateStr(now);
  const yesterdayKey = toLocalDateStr(addDays(now, -1));
  const weekCutoffKey = toLocalDateStr(addDays(now, -7));

  const buckets: Record<DateGroupLabel, TutorChatSession[]> = {
    'Hari ini': [],
    Kemarin: [],
    '7 hari terakhir': [],
    'Lebih lama': [],
  };

  const sorted = [...sessions].sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );

  for (const s of sorted) {
    const key = toLocalCalendarKey(s.updatedAt || s.createdAt);
    if (key === todayKey) {
      buckets['Hari ini'].push(s);
    } else if (key === yesterdayKey) {
      buckets.Kemarin.push(s);
    } else if (key >= weekCutoffKey) {
      buckets['7 hari terakhir'].push(s);
    } else {
      buckets['Lebih lama'].push(s);
    }
  }

  const order: DateGroupLabel[] = ['Hari ini', 'Kemarin', '7 hari terakhir', 'Lebih lama'];
  return order
    .filter((g) => buckets[g].length > 0)
    .map((group) => ({ group, items: buckets[group] }));
}

export interface ParsedRichBlock {
  type: 'heading' | 'list_item' | 'hanzi_card' | 'paragraph';
  text: string;
  hanzi?: string;
  pinyin?: string;
  meaning?: string;
}

export function parseMarkdownLiteBlocks(text: string): ParsedRichBlock[] {
  const lines = String(text || '').split(/\r?\n/);
  const blocks: ParsedRichBlock[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith('### ') || line.startsWith('## ')) {
      blocks.push({ type: 'heading', text: line.replace(/^#{2,3}\s+/, '') });
      continue;
    }

    if (/^([-*]|\d+\.)\s+/.test(line)) {
      blocks.push({ type: 'list_item', text: line.replace(/^([-*]|\d+\.)\s+/, '') });
      continue;
    }

    // Detect structured Mandarin card line e.g. "把 (bǎ) — menandai objek" or "把 | bǎ | arti"
    const pipeMatch = line.match(/^([\u4e00-\u9fff][^\n|]{0,30})\s*\|\s*([^|\n]{1,50})\s*\|\s*(.+)$/);
    if (pipeMatch) {
      blocks.push({
        type: 'hanzi_card',
        text: line,
        hanzi: pipeMatch[1].trim(),
        pinyin: pipeMatch[2].trim(),
        meaning: pipeMatch[3].trim(),
      });
      continue;
    }

    const parenMatch = line.match(/^([\u4e00-\u9fff，。！？、\s]{1,28})\(([^)\n]{2,55})\)\s*[—:-]\s*(.+)$/);
    if (parenMatch) {
      blocks.push({
        type: 'hanzi_card',
        text: line,
        hanzi: parenMatch[1].trim(),
        pinyin: parenMatch[2].trim(),
        meaning: parenMatch[3].trim(),
      });
      continue;
    }

    blocks.push({ type: 'paragraph', text: line });
  }

  return blocks;
}

export function buildDraftLessonSnapshotFromChat(params: {
  answerText: string;
  promptText?: string;
  hskLevel: string;
}): LessonPlanSnapshot {
  const topic = (params.promptText || 'Rencana Pelajaran dari Asisten Guru')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 72);

  const lines = params.answerText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return {
    title: `Draf: ${topic}`,
    topic,
    hskLevel: params.hskLevel || 'HSK 4',
    educationLevel: 'mahasiswa',
    durationMinutes: 60,
    teachingStyle: 'komunikatif',
    focusSkills: ['berbicara', 'tata_bahasa'],
    objectives: [
      `Memahami dan mempraktikkan topik "${topic}".`,
      'Menggunakan kosakata kunci dalam dialog kelas terstruktur.',
    ],
    vocabulary: [
      {
        hanzi: '练习',
        pinyin: 'liànxí',
        meaning: 'latihan',
        exampleHanzi: '我们一起练习句子。',
        examplePinyin: 'Wǒmen yīqǐ liànxí jùzi.',
        exampleMeaning: 'Mari kita berlatih kalimat bersama.',
      },
    ],
    grammarFocus: lines[0]?.slice(0, 180) || topic,
    phases: [
      {
        id: 'phase-1',
        title: '1. Pemanasan & Konteks',
        durationMinutes: 10,
        role: 'A',
        teacherSteps: 'Perkenalkan topik dan kaitkan dengan materi kelas sebelumnya.',
        studentActivity: 'Menjawab pertanyaan pemantik singkat secara lisan.',
        targetMandarin: topic,
      },
      {
        id: 'phase-2',
        title: '2. Penjelasan Inti & Contoh',
        durationMinutes: 20,
        role: 'I',
        teacherSteps: lines.slice(0, 3).join(' ').slice(0, 320) || 'Jelaskan pola kalimat dan contoh.',
        studentActivity: 'Membaca nyaring Hanzi dan pinyin bersama pengajar.',
        targetMandarin: '请跟我读',
      },
      {
        id: 'phase-3',
        title: '3. Latihan Terbimbing',
        durationMinutes: 20,
        role: 'AI',
        teacherSteps: 'Pandu latihan berpasangan dan koreksi nada.',
        studentActivity: 'Membuat 2 kalimat sederhana sesuai pola.',
        targetMandarin: '请造一个句子',
      },
      {
        id: 'phase-4',
        title: '4. Penutup & Refleksi',
        durationMinutes: 10,
        role: 'I',
        teacherSteps: 'Rangkum poin penting dan tetapkan tindak lanjut.',
        studentActivity: 'Menyebutkan 1 kosakata baru yang dikuasai.',
        targetMandarin: '今天学到了什么？',
      },
    ],
    closingReflection: 'Catatan draf awal dari percakapan Asisten Guru; mohon ditinjau dan disesuaikan.',
    homeworkSuggestion: 'Latih membaca ulang kosakata dan buat 3 kalimat mandiri.',
  };
}
