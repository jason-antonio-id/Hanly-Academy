import { supabase } from '../client';
import type { Json } from '../database.types';
import type {
  AiReportEntity,
  AiRunEntity,
  CertificateEntity,
  ClassAiConsent,
  FlashcardEntity,
  SpeakingPracticeRecord,
  StudentAiAcceptance,
  StudentNoteEntity,
  TeacherAiSettings,
  TeacherNoteEntity,
  TutorChatMessage,
  TutorChatSession,
  TutorShareEntity,
} from '../../../store/types';
import { deletePrivateFile } from './storageRepo';
import { toPgUuid } from './shared';

export interface UserAndGovernanceBundle {
  studentNotes: StudentNoteEntity[];
  teacherNotes: TeacherNoteEntity[];
  flashcards: FlashcardEntity[];
  tutorSessions: TutorChatSession[];
  tutorMessages: TutorChatMessage[];
  tutorShares: TutorShareEntity[];
  speakingRecords: SpeakingPracticeRecord[];
  classAiConsents: ClassAiConsent[];
  studentAiAcceptances: StudentAiAcceptance[];
  aiRuns: AiRunEntity[];
  aiReports: AiReportEntity[];
  certificates: CertificateEntity[];
  aiSettingsPatch: Partial<TeacherAiSettings> | null;
  minAttendancePercentPatch: number | null;
}

type UserDocCollection =
  | 'note'
  | 'flashcard'
  | 'settings'
  | 'tutor_session'
  | 'tutor_message'
  | 'speaking_summary';

interface UserDocRow {
  id: string;
  owner_id: string;
  collection: UserDocCollection;
  data: Json;
  shared_with_teacher_id: string | null;
  updated_at?: string;
}

function resolveUserDocId(row: { id: string }, data: Record<string, unknown>): string {
  const originalId = typeof data.id === 'string' && data.id.trim() ? data.id.trim() : '';
  if (!originalId) return row.id;
  if (toPgUuid(originalId).toLowerCase() === String(row.id).toLowerCase()) {
    return originalId;
  }
  console.warn(
    `[userDocsRepo] Ketidakcocokan ID lokal terhadap UUID baris server (${String(row.id).slice(0, 8)}); menggunakan row.id.`
  );
  return row.id;
}

export function repairTutorLinks(
  sessions: TutorChatSession[],
  messages: TutorChatMessage[]
): TutorChatMessage[] {
  if (sessions.length === 0 || messages.length === 0) return messages;
  const sessionIds = new Set(sessions.map((s) => s.id));
  const sessionByPgUuid = new Map<string, string>();
  for (const s of sessions) {
    sessionByPgUuid.set(toPgUuid(s.id).toLowerCase(), s.id);
  }
  return messages.map((m) => {
    if (sessionIds.has(m.sessionId)) return m;
    const matchedSessionId = sessionByPgUuid.get(toPgUuid(m.sessionId).toLowerCase());
    if (matchedSessionId && matchedSessionId !== m.sessionId) {
      return { ...m, sessionId: matchedSessionId };
    }
    return m;
  });
}

async function fetchUserDocsCollection(
  collection: UserDocCollection,
  maxRows: number,
  pageSize = 1000
): Promise<UserDocRow[]> {
  if (!supabase) return [];
  const collected: UserDocRow[] = [];

  if (maxRows <= pageSize) {
    const { data } = await supabase
      .from('user_docs')
      .select('*')
      .eq('collection', collection)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
      .limit(maxRows);
    return (data || []) as UserDocRow[];
  }

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const end = Math.min(maxRows - 1, offset + pageSize - 1);
    const { data } = await supabase
      .from('user_docs')
      .select('*')
      .eq('collection', collection)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
      .range(offset, end);
    const rows = (data || []) as UserDocRow[];
    collected.push(...rows);
    if (rows.length < end - offset + 1) break;
  }
  return collected;
}

