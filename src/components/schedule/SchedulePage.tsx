import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useDb,
  dbActions,
  AgendaEntity,
  FileAttachment,
  TargetSpec,
  expandAgendasInRange,
  isAgendaVisibleToStudent,
  normalizeTargetSpec,
} from '../../store/db';
import { dedupeById } from '../../lib/id';
import { getDbSnapshot, persistDb } from '../../store/persistence';
import { fetchAgendasForMonth } from '../../lib/supabase/repos/contentRepo';
import { isSupabaseConfigured } from '../../lib/supabase/client';
import { isAppOnline } from '../../lib/sync/connectivity';
import { readOrderedOutbox } from '../../lib/sync/outboxIdb';
import { withApplyingRemoteSync } from '../../lib/sync/status';
import { useAuth } from '../../context/AuthContext';
import {
  todayStr,
  toLocalDateStr,
  parseLocalDate,
  formatDateID,
} from '../../lib/date';
import { FilePreviewModal } from '../FilePreviewModal';
import { showToast } from '../../utils/toast';
import { exportAgendasToICS } from './scheduleIcs';
import { buildMiniCalendarDays } from './scheduleHelpers';
import { ScheduleToolbar } from './ScheduleToolbar';
import { AgendaList } from './AgendaList';
import { MiniCalendar, MiniCalendarCell } from './MiniCalendar';
import { AgendaDrawer } from './AgendaDrawer';
import { AgendaFormModal } from './AgendaFormModal';
import { CancelAgendaScope, CancelAgendaSheet } from './CancelAgendaSheet';
import { MobileScheduleView } from './MobileScheduleView';
import { useIsMobile } from '../../hooks/useIsMobile';

interface SchedulePageProps {
  role: 'guru' | 'siswa';
}

