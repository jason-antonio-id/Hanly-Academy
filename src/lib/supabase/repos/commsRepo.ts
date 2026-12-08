import { supabase } from '../client';
import type { Json } from '../database.types';
import type {
  ChatMessage,
  ChatThread,
  FileAttachment,
  NotificationEntity,
  TargetSpec,
} from '../../../store/types';
import { nowDateTimeStr } from '../../../lib/date';
import { toPgUuid } from './shared';

export async function fetchChatThreadsAndMessages(options: {
  role: 'siswa' | 'guru';
  userId: string;
  limit?: number;
}): Promise<{
  threads: ChatThread[];
  messages: ChatMessage[];
  threadUuidByStudentId: Record<string, string>;
}> {
  const empty = { threads: [], messages: [], threadUuidByStudentId: {} };
  if (!supabase) return empty;

  const { data: threadRows, error } = await supabase
    .from('chat_threads')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(options.limit ?? 60);

  if (error || !threadRows || threadRows.length === 0) return empty;

  const threadUuidByStudentId: Record<string, string> = {};
  const studentIdByThreadUuid = new Map<string, string>();
  const threadUuids: string[] = [];

  const threads: ChatThread[] = threadRows.map((t) => {
    threadUuids.push(t.id);
    threadUuidByStudentId[t.student_id] = t.id;
    studentIdByThreadUuid.set(t.id, t.student_id);
    return {
      id: t.student_id, // app models thread.id as studentId for 1:1 teacher-student lookup
      teacherId: t.teacher_id,
      lastMessageId: t.last_message_id || undefined,
      lastMessageAt: t.last_message_at || undefined,
      unreadForTeacher: t.unread_for_teacher,
      unreadForStudent: t.unread_for_student,
      pinned: t.pinned,
      muted: t.muted,
      labels: (t.labels || []) as ChatThread['labels'],
      teacherDraft: t.teacher_draft || '',
      studentDraft: t.student_draft || '',
    };
  });

  const { data: msgRows } = await supabase
    .from('chat_messages')
    .select('*')
    .in('thread_id', threadUuids)
    .order('created_at', { ascending: false })
    .limit(300);

  const messages: ChatMessage[] = (msgRows || [])
    .reverse()
    .map((m) => ({
      id: m.id,
      threadId: studentIdByThreadUuid.get(m.thread_id) || m.thread_id,
      senderRole: m.sender_role,
      senderId: m.sender_id,
      type: m.type,
      text: m.text,
      attachments: Array.isArray(m.attachments) ? (m.attachments as unknown as FileAttachment[]) : [],
      replyToId: m.reply_to_id || undefined,
      questionContext:
        m.question_context && typeof m.question_context === 'object'
          ? (m.question_context as unknown as ChatMessage['questionContext'])
          : undefined,
      refAgendaId: m.ref_agenda_id || undefined,
      status: m.status,
      createdAt: m.created_at,
      deliveredAt: m.delivered_at || undefined,
      readAt: m.read_at || undefined,
      deletedAt: m.deleted_at || undefined,
      editedAt: m.edited_at || undefined,
    }));

  return { threads, messages, threadUuidByStudentId };
}

export async function ensureChatThreadUuid(
  studentId: string,
  teacherId: string
): Promise<string | null> {
  if (!supabase) return null;
  const sUuid = toPgUuid(studentId);
  const tUuid = toPgUuid(teacherId);
  const { data: existing } = await supabase
    .from('chat_threads')
    .select('id')
    .eq('student_id', sUuid)
    .eq('teacher_id', tUuid)
    .maybeSingle();

  if (existing?.id) return existing.id;

  const { data: created, error } = await supabase
    .from('chat_threads')
    .upsert(
      {
        student_id: sUuid,
        teacher_id: tUuid,
      },
      { onConflict: 'student_id,teacher_id' }
    )
    .select('id')
    .maybeSingle();

  if (error || !created?.id) return null;
  return created.id;
}

export async function sendChatMessageToSupabase(
  msg: ChatMessage,
  teacherId: string
): Promise<void> {
  if (!supabase) return;
  const threadUuid = await ensureChatThreadUuid(msg.threadId, teacherId);
  if (!threadUuid) return;

  // Enforce server-side chat rate limit (20 msgs/min)
  const { data: rl } = await supabase.rpc('consume_rate_limit', {
    p_key: `chat:${msg.senderId}`,
    p_window_seconds: 60,
    p_max_hits: 25,
  });
  if (rl && typeof rl === 'object' && (rl as { allowed?: boolean }).allowed === false) {
    throw new Error('Batas pengiriman pesan tercapai. Tunggu beberapa detik sebelum mengirim lagi.');
  }

  const msgUuid = toPgUuid(msg.id);
  const { error } = await supabase.from('chat_messages').upsert(
    {
      id: msgUuid,
      thread_id: threadUuid,
      sender_id: toPgUuid(msg.senderId),
      sender_role: msg.senderRole,
      type: msg.type,
      text: msg.text,
      attachments: (msg.attachments || []) as unknown as Json,
      reply_to_id: msg.replyToId ? toPgUuid(msg.replyToId) : null,
      question_context: (msg.questionContext ?? null) as Json,
      ref_agenda_id: msg.refAgendaId || null,
      status: msg.status === 'sending' ? 'sent' : msg.status,
      delivered_at: msg.deliveredAt || null,
      read_at: msg.readAt || null,
      created_at: msg.createdAt,
    },
    { onConflict: 'id' }
  );

  if (error) throw new Error(error.message);

  await supabase
    .from('chat_threads')
    .update({
      last_message_id: msgUuid,
      last_message_at: msg.createdAt,
    })
    .eq('id', threadUuid);
}

