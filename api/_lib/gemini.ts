import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  Type,
  type SafetySetting,
  type Schema,
} from '@google/genai';
import type { VercelResponse } from '@vercel/node';
import type { VerifiedUser } from './auth.js';
import { sendJson } from './http.js';
import { consumeRateLimit } from './rateLimit.js';
import { getServerEnv, getServiceClient } from './supabase.js';
import { findForbiddenPrivacyKey } from './validation.js';

export { ThinkingLevel, Type, type Schema };

export const XIAO_BAO_SAFETY_SETTINGS: SafetySetting[] = [
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE,
  },
];

const SAFETY_BLOCK_REASONS = new Set([
  'SAFETY',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
]);

const AI_TIMEOUT_MS = 25_000;

function todayUtcPrefix(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export type GeminiErrorCode =
  | 'bad_request'
  | 'api_key_invalid'
  | 'model_not_found'
  | 'quota_exceeded'
  | 'upstream_unavailable'
  | 'timeout'
  | 'safety_blocked'
  | 'bad_model_output';

export class GeminiClassifiedError extends Error {
  readonly code: GeminiErrorCode;
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly rawMessage: string;
  logged: boolean;

  constructor(params: {
    code: GeminiErrorCode;
    httpStatus: number;
    retryable: boolean;
    message: string;
    rawMessage?: string;
    logged?: boolean;
  }) {
    super(params.message);
    this.name = 'GeminiClassifiedError';
    this.code = params.code;
    this.httpStatus = params.httpStatus;
    this.retryable = params.retryable;
    this.rawMessage = params.rawMessage || params.message;
    this.logged = Boolean(params.logged);
  }
}

export function sanitizeGeminiLogMessage(message: string): string {
  return String(message || '')
    .replace(/AIza[A-Za-z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 300);
}

export function getIndonesianGeminiErrorMessage(code: GeminiErrorCode): string {
  switch (code) {
    case 'api_key_invalid':
      return 'Kunci Gemini di server tidak valid. Hubungi admin.';
    case 'model_not_found':
      return 'Model AI yang dipilih tidak tersedia.';
    case 'quota_exceeded':
      return 'Kuota API Gemini sedang habis. Coba beberapa menit lagi.';
    case 'upstream_unavailable':
      return 'Server Gemini sedang sibuk. Coba lagi sebentar.';
    case 'timeout':
      return 'Waktu tunggu AI habis. Coba lagi.';
    case 'safety_blocked':
      return 'Konten tidak dapat diproses oleh filter keamanan AI.';
    case 'bad_model_output':
      return 'Jawaban AI tidak sesuai format. Coba lagi.';
    case 'bad_request':
      return 'Permintaan AI tidak dapat diproses karena format input tidak valid.';
  }
}

function extractHttpStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const obj = err as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    response?: { status?: unknown };
    cause?: { status?: unknown; statusCode?: unknown };
  };
  const candidates = [
    obj.status,
    obj.statusCode,
    obj.response?.status,
    obj.cause?.status,
    obj.cause?.statusCode,
    typeof obj.code === 'number' ? obj.code : undefined,
  ];
  for (const c of candidates) {
    if (typeof c === 'number' && c >= 100 && c <= 599) return c;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : undefined;
}

export function classifyGeminiError(err: unknown): {
  code: GeminiErrorCode;
  httpStatus: number;
  retryable: boolean;
  rawMessage: string;
} {
  if (err instanceof GeminiClassifiedError) {
    return {
      code: err.code,
      httpStatus: err.httpStatus,
      retryable: err.retryable,
      rawMessage: err.rawMessage,
    };
  }

  const rawMessage = err instanceof Error ? err.message : String(err || 'Unknown Gemini error');
  const status = extractHttpStatusFromError(err);

  if (
    rawMessage === 'AI_TIMEOUT' ||
    rawMessage === 'TTS_TIMEOUT' ||
    status === 504 ||
    (err instanceof Error && err.name === 'AbortError') ||
    /DEADLINE_EXCEEDED|timed?\s*out/i.test(rawMessage)
  ) {
    return { code: 'timeout', httpStatus: 504, retryable: false, rawMessage };
  }

  if (rawMessage === 'AI_SAFETY_BLOCKED' || /SAFETY_BLOCKED/i.test(rawMessage)) {
    return { code: 'safety_blocked', httpStatus: 400, retryable: false, rawMessage };
  }

  if (
    err instanceof SyntaxError ||
    rawMessage.startsWith('BAD_MODEL_OUTPUT:') ||
    /JSON\.parse|Unexpected token|Unexpected end of JSON|is not valid JSON/i.test(rawMessage)
  ) {
    return { code: 'bad_model_output', httpStatus: 502, retryable: true, rawMessage };
  }

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|invalid api key|PERMISSION_DENIED|UNAUTHENTICATED|unauthorized/i.test(
      rawMessage
    )
  ) {
    return {
      code: 'api_key_invalid',
      httpStatus: status === 401 ? 401 : 403,
      retryable: false,
      rawMessage,
    };
  }

  if (
    status === 404 ||
    /NOT_FOUND|is not found|not supported for generateContent|models\/[^\s]+\s+not found/i.test(
      rawMessage
    )
  ) {
    return { code: 'model_not_found', httpStatus: 404, retryable: false, rawMessage };
  }

  if (
    status === 429 ||
    /RESOURCE_EXHAUSTED|quota|rate limit|too many requests/i.test(rawMessage)
  ) {
    return { code: 'quota_exceeded', httpStatus: 429, retryable: false, rawMessage };
  }

  if (status === 400 || /INVALID_ARGUMENT|bad request|malformed/i.test(rawMessage)) {
    return { code: 'bad_request', httpStatus: 400, retryable: false, rawMessage };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    /UNAVAILABLE|overloaded|ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed|network/i.test(rawMessage)
  ) {
    return {
      code: 'upstream_unavailable',
      httpStatus: status && status >= 500 ? status : 503,
      retryable: true,
      rawMessage,
    };
  }

  return {
    code: 'upstream_unavailable',
    httpStatus: status && status >= 400 ? status : 502,
    retryable: true,
    rawMessage,
  };
}

