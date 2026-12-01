// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { createEmptyDatabase, getDbSnapshot, persistDb } from '../store/persistence';
import { dbActions } from '../store/db';
import {
  buildClassSessionTiles,
  expandAgendasInRange,
  resolveRoomSession,
} from '../store/selectors';
import { downloadPrivateFileBlob } from '../lib/supabase/repos/storageRepo';
import { buildDiffMutations } from '../lib/supabase/repos/syncDiff';
import { SiswaRuangKelasScreen } from '../screens/SiswaRuangKelasScreen';
import { GuruRuangKelasScreen } from '../screens/GuruRuangKelasScreen';
import { AgendaDrawer } from '../components/schedule/AgendaDrawer';
import { AgendaFormModal } from '../components/schedule/AgendaFormModal';
import { CancelAgendaSheet } from '../components/schedule/CancelAgendaSheet';
import { ChatBubble } from '../components/chat/ChatBubble';
import type { User } from '../types';
import { DEFAULT_TEACHER_PROFILE, type ChatMessage, type ClassEntity, type HanlyDatabase } from '../store/types';

let mockUser: User | null = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    authLoading: false,
    isConfigured: false,
    needsOnboarding: false,
  }),
}));

function makeSeededDb(): HanlyDatabase {
  const db = createEmptyDatabase();
  const cls: ClassEntity = {
    id: 'cls-1',
    code: 'HSK3-A',
    name: 'Mandarin Intensif HSK 3',
    level: 'HSK 3',
    educationLevel: 'mahasiswa',
    teacherId: 'tea-1',
    scheduleText: 'Senin & Rabu 14:00 - 16:00 WIB',
    recurrence: {
      days: [1, 3],
      start: '14:00',
      end: '16:00',
      startDate: '2026-12-07',
      until: '2026-12-23',
    },
    meetingLink: 'https://meet.google.com/hanly-room',
    status: 'aktif',
    studentIds: ['stu-1'],
    capacity: 20,
    progress: { done: 2, total: 6 },
  };
  db.classes = [cls];
  db.students = [
    {
      id: 'stu-1',
      name: 'Budi Santoso',
      hanzi: '文迪',
      email: 'budi@hanly.id',
      nim: '2601',
      univ: 'UI',
      city: 'Jakarta',
      hskLevel: 'HSK 3',
      avatarInitials: 'BS',
      createdAt: '2026-11-01',
    },
  ];
  db.agendas = [
    {
      id: 'ag-direct-1',
      type: 'live',
      title: 'Pertemuan Pembukaan HSK 3',
      date: '2026-12-07',
      start: '14:00',
      end: '16:00',
      classIds: ['cls-1'],
      participantIds: ['stu-1'],
      target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
      meetingLink: 'https://meet.google.com/hanly-room',
      topic: 'Tata Bahasa 把',
      notes: 'Bawa modul PDF',
      attachments: [],
      createdBy: 'Laoshi Lin',
    },
  ];
  db.materials = [
    {
      id: 'mat-1',
      title: 'Modul PDF Bab 1',
      hanzi: '第一课',
      level: 'HSK 3',
      category: 'Kosakata',
      type: 'PDF',
      description: 'Ringkasan kosakata',
      classIds: ['cls-1'],
      target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
      attachments: [
        {
          id: 'att-1',
          name: 'bab1.pdf',
          size: 20480,
          mime: 'application/pdf',
          blobKey: 'materials:tea-1/bab1.pdf',
        },
      ],
      status: 'published',
      createdAt: '2026-12-01',
      views: 0,
      likes: 0,
    },
  ];
  return db;
}

const originalAnimate = typeof Element !== 'undefined' ? Element.prototype.animate : undefined;

