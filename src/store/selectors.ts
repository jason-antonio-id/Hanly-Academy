import {
  AgendaEntity,
  AttemptEntity,
  ClassEntity,
  HanlyDatabase,
  NotificationEntity,
  QuestionGradeOverride,
  QuizEntity,
  StudentEntity,
  TargetSpec,
} from './types';
import { toLocalDateStr, parseLocalDate, todayStr, addDays } from '../lib/date';
import { dedupeById } from '../lib/id';

/**
 * Strips persisted inactive target lists according to TargetSpec rules:
 * - 'all' => classIds=[], studentIds=[]
 * - 'classes' => studentIds=[]
 * - 'students' => classIds=[]
 */
export function normalizeTargetSpec(
  target?: Partial<TargetSpec>,
  legacyClassIds?: string[],
  legacyStudentIds?: string[]
): TargetSpec {
  const mode: TargetSpec['mode'] =
    target?.mode ||
    (legacyClassIds && legacyClassIds.length > 0
      ? 'classes'
      : legacyStudentIds && legacyStudentIds.length > 0
      ? 'students'
      : 'all');

  if (mode === 'all') {
    return { mode: 'all', classIds: [], studentIds: [] };
  }
  if (mode === 'classes') {
    const classIds = Array.from(new Set(target?.classIds?.length ? target.classIds : legacyClassIds || []));
    return { mode: 'classes', classIds, studentIds: [] };
  }
  const studentIds = Array.from(new Set(target?.studentIds?.length ? target.studentIds : legacyStudentIds || []));
  return { mode: 'students', classIds: [], studentIds };
}

/**
 * Canonical single visibility rule across all student-facing views.
 * - mode 'all': visible to all students (including newly registered ones)
 * - mode 'classes': visible if student is currently enrolled in at least one target class
 * - mode 'students': visible if student.id is in target.studentIds
 */
export function isVisibleTo(
  target: TargetSpec | undefined,
  student: StudentEntity | null | undefined,
  db: Pick<HanlyDatabase, 'classes'>
): boolean {
  if (!student || !target) return false;
  if (target.mode === 'all') return true;
  if (target.mode === 'classes') {
    const classIds = target.classIds || [];
    if (classIds.length === 0) return false;
    return db.classes.some(
      (c) => classIds.includes(c.id) && c.studentIds.includes(student.id)
    );
  }
  if (target.mode === 'students') {
    const studentIds = target.studentIds || [];
    return studentIds.includes(student.id);
  }
  return false;
}

/**
 * Checks whether an AgendaEntity is visible to a student using the single visibility rule.
 */
export function isAgendaVisibleToStudent(
  agenda: AgendaEntity,
  student: StudentEntity | null | undefined,
  db: Pick<HanlyDatabase, 'classes'>
): boolean {
  if (!student) return false;
  const effectiveTarget = agenda.target
    ? agenda.target
    : normalizeTargetSpec(undefined, agenda.classIds, agenda.participantIds);
  return isVisibleTo(effectiveTarget, student, db);
}

function toEpochMs(val?: string): number | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (trimmed.includes('T')) {
    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? null : parsed.getTime();
  }
  const spaceParts = trimmed.split(/\s+/);
  if (/^\d{4}-\d{2}-\d{2}$/.test(spaceParts[0])) {
    const d = parseLocalDate(spaceParts[0]);
    if (spaceParts[1]) {
      const [hh, mm] = spaceParts[1].replace('.', ':').split(':').map((n) => parseInt(n, 10) || 0);
      d.setHours(hh, mm, 0, 0);
    }
    return d.getTime();
  }
  if (/^\d{2}[:.]\d{2}$/.test(trimmed)) {
    const d = parseLocalDate(todayStr());
    const [hh, mm] = trimmed.replace('.', ':').split(':').map((n) => parseInt(n, 10) || 0);
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  }
  return null;
}

