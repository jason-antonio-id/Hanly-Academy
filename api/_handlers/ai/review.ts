import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../../_lib/auth.js';
import {
  checkAiKillSwitch,
  createGeminiClient,
  enforceAiQuotasAndRateLimits,
  enforcePrivacyPayload,
  formatGeminiErrorResponse,
  generateJsonWithRetry,
  ThinkingLevel,
} from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { REVIEW_SYSTEM_PROMPT, SERVER_PROMPT_VERSION } from '../../_lib/prompts.js';
import { getServerEnv } from '../../_lib/supabase.js';
import { ReviewRequestSchema } from '../../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;
  if (user.role !== 'guru') {
    sendJson(res, 403, { code: 'unapproved_mode', message: 'Telaah kualitas soal hanya untuk pengajar.' });
    return;
  }

  if (!checkAiKillSwitch(res)) return;

  const body = getJsonBody(req);
  if (!enforcePrivacyPayload(body, res)) return;

  const parsed = ReviewRequestSchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: parsed.error.issues[0]?.message || 'Daftar soal untuk ditelaah tidak valid.',
    });
    return;
  }

  if (!(await enforceAiQuotasAndRateLimits(user, undefined, 'teacher_ops', res))) return;

  const env = getServerEnv();
  const userPrompt = JSON.stringify({
    promptVersion: SERVER_PROMPT_VERSION,
    hskLevel: parsed.data.hskLevel,
    educationLevel: parsed.data.educationLevel || 'mahasiswa',
    questions: parsed.data.questions,
  });

  try {
    const ai = createGeminiClient(env.geminiApiKey);
    const out = await generateJsonWithRetry({
      ai,
      model: env.geminiModel,
      systemInstruction: REVIEW_SYSTEM_PROMPT,
      userPrompt,
      thinkingLevel: ThinkingLevel.MEDIUM,
      timeoutMs: 25_000,
      feature: 'question_review',
    });
    sendJson(res, 200, out);
  } catch (err) {
    const errOut = formatGeminiErrorResponse(err, {
      feature: 'question_review',
      model: env.geminiModel,
    });
    sendJson(res, errOut.httpStatus, {
      code: errOut.code,
      message: errOut.message,
    });
  }
}
