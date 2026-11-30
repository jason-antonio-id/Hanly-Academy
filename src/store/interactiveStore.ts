import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { getDbSnapshot, persistDb } from './persistence';
import type {
  ForumMessageEntity,
  SpeakingPracticeRecord,
  TutorChatMessage,
  TutorChatSession,
  TutorShareEntity,
} from './types';

export function postForumMessage(input: {
  classId: string;
  agendaId?: string;
  authorId: string;
  authorName: string;
  authorRole: 'guru' | 'siswa';
  text: string;
  referenceLabel?: string;
}): ForumMessageEntity {
  const db = getDbSnapshot();
  const msg: ForumMessageEntity = {
    id: createUniqueId('forum'),
    classId: input.classId,
    agendaId: input.agendaId,
    authorId: input.authorId,
    authorName: input.authorName,
    authorRole: input.authorRole,
    text: input.text.trim(),
    referenceLabel: input.referenceLabel,
    createdAt: nowDateTimeStr(),
  };
  persistDb({
    ...db,
    forumMessages: [msg, ...(db.forumMessages || [])],
  });
  return msg;
}

export function saveSpeakingPracticeRecord(
  record: Omit<SpeakingPracticeRecord, 'id' | 'createdAt'>
): SpeakingPracticeRecord {
  const db = getDbSnapshot();
  const entry: SpeakingPracticeRecord = {
    ...record,
    id: createUniqueId('spk'),
    createdAt: nowDateTimeStr(),
  };
  persistDb({
    ...db,
    speakingRecords: [entry, ...(db.speakingRecords || [])].slice(0, 120),
  });
  return entry;
}

export function updateSpeakingTeacherComment(
  recordId: string,
  comment: string,
  overrideNote?: string
): void {
  const db = getDbSnapshot();
  const now = nowDateTimeStr();
  const next = (db.speakingRecords || []).map((r) =>
    r.id === recordId
      ? {
          ...r,
          teacherComment: comment.trim(),
          teacherOverrideNote: overrideNote?.trim(),
          teacherReviewedAt: now,
        }
      : r
  );
  persistDb({ ...db, speakingRecords: next });
}

export function saveTutorShare(input: Omit<TutorShareEntity, 'id' | 'createdAt'>): TutorShareEntity {
  const db = getDbSnapshot();
  const entry: TutorShareEntity = {
    ...input,
    id: createUniqueId('tshare'),
    createdAt: nowDateTimeStr(),
  };
  persistDb({
    ...db,
    tutorShares: [entry, ...(db.tutorShares || [])].slice(0, 80),
  });
  return entry;
}

export function createTutorSession(input: {
  id?: string;
  ownerId: string;
  role: 'siswa' | 'guru';
  classId?: string;
  title?: string;
  contextTopic?: string;
}): TutorChatSession {
  const db = getDbSnapshot();
  const nowIso = new Date().toISOString();
  const session: TutorChatSession = {
    id: input.id || createUniqueId('tchat'),
    ownerId: input.ownerId,
    role: input.role,
    classId: input.classId,
    title: (input.title || 'Obrolan Baru').trim(),
    pinned: false,
    contextTopic: input.contextTopic,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  persistDb({
    ...db,
    tutorSessions: [session, ...(db.tutorSessions || []).filter((s) => s.id !== session.id)],
  });
  return session;
}

export function updateTutorSession(
  sessionId: string,
  patch: Partial<Pick<TutorChatSession, 'title' | 'pinned' | 'classId' | 'contextTopic' | 'updatedAt'>>
): void {
  const db = getDbSnapshot();
  const next = (db.tutorSessions || []).map((s) =>
    s.id === sessionId ? { ...s, ...patch, updatedAt: patch.updatedAt || new Date().toISOString() } : s
  );
  persistDb({ ...db, tutorSessions: next });
}

export function deleteTutorSession(sessionId: string): void {
  const db = getDbSnapshot();
  persistDb({
    ...db,
    tutorSessions: (db.tutorSessions || []).filter((s) => s.id !== sessionId),
    tutorMessages: (db.tutorMessages || []).filter((m) => m.sessionId !== sessionId),
  });
}

export function deleteAllTutorSessions(ownerId: string, role?: 'siswa' | 'guru'): void {
  const db = getDbSnapshot();
  const removedIds = new Set(
    (db.tutorSessions || [])
      .filter((s) => s.ownerId === ownerId && (!role || s.role === role))
      .map((s) => s.id)
  );
  persistDb({
    ...db,
    tutorSessions: (db.tutorSessions || []).filter((s) => !removedIds.has(s.id)),
    tutorMessages: (db.tutorMessages || []).filter((m) => !removedIds.has(m.sessionId)),
  });
}

export function saveTutorMessage(
  msg: Omit<TutorChatMessage, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): TutorChatMessage {
  const db = getDbSnapshot();
  const nowIso = msg.createdAt || new Date().toISOString();
  const entry: TutorChatMessage = {
    ...msg,
    id: msg.id || createUniqueId('tmsg'),
    createdAt: nowIso,
  };
  const rest = (db.tutorMessages || []).filter((m) => m.id !== entry.id);
  const nextSessions = (db.tutorSessions || []).map((s) =>
    s.id === entry.sessionId ? { ...s, updatedAt: nowIso } : s
  );
  persistDb({
    ...db,
    tutorSessions: nextSessions,
    tutorMessages: [...rest, entry],
  });
  return entry;
}

export function updateTutorMessageFeedback(
  messageId: string,
  feedback: 'up' | 'down' | undefined,
  feedbackReason?: string
): void {
  const db = getDbSnapshot();
  const next = (db.tutorMessages || []).map((m) =>
    m.id === messageId ? { ...m, feedback, feedbackReason } : m
  );
  persistDb({ ...db, tutorMessages: next });
}