/**
 * Dynamic notification visibility resolver (A4).
 * - mode 'all' ({ role: 'siswa', all: true }): any current or newly registered student sees it.
 * - mode 'classes' ({ role: 'siswa', classIds }): resolves from current class membership AND
 *   requires notification createdAt >= student's join date for that class.
 * - mode 'students' ({ role: 'siswa', studentIds }): resolves by student ID.
 */
export function isNotificationVisibleTo(
  notif: NotificationEntity,
  userRole: 'siswa' | 'guru',
  currentStudent: StudentEntity | null | undefined,
  db: Pick<HanlyDatabase, 'classes'>
): boolean {
  if (userRole === 'guru') {
    return notif.audience.role === 'guru' || notif.audience.role === 'all';
  }
  if (notif.audience.role === 'guru') return false;
  if (!currentStudent) return false;

  if (notif.audience.all || notif.audience.role === 'all') {
    return true;
  }

  if (notif.audience.classIds && notif.audience.classIds.length > 0) {
    const notifMs = toEpochMs(notif.createdAt);
    return db.classes.some((c) => {
      if (!notif.audience.classIds!.includes(c.id)) return false;
      if (!c.studentIds.includes(currentStudent.id)) return false;
      const joinedAtStr = currentStudent.joinedClassAt?.[c.id];
      if (!joinedAtStr || notifMs === null) return true;
      const joinedMs = toEpochMs(joinedAtStr);
      if (joinedMs === null) return true;
      return notifMs >= joinedMs;
    });
  }

  if (notif.audience.studentIds && notif.audience.studentIds.length > 0) {
    return notif.audience.studentIds.includes(currentStudent.id);
  }

  return false;
}

/**
 * Expands direct agendas and active recurring class sessions within [startDateStr, endDateStr].
 * Handles month and year boundaries cleanly using local Date arithmetic.
 */
export function expandAgendasInRange(
  db: Pick<HanlyDatabase, 'agendas' | 'classes' | 'teacherProfile'>,
  startDateStr: string,
  endDateStr: string
): AgendaEntity[] {
  const cancelledIds = new Set(db.agendas.filter((a) => a.cancelled).map((a) => a.id));
  const activeDirect = db.agendas.filter((a) => !a.cancelled);
  const generatedRecurring: AgendaEntity[] = [];

  const cursor = parseLocalDate(startDateStr);
  const endDate = parseLocalDate(endDateStr);
  if (!isNaN(cursor.getTime()) && !isNaN(endDate.getTime())) {
    while (cursor <= endDate) {
      const dStr = toLocalDateStr(cursor);
      const dayOfWeek = cursor.getDay();

      db.classes.forEach((cls: ClassEntity) => {
        if (cls.status !== 'aktif' || cls.cancelled) return;
        if (cls.recurrence?.startDate && dStr < cls.recurrence.startDate) return;
        if (cls.recurrence?.until && dStr > cls.recurrence.until) return;
        if (cls.recurrence?.days?.includes(dayOfWeek)) {
          const recId = `rec-${cls.id}-${dStr}`;
          if (cancelledIds.has(recId)) return;
          const exists = db.agendas.some(
            (a) => a.date === dStr && a.classIds.includes(cls.id) && a.type === 'live'
          );
          if (!exists) {
            generatedRecurring.push({
              id: recId,
              type: 'live',
              title: `Kelas ${cls.code}: ${cls.name}`,
              date: dStr,
              start: cls.recurrence.start || '14:00',
              end: cls.recurrence.end || '16:00',
              classIds: [cls.id],
              participantIds: [...cls.studentIds],
              target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
              meetingLink: cls.meetingLink,
              topic: 'Sesi Pembelajaran Tatap Muka Terjadwal',
              notes: 'Pertemuan reguler sesuai kurikulum silabus HSK',
              attachments: [],
              createdBy: db.teacherProfile?.name || 'Pengajar',
            });
          }
        }
      });

      cursor.setDate(cursor.getDate() + 1);
    }
  }

  return dedupeById([...activeDirect, ...generatedRecurring]);
}

