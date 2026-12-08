import { supabase } from '../client';
import type { Json } from '../database.types';
import type {
  AgendaEntity,
  AnnouncementEntity,
  LessonPlanEntity,
  MaterialEntity,
  QuestionBankItem,
  TargetSpec,
} from '../../../store/types';
import { recordConflictNotice } from '../../sync/outboxIdb';
import { withApplyingRemoteSync } from '../../sync/status';
import { getDbSnapshot, persistDb } from '../../../store/persistence';
import { normalizeUuidArray, toPgUuid } from './shared';

type SharedCollection =
  | 'material'
  | 'quiz_meta'
  | 'agenda'
  | 'announcement'
  | 'lesson_plan'
  | 'attachment_list';

function buildTarget(
  targetMode: string,
  classIds: string[],
  studentIds: string[]
): TargetSpec {
  const mode: TargetSpec['mode'] =
    targetMode === 'classes' || targetMode === 'students' ? targetMode : 'all';
  return {
    mode,
    classIds: Array.isArray(classIds) ? classIds : [],
    studentIds: Array.isArray(studentIds) ? studentIds : [],
  };
}

export interface SharedDocsBundle {
  materials: MaterialEntity[];
  agendas: AgendaEntity[];
  announcements: AnnouncementEntity[];
  lessonPlans: LessonPlanEntity[];
  questionBank: QuestionBankItem[];
  updatedAtByKey: Record<string, string>;
}

function mapSharedDocRow(
  row: {
    id: string;
    collection: SharedCollection;
    author_id: string;
    data: Json;
    status: string;
    target_mode: string;
    class_ids: string[];
    student_ids: string[];
    updated_at: string;
  },
  out: SharedDocsBundle
): void {
  const data = (row.data && typeof row.data === 'object' ? row.data : {}) as Record<string, unknown>;
  const target = buildTarget(row.target_mode, row.class_ids, row.student_ids);

  if (row.collection === 'material') {
    const resolvedId =
      typeof data.id === 'string' && data.id.startsWith('sim-') ? data.id : row.id;
    out.materials.push({
      ...(data as unknown as MaterialEntity),
      id: resolvedId,
      target,
      classIds: target.classIds,
      studentIds: target.studentIds,
      status: row.status === 'published' || row.status === 'approved' ? 'published' : 'draft',
    });
    out.updatedAtByKey[`material:${resolvedId}`] = row.updated_at;
  } else if (row.collection === 'agenda') {
    const rawCreatedBy = typeof data.createdBy === 'string' ? data.createdBy.trim() : '';
    const isUuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCreatedBy);
    const resolvedId =
      typeof data.id === 'string' &&
      (data.id.startsWith('rec-') || data.id.startsWith('recag-') || data.id.startsWith('sim-'))
        ? data.id
        : row.id;
    out.agendas.push({
      ...(data as unknown as AgendaEntity),
      id: resolvedId,
      target,
      classIds: target.classIds,
      participantIds: target.studentIds,
      createdBy: rawCreatedBy && !isUuidLike ? rawCreatedBy : '',
    });
    out.updatedAtByKey[`agenda:${resolvedId}`] = row.updated_at;
  } else if (row.collection === 'announcement') {
    const resolvedId =
      typeof data.id === 'string' && data.id.startsWith('sim-') ? data.id : row.id;
    out.announcements.push({
      ...(data as unknown as AnnouncementEntity),
      id: resolvedId,
      target,
    });
    out.updatedAtByKey[`announcement:${resolvedId}`] = row.updated_at;
  } else if (row.collection === 'lesson_plan') {
    const resolvedId =
      typeof data.id === 'string' && data.id.startsWith('sim-') ? data.id : row.id;
    out.lessonPlans.push({
      ...(data as unknown as LessonPlanEntity),
      id: resolvedId,
    });
    out.updatedAtByKey[`lesson_plan:${resolvedId}`] = row.updated_at;
  } else if (row.collection === 'quiz_meta' && data.kind === 'question_bank') {
    const qbItem = (data.item || {}) as QuestionBankItem;
    const resolvedId =
      typeof qbItem.id === 'string' && qbItem.id.startsWith('sim-') ? qbItem.id : row.id;
    out.questionBank.push({
      ...qbItem,
      id: resolvedId,
    });
    out.updatedAtByKey[`question_bank:${resolvedId}`] = row.updated_at;
  }
}

export async function fetchSharedDocsBundle(cursor?: string, limit = 100): Promise<SharedDocsBundle> {
  const bundle: SharedDocsBundle = {
    materials: [],
    agendas: [],
    announcements: [],
    lessonPlans: [],
    questionBank: [],
    updatedAtByKey: {},
  };
  if (!supabase) return bundle;

  let query = supabase
    .from('shared_docs')
    .select('*')
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (cursor) {
    query = query.lt('updated_at', cursor);
  }

  const { data: rows, error } = await query;
  if (error || !rows) return bundle;

  for (const row of rows) {
    mapSharedDocRow(
      row as {
        id: string;
        collection: SharedCollection;
        author_id: string;
        data: Json;
        status: string;
        target_mode: string;
        class_ids: string[];
        student_ids: string[];
        updated_at: string;
      },
      bundle
    );
  }
  return bundle;
}

