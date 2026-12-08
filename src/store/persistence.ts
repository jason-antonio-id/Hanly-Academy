import { useSyncExternalStore, useRef, useCallback } from 'react';
import {
  DEFAULT_TEACHER_PROFILE,
  HanlyDatabase,
} from './types';
import { normalizeTargetSpec } from './selectors';
import { dedupeById } from '../lib/id';
import { isApplyingRemoteSync, notifyPersistenceMutation } from '../lib/sync/status';
import {
  resetAllTombstonesInMemory,
  stripLegacyMarketSimData,
} from '../lib/supabase/repos/syncTombstones';

export const STORAGE_KEY = 'hanly.db.v2';
const MIGRATION_KEY = 'hanly.migration.v3';
export const HANLY_SYNC_CHANNEL = 'hanly-sync';

export function createEmptyDatabase(): HanlyDatabase {
  return {
    version: 2,
    students: [],
    classes: [],
    agendas: [],
    materials: [],
    quizzes: [],
    attempts: [],
    announcements: [],
    notifications: [],
    studentNotes: [],
    teacherNotes: [],
    certificates: [],
    messages: [],
    chatThreads: [],
    chatMessages: [],
    attendance: [],
    flashcards: [],
    feedbacks: [],
    lessonPlans: [],
    questionBank: [],
    aiRuns: [],
    aiReports: [],
    aiCache: [],
    aiSettings: {
      enabled: true,
      dailyQuota: 30,
      language: 'Indonesia',
      defaultEducationLevel: 'sma',
    },
    classAiConsents: [],
    studentAiAcceptances: [],
    studentAiUsage: [],
    aiConsentAudit: [],
    forumMessages: [],
    speakingRecords: [],
    tutorShares: [],
    tutorSessions: [],
    tutorMessages: [],
    settings: {
      minAttendancePercent: 75,
    },
    teacherProfile: { ...DEFAULT_TEACHER_PROFILE },
  };
}

export function normalizeAndSyncDb(parsed: HanlyDatabase): HanlyDatabase {
  const empty = createEmptyDatabase();
  const next: HanlyDatabase = {
    ...empty,
    ...parsed,
    version: 2,
    settings: { ...empty.settings, ...(parsed.settings || {}) },
    teacherProfile: {
      ...DEFAULT_TEACHER_PROFILE,
      ...(parsed.teacherProfile || {}),
      consultationHours:
        parsed.teacherProfile?.consultationHours || DEFAULT_TEACHER_PROFILE.consultationHours,
      quickReplies: parsed.teacherProfile?.quickReplies || [],
    },
  };

  let mutated = false;

  let alreadyMigrated = false;
  try {
    alreadyMigrated =
      typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(MIGRATION_KEY));
  } catch {}

  if (!alreadyMigrated) {
    mutated = true;
    next.materials = (next.materials || []).map((m) => {
      const target = normalizeTargetSpec(m.target, m.classIds, m.studentIds);
      return { ...m, target, classIds: target.classIds, studentIds: target.studentIds };
    });
    next.quizzes = (next.quizzes || []).map((q) => {
      const target = normalizeTargetSpec(q.target, q.classIds, q.studentIds);
      return { ...q, target, classIds: target.classIds, studentIds: target.studentIds };
    });
    next.agendas = (next.agendas || []).map((a) => {
      const target = normalizeTargetSpec(a.target, a.classIds, a.participantIds);
      return { ...a, target, classIds: target.classIds, participantIds: target.studentIds };
    });
    next.announcements = (next.announcements || []).map((a) => ({
      ...a,
      target: normalizeTargetSpec(a.target),
    }));
    try {
      localStorage.setItem(MIGRATION_KEY, '1');
    } catch {}
  }

  next.students = dedupeById(next.students || []);
  next.classes = dedupeById(next.classes || []);
  next.agendas = dedupeById(next.agendas || []);
  next.materials = dedupeById(next.materials || []);
  next.quizzes = dedupeById(next.quizzes || []);
  next.attempts = dedupeById(next.attempts || []);
  next.announcements = dedupeById(next.announcements || []);
  next.notifications = dedupeById(next.notifications || []);
  next.studentNotes = dedupeById(next.studentNotes || []);
  next.teacherNotes = dedupeById(next.teacherNotes || []);
  next.certificates = dedupeById(next.certificates || []);
  next.messages = dedupeById(next.messages || []);
  next.chatThreads = dedupeById(next.chatThreads || []);
  next.chatMessages = dedupeById(next.chatMessages || []);
  next.flashcards = dedupeById(next.flashcards || []).map((fc) => {
    if (!fc.type) {
      mutated = true;
      return { ...fc, type: 'kosakata' as const, meaningId: fc.meaningId || fc.meaning };
    }
    return fc;
  });
  next.attendance = dedupeById(next.attendance || []);
  next.feedbacks = dedupeById(next.feedbacks || []);
  next.lessonPlans = dedupeById(next.lessonPlans || []);
  next.questionBank = dedupeById(next.questionBank || []);
  next.aiRuns = dedupeById(next.aiRuns || []);
  next.aiReports = dedupeById(next.aiReports || []);
  next.aiCache = next.aiCache || [];
  next.aiSettings = {
    enabled: next.aiSettings?.enabled ?? true,
    dailyQuota: next.aiSettings?.dailyQuota ?? 30,
    language: next.aiSettings?.language || 'Indonesia',
    defaultEducationLevel: next.aiSettings?.defaultEducationLevel || 'sma',
  };
  next.classAiConsents = next.classAiConsents || [];
  next.studentAiAcceptances = dedupeById(next.studentAiAcceptances || []);
  next.studentAiUsage = next.studentAiUsage || [];
  next.aiConsentAudit = dedupeById(next.aiConsentAudit || []);
  next.forumMessages = dedupeById(next.forumMessages || []);
  next.speakingRecords = dedupeById(next.speakingRecords || []);
  next.tutorShares = dedupeById(next.tutorShares || []);
  next.tutorSessions = dedupeById(next.tutorSessions || []);
  next.tutorMessages = dedupeById(next.tutorMessages || []);

  const sanitized = stripLegacyMarketSimData(next);
  if (
    (sanitized.lessonPlans || []).length !== next.lessonPlans.length ||
    sanitized.materials.length !== next.materials.length ||
    (sanitized.questionBank || []).length !== next.questionBank.length ||
    sanitized.quizzes.length !== next.quizzes.length ||
    (sanitized.tutorSessions || []).length !== next.tutorSessions.length ||
    (sanitized.tutorMessages || []).length !== next.tutorMessages.length ||
    (sanitized.tutorShares || []).length !== next.tutorShares.length ||
    (sanitized.speakingRecords || []).length !== next.speakingRecords.length ||
    sanitized.flashcards.length !== next.flashcards.length ||
    (sanitized.aiRuns || []).length !== next.aiRuns.length
  ) {
    mutated = true;
  }

  if (mutated) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {}
  }
  return sanitized;
}