export async function fetchUserDocsAndGovernance(
  userId: string,
  classIds: string[]
): Promise<UserAndGovernanceBundle> {
  const bundle: UserAndGovernanceBundle = {
    studentNotes: [],
    teacherNotes: [],
    flashcards: [],
    tutorSessions: [],
    tutorMessages: [],
    tutorShares: [],
    speakingRecords: [],
    classAiConsents: [],
    studentAiAcceptances: [],
    aiRuns: [],
    aiReports: [],
    certificates: [],
    aiSettingsPatch: null,
    minAttendancePercentPatch: null,
  };
  if (!supabase) return bundle;

  const [
    tutorSessionRows,
    tutorMessageRows,
    noteRows,
    flashcardRows,
    speakingRows,
    settingsRows,
    { data: tNoteDocs },
    { data: consentRows },
    { data: runRows },
    { data: repRows },
    { data: certRows },
  ] = await Promise.all([
    fetchUserDocsCollection('tutor_session', 300, 300),
    fetchUserDocsCollection('tutor_message', 3000, 1000),
    fetchUserDocsCollection('note', 500, 500),
    fetchUserDocsCollection('flashcard', 500, 500),
    fetchUserDocsCollection('speaking_summary', 300, 300),
    fetchUserDocsCollection('settings', 20, 20),
    supabase
      .from('shared_docs')
      .select('*')
      .eq('collection', 'attachment_list')
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
      .limit(200),
    classIds.length > 0
      ? supabase.from('consents').select('*').in('class_id', classIds)
      : supabase.from('consents').select('*').eq('student_id', userId),
    supabase.from('ai_runs').select('*').order('created_at', { ascending: false }).limit(150),
    supabase.from('ai_reports').select('*').order('created_at', { ascending: false }).limit(100),
    supabase.from('certificates').select('*').order('created_at', { ascending: false }).limit(150),
  ]);

  const uDocs = [
    ...tutorSessionRows,
    ...tutorMessageRows,
    ...noteRows,
    ...flashcardRows,
    ...speakingRows,
    ...settingsRows,
  ];

  for (const row of uDocs) {
    const d = (row.data && typeof row.data === 'object' ? row.data : {}) as Record<string, unknown>;
    const resolvedId = resolveUserDocId(row, d);
    if (row.collection === 'note') {
      if (d.kind === 'teacher_note') {
        bundle.teacherNotes.push({ ...(d as unknown as TeacherNoteEntity), id: resolvedId });
      } else {
        bundle.studentNotes.push({ ...(d as unknown as StudentNoteEntity), id: resolvedId });
      }
    } else if (row.collection === 'flashcard') {
      bundle.flashcards.push({ ...(d as unknown as FlashcardEntity), id: resolvedId });
    } else if (row.collection === 'tutor_session') {
      bundle.tutorSessions.push({
        ...(d as unknown as TutorChatSession),
        id: resolvedId,
        ownerId: row.owner_id,
        sharedWithTeacher: Boolean(row.shared_with_teacher_id),
      });
    } else if (row.collection === 'tutor_message') {
      bundle.tutorMessages.push({
        ...(d as unknown as TutorChatMessage),
        id: resolvedId,
        ownerId: row.owner_id,
      });
    } else if (row.collection === 'speaking_summary') {
      bundle.speakingRecords.push({
        ...(d as unknown as SpeakingPracticeRecord),
        id: resolvedId,
        studentId: row.owner_id,
        sharedWithTeacher: Boolean(row.shared_with_teacher_id),
      });
    } else if (row.collection === 'settings') {
      if (d.aiSettings && typeof d.aiSettings === 'object') {
        bundle.aiSettingsPatch = d.aiSettings as Partial<TeacherAiSettings>;
      }
      if (typeof d.minAttendancePercent === 'number') {
        bundle.minAttendancePercentPatch = d.minAttendancePercent;
      }
    }
  }

  bundle.tutorMessages = repairTutorLinks(bundle.tutorSessions, bundle.tutorMessages);

  for (const row of tNoteDocs || []) {
    const d = (row.data && typeof row.data === 'object' ? row.data : {}) as Record<string, unknown>;
    if (d.kind === 'teacher_note') {
      const note = { ...(d as unknown as TeacherNoteEntity), id: row.id };
      if (!bundle.teacherNotes.some((n) => n.id === note.id)) {
        bundle.teacherNotes.push(note);
      }
    }
  }

  for (const c of consentRows || []) {
    const checklist = (c.checklist && typeof c.checklist === 'object' ? c.checklist : {}) as Record<
      string,
      unknown
    >;
    if (c.scope === 'class_teacher') {
      bundle.classAiConsents.push({
        classId: c.class_id,
        enabled: c.enabled,
        teacherChecklist: {
          parentOrSchoolInformed: Boolean(checklist.parentOrSchoolInformed),
          privacyReviewed: Boolean(checklist.privacyReviewed),
          humanOversightAgreed: Boolean(checklist.humanOversightAgreed),
        },
        noticeVersion: String(checklist.noticeVersion || '2026-v3'),
        enabledAt: c.enabled ? c.updated_at : undefined,
        revokedAt: !c.enabled ? c.updated_at : undefined,
        updatedBy: typeof checklist.updatedBy === 'string' ? checklist.updatedBy : undefined,
      });
    } else if (c.scope === 'student_notice' && c.student_id) {
      bundle.studentAiAcceptances.push({
        id: c.id,
        studentId: c.student_id,
        classId: c.class_id,
        noticeVersion: String(checklist.noticeVersion || '2026-v3'),
        acceptedAt: c.created_at,
        revokedAt: !c.enabled ? c.updated_at : undefined,
        featureScopes: Array.isArray((c.features as { scopes?: unknown })?.scopes)
          ? ((c.features as { scopes: StudentAiAcceptance['featureScopes'] }).scopes)
          : ['speakingCoach', 'tutor', 'fotoKata'],
      });
    }
  }

  bundle.aiRuns = (runRows || []).map((r) => ({
    id: r.id,
    feature: r.feature as AiRunEntity['feature'],
    mode: 'server',
    teacherId: r.user_id,
    scope: r.scope,
    classId: r.class_id || undefined,
    pseudonymId: r.pseudonym_id || undefined,
    model: r.model,
    promptVersion: r.prompt_version,
    inputSummary: r.input_summary,
    outputHash: r.output_hash,
    status: r.status,
    errorCode: r.error_code || undefined,
    durationMs: r.duration_ms,
    createdAt: r.created_at,
  }));

  bundle.aiReports = (repRows || []).map((rep) => ({
    id: rep.id,
    targetType: rep.target_type as AiReportEntity['targetType'],
    targetId: rep.target_id,
    targetTitle: rep.target_id,
    reason: rep.reason as AiReportEntity['reason'],
    notes: '',
    reportedBy: rep.reporter_id,
    reporterRole: 'siswa',
    reporterName: 'Pelapor',
    status: rep.status,
    createdAt: rep.created_at,
    resolvedAt: rep.resolved_at || undefined,
  }));

  bundle.certificates = (certRows || []).map((cert) => ({
    id: cert.id,
    studentId: cert.student_id,
    classId: cert.class_id,
    serial: cert.serial,
    issuedAt: cert.issued_at,
    averageScore: cert.average_score,
    grade: cert.grade,
    issuedBy: cert.issued_by,
  }));

  return bundle;
}

