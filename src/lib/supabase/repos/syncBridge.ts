import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../client';
import type { ChatMessage, NotificationEntity, HanlyDatabase } from '../../../store/types';
import type { User } from '../../../types';
import {
  STORAGE_KEY,
  createEmptyDatabase,
  getDbSnapshot,
  persistDb,
} from '../../../store/persistence';
import {
  clearOutboxStore,
  enqueueOutboxOrdered,
  readOrderedOutbox,
  removeDispatchedOutboxItems,
  setOutboxRetryState,
} from '../../sync/outboxIdb';
import { registerSyncBridgeHooks, setSyncStatus, withApplyingRemoteSync } from '../../sync/status';
import { nowDateTimeStr } from '../../../lib/date';
import { emitChatToast } from '../../../utils/toast';
import {
  clearPerUserCache,
  isOnlineNow,
  readPerUserCache,
  setInitialSyncLoading,
  writePerUserCache,
} from './shared';
import { fetchClassesPage, fetchStudentsAndAttendance } from './classesRepo';
import { fetchSharedDocsBundle } from './contentRepo';
import { fetchQuizzesAndAttempts } from './quizzesRepo';
import { fetchUserDocsAndGovernance } from './userDocsRepo';
import { fetchChatThreadsAndMessages, fetchNotificationsPage } from './commsRepo';
import { flushPendingStorageUploads } from './storageRepo';
import { buildDiffMutations } from './syncDiff';
import { dispatchOutboxItemToSupabase } from './syncOutboxDispatch';

let activeUser: User | null = null;
let updatedAtByKey: Record<string, string> = {};
let activeChannels: RealtimeChannel[] = [];
let flushInFlight = false;
let flushPendingAgain = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;
let hydrateTimer: ReturnType<typeof setTimeout> | null = null;
let lastHydrateAt = 0;
let focusCleanup: (() => void) | null = null;

function clearActiveChannels(): void {
  if (hydrateTimer) {
    clearTimeout(hydrateTimer);
    hydrateTimer = null;
  }
  if (focusCleanup) {
    focusCleanup();
    focusCleanup = null;
  }
  if (!supabase || activeChannels.length === 0) return;
  for (const ch of activeChannels) {
    void supabase.removeChannel(ch);
  }
  activeChannels = [];
}

function scheduleThrottledHydrate(user: User, delayMs = 450): void {
  if (!isOnlineNow() || !activeUser || activeUser.id !== user.id) return;
  if (hydrateTimer) clearTimeout(hydrateTimer);
  hydrateTimer = setTimeout(() => {
    hydrateTimer = null;
    if (!activeUser || activeUser.id !== user.id) return;
    lastHydrateAt = Date.now();
    void hydrateFromSupabase(user).catch(() => {});
  }, delayMs);
}

async function persistPerUserCacheSnapshot(db: HanlyDatabase): Promise<void> {
  if (!activeUser?.id) return;
  await writePerUserCache({
    userId: activeUser.id,
    db,
    updatedAtByKey,
    cachedAt: Date.now(),
  });
}

