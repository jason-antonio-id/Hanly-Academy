import { useSyncExternalStore } from 'react';

const OFFLINE_DB_NAME = 'hanly_offline_v1';
const OFFLINE_DB_VERSION = 1;

export const STORE_OUTBOX = 'outbox';
export const STORE_AI_QUEUE = 'ai_queue';
export const STORE_MATERIALS_CACHE = 'materials_cache';

const OUTBOX_FALLBACK_KEY = 'hanly.sync.outbox.v1';

export interface OutboxMutationItem {
  seq?: number;
  opKey: string;
  collection: string;
  id: string;
  data: Record<string, unknown>;
  deleted?: boolean;
  baseUpdatedAt?: string;
  enqueuedAt: number;
  eventHint?:
    | 'class_cancelled'
    | 'class_restored'
    | 'class_weekday_cancelled'
    | 'class_occurrence_cancelled'
    | 'agenda_cancelled'
    | 'agenda_occurrence_cancelled'
    | 'agenda_weekday_cancelled'
    | 'attempt_released';
  eventMeta?: { cancelledDate?: string; cancelledWeekday?: number };
}

export interface OfflineSyncStats {
  pendingOutboxCount: number;
  pendingAiCount: number;
  cachedMaterialsCount: number;
  retryAttempt: number;
  nextRetryAt: number | null;
  lastConflictMessage: string | null;
  lastConflictAt: number | null;
}

let offlineDbPromise: Promise<IDBDatabase> | null = null;
let memoryOutbox: OutboxMutationItem[] = [];
let seqCounter = Date.now();

let statsState: OfflineSyncStats = {
  pendingOutboxCount: 0,
  pendingAiCount: 0,
  cachedMaterialsCount: 0,
  retryAttempt: 0,
  nextRetryAt: null,
  lastConflictMessage: null,
  lastConflictAt: null,
};

const statsListeners = new Set<() => void>();

function emitStats(patch: Partial<OfflineSyncStats>): void {
  statsState = { ...statsState, ...patch };
  statsListeners.forEach((l) => l());
}

export function getOfflineSyncStats(): OfflineSyncStats {
  return statsState;
}

export function useOfflineSyncStats(): OfflineSyncStats {
  return useSyncExternalStore(
    (cb) => {
      statsListeners.add(cb);
      return () => statsListeners.delete(cb);
    },
    () => statsState,
    () => statsState
  );
}

export function updateOfflineQueueCounts(patch: {
  pendingAiCount?: number;
  cachedMaterialsCount?: number;
}): void {
  emitStats(patch);
}

export function setOutboxRetryState(retryAttempt: number, nextRetryAt: number | null): void {
  emitStats({ retryAttempt, nextRetryAt });
}

export function recordConflictNotice(message: string): void {
  emitStats({
    lastConflictMessage: message,
    lastConflictAt: Date.now(),
  });
}

export function clearConflictNotice(): void {
  emitStats({
    lastConflictMessage: null,
    lastConflictAt: null,
  });
}

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

export function openOfflineDb(): Promise<IDBDatabase> {
  if (!hasIndexedDb()) {
    return Promise.reject(new Error('IndexedDB tidak tersedia.'));
  }
  if (offlineDbPromise) return offlineDbPromise;
  offlineDbPromise = new Promise((resolve, reject) => {
    const req = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    req.onerror = () => {
      offlineDbPromise = null;
      reject(req.error);
    };
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = (ev) => {
      const db = (ev.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'seq', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(STORE_AI_QUEUE)) {
        db.createObjectStore(STORE_AI_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_MATERIALS_CACHE)) {
        db.createObjectStore(STORE_MATERIALS_CACHE, { keyPath: 'id' });
      }
    };
  });
  return offlineDbPromise;
}

function readLocalFallback(): OutboxMutationItem[] {
  if (typeof localStorage === 'undefined') return memoryOutbox;
  try {
    const raw = localStorage.getItem(OUTBOX_FALLBACK_KEY);
    if (!raw) return memoryOutbox;
    const parsed = JSON.parse(raw) as OutboxMutationItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return memoryOutbox;
  }
}

