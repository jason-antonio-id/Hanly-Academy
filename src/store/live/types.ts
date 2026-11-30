import type { QuizQuestion } from '../../types';
import type {
  LiveLeaderboardRow,
  LiveParticipant,
  LivePollChoice,
  LivePollEntity,
  LivePresenceEntry,
  LiveQuizMode,
  LiveResponseEntity,
  LiveSessionEntity,
  MediaMetadata,
} from '../wave2Types';

export interface CreateLiveSessionInput {
  quizId: string;
  quizTitle: string;
  questionsSnapshot?: QuizQuestion[];
  classId?: string;
  teacherId: string;
  mode: LiveQuizMode;
  teamCount?: number;
  timePerQuestionSec: number;
  speedBonus: boolean;
  leaderboardMode: 'top5' | 'off';
  lateJoin: boolean;
  allowGuests?: boolean;
}

export interface JoinLiveSessionInput {
  sessionId: string;
  studentId?: string;
  displayName: string;
}

export interface SubmitLiveResponseInput {
  sessionId: string;
  questionIndex: number;
  participantId: string;
  selectedIndex: number;
  isCorrect: boolean;
  questionStartedAtServerMs?: number;
  timePerQuestionSec: number;
  speedBonus: boolean;
  answeredAtServerMs?: number;
}

export interface LiveRepo {
  createSession(input: CreateLiveSessionInput): Promise<LiveSessionEntity>;
  getSession(sessionId: string): Promise<LiveSessionEntity | null>;
  listSessions(): Promise<LiveSessionEntity[]>;
  findSessionByCode(code: string): Promise<LiveSessionEntity | null>;
  updateSession(
    sessionId: string,
    patch: Partial<Pick<
      LiveSessionEntity,
      | 'status'
      | 'currentQuestionIndex'
      | 'questionStartedAtServerMs'
      | 'paused'
      | 'pauseStartedAtMs'
      | 'totalPausedMs'
      | 'extendedSeconds'
      | 'allowGuests'
      | 'showAnswerReveal'
      | 'activePollId'
      | 'savedToGradebook'
    >> & { extendSec?: number }
  ): Promise<LiveSessionEntity | null>;
  subscribeSession(sessionId: string, cb: (session: LiveSessionEntity | null) => void): () => void;
  joinParticipant(input: JoinLiveSessionInput): Promise<LiveParticipant>;
  kickParticipant(sessionId: string, participantId: string): Promise<void>;
  submitResponse(input: SubmitLiveResponseInput): Promise<{ accepted: boolean; response: LiveResponseEntity }>;
  setPoll(sessionId: string, questionIndex: number, prompt: string): Promise<LivePollEntity>;
  closePoll(sessionId: string, pollId: string): Promise<void>;
  submitPollVote(sessionId: string, pollId: string, participantId: string, choice: LivePollChoice): Promise<void>;
  updatePresence(entry: Omit<LivePresenceEntry, 'lastSeenAtMs'>): Promise<void>;
  subscribePresence(sessionId: string, cb: (entries: LivePresenceEntry[]) => void): () => void;
  subscribeLeaderboard(
    sessionId: string,
    cb: (rows: LiveLeaderboardRow[], session: LiveSessionEntity | null) => void
  ): () => void;
  getServerNowMs(): number;
}

export interface MediaRepo {
  put(key: string, blob: Blob, metadata: MediaMetadata): Promise<string>;
  get(key: string): Promise<{ blob: Blob; metadata?: MediaMetadata } | null>;
  getUrl(key: string): Promise<string | null>;
  remove(key: string): Promise<void>;
  listMetadata(): Array<{ key: string; metadata: MediaMetadata }> | Promise<Array<{ key: string; metadata: MediaMetadata }>>;
  purgeExpired(nowMs?: number): Promise<string[]>;
}
