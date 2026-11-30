import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../_lib/auth.js';
import {
  checkAiKillSwitch,
  checkStudentClassAccessAndConsent,
  createGeminiClient,
  enforceAiQuotasAndRateLimits,
  enforcePrivacyPayload,
  generateJsonWithRetry,
  logAiRunMetadata,
  retrieveSupabaseClassContext,
} from '../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../_lib/http.js';
import { sanitizeFreeText, SERVER_PROMPT_VERSION, TUTOR_SYSTEM_PROMPT } from '../_lib/prompts.js';
import { getServerEnv } from '../_lib/supabase.js';
import { ChatRequestSchema } from '../_lib/validation.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;

  const env = getServerEnv();
  if (!checkAiKillSwitch(res, env.aiTutorEnabled)) return;

  const body = getJsonBody(req);
  if (!enforcePrivacyPayload(body, res)) return;

  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: parsed.error.issues[0]?.message || 'Pesan tutor AI tidak valid.',
    });
    return;
  }

  const data = parsed.data;
  const effectiveRole = user.role;

  if (effectiveRole === 'siswa') {
    if (!(await checkStudentClassAccessAndConsent(user, data.classId, res))) return;
  }

  if (
    !(await enforceAiQuotasAndRateLimits(
      user,
      data.classId,
      effectiveRole === 'guru' ? 'teacher_ops' : 'tutor',
      res
    ))
  ) {
    return;
  }

  const serverChunks = await retrieveSupabaseClassContext(data.message, data.classId);
  const mergedChunks = [...serverChunks, ...data.contextChunks].slice(0, 6);
  const citations = Array.from(new Set(mergedChunks.map((c) => c.title).filter(Boolean)));
  const startedAt = Date.now();

  const userPrompt = JSON.stringify({
    promptVersion: SERVER_PROMPT_VERSION,
    role: effectiveRole,
    hskLevel: data.hskLevel,
    mode: data.mode,
    message: sanitizeFreeText(data.message),
    recentTurns: data.turns.slice(-6),
    contextChunks: mergedChunks,
  });

  const ai = createGeminiClient(env.geminiApiKey);

  if (data.stream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    try {
      const out = await generateJsonWithRetry({
        ai,
        model: env.geminiModel,
        systemInstruction: TUTOR_SYSTEM_PROMPT,
        userPrompt,
      });
      const obj = (out && typeof out === 'object' ? out : {}) as Record<string, unknown>;
      const answer = String(obj.answer || '');
      const chunkSize = Math.max(24, Math.ceil(answer.length / 8));
      for (let i = 0; i < answer.length; i += chunkSize) {
        const delta = answer.slice(i, i + chunkSize);
        res.write(`data: ${JSON.stringify({ type: 'delta', delta })}\n\n`);
      }
      const normalized = {
        ...obj,
        citations: Array.isArray(obj.citations) && obj.citations.length > 0 ? obj.citations : citations,
      };
      res.write(`data: ${JSON.stringify({ type: 'done', output: normalized })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();

      const hash = crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex').slice(0, 16);
      await logAiRunMetadata({
        userId: user.id,
        classId: data.classId,
        feature: 'tutor_chat',
        scope: effectiveRole,
        pseudonymId: data.pseudonymId,
        model: env.geminiModel,
        promptVersion: SERVER_PROMPT_VERSION,
        inputSummary: `${data.hskLevel}: ${data.message.slice(0, 48)}`,
        outputHash: hash,
        status: 'success',
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      res.write(
        `data: ${JSON.stringify({
          type: 'error',
          error: err instanceof Error && err.message === 'AI_TIMEOUT'
            ? 'Waktu tunggu Tutor Xiao Bao habis.'
            : 'Gagal menerima respons dari Gemini.',
        })}\n\n`
      );
      res.end();
    }
    return;
  }

  try {
    const out = await generateJsonWithRetry({
      ai,
      model: env.geminiModel,
      systemInstruction: TUTOR_SYSTEM_PROMPT,
      userPrompt,
    });
    const hash = crypto.createHash('sha256').update(JSON.stringify(out)).digest('hex').slice(0, 16);
    await logAiRunMetadata({
      userId: user.id,
      classId: data.classId,
      feature: 'tutor_chat',
      scope: effectiveRole,
      pseudonymId: data.pseudonymId,
      model: env.geminiModel,
      promptVersion: SERVER_PROMPT_VERSION,
      inputSummary: `${data.hskLevel}: ${data.message.slice(0, 48)}`,
      outputHash: hash,
      status: 'success',
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, 200, out);
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === 'AI_TIMEOUT';
    sendJson(res, isTimeout ? 504 : 502, {
      code: isTimeout ? 'timeout' : 'model_error',
      message: isTimeout ? 'Waktu tunggu Tutor Xiao Bao habis.' : 'Gagal menghubungi Tutor Xiao Bao.',
    });
  }
}