export function logGeminiError(params: {
  feature: string;
  model: string;
  code: GeminiErrorCode;
  status: number;
  message: string;
}): void {
  console.error(
    JSON.stringify({
      tag: 'gemini_error',
      feature: params.feature,
      model: params.model,
      code: params.code,
      status: params.status,
      message: sanitizeGeminiLogMessage(params.message),
    })
  );
}

export function formatGeminiErrorResponse(
  err: unknown,
  context: { feature: string; model: string }
): { httpStatus: number; code: GeminiErrorCode; message: string } {
  const classified = classifyGeminiError(err);
  if (err instanceof GeminiClassifiedError) {
    if (!err.logged) {
      logGeminiError({
        feature: context.feature,
        model: context.model,
        code: err.code,
        status: err.httpStatus,
        message: err.rawMessage,
      });
      err.logged = true;
    }
    return {
      httpStatus: err.httpStatus,
      code: err.code,
      message: err.message,
    };
  }

  logGeminiError({
    feature: context.feature,
    model: context.model,
    code: classified.code,
    status: classified.httpStatus,
    message: classified.rawMessage,
  });

  return {
    httpStatus: classified.httpStatus,
    code: classified.code,
    message: getIndonesianGeminiErrorMessage(classified.code),
  };
}

function parseJsonStrict(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('BAD_MODEL_OUTPUT: Respons model kosong');
  }
  return JSON.parse(cleaned);
}

const RETRY_DELAY_MS = 600;

