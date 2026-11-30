import React from 'react';
import { todayStr, WEEKDAY_SHORT_MONDAY_FIRST } from '../../lib/date';
import { SCHEDULE_MONTH_NAMES } from './scheduleConstants';

export interface MiniCalendarCell {
  dateStr: string;
  dayNum: number;
  isCurrentMonth: boolean;
  hasLive: boolean;
  hasOther: boolean;
}

interface MiniCalendarProps {
  month: number;
  selectedDayStr: string;
  showMobileCalendar: boolean;
  days: MiniCalendarCell[];
  monthlySummary: { sesi: number; tugas: number; kuis: number };
  onSelectDay: (dateStr: string) => void;
}

export const MiniCalendar: React.FC<MiniCalendarProps> = ({
  month,
  selectedDayStr,
  showMobileCalendar,
  days,
  monthlySummary,
  onSelectDay,
}) => {
  const today = todayStr();

  return (
    <div
      className={`lg:w-[280px] shrink-0 border-b lg:border-b-0 lg:border-l border-line p-5 bg-canvas flex-col justify-between order-1 lg:order-2 ${
        showMobileCalendar ? 'flex' : 'hidden lg:flex'
      }`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-7 text-center">
          {WEEKDAY_SHORT_MONDAY_FIRST.map((d) => (
            <span key={d} className="text-xs font-medium text-ink-subtle">
              {d}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-1 justify-items-center">
          {days.map((cell) => {
            const isSelected = cell.dateStr === selectedDayStr;
            const isToday = cell.dateStr === today;

            return (
              <button
                type="button"
                key={cell.dateStr}
                onClick={() => onSelectDay(cell.dateStr)}
                className={`relative w-8 h-8 rounded-lg flex flex-col items-center justify-center text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                  !cell.isCurrentMonth
                    ? 'opacity-35 text-ink-subtle'
                    : isToday
                    ? 'bg-primary text-white font-semibold'
                    : isSelected
                    ? 'ring-2 ring-primary text-primary font-semibold bg-surface'
                    : 'text-ink hover:bg-surface'
                }`}
              >
                <span>{cell.dayNum}</span>
                {(cell.hasLive || cell.hasOther) && (
                  <span
                    className={`absolute bottom-0.5 w-1 h-1 rounded-full ${
                      isToday ? 'bg-surface' : cell.hasLive ? 'bg-primary' : 'bg-ink-subtle'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-4 border-t border-line space-y-1.5 text-xs text-ink-muted">
        <p className="font-semibold text-ink text-xs mb-1">
          Ringkasan {SCHEDULE_MONTH_NAMES[month]}
        </p>
        <div className="flex items-center justify-between">
          <span>Sesi Tatap Muka</span>
          <span className="font-semibold text-ink tabular-nums">{monthlySummary.sesi} sesi</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Penugasan Mandiri</span>
          <span className="font-semibold text-ink tabular-nums">{monthlySummary.tugas} tugas</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Evaluasi &amp; Kuis</span>
          <span className="font-semibold text-ink tabular-nums">{monthlySummary.kuis} paket</span>
        </div>
      </div>
    </div>
  );
};
