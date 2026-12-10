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
  | 'bad_request'
  | 'api_key_invalid'
  | 'model_not_found'
  | 'upstream_unavailable'
  | 'bad_model_output'
  | 'safety_blocked'
  | 'model_error'
  | 'timeout'
  | 'offline'
  | 'unapproved_mode';

export class AiGatewayError extends Error {
  readonly code: AiErrorCode;
  readonly retryAfterSec?: number;
  readonly recoverable: boolean;
  readonly httpStatus?: number;

  constructor(
    code: AiErrorCode,
    message: string,
    options?: { retryAfterSec?: number; recoverable?: boolean; httpStatus?: number }
  ) {
    super(message);
    this.name = 'AiGatewayError';
    this.code = code;
    this.retryAfterSec = options?.retryAfterSec;
    this.httpStatus = options?.httpStatus;
    this.recoverable = options?.recoverable ?? (code === 'timeout' || code === 'offline' || code === 'model_error');
  }
}

export function mapAiHttpError(
  status: number,
  bodyErr?: { code?: string; message?: string; error?: string; retryAfterSec?: number }
): AiGatewayError {
  const serverMsg = (bodyErr?.message || bodyErr?.error || '').trim();
  const rawCode = bodyErr?.code;

  if (rawCode === 'api_key_invalid') {
    return new AiGatewayError(
      'api_key_invalid',
      serverMsg || 'Kunci Gemini di server tidak valid. Hubungi admin.',
      { recoverable: false, httpStatus: status || 401 }
    );
  }
  if (rawCode === 'model_not_found' || status === 404) {
    return new AiGatewayError(
      'model_not_found',
      serverMsg || 'Model AI yang dipilih tidak tersedia.',
      { recoverable: false, httpStatus: status || 404 }
    );
  }
  if (rawCode === 'bad_request') {
    return new AiGatewayError(
      'bad_request',
      serverMsg || 'Permintaan AI tidak dapat diproses karena format input tidak valid.',
      { recoverable: false, httpStatus: status || 400 }
    );
  }
  if (rawCode === 'bad_model_output') {
    return new AiGatewayError(
      'bad_model_output',
      serverMsg || 'Jawaban AI tidak sesuai format. Coba lagi.',
      { recoverable: false, httpStatus: status || 502 }
    );
  }
  if (rawCode === 'upstream_unavailable') {
    return new AiGatewayError(
      'upstream_unavailable',
      serverMsg || 'Server Gemini sedang sibuk. Coba lagi sebentar.',
      { recoverable: false, httpStatus: status || 503 }
    );
  }
  if (status === 401) {
    return new AiGatewayError(
      'unapproved_mode',
      serverMsg || 'Sesi login Anda berakhir atau tidak valid. Silakan masuk ulang.',
      { recoverable: false, httpStatus: 401 }
    );
  }
  if (status === 403) {
    return new AiGatewayError(
      'unapproved_mode',
      serverMsg || 'Fitur AI belum diaktifkan untuk kelas ini atau Anda bukan anggota aktif kelas.',
      { recoverable: false, httpStatus: 403 }
    );
  }
  if (status === 413) {
    return new AiGatewayError(
      'invalid_input',
      serverMsg || 'Ukuran foto atau data terlalu besar untuk dikirim ke server (maksimum 2 MB).',
      { recoverable: false, httpStatus: 413 }
    );
  }
  if (rawCode === 'safety_blocked') {
    return new AiGatewayError(
      'safety_blocked',
      serverMsg || 'Konten tidak dapat diproses oleh filter keamanan AI.',
      { recoverable: false, httpStatus: status || 400 }
    );
  }
  if (status === 400 || rawCode === 'invalid_input') {
    return new AiGatewayError(
      'invalid_input',
      serverMsg || 'Data permintaan AI tidak valid.',
      { recoverable: false, httpStatus: status || 400 }
    );
  }
  if (status === 429 || rawCode === 'rate_limited' || rawCode === 'quota_exceeded') {
    return new AiGatewayError(
      rawCode === 'quota_exceeded' ? 'quota_exceeded' : 'rate_limited',
      serverMsg ||
        (rawCode === 'quota_exceeded'
          ? 'Kuota API Gemini sedang habis. Coba beberapa menit lagi.'
          : 'Permintaan AI terlalu cepat atau kuota harian telah tercapai.'),
      { retryAfterSec: bodyErr?.retryAfterSec, recoverable: rawCode !== 'quota_exceeded', httpStatus: 429 }
    );
  }
  if (status === 503) {
    return new AiGatewayError(
      'unapproved_mode',
      serverMsg || 'Layanan AI di server belum aktif atau konfigurasi kunci AI server belum tersedia.',
      { recoverable: false, httpStatus: 503 }
    );
  }
  if (status === 504 || rawCode === 'timeout') {
    return new AiGatewayError(
      'timeout',
      serverMsg || 'Waktu tunggu server AI habis. Coba lagi sebentar.',
      { recoverable: true, httpStatus: 504 }
    );
  }
  if (status >= 500) {
    return new AiGatewayError(
      'model_error',
      serverMsg || 'Layanan AI sedang mengalami gangguan. Silakan coba lagi sebentar.',
      { recoverable: true, httpStatus: status }
    );
  }
  return new AiGatewayError(
    (rawCode as AiErrorCode) || 'model_error',
    serverMsg || `Server AI mengembalikan status ${status}.`,
    { retryAfterSec: bodyErr?.retryAfterSec, recoverable: false, httpStatus: status }
  );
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
