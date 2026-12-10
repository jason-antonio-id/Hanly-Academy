// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { TutorChatMessage, TutorChatSession } from '../store/types';
import type { User } from '../types';

const mockUserDocsState = {
  userDocsByCollection: {} as Record<string, Array<Record<string, unknown>>>,
};

vi.mock('../lib/supabase/client', () => ({
  isSupabaseConfigured: false,
  getAccessToken: async () => '',
  supabase: {
    from: (table: string) => {
      let colFilter = '';
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (field: string, val: string) => {
          if (field === 'collection') colFilter = val;
          return chain;
        },
        is: () => chain,
        order: () => chain,
        limit: async () => {
          if (table === 'user_docs') {
            return { data: mockUserDocsState.userDocsByCollection[colFilter] || [], error: null };
          }
          return { data: [], error: null };
        },
        range: async () => {
          if (table === 'user_docs') {
            return { data: mockUserDocsState.userDocsByCollection[colFilter] || [], error: null };
          }
          return { data: [], error: null };
        },
      };
      return chain;
    },
  },
}));

const mockAuthUser: User = {
  id: 'stu-sync-1',
  studentId: 'stu-sync-1',
  name: 'Rani Uji',
  email: 'rani@example.test',
  role: 'siswa',
  avatarInitials: 'RU',
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    authLoading: false,
    isConfigured: false,
    needsOnboarding: false,
    signInWithPassword: vi.fn(),
    signUpWithPassword: vi.fn(),
    resendConfirmation: vi.fn(),
    sendPasswordReset: vi.fn(),
    updatePassword: vi.fn(),
    signInWithGoogle: vi.fn(),
    completeOnboarding: vi.fn(),
    refreshProfile: vi.fn(),
    logout: vi.fn(),
  }),
}));

import { fetchUserDocsAndGovernance, repairTutorLinks } from '../lib/supabase/repos/userDocsRepo';
import { toPgUuid } from '../lib/supabase/repos/shared';
import { applyHydrateSnapshotWithTombstones } from '../lib/supabase/repos/syncBridge';
import { createEmptyDatabase, persistDb } from '../store/persistence';
import { AiChatView } from '../components/chat/AiChatView';
import { readLastTutorSessionId } from '../hooks/usePersistentDraft';

