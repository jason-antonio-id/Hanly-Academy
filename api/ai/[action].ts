import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson } from '../_lib/http.js';
import chatHandler from '../_handlers/ai/chat.js';
import lessonHandler from '../_handlers/ai/lesson.js';
import questionsHandler from '../_handlers/ai/questions.js';
import reviewHandler from '../_handlers/ai/review.js';
import speechHandler from '../_handlers/ai/speech.js';
import titleHandler from '../_handlers/ai/title.js';
import ttsHandler from '../_handlers/ai/tts.js';
import visionHandler from '../_handlers/ai/vision.js';
import pingHandler from '../_handlers/ai/ping.js';

type AiHandler = (req: VercelRequest, res: VercelResponse) => Promise<void>;

const AI_ACTION_HANDLERS: Record<string, AiHandler> = {
  chat: chatHandler,
  lesson: lessonHandler,
  questions: questionsHandler,
  review: reviewHandler,
  speech: speechHandler,
  title: titleHandler,
  tts: ttsHandler,
  vision: visionHandler,
  ping: pingHandler,
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const rawAction = req.query?.action;
  const action = Array.isArray(rawAction) ? rawAction[0] : rawAction;
  const normalized = typeof action === 'string' ? action.trim().toLowerCase() : '';

  const target = Object.prototype.hasOwnProperty.call(AI_ACTION_HANDLERS, normalized)
    ? AI_ACTION_HANDLERS[normalized]
    : undefined;

  if (!target) {
    sendJson(res, 404, {
      code: 'not_found',
      message: `Endpoint AI "/api/ai/${normalized || ''}" tidak ditemukan.`,
    });
    return;
  }

  await target(req, res);
}
