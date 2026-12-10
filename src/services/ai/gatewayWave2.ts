import { evaluateXiaoBaoText, OFF_TOPIC_SESSION_TITLE } from '../../lib/xiaoBaoGuard';
import { nowDateTimeStr } from '../../lib/date';
import { createUniqueId } from '../../lib/id';
import { getAccessToken } from '../../lib/supabase/client';
import { checkAndIncrementStudentQuota } from '../../store/aiConsentStore';
import { getDbSnapshot, persistDb } from '../../store/persistence';
import type { AiFeatureKind, AiRunEntity, StudentAiFeatureKey } from '../../store/types';
import { deterministicHash } from './cache';
import { assertNoStudentPrivacyLeak, PROMPT_VERSION } from './prompts';
import { AiCallResult, AiGatewayError, AiMode, mapAiHttpError } from './types';
import {
  parseAndValidateSpeechOutput,
  parseAndValidateTutorOutput,
  parseAndValidateVisionOutput,
} from './validatorsWave2';
import type {
  AiSpeechInput,
  AiSpeechOutput,
  AiTutorInput,
  AiTutorOutput,
  AiVisionInput,
  AiVisionOutput,
} from './wave2Types';
import { isAiDemoMode } from './health';
import {
  runSimulatedSpeechAnalysis,
  runSimulatedVisionAnalysis,
  streamSimulatedAiChat,
} from './gatewaySimulation';

export interface Wave2TransportDeps {
  getMode: () => AiMode;
  defaultModel: string;
  postToProxyWithRole: (
    path: string,
    payload: unknown,
    auth: { role: 'guru' | 'siswa'; userId: string; classId?: string },
    signal?: AbortSignal
  ) => Promise<unknown>;
  checkTeacherQuota: (teacherId: string) => void;
}

function recordWave2Run(run: AiRunEntity): void {
  const db = getDbSnapshot();
  const nextRuns = [run, ...(db.aiRuns || [])].slice(0, 120);
  persistDb({ ...db, aiRuns: nextRuns });
}

