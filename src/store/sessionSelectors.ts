import { AgendaEntity, ClassEntity, HanlyDatabase } from './types';
import { toLocalDateStr, parseLocalDate, todayStr, addDays } from '../lib/date';
import { expandAgendasInRange } from './selectors';

export interface ClassSessionInfo {
  date: string;
  start: string;
  end: string;
  title: string;
  agendaId?: string;
  type: AgendaEntity['type'];
}

function isDateExcludedByAgendaOrClass(
  dateStr: string,
  agenda: AgendaEntity | null,
  cls: ClassEntity | null
): { cancelled: boolean; wholeCancelled: boolean; reason?: string } {
  const dayOfWeek = parseLocalDate(dateStr).getDay();
  const isLive =
    !agenda ||
    agenda.type === 'live' ||
    agenda.id.startsWith('rec-') ||
    agenda.id.startsWith('live-') ||
    agenda.id.startsWith('recag-');

  const agExcludedWeekday = agenda?.recurrence?.excludedWeekdays?.find(
    (ew) => ew.weekday === dayOfWeek && dateStr >= ew.fromDate
  );
  const agExcludedDate = Boolean(agenda?.recurrence?.excludedDates?.includes(dateStr));
  const agCancelledOnOwnDate = Boolean(
    agenda?.cancelled &&
      (!agenda.recurrence ||
        agenda.recurrence.frequency === 'once' ||
        agenda.id.startsWith('recag-') ||
        agenda.id.startsWith('rec-'))
  );

  const clsExcludedWeekday = isLive
    ? cls?.recurrence?.excludedWeekdays?.find(
        (ew) => ew.weekday === dayOfWeek && dateStr >= ew.fromDate
      )
    : undefined;
  const clsExcludedDate = Boolean(isLive && cls?.recurrence?.excludedDates?.includes(dateStr));
  const clsWholeCancelled = Boolean(isLive && cls?.cancelled);
  const agWholeCancelled = Boolean(
    agenda?.cancelled &&
      (agenda.recurrence?.frequency === 'daily' || agenda.recurrence?.frequency === 'weekly')
  );

  const reason =
    agenda?.recurrence?.excludedDateReasons?.[dateStr] ||
    agExcludedWeekday?.reason ||
    cls?.recurrence?.excludedDateReasons?.[dateStr] ||
    clsExcludedWeekday?.reason ||
    (agenda?.cancelled ? agenda.cancelReason : undefined) ||
    (cls?.cancelled ? cls.cancelReason : undefined);

  const wholeCancelled = Boolean(agWholeCancelled || clsWholeCancelled);
  const cancelled = Boolean(
    wholeCancelled ||
      agCancelledOnOwnDate ||
      agExcludedDate ||
      agExcludedWeekday ||
      clsExcludedDate ||
      clsExcludedWeekday
  );

  return { cancelled, wholeCancelled, reason };
}

