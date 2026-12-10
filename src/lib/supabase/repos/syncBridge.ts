import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../client';
import type {
  AgendaEntity,
  AnnouncementEntity,
  ChatMessage,
  ClassEntity,
  FlashcardEntity,
  HanlyDatabase,
  LessonPlanEntity,
  MaterialEntity,
  NotificationEntity,
  QuestionBankItem,
  QuizEntity,
  StudentNoteEntity,
  TeacherNoteEntity,
} from '../../../store/types';
import type { User } from '../../../types';
import {
  HANLY_SYNC_CHANNEL,
  STORAGE_KEY,
  createEmptyDatabase,
  getDbSnapshot,
  persistDb,
} from '../../../store/persistence';
import { getAttemptVisibility } from '../../../store/selectors';
import {
  clearOutboxStore,
  enqueueOutboxOrdered,
  readOrderedOutbox,
  readOutboxMirrorSync,
  removeDispatchedOutboxItems,
  setOutboxRetryState,
  type OutboxMutationItem,
} from '../../sync/outboxIdb';
import { registerSyncBridgeHooks, setSyncStatus, withApplyingRemoteSync } from '../../sync/status';
import { nowDateTimeStr } from '../../../lib/date';
import { emitChatToast, showToast } from '../../../utils/toast';
import { clearAllPersistentDrafts } from '../../../hooks/usePersistentDraft';
import {
  clearPerUserCache,
  isOnlineNow,
  readPerUserCache,
  setInitialSyncLoading,
  writePerUserCache,
} from './shared';
import {
  deleteAllGuruClassesInSupabase,
  fetchClassesPage,
  fetchStudentsAndAttendance,
  softDeleteClassInSupabase,
} from './classesRepo';
import {
  deleteAllGuruSharedDocsInSupabase,
  fetchSharedDocsBundle,
  softDeleteSharedDocInSupabase,
  type SharedDocsBundle,
} from './contentRepo';
import {
  deleteAllGuruQuizzesInSupabase,
  fetchQuizzesAndAttempts,
  softDeleteQuizInSupabase,
} from './quizzesRepo';
import {
  fetchUserDocsAndGovernance,
  repairTutorLinks,
  softDeleteUserDocInSupabase,
} from './userDocsRepo';
import {
  deleteAllGuruCommsInSupabase,
  fetchChatThreadsAndMessages,
  fetchNotificationsPage,
} from './commsRepo';
import { deleteAllGuruStorageFilesInSupabase, flushPendingStorageUploads } from './storageRepo';
import { buildDiffMutations } from './syncDiff';
import { dispatchOutboxItemToSupabase } from './syncOutboxDispatch';
import {
  clearTombstone,
  filterTombstonedCollection,
  isLegacyMarketSimItem,
  isSimulationCleared,
  isTombstoned,
  markSimulationCleared,
  markTombstone,
  mergeLocalPending,
  mergePreservingSimulationCollection,
  mergeSimulationDataOnHydrate,
  pruneConfirmedTombstones,
  resetAllTombstonesInMemory,
  setActiveTombstoneUserId,
  stripLegacyMarketSimData,
  type TombstoneCollectionInput,
} from './syncTombstones';

let activeUser: User | null = null;
let updatedAtByKey: Record<string, string> = {};
let activeChannels: RealtimeChannel[] = [];
const channelSubscribedMap = new Map<string, boolean>();
let flushInFlight = false;
let flushPendingAgain = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;
let hydrateTimer: ReturnType<typeof setTimeout> | null = null;
let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
let lastHydrateAt = 0;
let focusCleanup: (() => void) | null = null;
let syncBroadcastChannel: BroadcastChannel | null = null;
let broadcastCleanup: (() => void) | null = null;

export function isRealtimeSyncConnected(): boolean {
  if (!isSupabaseConfigured || activeChannels.length === 0) return false;
  for (const val of channelSubscribedMap.values()) {
    if (val) return true;
  }
  return false;
}

