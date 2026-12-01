// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createEmptyDatabase, getDbSnapshot, persistDb } from '../store/persistence';
import { dbActions } from '../store/db';
import { expandAgendasInRange } from '../store/selectors';
import { buildDiffMutations } from '../lib/supabase/repos/syncDiff';
import { AgendaList } from '../components/schedule/AgendaList';
import { CancelAgendaSheet } from '../components/schedule/CancelAgendaSheet';
import { GuruRuangSheets } from '../components/ruang/GuruRuangSheets';
import { NotificationDropdown } from '../components/NotificationDropdown';
import { DEFAULT_TEACHER_PROFILE, type ClassEntity, type HanlyDatabase } from '../store/types';
import type { User } from '../types';

let mockUser: User | null = null;
const storedClassRows: Array<Record<string, unknown>> = [];

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    authLoading: false,
    isConfigured: false,
    needsOnboarding: false,
  }),
}));

vi.mock('../lib/supabase/client', () => ({
  isSupabaseConfigured: false,
  supabase: {
    from: (table: string) => {
      if (table === 'classes') {
        return {
          upsert: (payload: Record<string, unknown>) => {
            const updatedAt = '2026-12-01T12:00:00.000Z';
            const nextRow = {
              ...payload,
              deleted_at: null,
              updated_at: updatedAt,
            };
            const idx = storedClassRows.findIndex((r) => r.id === payload.id);
            if (idx >= 0) storedClassRows[idx] = nextRow;
            else storedClassRows.push(nextRow);
            return {
              select: () => ({
                maybeSingle: async () => ({ data: { updated_at: updatedAt }, error: null }),
              }),
            };
          },
          select: () => ({
            is: () => ({
              order: () => ({
                limit: async () => ({ data: [...storedClassRows], error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'class_members') {
        const emptyResult = Promise.resolve({ data: [], error: null });
        return {
          select: () => ({
            in: () => ({
              in: () => emptyResult,
            }),
          }),
          upsert: () => ({
            then: (onFulfilled?: () => void) => {
              onFulfilled?.();
              return Promise.resolve();
            },
          }),
        };
      }
      return {
        select: () => ({ data: [], error: null }),
      };
    },
  },
}));

import { fetchClassesPage, upsertClassToSupabase } from '../lib/supabase/repos/classesRepo';

function makeSeededDb(): HanlyDatabase {
  const db = createEmptyDatabase();
  const cls: ClassEntity = {
    id: 'cls-1',
    code: 'I-A',
    name: 'Intermediate',
    level: 'HSK 3',
    educationLevel: 'mahasiswa',
    teacherId: 'tea-1',
    scheduleText: 'Selasa & Kamis 11:20 - 13:00 WIB',
    recurrence: {
      days: [2, 4],
      start: '11:20',
      end: '13:00',
      startDate: '2026-12-01',
      until: '2026-12-31',
    },
    meetingLink: 'https://meet.google.com/ia-room',
    status: 'aktif',
    studentIds: ['stu-uuid-1'],
    capacity: 20,
    progress: { done: 1, total: 12 },
  };
  db.classes = [cls];
  db.students = [
    {
      id: 'stu-uuid-1',
      name: 'Nadia Putri',
      hanzi: '娜迪亚',
      email: 'nadia@hanly.id',
      nim: '2602',
      univ: 'UI',
      city: 'Jakarta',
      hskLevel: 'HSK 3',
      avatarInitials: 'NP',
      createdAt: '2026-11-01',
    },
  ];
  db.teacherProfile = {
    ...(db.teacherProfile || DEFAULT_TEACHER_PROFILE),
    id: 'tea-1',
    name: 'Jason',
  };
  return db;
}

const originalAnimate = typeof Element !== 'undefined' ? Element.prototype.animate : undefined;

describe('Jadwal Batalkan Cleanup, Series Cancel & Guru-Siswa Sync', () => {
  beforeEach(() => {
    localStorage.clear();
    storedClassRows.length = 0;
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

  it('does not render an inline Batalkan button next to Live Class on /guru/jadwal AgendaList cards', () => {
    const db = getDbSnapshot();
    const expanded = expandAgendasInRange(db, '2026-12-01', '2026-12-10');
    const dec08 = expanded.find((a) => a.date === '2026-12-08')!;
    expect(dec08).toBeTruthy();

    render(
      <MemoryRouter>
        <AgendaList
          role="guru"
          teacherName="Jason"
          year={2026}
          month={11}
          uniqueDatesWithAgendas={['2026-12-08']}
          monthAgendasByDate={{ '2026-12-08': [dec08] }}
          classes={db.classes}
          listContainerRef={React.createRef()}
          dayRefs={{ current: {} }}
          onSelectAgenda={vi.fn()}
          onPreviewFile={vi.fn()}
          onOpenAddAgenda={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Kelas I-A: Intermediate')).toBeTruthy();
    expect(screen.getAllByText('Live Class').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Batalkan' })).toBeNull();
  });

  it('exposes occurrence, weekday, and full series cancel choices in CancelAgendaSheet and GuruRuangSheets', () => {
    const db = getDbSnapshot();
    const expanded = expandAgendasInRange(db, '2026-12-01', '2026-12-10');
    const dec08 = expanded.find((a) => a.date === '2026-12-08')!;

    const onChangeChoice = vi.fn();
    render(
      <MemoryRouter>
        <CancelAgendaSheet
          agenda={dec08}
          reason=""
          choice="occurrence"
          onChangeReason={vi.fn()}
          onChangeChoice={onChangeChoice}
          onConfirm={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Khusus 8 Des 2026 saja')).toBeTruthy();
    expect(screen.getByText('Setiap hari Selasa')).toBeTruthy();
    expect(screen.getByText('Semua jadwal berulang')).toBeTruthy();

    fireEvent.click(screen.getByText('Semua jadwal berulang'));
    expect(onChangeChoice).toHaveBeenCalledWith('series');

    cleanup();

    const onCancelSession = vi.fn();
    render(
      <MemoryRouter>
        <GuruRuangSheets
          activeSheet="cancel"
          onClose={vi.fn()}
          onOpenSheet={vi.fn()}
          currentAgenda={dec08}
          sessionDate="2026-12-08"
          classmates={db.students}
          classQuizzes={[]}
          attempts={[]}
          attendanceRecords={[]}
          teacherName="Jason"
          onToggleAttendance={vi.fn()}
          onMarkAllPresent={vi.fn()}
          onCancelSession={onCancelSession}
          onNavigate={vi.fn()}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('Semua jadwal berulang'));
    expect(screen.getByRole('button', { name: /Batalkan Semua Jadwal/i })).toBeTruthy();
  });

  it('cancels recurring class occurrence on ClassEntity cleanly without synthetic agenda leak and emits sync diff', () => {
    const beforeDb = getDbSnapshot();
    const expanded = expandAgendasInRange(beforeDb, '2026-12-01', '2026-12-15');
    const dec08 = expanded.find((a) => a.date === '2026-12-08')!;

    dbActions.cancelAgenda(dec08, 'Pengajar dinas luar kota');
    const afterDb = getDbSnapshot();

    expect(afterDb.agendas.some((a) => a.id.startsWith('rec-'))).toBe(false);
    expect(afterDb.classes[0].recurrence.excludedDates).toContain('2026-12-08');
    expect(afterDb.classes[0].recurrence.excludedDateReasons?.['2026-12-08']).toBe(
      'Pengajar dinas luar kota'
    );

    const remainingDates = expandAgendasInRange(afterDb, '2026-12-01', '2026-12-15').map(
      (a) => a.date
    );
    expect(remainingDates).not.toContain('2026-12-08');
    expect(remainingDates).toContain('2026-12-10');
    expect(remainingDates).toContain('2026-12-15');

    expect(
      afterDb.notifications.some(
        (n) => n.title.includes('Sesi Dibatalkan') && n.body.includes('Pengajar dinas luar kota')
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
    const clsDiff = buildDiffMutations(beforeDb, afterDb, teacherUser, {}).find(
      (d) => d.collection === 'class' && d.id === 'cls-1'
    );
    expect(clsDiff?.eventHint).toBe('class_occurrence_cancelled');
    expect(clsDiff?.eventMeta?.cancelledDate).toBe('2026-12-08');
  });

  it('round-trips excludedDates, excludedDateReasons, excludedWeekdays, and cancelled state through classesRepo', async () => {
    dbActions.cancelClassDate('cls-1', '2026-12-08', 'Sakit mendadak');
    dbActions.cancelClassWeekday('cls-1', 4, '2026-12-10', 'Kamis dialihkan');
    dbActions.cancelClass('cls-1', 'Libur akhir semester');

    const cls = getDbSnapshot().classes[0];
    await upsertClassToSupabase(cls, '00000000-0000-4000-8000-000000000001');
    const page = await fetchClassesPage({});
    expect(page.items).toHaveLength(1);

    const hydrated = page.items[0];
    expect(hydrated.cancelled).toBe(true);
    expect(hydrated.cancelReason).toBe('Libur akhir semester');
    expect(hydrated.recurrence.excludedDates).toEqual(['2026-12-08']);
    expect(hydrated.recurrence.excludedDateReasons).toEqual({ '2026-12-08': 'Sakit mendadak' });
    expect(hydrated.recurrence.excludedWeekdays).toEqual([
      { weekday: 4, fromDate: '2026-12-10', reason: 'Kamis dialihkan' },
    ]);
  });

  it('syncs unread badge and visibility in NotificationDropdown using Supabase user.id', () => {
    const db = getDbSnapshot();
    db.notifications = [
      {
        id: 'notif-1',
        type: 'kelas',
        title: 'Kelas Dibatalkan: I-A',
        body: 'Kelas dibatalkan karena guru berhalangan.',
        createdAt: '2026-12-01 09:00',
        readBy: [],
        audience: { role: 'siswa', classIds: ['cls-1'] },
        link: '/siswa/kelas',
        sender: { name: 'Jason', role: 'Pengajar' },
      },
      {
        id: 'notif-2',
        type: 'kelas',
        title: 'Sesi Dibatalkan: I-A (2026-12-08)',
        body: 'Sesi khusus tanggal 8 Des dibatalkan.',
        createdAt: '2026-12-01 09:05',
        readBy: ['stu-uuid-1'],
        audience: { role: 'siswa', classIds: ['cls-1'] },
        link: '/siswa/jadwal',
        sender: { name: 'Jason', role: 'Pengajar' },
      },
    ];
    persistDb(db);

    mockUser = {
      id: 'stu-uuid-1',
      studentId: 'stu-uuid-1',
      name: 'Nadia Putri',
      email: 'nadia@hanly.id',
      role: 'siswa',
      avatarInitials: 'NP',
    };

    render(
      <MemoryRouter>
        <NotificationDropdown userRole="siswa" userEmail="nadia@hanly.id" />
      </MemoryRouter>
    );

    const bell = screen.getByLabelText('Pusat Notifikasi');
    expect(bell.textContent).toContain('1');

    fireEvent.click(bell);
    expect(screen.getByText('Kelas Dibatalkan: I-A')).toBeTruthy();
    expect(screen.getByText('Sesi Dibatalkan: I-A (2026-12-08)')).toBeTruthy();

    fireEvent.click(screen.getByText('Kelas Dibatalkan: I-A'));
    expect(getDbSnapshot().notifications[0].readBy).toContain('stu-uuid-1');
  });
});