describe('Bagian A: Ketahanan riwayat chat Xiao Bao & Asisten Guru', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUserDocsState.userDocsByCollection = {};
  });

  afterEach(() => {
    cleanup();
  });

  it('mempertahankan id asli sesi dari data.id saat hydrate dari user_docs sehingga pesan tetap terhubung', async () => {
    const originalSessionId = 'tchat_abc';
    const hashedUuid = toPgUuid(originalSessionId);
    const msg1Id = 'tmsg_1';
    const msg2Id = 'tmsg_2';

    mockUserDocsState.userDocsByCollection = {
      tutor_session: [
        {
          id: hashedUuid,
          owner_id: 'stu-sync-1',
          collection: 'tutor_session',
          data: {
            id: originalSessionId,
            ownerId: 'stu-sync-1',
            role: 'siswa',
            title: 'Belajar Nada 3',
            createdAt: '2026-12-08T10:00:00.000Z',
            updatedAt: '2026-12-08T10:05:00.000Z',
          },
          shared_with_teacher_id: null,
        },
      ],
      tutor_message: [
        {
          id: toPgUuid(msg1Id),
          owner_id: 'stu-sync-1',
          collection: 'tutor_message',
          data: {
            id: msg1Id,
            sessionId: originalSessionId,
            ownerId: 'stu-sync-1',
            role: 'user',
            text: 'Bagaimana cara membedakan nada ke-2 dan ke-3?',
            createdAt: '2026-12-08T10:01:00.000Z',
          },
          shared_with_teacher_id: null,
        },
        {
          id: toPgUuid(msg2Id),
          owner_id: 'stu-sync-1',
          collection: 'tutor_message',
          data: {
            id: msg2Id,
            sessionId: originalSessionId,
            ownerId: 'stu-sync-1',
            role: 'assistant',
            text: 'Nada ke-2 naik terus, sedangkan nada ke-3 turun dulu lalu naik.',
            createdAt: '2026-12-08T10:02:00.000Z',
          },
          shared_with_teacher_id: null,
        },
      ],
    };

    const bundle = await fetchUserDocsAndGovernance('stu-sync-1', []);
    expect(bundle.tutorSessions).toHaveLength(1);
    expect(bundle.tutorSessions[0].id).toBe(originalSessionId);
    expect(bundle.tutorMessages).toHaveLength(2);
    expect(bundle.tutorMessages.every((m) => m.sessionId === originalSessionId)).toBe(true);
    expect(bundle.tutorMessages.map((m) => m.id)).toEqual([msg1Id, msg2Id]);
  });

  it('repairTutorLinks menautkan ulang pesan yatim ketika sesi server tidak punya data.id dan memakai row.id UUID', async () => {
    const legacySessionId = 'tchat_legacy';
    const hashedSessionUuid = toPgUuid(legacySessionId);

    mockUserDocsState.userDocsByCollection = {
      tutor_session: [
        {
          id: hashedSessionUuid,
          owner_id: 'stu-sync-1',
          collection: 'tutor_session',
          data: {
            ownerId: 'stu-sync-1',
            role: 'siswa',
            title: 'Sesi Lama',
            createdAt: '2026-12-07T08:00:00.000Z',
            updatedAt: '2026-12-07T08:05:00.000Z',
          },
          shared_with_teacher_id: null,
        },
      ],
      tutor_message: [
        {
          id: toPgUuid('tmsg_legacy_1'),
          owner_id: 'stu-sync-1',
          collection: 'tutor_message',
          data: {
            id: 'tmsg_legacy_1',
            sessionId: legacySessionId,
            ownerId: 'stu-sync-1',
            role: 'user',
            text: 'Pertanyaan lama yang sempat yatim',
            createdAt: '2026-12-07T08:01:00.000Z',
          },
          shared_with_teacher_id: null,
        },
      ],
    };

    const bundle = await fetchUserDocsAndGovernance('stu-sync-1', []);
    expect(bundle.tutorSessions[0].id).toBe(hashedSessionUuid);
    expect(bundle.tutorMessages[0].sessionId).toBe(hashedSessionUuid);

    // Direct helper check
    const sessions: TutorChatSession[] = [
      {
        id: hashedSessionUuid,
        ownerId: 'stu-sync-1',
        role: 'siswa',
        title: 'Sesi Lama',
        createdAt: '2026-12-07T08:00:00.000Z',
        updatedAt: '2026-12-07T08:05:00.000Z',
      },
    ];
    const orphanMsgs: TutorChatMessage[] = [
      {
        id: 'tmsg_legacy_1',
        sessionId: legacySessionId,
        ownerId: 'stu-sync-1',
        role: 'user',
        text: 'Pertanyaan lama',
        createdAt: '2026-12-07T08:01:00.000Z',
      },
    ];
    const repaired = repairTutorLinks(sessions, orphanMsgs);
    expect(repaired[0].sessionId).toBe(hashedSessionUuid);
  });

  it('mempertahankan sesi dan pesan lokal yang belum terkirim ke server saat hydrate berjalan', () => {
    const nowIso = new Date().toISOString();
    const localSession: TutorChatSession = {
      id: 'tchat_unsynced_local',
      ownerId: 'stu-sync-1',
      role: 'siswa',
      title: 'Obrolan Baru Lokal',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const localMsg: TutorChatMessage = {
      id: 'tmsg_unsynced_local',
      sessionId: 'tchat_unsynced_local',
      ownerId: 'stu-sync-1',
      role: 'user',
      text: 'Pesan lokal sebelum sync selesai',
      createdAt: nowIso,
    };

    const currentDb = createEmptyDatabase();
    currentDb.tutorSessions = [localSession];
    currentDb.tutorMessages = [localMsg];

    const remoteDb = createEmptyDatabase(); // server does not have it yet
    const { nextDb } = applyHydrateSnapshotWithTombstones(
      currentDb,
      remoteDb,
      'stu-sync-1',
      new Set(['tchat_unsynced_local', 'tmsg_unsynced_local'])
    );

    expect(nextDb.tutorSessions?.some((s) => s.id === 'tchat_unsynced_local')).toBe(true);
    expect(nextDb.tutorMessages?.some((m) => m.id === 'tmsg_unsynced_local')).toBe(true);
  });

  it('menyimpan dan memulihkan sesi chat terakhir per pengguna di AiChatView saat keluar lalu kembali', () => {
    const db = createEmptyDatabase();
    db.tutorSessions = [
      {
        id: 'tchat_newer',
        ownerId: 'stu-sync-1',
        role: 'siswa',
        title: 'Sesi Terbaru',
        createdAt: '2026-12-09T02:00:00.000Z',
        updatedAt: '2026-12-09T02:00:00.000Z',
      },
      {
        id: 'tchat_opened_last',
        ownerId: 'stu-sync-1',
        role: 'siswa',
        title: 'Sesi Terakhir Dibuka',
        createdAt: '2026-12-08T01:00:00.000Z',
        updatedAt: '2026-12-08T01:00:00.000Z',
      },
    ];
    db.tutorMessages = [
      {
        id: 'tmsg_opened_1',
        sessionId: 'tchat_opened_last',
        ownerId: 'stu-sync-1',
        role: 'user',
        text: 'Pesan di sesi terakhir dibuka',
        createdAt: '2026-12-08T01:01:00.000Z',
      },
    ];
    persistDb(db);

    // 1. Open explicit route /siswa/xiaobao/tchat_opened_last
    const firstRender = render(
      <MemoryRouter initialEntries={['/siswa/xiaobao/tchat_opened_last']}>
        <Routes>
          <Route
            path="/siswa/xiaobao/:sessionId?"
            element={
              <AiChatView
                role="siswa"
                ownerId="stu-sync-1"
                pseudonymId="anon-stu-sync-1"
              />
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(readLastTutorSessionId('stu-sync-1')).toBe('tchat_opened_last');
    expect(screen.getByText('Pesan di sesi terakhir dibuka')).toBeTruthy();
    firstRender.unmount();

    // 2. Navigate back without :sessionId -> restores tchat_opened_last instead of blindly picking index 0
    render(
      <MemoryRouter initialEntries={['/siswa/xiaobao']}>
        <Routes>
          <Route
            path="/siswa/xiaobao/:sessionId?"
            element={
              <AiChatView
                role="siswa"
                ownerId="stu-sync-1"
                pseudonymId="anon-stu-sync-1"
              />
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Pesan di sesi terakhir dibuka')).toBeTruthy();
  });
});
