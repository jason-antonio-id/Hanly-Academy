import { nowDateTimeStr } from '../../lib/date';
import { createUniqueId } from '../../lib/id';
import { deleteBlob, getBlob, putBlob } from '../../utils/idb';
import { getDbSnapshot } from '../persistence';
import type {
  LivePollChoice,
  LivePollEntity,
  LivePresenceEntry,
  LiveResponseEntity,
  LiveSessionEntity,
  MediaMetadata,
} from '../wave2Types';
import type {
  CreateLiveSessionInput,
  JoinLiveSessionInput,
  LiveRepo,
  MediaRepo,
  SubmitLiveResponseInput,
} from './types';
import {
  assignTeamForParticipant,
  buildLeaderboardRows,
  calculateLiveQuestionPoints,
  generateJoinCode,
  sanitizeParticipantName,
} from './utils';

const LIVE_STORAGE_KEY = 'hanly.live.sessions.v1';
const PRESENCE_STORAGE_KEY = 'hanly.live.presence.v1';
const MEDIA_META_STORAGE_KEY = 'hanly.media.meta.v1';
const STALE_PRESENCE_MS = 45_000;

const liveListeners = new Set<() => void>();
const presenceListeners = new Set<() => void>();

let lastRawSessions: string | null = null;

function readSessionsMap(): Record<string, LiveSessionEntity> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LIVE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LiveSessionEntity>;
  } catch {
    return {};
  }
}

function writeSessionsMap(map: Record<string, LiveSessionEntity>): void {
  if (typeof localStorage !== 'undefined') {
    try {
      const serialized = JSON.stringify(map);
      lastRawSessions = serialized;
      localStorage.setItem(LIVE_STORAGE_KEY, serialized);
    } catch {}
  }
  liveListeners.forEach((cb) => cb());
}

function readPresenceMap(): Record<string, LivePresenceEntry[]> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PRESENCE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LivePresenceEntry[]>) : {};
  } catch {
    return {};
  }
}

function writePresenceMap(map: Record<string, LivePresenceEntry[]>): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(PRESENCE_STORAGE_KEY, JSON.stringify(map));
    } catch {}
  }
  presenceListeners.forEach((cb) => cb());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === LIVE_STORAGE_KEY && e.newValue !== lastRawSessions) {
      lastRawSessions = e.newValue;
      liveListeners.forEach((cb) => cb());
    }
    if (e.key === PRESENCE_STORAGE_KEY) {
      presenceListeners.forEach((cb) => cb());
    }
  });
}

