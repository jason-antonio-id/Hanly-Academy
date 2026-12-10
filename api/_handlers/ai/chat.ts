import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../../_lib/auth.js';
import {
  checkAiKillSwitch,
  checkStudentClassAccessAndConsent,
  createGeminiClient,
  enforceAiQuotasAndRateLimits,
  enforcePrivacyPayload,
  formatGeminiErrorResponse,
  GeminiClassifiedError,
  generateJsonWithRetry,
  hasActiveStudentExamInSupabase,
  logAiRunMetadata,
  retrieveSupabaseClassContext,
  ThinkingLevel,
  XIAO_BAO_SAFETY_SETTINGS,
} from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { sanitizeFreeText, SERVER_PROMPT_VERSION, TUTOR_SYSTEM_PROMPT } from '../../_lib/prompts.js';
import {
  ACTIVE_EXAM_REFUSAL,
  buildRefusalTutorPayload,
  evaluateXiaoBaoInputGuard,
  normalizeTutorServerOutput,
  OFF_TOPIC_REFUSAL,
} from '../../_lib/xiaoBaoGuard.js';
import { getServerEnv } from '../../_lib/supabase.js';
import { ChatRequestSchema } from '../../_lib/validation.js';

const CHAT_TIMEOUT_MS = 20_000;

function flushSseHeaders(res: VercelResponse): void {
  const flushable = res as VercelResponse & { flushHeaders?: () => void };
  if (typeof flushable.flushHeaders === 'function') {
    flushable.flushHeaders();
  }
}

function sendTutorPayload(
  res: VercelResponse,
  stream: boolean,
  payload: Record<string, unknown>
): void {
  if (stream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    flushSseHeaders(res);
    res.write(`data: ${JSON.stringify({ type: 'start' })}\n\n`);
    const answer = String(payload.answer || '');
    const chunkSize = Math.max(24, Math.ceil(answer.length / 8));
    for (let i = 0; i < answer.length; i += chunkSize) {
      const delta = answer.slice(i, i + chunkSize);
      res.write(`data: ${JSON.stringify({ type: 'delta', delta })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({ type: 'done', output: payload })}\n\n`);
    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }
  sendJson(res, 200, payload);
}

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

  // Pre-call active exam anti-cheat guard & safety/off-topic blocklist (never calls Gemini)
  if (effectiveRole === 'siswa' && (await hasActiveStudentExamInSupabase(user.id))) {
    const refusal = buildRefusalTutorPayload(ACTIVE_EXAM_REFUSAL);
    refusal.topicTag = 'ujian_aktif';
    sendTutorPayload(res, data.stream, refusal);
    return;
  }

  const guard = evaluateXiaoBaoInputGuard(data.message, data.turns);
  if (!guard.allowed) {
    const refusal = buildRefusalTutorPayload(guard.refusalAnswer);
    sendTutorPayload(res, data.stream, refusal);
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
    flushSseHeaders(res);
    res.write(`data: ${JSON.stringify({ type: 'start' })}\n\n`);

    try {
      const out = await generateJsonWithRetry({
        ai,
        model: env.geminiModel,
        systemInstruction: TUTOR_SYSTEM_PROMPT,
        userPrompt,
        safetySettings: XIAO_BAO_SAFETY_SETTINGS,
        thinkingLevel: ThinkingLevel.LOW,
        timeoutMs: CHAT_TIMEOUT_MS,
        feature: 'tutor_chat',
      });
      const normalized = normalizeTutorServerOutput(out, citations);
      const answer = String(normalized.answer || '');
      const chunkSize = Math.max(24, Math.ceil(answer.length / 8));
      for (let i = 0; i < answer.length; i += chunkSize) {
        const delta = answer.slice(i, i + chunkSize);
        res.write(`data: ${JSON.stringify({ type: 'delta', delta })}\n\n`);
      }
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
      if (
        (err instanceof GeminiClassifiedError && err.code === 'safety_blocked') ||
        (err instanceof Error && err.message === 'AI_SAFETY_BLOCKED')
      ) {
        const refusal = buildRefusalTutorPayload(OFF_TOPIC_REFUSAL);
        const answer = String(refusal.answer || '');
        res.write(`data: ${JSON.stringify({ type: 'delta', delta: answer })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'done', output: refusal })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      const errOut = formatGeminiErrorResponse(err, {
        feature: 'tutor_chat',
        model: env.geminiModel,
      });
      res.write(
        `data: ${JSON.stringify({
          type: 'error',
          code: errOut.code,
          error: errOut.message,
          message: errOut.message,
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
      safetySettings: XIAO_BAO_SAFETY_SETTINGS,
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: CHAT_TIMEOUT_MS,
      feature: 'tutor_chat',
    });
    const normalized = normalizeTutorServerOutput(out, citations);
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
    sendJson(res, 200, normalized);
  } catch (err) {
    if (
      (err instanceof GeminiClassifiedError && err.code === 'safety_blocked') ||
      (err instanceof Error && err.message === 'AI_SAFETY_BLOCKED')
    ) {
      sendJson(res, 200, buildRefusalTutorPayload(OFF_TOPIC_REFUSAL));
      return;
    }
    const errOut = formatGeminiErrorResponse(err, {
      feature: 'tutor_chat',
      model: env.geminiModel,
    });
    sendJson(res, errOut.httpStatus, {
      code: errOut.code,
      message: errOut.message,
    });
  }
}