export function computeScheduledSessionCount(
  days: number[],
  startDateStr: string,
  untilDateStr?: string,
  excludedDates?: string[],
  excludedWeekdays?: Array<{ weekday: number; fromDate: string }>
): number {
  if (!startDateStr || !untilDateStr || untilDateStr < startDateStr) return 0;
  const cursor = parseLocalDate(startDateStr);
  const end = parseLocalDate(untilDateStr);
  if (isNaN(cursor.getTime()) || isNaN(end.getTime())) return 0;

  let count = 0;
  let guard = 0;
  while (cursor <= end && guard < 500) {
    guard += 1;
    const dStr = toLocalDateStr(cursor);
    const dow = cursor.getDay();
    const matchesDay = days.length === 0 ? dStr === startDateStr : days.includes(dow);
    const isExcludedDate = Boolean(excludedDates?.includes(dStr));
    const isExcludedWd = Boolean(
      excludedWeekdays?.some((ew) => ew.weekday === dow && dStr >= ew.fromDate)
    );
    if (matchesDay && !isExcludedDate && !isExcludedWd) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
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

export function getEffectiveClassTotalSessions(
  db: Pick<HanlyDatabase, 'agendas' | 'classes' | 'teacherProfile'>,
  cls: ClassEntity | null | undefined,
  referenceToday: string = todayStr()
): number {
  if (!cls) return 1;
  if (cls.progress?.customTotal && cls.progress.total > 0) {
    return Math.max(1, cls.progress.total);
  }
  if (cls.recurrence?.startDate && cls.recurrence?.until && cls.recurrence.until >= cls.recurrence.startDate) {
    const scheduled = getClassSessionsInRange(db, cls.id, cls.recurrence.startDate, cls.recurrence.until);
    if (scheduled.length > 0) return scheduled.length;
    const computed = computeScheduledSessionCount(
      cls.recurrence.days || [],
      cls.recurrence.startDate,
      cls.recurrence.until,
      cls.recurrence.excludedDates,
      cls.recurrence.excludedWeekdays
    );
    if (computed > 0) return computed;
  }
  if (!cls.recurrence?.days || cls.recurrence.days.length === 0) {
    const directCount = db.agendas.filter(
      (a) => !a.cancelled && a.type !== 'tugas' && a.classIds.includes(cls.id)
    ).length;
    if (directCount > 0) return directCount;
  }
  const hasExplicitNonDefault = cls.progress?.total && cls.progress.total !== 12;
  if (hasExplicitNonDefault) return Math.max(1, cls.progress.total);

  const rangeStart = cls.recurrence?.startDate || toLocalDateStr(addDays(referenceToday, -14));
  const rangeEnd = cls.recurrence?.until || toLocalDateStr(addDays(rangeStart, 180));
  const scheduledAny = getClassSessionsInRange(db, cls.id, rangeStart, rangeEnd);
  if (scheduledAny.length > 0 && scheduledAny.length < 12) {
    return scheduledAny.length;
  }
  return Math.max(1, cls.progress?.total || 12);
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
    const isRecurringDirect =
      direct.recurrence?.frequency === 'daily' || direct.recurrence?.frequency === 'weekly';
    const state = isDateExcludedByAgendaOrClass(direct.date, direct, cls);

    if (isRecurringDirect) {
      if (state.wholeCancelled) {
        return {
          agenda: {
            ...direct,
            recurrenceSeriesId: direct.id,
            cancelled: true,
            cancelReason: state.reason || direct.cancelReason,
          },
          cls,
        };
      }
      if (state.cancelled) {
        const rangeEnd =
          direct.recurrence?.until && direct.recurrence.until >= direct.date
            ? direct.recurrence.until
            : toLocalDateStr(addDays(direct.date, 180));
        const activeOccs = expandAgendasInRange(db, direct.date, rangeEnd)
          .filter(
            (a) =>
              !a.cancelled &&
              (a.id === direct.id || a.recurrenceSeriesId === direct.id)
          )
          .sort((a, b) => a.date.localeCompare(b.date));
        if (activeOccs.length > 0) {
          const pickedDate = pickDefaultSessionDate(
            activeOccs.map((a) => ({
              date: a.date,
              start: a.start,
              end: a.end,
              title: a.title,
              agendaId: a.id,
              type: a.type,
            })),
            referenceToday,
            referenceToday
          );
          const pickedOcc = activeOccs.find((a) => a.date === pickedDate) || activeOccs[0];
          return {
            agenda: {
              ...pickedOcc,
              recurrenceSeriesId: direct.id,
              cancelled: false,
            },
            cls,
          };
        }
      }
      return {
        agenda: {
          ...direct,
          recurrenceSeriesId: direct.id,
          cancelled: state.cancelled,
          cancelReason: state.reason || direct.cancelReason,
        },
        cls,
      };
    }

    return {
      agenda: {
        ...direct,
        cancelled: Boolean(direct.cancelled || state.cancelled),
        cancelReason: state.reason || direct.cancelReason,
      },
      cls,
    };
  }

  const recAgMatch = /^recag-(.+)-(\d{4}-\d{2}-\d{2})$/.exec(rawAgendaId);
  if (recAgMatch) {
    const [, seriesId, dateStr] = recAgMatch;
    const parent = db.agendas.find((a) => a.id === seriesId);
    if (parent) {
      const cls = db.classes.find((c) => parent.classIds.includes(c.id)) || null;
      const state = isDateExcludedByAgendaOrClass(dateStr, parent, cls);
      return {
        agenda: {
          ...parent,
          id: rawAgendaId,
          date: dateStr,
          recurrenceSeriesId: parent.id,
          cancelled: state.cancelled,
          cancelReason: state.reason || parent.cancelReason,
        },
        cls,
      };
    }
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
      const state = isDateExcludedByAgendaOrClass(dateStr, existingForDay, cls);
      return {
        agenda: {
          ...existingForDay,
          cancelled: Boolean(existingForDay.cancelled || state.cancelled),
          cancelReason: state.reason || existingForDay.cancelReason,
        },
        cls,
      };
    }
    if (cls) {
      const state = isDateExcludedByAgendaOrClass(dateStr, null, cls);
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
          notes: state.reason
            ? `Catatan kelas: ${state.reason}`
            : 'Pertemuan reguler sesuai kurikulum silabus HSK',
          attachments: [],
          createdBy: teacherName,
          cancelled: state.cancelled,
          cancelReason: state.reason,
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
    const rangeEnd = cls.recurrence?.until || toLocalDateStr(addDays(referenceToday, 180));
    const sessions = cls.cancelled ? [] : getClassSessionsInRange(db, cls.id, rangeStart, rangeEnd);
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
    const pickedState = isDateExcludedByAgendaOrClass(pickedDate, null, cls);
    return {
      agenda: {
        id: pickedSession?.agendaId || rawAgendaId,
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
        cancelled: Boolean(cls.cancelled || (sessions.length === 0 && pickedState.cancelled)),
        cancelReason: pickedState.reason || cls.cancelReason,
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
  isCancelled?: boolean;
  cancelReason?: string;
}

function generateProjectedActiveDates(
  anchorDate: string,
  days: number[],
  neededCount: number,
  rawUntil: string | undefined,
  agenda: AgendaEntity | null,
  cls: ClassEntity | null
): string[] {
  const results: string[] = [];
  if (neededCount <= 0) return results;
  const cursor = parseLocalDate(anchorDate);
  if (isNaN(cursor.getTime())) return results;
  let guard = 0;
  while (results.length < neededCount && guard < 500) {
    guard += 1;
    const dStr = toLocalDateStr(cursor);
    if (rawUntil && dStr > rawUntil) break;
    const dow = cursor.getDay();
    const matchesDay = days.length === 0 ? true : days.includes(dow);
    const excl = isDateExcludedByAgendaOrClass(dStr, agenda, cls);
    if (matchesDay && !excl.cancelled) {
      results.push(dStr);
    }
    cursor.setDate(cursor.getDate() + (days.length === 0 ? 7 : 1));
  }
  return results;
}

export function buildClassSessionTiles(
  db: Pick<HanlyDatabase, 'agendas' | 'classes' | 'teacherProfile'>,
  resolvedClass: ClassEntity | null,
  currentAgenda: AgendaEntity | null,
  referenceToday: string = todayStr()
): SessionTileItem[] {
  const startTime = resolvedClass?.recurrence?.start || currentAgenda?.start || '14:00';
  const endTime = resolvedClass?.recurrence?.end || currentAgenda?.end || '16:00';
  const rawUntil = resolvedClass?.recurrence?.until || currentAgenda?.recurrence?.until;

  if (!resolvedClass && currentAgenda) {
    const isRecurringAgenda =
      currentAgenda.recurrence?.frequency === 'daily' ||
      currentAgenda.recurrence?.frequency === 'weekly' ||
      Boolean(currentAgenda.recurrenceSeriesId);
    const parentAgenda = currentAgenda.recurrenceSeriesId
      ? db.agendas.find((a) => a.id === currentAgenda.recurrenceSeriesId) || currentAgenda
      : currentAgenda;

    if (!isRecurringAgenda) {
      const state = isDateExcludedByAgendaOrClass(currentAgenda.date, currentAgenda, null);
      return [
        {
          num: 1,
          date: currentAgenda.date,
          start: currentAgenda.start,
          end: currentAgenda.end,
          agendaId: currentAgenda.id,
          title: currentAgenda.topic || currentAgenda.title,
          hasDot: !state.cancelled,
          isCancelled: state.cancelled,
          cancelReason: state.reason || currentAgenda.cancelReason,
        },
      ];
    }

    const startBound = parentAgenda.date || referenceToday;
    const endBound =
      rawUntil && rawUntil >= startBound
        ? rawUntil
        : toLocalDateStr(addDays(startBound, 180));
    const seriesOccurrences = expandAgendasInRange(db, startBound, endBound)
      .filter(
        (a) =>
          !a.cancelled &&
          (a.id === parentAgenda.id || a.recurrenceSeriesId === parentAgenda.id)
      )
      .sort((a, b) => a.date.localeCompare(b.date));

    const capped = rawUntil ? seriesOccurrences : seriesOccurrences.slice(0, 12);
    if (capped.length === 0) {
      const state = isDateExcludedByAgendaOrClass(currentAgenda.date, parentAgenda, null);
      return [
        {
          num: 1,
          date: currentAgenda.date,
          start: currentAgenda.start,
          end: currentAgenda.end,
          agendaId: currentAgenda.id,
          title: currentAgenda.topic || currentAgenda.title,
          hasDot: false,
          isCancelled: true,
          cancelReason: state.reason || currentAgenda.cancelReason,
        },
      ];
    }

    return capped.map((occ, idx) => ({
      num: idx + 1,
      date: occ.date,
      start: occ.start,
      end: occ.end,
      agendaId: occ.id,
      title: occ.topic || occ.title || `Pertemuan ${idx + 1}`,
      hasDot: !occ.cancelled,
      isCancelled: Boolean(occ.cancelled),
    }));
  }

  const totalSessionsCount = getEffectiveClassTotalSessions(db, resolvedClass, referenceToday);
  const currentSessionIndex = Math.min(
    totalSessionsCount,
    Math.max(1, resolvedClass?.progress?.done || 1)
  );

  const rangeStart =
    resolvedClass?.recurrence?.startDate ||
    currentAgenda?.date ||
    toLocalDateStr(addDays(referenceToday, -14));
  const maxDefaultEnd = toLocalDateStr(addDays(rangeStart, 365));
  const rangeEnd =
    rawUntil && rawUntil >= rangeStart
      ? rawUntil < maxDefaultEnd
        ? rawUntil
        : maxDefaultEnd
      : maxDefaultEnd;

  const scheduled = resolvedClass?.id
    ? getClassSessionsInRange(db, resolvedClass.id, rangeStart, rangeEnd)
    : [];

  const targetCount = resolvedClass?.progress?.customTotal
    ? totalSessionsCount
    : scheduled.length > 0 && rawUntil
    ? scheduled.length
    : totalSessionsCount;

  const tiles: SessionTileItem[] = [];
  for (let i = 0; i < Math.min(scheduled.length, targetCount); i++) {
    const matched = scheduled[i];
    tiles.push({
      num: i + 1,
      date: matched.date,
      start: matched.start || startTime,
      end: matched.end || endTime,
      agendaId: matched.agendaId,
      title:
        i + 1 === currentSessionIndex && currentAgenda?.topic
          ? currentAgenda.topic
          : matched.title || `Pertemuan ${i + 1} · ${resolvedClass?.level || 'HSK'}`,
      hasDot: i + 1 >= currentSessionIndex,
      isCancelled: false,
    });
  }

  const remainingNeeded = targetCount - tiles.length;
  if (remainingNeeded > 0 && !resolvedClass?.cancelled) {
    const lastActiveDate = tiles[tiles.length - 1]?.date;
    const projectionStart = lastActiveDate
      ? toLocalDateStr(addDays(lastActiveDate, 1))
      : resolvedClass?.recurrence?.startDate || currentAgenda?.date || referenceToday;
    const allowedDays =
      resolvedClass?.recurrence?.days && resolvedClass.recurrence.days.length > 0
        ? resolvedClass.recurrence.days
        : currentAgenda?.recurrence?.weekdays || [];
    const projectedDates = generateProjectedActiveDates(
      projectionStart,
      allowedDays,
      remainingNeeded,
      rawUntil,
      currentAgenda,
      resolvedClass
    );
    projectedDates.forEach((pDate) => {
      const idx = tiles.length + 1;
      tiles.push({
        num: idx,
        date: pDate,
        start: startTime,
        end: endTime,
        title: `Pertemuan ${idx} · ${resolvedClass?.level || 'HSK'}`,
        hasDot: idx >= currentSessionIndex,
        isCancelled: false,
      });
    });
  }

  if (tiles.length === 0 && currentAgenda) {
    const state = isDateExcludedByAgendaOrClass(currentAgenda.date, currentAgenda, resolvedClass);
    tiles.push({
      num: 1,
      date: currentAgenda.date,
      start: currentAgenda.start,
      end: currentAgenda.end,
      agendaId: currentAgenda.id,
      title: currentAgenda.topic || currentAgenda.title,
      hasDot: false,
      isCancelled: true,
      cancelReason: state.reason || currentAgenda.cancelReason || resolvedClass?.cancelReason,
    });
  }

  return tiles;
}
