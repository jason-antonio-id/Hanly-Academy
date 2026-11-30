import {
  ChatDeliveryStatus,
  ChatLabel,
  ChatMessage,
  ChatMessageType,
  ChatThread,
  ConsultationHours,
  FileAttachment,
  HanlyDatabase,
  MessageQuestionContext,
} from './types';
import { getDbSnapshot, persistDb } from './persistence';
import { isRoleOnline, isUserOnline } from './presence';
import { sanitizeFilename } from '../lib/sanitize';
import { nowDateTimeStr, todayStr } from '../lib/date';
import { emitChatToast } from '../utils/toast';
import { createUniqueId } from '../lib/id';

export const CHAT_MAX_TEXT_LENGTH = 4000;
export const CHAT_RATE_LIMIT_PER_MIN = 20;
export const CHAT_BELL_THROTTLE_MS = 30 * 60 * 1000;

export const ALLOWED_CHAT_MIME_PREFIXES = [
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/pdf', 'audio/', 'text/plain', 'application/zip',
  'application/msword', 'application/vnd.openxmlformats-officedocument',
];

export function isAllowedChatMime(mime: string, name: string): boolean {
  const m = (mime || '').toLowerCase();
  if (ALLOWED_CHAT_MIME_PREFIXES.some((p) => m.startsWith(p))) return true;
  return /\.(pdf|png|jpe?g|webp|gif|mp3|wav|webm|ogg|m4a|docx?|zip|txt)$/i.test(name);
}

const rateBuckets = new Map<string, number[]>();

export function checkChatRateLimit(senderKey: string, now = Date.now()): boolean {
  const prev = (rateBuckets.get(senderKey) || []).filter((t) => now - t < 60_000);
  if (prev.length >= CHAT_RATE_LIMIT_PER_MIN) return false;
  prev.push(now);
  rateBuckets.set(senderKey, prev);
  return true;
}

export function isWithinConsultationHours(hours?: ConsultationHours, date = new Date()): boolean {
  if (!hours || !hours.enabled) return true;
  if (hours.days && hours.days.length > 0 && !hours.days.includes(date.getDay())) return false;
  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return hhmm >= hours.startHour && hhmm <= hours.endHour;
}

export function getOrCreateThread(db: HanlyDatabase, studentId: string): ChatThread {
  const existing = db.chatThreads.find((t) => t.id === studentId);
  if (existing) return existing;
  return {
    id: studentId,
    teacherId: 'tea-1',
    unreadForTeacher: 0,
    unreadForStudent: 0,
    pinned: false,
    muted: false,
    labels: [],
    teacherDraft: '',
    studentDraft: '',
  };
}

export interface SendChatInput {
  threadId: string;
  senderRole: 'siswa' | 'guru';
  senderId: string;
  type?: ChatMessageType;
  text: string;
  attachments?: FileAttachment[];
  replyToId?: string;
  questionContext?: MessageQuestionContext;
  refAgendaId?: string;
  simulateOutOfHours?: boolean;
}

/**
 * Pure reducer for sending a chat message (easily unit-tested in A8).
 */
