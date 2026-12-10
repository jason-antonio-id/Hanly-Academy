import { useEffect, useMemo, useState } from 'react';
import type {
  LiveLeaderboardRow,
  LivePresenceEntry,
  LiveSessionEntity,
  MediaMetadata,
} from '../wave2Types';
import { getLiveRepo, getMediaRepo, resolveBackendMode } from './index';
import { localLiveRepo } from './localLiveRepo';

export function useLiveSession(sessionId?: string | null) {
  const repo = useMemo(
    () => (sessionId && sessionId.startsWith('live_') ? localLiveRepo : getLiveRepo()),
    [sessionId]
  );
  const [session, setSession] = useState<LiveSessionEntity | null>(null);
  const [leaderboard, setLeaderboard] = useState<LiveLeaderboardRow[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(sessionId));

  useEffect(() => {
    if (!sessionId) {
      setSession(null);
      setLeaderboard([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = repo.subscribeLeaderboard(sessionId, (rows, sess) => {
      setSession(sess);
      setLeaderboard(rows);
      setLoading(false);
    });
    return unsub;
  }, [repo, sessionId]);

  return {
    repo,
    backendMode: resolveBackendMode(),
    session,
    leaderboard,
    loading,
  };
}

export function usePresence(
  sessionId?: string | null,
  participant?: { participantId: string; displayName: string; role: 'guru' | 'siswa' } | null
) {
  const repo = useMemo(
    () => (sessionId && sessionId.startsWith('live_') ? localLiveRepo : getLiveRepo()),
    [sessionId]
  );
  const [entries, setEntries] = useState<LivePresenceEntry[]>([]);

  useEffect(() => {
    if (!sessionId) {
      setEntries([]);
      return;
    }
    const unsub = repo.subscribePresence(sessionId, setEntries);
    return unsub;
  }, [repo, sessionId]);

  useEffect(() => {
    if (!sessionId || !participant?.participantId) return;
    const sendBeat = () => {
      repo.updatePresence({
        sessionId,
        participantId: participant.participantId,
        displayName: participant.displayName,
        role: participant.role,
        status: 'active',
      }).catch(() => {});
    };
    sendBeat();
    const timer = window.setInterval(sendBeat, 15_000);
    return () => window.clearInterval(timer);
  }, [repo, sessionId, participant?.participantId, participant?.displayName, participant?.role]);

  return entries;
}

export function useMedia() {
  const repo = useMemo(() => getMediaRepo(), []);
  return useMemo(
    () => ({
      put: (key: string, blob: Blob, metadata: MediaMetadata) => repo.put(key, blob, metadata),
      get: (key: string) => repo.get(key),
      getUrl: (key: string) => repo.getUrl(key),
      remove: (key: string) => repo.remove(key),
      purgeExpired: (nowMs?: number) => repo.purgeExpired(nowMs),
    }),
    [repo]
  );
}
