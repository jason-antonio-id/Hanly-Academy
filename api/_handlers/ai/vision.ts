import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../../_lib/auth.js';
import {
  checkAiKillSwitch,
  checkStudentClassAccessAndConsent,
  createGeminiClient,
  enforceAiQuotasAndRateLimits,
  enforcePrivacyPayload,
  generateJsonWithRetry,
  logAiRunMetadata,
  ThinkingLevel,
  XIAO_BAO_SAFETY_SETTINGS,
} from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { SERVER_PROMPT_VERSION, VISION_SYSTEM_PROMPT } from '../../_lib/prompts.js';
import { getServerEnv } from '../../_lib/supabase.js';
import { VisionRequestSchema } from '../../_lib/validation.js';

const VISION_TIMEOUT_MS = 20_000;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;

  const env = getServerEnv();
  if (!checkAiKillSwitch(res, env.aiVisionEnabled)) return;

  const body = getJsonBody(req);
  if (!enforcePrivacyPayload(body, res)) return;

  const parsed = VisionRequestSchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: parsed.error.issues[0]?.message || 'Permintaan Foto Kata tidak valid.',
    });
    return;
  }

  const data = parsed.data;
  if (!data.imageBase64 && !data.hintLabel) {
    sendJson(res, 400, { code: 'invalid_input', message: 'Lampirkan foto atau nama benda terlebih dahulu.' });
    return;
  }

  if (!(await checkStudentClassAccessAndConsent(user, data.classId, res))) return;
  if (!(await enforceAiQuotasAndRateLimits(user, data.classId, 'foto_kata', res))) return;

  const startedAt = Date.now();
  const userPrompt = JSON.stringify({
    promptVersion: SERVER_PROMPT_VERSION,
    hskLevel: data.hskLevel,
    hintLabel: data.hintLabel || undefined,
    note: 'Identifikasi satu benda utama pada foto terlampir dan beri kosakata Mandarin Sederhana.',
  });

  try {
    const ai = createGeminiClient(env.geminiApiKey);
    const out = await generateJsonWithRetry({
      ai,
      model: env.geminiModel,
      systemInstruction: VISION_SYSTEM_PROMPT,
      userPrompt,
      inlineImage: data.imageBase64 ? { mimeType: data.mimeType || 'image/jpeg', data: data.imageBase64 } : undefined,
      safetySettings: XIAO_BAO_SAFETY_SETTINGS,
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: VISION_TIMEOUT_MS,
    });
    const hash = crypto.createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 16);
    await logAiRunMetadata({
      userId: user.id,
      classId: data.classId,
      feature: 'vision_analyze',
      scope: user.role,
      pseudonymId: data.pseudonymId,
      model: env.geminiModel,
      promptVersion: SERVER_PROMPT_VERSION,
      inputSummary: `Foto Kata (${data.hskLevel})`,
      outputHash: hash,
      status: 'success',
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, 200, out);
  } catch (err) {
    const isSafetyBlocked = err instanceof Error && err.message === 'AI_SAFETY_BLOCKED';
    const isTimeout = err instanceof Error && err.message === 'AI_TIMEOUT';
    const statusCode = isSafetyBlocked ? 400 : isTimeout ? 504 : 502;
    const errorCode = isSafetyBlocked ? 'safety_blocked' : isTimeout ? 'timeout' : 'model_error';
    await logAiRunMetadata({
      userId: user.id,
      classId: data.classId,
      feature: 'vision_analyze',
      scope: user.role,
      pseudonymId: data.pseudonymId,
      model: env.geminiModel,
      promptVersion: SERVER_PROMPT_VERSION,
      inputSummary: `Foto Kata (${data.hskLevel})`,
      outputHash: 'error',
      status: 'error',
      errorCode,
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, statusCode, {
      code: errorCode,
      message: isSafetyBlocked
        ? 'Foto tidak dapat diproses oleh filter keamanan AI. Coba foto benda lain.'
        : isTimeout
        ? 'Waktu tunggu identifikasi gambar habis.'
        : 'Gagal mengenali benda dari gambar.',
    });
  }
}
