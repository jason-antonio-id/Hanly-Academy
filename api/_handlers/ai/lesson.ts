import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../../_lib/auth.js';
import {
  checkAiKillSwitch,
  createGeminiClient,
  enforceAiQuotasAndRateLimits,
  enforcePrivacyPayload,
  generateJsonWithRetry,
  logAiRunMetadata,
  ThinkingLevel,
} from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { LESSON_SYSTEM_PROMPT, sanitizeFreeText, SERVER_PROMPT_VERSION } from '../../_lib/prompts.js';
import { getServerEnv } from '../../_lib/supabase.js';
import { LessonRequestSchema } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;
  if (user.role !== 'guru') {
    sendJson(res, 403, { code: 'unapproved_mode', message: 'Fitur perancangan pelajaran hanya untuk pengajar.' });
    return;
  }

  if (!checkAiKillSwitch(res)) return;

  const body = getJsonBody(req);
  if (!enforcePrivacyPayload(body, res)) return;

  const parsed = LessonRequestSchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: parsed.error.issues[0]?.message || 'Input rancangan pelajaran tidak valid.',
    });
    return;
  }

  if (!(await enforceAiQuotasAndRateLimits(user, undefined, 'teacher_ops', res))) return;

  const env = getServerEnv();
  const startedAt = Date.now();
  const data = parsed.data;
  const userPrompt = data.refine
    ? JSON.stringify({ promptVersion: SERVER_PROMPT_VERSION, refine: data.refine, hskLevel: data.hskLevel, topic: data.topic })
    : JSON.stringify({
        promptVersion: SERVER_PROMPT_VERSION,
        topic: data.topic,
        hskLevel: data.hskLevel,
        educationLevel: data.educationLevel || 'mahasiswa',
        durationMinutes: data.durationMinutes || 60,
        teachingStyle: data.teachingStyle || 'Komunikatif',
        focusSkills: data.focusSkills || ['Kosakata', 'Membaca'],
        language: data.language || 'Indonesia',
        sourceNotes: sanitizeFreeText(data.sourceNotes),
      });

  try {
    const ai = createGeminiClient(env.geminiApiKey);
    const out = await generateJsonWithRetry({
      ai,
      model: env.geminiModel,
      systemInstruction: LESSON_SYSTEM_PROMPT,
      userPrompt,
      thinkingLevel: ThinkingLevel.MEDIUM,
      timeoutMs: 25_000,
    });
    const hash = crypto.createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 16);
    await logAiRunMetadata({
      userId: user.id,
      feature: data.refine ? 'lesson_refine' : 'lesson_generate',
      scope: 'guru',
      model: env.geminiModel,
      promptVersion: SERVER_PROMPT_VERSION,
      inputSummary: `${data.hskLevel}: ${data.topic}`,
      outputHash: hash,
      status: 'success',
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, 200, out);
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === 'AI_TIMEOUT';
    await logAiRunMetadata({
      userId: user.id,
      feature: data.refine ? 'lesson_refine' : 'lesson_generate',
      scope: 'guru',
      model: env.geminiModel,
      promptVersion: SERVER_PROMPT_VERSION,
      inputSummary: `${data.hskLevel}: ${data.topic}`,
      outputHash: 'error',
      status: 'error',
      errorCode: isTimeout ? 'timeout' : 'model_error',
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, isTimeout ? 504 : 502, {
      code: isTimeout ? 'timeout' : 'model_error',
      message: isTimeout ? 'Waktu tunggu layanan Gemini habis.' : 'Gagal menyusun draf pelajaran dari Gemini.',
    });
  }
}