describe('Ruang Kelas, Class Cancellation, Storage & Chat Fixes', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUser = null;
    persistDb(makeSeededDb());
    if (typeof Element !== 'undefined') {
      Element.prototype.animate = (() => ({
        cancel: () => {},
        finish: () => {},
        pause: () => {},
        play: () => {},
        reverse: () => {},
        commitStyles: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        finished: Promise.resolve(),
        currentTime: 0,
        playbackRate: 1,
      })) as unknown as typeof Element.prototype.animate;
    }
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    if (typeof Element !== 'undefined' && originalAnimate) {
      Element.prototype.animate = originalAnimate;
    }
  });

  it('resolves direct, recurring calendar (rec-), and live- class sessions reliably', () => {
    const db = getDbSnapshot();

    const direct = resolveRoomSession(db, 'ag-direct-1', '2026-12-07');
    expect(direct?.agenda.id).toBe('ag-direct-1');
    expect(direct?.cls?.id).toBe('cls-1');

    // Future recurring calendar date outside immediate local day
    const recurring = resolveRoomSession(db, 'rec-cls-1-2026-12-16', '2026-12-01');
    expect(recurring?.agenda.id).toBe('rec-cls-1-2026-12-16');
    expect(recurring?.agenda.date).toBe('2026-12-16');
    expect(recurring?.cls?.id).toBe('cls-1');

    // Arbitrary date on recurring prefix falls back cleanly without "Tidak Ditemukan"
    const arbitraryRec = resolveRoomSession(db, 'rec-cls-1-2027-02-10', '2026-12-01');
    expect(arbitraryRec?.agenda.date).toBe('2027-02-10');
    expect(arbitraryRec?.cls?.id).toBe('cls-1');

    const liveEntry = resolveRoomSession(db, 'live-cls-1', '2026-12-07');
    expect(liveEntry?.cls?.id).toBe('cls-1');
    expect(liveEntry?.agenda).toBeTruthy();
  });

  it('cancels and restores a class while filtering cancelled classes and respecting startDate/until bounds', () => {
    const initialDb = getDbSnapshot();
    const beforeRange = expandAgendasInRange(initialDb, '2026-12-01', '2026-12-25');
    // startDate is 2026-12-07 (Mon), so Dec 2 (Wed) must NOT appear; Dec 7, 9, 14, 16, 21, 23 appear
    expect(beforeRange.every((a) => a.date >= '2026-12-07' && a.date <= '2026-12-23')).toBe(true);
    expect(beforeRange.map((a) => a.date)).toContain('2026-12-09');

    dbActions.cancelClass('cls-1', 'Pengajar berhalangan hadir');
    const cancelledDb = getDbSnapshot();
    expect(cancelledDb.classes[0].cancelled).toBe(true);
    expect(cancelledDb.classes[0].cancelReason).toBe('Pengajar berhalangan hadir');
    expect(
      cancelledDb.notifications.some((n) => n.title.includes('Kelas Dibatalkan'))
    ).toBe(true);

    // Recurring expansions stop when class is cancelled
    const duringCancel = expandAgendasInRange(cancelledDb, '2026-12-08', '2026-12-25').filter(
      (a) => a.id.startsWith('rec-cls-1-')
    );
    expect(duringCancel).toHaveLength(0);

    dbActions.restoreClass('cls-1');
    const restoredDb = getDbSnapshot();
    expect(restoredDb.classes[0].cancelled).toBe(false);
    const afterRestore = expandAgendasInRange(restoredDb, '2026-12-08', '2026-12-25');
    expect(afterRestore.some((a) => a.id === 'rec-cls-1-2026-12-09')).toBe(true);
  });

  it('bounds buildClassSessionTiles between class recurrence startDate and until', () => {
    const db = getDbSnapshot();
    const cls = db.classes[0];
    const tiles = buildClassSessionTiles(db, cls, db.agendas[0], '2026-12-01');
    expect(tiles).toHaveLength(6);
    expect(tiles[0].date).toBe('2026-12-07');
    expect(tiles[tiles.length - 1].date <= '2026-12-23').toBe(true);
  });

  it('returns null instead of a fake sample PDF when a remote storage key fails to download', async () => {
    const blob = await downloadPrivateFileBlob(
      'materials:nonexistent-teacher/missing-file.pdf',
      'missing-file.pdf',
      'materials'
    );
    expect(blob).toBeNull();
  });

  it('renders synced Ruang Kelas navigation without Forum, with Gradebook, Presensi, People, More -> Asesmen, and Pustaka Materi in Aktivitas sesi', () => {
    mockUser = {
      id: 'stu-1',
      studentId: 'stu-1',
      name: 'Budi Santoso',
      email: 'budi@hanly.id',
      role: 'siswa',
      avatarInitials: 'BS',
    };

    const { container: siswaContainer } = render(
      <MemoryRouter initialEntries={['/siswa/ruang/rec-cls-1-2026-12-09']}>
        <Routes>
          <Route path="/siswa/ruang/:agendaId" element={<SiswaRuangKelasScreen />} />
        </Routes>
      </MemoryRouter>
    );

    expect(siswaContainer.textContent).not.toContain('Forum');
    expect(siswaContainer.textContent).toContain('Gradebook');
    expect(siswaContainer.textContent).toContain('Presensi');
    expect(siswaContainer.textContent).toContain('People');
    expect(siswaContainer.textContent).toContain('More');
    expect(siswaContainer.textContent).toContain('Aktivitas di sesi ini');
    expect(siswaContainer.textContent).toContain('Pustaka Materi');
    // Modul Pelajaran PDFs (bab1.pdf) must NOT be mixed/duplicated inside Aktivitas di sesi ini
    expect(siswaContainer.textContent).not.toContain('bab1.pdf');

    // Open More sheet on Siswa screen -> Asesmen & Kuis appears
    fireEvent.click(screen.getAllByText('More')[0]);
    expect(screen.getByText('Asesmen & Kuis')).toBeTruthy();

    cleanup();

    mockUser = {
      id: 'tea-1',
      teacherId: 'tea-1',
      name: 'Laoshi Lin',
      email: 'lin@hanly.id',
      role: 'guru',
      avatarInitials: 'LL',
    };

    const { container: guruContainer } = render(
      <MemoryRouter initialEntries={['/guru/ruang/rec-cls-1-2026-12-09']}>
        <Routes>
          <Route path="/guru/ruang/:agendaId" element={<GuruRuangKelasScreen />} />
        </Routes>
      </MemoryRouter>
    );

    expect(guruContainer.textContent).not.toContain('Forum');
    expect(guruContainer.textContent).toContain('Gradebook');
    expect(guruContainer.textContent).toContain('Presensi');
    expect(guruContainer.textContent).toContain('People');
    expect(guruContainer.textContent).toContain('More');
    expect(guruContainer.textContent).toContain('Aktivitas di sesi ini');
    expect(guruContainer.textContent).toContain('Pustaka Materi');

    fireEvent.click(screen.getByText('Batalkan Sesi'));
    expect(screen.getByText('Khusus 9 Des 2026 saja')).toBeTruthy();
    expect(screen.getByText('Setiap hari Rabu')).toBeTruthy();
  });

  it('keeps ChatBubble message action popover compact (w-44) and clamped inside viewport for Guru & Siswa', () => {
    const msg: ChatMessage = {
      id: 'msg-1',
      threadId: 'stu-1',
      senderRole: 'guru',
      senderId: 'tea-1',
      type: 'text',
      text: 'Halo siswa, silakan cek PDF baru.',
      attachments: [],
      createdAt: '2026-12-01T10:00:00Z',
      status: 'sent',
    };

    render(
      <MemoryRouter>
        <ChatBubble
          message={msg}
          isOwn={true}
          userRole="guru"
          onReply={vi.fn()}
          onCopy={vi.fn()}
          onDeleteForAll={vi.fn()}
          onForwardToNote={vi.fn()}
          onToggleFollowUp={vi.fn()}
          onPreviewFile={vi.fn()}
          onOpenLightbox={vi.fn()}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByLabelText('Opsi pesan'));
    const menu = screen.getByRole('menu');
    expect(menu.className).toContain('fixed');
    expect(menu.className).toContain('w-44');
    expect(menu.className).toContain('max-w-[calc(100vw-1.5rem)]');
    expect(menu.className).not.toContain('w-52');
    expect(screen.getByText('Hapus untuk semua')).toBeTruthy();
  });

  it('masks raw UUID in agenda.createdBy and emits class_cancelled / class_restored diff hints for student notification fanout', () => {
    const db = getDbSnapshot();
    db.teacherProfile = {
      ...(db.teacherProfile || DEFAULT_TEACHER_PROFILE),
      name: 'Jason',
    };
    const uuidAgenda = {
      ...db.agendas[0],
      createdBy: 'de557ba2-13d5-4b53-af83-f4406b08cc1e',
    };

    render(
      <MemoryRouter>
        <AgendaDrawer
          role="siswa"
          agenda={uuidAgenda}
          db={db}
          onClose={vi.fn()}
          onOpenRoom={vi.fn()}
          onEdit={vi.fn()}
          onRequestCancel={vi.fn()}
          onPreviewFile={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(document.body.textContent).toContain('Jason');
    expect(document.body.textContent).not.toContain('de557ba2-13d5-4b53-af83-f4406b08cc1e');

    const prev = makeSeededDb();
    const cancelled = {
      ...prev,
      classes: [{ ...prev.classes[0], cancelled: true, cancelReason: 'Sakit demam' }],
    };
    const teacherUser: User = {
      id: 'tea-1',
      teacherId: 'tea-1',
      name: 'Jason',
      email: 'jason@hanly.id',
      role: 'guru',
      avatarInitials: 'JS',
    };
    const cancelDiffs = buildDiffMutations(prev, cancelled, teacherUser, {});
    expect(cancelDiffs.find((d) => d.collection === 'class')?.eventHint).toBe('class_cancelled');

    const restored = {
      ...cancelled,
      classes: [{ ...cancelled.classes[0], cancelled: false, cancelReason: undefined }],
    };
    const restoreDiffs = buildDiffMutations(cancelled, restored, teacherUser, {});
    expect(restoreDiffs.find((d) => d.collection === 'class')?.eventHint).toBe('class_restored');
  });

  it('supports weekly weekday agendas (e.g. every Tuesday Dec 8, 15, 22, 29), single-date vs every-weekday cancellation, and UI choices', () => {
    const savedSeries = dbActions.saveAgenda({
      type: 'live',
      title: 'Kelas Percakapan Selasa',
      date: '2026-12-08',
      start: '19:00',
      end: '20:00',
      classIds: ['cls-1'],
      participantIds: ['stu-1'],
      target: { mode: 'classes', classIds: ['cls-1'], studentIds: [] },
      meetingLink: 'https://meet.google.com/selasa-hanly',
      topic: 'Nada Mandarin',
      notes: 'Hadir tepat waktu',
      attachments: [],
      recurrence: { frequency: 'weekly', weekdays: [2], until: '2026-12-31' },
      createdBy: 'Jason',
    });

    const dbWithWeekly = getDbSnapshot();
    const expanded = expandAgendasInRange(dbWithWeekly, '2026-12-01', '2026-12-31').filter(
      (a) => a.recurrenceSeriesId === savedSeries.id
    );
    expect(expanded.map((a) => a.date)).toEqual([
      '2026-12-08',
      '2026-12-15',
      '2026-12-22',
      '2026-12-29',
    ]);

    const dec08Occurrence = expanded.find((a) => a.date === '2026-12-08')!;
    const dec15Occurrence = expanded.find((a) => a.date === '2026-12-15')!;
    expect(dec15Occurrence.id).toBe(`recag-${savedSeries.id}-2026-12-15`);
    const resolvedRoom = resolveRoomSession(dbWithWeekly, dec15Occurrence.id, '2026-12-08');
    expect(resolvedRoom?.agenda.date).toBe('2026-12-15');
    expect(resolvedRoom?.cls?.id).toBe('cls-1');

    // Cancel ONLY Dec 8 -> Dec 15, 22, 29 stay active
    dbActions.cancelAgenda(dec08Occurrence, 'Pengajar ada urusan tanggal 8');
    const afterSingleCancel = getDbSnapshot();
    const expandedAfterSingle = expandAgendasInRange(afterSingleCancel, '2026-12-01', '2026-12-31').filter(
      (a) => a.recurrenceSeriesId === savedSeries.id
    );
    expect(expandedAfterSingle.map((a) => a.date)).toEqual([
      '2026-12-15',
      '2026-12-22',
      '2026-12-29',
    ]);
    expect(
      afterSingleCancel.notifications.some(
        (n) => n.title.includes('Agenda Dibatalkan') && n.body.includes('Pengajar ada urusan tanggal 8')
      )
    ).toBe(true);

    const teacherUser: User = {
      id: 'tea-1',
      teacherId: 'tea-1',
      name: 'Jason',
      email: 'jason@hanly.id',
      role: 'guru',
      avatarInitials: 'JS',
    };
    const occurrenceDiff = buildDiffMutations(dbWithWeekly, afterSingleCancel, teacherUser, {}).find(
      (d) => d.collection === 'agenda' && d.id === savedSeries.id
    );
    expect(occurrenceDiff?.eventHint).toBe('agenda_occurrence_cancelled');
    expect(occurrenceDiff?.eventMeta?.cancelledDate).toBe('2026-12-08');

    // Cancel EVERY Tuesday starting Dec 15 -> Dec 15, 22, 29 are all cancelled
    dbActions.cancelAgendaWeekday(savedSeries.id, 2, '2026-12-15', 'Selasa dialihkan ke semester baru');
    const afterWeekdayCancel = getDbSnapshot();
    const expandedAfterWeekday = expandAgendasInRange(afterWeekdayCancel, '2026-12-01', '2026-12-31').filter(
      (a) => a.recurrenceSeriesId === savedSeries.id
    );
    expect(expandedAfterWeekday).toHaveLength(0);
    const weekdayDiff = buildDiffMutations(afterSingleCancel, afterWeekdayCancel, teacherUser, {}).find(
      (d) => d.collection === 'agenda' && d.id === savedSeries.id
    );
    expect(weekdayDiff?.eventHint).toBe('agenda_weekday_cancelled');
    expect(weekdayDiff?.eventMeta).toEqual({ cancelledDate: '2026-12-15', cancelledWeekday: 2 });

    // Cancel ONLY Mondays on a Mon+Wed recurring class (cls-1) from Dec 14 onwards -> Wednesdays stay active
    dbActions.cancelClassWeekday('cls-1', 1, '2026-12-14', 'Hari Senin libur');
    const afterClassWeekdayCancel = getDbSnapshot();
    const clsSessionsAfterMonCancel = expandAgendasInRange(afterClassWeekdayCancel, '2026-12-07', '2026-12-23')
      .filter((a) => a.id.startsWith('rec-cls-1-'))
      .map((a) => a.date);
    expect(clsSessionsAfterMonCancel).toEqual(['2026-12-09', '2026-12-16', '2026-12-23']);

    // UI verification: AgendaFormModal 2 schedule choices for Tuesday Dec 8
    const onChangeSpy = vi.fn();
    render(
      <MemoryRouter>
        <AgendaFormModal
          isOpen={true}
          editingAgenda={{ title: 'Sesi Baru', date: '2026-12-08', recurrence: { frequency: 'once' } }}
          onChange={onChangeSpy}
          onSubmit={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Khusus tanggal ini')).toBeTruthy();
    expect(screen.getByText('Setiap hari Selasa di jam ini')).toBeTruthy();
    fireEvent.click(screen.getByText('Setiap hari Selasa di jam ini'));
    expect(onChangeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        recurrence: expect.objectContaining({ frequency: 'weekly', weekdays: [2] }),
      })
    );
    cleanup();

    // UI verification: CancelAgendaSheet 2 cancel choices for Tuesday Dec 8
    const onChoiceSpy = vi.fn();
    render(
      <MemoryRouter>
        <CancelAgendaSheet
          agenda={dec08Occurrence}
          reason=""
          choice="occurrence"
          onChangeReason={vi.fn()}
          onChangeChoice={onChoiceSpy}
          onConfirm={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Khusus 8 Des 2026 saja')).toBeTruthy();
    expect(screen.getByText('Setiap hari Selasa')).toBeTruthy();
    fireEvent.click(screen.getByText('Setiap hari Selasa'));
    expect(onChoiceSpy).toHaveBeenCalledWith('weekday');
  });
});
