import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  type SafetySetting,
} from '@google/genai';
import type { VercelResponse } from '@vercel/node';
import type { VerifiedUser } from './auth.js';
import { sendJson } from './http.js';
import { consumeRateLimit } from './rateLimit.js';
import { getServerEnv, getServiceClient } from './supabase.js';
import { findForbiddenPrivacyKey } from './validation.js';

export { ThinkingLevel };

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

function parseJsonStrict(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

export async function generateJsonWithRetry(params: {
  ai: GoogleGenAI;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  inlineAudio?: { mimeType: string; data: string };
  inlineImage?: { mimeType: string; data: string };
  safetySettings?: SafetySetting[];
  thinkingLevel?: ThinkingLevel;
  timeoutMs?: number;
}): Promise<unknown> {
  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
    { text: params.userPrompt },
  ];
  if (params.inlineAudio?.data) {
    parts.push({ inlineData: params.inlineAudio });
  }
  if (params.inlineImage?.data) {
    parts.push({ inlineData: params.inlineImage });
  }

  const totalTimeoutMs = Math.max(100, params.timeoutMs ?? AI_TIMEOUT_MS);
  const deadline = Date.now() + totalTimeoutMs;

  const runOnce = async (remainingMs: number) => {
    const work = params.ai.models.generateContent({
      model: params.model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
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
    try {
      return parseJsonStrict(response.text || '');
    } catch (e) {
      if (e instanceof Error && /safety|blocked|prohibited/i.test(e.message)) {
        throw new Error('AI_SAFETY_BLOCKED');
      }
      throw e;
    }
  };

  try {
    return await runOnce(totalTimeoutMs);
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === 'AI_TIMEOUT' || err.message === 'AI_SAFETY_BLOCKED')
    ) {
      throw err;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 1000) {
      throw err instanceof Error ? err : new Error('AI_TIMEOUT');
    }
    return await runOnce(remaining);
  }
}

export async function hasActiveStudentExamInSupabase(studentId: string): Promise<boolean> {
  try {
    const client = getServiceClient();
    const { data } = await client
      .from('attempts')
      .select('id, deadline_at')
      .eq('student_id', studentId)
      .eq('status', 'berjalan')
      .limit(5);
    if (!data || data.length === 0) return false;
    const now = Date.now();
    return data.some((row) => {
      const dl = (row as { deadline_at?: string }).deadline_at;
      if (!dl) return true;
      const ms = new Date(dl).getTime();
      return Number.isNaN(ms) || ms >= now - 60_000;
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
      code: 'model_error',
      message: 'GEMINI_API_KEY belum dikonfigurasi pada server.',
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