export async function syncThreadMetadataToSupabase(
  thread: ChatThread,
  teacherId: string
): Promise<void> {
  if (!supabase) return;
  const threadUuid = await ensureChatThreadUuid(thread.id, teacherId);
  if (!threadUuid) return;
  await supabase
    .from('chat_threads')
    .update({
      pinned: thread.pinned,
      muted: thread.muted,
      labels: thread.labels,
      unread_for_teacher: thread.unreadForTeacher,
      unread_for_student: thread.unreadForStudent,
      teacher_draft: thread.teacherDraft,
      student_draft: thread.studentDraft,
    })
    .eq('id', threadUuid);
}

export async function markMessagesReadInSupabase(
  studentId: string,
  teacherId: string,
  readerRole: 'siswa' | 'guru'
): Promise<void> {
  if (!supabase) return;
  const threadUuid = await ensureChatThreadUuid(studentId, teacherId);
  if (!threadUuid) return;
  const targetSenderRole = readerRole === 'siswa' ? 'guru' : 'siswa';
  const nowIso = new Date().toISOString();

  await supabase
    .from('chat_messages')
    .update({ status: 'read', read_at: nowIso })
    .eq('thread_id', threadUuid)
    .eq('sender_role', targetSenderRole)
    .neq('status', 'read');

  await supabase
    .from('chat_threads')
    .update(readerRole === 'siswa' ? { unread_for_student: 0 } : { unread_for_teacher: 0 })
    .eq('id', threadUuid);
}

export async function deleteChatMessageInSupabase(messageId: string): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('chat_messages')
    .update({
      deleted_at: new Date().toISOString(),
      text: 'Pesan ini dihapus',
      attachments: [],
    })
    .eq('id', toPgUuid(messageId));
}

export async function fetchNotificationsPage(
  userId: string,
  cursor?: string,
  limit = 60
): Promise<NotificationEntity[]> {
  if (!supabase) return [];
  let query = supabase
    .from('notifications')
    .select('*')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (cursor) {
    query = query.lt('created_at', cursor);
  }

  const { data: rows, error } = await query;
  if (error || !rows) return [];

  return rows.map((n) => ({
    id: n.id,
    audience: { role: 'all', studentIds: [n.recipient_id] },
    title: n.title,
    body: n.body,
    bodyHtml: n.body_html || undefined,
    type: n.type,
    link: n.link || '',
    createdAt: n.created_at ? nowDateTimeStr(new Date(n.created_at)) : nowDateTimeStr(),
    readBy: n.read_at ? [n.recipient_id] : [],
    meta: Array.isArray(n.meta) ? (n.meta as unknown as NotificationEntity['meta']) : undefined,
    attachments: Array.isArray(n.attachments)
      ? (n.attachments as unknown as FileAttachment[])
      : undefined,
    actions: Array.isArray(n.actions)
      ? (n.actions as unknown as NotificationEntity['actions'])
      : undefined,
    relatedType: n.related_type || undefined,
    relatedId: n.related_id || undefined,
  }));
}

export async function markNotificationReadInSupabase(
  notificationId: string,
  read: boolean
): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('notifications')
    .update({ read_at: read ? new Date().toISOString() : null })
    .eq('id', toPgUuid(notificationId));
}

export async function markAllNotificationsReadInSupabase(userId: string): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', userId)
    .is('read_at', null);
}

export async function fanoutNotificationRpc(params: {
  type: NotificationEntity['type'];
  title: string;
  body: string;
  bodyHtml?: string;
  target: TargetSpec;
  meta?: NotificationEntity['meta'];
  attachments?: FileAttachment[];
  link?: string;
  relatedType?: string;
  relatedId?: string;
}): Promise<number> {
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc('fanout_notification', {
    p_type: params.type,
    p_title: params.title,
    p_body: params.body,
    p_body_html: params.bodyHtml || '',
    p_target_mode: params.target.mode,
    p_class_ids: params.target.classIds.map(toPgUuid),
    p_student_ids: params.target.studentIds.map(toPgUuid),
    p_meta: (params.meta || []) as unknown as Json,
    p_attachments: (params.attachments || []) as unknown as Json,
    p_link: params.link || '',
    p_related_type: params.relatedType || null,
    p_related_id: params.relatedId || null,
  });
  if (error) throw new Error(error.message);
  return typeof data === 'number' ? data : 0;
}

export async function deleteNotificationInSupabase(notificationId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('notifications')
    .delete()
    .eq('id', toPgUuid(notificationId));
  if (error) throw new Error(error.message);
}

export async function deleteAllGuruCommsInSupabase(guruId: string): Promise<void> {
  if (!supabase || !guruId) return;

  const { data: threads, error: tFetchErr } = await supabase
    .from('chat_threads')
    .select('id')
    .eq('teacher_id', guruId);
  if (tFetchErr) {
    throw new Error(`Gagal membaca utas chat: ${tFetchErr.message}`);
  }

  const threadIds = (threads || []).map((t) => t.id);
  if (threadIds.length > 0) {
    const { error: msgErr } = await supabase
      .from('chat_messages')
      .delete()
      .in('thread_id', threadIds);
    if (msgErr) {
      throw new Error(`Gagal menghapus pesan chat: ${msgErr.message}`);
    }

    const { error: threadErr } = await supabase
      .from('chat_threads')
      .delete()
      .eq('teacher_id', guruId);
    if (threadErr) {
      throw new Error(`Gagal menghapus utas chat: ${threadErr.message}`);
    }
  }

  const { error: notifErr } = await supabase
    .from('notifications')
    .delete()
    .or(`recipient_id.eq.${guruId},sender_id.eq.${guruId}`);
  if (notifErr) {
    throw new Error(`Gagal menghapus notifikasi: ${notifErr.message}`);
  }
}
