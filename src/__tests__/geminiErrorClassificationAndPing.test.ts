import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const mockState = {
  authUser: { id: 'guru-1', role: 'guru' as 'siswa' | 'guru', email: 'guru@example.test' },
  geminiApiKey: 'AIzaSyTestSecretKeyNeverLogMe12345',
  geminiModel: 'gemini-4-hydrogen',
  geminiModelLite: 'gemini-3.1-flash-lite',
  responsesQueue: [] as Array<{
    error?: unknown;
    text?: string;
    delayMs?: number;
  }>,
};

const mockGenerateContent = vi.fn(async (args?: { model?: string }) => {
  const next = mockState.responsesQueue.shift();
  if (next?.delayMs) {
    await new Promise((resolve) => setTimeout(resolve, next.delayMs));
  }
  if (next?.error) {
    throw next.error;
  }
  return {
    text:
      next?.text ??
      JSON.stringify({
        answer: `Jawaban sukses dari ${args?.model || 'model'}`,
        socraticHint: 'Petunjuk singkat',
        citations: [],
        grounded: false,
        isOffTopic: false,
        topicTag: 'kosakata_hsk',
      }),
    candidates: [{ finishReason: 'STOP' }],
  };
});

vi.mock('@google/genai', async () => {
  const actual = await vi.importActual<typeof import('@google/genai')>('@google/genai');
  class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  }
  return {
    ...actual,
    GoogleGenAI: MockGoogleGenAI,
  };
});

vi.mock('../../api/_lib/auth', () => ({
  requireAuthUser: async () => mockState.authUser,
}));

vi.mock('../../api/_lib/rateLimit', () => ({
  consumeRateLimit: async () => ({
    allowed: true,
    hits: 1,
    remaining: 50,
    resetAt: '2026-12-09T00:00:00Z',
  }),
}));

vi.mock('../../api/_lib/supabase', () => ({
  getServerEnv: () => ({
    supabaseUrl: 'https://example.supabase.co',
    supabaseServiceRoleKey: 'sb_secret_test_only',
    geminiApiKey: mockState.geminiApiKey,
    geminiModel: mockState.geminiModel,
    geminiModelLite: mockState.geminiModelLite,
    aiEnabled: true,
    aiTutorEnabled: true,
    aiVisionEnabled: true,
    aiSpeechEnabled: true,
    aiDailyPerStudent: 40,
    aiDailyPerTeacher: 100,
    aiDailyPerClass: 200,
  }),
  getServiceClient: () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        is: () => chain,
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
        upsert: async () => ({ error: null }),
        insert: async () => ({ error: null }),
      };
      return chain;
    },
  }),
}));

import aiActionHandler from '../../api/ai/[action]';
import chatHandler from '../../api/_handlers/ai/chat';
import pingHandler from '../../api/_handlers/ai/ping';
import { mapAiHttpError, streamServerAiChat } from '../services/ai';

function createMockRes() {
  const result = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    jsonBody: null as unknown,
    chunks: [] as string[],
    ended: false,
  };
  const res = {
    status(code: number) {
      result.statusCode = code;
      return this;
    },
    setHeader(k: string, v: string) {
      result.headers[k.toLowerCase()] = v;
      return this;
    },
    flushHeaders() {},
    json(body: unknown) {
      result.jsonBody = body;
      result.ended = true;
      return this;
    },
    send(body: unknown) {
      if (typeof body === 'string') {
        try {
          result.jsonBody = JSON.parse(body);
        } catch {
          result.jsonBody = body;
        }
      } else {
        result.jsonBody = body;
      }
      result.ended = true;
      return this;
    },
    write(chunk: string) {
      result.chunks.push(chunk);
      return true;
    },
    end() {
      result.ended = true;
      return this;
    },
  };
  return { res: res as unknown as VercelResponse, result };
}

function makeChatReq(message: string, stream = false): VercelRequest {
  return {
    method: 'POST',
    headers: {},
    body: {
      pseudonymId: 'anon-guru-1',
      role: 'guru',
      hskLevel: 'HSK 4',
      message,
      mode: 'chat',
      turns: [],
      contextChunks: [],
      stream,
    },
  } as unknown as VercelRequest;
}

