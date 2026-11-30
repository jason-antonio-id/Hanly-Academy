import type { QuizQuestion } from '../types';
import type { EducationLevel } from './types';

export type LessonPhaseActivityRole = 'A' | 'I' | 'AI';

export interface LessonPlanPhase {
  id: string;
  title: string;
  durationMinutes: number;
  role: LessonPhaseActivityRole;
  teacherSteps: string;
  studentActivity: string;
  targetMandarin: string;
  notes?: string;
}

export interface LessonVocabItem {
  hanzi: string;
  pinyin: string;
  meaning: string;
  exampleHanzi?: string;
  examplePinyin?: string;
  exampleMeaning?: string;
}

export interface LessonPlanSnapshot {
  title: string;
  topic: string;
  hskLevel: string;
  educationLevel: EducationLevel;
  durationMinutes: number;
  teachingStyle: string;
  focusSkills: string[];
  objectives: string[];
  vocabulary: LessonVocabItem[];
  grammarFocus: string;
  phases: LessonPlanPhase[];
  closingReflection: string;
  homeworkSuggestion: string;
}

export interface LessonPlanHistoryEntry {
  version: number;
  savedAt: string;
  savedBy: string;
  note: string;
  snapshot: LessonPlanSnapshot;
}

export type LessonPlanStatus = 'draft_ai' | 'in_review' | 'approved' | 'archived';

export interface LessonPlanEntity extends LessonPlanSnapshot {
  id: string;
  classId?: string;
  status: LessonPlanStatus;
  source: 'ai' | 'manual';
  aiRunId?: string;
  aiInitialSnapshot?: LessonPlanSnapshot;
  editRatio?: number;
  reviewedBy?: string;
  reviewedAt?: string;
  approvedChecklist?: {
    objectivesChecked: boolean;
    mandarinAccurate: boolean;
    pacingBalanced: boolean;
  };
  history: LessonPlanHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionBankItem extends QuizQuestion {
  id: string;
  hskLevel: string;
  educationLevel?: EducationLevel;
  topic?: string;
  lessonPlanId?: string;
  createdAt: string;
  updatedAt: string;
}

export type AiFeatureKind =
  | 'lesson_generate'
  | 'lesson_refine'
  | 'question_generate'
  | 'question_review'
  | 'speech_analyze'
  | 'tutor_chat'
  | 'vision_analyze';

export interface AiRunEntity {
  id: string;
  feature: AiFeatureKind;
  scope?: 'guru' | 'siswa';
  classId?: string;
  pseudonymId?: string;
  mode: 'server' | 'proxy' | 'direct' | 'mock';
  model: string;
  promptVersion: string;
  inputSummary: string;
  inputSizeBytes?: number;
  outputHash: string;
  status: 'success' | 'error' | 'cached';
  errorCode?: string;
  errorMessage?: string;
  durationMs: number;
  teacherId: string;
  linkedEntityId?: string;
  estimatedTokens?: number;
  createdAt: string;
}

export interface AiReportEntity {
  id: string;
  runId?: string;
  targetType: 'lesson' | 'question' | 'material' | 'tutor' | 'speaking';
  targetId: string;
  targetTitle: string;
  reason: 'inaccurate_mandarin' | 'wrong_pinyin' | 'off_level' | 'ambiguous' | 'other';
  notes: string;
  status: 'open' | 'resolved';
  reportedBy: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface AiCacheEntry {
  key: string;
  feature: AiFeatureKind;
  model: string;
  output: unknown;
  createdAt: string;
}

export interface TeacherAiSettings {
  enabled: boolean;
  dailyQuota: number;
  language: 'Indonesia' | 'Bilingual';
  defaultEducationLevel: EducationLevel;
}
