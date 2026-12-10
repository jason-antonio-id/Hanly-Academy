import type { HanlyDatabase } from '../../../store/types';
import { toPgUuid } from './shared';

export type TombstoneCollection =
  | 'class'
  | 'material'
  | 'quiz'
  | 'agenda'
  | 'announcement'
  | 'lessonPlan'
  | 'questionBank'
  | 'notification'
  | 'flashcard'
  | 'note'
  | 'tutorSession'
  | 'tutorMessage';

export type TombstoneCollectionInput =
  | TombstoneCollection
  | 'lesson_plan'
  | 'question_bank'
  | 'student_note'
  | 'teacher_note'
  | 'tutor_session'
  | 'tutor_message';

const SIM_PREFIX = 'sim-';
const DELETED_CLASS_STORAGE_PREFIX = 'hanly_deleted_classes_v1_';
const TOMBSTONES_STORAGE_PREFIX = 'hanly_tombstones_v1_';
const SIM_CLEARED_STORAGE_PREFIX = 'hanly_sim_cleared_v1_';
const DEFAULT_USER_BUCKET = '__default__';

const inMemoryDeletedClasses = new Map<string, number>();
const inMemoryTombstones = new Map<TombstoneCollection, Map<string, number>>();
let inMemorySimClearedUserId: string | null = null;
let activeTombstoneUserId = '';

export function normalizeTombstoneCollection(col: TombstoneCollectionInput): TombstoneCollection {
  if (col === 'lesson_plan') return 'lessonPlan';
  if (col === 'question_bank') return 'questionBank';
  if (col === 'student_note' || col === 'teacher_note') return 'note';
  if (col === 'tutor_session') return 'tutorSession';
  if (col === 'tutor_message') return 'tutorMessage';
  return col;
}

export function setActiveTombstoneUserId(userId: string): void {
  activeTombstoneUserId = userId || '';
}

export function resetAllTombstonesInMemory(): void {
  inMemoryDeletedClasses.clear();
  inMemoryTombstones.clear();
  inMemorySimClearedUserId = null;
  activeTombstoneUserId = '';
}

function getCollectionMap(col: TombstoneCollection): Map<string, number> {
  let map = inMemoryTombstones.get(col);
  if (!map) {
    map = new Map<string, number>();
    inMemoryTombstones.set(col, map);
  }
  return map;
}

function safeGetLocalStorage(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetLocalStorage(key: string, val: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, val);
  } catch {}
}

function resolveUserBuckets(userId = ''): string[] {
  const buckets = new Set<string>();
  if (userId) buckets.add(userId);
  if (activeTombstoneUserId) buckets.add(activeTombstoneUserId);
  buckets.add(DEFAULT_USER_BUCKET);
  return Array.from(buckets);
}

function readPersistedDeletedMap(userId: string): Record<string, number> {
  if (!userId) return {};
  const raw = safeGetLocalStorage(`${DELETED_CLASS_STORAGE_PREFIX}${userId}`);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writePersistedDeletedMap(userId: string, map: Record<string, number>): void {
  if (!userId) return;
  safeSetLocalStorage(`${DELETED_CLASS_STORAGE_PREFIX}${userId}`, JSON.stringify(map));
}

function readPersistedTombstoneStore(userBucket: string): Partial<Record<TombstoneCollection, Record<string, number>>> {
  const raw = safeGetLocalStorage(`${TOMBSTONES_STORAGE_PREFIX}${userBucket}`);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Partial<Record<TombstoneCollection, Record<string, number>>> = {};
    for (const [col, entries] of Object.entries(parsed)) {
      if (!entries || typeof entries !== 'object') continue;
      const cleanEntries: Record<string, number> = {};
      for (const [id, ts] of Object.entries(entries as Record<string, unknown>)) {
        if (typeof ts === 'number' && Number.isFinite(ts)) {
          cleanEntries[id] = ts;
        }
      }
      out[col as TombstoneCollection] = cleanEntries;
    }
    return out;
  } catch {
    return {};
  }
}

function writePersistedTombstoneStore(
  userBucket: string,
  store: Partial<Record<TombstoneCollection, Record<string, number>>>
): void {
  safeSetLocalStorage(`${TOMBSTONES_STORAGE_PREFIX}${userBucket}`, JSON.stringify(store));
}

