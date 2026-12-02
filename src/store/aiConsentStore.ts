import { nowDateTimeStr, todayStr } from '../lib/date';
import { createUniqueId } from '../lib/id';
import { deterministicHash } from '../services/ai/cache';
import { getMediaRepo } from './live';
import { getDbSnapshot, persistDb } from './persistence';
import { sendChatMessage } from './chat';
import { isSupabaseConfigured } from '../lib/supabase/client';
import { deleteStudentAiDataSupabase } from '../lib/supabase/repos/userDocsRepo';
import type {
  AiConsentAuditEvent,
  ClassAiConsent,
  ClassEntity,
  NotificationEntity,
  StudentAiAcceptance,
  StudentAiFeatureKey,
  StudentAiUsageCounter,
} from './types';

export const AI_NOTICE_VERSION = '2026-v3';

export const STUDENT_DAILY_LIMITS: Record<StudentAiFeatureKey, number> = {
  speakingCoach: 20,
  tutor: 40,
  fotoKata: 10,
};

export const CLASS_DAILY_STUDENT_AI_CAP = 250;

export function requiresParentOrSchoolConsent(educationLevel?: string): boolean {
  if (!educationLevel) return true;
  return !['mahasiswa', 'dewasa', 'general'].includes(educationLevel);
}

export function buildStudentPseudonym(studentId: string, classId = 'global'): string {
  return `stu-${deterministicHash(`${studentId}:${classId}:hanly-v3`).slice(0, 8)}`;
}

export function getClassAiConsent(classId: string): ClassAiConsent {
  const db = getDbSnapshot();
  const existing = (db.classAiConsents || []).find((c) => c.classId === classId);
  if (existing) return existing;
  const cls = db.classes.find((c) => c.id === classId);
  const defaultEnabled = db.aiSettings?.enabled !== false && (cls ? cls.aiStudentFeatures !== false : true);
  return {
    classId,
    enabled: defaultEnabled,
    teacherChecklist: {
      parentOrSchoolInformed: defaultEnabled,
      privacyReviewed: defaultEnabled,
      humanOversightAgreed: defaultEnabled,
    },
    noticeVersion: AI_NOTICE_VERSION,
  };
}

export function saveClassAiConsent(
  cls: Pick<ClassEntity, 'id' | 'educationLevel' | 'code'>,
  nextConsent: Omit<ClassAiConsent, 'classId' | 'noticeVersion'>,
  teacherName = 'Pengajar'
): ClassAiConsent {
  if (nextConsent.enabled) {
    const needSchool = requiresParentOrSchoolConsent(cls.educationLevel);
    if (
      !nextConsent.teacherChecklist.privacyReviewed ||
      !nextConsent.teacherChecklist.humanOversightAgreed ||
      (needSchool && !nextConsent.teacherChecklist.parentOrSchoolInformed)
    ) {
      throw new Error(
        needSchool
          ? 'Lengkapi seluruh kotak persetujuan termasuk informasi sekolah/orang tua sebelum mengaktifkan AI siswa.'
          : 'Lengkapi daftar periksa privasi dan pengawasan pengajar sebelum mengaktifkan AI siswa.'
      );
    }
  }

  const db = getDbSnapshot();
  const now = nowDateTimeStr();
  const record: ClassAiConsent = {
    classId: cls.id,
    enabled: nextConsent.enabled,
    teacherChecklist: { ...nextConsent.teacherChecklist },
    noticeVersion: AI_NOTICE_VERSION,
    enabledAt: nextConsent.enabled ? nextConsent.enabledAt || now : undefined,
    revokedAt: !nextConsent.enabled ? now : undefined,
    updatedBy: teacherName,
  };

  const prevList = (db.classAiConsents || []).filter((c) => c.classId !== cls.id);
  const audit: AiConsentAuditEvent = {
    id: createUniqueId('caudit'),
    action: nextConsent.enabled ? 'class_enabled' : 'class_revoked',
    classId: cls.id,
    actorRole: 'guru',
    actorLabel: teacherName,
    details: nextConsent.enabled
      ? `Mengaktifkan fitur AI untuk siswa pada kelas ${cls.code}`
      : `Menarik izin fitur AI untuk siswa pada kelas ${cls.code}`,
    createdAt: now,
  };

  persistDb({
    ...db,
    classAiConsents: [record, ...prevList],
    aiConsentAudit: [audit, ...(db.aiConsentAudit || [])].slice(0, 120),
  });
  return record;
}