export function getUpdatedAtByKeySnapshot(): Record<string, string> {
  return { ...updatedAtByKey };
}

export function broadcastHanlySync(eventType = 'sync_mutated'): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    if (!syncBroadcastChannel) {
      syncBroadcastChannel = new BroadcastChannel(HANLY_SYNC_CHANNEL);
    }
    syncBroadcastChannel.postMessage({ type: eventType, at: Date.now() });
  } catch {}
}

function clearActiveChannels(): void {
  if (hydrateTimer) {
    clearTimeout(hydrateTimer);
    hydrateTimer = null;
  }
  if (fallbackPollTimer) {
    clearInterval(fallbackPollTimer);
    fallbackPollTimer = null;
  }
  if (focusCleanup) {
    focusCleanup();
    focusCleanup = null;
  }
  if (broadcastCleanup) {
    broadcastCleanup();
    broadcastCleanup = null;
  }
  channelSubscribedMap.clear();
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

function mapOutboxCollectionToTombstone(collection: string): TombstoneCollectionInput | null {
  switch (collection) {
    case 'class':
    case 'material':
    case 'quiz':
    case 'agenda':
    case 'announcement':
    case 'lesson_plan':
    case 'question_bank':
    case 'notification':
    case 'flashcard':
    case 'student_note':
    case 'teacher_note':
    case 'tutor_session':
    case 'tutor_message':
      return collection;
    default:
      return null;
  }
}

function isPermanentDeleteError(err: unknown): boolean {
  if (!isOnlineNow()) return false;
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  if (!msg) return true;
  if (
    /failed to fetch|network|offline|timed? ?out|econnreset|enotfound|502|503|504/.test(msg)
  ) {
    return false;
  }
  return true;
}

export function formatDeleteErrorReason(err: unknown): string {
  const raw = (err instanceof Error ? err.message : String(err || '')).trim();
  if (!raw) return 'ditolak oleh server';
  if (/row-level security|permission denied|42501|policy|unauthorized|forbidden/i.test(raw)) {
    return 'tidak punya izin';
  }
  const lowered = raw.charAt(0).toLowerCase() + raw.slice(1);
  return lowered.replace(/\.+$/, '').slice(0, 90);
}

function restoreDeletedItemToDb(item: OutboxMutationItem, userId: string): void {
  const tombCol = mapOutboxCollectionToTombstone(item.collection);
  if (tombCol) {
    clearTombstone(tombCol, item.id, userId);
  }
  const payload = item.data;
  if (!payload || typeof payload !== 'object') return;

  withApplyingRemoteSync(() => {
    const db = getDbSnapshot();
    const upsertHead = <T extends { id: string }>(arr: T[] | undefined, val: T): T[] => {
      const list = arr || [];
      return list.some((x) => x.id === val.id) ? list : [val, ...list];
    };

    switch (item.collection) {
      case 'class':
        persistDb({ ...db, classes: upsertHead(db.classes, payload as unknown as ClassEntity) });
        break;
      case 'material':
        persistDb({ ...db, materials: upsertHead(db.materials, payload as unknown as MaterialEntity) });
        break;
      case 'quiz':
        persistDb({ ...db, quizzes: upsertHead(db.quizzes, payload as unknown as QuizEntity) });
        break;
      case 'agenda':
        persistDb({ ...db, agendas: upsertHead(db.agendas, payload as unknown as AgendaEntity) });
        break;
      case 'announcement':
        persistDb({
          ...db,
          announcements: upsertHead(db.announcements, payload as unknown as AnnouncementEntity),
        });
        break;
      case 'lesson_plan':
        persistDb({
          ...db,
          lessonPlans: upsertHead(db.lessonPlans, payload as unknown as LessonPlanEntity),
        });
        break;
      case 'question_bank':
        persistDb({
          ...db,
          questionBank: upsertHead(db.questionBank, payload as unknown as QuestionBankItem),
        });
        break;
      case 'notification':
        persistDb({
          ...db,
          notifications: upsertHead(db.notifications, payload as unknown as NotificationEntity),
        });
        break;
      case 'flashcard':
        persistDb({
          ...db,
          flashcards: upsertHead(db.flashcards, payload as unknown as FlashcardEntity),
        });
        break;
      case 'student_note':
        persistDb({
          ...db,
          studentNotes: upsertHead(db.studentNotes, payload as unknown as StudentNoteEntity),
        });
        break;
      case 'teacher_note':
        persistDb({
          ...db,
          teacherNotes: upsertHead(db.teacherNotes, payload as unknown as TeacherNoteEntity),
        });
        break;
      default:
        break;
    }
  });
}

export function applyHydrateSnapshotWithTombstones(
  current: HanlyDatabase,
  rawNextDb: HanlyDatabase,
  userId: string,
  pendingIds?: Set<string> | string[]
): {
  nextDb: HanlyDatabase;
  resurrected: {
    classes: ClassEntity[];
    sharedDocIds: string[];
    quizIds: string[];
    userDocIds: string[];
  };
} {
  const classesRes = filterTombstonedCollection('class', rawNextDb.classes || [], userId);
  const matsRes = filterTombstonedCollection(
    'material',
    (rawNextDb.materials || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const quizzesRes = filterTombstonedCollection(
    'quiz',
    (rawNextDb.quizzes || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const agendasRes = filterTombstonedCollection(
    'agenda',
    (rawNextDb.agendas || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const annsRes = filterTombstonedCollection(
    'announcement',
    (rawNextDb.announcements || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const lessonsRes = filterTombstonedCollection(
    'lessonPlan',
    (rawNextDb.lessonPlans || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const qbRes = filterTombstonedCollection(
    'questionBank',
    (rawNextDb.questionBank || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const notifsRes = filterTombstonedCollection(
    'notification',
    (rawNextDb.notifications || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const fcRes = filterTombstonedCollection(
    'flashcard',
    (rawNextDb.flashcards || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const sNotesRes = filterTombstonedCollection(
    'note',
    (rawNextDb.studentNotes || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const tNotesRes = filterTombstonedCollection(
    'note',
    (rawNextDb.teacherNotes || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const tSessRes = filterTombstonedCollection(
    'tutorSession',
    (rawNextDb.tutorSessions || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );
  const tMsgRes = filterTombstonedCollection(
    'tutorMessage',
    (rawNextDb.tutorMessages || []).filter((x) => !isLegacyMarketSimItem(x)),
    userId
  );

  // Confirm-based tombstone pruning ONLY when the server has stopped returning those IDs
  pruneConfirmedTombstones('class', (rawNextDb.classes || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('material', (rawNextDb.materials || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('quiz', (rawNextDb.quizzes || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('agenda', (rawNextDb.agendas || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('announcement', (rawNextDb.announcements || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('lessonPlan', (rawNextDb.lessonPlans || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('questionBank', (rawNextDb.questionBank || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('notification', (rawNextDb.notifications || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('flashcard', (rawNextDb.flashcards || []).map((x) => x.id), userId);
  pruneConfirmedTombstones(
    'note',
    [...(rawNextDb.studentNotes || []), ...(rawNextDb.teacherNotes || [])].map((x) => x.id),
    userId
  );
  pruneConfirmedTombstones('tutorSession', (rawNextDb.tutorSessions || []).map((x) => x.id), userId);
  pruneConfirmedTombstones('tutorMessage', (rawNextDb.tutorMessages || []).map((x) => x.id), userId);

  const resolvedPendingIds =
    pendingIds !== undefined
      ? pendingIds
      : readOutboxMirrorSync()
          .filter((item) => !item.deleted)
          .map((item) => item.id);

  const currentAttemptById = new Map((current.attempts || []).map((a) => [a.id, a]));
  const quizById = new Map((rawNextDb.quizzes || []).map((q) => [q.id, q]));
  const mergedAttempts = (rawNextDb.attempts || []).map((att) => {
    if (att.revealedKeys && att.revealedKeys.length > 0) return att;
    const prev = currentAttemptById.get(att.id);
    if (!prev?.revealedKeys?.length) return att;
    const targetQuiz = quizById.get(att.quizId);
    if (!getAttemptVisibility(att, targetQuiz).canSeeReview) return att;
    return { ...att, revealedKeys: prev.revealedKeys };
  });

  const mergedTutorSessions = mergeLocalPending(
    tSessRes.kept,
    current.tutorSessions,
    resolvedPendingIds,
    { tombstoneCollection: 'tutorSession', userId }
  );
  const mergedTutorMessages = mergeLocalPending(
    tMsgRes.kept,
    current.tutorMessages,
    resolvedPendingIds,
    { tombstoneCollection: 'tutorMessage', userId }
  );
  const mergedFlashcards = mergeLocalPending(
    fcRes.kept,
    current.flashcards,
    resolvedPendingIds,
    { tombstoneCollection: 'flashcard', userId }
  );
  const mergedStudentNotes = mergeLocalPending(
    sNotesRes.kept,
    current.studentNotes,
    resolvedPendingIds,
    { tombstoneCollection: 'note', userId }
  );
  const mergedTeacherNotes = mergeLocalPending(
    tNotesRes.kept,
    current.teacherNotes,
    resolvedPendingIds,
    { tombstoneCollection: 'note', userId }
  );

  const filteredNext: HanlyDatabase = stripLegacyMarketSimData({
    ...rawNextDb,
    attempts: mergedAttempts,
    classes: classesRes.kept,
    materials: matsRes.kept,
    quizzes: quizzesRes.kept,
    agendas: agendasRes.kept,
    announcements: annsRes.kept,
    lessonPlans: lessonsRes.kept,
    questionBank: qbRes.kept,
    notifications: notifsRes.kept,
    flashcards: mergedFlashcards,
    studentNotes: mergedStudentNotes,
    teacherNotes: mergedTeacherNotes,
    tutorSessions: mergedTutorSessions,
    tutorMessages: repairTutorLinks(mergedTutorSessions, mergedTutorMessages),
  });

  const merged = mergeSimulationDataOnHydrate(current, filteredNext, userId);
  const repairedDb: HanlyDatabase = {
    ...merged,
    tutorMessages: repairTutorLinks(merged.tutorSessions || [], merged.tutorMessages || []),
  };

  return {
    nextDb: stripLegacyMarketSimData(repairedDb),
    resurrected: {
      classes: classesRes.resurrected,
      sharedDocIds: [
        ...matsRes.resurrected.map((x) => x.id),
        ...agendasRes.resurrected.map((x) => x.id),
        ...annsRes.resurrected.map((x) => x.id),
        ...lessonsRes.resurrected.map((x) => x.id),
        ...qbRes.resurrected.map((x) => x.id),
        ...tNotesRes.resurrected.map((x) => x.id),
      ],
      quizIds: quizzesRes.resurrected.map((x) => x.id),
      userDocIds: [
        ...fcRes.resurrected.map((x) => x.id),
        ...sNotesRes.resurrected.map((x) => x.id),
        ...tSessRes.resurrected.map((x) => x.id),
        ...tMsgRes.resurrected.map((x) => x.id),
      ],
    },
  };
}

export function applyRealtimeSharedDocsWithTombstones(
  current: HanlyDatabase,
  shared: SharedDocsBundle,
  userId: string
): HanlyDatabase {
  const simCleared = isSimulationCleared(userId);
  pruneConfirmedTombstones('material', shared.materials.map((x) => x.id), userId);
  pruneConfirmedTombstones('agenda', shared.agendas.map((x) => x.id), userId);
  pruneConfirmedTombstones('announcement', shared.announcements.map((x) => x.id), userId);
  pruneConfirmedTombstones('lessonPlan', shared.lessonPlans.map((x) => x.id), userId);
  pruneConfirmedTombstones('questionBank', shared.questionBank.map((x) => x.id), userId);

  return stripLegacyMarketSimData({
    ...current,
    materials: mergePreservingSimulationCollection(
      shared.materials,
      current.materials,
      simCleared,
      'material',
      userId
    ),
    agendas: mergePreservingSimulationCollection(
      shared.agendas,
      current.agendas,
      simCleared,
      'agenda',
      userId
    ),
    announcements: mergePreservingSimulationCollection(
      shared.announcements,
      current.announcements,
      simCleared,
      'announcement',
      userId
    ),
    lessonPlans: mergePreservingSimulationCollection(
      shared.lessonPlans,
      current.lessonPlans,
      simCleared,
      'lessonPlan',
      userId
    ),
    questionBank: mergePreservingSimulationCollection(
      shared.questionBank,
      current.questionBank,
      simCleared,
      'questionBank',
      userId
    ),
  });
}

export async function hydrateFromSupabase(user: User): Promise<void> {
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

  setSyncStatus('syncing');

  try {
    const role: 'siswa' | 'guru' = user.role === 'guru' ? 'guru' : 'siswa';

    // Step 1: Hydrate class memberships FIRST so student studentIds are guaranteed ready before filtering docs/quizzes
    const { items: rawClasses } = await fetchClassesPage({ limit: 60 });
    const { kept: visibleClasses, resurrected: resurrectedClasses } = filterTombstonedCollection(
      'class',
      rawClasses,
      user.id
    );
    pruneConfirmedTombstones('class', rawClasses.map((c) => c.id), user.id);

    const classIds = visibleClasses.map((c) => c.id);

    // Step 2: Hydrate dependent collections in parallel
    const [shared, quizBundle, peopleBundle, userDocsBundle, chatBundle, notifications] =
      await Promise.all([
        fetchSharedDocsBundle(undefined, 120),
        fetchQuizzesAndAttempts({ role, userId: user.id, limit: 60 }),
        fetchStudentsAndAttendance(visibleClasses, user.id, role),
        fetchUserDocsAndGovernance(user.id, classIds),
        fetchChatThreadsAndMessages({ role, userId: user.id, limit: 60 }),
        fetchNotificationsPage(user.id, undefined, 80),
      ]);

    // Guard against mutations queued while Supabase requests were in flight
    if (flushInFlight) {
      scheduleThrottledHydrate(user, 700);
      return;
    }
    const postFetchOutbox = await readOrderedOutbox();
    if (postFetchOutbox.length > 0) {
      void flushOutboxNow();
      scheduleThrottledHydrate(user, 800);
      return;
    }

    for (const cls of visibleClasses) {
      updatedAtByKey[`class:${cls.id}`] = cls.updatedAtIso;
    }
    updatedAtByKey = {
      ...updatedAtByKey,
      ...shared.updatedAtByKey,
      ...quizBundle.updatedAtByKey,
    };

    const current = getDbSnapshot();
    const rawNextDb: HanlyDatabase = {
      ...createEmptyDatabase(),
      classes: visibleClasses.map(({ updatedAtIso: _ignore, ...cls }) => cls),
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

    const { nextDb, resurrected } = applyHydrateSnapshotWithTombstones(current, rawNextDb, user.id);

    const allResurrectedClasses = [...resurrectedClasses, ...resurrected.classes];
    if (allResurrectedClasses.length > 0 && role === 'guru') {
      void Promise.allSettled(allResurrectedClasses.map((c) => softDeleteClassInSupabase(c.id)));
    }
    if (resurrected.sharedDocIds.length > 0 && role === 'guru') {
      void Promise.allSettled(resurrected.sharedDocIds.map((id) => softDeleteSharedDocInSupabase(id)));
    }
    if (resurrected.quizIds.length > 0 && role === 'guru') {
      void Promise.allSettled(resurrected.quizIds.map((id) => softDeleteQuizInSupabase(id)));
    }
    if (resurrected.userDocIds.length > 0) {
      void Promise.allSettled(resurrected.userDocIds.map((id) => softDeleteUserDocInSupabase(id)));
    }

    withApplyingRemoteSync(() => {
      persistDb(nextDb);
    });
    await persistPerUserCacheSnapshot(nextDb);
    setSyncStatus('connected');
  } catch {
    setSyncStatus(isOnlineNow() ? 'reconnecting' : 'reconnecting');
  }
}

function trackChannelStatus(channelName: string, status: string): void {
  channelSubscribedMap.set(channelName, status === 'SUBSCRIBED');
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
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string } | undefined)?.id;
          if (!oldId) return;
          withApplyingRemoteSync(() => {
            const cur = getDbSnapshot();
            persistDb({
              ...cur,
              notifications: cur.notifications.filter((n) => n.id !== oldId),
            });
          });
          return;
        }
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
        if (isTombstoned('notification', row.id, uid)) return;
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
        if (isLegacyMarketSimItem(mapped)) return;
        withApplyingRemoteSync(() => {
          const cur = getDbSnapshot();
          const rest = cur.notifications.filter((n) => n.id !== mapped.id);
          persistDb({ ...cur, notifications: [mapped, ...rest] });
        });
      }
    )
    .subscribe((status) => trackChannelStatus('notifs', status));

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
            threadId:
              Object.keys(bundle.threadUuidByStudentId).find(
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
    .subscribe((status) => trackChannelStatus('chat', status));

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
        const postFetchOutbox = await readOrderedOutbox();
        if (postFetchOutbox.length > 0) {
          void flushOutboxNow();
          return;
        }
        updatedAtByKey = { ...updatedAtByKey, ...shared.updatedAtByKey };
        withApplyingRemoteSync(() => {
          const cur = getDbSnapshot();
          const next = applyRealtimeSharedDocsWithTombstones(cur, shared, uid);
          persistDb(next);
        });
      }
    )
    .subscribe((status) => trackChannelStatus('shared_docs', status));

  // 4. Classes, Roster, Attendance, Quizzes, Questions & Chat Threads live sync between Guru and Siswa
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
      scheduleThrottledHydrate(user, 400);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'quiz_questions' }, () => {
      scheduleThrottledHydrate(user, 450);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'attempts' }, () => {
      scheduleThrottledHydrate(user, 450);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_threads' }, () => {
      scheduleThrottledHydrate(user, 350);
    })
    .subscribe((status) => trackChannelStatus('workspace', status));

  activeChannels = [notifChannel, chatChannel, sharedDocsChannel, workspaceChannel];

  // Cross-tab BroadcastChannel listener in same browser (Bagian 3.4)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      if (!syncBroadcastChannel) {
        syncBroadcastChannel = new BroadcastChannel(HANLY_SYNC_CHANNEL);
      }
      const onBroadcast = (event: MessageEvent) => {
        const type = (event.data as { type?: string } | undefined)?.type;
        if (type === 'sync_mutated' && activeUser && activeUser.id === uid && isOnlineNow()) {
          void hydrateFromSupabase(activeUser).catch(() => {});
        }
      };
      syncBroadcastChannel.addEventListener('message', onBroadcast);
      broadcastCleanup = () => {
        syncBroadcastChannel?.removeEventListener('message', onBroadcast);
      };
    } catch {}
  }

  // Fallback 10s polling ONLY while tab is visible AND Realtime is disconnected (Bagian 3.5)
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    fallbackPollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (isRealtimeSyncConnected() || !isOnlineNow()) return;
      if (!activeUser || activeUser.id !== uid) return;
      void hydrateFromSupabase(activeUser).catch(() => {});
    }, 10_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastHydrateAt < 4000) return;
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
  setSyncStatus('syncing');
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
      let hadTransientFailure = false;
      let hadDispatchedMutation = false;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        try {
          await dispatchOutboxItemToSupabase(item, activeUser, db, updatedAtByKey);
          hadDispatchedMutation = true;
          if (item.seq !== undefined) {
            dispatchedSeqs.push(item.seq);
          }
        } catch (err) {
          if (item.deleted && isPermanentDeleteError(err)) {
            restoreDeletedItemToDb(item, activeUser.id);
            showToast(`Gagal menghapus: ${formatDeleteErrorReason(err)}`);
            if (item.seq !== undefined) {
              dispatchedSeqs.push(item.seq);
            }
            continue;
          }
          hadTransientFailure = true;
          break;
        }
      }

      const remaining =
        dispatchedSeqs.length > 0
          ? await removeDispatchedOutboxItems(dispatchedSeqs)
          : await readOrderedOutbox();

      if (hadDispatchedMutation) {
        broadcastHanlySync('sync_mutated');
      }

      if (!hadTransientFailure) {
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
    const prevHadSim =
      (prevDb.lessonPlans || []).some((l) => l.id.startsWith('sim-')) ||
      (prevDb.materials || []).some((m) => m.id.startsWith('sim-')) ||
      (prevDb.quizzes || []).some((q) => q.id.startsWith('sim-')) ||
      (prevDb.tutorSessions || []).some((s) => s.id.startsWith('sim-')) ||
      (prevDb.speakingRecords || []).some((r) => r.id.startsWith('sim-'));
    const nextHasSim =
      (nextDb.lessonPlans || []).some((l) => l.id.startsWith('sim-')) ||
      (nextDb.materials || []).some((m) => m.id.startsWith('sim-')) ||
      (nextDb.quizzes || []).some((q) => q.id.startsWith('sim-')) ||
      (nextDb.tutorSessions || []).some((s) => s.id.startsWith('sim-')) ||
      (nextDb.speakingRecords || []).some((r) => r.id.startsWith('sim-'));
    if (prevHadSim && !nextHasSim) {
      markSimulationCleared(activeUser.id);
    }

    const diffs = buildDiffMutations(prevDb, nextDb, activeUser, updatedAtByKey);
    if (diffs.length === 0) return;

    for (const d of diffs) {
      const tombCol = mapOutboxCollectionToTombstone(d.collection);
      if (!tombCol) continue;
      if (d.deleted) {
        markTombstone(tombCol, d.id, activeUser.id);
      } else {
        clearTombstone(tombCol, d.id, activeUser.id);
      }
    }

    void enqueueOutboxOrdered(diffs).then(() => {
      void persistPerUserCacheSnapshot(nextDb);
      if (isOnlineNow()) {
        // Direct immediate flush (no debounce) so teacher -> student sync is instantaneous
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
  setActiveTombstoneUserId(user.id);

  // 1. Instant offline-first hydration from user-scoped IndexedDB snapshot
  const cached = await readPerUserCache(user.id);
  if (cached?.db) {
    updatedAtByKey = cached.updatedAtByKey || {};
    const sanitizedCached = applyHydrateSnapshotWithTombstones(
      createEmptyDatabase(),
      cached.db,
      user.id
    ).nextDb;
    withApplyingRemoteSync(() => {
      persistDb(sanitizedCached);
    });
  } else {
    setInitialSyncLoading(true);
  }

  // 2. Setup targeted Realtime channels & BroadcastChannel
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

export async function wipeAllGuruServerData(guruId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !guruId) return;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  await deleteAllGuruStorageFilesInSupabase(guruId);
  await deleteAllGuruCommsInSupabase(guruId);
  await deleteAllGuruQuizzesInSupabase(guruId);
  await deleteAllGuruSharedDocsInSupabase(guruId);
  await deleteAllGuruClassesInSupabase(guruId);
}

export async function resetSyncBridgeStateForWipe(): Promise<void> {
  updatedAtByKey = {};
  retryAttempt = 0;
  flushPendingAgain = false;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (hydrateTimer) {
    clearTimeout(hydrateTimer);
    hydrateTimer = null;
  }
  setOutboxRetryState(0, null);
}

export async function stopSupabaseSyncAndClearCache(): Promise<void> {
  const prevUserId = activeUser?.id;
  activeUser = null;
  updatedAtByKey = {};
  clearActiveChannels();
  resetAllTombstonesInMemory();
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  await clearOutboxStore();
  clearAllPersistentDrafts(prevUserId);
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
