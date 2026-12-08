import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import type { QuizQuestion } from '../types';
import { getDbSnapshot, persistDb } from './persistence';
import type {
  AiReportEntity,
  EducationLevel,
  QuestionBankItem,
  TeacherAiSettings,
} from './types';
import { clearTombstone, markTombstone } from '../lib/supabase/repos/syncTombstones';

export interface AiOversightStats {
  totalGeneratedItems: number;
  approvedItems: number;
  rejectedItems: number;
  pendingItems: number;
  avgEditRatioPercent: number;
  medianApprovalMinutes: number | null;
  openReportCount: number;
  totalReportCount: number;
}

export function filterApprovedStudentQuestions(questions: QuizQuestion[]): QuizQuestion[] {
  return (questions || []).filter((q) => {
    if (!q.source || q.source === 'manual') return true;
    return q.reviewStatus === 'approved';
  });
}

export function getGradableQuestions(
  quizOrQuestions: { questions?: QuizQuestion[] } | QuizQuestion[] | null | undefined
): QuizQuestion[] {
  if (!quizOrQuestions) return [];
  const raw = Array.isArray(quizOrQuestions) ? quizOrQuestions : quizOrQuestions.questions || [];
  return filterApprovedStudentQuestions(raw);
}

export function getQuizUnapprovedAiQuestions(questions: QuizQuestion[]): QuizQuestion[] {
  return (questions || []).filter(
    (q) => q.source === 'ai' && q.reviewStatus !== 'approved'
  );
}

export function upsertQuestionBankItems(
  items: QuizQuestion[],
  context: {
    hskLevel: string;
    educationLevel?: EducationLevel;
    topic?: string;
    lessonPlanId?: string;
  }
): QuestionBankItem[] {
  const db = getDbSnapshot();
  const existing = [...(db.questionBank || [])];
  const now = nowDateTimeStr();
  const saved: QuestionBankItem[] = [];

  for (const q of items) {
    const id = q.id || createUniqueId('qbank');
    const prevIdx = existing.findIndex((item) => item.id === id);
    const entry: QuestionBankItem = {
      ...q,
      id,
      hskLevel: context.hskLevel || (prevIdx >= 0 ? existing[prevIdx].hskLevel : 'HSK 3'),
      educationLevel: context.educationLevel || (prevIdx >= 0 ? existing[prevIdx].educationLevel : undefined),
      topic: context.topic || (prevIdx >= 0 ? existing[prevIdx].topic : undefined),
      lessonPlanId: context.lessonPlanId || (prevIdx >= 0 ? existing[prevIdx].lessonPlanId : undefined),
      createdAt: prevIdx >= 0 ? existing[prevIdx].createdAt : now,
      updatedAt: now,
    };
    if (prevIdx >= 0) {
      existing[prevIdx] = entry;
    } else {
      existing.unshift(entry);
    }
    saved.push(entry);
  }

  for (const s of saved) clearTombstone('questionBank', s.id);
  persistDb({ ...db, questionBank: existing });
  return saved;
}

export function updateQuestionBankItem(
  questionId: string,
  patch: Partial<QuestionBankItem>
): QuestionBankItem | undefined {
  const db = getDbSnapshot();
  const list = db.questionBank || [];
  let updatedItem: QuestionBankItem | undefined;
  const next = list.map((item) => {
    if (item.id !== questionId) return item;
    updatedItem = {
      ...item,
      ...patch,
      updatedAt: nowDateTimeStr(),
    };
    return updatedItem;
  });
  if (updatedItem) {
    persistDb({ ...db, questionBank: next });
  }
  return updatedItem;
}

export function deleteQuestionBankItem(questionId: string): void {
  markTombstone('questionBank', questionId);
  const db = getDbSnapshot();
  const next = (db.questionBank || []).filter((item) => item.id !== questionId);
  persistDb({ ...db, questionBank: next });
}

export function submitAiReport(input: {
  runId?: string;
  targetType: AiReportEntity['targetType'];
  targetId: string;
  targetTitle: string;
  reason: AiReportEntity['reason'];
  notes: string;
  reportedBy?: string;
}): AiReportEntity {
  const db = getDbSnapshot();
  const report: AiReportEntity = {
    id: createUniqueId('airep'),
    runId: input.runId,
    targetType: input.targetType,
    targetId: input.targetId,
    targetTitle: input.targetTitle,
    reason: input.reason,
    notes: input.notes.trim(),
    status: 'open',
    reportedBy: input.reportedBy || db.teacherProfile?.name || 'Pengajar',
    createdAt: nowDateTimeStr(),
  };

  persistDb({
    ...db,
    aiReports: [report, ...(db.aiReports || [])],
  });
  return report;
}

