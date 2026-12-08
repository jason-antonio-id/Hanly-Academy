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
import { toLocalDateStr, parseLocalDate, todayStr } from '../lib/date';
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
  student: Pick<StudentEntity, 'id'> | null | undefined,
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
  student: Pick<StudentEntity, 'id'> | null | undefined,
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
  currentStudent: Pick<StudentEntity, 'id' | 'joinedClassAt'> | null | undefined,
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
function isExcludedByLinkedClass(agenda: AgendaEntity, classes: ClassEntity[]): boolean {
  if (agenda.type !== 'live' || agenda.classIds.length === 0) return false;
  const linked = classes.filter((c) => agenda.classIds.includes(c.id));
  if (linked.length === 0) return false;
  if (linked.every((c) => c.cancelled)) return true;
  const dayOfWeek = parseLocalDate(agenda.date).getDay();
  return linked.some(
    (c) =>
      c.recurrence?.excludedDates?.includes(agenda.date) ||
      c.recurrence?.excludedWeekdays?.some(
        (ew) => ew.weekday === dayOfWeek && agenda.date >= ew.fromDate
      )
  );
}

export function expandAgendasInRange(
  db: Pick<HanlyDatabase, 'agendas' | 'classes' | 'teacherProfile'>,
  startDateStr: string,
  endDateStr: string
): AgendaEntity[] {
  const cancelledIds = new Set(db.agendas.filter((a) => a.cancelled).map((a) => a.id));
  const activeDirect = db.agendas.filter(
    (a) =>
      !a.cancelled &&
      !isExcludedByLinkedClass(a, db.classes) &&
      a.recurrence?.frequency !== 'daily' &&
      a.recurrence?.frequency !== 'weekly'
  );
  const recurringSeries = db.agendas.filter(
    (a) =>
      !a.cancelled &&
      (a.recurrence?.frequency === 'daily' || a.recurrence?.frequency === 'weekly') &&
      !(
        a.type === 'live' &&
        a.classIds.length > 0 &&
        db.classes.filter((c) => a.classIds.includes(c.id)).every((c) => c.cancelled)
      )
  );
  const generatedRecurring: AgendaEntity[] = [];

  const cursor = parseLocalDate(startDateStr);
  const endDate = parseLocalDate(endDateStr);
  if (!isNaN(cursor.getTime()) && !isNaN(endDate.getTime())) {
    while (cursor <= endDate) {
      const dStr = toLocalDateStr(cursor);
      const dayOfWeek = cursor.getDay();

      recurringSeries.forEach((series) => {
        if (dStr < series.date) return;
        if (series.recurrence?.until && dStr > series.recurrence.until) return;
        if (series.recurrence?.frequency === 'weekly') {
          const allowedDays =
            series.recurrence.weekdays && series.recurrence.weekdays.length > 0
              ? series.recurrence.weekdays
              : [parseLocalDate(series.date).getDay()];
          if (!allowedDays.includes(dayOfWeek)) return;
        }
        if (series.recurrence?.excludedDates?.includes(dStr)) return;
        if (
          series.recurrence?.excludedWeekdays?.some(
            (ew) => ew.weekday === dayOfWeek && dStr >= ew.fromDate
          )
        ) {
          return;
        }
        const virtualId = dStr === series.date ? series.id : `recag-${series.id}-${dStr}`;
        if (cancelledIds.has(virtualId)) return;
        const candidate: AgendaEntity = {
          ...series,
          id: virtualId,
          date: dStr,
          recurrenceSeriesId: series.id,
        };
        if (isExcludedByLinkedClass(candidate, db.classes)) return;
        generatedRecurring.push(candidate);
      });

      db.classes.forEach((cls: ClassEntity) => {
        if (cls.status !== 'aktif' || cls.cancelled) return;
        if (cls.recurrence?.startDate && dStr < cls.recurrence.startDate) return;
        if (cls.recurrence?.until && dStr > cls.recurrence.until) return;
        if (cls.recurrence?.excludedDates?.includes(dStr)) return;
        if (
          cls.recurrence?.excludedWeekdays?.some(
            (ew) => ew.weekday === dayOfWeek && dStr >= ew.fromDate
          )
        ) {
          return;
        }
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

export interface AttemptVisibility {
  canSeeScore: boolean;
  canSeeReview: boolean;
}

export function getAttemptVisibility(
  attempt: Pick<AttemptEntity, 'status' | 'releasedAt'> | null | undefined,
  quiz: Pick<QuizEntity, 'showAnswersAfter'> | null | undefined
): AttemptVisibility {
  if (!attempt || attempt.status === 'berjalan') {
    return { canSeeScore: false, canSeeReview: false };
  }

  const mode = quiz?.showAnswersAfter ?? 'immediately';
  if (mode === 'immediately') {
    return { canSeeScore: true, canSeeReview: true };
  }

  if (mode === 'after-grading') {
    const isReleased = attempt.status === 'dinilai' && Boolean(attempt.releasedAt);
    return {
      canSeeScore: isReleased,
      canSeeReview: isReleased,
    };
  }

  // mode === 'never': student never sees answer keys/review; score is visible once graded/submitted
  return {
    canSeeScore: true,
    canSeeReview: false,
  };
}

export type {
  ClassSessionInfo,
  RoomSessionResolution,
  SessionTileItem,
} from './sessionSelectors';
export {
  computeScheduledSessionCount,
  getEffectiveClassTotalSessions,
  getClassSessionsInRange,
  pickDefaultSessionDate,
  resolveRoomSession,
  buildClassSessionTiles,
} from './sessionSelectors';
