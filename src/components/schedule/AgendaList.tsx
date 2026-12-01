import React from 'react';
import { AgendaEntity, ClassEntity, FileAttachment } from '../../store/db';
import {
  formatTimeRange,
  getWeekdayNameID,
  parseLocalDate,
  todayStr,
  WEEKDAY_SHORT_MONDAY_FIRST,
} from '../../lib/date';
import { SCHEDULE_MONTH_NAMES, SCHEDULE_TYPE_CONFIG } from './scheduleConstants';
import { Button, EmptyState, ScrollArea } from '../ui';

interface AgendaListProps {
  role: 'guru' | 'siswa';
  teacherName?: string;
  year: number;
  month: number;
  uniqueDatesWithAgendas: string[];
  monthAgendasByDate: Record<string, AgendaEntity[]>;
  classes: ClassEntity[];
  listContainerRef: React.RefObject<HTMLDivElement | null>;
  dayRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>>;
  onSelectAgenda: (agenda: AgendaEntity) => void;
  onPreviewFile: (file: FileAttachment) => void;
  onOpenAddAgenda: () => void;
}

export const AgendaList: React.FC<AgendaListProps> = ({
  role,
  teacherName = 'Pengajar',
  year,
  month,
  uniqueDatesWithAgendas,
  monthAgendasByDate,
  classes,
  listContainerRef,
  dayRefs,
  onSelectAgenda,
  onPreviewFile,
  onOpenAddAgenda,
}) => {
  const today = todayStr();

  return (
    <ScrollArea
      scrollRef={listContainerRef}
      maxHeight="none"
      className="flex-1 order-2 lg:order-1"
      innerClassName="p-4 sm:p-6 lg:max-h-[75vh] divide-y divide-line"
      restoreKey={`agenda-${role}-${year}-${month}`}
      ariaLabel="Daftar agenda pembelajaran"
    >
      {uniqueDatesWithAgendas.length === 0 ? (
        <EmptyState
          icon="event_busy"
          title="Tidak ada agenda bulan ini"
          description={`Belum ada jadwal sesi kelas, tugas, atau kuis pada ${SCHEDULE_MONTH_NAMES[month]} ${year}.`}
          action={
            role === 'guru' ? (
              <Button variant="secondary" size="sm" icon="add" onClick={onOpenAddAgenda}>
                Tambah Agenda
              </Button>
            ) : undefined
          }
        />
      ) : (
        uniqueDatesWithAgendas.map((dateStr) => {
          const agendasOnDay = monthAgendasByDate[dateStr] || [];
          const dayDate = parseLocalDate(dateStr);
          const dayOfWeekShort = WEEKDAY_SHORT_MONDAY_FIRST[(dayDate.getDay() + 6) % 7];
          const dayNum = dayDate.getDate();
          const isToday = dateStr === today;
          const isPast = dateStr < today;

          return (
            <div
              key={dateStr}
              ref={(el) => {
                dayRefs.current[dateStr] = el;
              }}
              className={`py-4 sm:py-5 first:pt-0 last:pb-0 flex flex-col sm:flex-row items-start gap-3 sm:gap-6 transition-opacity ${
                isPast ? 'opacity-60 hover:opacity-100' : 'opacity-100'
              }`}
            >
              <div className="sm:w-20 shrink-0 flex sm:flex-col items-center sm:items-start gap-2 sm:gap-0.5">
                <span className="text-xs font-medium text-ink-subtle">{dayOfWeekShort}</span>
                <span
                  className={`text-[22px] sm:text-2xl font-semibold tabular-nums leading-none ${
                    isToday ? 'text-primary' : 'text-ink'
                  }`}
                >
                  {dayNum}
                </span>
                {isToday && (
                  <span className="mt-0 sm:mt-1 px-2 py-0.5 rounded-lg bg-primary-soft text-primary text-xs font-medium">
                    Hari ini
                  </span>
                )}
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {agendasOnDay.length === 0 ? (
                  <div className="p-3.5 rounded-xl border border-dashed border-primary-border bg-primary-soft/50 text-xs text-ink-muted flex items-center justify-between gap-2">
                    <span>Belum ada sesi kelas atau kuis terjadwal hari ini.</span>
                    {role === 'guru' && (
                      <button
                        type="button"
                        onClick={onOpenAddAgenda}
                        className="text-primary font-medium hover:underline shrink-0 cursor-pointer"
                      >
                        + Jadwalkan
                      </button>
                    )}
                  </div>
                ) : (
                  agendasOnDay.map((agenda) => {
                    const typeMeta = SCHEDULE_TYPE_CONFIG[agenda.type] || SCHEDULE_TYPE_CONFIG.live;
                    const relatedClass = classes.find((c) => agenda.classIds.includes(c.id));

                    return (
                      <div
                        key={agenda.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectAgenda(agenda)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectAgenda(agenda);
                          }
                        }}
                        className="p-3.5 sm:p-4 rounded-xl border border-line hover:border-primary/60 bg-surface transition-colors cursor-pointer space-y-2 group"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-ink-subtle">
                              {relatedClass?.code || 'Umum'} · {typeMeta.label}
                            </p>
                            <h4 className="text-sm sm:text-base font-semibold text-ink group-hover:text-primary transition-colors mt-0.5">
                              {agenda.title}
                            </h4>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`px-2.5 py-0.5 rounded-lg border text-xs font-medium ${typeMeta.color}`}
                            >
                              {typeMeta.label}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-xs text-ink-muted">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="material-symbols-outlined text-[16px] text-ink-subtle shrink-0">
                              {typeMeta.icon}
                            </span>
                            <span className="truncate">{agenda.topic || 'Pembelajaran Reguler'}</span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[16px] text-ink-subtle shrink-0">
                              schedule
                            </span>
                            <span className="tabular-nums">{formatTimeRange(agenda.start, agenda.end)}</span>
                            {(agenda.recurrence?.frequency === 'weekly' ||
                              agenda.recurrence?.frequency === 'daily' ||
                              agenda.recurrenceSeriesId) && (
                              <span className="text-primary font-medium">
                                ·{' '}
                                {agenda.recurrence?.frequency === 'weekly'
                                  ? `Tiap ${getWeekdayNameID(agenda.date)}`
                                  : 'Tiap hari'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 truncate">
                            <span className="material-symbols-outlined text-[16px] text-ink-subtle shrink-0">
                              {role === 'guru' ? 'group' : 'person'}
                            </span>
                            <span className="truncate">
                              {role === 'guru'
                                ? `${relatedClass ? relatedClass.code + ', ' : ''}${agenda.participantIds.length} siswa`
                                : teacherName}
                            </span>
                          </div>
                        </div>

                        {agenda.attachments && agenda.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-line">
                            {agenda.attachments.map((file) => (
                              <button
                                type="button"
                                key={file.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onPreviewFile(file);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-canvas hover:bg-primary-soft border border-line text-xs font-medium text-ink hover:text-primary transition-colors cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[14px]">
                                  {file.name.toLowerCase().endsWith('.pdf') ? 'picture_as_pdf' : 'attachment'}
                                </span>
                                <span className="truncate max-w-[160px]">{file.name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })
      )}
    </ScrollArea>
  );
};
