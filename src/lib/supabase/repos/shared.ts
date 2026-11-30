import { useSyncExternalStore } from 'react';
import { isSupabaseConfigured } from '../client';
import type { HanlyDatabase } from '../../../store/types';
import { isAppOnline } from '../../sync/connectivity';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/**
 * Deterministically converts any legacy or synthetic ID string into a valid RFC-4122 UUID
 * when it is not already formatted as a UUID.
 */
export function toPgUuid(rawId: string): string {
  if (UUID_RE.test(rawId)) return rawId.toLowerCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x243f6a88;
  let h4 = 0xb7e15162;
  for (let i = 0; i < rawId.length; i++) {
    const c = rawId.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (c + 7), 0x27d4eb2f) >>> 0;
  }
  const p1 = h1.toString(16).padStart(8, '0');
  const p2 = h2.toString(16).padStart(8, '0').slice(0, 4);
  const p3 = '4' + h2.toString(16).padStart(8, '0').slice(5, 8);
  const p4 = ((parseInt(h3.toString(16).padStart(8, '0').slice(0, 2), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, '0') + h3.toString(16).padStart(8, '0').slice(2, 4);
  const p5 = h3.toString(16).padStart(8, '0').slice(4, 8) + h4.toString(16).padStart(8, '0');
  return `${p1}-${p2}-${p3}-${p4}-${p5}`;
}

export function normalizeUuidArray(ids: string[] | undefined): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids.filter(Boolean).map((id) => toPgUuid(id))));
}

export function isOnlineNow(): boolean {
  if (!isSupabaseConfigured) return false;
  if (!isAppOnline()) return false;
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

// Initial hydration loading indicator for skeleton states
let initialLoading = false;
const loadingListeners = new Set<() => void>();

export function setInitialSyncLoading(next: boolean): void {
  if (initialLoading === next) return;
  initialLoading = next;
  loadingListeners.forEach((l) => l());
}

export function getInitialSyncLoading(): boolean {
  return initialLoading;
}

export function useInitialSyncLoading(): boolean {
  return useSyncExternalStore(
    (cb) => {
      loadingListeners.add(cb);
      return () => loadingListeners.delete(cb);
    },
    () => initialLoading,
    () => false
  );
}

// Per-user IndexedDB state cache (separate from localStorage mirror, strictly scoped per userId)
const CACHE_DB_NAME = 'hanly_user_cache_v1';
const CACHE_STORE_NAME = 'snapshots';

export interface CachedUserSnapshot {
  userId: string;
  db: HanlyDatabase;
  updatedAtByKey: Record<string, string>;
  cachedAt: number;
}

let cacheDbPromise: Promise<IDBDatabase> | null = null;

function openCacheDb(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.reject(new Error('IndexedDB tidak tersedia.'));
  }
  if (cacheDbPromise) return cacheDbPromise;
  cacheDbPromise = new Promise((resolve, reject) => {
    const req = window.indexedDB.open(CACHE_DB_NAME, 1);
    req.onerror = () => {
      cacheDbPromise = null;
      reject(req.error);
    };
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = (ev) => {
      const idb = (ev.target as IDBOpenDBRequest).result;
      if (!idb.objectStoreNames.contains(CACHE_STORE_NAME)) {
        idb.createObjectStore(CACHE_STORE_NAME, { keyPath: 'userId' });
      }
    };
  });
  return cacheDbPromise;
}

export async function readPerUserCache(userId: string): Promise<CachedUserSnapshot | null> {
  try {
    const idb = await openCacheDb();
    return await new Promise<CachedUserSnapshot | null>((resolve) => {
      const tx = idb.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).get(userId);
      req.onsuccess = () => resolve((req.result as CachedUserSnapshot | undefined) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function writePerUserCache(snapshot: CachedUserSnapshot): Promise<void> {
  try {
    const idb = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(CACHE_STORE_NAME, 'readwrite');
      const req = tx.objectStore(CACHE_STORE_NAME).put(snapshot);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export async function clearPerUserCache(userId?: string): Promise<void> {
  try {
    const idb = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = idb.transaction(CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CACHE_STORE_NAME);
      const req = userId ? store.delete(userId) : store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {}
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}
