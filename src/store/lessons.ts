import { nowDateTimeStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { computeLessonEditRatio } from '../services/ai/validators';
import { getDbSnapshot, persistDb } from './persistence';
import {
  LessonPlanEntity,
  LessonPlanSnapshot,
  LessonPlanStatus,
} from './types';
import { clearTombstone, markTombstone } from '../lib/supabase/repos/syncTombstones';

function extractSnapshot(plan: LessonPlanSnapshot): LessonPlanSnapshot {
  return {
    title: plan.title,
    topic: plan.topic,
    hskLevel: plan.hskLevel,
    educationLevel: plan.educationLevel,
    durationMinutes: plan.durationMinutes,
    teachingStyle: plan.teachingStyle,
    focusSkills: [...plan.focusSkills],
    objectives: [...plan.objectives],
    vocabulary: plan.vocabulary.map((v) => ({ ...v })),
    grammarFocus: plan.grammarFocus,
    phases: plan.phases.map((p) => ({ ...p })),
    closingReflection: plan.closingReflection,
    homeworkSuggestion: plan.homeworkSuggestion,
  };
}

export function saveLessonPlan(
  data: Omit<LessonPlanEntity, 'id' | 'history' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    history?: LessonPlanEntity['history'];
    createdAt?: string;
    updatedAt?: string;
  },
  options?: { note?: string; actor?: string }
): LessonPlanEntity {
  const db = getDbSnapshot();
  const list = db.lessonPlans || [];
  const now = nowDateTimeStr();
  const actor = options?.actor || db.teacherProfile?.name || 'Pengajar';
  const snapshot = extractSnapshot(data);

  const existing = data.id ? list.find((l) => l.id === data.id) : undefined;

  if (existing) {
    const initialSnapshot = data.aiInitialSnapshot || existing.aiInitialSnapshot;
    const editRatio =
      data.source === 'ai'
        ? computeLessonEditRatio(initialSnapshot, snapshot)
        : existing.editRatio ?? 0;

    const nextVersion = (existing.history?.length || 0) + 1;
    const history = [
      ...(existing.history || []),
      {
        version: nextVersion,
        savedAt: now,
        savedBy: actor,
        note: options?.note || 'Perubahan guru disimpan',
        snapshot,
      },
    ].slice(-25);

    const updated: LessonPlanEntity = {
      ...existing,
      ...data,
      ...snapshot,
      id: existing.id,
      aiInitialSnapshot: initialSnapshot,
      editRatio,
      history,
      updatedAt: now,
    };

    persistDb({
      ...db,
      lessonPlans: list.map((l) => (l.id === existing.id ? updated : l)),
    });
    return updated;
  }

  const initialSnapshot = data.source === 'ai' ? data.aiInitialSnapshot || snapshot : undefined;
  const editRatio = data.source === 'ai' ? computeLessonEditRatio(initialSnapshot, snapshot) : 0;

  const created: LessonPlanEntity = {
    ...data,
    ...snapshot,
    id: data.id || createUniqueId('lp'),
    aiInitialSnapshot: initialSnapshot,
    editRatio,
    history: [
      {
        version: 1,
        savedAt: now,
        savedBy: actor,
        note: options?.note || (data.source === 'ai' ? 'Draf awal AI dibuat' : 'Rencana pelajaran dibuat'),
        snapshot,
      },
    ],
    createdAt: data.createdAt || now,
    updatedAt: now,
  };

  clearTombstone('lessonPlan', created.id);
  persistDb({
    ...db,
    lessonPlans: [created, ...list],
  });
  return created;
}

export function transitionLessonStatus(
  lessonId: string,
  nextStatus: LessonPlanStatus,
  checklist?: LessonPlanEntity['approvedChecklist']
): LessonPlanEntity {
  const db = getDbSnapshot();
  const list = db.lessonPlans || [];
  const target = list.find((l) => l.id === lessonId);
  if (!target) {
    throw new Error('Rencana pelajaran tidak ditemukan.');
  }

  if (nextStatus === 'approved') {
    const ck = checklist || target.approvedChecklist;
    if (!ck || !ck.objectivesChecked || !ck.mandarinAccurate || !ck.pacingBalanced) {
      throw new Error('Lengkapi seluruh checklist verifikasi guru sebelum menyetujui rencana pelajaran.');
    }
  }

  const now = nowDateTimeStr();
  const actor = db.teacherProfile?.name || 'Pengajar';
  const noteMap: Record<LessonPlanStatus, string> = {
    draft_ai: 'Dikembalikan ke Draf AI',
    in_review: 'Masuk tahap peninjauan guru',
    approved: 'Disetujui guru untuk digunakan di kelas',
    archived: 'Diarsipkan oleh guru',
  };

  const nextVersion = (target.history?.length || 0) + 1;
  const snapshot = extractSnapshot(target);

  const updated: LessonPlanEntity = {
    ...target,
    status: nextStatus,
    approvedChecklist: checklist || target.approvedChecklist,
    reviewedBy: nextStatus === 'approved' ? actor : target.reviewedBy,
    reviewedAt: nextStatus === 'approved' ? now : target.reviewedAt,
    updatedAt: now,
    history: [
      ...(target.history || []),
      {
        version: nextVersion,
        savedAt: now,
        savedBy: actor,
        note: noteMap[nextStatus],
        snapshot,
      },
    ].slice(-25),
  };

  persistDb({
    ...db,
    lessonPlans: list.map((l) => (l.id === lessonId ? updated : l)),
  });
  return updated;
}

export function restoreLessonVersion(lessonId: string, version: number): LessonPlanEntity {
  const db = getDbSnapshot();
  const list = db.lessonPlans || [];
  const target = list.find((l) => l.id === lessonId);
  if (!target) throw new Error('Rencana pelajaran tidak ditemukan.');

  const entry = (target.history || []).find((h) => h.version === version);
  if (!entry) throw new Error(`Versi #${version} tidak ditemukan pada riwayat.`);

  const snapshot = extractSnapshot(entry.snapshot);
  return saveLessonPlan(
    {
      ...target,
      ...snapshot,
      status: target.status === 'approved' ? 'in_review' : target.status,
    },
    { note: `Memulihkan versi #${version}` }
  );
}

export function deleteLessonPlan(lessonId: string): void {
  markTombstone('lessonPlan', lessonId);
  const db = getDbSnapshot();
  const list = (db.lessonPlans || []).filter((l) => l.id !== lessonId);
  persistDb({ ...db, lessonPlans: list });
}
