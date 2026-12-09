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
} from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { SERVER_PROMPT_VERSION, SPEECH_SYSTEM_PROMPT } from '../../_lib/prompts.js';
import { getServerEnv } from '../../_lib/supabase.js';
import { SpeechRequestSchema } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;

  const env = getServerEnv();
  if (!checkAiKillSwitch(res, env.aiSpeechEnabled)) return;

  const body = getJsonBody(req);
  if (!enforcePrivacyPayload(body, res)) return;

  const parsed = SpeechRequestSchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: parsed.error.issues[0]?.message || 'Permintaan analisis pelafalan tidak valid.',
    });
    return;
  }

  const data = parsed.data;
  if (!(await checkStudentClassAccessAndConsent(user, data.classId, res))) return;
  if (!(await enforceAiQuotasAndRateLimits(user, data.classId, 'speaking_coach', res))) return;

  const startedAt = Date.now();
  const userPrompt = JSON.stringify({
    promptVersion: SERVER_PROMPT_VERSION,
    hskLevel: data.hskLevel,
    targetText: data.targetText,
    targetPinyin: data.targetPinyin,
    note: 'Evaluasi rekaman audio siswa terlampir dibandingkan dengan targetText dan targetPinyin.',
  });

  try {
    const ai = createGeminiClient(env.geminiApiKey);
    const out = await generateJsonWithRetry({
      ai,
      model: env.geminiModel,
      systemInstruction: SPEECH_SYSTEM_PROMPT,
      userPrompt,
      inlineAudio: data.audioBase64 ? { mimeType: data.mimeType || 'audio/webm', data: data.audioBase64 } : undefined,
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: 25_000,
    });
    const hash = crypto.createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 16);
    await logAiRunMetadata({
      userId: user.id,
      classId: data.classId,
      feature: 'speech_analyze',
      scope: user.role,
      pseudonymId: data.pseudonymId,
      model: env.geminiModel,
      promptVersion: SERVER_PROMPT_VERSION,
      inputSummary: `${data.hskLevel}: ${data.targetText.slice(0, 40)}`,
      outputHash: hash,
      status: 'success',
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, 200, out);
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === 'AI_TIMEOUT';
    await logAiRunMetadata({
      userId: user.id,
      classId: data.classId,
      feature: 'speech_analyze',
      scope: user.role,
      pseudonymId: data.pseudonymId,
      model: env.geminiModel,
      promptVersion: SERVER_PROMPT_VERSION,
      inputSummary: `${data.hskLevel}: ${data.targetText.slice(0, 40)}`,
      outputHash: 'error',
      status: 'error',
      errorCode: isTimeout ? 'timeout' : 'model_error',
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, isTimeout ? 504 : 502, {
      code: isTimeout ? 'timeout' : 'model_error',
      message: isTimeout ? 'Waktu tunggu analisis audio habis.' : 'Gagal menganalisis rekaman suara.',
    });
  }
}