export function getAgendaRecipientCount(agenda: AgendaEntity, db: Pick<HanlyDatabase, 'students' | 'classes'>): number {
  const target = agenda.target || normalizeTargetSpec(undefined, agenda.classIds, agenda.participantIds);
  if (target.mode === 'all') return db.students.length;
  if (target.mode === 'classes') {
    const ids = new Set<string>();
    db.classes.filter((c) => target.classIds.includes(c.id)).forEach((c) => c.studentIds.forEach((id) => ids.add(id)));
    return ids.size;
  }
  return target.studentIds.length;
}

import { isQuestionAnswerCorrect } from './analytics';
import type { QuizAnswerValue } from './types';

/**
 * Pure quiz scoring calculation without double counting.
 * Supports multiple_choice, arrange_words, pinyin_type, and listening.
 */
export function computeQuizScore(
  quiz: Pick<QuizEntity, 'questions'>,
  answers: Record<number, QuizAnswerValue>,
  questionOverrides?: Record<number, QuestionGradeOverride>
): {
  score: number;
  totalPoints: number;
  percentage: number;
  sectionStats: NonNullable<AttemptEntity['sectionStats']>;
} {
  let totalPoints = 0;
  let earnedPoints = 0;
  const sectionStats: NonNullable<AttemptEntity['sectionStats']> = {
    mendengar: { correct: 0, total: 0 },
    membaca: { correct: 0, total: 0 },
    menulis: { correct: 0, total: 0 },
  };

  quiz.questions.forEach((q, idx) => {
    const qPoints = q.points ?? 10;
    totalPoints += qPoints;
    const override = questionOverrides?.[idx];
    const isCorrect = override ? override.isCorrect : isQuestionAnswerCorrect(q, answers[idx]);
    const secKey = (q.section?.toLowerCase() || 'membaca') as keyof typeof sectionStats;
    if (sectionStats[secKey]) {
      sectionStats[secKey]!.total += 1;
      if (isCorrect) sectionStats[secKey]!.correct += 1;
    }
    if (isCorrect) {
      earnedPoints += qPoints;
    }
  });

  const percentage = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  return { score: earnedPoints, totalPoints, percentage, sectionStats };
}

export function getStudentAttendanceStats(
  studentId: string,
  db: Pick<HanlyDatabase, 'attendance' | 'classes'>,
  classId?: string
): { hadir: number; izin: number; alpa: number; belum: number; totalMarked: number; percentage: number } {
  const records = (db.attendance || []).filter(
    (r) => r.studentId === studentId && (!classId || r.classId === classId)
  );
  const hadir = records.filter((r) => r.status === 'hadir').length;
  const izin = records.filter((r) => r.status === 'izin').length;
  const alpa = records.filter((r) => r.status === 'alpa').length;
  const belum = records.filter((r) => r.status === 'belum').length;
  const counted = hadir + izin + alpa;
  const percentage = counted > 0 ? Math.round((hadir / counted) * 100) : 100;
  return { hadir, izin, alpa, belum, totalMarked: counted, percentage };
}

export interface ClassSessionInfo {
  date: string;
  start: string;
  end: string;
  title: string;
  agendaId?: string;
  type: AgendaEntity['type'];
}

/**
 * Returns only the dates and session metadata scheduled for a specific class
 * within [startDateStr, endDateStr], combining recurring class schedule and direct class agendas.
 */
