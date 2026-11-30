import type { QuizQuestion } from '../types';

export type LiveQuizMode = 'individu' | 'tim';
export type LiveSessionStatus = 'lobby' | 'running' | 'ended';
export type LivePollChoice = 'paham' | 'ragu' | 'belum_paham';

export interface LiveTeamConfig {
  teamCount: number; // 2..6
}

export interface LiveParticipant {
  id: string;
  studentId?: string;
  displayName: string;
  teamId?: string;
  teamName?: string;
  joinedAtMs: number;
  score: number;
  correctCount: number;
  streak: number;
  lastActiveAtMs: number;
  kicked?: boolean;
}

export interface LiveResponseEntity {
  id: string; // `${sessionId}_${questionIndex}_${participantId}`
  sessionId: string;
  questionIndex: number;
  participantId: string;
  selectedIndex: number;
  isCorrect: boolean;
  answeredAtMs: number;
  elapsedMs: number;
  pointsAwarded: number;
}

export interface LivePollVote {
  participantId: string;
  choice: LivePollChoice;
  votedAtMs: number;
}

export interface LivePollEntity {
  id: string;
  questionIndex: number;
  prompt: string;
  active: boolean;
  createdAtMs: number;
  votes: Record<string, LivePollVote>;
}

export interface LiveSessionEntity {
  id: string;
  code: string;
  quizId: string;
  quizTitle: string;
  questionsSnapshot?: QuizQuestion[];
  classId?: string;
  teacherId: string;
  mode: LiveQuizMode;
  teamCount: number;
  timePerQuestionSec: number; // 10..90 or 0 for manual advance
  speedBonus: boolean;
  leaderboardMode: 'top5' | 'off';
  lateJoin: boolean;
  allowGuests?: boolean;
  status: LiveSessionStatus;
  currentQuestionIndex: number;
  questionStartedAtServerMs?: number;
  paused?: boolean;
  pausedRemainingMs?: number;
  pauseStartedAtMs?: number;
  totalPausedMs?: number;
  extendedSeconds?: number;
  showAnswerReveal?: boolean;
  soundEnabledByDefault?: boolean;
  participants: Record<string, LiveParticipant>;
  responses: Record<string, LiveResponseEntity>;
  activePollId?: string;
  polls: LivePollEntity[];
  savedToGradebook?: boolean;
  createdAt: string;
  updatedAtMs: number;
}

export interface LivePresenceEntry {
  sessionId: string;
  participantId: string;
  displayName: string;
  role: 'guru' | 'siswa';
  lastSeenAtMs: number;
  status?: 'active' | 'idle';
}

export interface LiveLeaderboardRow {
  rank: number;
  participantId: string;
  displayName: string;
  teamName?: string;
  score: number;
  correctCount: number;
}

export interface MediaMetadata {
  contentType: string;
  size: number;
  ownerId: string;
  createdAtMs: number;
  expiresAtMs?: number;
  recordType: 'speaking' | 'material' | 'chat' | 'other';
  filename?: string;
}

export interface StoredMediaEntry {
  key: string;
  metadata: MediaMetadata;
}

export type StudentAiFeatureKey = 'speakingCoach' | 'tutor' | 'fotoKata';

export interface ClassAiConsent {
  classId: string;
  enabled: boolean;
  teacherChecklist: {
    parentOrSchoolInformed: boolean;
    privacyReviewed: boolean;
    humanOversightAgreed: boolean;
  };
  noticeVersion: string;
  enabledAt?: string;
  revokedAt?: string;
  updatedBy?: string;
}

export interface StudentAiAcceptance {
  id: string;
  studentId: string;
  classId: string;
  noticeVersion: string;
  acceptedAt: string;
  revokedAt?: string;
  deletedAt?: string;
  featureScopes: StudentAiFeatureKey[];
}

export interface ForumMessageEntity {
  id: string;
  classId: string;
  agendaId?: string;
  authorId: string;
  authorName: string;
  authorRole: 'guru' | 'siswa';
  text: string;
  referenceLabel?: string;
  createdAt: string;
}

export interface SpeakingWordMatch {
  word: string;
  pinyin?: string;
  expectedPinyin?: string;
  status: 'match' | 'close' | 'miss';
  note?: string;
}

export interface SpeakingPracticeRecord {
  id: string;
  studentId: string;
  pseudonymId: string;
  classId?: string;
  targetText: string;
  targetPinyin: string;
  transcript: string;
  transcriptPinyin?: string;
  wordMatches?: SpeakingWordMatch[];
  rangeScore: { low: number; high: number };
  confidence: number;
  toneFlags: string[];
  fluencyNote: string;
  tips?: string[];
  suggestion: string;
  requestedTeacherReview?: boolean;
  audioMediaKey?: string;
  audioExpiresAtMs?: number;
  teacherComment?: string;
  teacherOverrideNote?: string;
  teacherReviewedAt?: string;
  sharedWithTeacher?: boolean;
  createdAt: string;
}

export interface TutorShareEntity {
  id: string;
  studentId: string;
  classId?: string;
  question: string;
  aiSummary: string;
  citations: string[];
  topicTag: string;
  createdAt: string;
}

export interface TutorChatSource {
  id: string;
  title: string;
  sourceType: 'lesson' | 'material';
  excerpt?: string;
}

export interface TutorChatSession {
  id: string;
  ownerId: string;
  role: 'siswa' | 'guru';
  classId?: string;
  title: string;
  pinned?: boolean;
  contextTopic?: string;
  sharedWithTeacher?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TutorChatMessage {
  id: string;
  sessionId: string;
  ownerId: string;
  role: 'user' | 'assistant';
  text: string;
  socraticHint?: string;
  sources?: TutorChatSource[];
  grounded?: boolean;
  isOffTopic?: boolean;
  topicTag?: string;
  feedback?: 'up' | 'down';
  feedbackReason?: string;
  createdAt: string;
}

export interface StudentAiUsageCounter {
  studentId: string;
  date: string;
  speakingCoach: number;
  tutor: number;
  fotoKata?: number;
}

export interface AiConsentAuditEvent {
  id: string;
  action: 'class_enabled' | 'class_revoked' | 'student_accepted' | 'student_revoked' | 'student_deleted_data';
  classId?: string;
  actorRole: 'guru' | 'siswa';
  actorLabel: string;
  details: string;
  createdAt: string;
}