export async function upsertUserDocToSupabase(params: {
  id: string;
  ownerId: string;
  collection: 'note' | 'flashcard' | 'settings' | 'tutor_session' | 'tutor_message' | 'speaking_summary';
  data: Json;
  sharedWithTeacherId?: string | null;
}): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('user_docs').upsert(
    {
      id: toPgUuid(params.id),
      owner_id: params.ownerId,
      collection: params.collection,
      data: params.data,
      shared_with_teacher_id: params.sharedWithTeacherId ?? null,
    },
    { onConflict: 'id' }
  );
  if (error) throw new Error(error.message);
}

export async function softDeleteUserDocInSupabase(docId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('user_docs')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', toPgUuid(docId));
  if (error) throw new Error(error.message);
}

export async function upsertConsentToSupabase(params: {
  classId: string;
  studentId?: string | null;
  scope: 'class_teacher' | 'student_notice' | 'tutor_share';
  enabled: boolean;
  features?: Json;
  checklist?: Json;
  updatedBy: string;
}): Promise<void> {
  if (!supabase) return;
  const classUuid = toPgUuid(params.classId);
  if (params.scope === 'class_teacher') {
    await supabase
      .from('classes')
      .update({ ai_student_features: params.enabled })
      .eq('id', classUuid);
    const { data: existing } = await supabase
      .from('consents')
      .select('id')
      .eq('class_id', classUuid)
      .eq('scope', 'class_teacher')
      .is('student_id', null)
      .maybeSingle();
    if (existing?.id) {
      await supabase
        .from('consents')
        .update({
          enabled: params.enabled,
          features: params.features ?? ({} as Json),
          checklist: params.checklist ?? ({} as Json),
          updated_by: params.updatedBy,
        })
        .eq('id', existing.id);
    } else {
      await supabase.from('consents').insert({
        class_id: classUuid,
        student_id: null,
        scope: 'class_teacher',
        enabled: params.enabled,
        features: params.features ?? ({} as Json),
        checklist: params.checklist ?? ({} as Json),
        updated_by: params.updatedBy,
      });
    }
    return;
  }

  const studentUuid = toPgUuid(params.studentId || params.updatedBy);
  const { data: existingStudent } = await supabase
    .from('consents')
    .select('id')
    .eq('class_id', classUuid)
    .eq('student_id', studentUuid)
    .eq('scope', params.scope)
    .maybeSingle();

  if (existingStudent?.id) {
    await supabase
      .from('consents')
      .update({
        enabled: params.enabled,
        features: params.features ?? ({} as Json),
        checklist: params.checklist ?? ({} as Json),
        updated_by: params.updatedBy,
      })
      .eq('id', existingStudent.id);
  } else {
    await supabase.from('consents').insert({
      class_id: classUuid,
      student_id: studentUuid,
      scope: params.scope,
      enabled: params.enabled,
      features: params.features ?? ({} as Json),
      checklist: params.checklist ?? ({} as Json),
      updated_by: params.updatedBy,
    });
  }
}

