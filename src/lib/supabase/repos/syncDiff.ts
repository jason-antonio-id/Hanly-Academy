import type { Json } from '../database.types';
import type { HanlyDatabase } from '../../../store/types';
import type { User } from '../../../types';
import type { OutboxMutationItem } from '../../sync/outboxIdb';

export type DiffEntry = Omit<OutboxMutationItem, 'seq' | 'opKey' | 'enqueuedAt'>;

function diffCollection<T extends { id: string }>(
  collection: string,
  prevArr: T[] | undefined,
  nextArr: T[] | undefined,
  updatedAtByKey: Record<string, string>,
  out: DiffEntry[]
): void {
  const prevMap = new Map((prevArr || []).map((item) => [item.id, item]));
  const nextMap = new Map((nextArr || []).map((item) => [item.id, item]));

  for (const [id, nextItem] of nextMap.entries()) {
    const prevItem = prevMap.get(id);
    if (!prevItem || JSON.stringify(prevItem) !== JSON.stringify(nextItem)) {
      let eventHint: DiffEntry['eventHint'];
      let eventMeta: DiffEntry['eventMeta'];
      if (collection === 'class') {
        const prevCls = prevItem as unknown as {
          cancelled?: boolean;
          recurrence?: {
            excludedWeekdays?: Array<{ weekday: number; fromDate: string }>;
            excludedDates?: string[];
          };
        } | undefined;
        const nextCls = nextItem as unknown as {
          cancelled?: boolean;
          recurrence?: {
            excludedWeekdays?: Array<{ weekday: number; fromDate: string }>;
            excludedDates?: string[];
          };
        };
        const prevCancelled = Boolean(prevCls?.cancelled);
        const nextCancelled = Boolean(nextCls.cancelled);
        if (!prevCancelled && nextCancelled) {
          eventHint = 'class_cancelled';
        } else if (prevCancelled && !nextCancelled && prevItem) {
          eventHint = 'class_restored';
        } else if (prevCls) {
          const prevExW = prevCls.recurrence?.excludedWeekdays || [];
          const nextExW = nextCls.recurrence?.excludedWeekdays || [];
          const addedW = nextExW.find(
            (nw) => !prevExW.some((pw) => pw.weekday === nw.weekday && pw.fromDate === nw.fromDate)
          );
          if (addedW) {
            eventHint = 'class_weekday_cancelled';
            eventMeta = { cancelledDate: addedW.fromDate, cancelledWeekday: addedW.weekday };
          } else {
            const prevExDates = prevCls.recurrence?.excludedDates || [];
            const nextExDates = nextCls.recurrence?.excludedDates || [];
            const addedDates = nextExDates.filter((d) => !prevExDates.includes(d));
            if (addedDates.length > 0) {
              eventHint = 'class_occurrence_cancelled';
              eventMeta = { cancelledDate: addedDates[addedDates.length - 1] };
            }
          }
        }
      } else if (collection === 'agenda') {
        const prevAg = prevItem as unknown as {
          cancelled?: boolean;
          recurrence?: {
            excludedDates?: string[];
            excludedWeekdays?: Array<{ weekday: number; fromDate: string }>;
          };
        } | undefined;
        const nextAg = nextItem as unknown as {
          cancelled?: boolean;
          recurrence?: {
            excludedDates?: string[];
            excludedWeekdays?: Array<{ weekday: number; fromDate: string }>;
          };
        };
        const prevCancelled = Boolean(prevAg?.cancelled);
        const nextCancelled = Boolean(nextAg.cancelled);
        if (!prevCancelled && nextCancelled) {
          eventHint = 'agenda_cancelled';
        } else if (prevAg) {
          const prevExW = prevAg.recurrence?.excludedWeekdays || [];
          const nextExW = nextAg.recurrence?.excludedWeekdays || [];
          const addedW = nextExW.find(
            (nw) => !prevExW.some((pw) => pw.weekday === nw.weekday && pw.fromDate === nw.fromDate)
          );
          if (addedW) {
            eventHint = 'agenda_weekday_cancelled';
            eventMeta = { cancelledDate: addedW.fromDate, cancelledWeekday: addedW.weekday };
          } else {
            const prevExcluded = prevAg.recurrence?.excludedDates || [];
            const nextExcluded = nextAg.recurrence?.excludedDates || [];
            const newlyExcluded = nextExcluded.filter((d) => !prevExcluded.includes(d));
            if (newlyExcluded.length > 0) {
              eventHint = 'agenda_occurrence_cancelled';
              eventMeta = { cancelledDate: newlyExcluded[newlyExcluded.length - 1] };
            }
          }
        }
      } else if (collection === 'attempt') {
        const prevAtt = prevItem as unknown as { releasedAt?: string } | undefined;
        const nextAtt = nextItem as unknown as { releasedAt?: string };
        if (nextAtt.releasedAt && prevAtt?.releasedAt !== nextAtt.releasedAt) {
          eventHint = 'attempt_released';
        }
      }
      out.push({
        collection,
        id,
        data: nextItem as unknown as Record<string, unknown>,
        baseUpdatedAt: updatedAtByKey[`${collection}:${id}`],
        ...(eventHint ? { eventHint } : {}),
        ...(eventMeta ? { eventMeta } : {}),
      });
    }
  }

  for (const [id, prevItem] of prevMap.entries()) {
    if (!nextMap.has(id)) {
      out.push({
        collection,
        id,
        data: prevItem as unknown as Record<string, unknown>,
        deleted: true,
        baseUpdatedAt: updatedAtByKey[`${collection}:${id}`],
      });
    }
  }
}

