import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../../_lib/auth.js';
import {
  createGeminiClient,
  formatGeminiErrorResponse,
  getIndonesianGeminiErrorMessage,
} from '../../_lib/gemini.js';
import { methodNotAllowed, sendJson } from '../../_lib/http.js';
import { getServerEnv } from '../../_lib/supabase.js';

const PING_TIMEOUT_MS = 15_000;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    methodNotAllowed(res, ['GET', 'POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;
  if (user.role !== 'guru') {
    sendJson(res, 403, {
      code: 'unapproved_mode',
      message: 'Uji koneksi AI hanya tersedia untuk pengajar.',
    });
    return;
  }

  const env = getServerEnv();
  if (!env.aiEnabled) {
    sendJson(res, 200, {
      ok: false,
      model: env.geminiModel,
      code: 'unapproved_mode',
      message: 'Layanan AI dinonaktifkan sementara oleh pengelola sistem.',
      latencyMs: 0,
    });
    return;
  }

  if (!env.geminiApiKey) {
    sendJson(res, 200, {
      ok: false,
      model: env.geminiModel,
      code: 'api_key_invalid',
      message: getIndonesianGeminiErrorMessage('api_key_invalid'),
      latencyMs: 0,
    });
    return;
  }

  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ai = createGeminiClient(env.geminiApiKey);
    const work = ai.models.generateContent({
      model: env.geminiModel,
      contents: [{ role: 'user', parts: [{ text: 'Balas JSON {"ok":true}' }] }],
      config: {
        responseMimeType: 'application/json',
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('AI_TIMEOUT')), PING_TIMEOUT_MS);
    });
    await Promise.race([work, timeoutPromise]);
    sendJson(res, 200, {
      ok: true,
      model: env.geminiModel,
      code: 'ok',
      message: 'Koneksi Gemini AI berhasil.',
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    const errOut = formatGeminiErrorResponse(err, {
      feature: 'ai_ping',
      model: env.geminiModel,
    });
    sendJson(res, 200, {
      ok: false,
      model: env.geminiModel,
      code: errOut.code,
      message: errOut.message,
      latencyMs: Date.now() - startedAt,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
