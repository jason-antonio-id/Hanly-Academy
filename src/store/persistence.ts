import { useSyncExternalStore, useRef, useCallback } from 'react';
import {
  DEFAULT_TEACHER_PROFILE,
  HanlyDatabase,
} from './types';
import { normalizeTargetSpec } from './selectors';
import { dedupeById } from '../lib/id';
import { isApplyingRemoteSync, notifyPersistenceMutation } from '../lib/sync/status';

export const STORAGE_KEY = 'hanly.db.v2';
const MIGRATION_KEY = 'hanly.migration.v3';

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

  if (mutated) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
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

if (typeof window !== 'undefined') {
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
  }
  notifyAll();
}

export function getDbSnapshot(): HanlyDatabase {
  return currentDb;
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
