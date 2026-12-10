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
  generateJsonWithRetry,
  logAiRunMetadata,
  ThinkingLevel,
  Type,
  XIAO_BAO_SAFETY_SETTINGS,
  type Schema,
} from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { SERVER_PROMPT_VERSION, VISION_SYSTEM_PROMPT } from '../../_lib/prompts.js';
import { getServerEnv } from '../../_lib/supabase.js';
import { VisionRequestSchema } from '../../_lib/validation.js';

const VISION_TIMEOUT_MS = 20_000;

export const VISION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    refused: { type: Type.BOOLEAN },
    refusalReason: { type: Type.STRING },
    objectId: { type: Type.STRING },
    hanzi: { type: Type.STRING },
    pinyin: { type: Type.STRING },
    meaningId: { type: Type.STRING },
    partOfSpeech: { type: Type.STRING },
    measureWord: { type: Type.STRING },
    exampleSentence: {
      type: Type.OBJECT,
      properties: {
        hanzi: { type: Type.STRING },
        pinyin: { type: Type.STRING },
        meaningId: { type: Type.STRING },
      },
    },
    confidence: { type: Type.NUMBER },
    categoryTag: { type: Type.STRING },
  },
  required: ['refused', 'hanzi', 'pinyin', 'meaningId', 'confidence'],
};

function isVisionRefused(out: unknown): boolean {
  return Boolean(out && typeof out === 'object' && (out as Record<string, unknown>).refused === true);
}

function hasVisionVocab(out: unknown): boolean {
  if (!out || typeof out !== 'object') return false;
  const obj = out as Record<string, unknown>;
  const firstWord =
    Array.isArray(obj.words) && obj.words.length > 0 && obj.words[0] && typeof obj.words[0] === 'object'
      ? (obj.words[0] as Record<string, unknown>)
      : null;
  const hanzi = String(
    obj.hanzi || obj.hanzi_text || obj.word || firstWord?.hanzi || firstWord?.hanzi_text || firstWord?.word || ''
  ).trim();
  const pinyin = String(obj.pinyin || firstWord?.pinyin || '').trim();
  return Boolean(hanzi && pinyin);
}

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
  const cleanHint = data.hintLabel?.trim() || '';
  if (!data.imageBase64 && !cleanHint) {
    sendJson(res, 400, { code: 'invalid_input', message: 'Lampirkan foto atau nama benda terlebih dahulu.' });
    return;
  }

  if (!(await checkStudentClassAccessAndConsent(user, data.classId, res))) return;
  if (!(await enforceAiQuotasAndRateLimits(user, data.classId, 'foto_kata', res))) return;

  const startedAt = Date.now();
  const userPrompt = cleanHint
    ? `Lihat foto ini. Sebutkan satu benda utama yang paling jelas dan beri kosakata Mandarin Sederhananya (level ${data.hskLevel}). Petunjuk dari siswa: ${cleanHint}.`
    : `Lihat foto ini. Sebutkan satu benda utama yang paling jelas dan beri kosakata Mandarin Sederhananya (level ${data.hskLevel}).`;

  try {
    const ai = createGeminiClient(env.geminiApiKey);
    const inlineImage = data.imageBase64
      ? { mimeType: data.mimeType || 'image/jpeg', data: data.imageBase64 }
      : undefined;

    let out = await generateJsonWithRetry({
      ai,
      model: env.geminiModel,
      systemInstruction: VISION_SYSTEM_PROMPT,
      userPrompt,
      inlineImage,
      safetySettings: XIAO_BAO_SAFETY_SETTINGS,
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: VISION_RESPONSE_SCHEMA,
      timeoutMs: VISION_TIMEOUT_MS,
      feature: 'vision_analyze',
    });

    if (!cleanHint && data.imageBase64 && !isVisionRefused(out) && !hasVisionVocab(out)) {
      const remainingMs = Math.max(5_000, VISION_TIMEOUT_MS - (Date.now() - startedAt));
      out = await generateJsonWithRetry({
        ai,
        model: env.geminiModel,
        systemInstruction: VISION_SYSTEM_PROMPT,
        userPrompt: `${userPrompt} Pilih satu benda terbaik walau kurang yakin dan beri confidence rendah.`,
        inlineImage,
        safetySettings: XIAO_BAO_SAFETY_SETTINGS,
        thinkingLevel: ThinkingLevel.LOW,
        responseSchema: VISION_RESPONSE_SCHEMA,
        timeoutMs: remainingMs,
        feature: 'vision_analyze',
      });
    }

    if (!isVisionRefused(out) && !hasVisionVocab(out)) {
      console.error(
        '[vision] Keluaran model tetap tanpa hanzi/pinyin (300 char):',
        JSON.stringify(out ?? '').slice(0, 300)
      );
    }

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
    const errOut = formatGeminiErrorResponse(err, {
      feature: 'vision_analyze',
      model: env.geminiModel,
    });
    const isSafetyBlocked = errOut.code === 'safety_blocked';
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
      errorCode: errOut.code,
      durationMs: Date.now() - startedAt,
    });
    sendJson(res, errOut.httpStatus, {
      code: errOut.code,
      message: isSafetyBlocked
        ? 'Foto tidak dapat diproses oleh filter keamanan AI. Coba foto benda lain.'
        : errOut.message,
    });
  }
}