export function markTombstone(
  collection: TombstoneCollectionInput,
  id: string,
  userId = ''
): void {
  if (!id) return;
  const col = normalizeTombstoneCollection(collection);
  const now = Date.now();
  const uuid = toPgUuid(id);
  const colMap = getCollectionMap(col);
  colMap.set(id, now);
  colMap.set(uuid, now);

  if (col === 'class') {
    inMemoryDeletedClasses.set(id, now);
    inMemoryDeletedClasses.set(uuid, now);
  }

  for (const bucket of resolveUserBuckets(userId)) {
    const store = readPersistedTombstoneStore(bucket);
    const colRec = { ...(store[col] || {}) };
    colRec[id] = now;
    colRec[uuid] = now;
    store[col] = colRec;
    writePersistedTombstoneStore(bucket, store);

    if (col === 'class' && bucket !== DEFAULT_USER_BUCKET) {
      const legacy = readPersistedDeletedMap(bucket);
      legacy[id] = now;
      legacy[uuid] = now;
      writePersistedDeletedMap(bucket, legacy);
    }
  }
}

export function clearTombstone(
  collection: TombstoneCollectionInput,
  id: string,
  userId = ''
): void {
  if (!id) return;
  const col = normalizeTombstoneCollection(collection);
  const uuid = toPgUuid(id);
  const colMap = inMemoryTombstones.get(col);
  if (colMap) {
    colMap.delete(id);
    colMap.delete(uuid);
  }

  if (col === 'class') {
    inMemoryDeletedClasses.delete(id);
    inMemoryDeletedClasses.delete(uuid);
  }

  for (const bucket of resolveUserBuckets(userId)) {
    const store = readPersistedTombstoneStore(bucket);
    if (store[col]) {
      const colRec = { ...store[col] };
      delete colRec[id];
      delete colRec[uuid];
      store[col] = colRec;
      writePersistedTombstoneStore(bucket, store);
    }

    if (col === 'class' && bucket !== DEFAULT_USER_BUCKET) {
      const legacy = readPersistedDeletedMap(bucket);
      if (id in legacy || uuid in legacy) {
        delete legacy[id];
        delete legacy[uuid];
        writePersistedDeletedMap(bucket, legacy);
      }
    }
  }
}

export function getActiveTombstonedIds(
  collection: TombstoneCollectionInput,
  userId = ''
): Set<string> {
  const col = normalizeTombstoneCollection(collection);
  const out = new Set<string>();
  const colMap = inMemoryTombstones.get(col);
  if (colMap) {
    for (const id of colMap.keys()) {
      out.add(id);
    }
  }
  if (col === 'class') {
    for (const id of inMemoryDeletedClasses.keys()) {
      out.add(id);
    }
  }
  for (const bucket of resolveUserBuckets(userId)) {
    const store = readPersistedTombstoneStore(bucket);
    const colRec = store[col];
    if (colRec) {
      for (const id of Object.keys(colRec)) {
        out.add(id);
      }
    }
    if (col === 'class' && bucket !== DEFAULT_USER_BUCKET) {
      const legacy = readPersistedDeletedMap(bucket);
      for (const id of Object.keys(legacy)) {
        out.add(id);
      }
    }
  }
  return out;
}

export function isTombstoned(
  collection: TombstoneCollectionInput,
  id: string,
  userId = ''
): boolean {
  if (!id) return false;
  const active = getActiveTombstonedIds(collection, userId);
  return active.has(id) || active.has(toPgUuid(id));
}

export function pruneConfirmedTombstones(
  collection: TombstoneCollectionInput,
  remoteIds: string[],
  userId = ''
): void {
  const col = normalizeTombstoneCollection(collection);
  const remoteSet = new Set<string>();
  for (const id of remoteIds) {
    if (!id) continue;
    remoteSet.add(id);
    remoteSet.add(toPgUuid(id));
  }

  const colMap = inMemoryTombstones.get(col);
  if (colMap) {
    for (const id of Array.from(colMap.keys())) {
      if (!remoteSet.has(id) && !remoteSet.has(toPgUuid(id))) {
        colMap.delete(id);
      }
    }
  }

  if (col === 'class') {
    for (const id of Array.from(inMemoryDeletedClasses.keys())) {
      if (!remoteSet.has(id) && !remoteSet.has(toPgUuid(id))) {
        inMemoryDeletedClasses.delete(id);
      }
    }
  }

  for (const bucket of resolveUserBuckets(userId)) {
    const store = readPersistedTombstoneStore(bucket);
    const colRec = store[col];
    if (colRec) {
      let changed = false;
      const nextColRec = { ...colRec };
      for (const id of Object.keys(nextColRec)) {
        if (!remoteSet.has(id) && !remoteSet.has(toPgUuid(id))) {
          delete nextColRec[id];
          changed = true;
        }
      }
      if (changed) {
        store[col] = nextColRec;
        writePersistedTombstoneStore(bucket, store);
      }
    }

    if (col === 'class' && bucket !== DEFAULT_USER_BUCKET) {
      const legacy = readPersistedDeletedMap(bucket);
      let changed = false;
      for (const id of Object.keys(legacy)) {
        if (!remoteSet.has(id) && !remoteSet.has(toPgUuid(id))) {
          delete legacy[id];
          changed = true;
        }
      }
      if (changed) {
        writePersistedDeletedMap(bucket, legacy);
      }
    }
  }
}

