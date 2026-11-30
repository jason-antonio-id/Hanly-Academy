import type {
  LiveLeaderboardRow,
  LiveParticipant,
  LiveSessionEntity,
} from '../wave2Types';

// Excludes ambiguous characters I, O, 0, 1
export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const PROFANITY_LIST = [
  'anjing', 'bangsat', 'babi', 'kontol', 'memek', 'ngentot', 'jancok',
  'fuck', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'tolol', 'goblok',
];

export function generateJoinCode(existingCodes: Set<string> = new Set(), length = 6): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < length; i++) {
      const idx = Math.floor(Math.random() * JOIN_CODE_ALPHABET.length);
      code += JOIN_CODE_ALPHABET[idx];
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return `${JOIN_CODE_ALPHABET[0]}${Date.now().toString(36).toUpperCase().replace(/[IO01]/g, 'X').slice(-5).padStart(5, 'A')}`;
}

export function sanitizeParticipantName(rawName: string): { cleanName: string; replaced: boolean } {
  const trimmed = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 32);
  if (!trimmed) {
    return { cleanName: 'Peserta', replaced: true };
  }
  const lower = trimmed.toLowerCase();
  const hasBadWord = PROFANITY_LIST.some((w) => {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(lower) || lower.includes(w);
  });
  if (hasBadWord) {
    return { cleanName: 'Peserta Hanly', replaced: true };
  }
  return { cleanName: trimmed, replaced: false };
}

export function calculateLiveQuestionPoints(params: {
  isCorrect: boolean;
  timePerQuestionSec: number;
  elapsedMs: number;
  speedBonus: boolean;
  basePoints?: number;
}): number {
  if (!params.isCorrect) return 0;
  const base = params.basePoints ?? 100;
  if (!params.speedBonus || params.timePerQuestionSec <= 0) {
    return base;
  }
  const totalMs = params.timePerQuestionSec * 1000;
  const clampedElapsed = Math.max(0, Math.min(totalMs, params.elapsedMs));
  const remainingRatio = (totalMs - clampedElapsed) / totalMs;
  const bonus = Math.round(50 * remainingRatio);
  return base + bonus;
}

export function assignTeamForParticipant(
  existingParticipants: Record<string, LiveParticipant>,
  teamCount: number
): { teamId: string; teamName: string } {
  const safeCount = Math.max(2, Math.min(6, teamCount || 2));
  const counts = new Array(safeCount).fill(0);
  Object.values(existingParticipants).forEach((p) => {
    if (p.kicked || !p.teamId) return;
    const match = /^team-(\d+)$/.exec(p.teamId);
    if (match) {
      const idx = Number(match[1]) - 1;
      if (idx >= 0 && idx < safeCount) counts[idx] += 1;
    }
  });
  let minIdx = 0;
  for (let i = 1; i < safeCount; i++) {
    if (counts[i] < counts[minIdx]) minIdx = i;
  }
  const teamNum = minIdx + 1;
  return {
    teamId: `team-${teamNum}`,
    teamName: `Tim ${String.fromCharCode(64 + teamNum)}`,
  };
}

export function buildLeaderboardRows(session: LiveSessionEntity | null): LiveLeaderboardRow[] {
  if (!session) return [];
  const active = Object.values(session.participants || {}).filter((p) => !p.kicked);

  if (session.mode === 'tim') {
    const teamTotals = new Map<string, { teamName: string; score: number; correctCount: number; members: number }>();
    active.forEach((p) => {
      const tid = p.teamId || 'team-1';
      const tname = p.teamName || 'Tim A';
      const cur = teamTotals.get(tid) || { teamName: tname, score: 0, correctCount: 0, members: 0 };
      cur.score += p.score;
      cur.correctCount += p.correctCount;
      cur.members += 1;
      teamTotals.set(tid, cur);
    });
    return Array.from(teamTotals.entries())
      .sort((a, b) => b[1].score - a[1].score || b[1].correctCount - a[1].correctCount)
      .map(([tid, data], idx) => ({
        rank: idx + 1,
        participantId: tid,
        displayName: `${data.teamName} (${data.members} siswa)`,
        teamName: data.teamName,
        score: data.score,
        correctCount: data.correctCount,
      }));
  }

  return active
    .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount || a.joinedAtMs - b.joinedAtMs)
    .map((p, idx) => ({
      rank: idx + 1,
      participantId: p.id,
      displayName: p.displayName,
      score: p.score,
      correctCount: p.correctCount,
    }));
}

export function computeRemainingSeconds(params: {
  questionStartedAtServerMs?: number;
  timePerQuestionSec: number;
  serverNowMs: number;
  paused?: boolean;
  pausedRemainingMs?: number;
  pauseStartedAtMs?: number;
  totalPausedMs?: number;
  extendedSeconds?: number;
}): number | null {
  if (!params.timePerQuestionSec || params.timePerQuestionSec <= 0) return null;
  if (params.paused && typeof params.pausedRemainingMs === 'number') {
    return Math.max(0, Math.ceil(params.pausedRemainingMs / 1000));
  }
  const totalSec = params.timePerQuestionSec + (params.extendedSeconds || 0);
  if (!params.questionStartedAtServerMs) return totalSec;
  const effectiveNow = params.paused && params.pauseStartedAtMs ? params.pauseStartedAtMs : params.serverNowMs;
  const elapsedSec = Math.max(0, effectiveNow - params.questionStartedAtServerMs - (params.totalPausedMs || 0)) / 1000;
  return Math.max(0, Math.ceil(totalSec - elapsedSec));
}

export function sanitizeDisplayName(rawName: string): string {
  return sanitizeParticipantName(rawName).cleanName;
}

export function computeRemainingTimeMs(params: {
  startedAtServerMs?: number;
  nowServerMs: number;
  timePerQuestionSec: number;
  paused?: boolean;
  pausedRemainingMs?: number;
  pauseStartedAtMs?: number;
  totalPausedMs?: number;
  extendedSeconds?: number;
}): number {
  if (!params.timePerQuestionSec || params.timePerQuestionSec <= 0) return 0;
  if (params.paused && typeof params.pausedRemainingMs === 'number') {
    return Math.max(0, params.pausedRemainingMs);
  }
  const totalMs = (params.timePerQuestionSec + (params.extendedSeconds || 0)) * 1000;
  if (!params.startedAtServerMs) return totalMs;
  const effectiveNow = params.paused && params.pauseStartedAtMs ? params.pauseStartedAtMs : params.nowServerMs;
  const elapsed = Math.max(0, effectiveNow - params.startedAtServerMs - (params.totalPausedMs || 0));
  return Math.max(0, totalMs - elapsed);
}