export function applySendChatMessage(
  db: HanlyDatabase,
  input: SendChatInput,
  options: { recipientOnline?: boolean; now?: Date } = {}
): { nextDb: HanlyDatabase; sentMessage: ChatMessage; triggerToast: boolean } {
  const now = options.now || new Date();
  const nowIso = now.toISOString();
  const trimmedText = (input.text || '').trim().slice(0, CHAT_MAX_TEXT_LENGTH);
  const cleanAttachments = (input.attachments || []).map((att) => ({
    ...att,
    name: sanitizeFilename(att.name),
  }));

  const isDelivered = options.recipientOnline ?? (
    input.senderRole === 'siswa' ? isRoleOnline('guru') : isUserOnline(input.threadId)
  );
  const initialStatus: ChatDeliveryStatus = isDelivered ? 'delivered' : 'sent';

  const msg: ChatMessage = {
    id: createUniqueId('cmsg'),
    threadId: input.threadId,
    senderRole: input.senderRole,
    senderId: input.senderId,
    type: input.type || (input.questionContext ? 'question' : cleanAttachments.length > 0 ? 'file' : 'text'),
    text: trimmedText,
    attachments: cleanAttachments,
    replyToId: input.replyToId,
    questionContext: input.questionContext,
    refAgendaId: input.refAgendaId,
    status: initialStatus,
    createdAt: nowIso,
    deliveredAt: isDelivered ? nowIso : undefined,
  };

  let nextMessages = [...db.chatMessages, msg];
  let thread = { ...getOrCreateThread(db, input.threadId) };

  if (input.senderRole === 'siswa') {
    thread.unreadForTeacher += 1;
    thread.studentDraft = '';
  } else {
    thread.unreadForStudent += 1;
    thread.teacherDraft = '';
  }

  thread.lastMessageId = msg.id;
  thread.lastMessageAt = nowIso;

  // Out-of-hours automatic system reply (once per day) when student writes outside hours
  const today = todayStr();
  const consultHours = db.teacherProfile?.consultationHours;
  const outOfHours =
    input.senderRole === 'siswa' &&
    (input.simulateOutOfHours ?? !isWithinConsultationHours(consultHours, now));

  if (outOfHours && thread.lastAutoReplyDate !== today) {
    const autoMsg: ChatMessage = {
      id: createUniqueId('cmsg-sys'),
      threadId: input.threadId,
      senderRole: 'sistem',
      senderId: 'system',
      type: 'system',
      text: `Laoshi sedang di luar jam konsultasi (${consultHours?.summaryText || 'Senin - Sabtu, 08:00 - 20:00 WIB'}). Laoshi akan membalas pada jam kerja berikutnya.`,
      attachments: [],
      status: 'delivered',
      createdAt: new Date(now.getTime() + 100).toISOString(),
      deliveredAt: new Date(now.getTime() + 100).toISOString(),
    };
    nextMessages.push(autoMsg);
    thread.lastAutoReplyDate = today;
    thread.lastMessageId = autoMsg.id;
    thread.lastMessageAt = autoMsg.createdAt;
  }

  // Bell notification (max 1 per thread per 30 minutes, respect muted)
  const notifications = [...db.notifications];
  const nowMs = now.getTime();
  const student = db.students.find((s) => s.id === input.threadId);
  const teacherName = db.teacherProfile?.name || 'Pengajar';

  if (!thread.muted) {
    if (input.senderRole === 'siswa') {
      const lastAt = thread.lastBellNotifForTeacherAt || 0;
      if (nowMs - lastAt >= CHAT_BELL_THROTTLE_MS) {
        thread.lastBellNotifForTeacherAt = nowMs;
        notifications.unshift({
          id: `notif-chat-${nowMs}`,
          audience: { role: 'guru' },
          title: `Pesan Chat dari ${student?.name || 'Siswa'}`,
          body: trimmedText.slice(0, 90) || 'Mengirim lampiran pesan',
          type: 'pesan',
          link: `/guru/chat/${input.threadId}`,
          createdAt: nowDateTimeStr(now),
          readBy: [],
        });
      }
    } else {
      const lastAt = thread.lastBellNotifForStudentAt || 0;
      if (nowMs - lastAt >= CHAT_BELL_THROTTLE_MS) {
        thread.lastBellNotifForStudentAt = nowMs;
        notifications.unshift({
          id: `notif-chat-${nowMs}`,
          audience: { role: 'siswa', studentIds: [input.threadId] },
          title: `Pesan baru dari ${teacherName}`,
          body: trimmedText.slice(0, 90) || 'Mengirim lampiran pesan',
          sender: { name: teacherName, role: db.teacherProfile?.titleRole || 'Pengajar Senior' },
          actions: [{ label: 'Buka Chat Laoshi', link: '/siswa/chat' }],
          type: 'pesan',
          link: '/siswa/chat',
          createdAt: nowDateTimeStr(now),
          readBy: [],
        });
      }
    }
  }

  const hasThread = db.chatThreads.some((t) => t.id === thread.id);
  const chatThreads = hasThread
    ? db.chatThreads.map((t) => (t.id === thread.id ? thread : t))
    : [thread, ...db.chatThreads];

  return {
    nextDb: { ...db, chatThreads, chatMessages: nextMessages, notifications },
    sentMessage: msg,
    triggerToast: !thread.muted,
  };
}