function writeLocalFallback(items: OutboxMutationItem[]): void {
  memoryOutbox = items;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(OUTBOX_FALLBACK_KEY, JSON.stringify(items));
    } catch {}
  }
  emitStats({ pendingOutboxCount: items.length });
}

export function readOutboxMirrorSync(): OutboxMutationItem[] {
  return readLocalFallback();
}

export async function readOrderedOutbox(): Promise<OutboxMutationItem[]> {
  if (!hasIndexedDb()) {
    const items = readLocalFallback();
    emitStats({ pendingOutboxCount: items.length });
    return items;
  }
  try {
    const db = await openOfflineDb();
    const items = await new Promise<OutboxMutationItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const req = tx.objectStore(STORE_OUTBOX).getAll();
      req.onsuccess = () => resolve((req.result as OutboxMutationItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    items.sort((a, b) => (a.seq || 0) - (b.seq || 0));
    if (items.length > 0) {
      writeLocalFallback(items);
      return items;
    }
    const mirror = readLocalFallback();
    emitStats({ pendingOutboxCount: mirror.length });
    return mirror;
  } catch {
    return readLocalFallback();
  }
}

export async function enqueueOutboxOrdered(
  incoming: Array<Omit<OutboxMutationItem, 'seq' | 'opKey' | 'enqueuedAt'>>
): Promise<OutboxMutationItem[]> {
  if (incoming.length === 0) return readLocalFallback();
  const now = Date.now();
  const current = await readOrderedOutbox();
  const nextList = [...current];

  for (const item of incoming) {
    const opKey = `${item.collection}:${item.id}`;
    const existingIdx = nextList.findIndex((x) => x.opKey === opKey);
    const entry: OutboxMutationItem = {
      ...item,
      opKey,
      seq: ++seqCounter,
      enqueuedAt: now,
    };
    if (existingIdx >= 0) {
      // Keep original baseUpdatedAt if present, move updated payload to the tail to preserve causal order
      const prevBase = nextList[existingIdx].baseUpdatedAt;
      if (entry.baseUpdatedAt === undefined && prevBase !== undefined) {
        entry.baseUpdatedAt = prevBase;
      }
      nextList.splice(existingIdx, 1);
    }
    nextList.push(entry);
  }

  writeLocalFallback(nextList);

  if (hasIndexedDb()) {
    try {
      const db = await openOfflineDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_OUTBOX, 'readwrite');
        const store = tx.objectStore(STORE_OUTBOX);
        store.clear();
        for (const item of nextList) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }

  return nextList;
}

export async function removeDispatchedOutboxItems(dispatchedSeqs: number[]): Promise<OutboxMutationItem[]> {
  if (dispatchedSeqs.length === 0) return readLocalFallback();
  const seqSet = new Set(dispatchedSeqs);
  const current = await readOrderedOutbox();
  const remaining = current.filter((item) => item.seq === undefined || !seqSet.has(item.seq));
  writeLocalFallback(remaining);
  if (remaining.length === 0) {
    emitStats({ pendingOutboxCount: 0, retryAttempt: 0, nextRetryAt: null });
  }
  if (!hasIndexedDb()) return remaining;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      const store = tx.objectStore(STORE_OUTBOX);
      for (const seq of dispatchedSeqs) {
        store.delete(seq);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
  return remaining;
}

export async function clearOutboxStore(): Promise<void> {
  writeLocalFallback([]);
  emitStats({ pendingOutboxCount: 0, retryAttempt: 0, nextRetryAt: null });
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      const req = tx.objectStore(STORE_OUTBOX).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export function hydrateOutboxStatsSync(): void {
  const mirror = readLocalFallback();
  emitStats({ pendingOutboxCount: mirror.length });
  if (hasIndexedDb()) {
    void readOrderedOutbox();
  }
}
