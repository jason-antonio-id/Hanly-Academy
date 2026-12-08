import { useSyncExternalStore } from 'react';
import { isSupabaseConfigured, supabase } from '../supabase/client';
import { isAppOnline } from './connectivity';

export type SyncConnectionState = 'connected' | 'syncing' | 'reconnecting' | 'local';

type SyncBridgeHooks = {
  flushOutbox: () => Promise<void>;
  pullDelta: (fullPull?: boolean) => Promise<void>;
  enqueueDiff: (prev: unknown, next: unknown) => void;
};

let status: SyncConnectionState =
  typeof navigator !== 'undefined' && navigator.onLine === false
    ? 'reconnecting'
    : isSupabaseConfigured
    ? 'connected'
    : 'local';

let applyingRemote = false;
const listeners = new Set<() => void>();
let bridgeHooks: SyncBridgeHooks | null = null;

export function setSyncStatus(next: SyncConnectionState): void {
  if (status === next) return;
  status = next;
  listeners.forEach((l) => l());
}

export function getSyncStatus(): SyncConnectionState {
  if (!isSupabaseConfigured) return 'local';
  if (!isAppOnline()) return 'reconnecting';
  return status;
}

export function useSyncStatus(): SyncConnectionState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => getSyncStatus(),
    () => (isSupabaseConfigured ? 'connected' : 'local')
  );
}

export function isApplyingRemoteSync(): boolean {
  return applyingRemote;
}

export function withApplyingRemoteSync<T>(fn: () => T): T {
  applyingRemote = true;
  try {
    return fn();
  } finally {
    applyingRemote = false;
  }
}

export function registerSyncBridgeHooks(hooks: SyncBridgeHooks): void {
  bridgeHooks = hooks;
}

export function notifyPersistenceMutation(prev: unknown, next: unknown): void {
  if (applyingRemote || !bridgeHooks) return;
  bridgeHooks.enqueueDiff(prev, next);
}

export async function flushSyncOutbox(): Promise<void> {
  if (bridgeHooks) {
    await bridgeHooks.flushOutbox();
  }
}

export async function pullSyncDelta(fullPull = false): Promise<void> {
  if (bridgeHooks) {
    await bridgeHooks.pullDelta(fullPull);
  }
}

export async function checkRealtimeHealth(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const channels = supabase.getChannels();
    return channels.some((ch) => ch.state === 'joined') || isAppOnline();
  } catch {
    return false;
  }
}