export function revokeClassAiConsent(
  cls: Pick<ClassEntity, 'id' | 'educationLevel' | 'code'>,
  teacherName = 'Pengajar'
) {
  const cur = getClassAiConsent(cls.id);
  return saveClassAiConsent(
    cls,
    {
      ...cur,
      enabled: false,
      revokedAt: nowDateTimeStr(),
    },
    teacherName
  );
}

export function getStudentClassesEnabledForFeature(
  studentId: string,
  _feature?: StudentAiFeatureKey
): ClassEntity[] {
  const db = getDbSnapshot();
  if (db.aiSettings?.enabled === false) return [];
  const enrolled = db.classes.filter((c) => c.studentIds.includes(studentId));
  return enrolled.filter((cls) => getClassAiConsent(cls.id).enabled);
}

export function getStudentAiAcceptance(studentId: string, classId: string): StudentAiAcceptance | null {
  const db = getDbSnapshot();
  const acc = (db.studentAiAcceptances || []).find(
    (a) => a.studentId === studentId && a.classId === classId && !a.revokedAt
  );
  if (!acc || acc.noticeVersion !== AI_NOTICE_VERSION) return null;
  return acc;
}

export function acceptStudentAiNotice(
  studentId: string,
  classId: string,
  featureScopes: StudentAiFeatureKey[] = ['speakingCoach', 'tutor', 'fotoKata']
): StudentAiAcceptance {
  const db = getDbSnapshot();
  const now = nowDateTimeStr();
  const entry: StudentAiAcceptance = {
    id: createUniqueId('stacc'),
    studentId,
    classId,
    noticeVersion: AI_NOTICE_VERSION,
    acceptedAt: now,
    featureScopes,
  };
  const rest = (db.studentAiAcceptances || []).filter(
    (a) => !(a.studentId === studentId && a.classId === classId)
  );
  const audit: AiConsentAuditEvent = {
    id: createUniqueId('caudit'),
    action: 'student_accepted',
    classId,
    actorRole: 'siswa',
    actorLabel: buildStudentPseudonym(studentId, classId),
    details: 'Siswa menyetujui pemberitahuan privasi fitur AI versi terbaru',
    createdAt: now,
  };
  persistDb({
    ...db,
    studentAiAcceptances: [entry, ...rest],
    aiConsentAudit: [audit, ...(db.aiConsentAudit || [])].slice(0, 120),
  });
  return entry;
}

export function revokeStudentAiAcceptance(studentId: string, classId?: string): void {
  const db = getDbSnapshot();
  const now = nowDateTimeStr();
  const nextAcceptances = (db.studentAiAcceptances || []).map((a) =>
    a.studentId === studentId && (!classId || a.classId === classId)
      ? { ...a, revokedAt: now }
      : a
  );
  const audit: AiConsentAuditEvent = {
    id: createUniqueId('caudit'),
    action: 'student_revoked',
    classId,
    actorRole: 'siswa',
    actorLabel: buildStudentPseudonym(studentId, classId || 'global'),
    details: 'Siswa menarik kembali persetujuan fitur AI pribadi',
    createdAt: now,
  };
  persistDb({
    ...db,
    studentAiAcceptances: nextAcceptances,
    aiConsentAudit: [audit, ...(db.aiConsentAudit || [])].slice(0, 120),
  });
}

