import React from 'react';

const RELOAD_GUARD_KEY = 'hanly.chunkReloadAt';
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { name?: string; message?: string };
  const msg = String(err.message || error || '').toLowerCase();
  return (
    err.name === 'ChunkLoadError' ||
    msg.includes('dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('failed to fetch module') ||
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk')
  );
}

export function triggerChunkReloadOnce(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const raw = window.sessionStorage?.getItem(RELOAD_GUARD_KEY);
    const last = raw ? Number(raw) : 0;
    if (last && Date.now() - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage?.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Ignore storage access restrictions
  }
  window.location.reload();
  return true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries = 2
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err) || attempt === retries) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }

    if (isDynamicImportError(lastError) && triggerChunkReloadOnce()) {
      return new Promise<{ default: T }>(() => {});
    }

    throw lastError;
  });
}
