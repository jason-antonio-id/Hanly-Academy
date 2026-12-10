// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  buildPersistentDraftStorageKey,
  clearAllPersistentDrafts,
  usePersistentDraft,
  writeLastTutorSessionId,
  readLastTutorSessionId,
} from '../hooks/usePersistentDraft';
import { createEmptyDatabase, persistDb } from '../store/persistence';
import { acceptStudentAiNotice, saveClassAiConsent } from '../store/aiConsentStore';
import type { User } from '../types';

let mockCurrentUser: User | null = {
  id: 'stu-draft-1',
  studentId: 'stu-draft-1',
  name: 'Siti Draf',
  email: 'siti@example.test',
  role: 'siswa',
  avatarInitials: 'SD',
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockCurrentUser,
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
    logout: async () => {
      clearAllPersistentDrafts(mockCurrentUser?.id);
      mockCurrentUser = null;
    },
  }),
}));

import { SiswaFotoKataScreen } from '../screens/SiswaFotoKataScreen';
import { SiswaSpeakingCoachScreen } from '../screens/SiswaSpeakingCoachScreen';

const DraftProbe: React.FC<{
  draftKey: string;
  userId?: string;
  ttlMs?: number;
}> = ({ draftKey, userId, ttlMs }) => {
  const [val, setVal, { restored, clearDraft }] = usePersistentDraft(
    draftKey,
    { text: '', step: 1 },
    { userId, ttlMs }
  );
  return (
    <div>
      <span data-testid="restored-flag">{restored ? 'yes' : 'no'}</span>
      <span data-testid="draft-text">{val.text}</span>
      <input
        aria-label="Draft Input"
        value={val.text}
        onChange={(e) => setVal((prev) => ({ ...prev, text: e.target.value }))}
      />
      <button type="button" onClick={() => clearDraft()}>
        Clear Draft
      </button>
    </div>
  );
};

