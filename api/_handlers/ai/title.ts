import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../../_lib/auth.js';
import { checkAiKillSwitch, createGeminiClient, formatGeminiErrorResponse, ThinkingLevel } from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { TITLE_SYSTEM_PROMPT } from '../../_lib/prompts.js';
import { evaluateXiaoBaoText, OFF_TOPIC_SESSION_TITLE } from '../../_lib/xiaoBaoGuard.js';
import { getServerEnv } from '../../_lib/supabase.js';
import { ChatTitleRequestSchema } from '../../_lib/validation.js';

const TITLE_TIMEOUT_MS = 20_000;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;
  if (!checkAiKillSwitch(res)) return;

  const parsed = ChatTitleRequestSchema.safeParse(getJsonBody(req));
  if (!parsed.success) {
    sendJson(res, 400, { code: 'invalid_input', message: 'Pesan awal tidak valid.' });
    return;
  }

  const guard = evaluateXiaoBaoText(parsed.data.firstMessage);
  if (!guard.allowed) {
    sendJson(res, 200, { title: OFF_TOPIC_SESSION_TITLE });
    return;
  }

  const env = getServerEnv();
  const fallback = parsed.data.firstMessage
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(' ');

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ai = createGeminiClient(env.geminiApiKey);
    const work = ai.models.generateContent({
      model: env.geminiModelLite,
      contents: [{ role: 'user', parts: [{ text: parsed.data.firstMessage }] }],
      config: {
        systemInstruction: TITLE_SYSTEM_PROMPT,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('AI_TIMEOUT')), TITLE_TIMEOUT_MS);
    });
    const response = await Promise.race([work, timeoutPromise]);
    const clean = (response.text || '').replace(/["'*#]/g, '').trim();
    sendJson(res, 200, { title: clean ? clean.split(/\s+/).slice(0, 6).join(' ') : fallback });
  } catch (err) {
    const errOut = formatGeminiErrorResponse(err, {
      feature: 'chat_title',
      model: env.geminiModelLite,
    });
    sendJson(res, errOut.httpStatus, {
      code: errOut.code,
      message: errOut.message,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