export function applyMarkDeliveredForRole(
  db: HanlyDatabase,
  recipientRole: 'siswa' | 'guru',
  studentId?: string,
  nowIso = new Date().toISOString()
): HanlyDatabase {
  const targetSenderRole = recipientRole === 'siswa' ? 'guru' : 'siswa';
  let changed = false;
  const chatMessages = db.chatMessages.map((m) => {
    if (m.status !== 'sent' || m.senderRole !== targetSenderRole) return m;
    if (recipientRole === 'siswa' && studentId && m.threadId !== studentId) return m;
    changed = true;
    return { ...m, status: 'delivered' as const, deliveredAt: nowIso };
  });
  return changed ? { ...db, chatMessages } : db;
}

export function applyMarkThreadRead(
  db: HanlyDatabase,
  threadId: string,
  readerRole: 'siswa' | 'guru',
  nowIso = new Date().toISOString()
): HanlyDatabase {
  const targetSenderRole = readerRole === 'siswa' ? 'guru' : 'siswa';
  let msgChanged = false;
  const chatMessages = db.chatMessages.map((m) => {
    if (m.threadId === threadId && m.senderRole === targetSenderRole && m.status !== 'read') {
      msgChanged = true;
      return {
        ...m,
        status: 'read' as const,
        deliveredAt: m.deliveredAt || nowIso,
        readAt: nowIso,
      };
    }
    return m;
  });

  const existingThread = db.chatThreads.find((t) => t.id === threadId);
  const unreadKey = readerRole === 'siswa' ? 'unreadForStudent' : 'unreadForTeacher';
  const threadChanged = existingThread ? existingThread[unreadKey] > 0 : false;

  if (!msgChanged && !threadChanged) return db;

  const chatThreads = db.chatThreads.map((t) =>
    t.id === threadId ? { ...t, [unreadKey]: 0 } : t
  );

  return { ...db, chatThreads, chatMessages };
}

export function sendChatMessage(input: SendChatInput): ChatMessage {
  if (!checkChatRateLimit(`${input.senderRole}:${input.senderId}`)) {
    throw new Error('Batas pengiriman pesan tercapai (maks. 20 pesan per menit).');
  }
  const db = getDbSnapshot();
  const { nextDb, sentMessage, triggerToast } = applySendChatMessage(db, input);
  persistDb(nextDb);

  if (triggerToast && typeof window !== 'undefined') {
    const student = nextDb.students.find((s) => s.id === input.threadId);
    const teacherName = nextDb.teacherProfile?.name || 'Pengajar';
    emitChatToast({
      threadId: input.threadId,
      recipientRole: input.senderRole === 'siswa' ? 'guru' : 'siswa',
      senderName: input.senderRole === 'siswa' ? student?.name || 'Siswa' : teacherName,
      preview: sentMessage.text || 'Lampiran berkas',
      link: input.senderRole === 'siswa' ? `/guru/chat/${input.threadId}` : '/siswa/chat',
    });
  }
  return sentMessage;
}

export function markAllDeliveredForRole(recipientRole: 'siswa' | 'guru', studentId?: string) {
  const db = getDbSnapshot();
  const next = applyMarkDeliveredForRole(db, recipientRole, studentId);
  if (next !== db) persistDb(next);
}

