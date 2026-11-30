import React, { useState } from 'react';
import { ClassEntity } from '../../store/db';
import { SCHEDULE_MONTH_NAMES } from './scheduleConstants';
import { Button, PageHeader, Select } from '../ui';

interface ScheduleToolbarProps {
  role: 'guru' | 'siswa';
  year: number;
  month: number;
  classes: ClassEntity[];
  classFilter: string;
  typeFilter: string;
  onlyMine: boolean;
  showMobileCalendar: boolean;
  onExportICS: () => void;
  onOpenAddAgenda: () => void;
  onGoToToday: () => void;
  onChangeMonth: (delta: number) => void;
  onSetYearMonth: (year: number, month: number) => void;
  onToggleMobileCalendar: () => void;
  onChangeClassFilter: (val: string) => void;
  onChangeTypeFilter: (val: string) => void;
  onChangeOnlyMine: (val: boolean) => void;
  onResetFilters: () => void;
}

export const ScheduleToolbar: React.FC<ScheduleToolbarProps> = ({
  role,
  year,
  month,
  classes,
  classFilter,
  typeFilter,
  onlyMine,
  showMobileCalendar,
  onExportICS,
  onOpenAddAgenda,
  onGoToToday,
  onChangeMonth,
  onSetYearMonth,
  onToggleMobileCalendar,
  onChangeClassFilter,
  onChangeTypeFilter,
  onChangeOnlyMine,
  onResetFilters,
}) => {
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [showFilterPopover, setShowFilterPopover] = useState(false);

  const activeFilterCount =
    (classFilter !== 'ALL' ? 1 : 0) + (typeFilter !== 'ALL' ? 1 : 0) + (onlyMine ? 1 : 0);

  return (
    <>
      <PageHeader
        title={role === 'guru' ? 'Jadwal Mengajar' : 'Jadwal'}
        subtitle={
          role === 'guru'
            ? 'Kelola kalender mengajar, sesi tatap muka, dan koordinasi silabus kelas.'
            : 'Pantau sesi live tatap muka, batas kuis, tugas, dan konsultasi Laoshi.'
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon="calendar_add_on" onClick={onExportICS} className="hidden sm:inline-flex">
              Ekspor .ics
            </Button>
            {role === 'guru' && (
              <Button icon="add" onClick={onOpenAddAgenda}>
                Agenda
              </Button>
            )}
          </div>
        }
      />

      <div className="bg-surface rounded-xl p-2.5 sm:p-3 border border-line flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onGoToToday}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-primary-soft hover:bg-primary-border text-primary text-xs font-medium transition-colors cursor-pointer tap-press"
          >
            Hari ini
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="w-9 h-9 rounded-lg border border-line flex items-center justify-center text-ink-muted hover:text-primary hover:bg-primary-soft transition-colors cursor-pointer"
              title="Bulan sebelumnya (PageUp)"
            >
              <span className="material-symbols-outlined text-[18px] leading-none">chevron_left</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMonth(1)}
              aria-label="Bulan berikutnya"
              className="w-9 h-9 rounded-lg border border-line flex items-center justify-center text-ink-muted hover:text-primary hover:bg-primary-soft transition-colors cursor-pointer"
              title="Bulan berikutnya (PageDown)"
            >
              <span className="material-symbols-outlined text-[18px] leading-none">chevron_right</span>
            </button>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMonthPicker(!showMonthPicker)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg hover:bg-canvas text-sm font-semibold text-ink flex items-center gap-1 cursor-pointer"
            >
              <span>
                {SCHEDULE_MONTH_NAMES[month]} {year}
              </span>
              <span className="material-symbols-outlined text-[18px] text-ink-subtle">expand_more</span>
            </button>

            {showMonthPicker && (
              <div className="absolute left-0 mt-2 w-64 bg-surface rounded-xl shadow-float border border-line p-3 z-30 space-y-3">
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <button
                    type="button"
                    aria-label="Tahun sebelumnya"
                    onClick={() => onSetYearMonth(year - 1, month)}
                    className="p-1.5 rounded-lg text-ink-muted hover:text-primary cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                  </button>
                  <span className="text-sm font-semibold text-ink tabular-nums">{year}</span>
                  <button
                    type="button"
                    aria-label="Tahun berikutnya"
                    onClick={() => onSetYearMonth(year + 1, month)}
                    className="p-1.5 rounded-lg text-ink-muted hover:text-primary cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {SCHEDULE_MONTH_NAMES.map((name, idx) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        onSetYearMonth(year, idx);
                        setShowMonthPicker(false);
                      }}
                      className={`p-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        idx === month
                          ? 'bg-primary text-white'
                          : 'text-ink-muted hover:bg-primary-soft hover:text-primary'
                      }`}
                    >
                      {name.slice(0, 3)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 relative">
          <button
            type="button"
            onClick={onToggleMobileCalendar}
            className={`lg:hidden min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer ${
              showMobileCalendar
                ? 'bg-primary border-primary text-white'
                : 'bg-surface border-line text-ink-muted'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">calendar_month</span>
            <span>Kalender</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFilterPopover(!showFilterPopover)}
            aria-label="Filter agenda"
            className="relative w-10 h-10 rounded-lg border border-line bg-surface flex items-center justify-center text-ink-muted hover:text-primary hover:bg-primary-soft transition-colors cursor-pointer"
            title="Filter Agenda"
          >
            <span className="material-symbols-outlined text-[18px]">filter_list</span>
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>

          {showFilterPopover && (
            <div className="absolute right-0 top-full mt-2 w-72 bg-surface rounded-xl shadow-float border border-line p-4 z-30 space-y-3.5">
              <div className="flex items-center justify-between border-b border-line pb-2">
                <span className="text-sm font-semibold text-ink">Filter Jadwal</span>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="text-xs font-medium text-primary hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-ink-muted">Kelas</label>
                <Select
                  value={classFilter}
                  onChange={(e) => onChangeClassFilter(e.target.value)}
                  className="text-base sm:text-xs"
                >
                  <option value="ALL">Semua Kelas</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-ink-muted">Kategori</label>
                <Select
                  value={typeFilter}
                  onChange={(e) => onChangeTypeFilter(e.target.value)}
                  className="text-base sm:text-xs"
                >
                  <option value="ALL">Semua Tipe</option>
                  <option value="live">Live Class</option>
                  <option value="tugas">Tugas</option>
                  <option value="kuis">Kuis</option>
                  <option value="ujian">Ujian</option>
                  <option value="konsultasi">Konsultasi</option>
                </Select>
              </div>

              {role === 'siswa' && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer select-none min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={onlyMine}
                    onChange={(e) => onChangeOnlyMine(e.target.checked)}
                    className="w-4 h-4 rounded accent-primary"
                  />
                  <span className="text-xs text-ink-muted">Hanya agenda saya</span>
                </label>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
};