export const SchedulePage: React.FC<SchedulePageProps> = ({ role }) => {
  const isMobile = useIsMobile();
  const { user } = useAuth();
  const { db } = useDb();
  const location = useLocation();
  const navigate = useNavigate();

  const currentStudent =
    role === 'siswa' && user
      ? db.students.find(
          (s) =>
            (user.id && s.id === user.id) ||
            (user.studentId && s.id === user.studentId) ||
            s.email.toLowerCase() === user.email.toLowerCase()
        )
      : null;

  const [currentMonthDate, setCurrentMonthDate] = useState(() => new Date());
  const year = currentMonthDate.getFullYear();
  const month = currentMonthDate.getMonth();

  const [selectedDayStr, setSelectedDayStr] = useState<string>(() => todayStr());
  const [activeDrawerAgenda, setActiveDrawerAgenda] = useState<AgendaEntity | null>(null);
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);

  const [classFilter, setClassFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [onlyMine, setOnlyMine] = useState(false);

  const [showMobileCalendar, setShowMobileCalendar] = useState(false);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingAgenda, setEditingAgenda] = useState<Partial<AgendaEntity> | null>(null);

  const [agendaToCancel, setAgendaToCancel] = useState<AgendaEntity | null>(null);
  const [cancelAgendaReason, setCancelAgendaReason] = useState('');
  const [cancelChoice, setCancelChoice] = useState<CancelAgendaScope>('occurrence');

  const listContainerRef = useRef<HTMLDivElement>(null);
  const dayRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const allVisibleAgendas = useMemo(() => {
    const startStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month + 1, 0).getDate();
    const endStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    let list: AgendaEntity[] = expandAgendasInRange(db, startStr, endStr);

    if (role === 'siswa' && currentStudent) {
      list = list.filter((a) => isAgendaVisibleToStudent(a, currentStudent, db));
    }

    if (classFilter !== 'ALL') {
      list = list.filter((a) => a.classIds.includes(classFilter));
    }
    if (typeFilter !== 'ALL') {
      list = list.filter((a) => a.type === typeFilter);
    }
    if (onlyMine && role === 'siswa' && currentStudent) {
      list = list.filter((a) => isAgendaVisibleToStudent(a, currentStudent, db));
    }

    return list;
  }, [db, year, month, role, currentStudent, classFilter, typeFilter, onlyMine]);

  const monthAgendasByDate = useMemo(() => {
    const map: Record<string, AgendaEntity[]> = {};
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

    allVisibleAgendas
      .filter((a) => a.date.startsWith(monthPrefix))
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.start.localeCompare(b.start);
      })
      .forEach((a) => {
        if (!map[a.date]) map[a.date] = [];
        map[a.date].push(a);
      });

    return map;
  }, [allVisibleAgendas, year, month]);

  const uniqueDatesWithAgendas = useMemo(() => {
    const keys = new Set(Object.keys(monthAgendasByDate));
    const tStr = todayStr();
    const now = new Date();
    if (year === now.getFullYear() && month === now.getMonth()) {
      keys.add(tStr);
    }
    return Array.from(keys).sort();
  }, [monthAgendasByDate, year, month]);

  const monthlySummary = useMemo(() => {
    const list = Object.values(monthAgendasByDate).flat();
    return {
      sesi: list.filter((a) => a.type === 'live' || a.type === 'konsultasi').length,
      tugas: list.filter((a) => a.type === 'tugas').length,
      kuis: list.filter((a) => a.type === 'kuis' || a.type === 'ujian').length,
    };
  }, [monthAgendasByDate]);

  const scrollToDay = (dateStr: string, behavior: ScrollBehavior = 'smooth') => {
    let targetKey = dateStr;
    if (!dayRefs.current[targetKey]) {
      const nextOrLast =
        uniqueDatesWithAgendas.find((d) => d >= dateStr) ||
        uniqueDatesWithAgendas[uniqueDatesWithAgendas.length - 1];
      if (nextOrLast) targetKey = nextOrLast;
    }

    const el = dayRefs.current[targetKey];
    const container = listContainerRef.current;
    if (!el) return;

    if (container && container.scrollHeight > container.clientHeight + 4) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetTop = container.scrollTop + (elRect.top - containerRect.top) - 16;
      container.scrollTo({ top: Math.max(0, targetTop), behavior });
    } else {
      el.scrollIntoView({ behavior, block: 'start' });
    }
  };

  useEffect(() => {
    const tStr = todayStr();
    const timer = window.setTimeout(() => {
      scrollToDay(tStr, 'smooth');
    }, 180);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !isAppOnline()) return;
    const ym = `${year}-${String(month + 1).padStart(2, '0')}`;
    let cancelled = false;
    void Promise.all([fetchAgendasForMonth(ym), readOrderedOutbox().catch(() => [])]).then(
      ([fetched, outboxItems]) => {
        if (cancelled || fetched.length === 0) return;
        const pendingAgendaIds = new Set(
          outboxItems.filter((item) => item.collection === 'agendas').map((item) => item.id)
        );
        withApplyingRemoteSync(() => {
          const cur = getDbSnapshot();
          const fetchedById = new Map(fetched.map((a) => [a.id, a]));
          const nextNonPendingRemote = fetched.filter((a) => !pendingAgendaIds.has(a.id));
          const merged = dedupeById([
            ...nextNonPendingRemote,
            ...cur.agendas.filter(
              (a) => pendingAgendaIds.has(a.id) || !fetchedById.has(a.id)
            ),
          ]);
          if (JSON.stringify(merged) !== JSON.stringify(cur.agendas)) {
            persistDb({ ...cur, agendas: merged });
          }
        });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [year, month]);

  useEffect(() => {
    if (role !== 'guru') return;
    const prefillAgenda = (location.state as {
      prefillAgenda?: {
        title?: string;
        topic?: string;
        notes?: string;
        classId?: string;
        attachments?: FileAttachment[];
      };
    } | null)?.prefillAgenda;

    if (prefillAgenda) {
      setEditingAgenda({
        title: prefillAgenda.title || '',
        type: 'live',
        date: selectedDayStr || todayStr(),
        start: '14:00',
        end: '15:30',
        meetingLink: '',
        topic: prefillAgenda.topic || '',
        notes: prefillAgenda.notes || '',
        attachments: prefillAgenda.attachments || [],
        target: prefillAgenda.classId
          ? { mode: 'classes', classIds: [prefillAgenda.classId], studentIds: [] }
          : { mode: 'all', classIds: [], studentIds: [] },
        classIds: prefillAgenda.classId ? [prefillAgenda.classId] : [],
        participantIds: [],
      });
      setIsEditModalOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [role, location.state, location.pathname, navigate, selectedDayStr]);

  const changeMonth = (delta: number) => {
    setCurrentMonthDate(new Date(year, month + delta, 1));
  };

  const goToToday = () => {
    const now = new Date();
    setCurrentMonthDate(new Date(now.getFullYear(), now.getMonth(), 1));
    const tStr = todayStr();
    setSelectedDayStr(tStr);
    window.setTimeout(() => scrollToDay(tStr, 'smooth'), 60);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        goToToday();
        return;
      }
      if (e.key === 'PageUp') {
        e.preventDefault();
        changeMonth(-1);
        return;
      }
      if (e.key === 'PageDown') {
        e.preventDefault();
        changeMonth(1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevDate = parseLocalDate(selectedDayStr);
        prevDate.setDate(prevDate.getDate() - 1);
        const prevStr = toLocalDateStr(prevDate);
        setSelectedDayStr(prevStr);
        scrollToDay(prevStr);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextDate = parseLocalDate(selectedDayStr);
        nextDate.setDate(nextDate.getDate() + 1);
        const nextStr = toLocalDateStr(nextDate);
        setSelectedDayStr(nextStr);
        scrollToDay(nextStr);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDayStr, year, month]);

  const handleExportICS = () => {
    const list = Object.values(monthAgendasByDate).flat();
    if (!exportAgendasToICS(list, month, year)) {
      showToast('Tidak ada agenda pada bulan ini untuk diekspor');
      return;
    }
    showToast('Jadwal bulan ini diunduh (.ics)');
  };

  const miniCalendarDays: MiniCalendarCell[] = useMemo(
    () => buildMiniCalendarDays(year, month, monthAgendasByDate),
    [year, month, monthAgendasByDate]
  );

  const handleOpenAddAgenda = () => {
    setEditingAgenda({
      title: '',
      type: 'live',
      date: selectedDayStr || todayStr(),
      start: '14:00',
      end: '15:40',
      meetingLink: '',
      topic: '',
      notes: '',
      attachments: [],
      target: { mode: 'all', classIds: [], studentIds: [] },
      classIds: [],
      participantIds: [],
      recurrence: { frequency: 'once' },
    });
    setIsEditModalOpen(true);
  };

  const handleOpenEditAgenda = (agenda: AgendaEntity) => {
    const sourceAgenda = agenda.recurrenceSeriesId
      ? db.agendas.find((a) => a.id === agenda.recurrenceSeriesId) || agenda
      : agenda;
    const inferredTarget: TargetSpec = sourceAgenda.target
      ? normalizeTargetSpec(sourceAgenda.target)
      : normalizeTargetSpec(undefined, sourceAgenda.classIds, sourceAgenda.participantIds);
    setEditingAgenda({
      ...sourceAgenda,
      target: inferredTarget,
      recurrence: sourceAgenda.recurrence || { frequency: 'once' },
    });
    setIsEditModalOpen(true);
    setActiveDrawerAgenda(null);
  };

  const handleSaveAgendaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAgenda || !editingAgenda.title?.trim()) {
      showToast('Judul agenda wajib diisi');
      return;
    }

    const normalizedTarget = normalizeTargetSpec(
      editingAgenda.target,
      editingAgenda.classIds,
      editingAgenda.participantIds
    );

    const payload: Omit<AgendaEntity, 'id'> & { id?: string } = {
      id: editingAgenda.id,
      title: editingAgenda.title.trim(),
      type: editingAgenda.type || 'live',
      date: editingAgenda.date || todayStr(),
      start: editingAgenda.start || '14:00',
      end: editingAgenda.end || '15:40',
      meetingLink: editingAgenda.meetingLink || '',
      topic: editingAgenda.topic || '',
      notes: editingAgenda.notes || '',
      attachments: editingAgenda.attachments || [],
      classIds: normalizedTarget.classIds,
      participantIds: normalizedTarget.studentIds,
      target: normalizedTarget,
      recurrence: editingAgenda.recurrence || { frequency: 'once' },
      createdBy: db.teacherProfile?.name || user?.name || 'Pengajar',
    };

    const saved = dbActions.saveAgenda(payload);
    setIsEditModalOpen(false);
    setEditingAgenda(null);
    showToast(`Agenda "${saved.title}" disimpan.`);
  };

  const handleConfirmCancelAgenda = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!agendaToCancel) return;
    const linkedClassId = agendaToCancel.classIds[0];
    const linkedClass = linkedClassId
      ? db.classes.find((c) => c.id === linkedClassId)
      : undefined;
    const isClassBound =
      Boolean(linkedClass) &&
      (agendaToCancel.id.startsWith('rec-') ||
        agendaToCancel.id.startsWith('live-') ||
        agendaToCancel.type === 'live');

    if (cancelChoice === 'occurrence') {
      dbActions.cancelAgenda(agendaToCancel, cancelAgendaReason);
      showToast(`Sesi tanggal ${formatDateID(agendaToCancel.date)} dibatalkan dan notifikasi dikirim ke siswa.`);
    } else if (cancelChoice === 'weekday') {
      const weekdayNum = parseLocalDate(agendaToCancel.date).getDay();
      if (isClassBound && linkedClassId) {
        dbActions.cancelClassWeekday(
          linkedClassId,
          weekdayNum,
          agendaToCancel.date,
          cancelAgendaReason
        );
      } else {
        const seriesId = agendaToCancel.recurrenceSeriesId || agendaToCancel.id;
        dbActions.cancelAgendaWeekday(
          seriesId,
          weekdayNum,
          agendaToCancel.date,
          cancelAgendaReason
        );
      }
      showToast(`Seluruh jadwal setiap hari tersebut mulai ${formatDateID(agendaToCancel.date)} dibatalkan.`);
    } else if (isClassBound && linkedClassId) {
      dbActions.cancelClass(linkedClassId, cancelAgendaReason);
      showToast('Seluruh jadwal kelas berulang dibatalkan dan notifikasi dikirim ke siswa.');
    } else {
      const seriesId = agendaToCancel.recurrenceSeriesId || agendaToCancel.id;
      dbActions.cancelAgendaSeries(seriesId, cancelAgendaReason);
      showToast('Seluruh jadwal berulang dibatalkan dan notifikasi dikirim ke siswa.');
    }
    setAgendaToCancel(null);
    setCancelAgendaReason('');
    setCancelChoice('occurrence');
    setActiveDrawerAgenda(null);
  };

  const handleSelectMiniCalendarDay = (dateStr: string) => {
    setSelectedDayStr(dateStr);
    const cellDate = parseLocalDate(dateStr);
    if (cellDate.getFullYear() !== year || cellDate.getMonth() !== month) {
      setCurrentMonthDate(new Date(cellDate.getFullYear(), cellDate.getMonth(), 1));
    }
    window.setTimeout(() => scrollToDay(dateStr, 'smooth'), 50);
  };

  return (
    <>
      {isMobile ? (
        <MobileScheduleView
          role={role}
          year={year}
          month={month}
          selectedDayStr={selectedDayStr}
          classes={db.classes}
          currentStudent={currentStudent}
          db={db}
          monthAgendasByDate={monthAgendasByDate}
          uniqueDatesWithAgendas={uniqueDatesWithAgendas}
          classFilter={classFilter}
          typeFilter={typeFilter}
          onlyMine={onlyMine}
          onSelectDay={handleSelectMiniCalendarDay}
          onSetYearMonth={(y, m) => setCurrentMonthDate(new Date(y, m, 1))}
          onChangeMonth={changeMonth}
          onGoToToday={goToToday}
          onChangeClassFilter={setClassFilter}
          onChangeTypeFilter={setTypeFilter}
          onChangeOnlyMine={setOnlyMine}
          onResetFilters={() => {
            setClassFilter('ALL');
            setTypeFilter('ALL');
            setOnlyMine(false);
          }}
          onSelectAgenda={setActiveDrawerAgenda}
          onOpenAddAgenda={handleOpenAddAgenda}
          onExportICS={handleExportICS}
          onPreviewFile={setPreviewFile}
        />
      ) : (
        <div className="w-full max-w-[1180px] mx-auto space-y-5">
          <ScheduleToolbar
            role={role}
            year={year}
            month={month}
            classes={db.classes}
            classFilter={classFilter}
            typeFilter={typeFilter}
            onlyMine={onlyMine}
            showMobileCalendar={showMobileCalendar}
            onExportICS={handleExportICS}
            onOpenAddAgenda={handleOpenAddAgenda}
            onGoToToday={goToToday}
            onChangeMonth={changeMonth}
            onSetYearMonth={(y, m) => setCurrentMonthDate(new Date(y, m, 1))}
            onToggleMobileCalendar={() => setShowMobileCalendar(!showMobileCalendar)}
            onChangeClassFilter={setClassFilter}
            onChangeTypeFilter={setTypeFilter}
            onChangeOnlyMine={setOnlyMine}
            onResetFilters={() => {
              setClassFilter('ALL');
              setTypeFilter('ALL');
              setOnlyMine(false);
            }}
          />

          <div className="bg-surface rounded-xl border border-line overflow-hidden flex flex-col lg:flex-row">
            <AgendaList
              role={role}
              teacherName={db.teacherProfile?.name || 'Pengajar'}
              year={year}
              month={month}
              uniqueDatesWithAgendas={uniqueDatesWithAgendas}
              monthAgendasByDate={monthAgendasByDate}
              classes={db.classes}
              listContainerRef={listContainerRef}
              dayRefs={dayRefs}
              onSelectAgenda={setActiveDrawerAgenda}
              onPreviewFile={setPreviewFile}
              onOpenAddAgenda={handleOpenAddAgenda}
            />

            <MiniCalendar
              month={month}
              selectedDayStr={selectedDayStr}
              showMobileCalendar={showMobileCalendar}
              days={miniCalendarDays}
              monthlySummary={monthlySummary}
              onSelectDay={handleSelectMiniCalendarDay}
            />
          </div>
        </div>
      )}

      <AgendaDrawer
        role={role}
        agenda={activeDrawerAgenda}
        db={db}
        onClose={() => setActiveDrawerAgenda(null)}
        onOpenRoom={(agendaId) => {
          setActiveDrawerAgenda(null);
          navigate(role === 'guru' ? `/guru/ruang/${agendaId}` : `/siswa/ruang/${agendaId}`);
        }}
        onEdit={handleOpenEditAgenda}
        onRequestCancel={(agenda) => {
          setCancelChoice('occurrence');
          setCancelAgendaReason('');
          setAgendaToCancel(agenda);
        }}
        onPreviewFile={setPreviewFile}
      />

      <AgendaFormModal
        isOpen={isEditModalOpen}
        editingAgenda={editingAgenda}
        onChange={setEditingAgenda}
        onSubmit={handleSaveAgendaSubmit}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingAgenda(null);
        }}
      />

      <CancelAgendaSheet
        agenda={agendaToCancel}
        classes={db.classes}
        reason={cancelAgendaReason}
        choice={cancelChoice}
        onChangeReason={setCancelAgendaReason}
        onChangeChoice={setCancelChoice}
        onConfirm={handleConfirmCancelAgenda}
        onClose={() => {
          setAgendaToCancel(null);
          setCancelAgendaReason('');
          setCancelChoice('occurrence');
        }}
      />

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />
    </>
  );
};