describe('Bagian B: usePersistentDraft & retensi input/hasil lintas navigasi', () => {
  beforeEach(() => {
    localStorage.clear();
    mockCurrentUser = {
      id: 'stu-draft-1',
      studentId: 'stu-draft-1',
      name: 'Siti Draf',
      email: 'siti@example.test',
      role: 'siswa',
      avatarInitials: 'SD',
    };
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('menyimpan draf saat mengetik/unmount dan memulihkannya saat mount ulang', () => {
    const first = render(<DraftProbe draftKey="lesson-wizard" userId="guru-1" />);
    const input = screen.getByLabelText('Draft Input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Topik Rapat Kerja' } });
    // Unmount flushes pending write immediately without waiting 400ms
    first.unmount();

    const second = render(<DraftProbe draftKey="lesson-wizard" userId="guru-1" />);
    expect(screen.getByTestId('restored-flag').textContent).toBe('yes');
    expect(screen.getByTestId('draft-text').textContent).toBe('Topik Rapat Kerja');
    second.unmount();
  });

  it('membuang draf kedaluwarsa (> 24 jam) dan menjaga isolasi antar pengguna + logout', () => {
    const expiredKey = buildPersistentDraftStorageKey('question-gen', 'user-a');
    localStorage.setItem(
      expiredKey,
      JSON.stringify({
        savedAt: Date.now() - 25 * 60 * 60 * 1000,
        data: { text: 'Draf basi', step: 2 },
      })
    );

    const expiredView = render(<DraftProbe draftKey="question-gen" userId="user-a" />);
    expect(screen.getByTestId('restored-flag').textContent).toBe('no');
    expect(screen.getByTestId('draft-text').textContent).toBe('');
    expect(localStorage.getItem(expiredKey)).toBeNull();
    expiredView.unmount();

    // User A saves valid draft; User B must NOT see it
    const userA = render(<DraftProbe draftKey="question-gen" userId="user-a" />);
    fireEvent.change(screen.getByLabelText('Draft Input'), { target: { value: 'Milik User A' } });
    userA.unmount();

    const userB = render(<DraftProbe draftKey="question-gen" userId="user-b" />);
    expect(screen.getByTestId('restored-flag').textContent).toBe('no');
    expect(screen.getByTestId('draft-text').textContent).toBe('');
    userB.unmount();

    // Clear on logout removes user A's drafts and lastTutorSession
    writeLastTutorSessionId('user-a', 'tchat_a_1');
    clearAllPersistentDrafts('user-a');
    expect(localStorage.getItem(buildPersistentDraftStorageKey('question-gen', 'user-a'))).toBeNull();
    expect(readLastTutorSessionId('user-a')).toBeNull();
  });

  it('Foto Kata menyimpan hintLabel & result tanpa previewUrl/imageBase64 dan menghapus draf saat Mulai Baru', () => {
    const db = createEmptyDatabase();
    db.students = [
      {
        id: 'stu-draft-1',
        name: 'Siti Draf',
        hanzi: '西蒂',
        email: 'siti@example.test',
        nim: '2602',
        univ: 'UI',
        city: 'Jakarta',
        hskLevel: 'HSK 3',
        avatarInitials: 'SD',
        createdAt: '2026-12-01',
      },
    ];
    db.classes = [
      {
        id: 'cls-draft-1',
        code: 'HSK3-D',
        name: 'Mandarin HSK 3',
        level: 'HSK 3',
        educationLevel: 'mahasiswa',
        teacherId: 'guru-1',
        scheduleText: 'Selasa 09:00',
        recurrence: { days: [2], start: '09:00', end: '10:30' },
        meetingLink: '',
        status: 'aktif',
        studentIds: ['stu-draft-1'],
        capacity: 25,
        aiStudentFeatures: true,
        progress: { done: 1, total: 10 },
      },
    ];
    persistDb(db);
    saveClassAiConsent(db.classes[0], {
      enabled: true,
      teacherChecklist: {
        parentOrSchoolInformed: true,
        privacyReviewed: true,
        humanOversightAgreed: true,
      },
    });
    acceptStudentAiNotice('stu-draft-1', 'cls-draft-1');

    const first = render(
      <MemoryRouter>
        <SiswaFotoKataScreen />
      </MemoryRouter>
    );
    const hintInput = screen.getByPlaceholderText(/gelas kopi/i) as HTMLInputElement;
    fireEvent.change(hintInput, { target: { value: 'cangkir teh' } });
    first.unmount();

    const fotoDraftRaw = localStorage.getItem(
      buildPersistentDraftStorageKey('foto-kata', 'stu-draft-1')
    );
    expect(fotoDraftRaw).toContain('cangkir teh');
    expect(fotoDraftRaw).not.toContain('previewUrl');
    expect(fotoDraftRaw).not.toContain('imageBase64');

    const second = render(
      <MemoryRouter>
        <SiswaFotoKataScreen />
      </MemoryRouter>
    );
    expect(screen.getByText('Tersimpan otomatis')).toBeTruthy();
    expect((screen.getByPlaceholderText(/gelas kopi/i) as HTMLInputElement).value).toBe(
      'cangkir teh'
    );
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Mulai Baru/i }));
    });
    expect(localStorage.getItem(buildPersistentDraftStorageKey('foto-kata', 'stu-draft-1'))).toBeNull();
    second.unmount();
  });

  it('Speaking Coach menyimpan targetText tanpa audioBlob dan membiarkan parameter URL ?text= menimpa draf', () => {
    const db = createEmptyDatabase();
    db.students = [
      {
        id: 'stu-draft-1',
        name: 'Siti Draf',
        hanzi: '西蒂',
        email: 'siti@example.test',
        nim: '2602',
        univ: 'UI',
        city: 'Jakarta',
        hskLevel: 'HSK 3',
        avatarInitials: 'SD',
        createdAt: '2026-12-01',
      },
    ];
    db.classes = [
      {
        id: 'cls-draft-1',
        code: 'HSK3-D',
        name: 'Mandarin HSK 3',
        level: 'HSK 3',
        educationLevel: 'mahasiswa',
        teacherId: 'guru-1',
        scheduleText: 'Selasa 09:00',
        recurrence: { days: [2], start: '09:00', end: '10:30' },
        meetingLink: '',
        status: 'aktif',
        studentIds: ['stu-draft-1'],
        capacity: 25,
        aiStudentFeatures: true,
        progress: { done: 1, total: 10 },
      },
    ];
    persistDb(db);
    saveClassAiConsent(db.classes[0], {
      enabled: true,
      teacherChecklist: {
        parentOrSchoolInformed: true,
        privacyReviewed: true,
        humanOversightAgreed: true,
      },
    });
    acceptStudentAiNotice('stu-draft-1', 'cls-draft-1');

    // Pre-seed speaking-coach draft
    localStorage.setItem(
      buildPersistentDraftStorageKey('speaking-coach', 'stu-draft-1'),
      JSON.stringify({
        savedAt: Date.now(),
        data: { targetText: '你好吗', targetPinyin: 'nǐ hǎo ma', result: null },
      })
    );

    const view = render(
      <MemoryRouter initialEntries={['/siswa/speaking?text=%E8%B0%A2%E8%B0%A2&pinyin=xi%C3%A8xie']}>
        <SiswaSpeakingCoachScreen />
      </MemoryRouter>
    );
    const savedRaw = localStorage.getItem(
      buildPersistentDraftStorageKey('speaking-coach', 'stu-draft-1')
    );
    expect(savedRaw || '').not.toContain('audioBlob');
    // URL ?text= overrides pre-seeded draft
    const hanziInputs = screen.getAllByDisplayValue('谢谢');
    expect(hanziInputs.length).toBeGreaterThan(0);
    view.unmount();
  });
});
