import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AgendaEntity,
  ClassEntity,
  FileAttachment,
  HanlyDatabase,
  StudentEntity,
  isNotificationVisibleTo,
} from '../../store/db';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../Branding';
import { MonthGrid, AGENDA_DOT_MAP } from '../mobile/CalendarGrid';
import { MobileScheduleSheets } from './MobileScheduleSheets';
import { NotificationCenterModal } from '../NotificationCenterModal';
import { SCHEDULE_MONTH_NAMES, SCHEDULE_TYPE_CONFIG } from './scheduleConstants';
import { formatDateID, getWeekdayNameID, todayStr } from '../../lib/date';

interface MobileScheduleViewProps {
  role: 'guru' | 'siswa';
  year: number;
  month: number;
  selectedDayStr: string;
  classes: ClassEntity[];
  currentStudent: StudentEntity | null | undefined;
  db: HanlyDatabase;
  monthAgendasByDate: Record<string, AgendaEntity[]>;
  uniqueDatesWithAgendas: string[];
  classFilter: string;
  typeFilter: string;
  onlyMine: boolean;
  onSelectDay: (dateStr: string) => void;
  onSetYearMonth: (year: number, month: number) => void;
  onChangeMonth: (delta: number) => void;
  onGoToToday: () => void;
  onChangeClassFilter: (val: string) => void;
  onChangeTypeFilter: (val: string) => void;
  onChangeOnlyMine: (val: boolean) => void;
  onResetFilters: () => void;
  onSelectAgenda: (agenda: AgendaEntity) => void;
  onOpenAddAgenda: () => void;
  onExportICS: () => void;
  onPreviewFile: (file: FileAttachment) => void;
}

