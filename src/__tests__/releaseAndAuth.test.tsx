// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { WaitlistRequestSchema } from '../../api/_lib/validation';
import {
  enqueueWaitlistOutbox,
  flushWaitlistOutbox,
  readWaitlistOutbox,
  WAITLIST_OUTBOX_KEY,
} from '../lib/waitlistOutbox';
import { CONTACT, StudentCareActions } from '../config/contact';
import { createEmptyDatabase, persistDb } from '../store/persistence';
import type { User } from '../types';

let mockAuthUser: User | null = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    authLoading: false,
    isConfigured: true,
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
  saveOAuthReturnPath: vi.fn(),
  consumeOAuthReturnPath: vi.fn(() => null),
}));

import { SignupScreen } from '../screens/SignupScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { SiswaPengaturanScreen } from '../screens/SiswaPengaturanScreen';
import { GuruPengaturanScreen } from '../screens/GuruPengaturanScreen';
import { WaitlistSection } from '../screens/home/WaitlistSection';

const originalAnimate = typeof Element !== 'undefined' ? Element.prototype.animate : undefined;

describe('Release Cleanup, Auth UI, Waitlist & Settings Compliance', () => {
  beforeEach(() => {
    localStorage.clear();
    mockAuthUser = null;
    persistDb(createEmptyDatabase());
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

  it('validates waitlist payload cleanly and rejects removed "goal" field', () => {
    const valid = WaitlistRequestSchema.safeParse({
      name: 'Nadia Putri',
      email: 'nadia@example.com',
      whatsapp: '081234567890',
      university: 'Universitas Indonesia (UI)',
      hsk_level: '1-2',
      consent: true,
      website: '',
      fillDurationMs: 2500,
    });
    expect(valid.success).toBe(true);

    const withGoal = WaitlistRequestSchema.safeParse({
      name: 'Nadia Putri',
      email: 'nadia@example.com',
      university: 'Universitas Indonesia (UI)',
      hsk_level: '1-2',
      consent: true,
      goal: 'Kuliah di Tiongkok',
    });
    expect(withGoal.success).toBe(false);
  });

  it('queues waitlist entries offline and flushes them reliably when online', async () => {
    enqueueWaitlistOutbox({
      name: 'Raka Pratama',
      email: 'RAKA@Example.com',
      university: 'ITB',
      hsk_level: '3-4',
      consent: true,
    });
    enqueueWaitlistOutbox({
      name: 'Raka Pratama Updated',
      email: 'raka@example.com',
      university: 'ITB',
      hsk_level: '3-4',
      consent: true,
    });

    const queued = readWaitlistOutbox();
    expect(queued).toHaveLength(1);
    expect(queued[0].email).toBe('raka@example.com');

    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 201 } as Response);
    const result = await flushWaitlistOutbox(mockFetch as unknown as typeof fetch);
    expect(result).toEqual({ sent: 1, remaining: 0 });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(WAITLIST_OUTBOX_KEY)).toBeNull();
  });

  it('renders Student Care contact with only email and WhatsApp links (no Telepon/tel)', () => {
    render(<StudentCareActions />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    const emailLink = screen.getByRole('link', { name: new RegExp(CONTACT.email, 'i') });
    expect(emailLink.getAttribute('href')).toBe(`mailto:${CONTACT.email}`);
    const waLink = screen.getByRole('link', { name: /WhatsApp/i });
    expect(waLink.getAttribute('href')).toBe(CONTACT.whatsappUrl);
    expect(screen.queryByRole('link', { name: /Telepon|Panggil/i })).toBeNull();

    cleanup();
    render(<StudentCareActions compact />);
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /Telepon|Panggil/i })).toBeNull();
  });

  it('SignupScreen omits removed Target Belajar chips and renders colored Google icon', () => {
    const { container } = render(
      <MemoryRouter>
        <SignupScreen />
      </MemoryRouter>
    );
    const text = container.textContent || '';
    expect(text).toMatch(/Daftar dengan Google/i);
    expect(container.querySelector('path[fill="#4285F4"]')).not.toBeNull();
    expect(container.querySelector('path[fill="#34A853"]')).not.toBeNull();
    expect(container.querySelector('path[fill="#FBBC05"]')).not.toBeNull();
    expect(container.querySelector('path[fill="#EA4335"]')).not.toBeNull();
    expect(text).not.toMatch(/Target Belajar Mandarin/i);
    expect(text).not.toMatch(/Target Belajar Utama/i);
    expect(text).not.toMatch(/Target Level HSK/i);
  });

  it('LoginScreen renders colored Google login and reset password without fabricated hero stats or testimonials', () => {
    const { container } = render(
      <MemoryRouter>
        <LoginScreen />
      </MemoryRouter>
    );
    const text = container.textContent || '';
    expect(text).toMatch(/Masuk dengan Google/i);
    expect(container.querySelector('path[fill="#4285F4"]')).not.toBeNull();
    expect(container.querySelector('path[fill="#34A853"]')).not.toBeNull();
    expect(container.querySelector('path[fill="#FBBC05"]')).not.toBeNull();
    expect(container.querySelector('path[fill="#EA4335"]')).not.toBeNull();
    expect(text).toMatch(/Lupa kata sandi/i);
    expect(text).not.toMatch(/500\+ Mahasiswa/i);
    expect(text).not.toMatch(/98% Lulus/i);
    expect(text).not.toMatch(/Platform Pembelajaran Mandarin No\. 1/i);
  });

  it('WaitlistSection renders without Tujuan utama belajar and displays Student Care email in consent', () => {
    const { container } = render(
      <MemoryRouter>
        <WaitlistSection />
      </MemoryRouter>
    );
    const text = container.textContent || '';
    expect(text).toMatch(/Asal universitas/i);
    expect(text).toContain(CONTACT.email);
    expect(text).not.toMatch(/Tujuan utama belajar/i);
  });

  it('SiswaPengaturanScreen omits Preferensi Belajar, Notifikasi, Paket, Backup, Penyimpanan, Kontras tinggi', () => {
    mockAuthUser = {
      id: 'stu-uid-1',
      studentId: 'stu-uid-1',
      name: 'Mahasiswa Uji',
      email: 'mhs@example.test',
      role: 'siswa',
      avatarInitials: 'MU',
    };
    const { container } = render(
      <MemoryRouter>
        <SiswaPengaturanScreen />
      </MemoryRouter>
    );
    const text = container.textContent || '';
    expect(text).toMatch(/Privasi AI/i);
    expect(text).toMatch(/Aksesibilitas/i);
    expect(text).not.toMatch(/Preferensi Belajar/i);
    expect(text).not.toMatch(/Notifikasi & Pengingat/i);
    expect(text).not.toMatch(/Paket Belajar/i);
    expect(text).not.toMatch(/Backup Data/i);
    expect(text).not.toMatch(/Penyimpanan/i);
    expect(text).not.toMatch(/Kontras Tinggi/i);
  });

  it('GuruPengaturanScreen omits Notifikasi, Backup, and Penyimpanan tabs', () => {
    mockAuthUser = {
      id: 'guru-uid-1',
      teacherId: 'guru-uid-1',
      name: 'Pengajar Uji',
      email: 'guru@example.test',
      role: 'guru',
      avatarInitials: 'PU',
    };
    const { container } = render(
      <MemoryRouter>
        <GuruPengaturanScreen />
      </MemoryRouter>
    );
    const text = container.textContent || '';
    expect(text).toMatch(/Penilaian/i);
    expect(text).toMatch(/Asisten AI/i);
    expect(text).not.toMatch(/Notifikasi & Pengingat/i);
    expect(text).not.toMatch(/Backup Data/i);
    expect(text).not.toMatch(/Penyimpanan Lokal/i);
  });
});
