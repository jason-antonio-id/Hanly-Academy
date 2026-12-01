import { AgendaEntity } from '../../store/db';
import { toLocalDateStr } from '../../lib/date';
import { MiniCalendarCell } from './MiniCalendar';

export function buildMiniCalendarDays(
  year: number,
  month: number,
  monthAgendasByDate: Record<string, AgendaEntity[]>
): MiniCalendarCell[] {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);

  let startDayOfWeek = firstDay.getDay() - 1;
  if (startDayOfWeek === -1) startDayOfWeek = 6;

  const days: MiniCalendarCell[] = [];

  const prevMonthLastDate = new Date(year, month, 0).getDate();
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = new Date(year, month - 1, prevMonthLastDate - i);
    days.push({
      dateStr: toLocalDateStr(d),
      dayNum: prevMonthLastDate - i,
      isCurrentMonth: false,
      hasLive: false,
      hasOther: false,
    });
  }

  for (let day = 1; day <= lastDay.getDate(); day++) {
    const d = new Date(year, month, day);
    const dStr = toLocalDateStr(d);
    const dayAgendas = monthAgendasByDate[dStr] || [];
    const hasLive = dayAgendas.some((a) => a.type === 'live');
    const hasOther = !hasLive && dayAgendas.length > 0;

    days.push({
      dateStr: dStr,
      dayNum: day,
      isCurrentMonth: true,
      hasLive,
      hasOther,
    });
  }

  const remaining = (7 - (days.length % 7)) % 7;
  for (let day = 1; day <= remaining; day++) {
    const d = new Date(year, month + 1, day);
    days.push({
      dateStr: toLocalDateStr(d),
      dayNum: day,
      isCurrentMonth: false,
      hasLive: false,
      hasOther: false,
    });
  }

  return days;
}