export function resolveAiReport(reportId: string): void {
  const db = getDbSnapshot();
  const now = nowDateTimeStr();
  const next = (db.aiReports || []).map((r) =>
    r.id === reportId ? { ...r, status: 'resolved' as const, resolvedAt: now } : r
  );
  persistDb({ ...db, aiReports: next });
}

export function updateTeacherAiSettings(patch: Partial<TeacherAiSettings>): TeacherAiSettings {
  const db = getDbSnapshot();
  const current: TeacherAiSettings = db.aiSettings || {
    enabled: true,
    dailyQuota: 30,
    language: 'Indonesia',
    defaultEducationLevel: 'sma',
  };
  const next: TeacherAiSettings = {
    ...current,
    ...patch,
    dailyQuota: Math.max(5, Math.min(100, Number(patch.dailyQuota ?? current.dailyQuota) || 30)),
  };
  persistDb({ ...db, aiSettings: next });
  return next;
}

function parseMinutesDiff(startStr?: string, endStr?: string): number | null {
  if (!startStr || !endStr) return null;
  const norm = (s: string) => (s.includes('T') ? s : s.replace(' ', 'T'));
  const t1 = Date.parse(norm(startStr));
  const t2 = Date.parse(norm(endStr));
  if (Number.isNaN(t1) || Number.isNaN(t2) || t2 < t1) return null;
  return Math.round((t2 - t1) / 60_000);
}

export function getAiOversightStats(): AiOversightStats {
  const db = getDbSnapshot();
  const lessons = db.lessonPlans || [];
  const bankQuestions = db.questionBank || [];
  const quizAiQuestions = (db.quizzes || []).flatMap((q) =>
    (q.questions || []).filter((item) => item.source === 'ai')
  );

  // Deduplicate by id across bank & quizzes so stats stay accurate
  const byId = new Map<string, QuizQuestion>();
  [...bankQuestions, ...quizAiQuestions].forEach((q, idx) => {
    if (q.source === 'ai') {
      byId.set(q.id || `anon-${idx}`, q);
    }
  });

  const aiQuestions = Array.from(byId.values());
  const approvedQ = aiQuestions.filter((q) => q.reviewStatus === 'approved').length;
  const rejectedQ = aiQuestions.filter((q) => q.reviewStatus === 'rejected').length;
  const pendingQ = aiQuestions.filter((q) => !q.reviewStatus || q.reviewStatus === 'draft').length;

  const aiLessons = lessons.filter((l) => l.source === 'ai');
  const approvedL = aiLessons.filter((l) => l.status === 'approved').length;
  const archivedL = aiLessons.filter((l) => l.status === 'archived').length;
  const pendingL = aiLessons.filter((l) => l.status === 'draft_ai' || l.status === 'in_review').length;

  const editRatios: number[] = aiLessons
    .map((l) => l.editRatio)
    .filter((v): v is number => typeof v === 'number');

  const avgEditRatioPercent =
    editRatios.length > 0
      ? Math.round((editRatios.reduce((a, b) => a + b, 0) / editRatios.length) * 100)
      : 0;

  const approvalDurations = aiLessons
    .map((l) => parseMinutesDiff(l.createdAt, l.reviewedAt))
    .filter((m): m is number => typeof m === 'number')
    .sort((a, b) => a - b);

  let medianApprovalMinutes: number | null = null;
  if (approvalDurations.length > 0) {
    const mid = Math.floor(approvalDurations.length / 2);
    medianApprovalMinutes =
      approvalDurations.length % 2 === 1
        ? approvalDurations[mid]
        : Math.round((approvalDurations[mid - 1] + approvalDurations[mid]) / 2);
  }

  const reports = db.aiReports || [];
  const openReportCount = reports.filter((r) => r.status === 'open').length;

  return {
    totalGeneratedItems: aiQuestions.length + aiLessons.length,
    approvedItems: approvedQ + approvedL,
    rejectedItems: rejectedQ + archivedL,
    pendingItems: pendingQ + pendingL,
    avgEditRatioPercent,
    medianApprovalMinutes,
    openReportCount,
    totalReportCount: reports.length,
  };
}