let currentDb: HanlyDatabase = (() => {
  if (typeof window === 'undefined') return createEmptyDatabase();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 2) return normalizeAndSyncDb(parsed);
    }
  } catch {}
  const initial = normalizeAndSyncDb(createEmptyDatabase());
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    localStorage.setItem(MIGRATION_KEY, '1');
  } catch {}
  return initial;
})();

let dbVersion = 0;
let lastSerializedDb: string | null = null;
if (typeof window !== 'undefined') {
  try {
    lastSerializedDb = localStorage.getItem(STORAGE_KEY);
  } catch {}
}
const listeners = new Set<() => void>();

export function subscribeToStore(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function notifyAll() {
  dbVersion++;
  listeners.forEach((l) => l());
}

function reloadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw || raw === lastSerializedDb) return;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.version === 2) {
      lastSerializedDb = raw;
      currentDb = normalizeAndSyncDb(parsed);
      notifyAll();
    }
  } catch {}
}

let localBroadcastChannel: BroadcastChannel | null = null;
function getLocalBroadcastChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!localBroadcastChannel) {
    try {
      localBroadcastChannel = new BroadcastChannel(HANLY_SYNC_CHANNEL);
      localBroadcastChannel.addEventListener('message', (event) => {
        const type = (event.data as { type?: string } | undefined)?.type;
        if (type === 'local_db_updated') {
          reloadFromStorage();
        } else if (type === 'wiped') {
          currentDb = createEmptyDatabase();
          lastSerializedDb = null;
          notifyAll();
        }
      });
    } catch {
      return null;
    }
  }
  return localBroadcastChannel;
}

if (typeof window !== 'undefined') {
  getLocalBroadcastChannel();
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) reloadFromStorage();
  });
  window.addEventListener('focus', reloadFromStorage);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reloadFromStorage();
    });
  }
}