async function hydrateFromSupabase(user: User): Promise<void> {
  if (!supabase || !user.id || !isOnlineNow()) return;
  if (flushInFlight) {
    scheduleThrottledHydrate(user, 700);
    return;
  }
  const pendingOutbox = await readOrderedOutbox();
  if (pendingOutbox.length > 0) {
    void flushOutboxNow();
    scheduleThrottledHydrate(user, 800);
    return;
  }

  const role: 'siswa' | 'guru' = user.role === 'guru' ? 'guru' : 'siswa';
  const [{ items: classes, }, shared, quizBundle] = await Promise.all([
    fetchClassesPage({ limit: 60 }),
    fetchSharedDocsBundle(undefined, 120),
    fetchQuizzesAndAttempts({ role, userId: user.id, limit: 60 }),
  ]);

  const classIds = classes.map((c) => c.id);
  const [peopleBundle, userDocsBundle, chatBundle, notifications] = await Promise.all([
    fetchStudentsAndAttendance(classes, user.id, role),
    fetchUserDocsAndGovernance(user.id, classIds),
    fetchChatThreadsAndMessages({ role, userId: user.id, limit: 60 }),
    fetchNotificationsPage(user.id, undefined, 80),
  ]);

  for (const cls of classes) {
    updatedAtByKey[`class:${cls.id}`] = cls.updatedAtIso;
  }
  updatedAtByKey = {
    ...updatedAtByKey,
    ...shared.updatedAtByKey,
    ...quizBundle.updatedAtByKey,
  };

  const current = getDbSnapshot();
  const nextDb: HanlyDatabase = {
    ...createEmptyDatabase(),
    classes: classes.map(({ updatedAtIso: _ignore, ...cls }) => cls),
    students: peopleBundle.students,
    attendance: peopleBundle.attendance,
    materials: shared.materials,
    agendas: shared.agendas,
    announcements: shared.announcements,
    lessonPlans: shared.lessonPlans,
    questionBank: shared.questionBank,
    quizzes: quizBundle.quizzes,
    attempts: quizBundle.attempts,
    studentNotes: userDocsBundle.studentNotes,
    teacherNotes: userDocsBundle.teacherNotes,
    flashcards: userDocsBundle.flashcards,
    tutorSessions: userDocsBundle.tutorSessions,
    tutorMessages: userDocsBundle.tutorMessages,
    speakingRecords: userDocsBundle.speakingRecords,
    classAiConsents: userDocsBundle.classAiConsents,
    studentAiAcceptances: userDocsBundle.studentAiAcceptances,
    aiRuns: userDocsBundle.aiRuns,
    aiReports: userDocsBundle.aiReports,
    certificates: userDocsBundle.certificates,
    chatThreads: chatBundle.threads,
    chatMessages: chatBundle.messages,
    notifications,
    settings: {
      ...current.settings,
      ...(userDocsBundle.minAttendancePercentPatch !== null
        ? { minAttendancePercent: userDocsBundle.minAttendancePercentPatch }
        : {}),
    },
    aiSettings: {
      enabled: current.aiSettings?.enabled ?? true,
      dailyQuota: current.aiSettings?.dailyQuota ?? 30,
      language: current.aiSettings?.language || 'Indonesia',
      defaultEducationLevel: current.aiSettings?.defaultEducationLevel || 'sma',
      ...(userDocsBundle.aiSettingsPatch || {}),
    },
    teacherProfile: {
      ...(current.teacherProfile || createEmptyDatabase().teacherProfile!),
      ...(peopleBundle.teacherProfilePatch || {}),
    },
  };

  withApplyingRemoteSync(() => {
    persistDb(nextDb);
  });
  await persistPerUserCacheSnapshot(nextDb);
  setSyncStatus('connected');
}