export async function upsertAiReportToSupabase(
  report: AiReportEntity,
  reporterId: string,
  classId?: string
): Promise<void> {
  if (!supabase) return;
  await supabase.from('ai_reports').upsert(
    {
      id: toPgUuid(report.id),
      reporter_id: reporterId,
      class_id: classId ? toPgUuid(classId) : null,
      target_type: report.targetType,
      target_id: report.targetId,
      reason: report.reason,
      status: report.status,
      resolved_at: report.resolvedAt || null,
    },
    { onConflict: 'id' }
  );
}

export async function upsertCertificateToSupabase(
  cert: CertificateEntity,
  teacherId: string,
  studentName: string,
  className: string
): Promise<void> {
  if (!supabase) return;
  await supabase.from('certificates').upsert(
    {
      id: toPgUuid(cert.id),
      student_id: toPgUuid(cert.studentId),
      class_id: toPgUuid(cert.classId),
      teacher_id: teacherId,
      serial: cert.serial,
      student_name: studentName,
      class_name: className,
      average_score: Math.round(cert.averageScore),
      grade: cert.grade,
      issued_by: cert.issuedBy,
      issued_at: cert.issuedAt,
    },
    { onConflict: 'id' }
  );
}

export async function deleteStudentAiDataSupabase(studentId: string): Promise<void> {
  if (!supabase) return;
  const { data: studentFiles } = await supabase
    .from('files')
    .select('bucket, object_path')
    .eq('owner_id', studentId)
    .eq('bucket', 'class-files');

  for (const f of studentFiles || []) {
    await deletePrivateFile(`${f.bucket}:${f.object_path}`, 'class-files');
  }

  await Promise.all([
    supabase
      .from('user_docs')
      .delete()
      .eq('owner_id', studentId)
      .in('collection', ['tutor_session', 'tutor_message', 'speaking_summary']),
    supabase
      .from('consents')
      .delete()
      .eq('student_id', studentId)
      .in('scope', ['student_notice', 'tutor_share']),
  ]);
}
