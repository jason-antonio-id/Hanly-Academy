import type {
  EducationLevel,
  LessonPlanSnapshot,
} from '../../store/types';
import type { QuestionKind, QuizQuestion } from '../../types';
import type {
  AiSpeechInput,
  AiSpeechOutput,
  AiTutorInput,
  AiTutorOutput,
  AiVisionInput,
  AiVisionOutput,
} from './wave2Types';

export type AiMode = 'server';

export type AiErrorCode =
  | 'rate_limited'
  | 'quota_exceeded'
  | 'invalid_input'
  | 'model_error'
  | 'timeout'
  | 'offline'
  | 'unapproved_mode';

export class AiGatewayError extends Error {
  readonly code: AiErrorCode;
  readonly retryAfterSec?: number;
  readonly recoverable: boolean;

  constructor(
    code: AiErrorCode,
    message: string,
    options?: { retryAfterSec?: number; recoverable?: boolean }
  ) {
    super(message);
    this.name = 'AiGatewayError';
    this.code = code;
    this.retryAfterSec = options?.retryAfterSec;
    this.recoverable = options?.recoverable ?? (code === 'timeout' || code === 'offline' || code === 'model_error');
  }
}

export interface AiLessonInput {
  classId?: string;
  topic: string;
  hskLevel: string;
  educationLevel: EducationLevel;
  durationMinutes: number;
  teachingStyle: string;
  focusSkills: string[];
  sourceNotes?: string;
  language?: 'Indonesia' | 'Bilingual';
}

export type AiSectionRefineAction = 'regenerate' | 'shorten' | 'lengthen' | 'simplify';

export type AiLessonSectionKey =
  | 'objectives'
  | 'grammarFocus'
  | 'phases'
  | 'closingReflection'
  | 'homeworkSuggestion';

export interface AiRefineLessonSectionInput {
  snapshot: LessonPlanSnapshot;
  section: AiLessonSectionKey;
  phaseId?: string;
  action: AiSectionRefineAction;
  instruction?: string;
  language?: 'Indonesia' | 'Bilingual';
}

export interface AiQuestionDifficultyMix {
  easy: number;
  medium: number;
  hard: number;
}

export interface AiQuestionInput {
  topic: string;
  lessonPlanId?: string;
  sourceMaterialText?: string;
  hskLevel: string;
  educationLevel: EducationLevel;
  count: number;
  sections: ('Mendengar' | 'Membaca' | 'Menulis')[];
  allowedKinds: QuestionKind[];
  difficultyMix: AiQuestionDifficultyMix;
  includePinyin: boolean;
  includeExplanation: boolean;
  existingStems?: string[];
  language?: 'Indonesia' | 'Bilingual';
}

export interface AiReviewIssue {
  index: number;
  severity: 'ok' | 'warning' | 'error';
  reasons: string[];
  suggestion?: string;
  confidence: number;
}

export interface AiReviewInput {
  hskLevel: string;
  educationLevel: EducationLevel;
  questions: QuizQuestion[];
}

export interface AiReviewOutput {
  items: AiReviewIssue[];
  overallSummary: string;
}

export interface AiQuestionBatchOutput {
  questions: QuizQuestion[];
  review: AiReviewOutput;
}

export interface AiCallMeta {
  runId: string;
  mode: AiMode;
  model: string;
  promptVersion: string;
  outputHash: string;
  fromCache: boolean;
  durationMs: number;
}

export interface AiCallResult<T> {
  data: T;
  meta: AiCallMeta;
}

export interface AiGateway {
  getMode(): AiMode;
  generateLessonPlan(input: AiLessonInput, options?: { signal?: AbortSignal; teacherId?: string }): Promise<AiCallResult<LessonPlanSnapshot>>;
  refineLessonSection(
    input: AiRefineLessonSectionInput,
    options?: { signal?: AbortSignal; teacherId?: string }
  ): Promise<AiCallResult<Partial<LessonPlanSnapshot>>>;
  generateQuestions(
    input: AiQuestionInput,
    options?: { signal?: AbortSignal; teacherId?: string }
  ): Promise<AiCallResult<AiQuestionBatchOutput>>;
  reviewQuestions(
    input: AiReviewInput,
    options?: { signal?: AbortSignal; teacherId?: string }
  ): Promise<AiCallResult<AiReviewOutput>>;
  analyzeSpeech(
    input: AiSpeechInput,
    options?: { signal?: AbortSignal; studentId?: string }
  ): Promise<AiCallResult<AiSpeechOutput>>;
  askTutor(
    input: AiTutorInput,
    options?: { signal?: AbortSignal; studentId?: string }
  ): Promise<AiCallResult<AiTutorOutput>>;
  analyzePhoto(
    input: AiVisionInput,
    options?: { signal?: AbortSignal; studentId?: string }
  ): Promise<AiCallResult<AiVisionOutput>>;
}