export function filterTombstonedCollection<T extends { id: string }>(
  collection: TombstoneCollectionInput,
  items: T[],
  userId = ''
): { kept: T[]; resurrected: T[] } {
  const deletedSet = getActiveTombstonedIds(collection, userId);
  if (deletedSet.size === 0) return { kept: items, resurrected: [] };
  const kept: T[] = [];
  const resurrected: T[] = [];
  for (const item of items) {
    if (deletedSet.has(item.id) || deletedSet.has(toPgUuid(item.id))) {
      resurrected.push(item);
    } else {
      kept.push(item);
    }
  }
  return { kept, resurrected };
}

export function markClassTombstones(classIds: string[], userId = ''): void {
  for (const id of classIds) {
    markTombstone('class', id, userId);
  }
}

export function clearClassTombstone(classId: string, userId = ''): void {
  clearTombstone('class', classId, userId);
}

export function getActiveDeletedClassIds(userId = ''): Set<string> {
  return getActiveTombstonedIds('class', userId);
}

export function pruneConfirmedDeletedClasses(remoteClassIds: string[], userId = ''): void {
  pruneConfirmedTombstones('class', remoteClassIds, userId);
}

export function filterTombstonedClasses<T extends { id: string }>(
  classes: T[],
  userId = ''
): { kept: T[]; resurrected: T[] } {
  return filterTombstonedCollection('class', classes, userId);
}

export function markSimulationActive(userId = ''): void {
  inMemorySimClearedUserId = null;
  if (userId) {
    safeSetLocalStorage(`${SIM_CLEARED_STORAGE_PREFIX}${userId}`, '0');
  }
}

export function markSimulationCleared(userId = ''): void {
  inMemorySimClearedUserId = userId || '__cleared__';
  if (userId) {
    safeSetLocalStorage(`${SIM_CLEARED_STORAGE_PREFIX}${userId}`, '1');
  }
}

export function isSimulationCleared(userId = ''): boolean {
  if (
    inMemorySimClearedUserId &&
    (!userId || inMemorySimClearedUserId === userId || inMemorySimClearedUserId === '__cleared__')
  ) {
    return true;
  }
  if (!userId) return false;
  return safeGetLocalStorage(`${SIM_CLEARED_STORAGE_PREFIX}${userId}`) === '1';
}

export const LEGACY_MARKET_SIM_IDS = new Set([
  'sim-lesson-market',
  'sim-lesson-restoran',
  'sim-mat-market',
  'sim-mat-restoran',
  'sim-quiz-market',
  'sim-qb-1',
  'sim-qb-2',
  'sim-qb-3',
  'sim-qb-4',
  'sim-qb-5',
  'sim-share-1',
]);

const LEGACY_MARKET_TEXT_RE =
  /苹果|便宜|多少钱|Berbelanja.*Pasar|Transaksi.*Pasar|Tawar-Menawar|Memesan Makanan di Restoran/i;

function containsLegacyMarketText(value: unknown, depth = 0): boolean {
  if (depth > 4 || value == null) return false;
  if (typeof value === 'string') {
    return LEGACY_MARKET_TEXT_RE.test(value);
  }
  if (Array.isArray(value)) {
    return value.some((entry) => containsLegacyMarketText(entry, depth + 1));
  }
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((val) =>
      containsLegacyMarketText(val, depth + 1)
    );
  }
  return false;
}