describe('Bagian C: Klasifikasi Error Gemini, Retry 600ms, Fallback Lite, Logging Aman & /api/ai/ping', () => {
  beforeEach(() => {
    mockState.authUser = { id: 'guru-1', role: 'guru', email: 'guru@example.test' };
    mockState.geminiApiKey = 'AIzaSyTestSecretKeyNeverLogMe12345';
    mockState.geminiModel = 'gemini-4-hydrogen';
    mockState.geminiModelLite = 'gemini-3.1-flash-lite';
    mockState.responsesQueue = [];
    mockGenerateContent.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('401 API_KEY_INVALID mengembalikan api_key_invalid tanpa retry dan log aman tanpa membocorkan key/prompt', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const secretPrompt = 'RAHASIA_PROMPT_SISWA_123 bagaimana cara pakai 把?';
    mockState.responsesQueue.push({
      error: Object.assign(
        new Error('401 API_KEY_INVALID for key AIzaSyTestSecretKeyNeverLogMe12345'),
        { status: 401 }
      ),
    });

    const r = createMockRes();
    await chatHandler(makeChatReq(secretPrompt, false), r.res);

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(r.result.statusCode).toBe(401);
    expect(r.result.jsonBody).toMatchObject({
      code: 'api_key_invalid',
      message: 'Kunci Gemini di server tidak valid. Hubungi admin.',
    });

    const allErrorLogs = errSpy.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(allErrorLogs).toContain('"code":"api_key_invalid"');
    expect(allErrorLogs).not.toContain('AIzaSyTestSecretKeyNeverLogMe12345');
    expect(allErrorLogs).not.toContain(secretPrompt);
  });

  it('404 NOT_FOUND mencoba fallback SEKALI ke geminiModelLite, dan jika keduanya 404 mengembalikan model_not_found', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // Case 1: primary 404, lite succeeds
    mockState.responsesQueue.push(
      { error: Object.assign(new Error('models/gemini-4-hydrogen is not found'), { status: 404 }) },
      {
        text: JSON.stringify({
          answer: 'Sukses dari model lite',
          socraticHint: '',
          citations: [],
          grounded: false,
          isOffTopic: false,
          topicTag: 'umum',
        }),
      }
    );
    const rOk = createMockRes();
    await chatHandler(makeChatReq('Jelaskan tata bahasa 把', false), rOk.res);
    expect(rOk.result.statusCode).toBe(200);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(mockGenerateContent.mock.calls[0]?.[0]?.model).toBe('gemini-4-hydrogen');
    expect(mockGenerateContent.mock.calls[1]?.[0]?.model).toBe('gemini-3.1-flash-lite');

    // Case 2: primary 404, lite also 404 -> model_not_found without extra retries
    mockGenerateContent.mockClear();
    mockState.responsesQueue.push(
      { error: Object.assign(new Error('404 NOT_FOUND'), { status: 404 }) },
      { error: Object.assign(new Error('404 NOT_FOUND lite'), { status: 404 }) }
    );
    const rFail = createMockRes();
    await chatHandler(makeChatReq('Jelaskan tata bahasa 被', false), rFail.res);
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(rFail.result.statusCode).toBe(404);
    expect(rFail.result.jsonBody).toMatchObject({
      code: 'model_not_found',
      message: 'Model AI yang dipilih tidak tersedia.',
    });
  });

  it('429 RESOURCE_EXHAUSTED mengembalikan quota_exceeded tanpa retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockState.responsesQueue.push({
      error: Object.assign(new Error('RESOURCE_EXHAUSTED quota limit'), { status: 429 }),
    });

    const r = createMockRes();
    await chatHandler(makeChatReq('Apa arti 因为?', false), r.res);

    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(r.result.statusCode).toBe(429);
    expect(r.result.jsonBody).toMatchObject({
      code: 'quota_exceeded',
      message: 'Kuota API Gemini sedang habis. Coba beberapa menit lagi.',
    });
  });

  it('503 UNAVAILABLE dan invalid JSON diulang SEKALI dengan jeda 600ms lalu mengembalikan kode spesifik jika tetap gagal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.useFakeTimers();

    // 503 fails twice -> upstream_unavailable
    mockState.responsesQueue.push(
      { error: Object.assign(new Error('503 Service Unavailable'), { status: 503 }) },
      { error: Object.assign(new Error('503 Service Unavailable'), { status: 503 }) }
    );
    const r503 = createMockRes();
    const p503 = chatHandler(makeChatReq('Apa arti 所以?', false), r503.res);
    await vi.advanceTimersByTimeAsync(700);
    await p503;

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(r503.result.statusCode).toBe(503);
    expect(r503.result.jsonBody).toMatchObject({
      code: 'upstream_unavailable',
      message: 'Server Gemini sedang sibuk. Coba lagi sebentar.',
    });

    // Invalid JSON fails twice -> bad_model_output
    mockGenerateContent.mockClear();
    mockState.responsesQueue.push(
      { text: 'Bukan JSON valid sama sekali {' },
      { text: 'Tetap bukan JSON valid {' }
    );
    const rBadJson = createMockRes();
    const pBadJson = chatHandler(makeChatReq('Apa arti 虽然?', false), rBadJson.res);
    await vi.advanceTimersByTimeAsync(700);
    await pBadJson;

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(rBadJson.result.statusCode).toBe(502);
    expect(rBadJson.result.jsonBody).toMatchObject({
      code: 'bad_model_output',
      message: 'Jawaban AI tidak sesuai format. Coba lagi.',
    });
  });

  it('stream SSE mengirim kode error spesifik pada event error tanpa menelan penyebab asli', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockState.responsesQueue.push({
      error: Object.assign(new Error('RESOURCE_EXHAUSTED quota'), { status: 429 }),
    });

    const rStream = createMockRes();
    await chatHandler(makeChatReq('Apa arti 但是?', true), rStream.res);
    const errorChunk = rStream.result.chunks.find((c) => c.includes('"type":"error"'));
    expect(errorChunk).toBeDefined();
    expect(errorChunk).toContain('"code":"quota_exceeded"');
    expect(errorChunk).toContain('Kuota API Gemini sedang habis. Coba beberapa menit lagi.');
  });

  it('endpoint /api/ai/ping hanya untuk guru dan menguji koneksi Gemini dengan aman', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // 1. Student rejected 403
    mockState.authUser = { id: 'stu-1', role: 'siswa', email: 's@example.test' };
    const rStudent = createMockRes();
    await aiActionHandler(
      { method: 'POST', query: { action: 'ping' }, headers: {} } as unknown as VercelRequest,
      rStudent.res
    );
    expect(rStudent.result.statusCode).toBe(403);

    // 2. Teacher with empty GEMINI_API_KEY -> 200 ok:false api_key_invalid
    mockState.authUser = { id: 'guru-1', role: 'guru', email: 'g@example.test' };
    mockState.geminiApiKey = '';
    const rNoKey = createMockRes();
    await pingHandler({ method: 'GET', headers: {} } as unknown as VercelRequest, rNoKey.res);
    expect(rNoKey.result.statusCode).toBe(200);
    expect(rNoKey.result.jsonBody).toMatchObject({
      ok: false,
      code: 'api_key_invalid',
      message: 'Kunci Gemini di server tidak valid. Hubungi admin.',
    });

    // 3. Teacher with valid key -> 200 ok:true
    mockState.geminiApiKey = 'AIzaSyTestSecretKeyNeverLogMe12345';
    mockState.responsesQueue.push({ text: '{"ok":true}' });
    const rOk = createMockRes();
    await aiActionHandler(
      { method: 'POST', query: { action: 'ping' }, headers: {} } as unknown as VercelRequest,
      rOk.res
    );
    expect(rOk.result.statusCode).toBe(200);
    expect(rOk.result.jsonBody).toMatchObject({
      ok: true,
      code: 'ok',
      model: 'gemini-4-hydrogen',
    });

    // 4. Client mapAiHttpError & SSE stream error preservation
    expect(mapAiHttpError(401, { code: 'api_key_invalid', message: 'Kunci salah' }).code).toBe(
      'api_key_invalid'
    );
    expect(mapAiHttpError(404, { code: 'model_not_found' }).code).toBe('model_not_found');
    expect(mapAiHttpError(429, { code: 'quota_exceeded' }).code).toBe('quota_exceeded');
    expect(mapAiHttpError(503, { code: 'upstream_unavailable' }).recoverable).toBe(false);

    const origFetch = globalThis.fetch;
    try {
      const encoder = new TextEncoder();
      globalThis.fetch = vi.fn(async () => {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"type":"start"}\n\n'));
            controller.enqueue(
              encoder.encode(
                'data: {"type":"error","code":"quota_exceeded","message":"Kuota API Gemini sedang habis. Coba beberapa menit lagi."}\n\n'
              )
            );
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        });
      }) as typeof fetch;

      await expect(
        streamServerAiChat({
          input: {
            pseudonymId: 'anon-1',
            role: 'siswa',
            hskLevel: 'HSK 4',
            message: 'Apa arti 还是?',
            mode: 'chat',
            turns: [],
            contextChunks: [],
          },
          onToken: () => {},
        })
      ).rejects.toMatchObject({
        code: 'quota_exceeded',
        message: 'Kuota API Gemini sedang habis. Coba beberapa menit lagi.',
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
