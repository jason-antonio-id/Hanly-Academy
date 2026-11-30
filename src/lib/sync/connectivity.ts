import { useSyncExternalStore } from 'react';
import { isSupabaseConfigured } from '../supabase/client';

export type ConnectivityStatus = 'online' | 'offline' | 'reconnecting';

const HEARTBEAT_INTERVAL_MS = 25_000;
const HEALTH_TIMEOUT_MS = 4_000;

let status: ConnectivityStatus =
  typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
let started = false;
let heartbeatTimer: number | null = null;
let probeInFlight: Promise<boolean> | null = null;

const listeners = new Set<() => void>();
const reconnectHooks = new Set<() => void>();

function setStatus(next: ConnectivityStatus): void {
  if (status === next) return;
  const prev = status;
  status = next;
  listeners.forEach((l) => l());
  if (prev !== 'online' && next === 'online') {
    reconnectHooks.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  }
}

export function getConnectivityStatus(): ConnectivityStatus {
  return status;
}

export function isAppOnline(): boolean {
  return status === 'online';
}

export function onConnectivityRestored(fn: () => void): () => void {
  reconnectHooks.add(fn);
  return () => reconnectHooks.delete(fn);
}

export function useConnectivity(): ConnectivityStatus {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => status,
    () => 'online' as ConnectivityStatus
  );
}

export async function checkConnectivityNow(): Promise<boolean> {
  if (probeInFlight) return probeInFlight;

  probeInFlight = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus('offline');
      return false;
    }

    if (!isSupabaseConfigured) {
      setStatus('online');
      return true;
    }

    const controller = new AbortController();
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS)
        : null;

    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) {
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          setStatus('online');
          return true;
        }
        setStatus('offline');
        return false;
      }
      setStatus('online');
      return true;
    } catch {
      setStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online');
      return typeof navigator === 'undefined' ? true : navigator.onLine;
    } finally {
      if (timer !== null && typeof window !== 'undefined') {
        window.clearTimeout(timer);
      }
      probeInFlight = null;
    }
  })();

  return probeInFlight;
}

export function startConnectivityMonitor(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (started) return () => {};
  started = true;

  const handleOnline = () => {
    setStatus('reconnecting');
    void checkConnectivityNow();
  };
  const handleOffline = () => {
    setStatus('offline');
  };
  const handleFocus = () => {
    void checkConnectivityNow();
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('focus', handleFocus);

  void checkConnectivityNow();
  heartbeatTimer = window.setInterval(() => {
    void checkConnectivityNow();
  }, HEARTBEAT_INTERVAL_MS);

  return () => {
    started = false;
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('focus', handleFocus);
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };
}

export function __setConnectivityForTest(next: ConnectivityStatus): void {
  setStatus(next);
}