export async function deleteMyAiData(studentId: string): Promise<{ deletedMediaCount: number; deletedRunsCount: number }> {
  const db = getDbSnapshot();
  const mediaRepo = getMediaRepo();
  const studentSpeaking = (db.speakingRecords || []).filter((r) => r.studentId === studentId);
  let deletedMediaCount = 0;

  for (const rec of studentSpeaking) {
    if (rec.audioMediaKey) {
      await mediaRepo.remove(rec.audioMediaKey).catch(() => {});
      deletedMediaCount += 1;
    }
  }

  const pseudoPrefixes = new Set([
    buildStudentPseudonym(studentId, 'global'),
    ...db.classes.map((c) => buildStudentPseudonym(studentId, c.id)),
  ]);

  const beforeRuns = (db.aiRuns || []).length;
  const remainingRuns = (db.aiRuns || []).filter(
    (r) => !r.pseudonymId || !pseudoPrefixes.has(r.pseudonymId)
  );
  const deletedRunsCount = beforeRuns - remainingRuns.length;

  const now = nowDateTimeStr();
  const nextAcceptances = (db.studentAiAcceptances || []).map((a) =>
    a.studentId === studentId ? { ...a, revokedAt: now, deletedAt: now } : a
  );

  const removedSessionIds = new Set(
    (db.tutorSessions || []).filter((s) => s.ownerId === studentId).map((s) => s.id)
  );

  const audit: AiConsentAuditEvent = {
    id: createUniqueId('caudit'),
    action: 'student_deleted_data',
    actorRole: 'siswa',
    actorLabel: buildStudentPseudonym(studentId, 'global'),
    details: `Siswa menghapus data AI (${studentSpeaking.length} ringkasan ucapan, ${deletedMediaCount} rekaman audio, ${removedSessionIds.size} sesi chat, ${deletedRunsCount} log)`,
    createdAt: now,
  };

  persistDb({
    ...db,
    speakingRecords: (db.speakingRecords || []).filter((r) => r.studentId !== studentId),
    tutorShares: (db.tutorShares || []).filter((t) => t.studentId !== studentId),
    tutorSessions: (db.tutorSessions || []).filter((s) => s.ownerId !== studentId),
    tutorMessages: (db.tutorMessages || []).filter((m) => m.ownerId !== studentId && !removedSessionIds.has(m.sessionId)),
    studentAiUsage: (db.studentAiUsage || []).filter((u) => u.studentId !== studentId),
    aiRuns: remainingRuns,
    studentAiAcceptances: nextAcceptances,
    aiConsentAudit: [audit, ...(db.aiConsentAudit || [])].slice(0, 120),
  });

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(`hanly.tutor.history.${studentId}`);
    } catch {}
  }

  if (isSupabaseConfigured) {
    await deleteStudentAiDataSupabase(studentId).catch(() => {});
  }

  return { deletedMediaCount, deletedRunsCount };
}

export function getStudentDailyUsage(studentId: string, date = todayStr()): StudentAiUsageCounter {
  const db = getDbSnapshot();
  const found = (db.studentAiUsage || []).find((u) => u.studentId === studentId && u.date === date);
  if (found) {
    return {
      ...found,
      fotoKata: found.fotoKata ?? 0,
    };
  }
  return {
    studentId,
    date,
    speakingCoach: 0,
    tutor: 0,
    fotoKata: 0,
  };
}