export const MobileScheduleView: React.FC<MobileScheduleViewProps> = ({
  role,
  year,
  month,
  selectedDayStr,
  classes,
  currentStudent,
  db,
  monthAgendasByDate,
  uniqueDatesWithAgendas,
  classFilter,
  typeFilter,
  onlyMine,
  onSelectDay,
  onSetYearMonth,
  onChangeMonth,
  onGoToToday,
  onChangeClassFilter,
  onChangeTypeFilter,
  onChangeOnlyMine,
  onResetFilters,
  onSelectAgenda,
  onOpenAddAgenda,
  onExportICS,
  onPreviewFile,
}) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [classSheetOpen, setClassSheetOpen] = useState(false);
  const [monthSheetOpen, setMonthSheetOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [infoSheetOpen, setInfoSheetOpen] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [listMode, setListMode] = useState<'day' | 'month'>('day');

  const today = todayStr();

  const visibleClassesForUser = useMemo(() => {
    if (role === 'guru') return classes;
    if (!currentStudent) return classes;
    return classes.filter((c) => c.studentIds.includes(currentStudent.id));
  }, [role, classes, currentStudent]);

  const activeClassObj = classFilter !== 'ALL' ? classes.find((c) => c.id === classFilter) : null;

  const activeFilterCount =
    (classFilter !== 'ALL' ? 1 : 0) + (typeFilter !== 'ALL' ? 1 : 0) + (onlyMine ? 1 : 0);

  const selectedDayAgendas = monthAgendasByDate[selectedDayStr] || [];
  const selectedDayDisplay = formatDateID(selectedDayStr);

  const teacherDisplayName = db.teacherProfile?.name || 'Pengajar';

  const primaryTitle = activeClassObj
    ? activeClassObj.name
    : role === 'guru'
    ? 'Pengajar HSK'
    : currentStudent?.hskLevel
    ? `Siswa ${currentStudent.hskLevel}`
    : 'Portal Siswa';

  const primarySubtitle = activeClassObj
    ? `${activeClassObj.code} · ${activeClassObj.level}`
    : role === 'guru'
    ? `${classes.length} Kelas Binaan`
    : currentStudent?.univ || 'Hanly Academy';

  const renderAgendaItem = (agenda: AgendaEntity) => {
    const typeMeta = SCHEDULE_TYPE_CONFIG[agenda.type] || SCHEDULE_TYPE_CONFIG.live;
    const relatedClass = classes.find((c) => agenda.classIds.includes(c.id));
    const deliveryLabel =
      agenda.type === 'live'
        ? agenda.meetingLink
          ? 'Kelas Online'
          : 'Tatap Muka'
        : typeMeta.label;
    const deliveryIcon =
      agenda.type === 'live'
        ? agenda.meetingLink
          ? 'videocam'
          : 'apartment'
        : typeMeta.icon;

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
        className="pt-3.5 first:pt-0 space-y-2 text-left cursor-pointer active:opacity-80 transition-opacity"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${AGENDA_DOT_MAP[agenda.type] || 'bg-ink-muted'}`}
            />
            <span className="text-[13px] font-semibold text-ink truncate">
              {relatedClass?.code || 'Umum'} · {typeMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-line bg-surface text-xs font-medium text-ink">
              <span className="material-symbols-outlined text-[15px] text-ink-muted">
                {deliveryIcon}
              </span>
              <span>{deliveryLabel}</span>
            </span>
          </div>
        </div>

        <div className="pl-4 space-y-1.5">
          <h4 className="text-sm font-semibold text-ink leading-snug">{agenda.title}</h4>

          <div className="space-y-1 text-xs text-ink-muted">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-ink-subtle shrink-0">info</span>
              <span className="truncate">
                {agenda.type === 'live'
                  ? agenda.meetingLink
                    ? 'F2F Online (Zoom / Meet)'
                    : 'Tatap Muka (F2F)'
                  : relatedClass?.name || typeMeta.label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-ink-subtle shrink-0">
                local_fire_department
              </span>
              <span className="truncate">
                {agenda.topic ||
                  (role === 'guru'
                    ? `${agenda.participantIds.length || relatedClass?.studentIds.length || 0} Peserta`
                    : teacherDisplayName)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-ink-subtle shrink-0">schedule</span>
              <span className="tabular-nums">
                {agenda.start} - {agenda.end} WIB
              </span>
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
          </div>

          {agenda.attachments && agenda.attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {agenda.attachments.map((file) => (
                <button
                  type="button"
                  key={file.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPreviewFile(file);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-canvas border border-line text-xs font-medium text-primary cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">picture_as_pdf</span>
                  <span className="truncate max-w-[160px]">{file.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-canvas pb-20">
      <div className="relative bg-primary pt-safe px-4 pt-3 pb-24">
        <div className="flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setClassSheetOpen(true)}
            className="flex-1 min-w-0 max-w-[260px] bg-surface rounded-full px-4 py-2 min-h-[44px] flex items-center justify-between gap-2 cursor-pointer tap-press text-left"
          >
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink leading-tight truncate">{primaryTitle}</p>
              <p className="text-xs font-normal text-ink-muted leading-tight truncate mt-0.5">
                {primarySubtitle}
              </p>
            </div>
            <span className="material-symbols-outlined text-[18px] text-ink shrink-0">expand_more</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {role === 'guru' ? (
              <button
                type="button"
                onClick={onOpenAddAgenda}
                aria-label="Tambah Agenda Baru"
                className="w-11 h-11 rounded-full bg-surface text-ink flex items-center justify-center cursor-pointer tap-press"
              >
                <span className="material-symbols-outlined text-[20px]">add</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToToday}
                aria-label="Lompat ke Hari Ini"
                className="w-11 h-11 rounded-full bg-surface text-ink flex items-center justify-center cursor-pointer tap-press"
              >
                <span className="material-symbols-outlined text-[20px]">today</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setProfileSheetOpen(true)}
              aria-label="Menu Profil"
              className="w-11 h-11 rounded-full bg-surface p-0.5 flex items-center justify-center cursor-pointer tap-press"
            >
              <Avatar
                name={user?.name || (role === 'guru' ? teacherDisplayName : 'Siswa')}
                size="sm"
                className="w-9 h-9 text-xs"
              />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 mt-4">
          <h1 className="text-[20px] font-semibold text-white leading-none">
            {role === 'guru' ? 'Jadwal Mengajar' : 'Jadwal'}
          </h1>
          <button
            type="button"
            onClick={() => setInfoSheetOpen(true)}
            aria-label="Keterangan ikon jadwal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/90 hover:bg-surface/15 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">info</span>
          </button>
        </div>

        <div className="flex items-center gap-2 mt-3.5">
          <button
            type="button"
            onClick={() => setMonthSheetOpen(true)}
            className="flex-1 min-w-0 bg-surface rounded-lg px-4 py-2.5 min-h-[44px] flex items-center justify-between cursor-pointer tap-press"
          >
            <span className="text-sm font-semibold text-ink truncate">
              {SCHEDULE_MONTH_NAMES[month]} {year}
            </span>
            <span className="material-symbols-outlined text-[18px] text-ink-muted shrink-0">expand_more</span>
          </button>

          <button
            type="button"
            onClick={() => setListMode((m) => (m === 'day' ? 'month' : 'day'))}
            aria-label={listMode === 'day' ? 'Tampilkan semua agenda bulan ini' : 'Tampilkan agenda tanggal terpilih'}
            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer tap-press transition-colors ${
              listMode === 'month' ? 'bg-primary-soft text-primary' : 'bg-surface text-ink-muted'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">view_agenda</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label="Filter Jadwal"
            className="relative w-11 h-11 rounded-full bg-surface text-ink-muted flex items-center justify-center shrink-0 cursor-pointer tap-press"
          >
            <span className="material-symbols-outlined text-[20px]">filter_list</span>
            {activeFilterCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className="px-4 -mt-20 relative z-10">
        <div className="bg-surface rounded-xl border border-line overflow-hidden">
          <div className="p-4 pt-5 pb-3">
            <MonthGrid
              year={year}
              month={month}
              selectedDayStr={selectedDayStr}
              todayStr={today}
              monthAgendasByDate={monthAgendasByDate}
              onSelectDay={(dateStr) => {
                onSelectDay(dateStr);
                setListMode('day');
              }}
            />
          </div>

          <div className="border-t border-line" />

          <div className="p-4 sm:p-5 space-y-4">
            {listMode === 'day' ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-base font-semibold text-ink truncate">{selectedDayDisplay}</h2>
                    {selectedDayStr === today && (
                      <span className="px-2 py-0.5 rounded-full bg-primary-soft text-primary text-xs font-medium shrink-0">
                        Hari ini
                      </span>
                    )}
                  </div>
                  {role === 'guru' && (
                    <button
                      type="button"
                      onClick={onOpenAddAgenda}
                      className="text-xs font-medium text-primary hover:underline shrink-0 cursor-pointer min-h-[36px] px-1"
                    >
                      + Tambah
                    </button>
                  )}
                </div>

                {selectedDayAgendas.length === 0 ? (
                  <div className="py-5 px-4 rounded-xl bg-canvas border border-dashed border-line text-center space-y-2">
                    <p className="text-xs font-medium text-ink-muted">Tidak ada agenda pada tanggal ini.</p>
                    {role === 'guru' && (
                      <button
                        type="button"
                        onClick={onOpenAddAgenda}
                        className="inline-flex items-center gap-1 min-h-[44px] px-4 py-2 rounded-lg bg-primary text-white text-xs font-medium cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        <span>Jadwalkan Sesi</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-line space-y-3.5">
                    {selectedDayAgendas.map((agenda) => renderAgendaItem(agenda))}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-ink">
                    Semua Agenda {SCHEDULE_MONTH_NAMES[month]} {year}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setListMode('day')}
                    className="text-xs font-medium text-primary cursor-pointer"
                  >
                    Tanggal Terpilih
                  </button>
                </div>

                {uniqueDatesWithAgendas.filter((d) => (monthAgendasByDate[d] || []).length > 0).length === 0 ? (
                  <p className="text-xs text-ink-muted text-center py-4">
                    Belum ada agenda terjadwal bulan ini.
                  </p>
                ) : (
                  <div className="space-y-5">
                    {uniqueDatesWithAgendas
                      .filter((d) => (monthAgendasByDate[d] || []).length > 0)
                      .map((dateStr) => (
                        <div key={dateStr} className="space-y-2.5 border-b border-line last:border-0 pb-4 last:pb-0">
                          <h3 className="text-xs font-semibold text-primary">{formatDateID(dateStr)}</h3>
                          <div className="divide-y divide-line space-y-3">
                            {(monthAgendasByDate[dateStr] || []).map((agenda) => renderAgendaItem(agenda))}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <MobileScheduleSheets
        role={role}
        year={year}
        month={month}
        classFilter={classFilter}
        typeFilter={typeFilter}
        onlyMine={onlyMine}
        activeFilterCount={activeFilterCount}
        visibleClasses={visibleClassesForUser}
        userName={user?.name}
        userEmail={user?.email}
        classSheetOpen={classSheetOpen}
        monthSheetOpen={monthSheetOpen}
        filterSheetOpen={filterSheetOpen}
        infoSheetOpen={infoSheetOpen}
        profileSheetOpen={profileSheetOpen}
        onCloseClassSheet={() => setClassSheetOpen(false)}
        onCloseMonthSheet={() => setMonthSheetOpen(false)}
        onCloseFilterSheet={() => setFilterSheetOpen(false)}
        onCloseInfoSheet={() => setInfoSheetOpen(false)}
        onCloseProfileSheet={() => setProfileSheetOpen(false)}
        onChangeClassFilter={onChangeClassFilter}
        onSetYearMonth={onSetYearMonth}
        onChangeMonth={onChangeMonth}
        onGoToToday={onGoToToday}
        onChangeTypeFilter={onChangeTypeFilter}
        onChangeOnlyMine={onChangeOnlyMine}
        onResetFilters={onResetFilters}
        onExportICS={onExportICS}
        onOpenNotifications={() => setNotifOpen(true)}
        onNavigateSettings={() => navigate(role === 'guru' ? '/guru/pengaturan' : '/siswa/pengaturan')}
        onNavigateHelp={() => navigate('/bantuan')}
        onLogout={() => {
          logout();
          navigate('/login');
        }}
      />

      <NotificationCenterModal
        isOpen={notifOpen}
        notifications={db.notifications.filter((n) =>
          isNotificationVisibleTo(
            n,
            role,
            currentStudent || (role === 'siswa' && user?.id ? { id: user.id } : null),
            db
          )
        )}
        userEmail={user?.email || ''}
        userId={user?.id}
        onClose={() => setNotifOpen(false)}
      />
    </div>
  );
};