export async function fetchAgendasForMonth(yearMonth: string): Promise<AgendaEntity[]> {
  if (!supabase || !/^\d{4}-\d{2}$/.test(yearMonth)) return [];
  const { data: rows, error } = await supabase
    .from('shared_docs')
    .select('*')
    .eq('collection', 'agenda')
    .is('deleted_at', null)
    .like('data->>date', `${yearMonth}-%`)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (error || !rows) return [];
  const bundle: SharedDocsBundle = {
    materials: [],
    agendas: [],
    announcements: [],
    lessonPlans: [],
    questionBank: [],
    updatedAtByKey: {},
  };
  for (const row of rows) {
    mapSharedDocRow(row as Parameters<typeof mapSharedDocRow>[0], bundle);
  }
  return bundle.agendas;
}

export async function upsertSharedDocWithConflictCheck(params: {
  collection: SharedCollection;
  docId: string;
  authorId: string;
  data: Json;
  status: 'draft' | 'ai_draft' | 'in_review' | 'approved' | 'published' | 'archived';
  target?: TargetSpec;
  baseUpdatedAt?: string;
  labelForConflict?: string;
}): Promise<{ updatedAt: string | null; conflict: boolean }> {
  if (!supabase) return { updatedAt: null, conflict: false };
  const id = toPgUuid(params.docId);
  const targetMode = params.target?.mode || 'all';
  const classIds = normalizeUuidArray(params.target?.classIds);
  const studentIds = normalizeUuidArray(params.target?.studentIds);

  if (params.baseUpdatedAt) {
    const { data: updatedRows, error } = await supabase
      .from('shared_docs')
      .update({
        data: params.data,
        status: params.status,
        target_mode: targetMode,
        class_ids: classIds,
        student_ids: studentIds,
      })
      .eq('id', id)
      .eq('updated_at', params.baseUpdatedAt)
      .select('*');

    if (error) throw new Error(error.message);
    if (updatedRows && updatedRows.length > 0) {
      return { updatedAt: updatedRows[0].updated_at, conflict: false };
    }

    // Check if row exists with a newer remote updated_at
    const { data: remote } = await supabase
      .from('shared_docs')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (remote && remote.updated_at !== params.baseUpdatedAt) {
      const bundle: SharedDocsBundle = {
        materials: [],
        agendas: [],
        announcements: [],
        lessonPlans: [],
        questionBank: [],
        updatedAtByKey: {},
      };
      mapSharedDocRow(remote as Parameters<typeof mapSharedDocRow>[0], bundle);
      withApplyingRemoteSync(() => {
        const db = getDbSnapshot();
        if (bundle.materials[0]) {
          persistDb({
            ...db,
            materials: [bundle.materials[0], ...db.materials.filter((m) => m.id !== id)],
          });
        } else if (bundle.agendas[0]) {
          persistDb({
            ...db,
            agendas: [bundle.agendas[0], ...db.agendas.filter((a) => a.id !== id)],
          });
        } else if (bundle.announcements[0]) {
          persistDb({
            ...db,
            announcements: [bundle.announcements[0], ...db.announcements.filter((a) => a.id !== id)],
          });
        } else if (bundle.lessonPlans[0]) {
          persistDb({
            ...db,
            lessonPlans: [bundle.lessonPlans[0], ...(db.lessonPlans || []).filter((l) => l.id !== id)],
          });
        }
      });
      recordConflictNotice(
        `Perubahan terbaru dari pengajar lain diterapkan untuk "${params.labelForConflict || 'dokumen'}".`
      );
      return { updatedAt: remote.updated_at, conflict: true };
    }
  }

  const { data: upserted, error: upsertErr } = await supabase
    .from('shared_docs')
    .upsert(
      {
        id,
        collection: params.collection,
        author_id: params.authorId,
        data: params.data,
        status: params.status,
        target_mode: targetMode,
        class_ids: classIds,
        student_ids: studentIds,
      },
      { onConflict: 'id' }
    )
    .select('updated_at')
    .maybeSingle();

  if (upsertErr) throw new Error(upsertErr.message);
  return { updatedAt: upserted?.updated_at || null, conflict: false };
}

export async function softDeleteSharedDocInSupabase(docId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('shared_docs')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', toPgUuid(docId));
  if (error) throw new Error(error.message);
}

export async function deleteAllGuruSharedDocsInSupabase(guruId: string): Promise<void> {
  if (!supabase || !guruId) return;
  const { error } = await supabase.from('shared_docs').delete().eq('author_id', guruId);
  if (error) {
    throw new Error(`Gagal menghapus materi dan dokumen bersama: ${error.message}`);
  }
}
