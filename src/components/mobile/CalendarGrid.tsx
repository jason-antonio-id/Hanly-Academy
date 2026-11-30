import React, { useMemo } from 'react';
import { AgendaEntity } from '../../store/types';
import { addDays, parseLocalDate, startOfWeek, toLocalDateStr } from '../../lib/date';

const SUN_FIRST_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MON_FIRST_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export const AGENDA_DOT_MAP: Record<AgendaEntity['type'], string> = {
  live: 'bg-primary',
  tugas: 'bg-ink-muted',
  kuis: 'bg-warning',
  ujian: 'bg-danger',
  konsultasi: 'bg-success',
};

export interface CalendarCell {
  dateStr: string;
  dayNum: number;
  isCurrentMonth: boolean;
  dotTypes: AgendaEntity['type'][];
}

export interface MonthGridProps {
  year: number;
  month: number;
  selectedDayStr: string;
  todayStr: string;
  monthAgendasByDate: Record<string, AgendaEntity[]>;
  onSelectDay: (dateStr: string) => void;
}

export const MonthGrid: React.FC<MonthGridProps> = ({
  year,
  month,
  selectedDayStr,
  todayStr,
  monthAgendasByDate,
  onSelectDay,
}) => {
  const cells = useMemo<CalendarCell[]>(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = firstDay.getDay();
    const out: CalendarCell[] = [];

    const prevLast = new Date(year, month, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevLast - i);
      out.push({
        dateStr: toLocalDateStr(d),
        dayNum: prevLast - i,
        isCurrentMonth: false,
        dotTypes: [],
      });
    }

    for (let day = 1; day <= lastDay.getDate(); day++) {
      const dStr = toLocalDateStr(new Date(year, month, day));
      const dayAgendas = monthAgendasByDate[dStr] || [];
      const dotTypes = Array.from(new Set(dayAgendas.map((a) => a.type))).slice(0, 3);
      out.push({
        dateStr: dStr,
        dayNum: day,
        isCurrentMonth: true,
        dotTypes,
      });
    }

    const trailing = (7 - (out.length % 7)) % 7;
    for (let day = 1; day <= trailing; day++) {
      const d = new Date(year, month + 1, day);
      out.push({
        dateStr: toLocalDateStr(d),
        dayNum: day,
        isCurrentMonth: false,
        dotTypes: [],
      });
    }

    return out;
  }, [year, month, monthAgendasByDate]);

  return (
    <div>
      <div className="grid grid-cols-7 text-center mb-2">
        {SUN_FIRST_LABELS.map((d) => (
          <span key={d} className="text-xs font-medium text-ink-muted">
            {d}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {cells.map((cell) => {
          const isSelected = cell.dateStr === selectedDayStr;
          const isToday = cell.dateStr === todayStr;

          return (
            <button
              key={cell.dateStr}
              type="button"
              onClick={() => onSelectDay(cell.dateStr)}
              className="flex flex-col items-center justify-start py-1 min-h-[44px] cursor-pointer tap-press"
            >
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm tabular-nums transition-colors ${
                  !cell.isCurrentMonth
                    ? 'text-ink-subtle font-normal'
                    : isSelected
                    ? 'bg-primary text-white font-semibold'
                    : isToday
                    ? 'bg-primary-soft text-primary font-semibold border border-primary-border'
                    : 'text-ink font-normal'
                }`}
              >
                {cell.dayNum}
              </span>

              <div className="h-2 flex items-center justify-center gap-0.5 mt-0.5">
                {cell.dotTypes.map((t) => (
                  <span key={t} className={`w-1.5 h-1.5 rounded-full ${AGENDA_DOT_MAP[t] || 'bg-ink-muted'}`} />
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface WeekStripProps {
  selectedDayStr: string;
  todayStr: string;
  agendasByDate: Record<string, AgendaEntity[]>;
  onSelectDay: (dateStr: string) => void;
}

export const WeekStrip: React.FC<WeekStripProps> = ({
  selectedDayStr,
  todayStr,
  agendasByDate,
  onSelectDay,
}) => {
  const days = useMemo(() => {
    const start = startOfWeek(parseLocalDate(selectedDayStr));
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i);
      const dateStr = toLocalDateStr(d);
      const dayAgendas = agendasByDate[dateStr] || [];
      return {
        dateStr,
        dayNum: d.getDate(),
        label: MON_FIRST_LABELS[i],
        hasAgenda: dayAgendas.length > 0,
      };
    });
  }, [selectedDayStr, agendasByDate]);

  return (
    <div className="grid grid-cols-7 gap-1">
      {days.map((d) => {
        const isSelected = d.dateStr === selectedDayStr;
        const isToday = d.dateStr === todayStr;
        return (
          <button
            key={d.dateStr}
            type="button"
            onClick={() => onSelectDay(d.dateStr)}
            className={`min-h-[56px] py-1.5 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer tap-press ${
              isSelected
                ? 'bg-primary text-white'
                : isToday
                ? 'bg-primary-soft text-primary border border-primary-border'
                : 'bg-surface text-ink hover:bg-canvas'
            }`}
          >
            <span className={`text-xs ${isSelected ? 'text-white/90' : 'text-ink-muted'}`}>{d.label}</span>
            <span className="text-sm font-semibold tabular-nums">{d.dayNum}</span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                d.hasAgenda ? (isSelected ? 'bg-surface' : 'bg-primary') : 'bg-transparent'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
};