export function isLegacyMarketSimItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id : '';
  if (LEGACY_MARKET_SIM_IDS.has(id)) return true;

  const topFields = [
    obj.title,
    obj.topic,
    obj.hanzi,
    obj.meaning,
    obj.meaningId,
    obj.example,
    obj.question,
    obj.aiSummary,
    obj.targetText,
    obj.targetPinyin,
    obj.description,
    obj.body,
    obj.bodyHtml,
    obj.sentenceChinese,
    obj.sentencePinyin,
    obj.fullSentenceSpeech,
    obj.ttsText,
    obj.translation,
    obj.stemHanzi,
    obj.stemPinyin,
    obj.text,
    obj.contextTopic,
    obj.inputSummary,
    obj.transcript,
    obj.suggestion,
    obj.explanation,
  ];
  if (topFields.some((val) => typeof val === 'string' && LEGACY_MARKET_TEXT_RE.test(val))) {
    return true;
  }

  if (
    containsLegacyMarketText(obj.options, 1) ||
    containsLegacyMarketText(obj.arrangedWords, 1) ||
    containsLegacyMarketText(obj.questions, 1) ||
    containsLegacyMarketText(obj.vocabulary, 1) ||
    containsLegacyMarketText(obj.phases, 1) ||
    containsLegacyMarketText(obj.soal, 1)
  ) {
    return true;
  }

  return false;
}

export function stripLegacyMarketSimData(db: HanlyDatabase): HanlyDatabase {
  const clean = <T>(arr: T[] | undefined): T[] =>
    (arr || []).filter((item) => !isLegacyMarketSimItem(item));
  return {
    ...db,
    lessonPlans: clean(db.lessonPlans),
    materials: clean(db.materials),
    questionBank: clean(db.questionBank),
    quizzes: clean(db.quizzes),
    agendas: clean(db.agendas),
    announcements: clean(db.announcements),
    notifications: clean(db.notifications),
    studentNotes: clean(db.studentNotes),
    teacherNotes: clean(db.teacherNotes),
    tutorSessions: clean(db.tutorSessions),
    tutorMessages: clean(db.tutorMessages),
    tutorShares: clean(db.tutorShares),
    speakingRecords: clean(db.speakingRecords),
    flashcards: clean(db.flashcards),
    aiRuns: clean(db.aiRuns),
  };
}

export function mergePreservingSimulationCollection<T extends { id: string }>(
  remoteItems: T[] | undefined,
  localItems: T[] | undefined,
  cleared: boolean,
  tombstoneCollection?: TombstoneCollectionInput,
  userId = ''
): T[] {
  let base = (remoteItems || []).filter((item) => !isLegacyMarketSimItem(item));
  if (tombstoneCollection) {
    base = filterTombstonedCollection(tombstoneCollection, base, userId).kept;
  }
  if (cleared || !localItems || localItems.length === 0) {
    return base;
  }
  const existingKeys = new Set<string>();
  for (const item of base) {
    existingKeys.add(item.id);
    existingKeys.add(toPgUuid(item.id));
  }
  const tombstonedSet = tombstoneCollection
    ? getActiveTombstonedIds(tombstoneCollection, userId)
    : new Set<string>();
  const preservedSim = localItems.filter(
    (item) =>
      item.id.startsWith(SIM_PREFIX) &&
      !isLegacyMarketSimItem(item) &&
      !tombstonedSet.has(item.id) &&
      !tombstonedSet.has(toPgUuid(item.id)) &&
      !existingKeys.has(item.id) &&
      !existingKeys.has(toPgUuid(item.id))
  );
  return preservedSim.length > 0 ? [...base, ...preservedSim] : base;
}

const LOCAL_PENDING_WINDOW_MS = 120_000;