export const localLiveRepo: LiveRepo = {
  getServerNowMs(): number {
    return Date.now();
  },

  async createSession(input: CreateLiveSessionInput): Promise<LiveSessionEntity> {
    const map = readSessionsMap();
    const existingCodes = new Set(Object.values(map).map((s) => s.code));
    const code = generateJoinCode(existingCodes, 6);
    const id = createUniqueId('live');
    const nowMs = Date.now();

    const session: LiveSessionEntity = {
      id,
      code,
      quizId: input.quizId,
      quizTitle: input.quizTitle,
      questionsSnapshot: input.questionsSnapshot,
      classId: input.classId,
      teacherId: input.teacherId,
      mode: input.mode,
      teamCount: Math.max(2, Math.min(6, input.teamCount || 2)),
      timePerQuestionSec: Math.max(0, Math.min(90, input.timePerQuestionSec)),
      speedBonus: input.speedBonus,
      leaderboardMode: input.leaderboardMode,
      lateJoin: input.lateJoin,
      allowGuests: Boolean(input.allowGuests),
      status: 'lobby',
      currentQuestionIndex: 0,
      paused: false,
      totalPausedMs: 0,
      extendedSeconds: 0,
      showAnswerReveal: false,
      soundEnabledByDefault: false,
      participants: {},
      responses: {},
      polls: [],
      savedToGradebook: false,
      createdAt: nowDateTimeStr(),
      updatedAtMs: nowMs,
    };

    map[id] = session;
    writeSessionsMap(map);
    return session;
  },

  async getSession(sessionId: string): Promise<LiveSessionEntity | null> {
    const map = readSessionsMap();
    return map[sessionId] || null;
  },

  async listSessions(): Promise<LiveSessionEntity[]> {
    const map = readSessionsMap();
    return Object.values(map).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  },

  async findSessionByCode(code: string): Promise<LiveSessionEntity | null> {
    const clean = code.trim().toUpperCase();
    const map = readSessionsMap();
    return (
      Object.values(map).find((s) => s.code.toUpperCase() === clean && s.status !== 'ended') ||
      Object.values(map).find((s) => s.code.toUpperCase() === clean) ||
      null
    );
  },

  async updateSession(sessionId, patch): Promise<LiveSessionEntity | null> {
    const map = readSessionsMap();
    const existing = map[sessionId];
    if (!existing) return null;
    const nowMs = Date.now();
    const { extendSec, ...restPatch } = patch;
    const updated: LiveSessionEntity = {
      ...existing,
      ...restPatch,
      updatedAtMs: nowMs,
    };
    if (typeof extendSec === 'number' && extendSec !== 0) {
      updated.extendedSeconds = Math.max(0, (existing.extendedSeconds || 0) + extendSec);
    }
    if (patch.paused === true && !existing.paused) {
      updated.paused = true;
      updated.pauseStartedAtMs = nowMs;
    } else if (patch.paused === false && existing.paused) {
      updated.paused = false;
      const pauseDelta = existing.pauseStartedAtMs ? Math.max(0, nowMs - existing.pauseStartedAtMs) : 0;
      updated.totalPausedMs = (existing.totalPausedMs || 0) + pauseDelta;
      updated.pauseStartedAtMs = undefined;
    }
    if (
      (patch.status === 'running' && existing.status !== 'running') ||
      (typeof patch.currentQuestionIndex === 'number' &&
        patch.currentQuestionIndex !== existing.currentQuestionIndex)
    ) {
      updated.paused = false;
      updated.pauseStartedAtMs = undefined;
      updated.totalPausedMs = 0;
      updated.extendedSeconds = 0;
    }
    map[sessionId] = updated;
    writeSessionsMap(map);
    return updated;
  },

  subscribeSession(sessionId: string, cb: (session: LiveSessionEntity | null) => void): () => void {
    const emit = () => {
      const map = readSessionsMap();
      cb(map[sessionId] || null);
    };
    emit();
    liveListeners.add(emit);
    return () => {
      liveListeners.delete(emit);
    };
  },

  async joinParticipant(input: JoinLiveSessionInput) {
    const map = readSessionsMap();
    const session = map[input.sessionId];
    if (!session) throw new Error('Sesi Kuis Live tidak ditemukan.');
    if (session.status === 'ended') throw new Error('Sesi Kuis Live sudah berakhir.');
    if (session.status === 'running' && !session.lateJoin) {
      throw new Error('Sesi sudah dimulai dan gabung terlambat dinonaktifkan guru.');
    }
    if (session.classId && input.studentId) {
      const targetClass = getDbSnapshot().classes.find((c) => c.id === session.classId);
      if (targetClass && !targetClass.studentIds.includes(input.studentId)) {
        throw new Error('Anda tidak terdaftar di kelas sasaran sesi Kuis Live ini.');
      }
    }

    const existing = Object.values(session.participants).find(
      (p) => input.studentId && p.studentId === input.studentId
    );
    const { cleanName } = sanitizeParticipantName(input.displayName);

    if (existing) {
      if (existing.kicked) throw new Error('Anda dikeluarkan dari sesi oleh pengajar.');
      const refreshed = {
        ...existing,
        displayName: cleanName,
        lastActiveAtMs: Date.now(),
      };
      session.participants[existing.id] = refreshed;
      session.updatedAtMs = Date.now();
      writeSessionsMap(map);
      return refreshed;
    }

    const participantId = input.studentId || createUniqueId('part');
    const team =
      session.mode === 'tim'
        ? assignTeamForParticipant(session.participants, session.teamCount)
        : undefined;

    const participant = {
      id: participantId,
      studentId: input.studentId,
      displayName: cleanName,
      teamId: team?.teamId,
      teamName: team?.teamName,
      joinedAtMs: Date.now(),
      score: 0,
      correctCount: 0,
      streak: 0,
      lastActiveAtMs: Date.now(),
    };

    session.participants[participantId] = participant;
    session.updatedAtMs = Date.now();
    writeSessionsMap(map);
    return participant;
  },

  async kickParticipant(sessionId: string, participantId: string): Promise<void> {
    const map = readSessionsMap();
    const session = map[sessionId];
    if (!session || !session.participants[participantId]) return;
    session.participants[participantId] = {
      ...session.participants[participantId],
      kicked: true,
    };
    session.updatedAtMs = Date.now();
    writeSessionsMap(map);
  },

  async submitResponse(input: SubmitLiveResponseInput) {
    const map = readSessionsMap();
    const session = map[input.sessionId];
    if (!session) throw new Error('Sesi tidak ditemukan.');

    const responseKey = `${input.sessionId}_${input.questionIndex}_${input.participantId}`;
    const already = session.responses[responseKey];
    if (already) {
      // Write-once per question guard
      return { accepted: false, response: already };
    }

    const nowMs = input.answeredAtServerMs ?? Date.now();
    const elapsedMs = input.questionStartedAtServerMs
      ? Math.max(0, nowMs - input.questionStartedAtServerMs)
      : 0;
    const pointsAwarded = calculateLiveQuestionPoints({
      isCorrect: input.isCorrect,
      timePerQuestionSec: input.timePerQuestionSec,
      elapsedMs,
      speedBonus: input.speedBonus,
    });

    const response: LiveResponseEntity = {
      id: responseKey,
      sessionId: input.sessionId,
      questionIndex: input.questionIndex,
      participantId: input.participantId,
      selectedIndex: input.selectedIndex,
      isCorrect: input.isCorrect,
      answeredAtMs: nowMs,
      elapsedMs,
      pointsAwarded,
    };

    session.responses[responseKey] = response;
    const part = session.participants[input.participantId];
    if (part) {
      session.participants[input.participantId] = {
        ...part,
        score: part.score + pointsAwarded,
        correctCount: part.correctCount + (input.isCorrect ? 1 : 0),
        streak: input.isCorrect ? part.streak + 1 : 0,
        lastActiveAtMs: nowMs,
      };
    }
    session.updatedAtMs = nowMs;
    writeSessionsMap(map);
    return { accepted: true, response };
  },

  async setPoll(sessionId: string, questionIndex: number, prompt: string): Promise<LivePollEntity> {
    const map = readSessionsMap();
    const session = map[sessionId];
    if (!session) throw new Error('Sesi tidak ditemukan.');
    const poll: LivePollEntity = {
      id: createUniqueId('poll'),
      questionIndex,
      prompt: prompt.trim() || 'Bagaimana pemahamanmu pada bagian ini?',
      active: true,
      createdAtMs: Date.now(),
      votes: {},
    };
    session.polls = [...(session.polls || []).map((p) => ({ ...p, active: false })), poll];
    session.activePollId = poll.id;
    session.updatedAtMs = Date.now();
    writeSessionsMap(map);
    return poll;
  },

  async closePoll(sessionId: string, pollId: string): Promise<void> {
    const map = readSessionsMap();
    const session = map[sessionId];
    if (!session) return;
    session.polls = (session.polls || []).map((p) => (p.id === pollId ? { ...p, active: false } : p));
    if (session.activePollId === pollId) session.activePollId = undefined;
    session.updatedAtMs = Date.now();
    writeSessionsMap(map);
  },

  async submitPollVote(sessionId: string, pollId: string, participantId: string, choice: LivePollChoice) {
    const map = readSessionsMap();
    const session = map[sessionId];
    if (!session) return;
    session.polls = (session.polls || []).map((p) => {
      if (p.id !== pollId) return p;
      return {
        ...p,
        votes: {
          ...p.votes,
          [participantId]: {
            participantId,
            choice,
            votedAtMs: Date.now(),
          },
        },
      };
    });
    session.updatedAtMs = Date.now();
    writeSessionsMap(map);
  },

  async updatePresence(entry) {
    const map = readPresenceMap();
    const list = (map[entry.sessionId] || []).filter(
      (p) => p.participantId !== entry.participantId && Date.now() - p.lastSeenAtMs < STALE_PRESENCE_MS
    );
    list.push({
      ...entry,
      lastSeenAtMs: Date.now(),
    });
    map[entry.sessionId] = list;
    writePresenceMap(map);
  },

  subscribePresence(sessionId: string, cb: (entries: LivePresenceEntry[]) => void): () => void {
    const emit = () => {
      const map = readPresenceMap();
      const active = (map[sessionId] || []).filter((p) => Date.now() - p.lastSeenAtMs < STALE_PRESENCE_MS);
      cb(active);
    };
    emit();
    presenceListeners.add(emit);
    return () => {
      presenceListeners.delete(emit);
    };
  },

  subscribeLeaderboard(sessionId, cb): () => void {
    return localLiveRepo.subscribeSession(sessionId, (session) => {
      cb(buildLeaderboardRows(session), session);
    });
  },
};