export function createWave2GatewayMethods(deps: Wave2TransportDeps) {
  const runStudentAi = async <T extends object>(params: {
    feature: AiFeatureKind;
    consentKey: StudentAiFeatureKey;
    studentId?: string;
    classId?: string;
    pseudonymId: string;
    inputSummary: string;
    inputSizeBytes: number;
    payloadForPrivacyCheck: unknown;
    work: () => Promise<T>;
  }): Promise<AiCallResult<T>> => {
    assertNoStudentPrivacyLeak(params.payloadForPrivacyCheck);

    if (params.studentId) {
      const quota = checkAndIncrementStudentQuota(params.studentId, params.consentKey, params.classId);
      if (!quota.allowed) {
        throw new AiGatewayError(
          'quota_exceeded',
          quota.reason || 'Akses fitur AI siswa tidak tersedia.',
          { recoverable: false }
        );
      }
    }

    const mode = deps.getMode();
    const model = deps.defaultModel;
    const runId = createUniqueId('airun');
    const startedAt = Date.now();

    try {
      const data = await params.work();
      const outputHash = deterministicHash(JSON.stringify(data));
      const durationMs = Date.now() - startedAt;

      recordWave2Run({
        id: runId,
        feature: params.feature,
        scope: 'siswa',
        classId: params.classId,
        pseudonymId: params.pseudonymId,
        mode,
        model,
        promptVersion: PROMPT_VERSION,
        inputSummary: params.inputSummary,
        inputSizeBytes: params.inputSizeBytes,
        outputHash,
        status: 'success',
        durationMs,
        teacherId: params.pseudonymId,
        createdAt: nowDateTimeStr(),
      });

      return {
        data,
        meta: {
          runId,
          mode,
          model,
          promptVersion: PROMPT_VERSION,
          outputHash,
          fromCache: false,
          durationMs,
        },
      };
    } catch (err) {
      recordWave2Run({
        id: runId,
        feature: params.feature,
        scope: 'siswa',
        classId: params.classId,
        pseudonymId: params.pseudonymId,
        mode,
        model,
        promptVersion: PROMPT_VERSION,
        inputSummary: params.inputSummary,
        inputSizeBytes: params.inputSizeBytes,
        outputHash: 'error',
        status: 'error',
        errorCode: err instanceof AiGatewayError ? err.code : 'model_error',
        errorMessage: err instanceof Error ? err.message : 'Gagal memproses AI siswa',
        durationMs: Date.now() - startedAt,
        teacherId: params.pseudonymId,
        createdAt: nowDateTimeStr(),
      });
      throw err;
    }
  };

  return {
    async analyzeSpeech(
      input: AiSpeechInput,
      options?: { signal?: AbortSignal; studentId?: string }
    ): Promise<AiCallResult<AiSpeechOutput>> {
      const byteLen = Math.round((input.audioBase64?.length || 0) * 0.75);
      if (byteLen > 1024 * 1024) {
        throw new AiGatewayError('invalid_input', 'Ukuran audio melebihi batas 1 MB.', {
          recoverable: false,
        });
      }
      if (isAiDemoMode()) {
        return runSimulatedSpeechAnalysis(input, { teacherId: options?.studentId || input.pseudonymId });
      }
      return runStudentAi<AiSpeechOutput>({
        feature: 'speech_analyze',
        consentKey: 'speakingCoach',
        studentId: options?.studentId,
        classId: input.classId,
        pseudonymId: input.pseudonymId,
        inputSummary: `Latihan ucap (${input.hskLevel}): ${input.targetText.slice(0, 40)}`,
        inputSizeBytes: byteLen,
        payloadForPrivacyCheck: input,
        work: async () => {
          const raw = await deps.postToProxyWithRole(
            '/api/ai/speech',
            input,
            { role: 'siswa', userId: input.pseudonymId, classId: input.classId },
            options?.signal
          );
          return parseAndValidateSpeechOutput(raw);
        },
      });
    },

    async askTutor(
      input: AiTutorInput,
      options?: { signal?: AbortSignal; studentId?: string }
    ): Promise<AiCallResult<AiTutorOutput>> {
      const trimmedInput: AiTutorInput = {
        ...input,
        turns: input.turns.slice(-6),
        contextChunks: input.contextChunks
          .slice(0, 6)
          .map((c) => ({ ...c, text: c.text.slice(0, 800) })),
      };
      if (isAiDemoMode()) {
        const startedAt = Date.now();
        const data = await streamSimulatedAiChat({ input: trimmedInput, signal: options?.signal });
        return {
          data,
          meta: {
            runId: createUniqueId('sim-tutor'),
            mode: 'server',
            model: `${deps.defaultModel} (simulasi)`,
            promptVersion: PROMPT_VERSION,
            outputHash: deterministicHash(JSON.stringify(data)),
            fromCache: false,
            durationMs: Date.now() - startedAt,
          },
        };
      }
      const citations = trimmedInput.contextChunks.map((c) => c.title);
      return runStudentAi<AiTutorOutput>({
        feature: 'tutor_chat',
        consentKey: 'tutor',
        studentId: input.role === 'guru' ? undefined : options?.studentId,
        classId: trimmedInput.classId,
        pseudonymId: trimmedInput.pseudonymId,
        inputSummary: `${input.role === 'guru' ? 'Asisten Guru' : 'Tutor Xiao Bao'} (${trimmedInput.hskLevel}): ${trimmedInput.message.slice(0, 50)}`,
        inputSizeBytes: trimmedInput.message.length,
        payloadForPrivacyCheck: trimmedInput,
        work: async () => {
          const raw = await deps.postToProxyWithRole(
            '/api/ai/chat',
            { ...trimmedInput, stream: false },
            { role: input.role || 'siswa', userId: trimmedInput.pseudonymId, classId: trimmedInput.classId },
            options?.signal
          );
          return parseAndValidateTutorOutput(raw, citations);
        },
      });
    },

    async analyzePhoto(
      input: AiVisionInput,
      options?: { signal?: AbortSignal; studentId?: string }
    ): Promise<AiCallResult<AiVisionOutput>> {
      const byteLen = Math.round((input.imageBase64?.length || 0) * 0.75);
      if (byteLen > 2 * 1024 * 1024) {
        throw new AiGatewayError('invalid_input', 'Ukuran foto terlalu besar (maksimum 2 MB).', {
          recoverable: false,
        });
      }
      if (!input.imageBase64 && !input.hintLabel?.trim()) {
        throw new AiGatewayError(
          'invalid_input',
          'Silakan ambil foto atau pilih gambar benda terlebih dahulu.',
          { recoverable: false }
        );
      }
      if (isAiDemoMode()) {
        return runSimulatedVisionAnalysis(input, { teacherId: options?.studentId || input.pseudonymId });
      }
      return runStudentAi<AiVisionOutput>({
        feature: 'vision_analyze',
        consentKey: 'fotoKata',
        studentId: options?.studentId,
        classId: input.classId,
        pseudonymId: input.pseudonymId,
        inputSummary: `Foto Kata (${input.hskLevel})${input.hintLabel ? `: ${input.hintLabel.slice(0, 40)}` : ''}`,
        inputSizeBytes: byteLen,
        payloadForPrivacyCheck: input,
        work: async () => {
          const raw = await deps.postToProxyWithRole(
            '/api/ai/vision',
            input,
            { role: 'siswa', userId: input.pseudonymId, classId: input.classId },
            options?.signal
          );
          return parseAndValidateVisionOutput(raw);
        },
      });
    },
  };
}