export function markThreadRead(threadId: string, readerRole: 'siswa' | 'guru') {
  const db = getDbSnapshot();
  const next = applyMarkThreadRead(db, threadId, readerRole);
  if (next !== db) persistDb(next);
}

export function deleteChatMessageForAll(messageId: string) {
  const db = getDbSnapshot();
  const nowIso = new Date().toISOString();
  const chatMessages = db.chatMessages.map((m) =>
    m.id === messageId
      ? { ...m, deletedAt: nowIso, text: 'Pesan ini dihapus', attachments: [] }
      : m
  );
  persistDb({ ...db, chatMessages });
}

export function forwardMessageToStudentNote(messageId: string, studentId: string) {
  const db = getDbSnapshot();
  const msg = db.chatMessages.find((m) => m.id === messageId);
  if (!msg || msg.deletedAt) return null;
  const teacherName = db.teacherProfile?.name || 'Pengajar';
  const student = db.students.find((s) => s.id === studentId);

  const note = {
    id: createUniqueId('sn-chat'),
    studentId,
    title: `Catatan Penjelasan ${teacherName}`,
    body: msg.text,
    tags: ['Chat Laoshi', 'Penjelasan'],
    level: student?.hskLevel || 'HSK 4',
    createdAt: todayStr(),
    done: false,
    readOnly: true,
    sourceLabel: `Diteruskan dari ${teacherName}`,
  };
  persistDb({ ...db, studentNotes: [note, ...db.studentNotes] });
  return note;
}

export function toggleThreadPin(threadId: string) {
  const db = getDbSnapshot();
  const thread = getOrCreateThread(db, threadId);
  const exists = db.chatThreads.some((t) => t.id === threadId);
  const updated = { ...thread, pinned: !thread.pinned };
  const chatThreads = exists
    ? db.chatThreads.map((t) => (t.id === threadId ? updated : t))
    : [updated, ...db.chatThreads];
  persistDb({ ...db, chatThreads });
}

export function toggleThreadMute(threadId: string) {
  const db = getDbSnapshot();
  const thread = getOrCreateThread(db, threadId);
  const exists = db.chatThreads.some((t) => t.id === threadId);
  const updated = { ...thread, muted: !thread.muted };
  const chatThreads = exists
    ? db.chatThreads.map((t) => (t.id === threadId ? updated : t))
    : [updated, ...db.chatThreads];
  persistDb({ ...db, chatThreads });
}

export function toggleThreadLabel(threadId: string, label: ChatLabel) {
  const db = getDbSnapshot();
  const thread = getOrCreateThread(db, threadId);
  const exists = db.chatThreads.some((t) => t.id === threadId);
  const has = thread.labels.includes(label);
  const updated = {
    ...thread,
    labels: has ? thread.labels.filter((l) => l !== label) : [...thread.labels, label],
  };
  const chatThreads = exists
    ? db.chatThreads.map((t) => (t.id === threadId ? updated : t))
    : [updated, ...db.chatThreads];
  persistDb({ ...db, chatThreads });
}

export function saveThreadDraft(threadId: string, role: 'siswa' | 'guru', draft: string) {
  const db = getDbSnapshot();
  const thread = getOrCreateThread(db, threadId);
  const key = role === 'siswa' ? 'studentDraft' : 'teacherDraft';
  if (thread[key] === draft) return;
  const exists = db.chatThreads.some((t) => t.id === threadId);
  const updated = { ...thread, [key]: draft };
  const chatThreads = exists
    ? db.chatThreads.map((t) => (t.id === threadId ? updated : t))
    : [updated, ...db.chatThreads];
  persistDb({ ...db, chatThreads });
}

export function sendLegacyQuestionToChat(
  studentId: string,
  text: string,
  questionContext?: MessageQuestionContext
) {
  return sendChatMessage({
    threadId: studentId,
    senderRole: 'siswa',
    senderId: studentId,
    type: questionContext ? 'question' : 'text',
    text,
    questionContext,
  });
}