function readMediaMetaMap(): Record<string, MediaMetadata> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(MEDIA_META_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, MediaMetadata>) : {};
  } catch {
    return {};
  }
}

function writeMediaMetaMap(map: Record<string, MediaMetadata>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MEDIA_META_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

const memoryBlobFallback = new Map<string, Blob>();
const hasIndexedDb = () => typeof window !== 'undefined' && Boolean(window.indexedDB);

export const localMediaRepo: MediaRepo = {
  async put(key: string, blob: Blob, metadata: MediaMetadata): Promise<string> {
    if (hasIndexedDb()) {
      await putBlob(key, blob, metadata.filename || key);
    } else {
      memoryBlobFallback.set(key, blob);
    }
    const metaMap = readMediaMetaMap();
    metaMap[key] = metadata;
    writeMediaMetaMap(metaMap);
    return key;
  },

  async get(key: string): Promise<{ blob: Blob; metadata?: MediaMetadata } | null> {
    const blob = hasIndexedDb()
      ? await getBlob(key).catch(() => memoryBlobFallback.get(key) || null)
      : memoryBlobFallback.get(key) || null;
    if (!blob) return null;
    const metaMap = readMediaMetaMap();
    return { blob, metadata: metaMap[key] };
  },

  async getUrl(key: string): Promise<string | null> {
    const rec = await localMediaRepo.get(key);
    if (!rec) return null;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return URL.createObjectURL(rec.blob);
    }
    return null;
  },

  async remove(key: string): Promise<void> {
    memoryBlobFallback.delete(key);
    if (hasIndexedDb()) {
      await deleteBlob(key).catch(() => {});
    }
    const metaMap = readMediaMetaMap();
    if (key in metaMap) {
      delete metaMap[key];
      writeMediaMetaMap(metaMap);
    }
  },

  listMetadata(): Array<{ key: string; metadata: MediaMetadata }> {
    const metaMap = readMediaMetaMap();
    return Object.entries(metaMap).map(([key, metadata]) => ({ key, metadata }));
  },

  async purgeExpired(nowMs = Date.now()): Promise<string[]> {
    const metaMap = readMediaMetaMap();
    const deleted: string[] = [];
    for (const [key, meta] of Object.entries(metaMap)) {
      if (typeof meta.expiresAtMs === 'number' && meta.expiresAtMs <= nowMs) {
        await localMediaRepo.remove(key);
        deleted.push(key);
      }
    }
    return deleted;
  },
};