export async function generateJsonWithRetry(params: {
  ai: GoogleGenAI;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  inlineAudio?: { mimeType: string; data: string };
  inlineImage?: { mimeType: string; data: string };
  safetySettings?: SafetySetting[];
  thinkingLevel?: ThinkingLevel;
  responseSchema?: Schema;
  timeoutMs?: number;
  feature?: string;
  fallbackModel?: string;
}): Promise<unknown> {
  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
  if (params.inlineImage?.data) {
    parts.push({ inlineData: params.inlineImage });
  }
  if (params.inlineAudio?.data) {
    parts.push({ inlineData: params.inlineAudio });
  }
  parts.push({ text: params.userPrompt });

  const featureName = params.feature || 'gemini_json';
  const totalTimeoutMs = Math.max(100, params.timeoutMs ?? AI_TIMEOUT_MS);
  const deadline = Date.now() + totalTimeoutMs;
  const liteModel = params.fallbackModel ?? getServerEnv().geminiModelLite;

  const runOnce = async (targetModel: string, remainingMs: number) => {
    const work = params.ai.models.generateContent({
      model: targetModel,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
        ...(params.safetySettings ? { safetySettings: params.safetySettings } : {}),
        ...(params.thinkingLevel ? { thinkingConfig: { thinkingLevel: params.thinkingLevel } } : {}),
      },
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('AI_TIMEOUT')), Math.max(1, remainingMs));
    });
    let response;
    try {
      response = await Promise.race([work, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    const finishReason = String(
      (response as { candidates?: Array<{ finishReason?: string }> }).candidates?.[0]
        ?.finishReason || ''
    ).toUpperCase();
    const blockReason = String(
      (response as { promptFeedback?: { blockReason?: string } }).promptFeedback?.blockReason || ''
    ).toUpperCase();
    if (SAFETY_BLOCK_REASONS.has(finishReason) || Boolean(blockReason)) {
      throw new Error('AI_SAFETY_BLOCKED');
    }
    const rawText = response.text || '';
    try {
      const parsed = parseJsonStrict(rawText);
      if (parsed && typeof parsed === 'object' && (parsed as Record<string, unknown>).refused === true) {
        console.error('[gemini] Model mengembalikan refused=true (300 char):', rawText.slice(0, 300));
      }
      return parsed;
    } catch (e) {
      console.error('[gemini] Gagal parsing JSON mentah model (300 char):', rawText.slice(0, 300));
      if (e instanceof Error && /safety|blocked|prohibited/i.test(e.message)) {
        throw new Error('AI_SAFETY_BLOCKED');
      }
      const errMsg = e instanceof Error ? e.message : 'Invalid JSON';
      throw new Error(errMsg.startsWith('BAD_MODEL_OUTPUT:') ? errMsg : `BAD_MODEL_OUTPUT: ${errMsg}`);
    }
  };

  let currentModel = params.model;
  let retriedSameModel = false;
  let usedLiteFallback = false;

  while (true) {
    const remainingMs = Math.max(1, deadline - Date.now());
    try {
      return await runOnce(currentModel, remainingMs);
    } catch (err) {
      const classified = classifyGeminiError(err);

      if (
        classified.code === 'model_not_found' &&
        liteModel &&
        liteModel !== currentModel &&
        !usedLiteFallback &&
        deadline - Date.now() > 500
      ) {
        console.warn(
          JSON.stringify({
            tag: 'gemini_model_fallback',
            feature: featureName,
            fromModel: currentModel,
            toModel: liteModel,
            message: sanitizeGeminiLogMessage(classified.rawMessage),
          })
        );
        usedLiteFallback = true;
        currentModel = liteModel;
        continue;
      }

      if (
        (classified.code === 'upstream_unavailable' || classified.code === 'bad_model_output') &&
        !retriedSameModel &&
        deadline - Date.now() > RETRY_DELAY_MS + 300
      ) {
        retriedSameModel = true;
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        continue;
      }

      logGeminiError({
        feature: featureName,
        model: currentModel,
        code: classified.code,
        status: classified.httpStatus,
        message: classified.rawMessage,
      });

      throw new GeminiClassifiedError({
        code: classified.code,
        httpStatus: classified.httpStatus,
        retryable: classified.retryable,
        message: getIndonesianGeminiErrorMessage(classified.code),
        rawMessage: classified.rawMessage,
        logged: true,
      });
    }
  }
}

const ACTIVE_EXAM_NO_DEADLINE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export async function hasActiveStudentExamInSupabase(studentId: string): Promise<boolean> {
  try {
    const client = getServiceClient();
    const { data } = await client
      .from('attempts')
      .select('id, deadline_at, started_at, updated_at')
      .eq('student_id', studentId)
      .eq('status', 'berjalan')
      .limit(5);
    if (!data || data.length === 0) return false;
    const now = Date.now();
    return data.some((rawRow) => {
      const row = rawRow as {
        deadline_at?: string | null;
        started_at?: string | null;
        created_at?: string | null;
        updated_at?: string | null;
      };
      if (row.deadline_at) {
        const dlMs = new Date(row.deadline_at).getTime();
        if (!Number.isNaN(dlMs)) {
          return dlMs > now;
        }
      }
      const createdRef = row.created_at || row.started_at || row.updated_at;
      if (createdRef) {
        const createdMs = new Date(createdRef).getTime();
        if (!Number.isNaN(createdMs)) {
          return now - createdMs <= ACTIVE_EXAM_NO_DEADLINE_MAX_AGE_MS;
        }
      }
      return true;
    });
  } catch {
    return false;
  }
}

export function enforcePrivacyPayload(payload: unknown, res: VercelResponse): boolean {
  const badKey = findForbiddenPrivacyKey(payload);
  if (badKey) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: `Data pribadi siswa ("${badKey}") tidak diperbolehkan dikirim ke AI.`,
    });
    return false;
  }
  return true;
}

