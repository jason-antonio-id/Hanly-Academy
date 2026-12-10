// @vitest-environment happy-dom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  acceptStudentAiNotice,
  saveClassAiConsent,
} from '../store/aiConsentStore';
import { createEmptyDatabase, dbActions, persistDb } from '../store/db';
import type { User } from '../types';

const mockAuthUser: User = {
  id: 'stu-chat-1',
  studentId: 'stu-chat-1',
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
  saveOAuthReturnPath: vi.fn(),
  consumeOAuthReturnPath: vi.fn(() => null),
}));

import { AiChatView } from '../components/chat/AiChatView';

function seedTutorDb() {
  const db = createEmptyDatabase();
  db.students = [
    {
      id: 'stu-chat-1',
      name: 'Rani Uji',
      hanzi: '拉妮',
      email: 'rani@example.test',
      nim: '202609',
      univ: 'UI',
      city: 'Jakarta',
      hskLevel: 'HSK 4',
      avatarInitials: 'RU',
      createdAt: '2026-12-01',
    },
  ];
  db.classes = [
    {
      id: 'cls-chat-1',
      code: 'HSK4-A',
      name: 'Mandarin HSK 4',
      level: 'HSK 4',
      educationLevel: 'mahasiswa',
      teacherId: 'guru-1',
      scheduleText: 'Senin 09:00',
      recurrence: { days: [1], start: '09:00', end: '10:30' },
      meetingLink: '',
      status: 'aktif',
      studentIds: ['stu-chat-1'],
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
  acceptStudentAiNotice('stu-chat-1', 'cls-chat-1');
}

function makeSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
  });
}