export function buildLocalSessionTitle(firstUserPrompt: string): string {
  const guard = evaluateXiaoBaoText(firstUserPrompt);
  if (!guard.allowed) return OFF_TOPIC_SESSION_TITLE;
  const cleaned = firstUserPrompt
    .replace(/[\r\n]+/g, ' ')
    .replace(/[?!.,:;"'()[\]]+/g, ' ')
    .trim();
  if (!cleaned) return 'Diskusi Bahasa Mandarin';
  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 6);
  const title = words.join(' ');
  return title.length > 42 ? `${title.slice(0, 39)}...` : title;
}

export async function requestSessionTitle(firstMessage: string, role: 'siswa' | 'guru'): Promise<string> {
  const fallback = buildLocalSessionTitle(firstMessage);
  if (isAiDemoMode()) return fallback;
  const token = await getAccessToken();
  if (!token) return fallback;
  try {
    const res = await fetch('/api/ai/title', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ firstMessage: firstMessage.slice(0, 300), role }),
    });
    if (!res.ok) return fallback;
    const ctype = res.headers?.get?.('content-type') || '';
    if (ctype.includes('text/html')) return fallback;
    const data = (await res.json()) as { title?: string };
    const clean = String(data.title || '').trim();
    return clean ? clean.split(/\s+/).slice(0, 6).join(' ') : fallback;
  } catch {
    return fallback;
  }
}

export async function streamServerAiChat(params: {
  input: AiTutorInput;
  signal?: AbortSignal;
  onToken: (accumulatedText: string) => void;
}): Promise<AiTutorOutput> {
  if (isAiDemoMode()) {
    return streamSimulatedAiChat(params);
  }
  const trimmed: AiTutorInput = {
    ...params.input,
    turns: params.input.turns.slice(-6),
    contextChunks: params.input.contextChunks
      .slice(0, 6)
      .map((c) => ({ ...c, text: c.text.slice(0, 800) })),
  };
  assertNoStudentPrivacyLeak(trimmed);

  const citations = trimmed.contextChunks.map((c) => c.title);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new AiGatewayError('offline', 'Perangkat sedang offline.', { recoverable: true });
  }
  const token = await getAccessToken();

  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    signal: params.signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ ...trimmed, stream: true }),
  });

  if (!res.ok) {
    let errBody: { code?: string; message?: string; error?: string; retryAfterSec?: number } = {};
    try {
      const txt = await res.text();
      if (txt && !txt.trimStart().startsWith('<')) {
        errBody = JSON.parse(txt) as typeof errBody;
      }
    } catch {}
    throw mapAiHttpError(res.status, errBody);
  }

  const ctype = res.headers?.get?.('content-type') || '';
  if (ctype.includes('text/html')) {
    throw new AiGatewayError(
      'model_error',
      'Endpoint /api/ai/chat mengembalikan halaman HTML, bukan respons Gemini AI. Pastikan server API aktif.'
    );
  }
  if (!ctype.includes('text/event-stream') || !res.body) {
    const rawText = await res.text();
    if (rawText.trimStart().startsWith('<')) {
      throw new AiGatewayError(
        'model_error',
        'Endpoint /api/ai/chat mengembalikan HTML, bukan JSON Gemini AI.'
      );
    }
    const json = JSON.parse(rawText);
    const parsed = parseAndValidateTutorOutput(json, citations);
    params.onToken(parsed.answer);
    return parsed;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let textSoFar = '';
  let finalPayload: AiTutorOutput | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine.startsWith('data:')) continue;
      const rawData = trimmedLine.slice(5).trim();
      if (!rawData || rawData === '[DONE]') continue;
      try {
        const evt = JSON.parse(rawData) as {
          type?: string;
          delta?: string;
          text?: string;
          output?: unknown;
          error?: string;
        };
        if (evt.type === 'start') {
          continue;
        } else if (evt.type === 'delta' && evt.delta) {
          textSoFar += evt.delta;
          params.onToken(textSoFar);
        } else if (evt.type === 'done' && evt.output) {
          finalPayload = parseAndValidateTutorOutput(evt.output, citations);
        } else if (evt.type === 'error') {
          const evtObj = evt as { code?: string; error?: string; message?: string };
          const statusHint =
            evtObj.code === 'timeout'
              ? 504
              : evtObj.code === 'quota_exceeded'
              ? 429
              : evtObj.code === 'api_key_invalid'
              ? 401
              : evtObj.code === 'model_not_found'
              ? 404
              : evtObj.code === 'bad_request'
              ? 400
              : 502;
          throw mapAiHttpError(statusHint, {
            code: evtObj.code,
            message: evtObj.message || evtObj.error,
          });
        }
      } catch (e) {
        if (e instanceof AiGatewayError) throw e;
      }
    }
  }

  if (finalPayload) {
    params.onToken(finalPayload.answer);
    return finalPayload;
  }

  return parseAndValidateTutorOutput(
    { answer: textSoFar, citations, grounded: citations.length > 0 },
    citations
  );
}
