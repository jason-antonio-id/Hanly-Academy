import { AgendaEntity, ClassEntity } from './types';
import { toLocalDateStr, parseLocalDate } from '../lib/date';

export function isDateExcludedByAgendaOrClass(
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

export function generateProjectedActiveDates(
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