describe('Xiao Bao Chat UX (Typing Indicator, Typewriter, & Error Bubble)', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-reduced-motion');
    Object.defineProperty(window, 'navigator', {
      configurable: true,
      value: { ...window.navigator, onLine: true },
    });
    seedTutorDb();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = origFetch;
    document.documentElement.removeAttribute('data-reduced-motion');
    vi.restoreAllMocks();
  });

  it('menampilkan indikator mengetik dengan 3 titik dan teks "Xiao Bao sedang mengetik..." sebelum token pertama tiba', async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
    const controlledStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        streamController = ctrl;
        // Server immediately sends start event before Gemini delta
        ctrl.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'start' })}\n\n`));
      },
    });

    globalThis.fetch = vi.fn(async (inputUrl: RequestInfo | URL) => {
      const url = String(inputUrl);
      if (url.includes('/api/ai/title')) {
        return new Response(JSON.stringify({ title: 'Belajar Kosakata' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(controlledStream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    }) as typeof fetch;

    document.documentElement.setAttribute('data-reduced-motion', 'true');

    render(
      <MemoryRouter>
        <AiChatView
          role="siswa"
          ownerId="stu-chat-1"
          pseudonymId="anon-stu-chat-1"
          defaultClassId="cls-chat-1"
          defaultHskLevel="HSK 4"
        />
      </MemoryRouter>
    );

    const textarea = screen.getByPlaceholderText(/Tanya Xiao Bao/i);
    fireEvent.change(textarea, { target: { value: 'Apa arti 会议?' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim dengan Gemini AI/i }));

    // Typing indicator and 3 dots appear while waiting after {"type":"start"} before first delta
    const indicator = await screen.findByTestId('ai-typing-indicator');
    expect(indicator.textContent).toContain('Xiao Bao sedang mengetik...');
    expect(indicator.querySelectorAll('.typing-dot')).toHaveLength(3);

    // Emit first delta and done
    const payload = {
      answer: '会议 (huìyì) berarti rapat.',
      socraticHint: 'Coba buat satu kalimat kantor.',
      citations: [],
      grounded: false,
      isOffTopic: false,
      topicTag: 'kosakata_hsk',
    };
    streamController!.enqueue(
      encoder.encode(`data: ${JSON.stringify({ type: 'delta', delta: payload.answer })}\n\n`)
    );
    streamController!.enqueue(
      encoder.encode(`data: ${JSON.stringify({ type: 'done', output: payload })}\n\n`)
    );
    streamController!.close();

    await waitFor(() => {
      expect(screen.queryByTestId('ai-typing-indicator')).toBeNull();
      expect(document.body.textContent).toContain('会议 (huìyì) berarti rapat.');
    });
  });

  it('menampilkan "Asisten sedang mengetik..." untuk peran guru saat menunggu token pertama', async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
    const controlledStream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        streamController = ctrl;
        ctrl.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'start' })}\n\n`));
      },
    });

    globalThis.fetch = vi.fn(async (inputUrl: RequestInfo | URL) => {
      const url = String(inputUrl);
      if (url.includes('/api/ai/title')) {
        return new Response(JSON.stringify({ title: 'Ide Aktivitas Kelas' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(controlledStream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    }) as typeof fetch;

    document.documentElement.setAttribute('data-reduced-motion', 'true');

    render(
      <MemoryRouter>
        <AiChatView
          role="guru"
          ownerId="guru-1"
          pseudonymId="guru-1"
          defaultClassId="cls-chat-1"
          defaultHskLevel="HSK 4"
        />
      </MemoryRouter>
    );

    const textarea = screen.getByPlaceholderText(/Tulis kebutuhan pengajaran/i);
    fireEvent.change(textarea, { target: { value: 'Berikan ide pemanasan kelas HSK 4' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim dengan Gemini AI/i }));

    const indicator = await screen.findByTestId('ai-typing-indicator');
    expect(indicator.textContent).toContain('Asisten sedang mengetik...');

    streamController!.enqueue(
      encoder.encode(
        `data: ${JSON.stringify({
          type: 'done',
          output: {
            answer: 'Mulai dengan tebak nada cepat.',
            socraticHint: '',
            citations: [],
            grounded: false,
            isOffTopic: false,
          },
        })}\n\n`
      )
    );
    streamController!.close();

    await waitFor(() => {
      expect(screen.queryByTestId('ai-typing-indicator')).toBeNull();
    });
  });

  it('menampilkan bubble error dengan pesan spesifik server dan tombol "Coba lagi" tanpa menyimpan error ke riwayat sesi', async () => {
    let chatCallCount = 0;
    const chatBodies: Array<{ message?: string }> = [];

    globalThis.fetch = vi.fn(async (inputUrl: RequestInfo | URL, init?: RequestInit) => {
      const url = String(inputUrl);
      if (url.includes('/api/ai/title')) {
        return new Response(JSON.stringify({ title: 'Perbedaan 就 dan 才' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      chatCallCount += 1;
      if (init?.body) {
        chatBodies.push(JSON.parse(String(init.body)) as { message?: string });
      }
      if (chatCallCount === 1) {
        return new Response(
          JSON.stringify({
            code: 'model_error',
            message: 'Koneksi Gemini terputus sementara.',
          }),
          { status: 502, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const successPayload = {
        answer: '就 menekankan lebih cepat dari dugaan, sedangkan 才 lebih lambat.',
        socraticHint: 'Coba perhatikan nada pembicara.',
        citations: [],
        grounded: false,
        isOffTopic: false,
        topicTag: 'tata_bahasa',
      };
      return makeSseResponse([
        `data: ${JSON.stringify({ type: 'start' })}\n\n`,
        `data: ${JSON.stringify({ type: 'delta', delta: successPayload.answer })}\n\n`,
        `data: ${JSON.stringify({ type: 'done', output: successPayload })}\n\n`,
        'data: [DONE]\n\n',
      ]);
    }) as typeof fetch;

    document.documentElement.setAttribute('data-reduced-motion', 'true');

    render(
      <MemoryRouter>
        <AiChatView
          role="siswa"
          ownerId="stu-chat-1"
          pseudonymId="anon-stu-chat-1"
          defaultClassId="cls-chat-1"
          defaultHskLevel="HSK 4"
        />
      </MemoryRouter>
    );

    const textarea = screen.getByPlaceholderText(/Tanya Xiao Bao/i);
    fireEvent.change(textarea, { target: { value: 'Jelaskan perbedaan 就 dan 才' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim dengan Gemini AI/i }));

    // Error bubble appears inside chat with exact message and "Coba lagi" button
    const errBubble = await screen.findByTestId('ai-chat-error-bubble');
    expect(errBubble.textContent).toContain(
      'Xiao Bao belum bisa menjawab: Koneksi Gemini terputus sementara.'
    );
    const retryBtn = screen.getByRole('button', { name: /Coba lagi/i });
    expect(retryBtn).toBeTruthy();

    // Error bubble must NOT be persisted into session history
    const msgsAfterError = dbActions.getDbSnapshot().tutorMessages || [];
    expect(msgsAfterError).toHaveLength(1);
    expect(msgsAfterError[0].role).toBe('user');
    expect(msgsAfterError[0].text).toBe('Jelaskan perbedaan 就 dan 才');

    // Clicking "Coba lagi" resends the last prompt without duplicating user message
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('ai-chat-error-bubble')).toBeNull();
      expect(document.body.textContent).toContain(
        '就 menekankan lebih cepat dari dugaan, sedangkan 才 lebih lambat.'
      );
    });
    expect(chatCallCount).toBe(2);
    expect(chatBodies[1]?.message).toBe('Jelaskan perbedaan 就 dan 才');
    const msgsAfterRetry = dbActions.getDbSnapshot().tutorMessages || [];
    expect(msgsAfterRetry.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(msgsAfterRetry.filter((m) => m.role === 'assistant')).toHaveLength(1);
  });

  it('menampilkan teks bertahap melalui requestAnimationFrame dengan kursor berkedip dan mendukung tombol Hentikan', async () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    let nextRafId = 1;
    let fakeNow = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return nextRafId++;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const longAnswer = 'A'.repeat(40) + 'B'.repeat(40); // 80 chars -> ~2s at 40 chars/sec
    const payload = {
      answer: longAnswer,
      socraticHint: '',
      citations: [],
      grounded: false,
      isOffTopic: false,
      topicTag: 'uji_typewriter',
    };

    globalThis.fetch = vi.fn(async (inputUrl: RequestInfo | URL) => {
      const url = String(inputUrl);
      if (url.includes('/api/ai/title')) {
        return new Response(JSON.stringify({ title: 'Uji Typewriter' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return makeSseResponse([
        `data: ${JSON.stringify({ type: 'start' })}\n\n`,
        `data: ${JSON.stringify({ type: 'delta', delta: longAnswer })}\n\n`,
        `data: ${JSON.stringify({ type: 'done', output: payload })}\n\n`,
        'data: [DONE]\n\n',
      ]);
    }) as typeof fetch;

    render(
      <MemoryRouter>
        <AiChatView
          role="siswa"
          ownerId="stu-chat-1"
          pseudonymId="anon-stu-chat-1"
          defaultClassId="cls-chat-1"
          defaultHskLevel="HSK 4"
        />
      </MemoryRouter>
    );

    const textarea = screen.getByPlaceholderText(/Tanya Xiao Bao/i);
    fireEvent.change(textarea, { target: { value: 'Tes animasi ketik' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim dengan Gemini AI/i }));

    // Blinking cursor appears during progressive reveal before full 80 chars are shown
    const cursor = await screen.findByTestId('typing-cursor');
    expect(cursor).toBeTruthy();

    // Advance 6 frames x 100ms (~24 chars revealed -> >= 10 'A's, not yet reaching 40+ 'B's)
    for (let i = 0; i < 6; i += 1) {
      fakeNow += 100;
      const pending = rafCallbacks.splice(0, rafCallbacks.length);
      act(() => {
        for (const cb of pending) cb(fakeNow);
      });
    }

    await waitFor(() => {
      const bubble = screen.getByTestId('ai-streaming-bubble');
      expect(bubble.textContent).toContain('A'.repeat(10));
      expect(bubble.textContent).not.toContain('B'.repeat(20));
    });

    // Click Hentikan -> saves partial answer cleanly and exits streaming mode
    fireEvent.click(screen.getByRole('button', { name: /Hentikan respons/i }));

    await waitFor(() => {
      expect(screen.queryByTestId('ai-streaming-bubble')).toBeNull();
      const saved = (dbActions.getDbSnapshot().tutorMessages || []).filter(
        (m) => m.role === 'assistant'
      );
      expect(saved).toHaveLength(1);
      expect(saved[0].text).toContain('(Dihentikan pengguna)');
    });
  });
});