export function checkAiKillSwitch(res: VercelResponse, subSwitch = true): boolean {
  const env = getServerEnv();
  if (!env.aiEnabled || !subSwitch) {
    sendJson(res, 503, {
      code: 'unapproved_mode',
      message: 'Layanan AI dinonaktifkan sementara oleh pengelola sistem.',
    });
    return false;
  }
  if (!env.geminiApiKey) {
    sendJson(res, 503, {
      code: 'api_key_invalid',
      message: getIndonesianGeminiErrorMessage('api_key_invalid'),
    });
    return false;
  }
  return true;
}

export async function checkStudentClassAccessAndConsent(
  user: VerifiedUser,
  classId: string | undefined,
  res: VercelResponse
): Promise<boolean> {
  if (user.role !== 'siswa') return true;
  if (!classId) return true;

  const client = getServiceClient();
  const { data: membership } = await client
    .from('class_members')
    .select('status')
    .eq('class_id', classId)
    .eq('student_id', user.id)
    .maybeSingle();

  if (!membership || membership.status !== 'active') {
    sendJson(res, 403, {
      code: 'unapproved_mode',
      message: 'Anda bukan anggota aktif dari kelas yang dipilih.',
    });
    return false;
  }

  const { data: cls } = await client
    .from('classes')
    .select('ai_student_features')
    .eq('id', classId)
    .maybeSingle();

  const { data: consentRow } = await client
    .from('consents')
    .select('enabled')
    .eq('class_id', classId)
    .eq('scope', 'class_teacher')
    .maybeSingle();

  const isEnabled = consentRow ? consentRow.enabled : cls?.ai_student_features;
  if (isEnabled === false) {
    sendJson(res, 403, {
      code: 'unapproved_mode',
      message: 'Fitur AI siswa belum diaktifkan oleh pengajar kelas ini.',
    });
    return false;
  }

  return true;
}

export type AiUsageBucket = 'speaking_coach' | 'tutor' | 'foto_kata' | 'teacher_ops';