export function getClassSessionsInRange(
  db: Pick<HanlyDatabase, 'agendas' | 'classes' | 'teacherProfile'>,
  classId: string,
  startDateStr: string,
  endDateStr: string
): ClassSessionInfo[] {
  if (!classId) return [];
  const expanded = expandAgendasInRange(db, startDateStr, endDateStr);
  const byDate = new Map<string, ClassSessionInfo>();

  expanded.forEach((a) => {
    if (a.cancelled) return;
    if (a.type === 'tugas') return;
    const belongsToClass =
      a.classIds.includes(classId) || Boolean(a.target?.classIds?.includes(classId));
    if (!belongsToClass) return;

    const existing = byDate.get(a.date);
    if (!existing || (existing.type !== 'live' && a.type === 'live')) {
      byDate.set(a.date, {
        date: a.date,
        start: a.start,
        end: a.end,
        title: a.title,
        agendaId: a.id,
        type: a.type,
      });
    }
  });

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Selects the best default session date from a sorted list of class sessions:
 * preferredDate -> referenceToday -> most recent session <= referenceToday -> earliest upcoming session.
 */
export function pickDefaultSessionDate(
  sessions: ClassSessionInfo[],
  preferredDate?: string,
  referenceToday: string = todayStr()
): string {
  if (sessions.length === 0) return '';
  if (preferredDate && sessions.some((s) => s.date === preferredDate)) {
    return preferredDate;
  }
  if (sessions.some((s) => s.date === referenceToday)) {
    return referenceToday;
  }
  const pastOrToday = sessions.filter((s) => s.date <= referenceToday);
  if (pastOrToday.length > 0) {
    return pastOrToday[pastOrToday.length - 1].date;
  }
  return sessions[0].date;
}

export interface RoomSessionResolution {
  agenda: AgendaEntity;
  cls: ClassEntity | null;
}

/**
 * Resolves a Ruang Kelas route param (`agendaId`, `rec-<classId>-<YYYY-MM-DD>`, or `live-<classId>`)
 * across direct agendas, arbitrary calendar dates, and class live entries so both Guru and Siswa
 * never hit "Sesi Kelas Tidak Ditemukan" when entering from Calendar or Kelas screens.
 */
export function resolveRoomSession(
  db: Pick<HanlyDatabase, 'agendas' | 'classes' | 'teacherProfile'>,
  rawAgendaId?: string,
  referenceToday: string = todayStr()
): RoomSessionResolution | null {
  if (!rawAgendaId) return null;

  const teacherName = db.teacherProfile?.name || 'Pengajar';
  const strippedLive = rawAgendaId.startsWith('live-') ? rawAgendaId.slice(5) : rawAgendaId;

  const direct = db.agendas.find(
    (a) => a.id === rawAgendaId || a.id === strippedLive
  );
  if (direct) {
    const cls = db.classes.find((c) => direct.classIds.includes(c.id)) || null;
    return { agenda: direct, cls };
  }

  const recMatch = /^rec-(.+)-(\d{4}-\d{2}-\d{2})$/.exec(rawAgendaId);
  if (recMatch) {
    const [, classId, dateStr] = recMatch;
    const expanded = expandAgendasInRange(db, dateStr, dateStr).find(
      (a) => a.id === rawAgendaId
    );
    const cls = db.classes.find((c) => c.id === classId) || null;
    if (expanded) {
      return { agenda: expanded, cls };
    }
    const existingForDay = db.agendas.find(
      (a) => a.date === dateStr && a.classIds.includes(classId)
    );
    if (existingForDay) {
      return { agenda: existingForDay, cls };
    }
    if (cls) {
      return {
        agenda: {
          id: rawAgendaId,
          type: 'live',
          title: `Kelas ${cls.code}: ${cls.name}`,
          date: dateStr,
          start: cls.recurrence?.start || '14:00',
          end: cls.recurrence?.end || '16:00',
          classIds: [cls.id],
          participantIds: [...cls.studentIds],
          target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
          meetingLink: cls.meetingLink,
          topic: 'Sesi Pembelajaran Tatap Muka Terjadwal',
          notes: cls.cancelReason
            ? `Catatan kelas: ${cls.cancelReason}`
            : 'Pertemuan reguler sesuai kurikulum silabus HSK',
          attachments: [],
          createdBy: teacherName,
          cancelled: Boolean(cls.cancelled),
          cancelReason: cls.cancelReason,
        },
        cls,
      };
    }
  }

  if (rawAgendaId.startsWith('live-')) {
    const classId = rawAgendaId.slice(5);
    const cls = db.classes.find((c) => c.id === classId) || null;
    if (!cls) return null;

    const rangeStart = cls.recurrence?.startDate || toLocalDateStr(addDays(referenceToday, -14));
    const rangeEnd = cls.recurrence?.until || toLocalDateStr(addDays(referenceToday, 45));
    const sessions = getClassSessionsInRange(db, cls.id, rangeStart, rangeEnd);
    const pickedDate =
      pickDefaultSessionDate(sessions, referenceToday, referenceToday) ||
      cls.recurrence?.startDate ||
      referenceToday;

    const matchingDirect = db.agendas.find(
      (a) => !a.cancelled && a.classIds.includes(cls.id) && a.date === pickedDate
    );
    if (matchingDirect) {
      return { agenda: matchingDirect, cls };
    }

    const pickedSession = sessions.find((s) => s.date === pickedDate);
    return {
      agenda: {
        id: rawAgendaId,
        type: 'live',
        title: `Kelas ${cls.code}: ${cls.name}`,
        date: pickedDate,
        start: pickedSession?.start || cls.recurrence?.start || '14:00',
        end: pickedSession?.end || cls.recurrence?.end || '16:00',
        classIds: [cls.id],
        participantIds: [...cls.studentIds],
        target: { mode: 'classes', classIds: [cls.id], studentIds: [] },
        meetingLink: cls.meetingLink,
        topic: 'Sesi Pembelajaran Tatap Muka Online',
        notes: 'Sesi terjadwal kelas bimbingan resmi',
        attachments: [],
        createdBy: teacherName,
        cancelled: Boolean(cls.cancelled),
        cancelReason: cls.cancelReason,
      },
      cls,
    };
  }

  return null;
}

export interface SessionTileItem {
  num: number;
  date: string;
  start: string;
  end: string;
  title: string;
  agendaId?: string;
  hasDot: boolean;
}

export function buildClassSessionTiles(
  db: Pick<HanlyDatabase, 'agendas' | 'classes' | 'teacherProfile'>,
  resolvedClass: ClassEntity | null,
  currentAgenda: AgendaEntity | null,
  referenceToday: string = todayStr()
): SessionTileItem[] {
  const totalSessionsCount = Math.max(1, resolvedClass?.progress?.total || 12);
  const currentSessionIndex = Math.min(
    totalSessionsCount,
    Math.max(1, resolvedClass?.progress?.done || 1)
  );
  const startTime = resolvedClass?.recurrence?.start || currentAgenda?.start || '14:00';
  const endTime = resolvedClass?.recurrence?.end || currentAgenda?.end || '16:00';

  const rangeStart =
    resolvedClass?.recurrence?.startDate ||
    toLocalDateStr(addDays(referenceToday, -14));
  const maxDefaultEnd = toLocalDateStr(addDays(rangeStart, 180));
  const rawUntil = resolvedClass?.recurrence?.until;
  const rangeEnd = rawUntil && rawUntil >= rangeStart
    ? rawUntil < maxDefaultEnd
      ? rawUntil
      : maxDefaultEnd
    : maxDefaultEnd;

  const scheduled = resolvedClass?.id
    ? getClassSessionsInRange(db, resolvedClass.id, rangeStart, rangeEnd)
    : [];

  const anchorDate =
    resolvedClass?.recurrence?.startDate ||
    scheduled[0]?.date ||
    currentAgenda?.date ||
    referenceToday;

  const tiles: SessionTileItem[] = [];
  for (let i = 1; i <= totalSessionsCount; i++) {
    const matched = scheduled[i - 1];
    const fallbackDate = toLocalDateStr(addDays(anchorDate, (i - 1) * 3));
    const clampedFallback =
      rawUntil && fallbackDate > rawUntil ? rawUntil : fallbackDate;
    const sessDate =
      matched?.date ||
      (i === currentSessionIndex && currentAgenda ? currentAgenda.date : clampedFallback);

    tiles.push({
      num: i,
      date: sessDate,
      start: matched?.start || startTime,
      end: matched?.end || endTime,
      agendaId: matched?.agendaId,
      title:
        i === currentSessionIndex && currentAgenda?.topic
          ? currentAgenda.topic
          : matched?.title || `Pertemuan ${i} · ${resolvedClass?.level || 'HSK'}`,
      hasDot: i >= currentSessionIndex,
    });
  }
  return tiles;
}