export function buildDiffMutations(
  prev: HanlyDatabase,
  next: HanlyDatabase,
  user: User,
  updatedAtByKey: Record<string, string>
): DiffEntry[] {
  const diffs: DiffEntry[] = [];

  diffCollection('class', prev.classes, next.classes, updatedAtByKey, diffs);
  diffCollection('attendance', prev.attendance, next.attendance, updatedAtByKey, diffs);
  diffCollection('material', prev.materials, next.materials, updatedAtByKey, diffs);
  diffCollection('agenda', prev.agendas, next.agendas, updatedAtByKey, diffs);
  diffCollection('announcement', prev.announcements, next.announcements, updatedAtByKey, diffs);
  diffCollection('lesson_plan', prev.lessonPlans, next.lessonPlans, updatedAtByKey, diffs);
  diffCollection('question_bank', prev.questionBank, next.questionBank, updatedAtByKey, diffs);
  diffCollection('quiz', prev.quizzes, next.quizzes, updatedAtByKey, diffs);
  diffCollection('attempt', prev.attempts, next.attempts, updatedAtByKey, diffs);
  diffCollection('student_note', prev.studentNotes, next.studentNotes, updatedAtByKey, diffs);
  diffCollection('teacher_note', prev.teacherNotes, next.teacherNotes, updatedAtByKey, diffs);
  diffCollection('flashcard', prev.flashcards, next.flashcards, updatedAtByKey, diffs);
  diffCollection('tutor_session', prev.tutorSessions, next.tutorSessions, updatedAtByKey, diffs);
  diffCollection('tutor_message', prev.tutorMessages, next.tutorMessages, updatedAtByKey, diffs);
  diffCollection('speaking', prev.speakingRecords, next.speakingRecords, updatedAtByKey, diffs);
  diffCollection('chat_thread', prev.chatThreads, next.chatThreads, updatedAtByKey, diffs);
  diffCollection('chat_message', prev.chatMessages, next.chatMessages, updatedAtByKey, diffs);
  diffCollection('ai_report', prev.aiReports, next.aiReports, updatedAtByKey, diffs);
  diffCollection('certificate', prev.certificates, next.certificates, updatedAtByKey, diffs);
  diffCollection('notification', prev.notifications, next.notifications, updatedAtByKey, diffs);

  const prevConsents = new Map((prev.classAiConsents || []).map((c) => [c.classId, c]));
  for (const c of next.classAiConsents || []) {
    const old = prevConsents.get(c.classId);
    if (!old || JSON.stringify(old) !== JSON.stringify(c)) {
      diffs.push({
        collection: 'class_ai_consent',
        id: c.classId,
        data: c as unknown as Record<string, unknown>,
      });
    }
  }

  diffCollection(
    'student_ai_acceptance',
    prev.studentAiAcceptances,
    next.studentAiAcceptances,
    updatedAtByKey,
    diffs
  );

  if (user.role === 'guru' && JSON.stringify(prev.teacherProfile) !== JSON.stringify(next.teacherProfile)) {
    diffs.push({
      collection: 'own_profile',
      id: user.id || 'me',
      data: {
        full_name: next.teacherProfile?.name || '',
        phone: next.teacherProfile?.phone || '',
        university: next.teacherProfile?.univBg || '',
      },
    });
  } else if (user.role === 'siswa') {
    const prevSelf = prev.students.find((s) => s.id === user.id);
    const nextSelf = next.students.find((s) => s.id === user.id);
    if (nextSelf && (!prevSelf || JSON.stringify(prevSelf) !== JSON.stringify(nextSelf))) {
      diffs.push({
        collection: 'own_profile',
        id: user.id || 'me',
        data: {
          full_name: nextSelf.name,
          phone: nextSelf.whatsapp || '',
          hanzi_name: nextSelf.hanzi || '',
          university: nextSelf.univ || '',
          hsk_level: nextSelf.hskLevel || '',
        },
      });
    }
  }

  if (
    JSON.stringify(prev.aiSettings) !== JSON.stringify(next.aiSettings) ||
    JSON.stringify(prev.settings) !== JSON.stringify(next.settings)
  ) {
    diffs.push({
      collection: 'user_settings',
      id: user.id || 'me',
      data: {
        aiSettings: next.aiSettings as unknown as Json,
        minAttendancePercent: next.settings.minAttendancePercent,
      },
    });
  }

  return diffs;
}