export function persistDb(next: HanlyDatabase) {
  const prev = currentDb;
  currentDb = next;
  try {
    const serialized = JSON.stringify(next);
    lastSerializedDb = serialized;
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {}
  if (!isApplyingRemoteSync()) {
    notifyPersistenceMutation(prev, next);
    try {
      getLocalBroadcastChannel()?.postMessage({ type: 'local_db_updated', at: Date.now() });
    } catch {}
  }
  notifyAll();
}

export function getDbSnapshot(): HanlyDatabase {
  return currentDb;
}

export async function wipeAllHanlyData(options?: { reload?: boolean }): Promise<void> {
  const [{ isSupabaseConfigured, supabase }, { showToast }, { resetSyncBridgeStateForWipe, wipeAllGuruServerData }] =
    await Promise.all([
      import('../lib/supabase/client'),
      import('../utils/toast'),
      import('../lib/supabase/repos/syncBridge'),
    ]);

  // 1. Delete server data FIRST when Supabase is configured and current user is a teacher
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: sessionData, error: sessErr } = await supabase.auth.getSession();
      if (sessErr) {
        throw new Error(sessErr.message);
      }
      const sessionUser = sessionData.session?.user;
      if (sessionUser) {
        const { data: profile, error: profErr } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', sessionUser.id)
          .maybeSingle();
        if (profErr) {
          throw new Error(profErr.message);
        }
        if (profile?.role === 'guru') {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            throw new Error('Perangkat sedang offline. Sambungkan internet untuk menghapus data server.');
          }
          await wipeAllGuruServerData(sessionUser.id);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus data di server.';
      showToast(`Gagal menghapus data server: ${msg}`);
      throw err;
    }
  }

  // 2. Clear all Hanly localStorage keys (without wiping non-hanly keys unless prefixed)
  if (typeof localStorage !== 'undefined') {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (
          k === STORAGE_KEY ||
          k === MIGRATION_KEY ||
          k.startsWith('hanly_deleted_classes_v1_') ||
          k.startsWith('hanly_sim_cleared_v1_') ||
          k.startsWith('hanly_tombstones_v1_') ||
          k.startsWith('hanly')
        ) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch {}
  }

  // 3. Clear IndexedDB stores (outbox, per-user cache, offline AI queue, offline materials, blobs)
  const [outboxMod, sharedMod, aiQueueMod, offlineMatMod, blobsMod] = await Promise.all([
    import('../lib/sync/outboxIdb'),
    import('../lib/supabase/repos/shared'),
    import('../lib/sync/offlineAiQueue'),
    import('../lib/sync/offlineMaterials'),
    import('../utils/idb'),
  ]);

  await Promise.allSettled([
    outboxMod.clearOutboxStore(),
    sharedMod.clearPerUserCache(),
    aiQueueMod.clearOfflineAiQueue(),
    offlineMatMod.clearOfflineMaterialsCache(),
    blobsMod.clearAllBlobs(),
  ]);

  // 4. Clear vite-plugin-pwa service worker caches and unregister registrations
  if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
    try {
      const cacheKeys = await caches.keys();
      await Promise.allSettled(cacheKeys.map((key) => caches.delete(key)));
    } catch {}
  }
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistrations) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.allSettled(regs.map((r) => r.unregister()));
    } catch {}
  }

  // 5. Reset in-memory tombstones, sync bridge state, and currentDb
  resetAllTombstonesInMemory();
  await resetSyncBridgeStateForWipe().catch(() => {});
  currentDb = createEmptyDatabase();
  lastSerializedDb = null;
  notifyAll();

  try {
    getLocalBroadcastChannel()?.postMessage({ type: 'wiped', at: Date.now() });
  } catch {}

  // 6. Reload into clean empty state
  if (options?.reload !== false && typeof window !== 'undefined' && window.location?.reload) {
    window.location.reload();
  }
}

let cachedWrapper: { db: HanlyDatabase } | null = null;
let cachedWrapperRef: HanlyDatabase | null = null;

function isShallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const arrB = b as unknown[];
    if (a.length !== arrB.length) return false;
    return a.every((v, i) => Object.is(v, arrB[i]));
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  if (keysA.length !== Object.keys(objB).length) return false;
  return keysA.every(
    (k) => Object.prototype.hasOwnProperty.call(objB, k) && Object.is(objA[k], objB[k])
  );
}

export function useDb(): { db: HanlyDatabase };
export function useDb<T>(selector: (db: HanlyDatabase) => T): T;
export function useDb<T>(selector?: (db: HanlyDatabase) => T): T | { db: HanlyDatabase } {
  const lastRef = useRef<{ version: number; value: unknown } | null>(null);

  const getSnapshot = useCallback(() => {
    let rawVal: unknown;
    if (selector) {
      rawVal = selector(currentDb);
    } else {
      if (!cachedWrapper || cachedWrapperRef !== currentDb) {
        cachedWrapperRef = currentDb;
        cachedWrapper = { db: currentDb };
      }
      rawVal = cachedWrapper;
    }

    if (lastRef.current && lastRef.current.version === dbVersion) {
      return lastRef.current.value;
    }
    if (lastRef.current && isShallowEqual(lastRef.current.value, rawVal)) {
      lastRef.current.version = dbVersion;
      return lastRef.current.value;
    }
    lastRef.current = { version: dbVersion, value: rawVal };
    return rawVal;
  }, [selector]);

  return useSyncExternalStore(subscribeToStore, getSnapshot, getSnapshot) as T | { db: HanlyDatabase };
}