function setupTargetedRealtime(user: User): void {
  if (!supabase || !user.id) return;
  clearActiveChannels();

  const uid = user.id;

  // 1. Targeted notifications channel (current recipient only)
  const notifChannel = supabase
    .channel(`user-notifs-${uid}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${uid}`,
      },
      (payload) => {
        const row = (payload.new || {}) as {
          id?: string;
          recipient_id?: string;
          type?: NotificationEntity['type'];
          title?: string;
          body?: string;
          body_html?: string;
          link?: string;
          created_at?: string;
          read_at?: string | null;
          meta?: NotificationEntity['meta'];
          attachments?: NotificationEntity['attachments'];
          actions?: NotificationEntity['actions'];
          related_type?: string | null;
          related_id?: string | null;
        };
        if (!row.id) return;
        const mapped: NotificationEntity = {
          id: row.id,
          audience: { role: 'all', studentIds: [uid] },
          type: row.type || 'pengumuman',
          title: row.title || 'Notifikasi',
          body: row.body || '',
          bodyHtml: row.body_html || undefined,
          link: row.link || '',
          createdAt: row.created_at ? nowDateTimeStr(new Date(row.created_at)) : nowDateTimeStr(),
          readBy: row.read_at ? [uid] : [],
          meta: Array.isArray(row.meta) ? row.meta : undefined,
          attachments: Array.isArray(row.attachments) ? row.attachments : undefined,
          actions: Array.isArray(row.actions) ? row.actions : undefined,
          relatedType: row.related_type || undefined,
          relatedId: row.related_id || undefined,
        };
        withApplyingRemoteSync(() => {
          const cur = getDbSnapshot();
          const rest = cur.notifications.filter((n) => n.id !== mapped.id);
          persistDb({ ...cur, notifications: [mapped, ...rest] });
        });
      }
    )
    .subscribe();

  // 2. Chat messages Realtime inserts & status updates (filtered by RLS on server)
  const chatChannel = supabase
    .channel(`user-chat-${uid}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_messages' },
      async (payload) => {
        const row = (payload.new || {}) as {
          id?: string;
          thread_id?: string;
          sender_id?: string;
          sender_role?: ChatMessage['senderRole'];
          type?: ChatMessage['type'];
          text?: string;
          attachments?: ChatMessage['attachments'];
          status?: ChatMessage['status'];
          created_at?: string;
          delivered_at?: string | null;
          read_at?: string | null;
          deleted_at?: string | null;
        };
        if (!row.id || !row.thread_id) return;
        const bundle = await fetchChatThreadsAndMessages({
          role: user.role === 'guru' ? 'guru' : 'siswa',
          userId: uid,
          limit: 40,
        }).catch(() => null);
        if (!bundle) return;

        withApplyingRemoteSync(() => {
          const cur = getDbSnapshot();
          persistDb({
            ...cur,
            chatThreads: bundle.threads,
            chatMessages: bundle.messages,
          });
        });

        if (payload.eventType === 'INSERT' && row.sender_id && row.sender_id !== uid) {
          emitChatToast({
            threadId: Object.keys(bundle.threadUuidByStudentId).find(
              (sid) => bundle.threadUuidByStudentId[sid] === row.thread_id
            ) || uid,
            recipientRole: user.role === 'guru' ? 'guru' : 'siswa',
            senderName: user.role === 'guru' ? 'Siswa' : 'Pengajar',
            preview: row.text || 'Mengirim pesan baru',
            link: user.role === 'guru' ? '/guru/chat' : '/siswa/chat',
          });
        }
      }
    )
    .subscribe();

  // 3. Shared docs Realtime updates (materials, agendas, announcements, lesson plans, question bank)
  const sharedDocsChannel = supabase
    .channel(`user-shared-docs-${uid}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'shared_docs',
      },
      async () => {
        if (flushInFlight) {
          scheduleThrottledHydrate(user, 700);
          return;
        }
        const pendingOutbox = await readOrderedOutbox();
        if (pendingOutbox.length > 0) {
          void flushOutboxNow();
          return;
        }
        const shared = await fetchSharedDocsBundle(undefined, 120).catch(() => null);
        if (!shared) return;
        updatedAtByKey = { ...updatedAtByKey, ...shared.updatedAtByKey };
        withApplyingRemoteSync(() => {
          const cur = getDbSnapshot();
          persistDb({
            ...cur,
            materials: shared.materials,
            agendas: shared.agendas,
            announcements: shared.announcements,
            lessonPlans: shared.lessonPlans,
            questionBank: shared.questionBank,
          });
        });
      }
    )
    .subscribe();

  // 4. Classes, Roster, Attendance, Quizzes & Chat Threads live sync between Guru and Siswa
  const workspaceChannel = supabase
    .channel(`user-workspace-${uid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'classes' }, () => {
      scheduleThrottledHydrate(user, 350);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'class_members' }, () => {
      scheduleThrottledHydrate(user, 350);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => {
      scheduleThrottledHydrate(user, 350);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quizzes' }, () => {
      scheduleThrottledHydrate(user, 500);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attempts' }, () => {
      scheduleThrottledHydrate(user, 500);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_threads' }, () => {
      scheduleThrottledHydrate(user, 350);
    })
    .subscribe();

  activeChannels = [notifChannel, chatChannel, sharedDocsChannel, workspaceChannel];

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastHydrateAt < 6000) return;
      scheduleThrottledHydrate(user, 200);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    focusCleanup = () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }
}

export async function flushOutboxNow(): Promise<void> {
  if (!activeUser?.id || !isOnlineNow()) return;
  if (flushInFlight) {
    flushPendingAgain = true;
    return;
  }
  flushInFlight = true;
  try {
    do {
      flushPendingAgain = false;
      await flushPendingStorageUploads(activeUser.id).catch(() => 0);

      const items = await readOrderedOutbox();
      if (items.length === 0) {
        retryAttempt = 0;
        setOutboxRetryState(0, null);
        setSyncStatus('connected');
        break;
      }

      const db = getDbSnapshot();
      const dispatchedSeqs: number[] = [];
      let hadFailure = false;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        try {
          await dispatchOutboxItemToSupabase(item, activeUser, db, updatedAtByKey);
          if (item.seq !== undefined) {
            dispatchedSeqs.push(item.seq);
          }
        } catch {
          hadFailure = true;
          break;
        }
      }

      const remaining =
        dispatchedSeqs.length > 0
          ? await removeDispatchedOutboxItems(dispatchedSeqs)
          : await readOrderedOutbox();

      if (!hadFailure) {
        retryAttempt = 0;
        setOutboxRetryState(0, null);
        setSyncStatus('connected');
        await persistPerUserCacheSnapshot(getDbSnapshot());
        if (remaining.length > 0) {
          flushPendingAgain = true;
        }
      } else {
        retryAttempt += 1;
        const delayMs = Math.min(30_000, 1500 * Math.pow(2, retryAttempt));
        setOutboxRetryState(retryAttempt, Date.now() + delayMs);
        setSyncStatus('reconnecting');
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          void flushOutboxNow();
        }, delayMs);
        break;
      }
    } while (flushPendingAgain && activeUser?.id && isOnlineNow());
  } finally {
    flushInFlight = false;
  }
}

registerSyncBridgeHooks({
  flushOutbox: flushOutboxNow,
  pullDelta: async () => {
    if (activeUser) {
      await hydrateFromSupabase(activeUser);
    }
  },
  enqueueDiff: (prev, next) => {
    if (!activeUser?.id || !isSupabaseConfigured) return;
    const prevDb = prev as HanlyDatabase;
    const nextDb = next as HanlyDatabase;
    const diffs = buildDiffMutations(prevDb, nextDb, activeUser, updatedAtByKey);
    if (diffs.length === 0) return;

    void enqueueOutboxOrdered(diffs).then(() => {
      void persistPerUserCacheSnapshot(nextDb);
      if (isOnlineNow()) {
        void flushOutboxNow();
      } else {
        setSyncStatus('reconnecting');
      }
    });
  },
});

export async function startSupabaseSyncForUser(user: User): Promise<void> {
  if (!isSupabaseConfigured || !user.id) return;
  activeUser = user;

  // 1. Instant offline-first hydration from user-scoped IndexedDB snapshot
  const cached = await readPerUserCache(user.id);
  if (cached?.db) {
    updatedAtByKey = cached.updatedAtByKey || {};
    withApplyingRemoteSync(() => {
      persistDb(cached.db);
    });
  } else {
    setInitialSyncLoading(true);
  }

  // 2. Setup targeted Realtime channels
  setupTargetedRealtime(user);

  // 3. Flush any pending offline mutations from previous session, then refresh
  try {
    if (isOnlineNow()) {
      await flushOutboxNow();
      await hydrateFromSupabase(user);
    } else {
      setSyncStatus('reconnecting');
    }
  } finally {
    setInitialSyncLoading(false);
  }
}

export async function stopSupabaseSyncAndClearCache(): Promise<void> {
  const prevUserId = activeUser?.id;
  activeUser = null;
  updatedAtByKey = {};
  clearActiveChannels();
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  await clearOutboxStore();
  if (prevUserId) {
    await clearPerUserCache(prevUserId);
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }
  withApplyingRemoteSync(() => {
    persistDb(createEmptyDatabase());
  });
}