export function checkAndIncrementStudentQuota(
  studentId: string,
  feature: StudentAiFeatureKey,
  classId?: string
): { allowed: boolean; remaining: number; limit: number; reason?: string } {
  const db = getDbSnapshot();
  if (db.aiSettings?.enabled === false) {
    return {
      allowed: false,
      remaining: 0,
      limit: STUDENT_DAILY_LIMITS[feature],
      reason: 'Layanan AI dinonaktifkan sementara oleh pengajar.',
    };
  }

  const enrolled = db.classes.filter((c) => c.studentIds.includes(studentId));
  const enabledClasses = getStudentClassesEnabledForFeature(studentId, feature);

  let targetScope = 'global';
  let classIdForCap: string | undefined;

  if (enrolled.length > 0) {
    const resolvedClassId =
      classId && enabledClasses.some((c) => c.id === classId)
        ? classId
        : enabledClasses[0]?.id;

    if (!resolvedClassId) {
      return {
        allowed: false,
        remaining: 0,
        limit: STUDENT_DAILY_LIMITS[feature],
        reason: 'Fitur AI untuk siswa sedang dinonaktifkan oleh pengajar kelasmu.',
      };
    }
    targetScope = resolvedClassId;
    classIdForCap = resolvedClassId;
  }

  if (!getStudentAiAcceptance(studentId, targetScope)) {
    return {
      allowed: false,
      remaining: 0,
      limit: STUDENT_DAILY_LIMITS[feature],
      reason: 'Persetujuan privasi siswa belum disetujui untuk fitur ini.',
    };
  }

  const today = todayStr();
  const usage = getStudentDailyUsage(studentId, today);
  const limit = STUDENT_DAILY_LIMITS[feature];

  const usedCount = usage[feature] ?? 0;
  if (usedCount >= limit) {
    return {
      allowed: false,
      remaining: 0,
      limit,
      reason: `Kuota harian fitur ini (${limit}x/hari) telah tercapai. Lanjutkan besok.`,
    };
  }

  if (classIdForCap) {
    const classStudentRunsToday = (db.aiRuns || []).filter(
      (r) =>
        r.scope === 'siswa' &&
        r.classId === classIdForCap &&
        r.createdAt.startsWith(today) &&
        r.status === 'success'
    ).length;
    if (classStudentRunsToday >= CLASS_DAILY_STUDENT_AI_CAP) {
      return {
        allowed: false,
        remaining: 0,
        limit,
        reason: 'Batas pemakaian AI harian tingkat kelas telah tercapai hari ini.',
      };
    }
  }

  const nextFeatureCount = usedCount + 1;
  const updatedUsage: StudentAiUsageCounter = {
    ...usage,
    [feature]: nextFeatureCount,
  };
  const rest = (db.studentAiUsage || []).filter(
    (u) => !(u.studentId === studentId && u.date === today)
  );
  persistDb({
    ...db,
    studentAiUsage: [updatedUsage, ...rest].slice(0, 60),
  });

  return {
    allowed: true,
    remaining: Math.max(0, limit - nextFeatureCount),
    limit,
  };
}

export async function purgeExpiredSpeakingData(nowMs = Date.now()): Promise<number> {
  const mediaRepo = getMediaRepo();
  const deletedKeys = await mediaRepo.purgeExpired(nowMs).catch(() => []);
  const db = getDbSnapshot();
  const before = db.speakingRecords || [];
  let changed = false;
  const next = before.map((rec) => {
    if (rec.audioMediaKey && rec.audioExpiresAtMs && rec.audioExpiresAtMs <= nowMs) {
      changed = true;
      return { ...rec, audioMediaKey: undefined, audioExpiresAtMs: undefined };
    }
    return rec;
  });
  if (changed) {
    persistDb({ ...db, speakingRecords: next });
  }
  return deletedKeys.length;
}

export function requestClassAiActivation(
  student: { id: string; name: string },
  featureTitle: string
): { classCode: string; sent: boolean } {
  const db = getDbSnapshot();
  const enrolled = db.classes.filter((c) => c.studentIds.includes(student.id));
  const targetCls = enrolled[0] || db.classes[0];
  const classCode = targetCls?.code || 'Kelas Binaan';
  const now = nowDateTimeStr();

  const notif: NotificationEntity = {
    id: createUniqueId('notif-ai-req'),
    audience: { role: 'guru', classIds: targetCls ? [targetCls.id] : [] },
    title: `Permintaan Aktivasi AI (${classCode})`,
    body: `${student.name} meminta Laoshi mengaktifkan fitur ${featureTitle} untuk kelas ${classCode}.`,
    type: 'kelas',
    link: '/guru/kelas',
    createdAt: now,
    readBy: [],
  };

  persistDb({
    ...db,
    notifications: [notif, ...(db.notifications || [])].slice(0, 120),
  });

  sendChatMessage({
    threadId: student.id,
    senderRole: 'siswa',
    senderId: student.id,
    type: 'text',
    text: `Halo Laoshi, saya ingin berlatih menggunakan ${featureTitle} di kelas ${classCode}. Mohon bantuannya untuk mengaktifkan fitur AI kelas ya.`,
  });

  return { classCode, sent: true };
}