function parseTimestampMs(val: unknown): number {
  if (typeof val !== 'string' || !val.trim()) return 0;
  const iso = val.includes(' ') && !val.includes('T') ? val.replace(' ', 'T') : val;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function getItemTimestampMs(item: { createdAt?: string; updatedAt?: string }): number {
  return Math.max(parseTimestampMs(item.updatedAt), parseTimestampMs(item.createdAt));
}

export function mergeLocalPending<
  T extends { id: string; createdAt?: string; updatedAt?: string },
>(
  remoteItems: T[] | undefined,
  localItems: T[] | undefined,
  pendingIds?: Set<string> | string[],
  options?: {
    tombstoneCollection?: TombstoneCollectionInput;
    userId?: string;
    nowMs?: number;
    recentWindowMs?: number;
  }
): T[] {
  const nowMs = options?.nowMs ?? Date.now();
  const recentWindowMs = options?.recentWindowMs ?? LOCAL_PENDING_WINDOW_MS;
  const tombCol = options?.tombstoneCollection;
  const userId = options?.userId || '';
  const tombstonedSet = tombCol ? getActiveTombstonedIds(tombCol, userId) : new Set<string>();

  const pendingSet = new Set<string>();
  if (pendingIds) {
    for (const pid of pendingIds) {
      if (!pid) continue;
      pendingSet.add(pid);
      pendingSet.add(toPgUuid(pid));
    }
  }

  const isBlocked = (item: T): boolean => {
    if (isLegacyMarketSimItem(item)) return true;
    return tombstonedSet.has(item.id) || tombstonedSet.has(toPgUuid(item.id));
  };

  const isPendingId = (id: string): boolean =>
    pendingSet.has(id) || pendingSet.has(toPgUuid(id));

  const cleanRemote = (remoteItems || []).filter((item) => !isBlocked(item));
  const localByKey = new Map<string, T>();
  for (const item of localItems || []) {
    if (isBlocked(item)) continue;
    localByKey.set(item.id, item);
    localByKey.set(toPgUuid(item.id), item);
  }

  const seenRemoteKeys = new Set<string>();
  const merged: T[] = cleanRemote.map((remoteItem) => {
    seenRemoteKeys.add(remoteItem.id);
    seenRemoteKeys.add(toPgUuid(remoteItem.id));

    const localMatch = localByKey.get(remoteItem.id) || localByKey.get(toPgUuid(remoteItem.id));
    if (!localMatch) return remoteItem;

    if (isPendingId(localMatch.id)) {
      return localMatch;
    }
    const localTs = getItemTimestampMs(localMatch);
    const remoteTs = getItemTimestampMs(remoteItem);
    if (localTs > 0 && localTs > remoteTs) {
      return localMatch;
    }
    return remoteItem;
  });

  for (const localItem of localItems || []) {
    if (isBlocked(localItem)) continue;
    if (seenRemoteKeys.has(localItem.id) || seenRemoteKeys.has(toPgUuid(localItem.id))) {
      continue;
    }
    const createdMs = parseTimestampMs(localItem.createdAt) || parseTimestampMs(localItem.updatedAt);
    const isRecent = createdMs > 0 && nowMs - createdMs < recentWindowMs;
    if (isPendingId(localItem.id) || isRecent) {
      seenRemoteKeys.add(localItem.id);
      seenRemoteKeys.add(toPgUuid(localItem.id));
      merged.push(localItem);
    }
  }

  return merged;
}

export function mergeSimulationDataOnHydrate(
  current: HanlyDatabase,
  nextDb: HanlyDatabase,
  userId = ''
): HanlyDatabase {
  const cleared = isSimulationCleared(userId);
  const mergedTutorShares = mergePreservingSimulationCollection(
    nextDb.tutorShares || current.tutorShares || [],
    current.tutorShares,
    cleared
  );

  return {
    ...nextDb,
    lessonPlans: mergePreservingSimulationCollection(
      nextDb.lessonPlans,
      current.lessonPlans,
      cleared,
      'lessonPlan',
      userId
    ),
    materials: mergePreservingSimulationCollection(
      nextDb.materials,
      current.materials,
      cleared,
      'material',
      userId
    ),
    questionBank: mergePreservingSimulationCollection(
      nextDb.questionBank,
      current.questionBank,
      cleared,
      'questionBank',
      userId
    ),
    quizzes: mergePreservingSimulationCollection(
      nextDb.quizzes,
      current.quizzes,
      cleared,
      'quiz',
      userId
    ),
    tutorSessions: mergePreservingSimulationCollection(
      nextDb.tutorSessions,
      current.tutorSessions,
      cleared,
      'tutorSession',
      userId
    ),
    tutorMessages: mergePreservingSimulationCollection(
      nextDb.tutorMessages,
      current.tutorMessages,
      cleared,
      'tutorMessage',
      userId
    ),
    tutorShares: (cleared
      ? mergedTutorShares.filter((s) => !s.id.startsWith(SIM_PREFIX))
      : mergedTutorShares
    ).filter((s) => !isLegacyMarketSimItem(s)),
    speakingRecords: mergePreservingSimulationCollection(
      nextDb.speakingRecords,
      current.speakingRecords,
      cleared
    ),
    flashcards: mergePreservingSimulationCollection(
      nextDb.flashcards,
      current.flashcards,
      cleared,
      'flashcard',
      userId
    ),
    aiRuns: mergePreservingSimulationCollection(nextDb.aiRuns, current.aiRuns, cleared),
  };
}
