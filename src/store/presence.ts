import { useEffect, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase/client';
import { PresenceState } from './types';

const presenceMap = new Map<string, PresenceState>();
const presenceListeners = new Set<() => void>();
let chatBroadcastChannel: RealtimeChannel | null = null;
let subscribedUserId: string | null = null;

function notifyPresence() {
  presenceListeners.forEach((l) => l());
}

function upsertPresence(state: PresenceState) {
  presenceMap.set(state.userId, state);
  notifyPresence();
}

function ensureChatBroadcastChannel(userId: string, role: 'siswa' | 'guru'): RealtimeChannel | null {
  if (!supabase) return null;
  if (chatBroadcastChannel && subscribedUserId === userId) {
    return chatBroadcastChannel;
  }
  if (chatBroadcastChannel) {
    void supabase.removeChannel(chatBroadcastChannel);
    chatBroadcastChannel = null;
  }
  subscribedUserId = userId;
  const ch = supabase.channel('hanly_chat_presence', {
    config: { presence: { key: userId } },
  });

  ch.on('presence', { event: 'sync' }, () => {
    const state = ch.presenceState<{ role: 'siswa' | 'guru'; lastSeenAt: number }>();
    const now = Date.now();
    for (const [uid, metas] of Object.entries(state)) {
      const latest = metas[metas.length - 1];
      if (!latest) continue;
      const existing = presenceMap.get(uid);
      upsertPresence({
        userId: uid,
        role: latest.role || existing?.role || 'siswa',
        lastSeenAt: latest.lastSeenAt || now,
        typingInThreadId: existing?.typingInThreadId,
        typingAt: existing?.typingAt,
      });
    }
  });

  ch.on('broadcast', { event: 'typing' }, ({ payload }) => {
    const p = payload as PresenceState | undefined;
    if (!p?.userId) return;
    upsertPresence({
      ...p,
      lastSeenAt: Date.now(),
    });
  });

  ch.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      void ch.track({ role, lastSeenAt: Date.now() });
    }
  });

  chatBroadcastChannel = ch;
  return ch;
}

export function sendPresenceHeartbeat(userId: string, role: 'siswa' | 'guru') {
  const state: PresenceState = {
    ...(presenceMap.get(userId) || { userId, role, lastSeenAt: Date.now() }),
    userId,
    role,
    lastSeenAt: Date.now(),
  };
  upsertPresence(state);
  const ch = ensureChatBroadcastChannel(userId, role);
  if (ch) {
    void ch.track({ role, lastSeenAt: state.lastSeenAt });
  }
}

export function sendTypingIndicator(
  userId: string,
  role: 'siswa' | 'guru',
  typingInThreadId?: string
) {
  const now = Date.now();
  const state: PresenceState = {
    userId,
    role,
    lastSeenAt: now,
    typingInThreadId,
    typingAt: typingInThreadId ? now : undefined,
  };
  upsertPresence(state);
  const ch = ensureChatBroadcastChannel(userId, role);
  if (ch) {
    void ch.send({ type: 'broadcast', event: 'typing', payload: state });
  }
}

export function isUserOnline(userId: string, ttlMs = 45_000): boolean {
  const st = presenceMap.get(userId);
  if (!st) return false;
  return Date.now() - st.lastSeenAt <= ttlMs;
}

export function isRoleOnline(role: 'siswa' | 'guru', ttlMs = 45_000): boolean {
  const now = Date.now();
  for (const st of presenceMap.values()) {
    if (st.role === role && now - st.lastSeenAt <= ttlMs) return true;
  }
  return false;
}

export function getPresenceForUser(userId: string): PresenceState | undefined {
  return presenceMap.get(userId);
}

export function usePresenceMap(): Map<string, PresenceState> {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    presenceListeners.add(fn);
    const interval = setInterval(fn, 10_000);
    return () => {
      presenceListeners.delete(fn);
      clearInterval(interval);
    };
  }, []);
  return presenceMap;
}

export function usePresenceHeartbeat(userId?: string, role?: 'siswa' | 'guru') {
  useEffect(() => {
    if (!userId || !role) return;
    sendPresenceHeartbeat(userId, role);
    const id = setInterval(() => {
      sendPresenceHeartbeat(userId, role);
    }, 20_000);
    return () => clearInterval(id);
  }, [userId, role]);
}