export async function enforceAiQuotasAndRateLimits(
  user: VerifiedUser,
  classId: string | undefined,
  bucket: AiUsageBucket,
  res: VercelResponse
): Promise<boolean> {
  const env = getServerEnv();
  const client = getServiceClient();
  const dateStr = todayUtcPrefix();

  const burst = await consumeRateLimit(`ai:burst:${user.id}`, 60, 15);
  if (!burst.allowed) {
    sendJson(res, 429, {
      code: 'rate_limited',
      message: 'Terlalu banyak permintaan AI dalam satu menit. Tunggu sebentar lalu coba lagi.',
      retryAfterSec: 30,
    });
    return false;
  }

  const dailyLimit = user.role === 'guru' ? env.aiDailyPerTeacher : env.aiDailyPerStudent;
  const { data: userUsage } = await client
    .from('ai_usage')
    .select('speaking_coach, tutor, foto_kata, teacher_ops')
    .eq('user_id', user.id)
    .eq('usage_date', dateStr)
    .maybeSingle();

  const row = (userUsage || {}) as Partial<Record<AiUsageBucket, number>>;
  const currentBucketCount = Number(row[bucket] || 0);
  const currentTotalCount =
    user.role === 'guru'
      ? Number(row.teacher_ops || 0)
      : Number(row.speaking_coach || 0) + Number(row.tutor || 0) + Number(row.foto_kata || 0);

  if (currentTotalCount >= dailyLimit) {
    sendJson(res, 429, {
      code: 'quota_exceeded',
      message: `Kuota AI harian (${dailyLimit}/hari) telah tercapai.`,
    });
    return false;
  }

  if (user.role === 'siswa' && classId) {
    const classQuota = await consumeRateLimit(
      `ai:class:${classId}:${dateStr}`,
      86_400,
      env.aiDailyPerClass
    );
    if (!classQuota.allowed) {
      sendJson(res, 429, {
        code: 'quota_exceeded',
        message: 'Batas pemakaian AI harian kelas telah tercapai.',
      });
      return false;
    }
  }

  await client.from('ai_usage').upsert(
    {
      user_id: user.id,
      usage_date: dateStr,
      speaking_coach: bucket === 'speaking_coach' ? currentBucketCount + 1 : Number(row.speaking_coach || 0),
      tutor: bucket === 'tutor' ? currentBucketCount + 1 : Number(row.tutor || 0),
      foto_kata: bucket === 'foto_kata' ? currentBucketCount + 1 : Number(row.foto_kata || 0),
      teacher_ops: bucket === 'teacher_ops' ? currentBucketCount + 1 : Number(row.teacher_ops || 0),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,usage_date' }
  );

  return true;
}

export async function logAiRunMetadata(params: {
  userId: string;
  classId?: string;
  feature: string;
  scope: 'guru' | 'siswa';
  pseudonymId?: string;
  model: string;
  promptVersion: string;
  inputSummary: string;
  outputHash: string;
  status: 'success' | 'error' | 'cached';
  errorCode?: string | null;
  durationMs: number;
}): Promise<void> {
  try {
    const client = getServiceClient();
    await client.from('ai_runs').insert({
      user_id: params.userId,
      class_id: params.classId || null,
      feature: params.feature,
      scope: params.scope,
      pseudonym_id: params.pseudonymId || '',
      model: params.model,
      prompt_version: params.promptVersion,
      input_summary: params.inputSummary.slice(0, 140),
      output_hash: params.outputHash.slice(0, 64),
      status: params.status,
      error_code: params.errorCode || null,
      duration_ms: Math.max(0, Math.round(params.durationMs)),
    });
  } catch {
    // Non-blocking audit insert
  }
}


export async function retrieveSupabaseClassContext(
  query: string,
  classId?: string
): Promise<Array<{ id: string; title: string; sourceType: 'lesson' | 'material'; text: string }>> {
  try {
    const client = getServiceClient();
    const { data: docs } = await client
      .from('shared_docs')
      .select('id, collection, data, status, class_ids')
      .in('collection', ['lesson_plan', 'material'])
      .in('status', ['approved', 'published'])
      .is('deleted_at', null)
      .limit(30);

    if (!docs || docs.length === 0) return [];
    const candidates: Array<{ id: string; title: string; sourceType: 'lesson' | 'material'; text: string }> = [];

    for (const row of docs) {
      const d = (row.data || {}) as Record<string, unknown>;
      const rowClasses = Array.isArray(row.class_ids) ? (row.class_ids as string[]) : [];
      if (classId && rowClasses.length > 0 && !rowClasses.includes(classId)) continue;

      if (row.collection === 'lesson_plan') {
        candidates.push({
          id: row.id,
          title: `${String(d.title || 'Pelajaran')} (${String(d.hskLevel || 'HSK')})`,
          sourceType: 'lesson',
          text: `${String(d.topic || '')}. ${String(d.grammarFocus || '')}`.slice(0, 800),
        });
      } else {
        candidates.push({
          id: row.id,
          title: String(d.title || 'Materi Kelas'),
          sourceType: 'material',
          text: `${String(d.title || '')} (${String(d.hanzi || '')}) · ${String(d.description || '')}`.slice(0, 800),
        });
      }
    }

    const tokens = query.toLowerCase().match(/[a-z0-9\u4e00-\u9fff]+/g) || [];
    if (tokens.length === 0) return candidates.slice(0, 6);

    return candidates
      .map((c) => {
        const hay = `${c.title} ${c.text}`.toLowerCase();
        const hits = tokens.reduce((acc, tk) => (hay.includes(tk) ? acc + 1 : acc), 0);
        return { c, hits };
      })
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 6)
      .map((x) => x.c);
  } catch {
    return [];
  }
}
