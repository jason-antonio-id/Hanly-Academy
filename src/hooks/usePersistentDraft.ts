import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

const DRAFT_PREFIX = 'hanly.draft.';
const LAST_TUTOR_SESSION_PREFIX = 'hanly.lastTutorSession.';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_BYTES = 200 * 1024;
const DEBOUNCE_MS = 400;

export interface UsePersistentDraftOptions {
  userId?: string;
  ttlMs?: number;
  maxBytes?: number;
  enabled?: boolean;
}

export interface PersistentDraftMeta {
  restored: boolean;
  clearDraft: (options?: { keepValue?: boolean }) => void;
}

interface StoredDraftEnvelope<T> {
  savedAt: number;
  data: T;
}

function getUtf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return value.length * 2;
}

export function buildPersistentDraftStorageKey(key: string, userId?: string): string {
  const safeUser = (userId || 'anon').trim() || 'anon';
  return `${DRAFT_PREFIX}${safeUser}.${key}`;
}

export function readLastTutorSessionId(ownerId: string): string | null {
  if (!ownerId || typeof localStorage === 'undefined') return null;
  try {
    const val = localStorage.getItem(`${LAST_TUTOR_SESSION_PREFIX}${ownerId}`);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function writeLastTutorSessionId(ownerId: string, sessionId: string | null): void {
  if (!ownerId || typeof localStorage === 'undefined') return;
  try {
    const key = `${LAST_TUTOR_SESSION_PREFIX}${ownerId}`;
    if (sessionId && sessionId.trim()) {
      localStorage.setItem(key, sessionId.trim());
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota/security errors
  }
}

function readDraftFromStorage<T>(
  storageKey: string,
  ttlMs: number
): { found: true; data: T } | { found: false } {
  if (typeof localStorage === 'undefined') return { found: false };
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { found: false };
    const parsed = JSON.parse(raw) as Partial<StoredDraftEnvelope<T>>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.savedAt !== 'number' ||
      !('data' in parsed)
    ) {
      localStorage.removeItem(storageKey);
      return { found: false };
    }
    if (Date.now() - parsed.savedAt > ttlMs) {
      localStorage.removeItem(storageKey);
      return { found: false };
    }
    return { found: true, data: parsed.data as T };
  } catch {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
    return { found: false };
  }
}

function writeDraftToStorage<T>(storageKey: string, data: T, maxBytes: number): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const envelope: StoredDraftEnvelope<T> = {
      savedAt: Date.now(),
      data,
    };
    const serialized = JSON.stringify(envelope);
    if (getUtf8ByteLength(serialized) > maxBytes) {
      return;
    }
    localStorage.setItem(storageKey, serialized);
  } catch {
    // ignore QuotaExceededError / SecurityError
  }
}

function removeDraftFromStorage(storageKey: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // ignore
  }
}

export function clearAllPersistentDrafts(userId?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const targetDraftPrefix = userId ? `${DRAFT_PREFIX}${userId}.` : DRAFT_PREFIX;
    const targetLastSessionKey = userId ? `${LAST_TUTOR_SESSION_PREFIX}${userId}` : null;
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith(targetDraftPrefix)) {
        keysToDelete.push(k);
      } else if (targetLastSessionKey ? k === targetLastSessionKey : k.startsWith(LAST_TUTOR_SESSION_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

export function usePersistentDraft<T>(
  key: string,
  initialValue: T,
  options?: UsePersistentDraftOptions
): [T, (next: SetStateAction<T>) => void, PersistentDraftMeta] {
  const userId = options?.userId;
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;
  const enabled = options?.enabled ?? true;
  const storageKey = buildPersistentDraftStorageKey(key, userId);

  const initialValueRef = useRef<T>(initialValue);
  initialValueRef.current = initialValue;

  const [initialRead] = useState<{ value: T; restored: boolean }>(() => {
    if (!enabled) return { value: initialValue, restored: false };
    const found = readDraftFromStorage<T>(storageKey, ttlMs);
    if (found.found) {
      return { value: found.data, restored: true };
    }
    return { value: initialValue, restored: false };
  });

  const [value, setValueState] = useState<T>(initialRead.value);
  const [restored, setRestored] = useState<boolean>(initialRead.restored);

  const valueRef = useRef<T>(value);
  valueRef.current = value;

  const prevStorageKeyRef = useRef<string>(storageKey);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef<boolean>(false);
  const clearedRef = useRef<boolean>(false);

  const flushPendingWrite = useCallback(
    (targetKey: string, dataToSave: T) => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (!enabled || !dirtyRef.current || clearedRef.current) return;
      writeDraftToStorage(targetKey, dataToSave, maxBytes);
      dirtyRef.current = false;
    },
    [enabled, maxBytes]
  );

  // Re-hydrate cleanly when storageKey or enabled toggles
  useEffect(() => {
    if (prevStorageKeyRef.current !== storageKey) {
      flushPendingWrite(prevStorageKeyRef.current, valueRef.current);
      prevStorageKeyRef.current = storageKey;
      dirtyRef.current = false;
      clearedRef.current = false;

      if (enabled) {
        const found = readDraftFromStorage<T>(storageKey, ttlMs);
        if (found.found) {
          valueRef.current = found.data;
          setValueState(found.data);
          setRestored(true);
          return;
        }
      }
      valueRef.current = initialValueRef.current;
      setValueState(initialValueRef.current);
      setRestored(false);
    }
  }, [storageKey, ttlMs, enabled, flushPendingWrite]);

  // Flush dirty draft synchronously on unmount
  useEffect(() => {
    const activeKey = storageKey;
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (enabled && dirtyRef.current && !clearedRef.current) {
        writeDraftToStorage(activeKey, valueRef.current, maxBytes);
        dirtyRef.current = false;
      }
    };
  }, [storageKey, enabled, maxBytes]);

  const setValue = useCallback(
    (next: SetStateAction<T>) => {
      setValueState((prev) => {
        const resolved = typeof next === 'function' ? (next as (prevState: T) => T)(prev) : next;
        valueRef.current = resolved;
        if (enabled) {
          dirtyRef.current = true;
          clearedRef.current = false;
          if (debounceTimerRef.current !== null) {
            clearTimeout(debounceTimerRef.current);
          }
          debounceTimerRef.current = setTimeout(() => {
            debounceTimerRef.current = null;
            if (dirtyRef.current && !clearedRef.current) {
              writeDraftToStorage(storageKey, valueRef.current, maxBytes);
              dirtyRef.current = false;
            }
          }, DEBOUNCE_MS);
        }
        return resolved;
      });
    },
    [enabled, storageKey, maxBytes]
  );

  const clearDraft = useCallback(
    (clearOpts?: { keepValue?: boolean }) => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      dirtyRef.current = false;
      clearedRef.current = true;
      removeDraftFromStorage(storageKey);
      setRestored(false);
      if (!clearOpts?.keepValue) {
        valueRef.current = initialValueRef.current;
        setValueState(initialValueRef.current);
      }
    },
    [storageKey]
  );

  return [value, setValue, { restored, clearDraft }];
}
