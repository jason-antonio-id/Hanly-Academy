import { GoogleGenAI } from '@google/genai';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { requireAuthUser } from '../../_lib/auth.js';
import { checkAiKillSwitch, enforcePrivacyPayload, formatGeminiErrorResponse } from '../../_lib/gemini.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../../_lib/http.js';
import { consumeRateLimit } from '../../_lib/rateLimit.js';
import { getServerEnv } from '../../_lib/supabase.js';

const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const TTS_TIMEOUT_MS = 18_000;
const MAX_CACHE_ENTRIES = 80;

const TtsRequestSchema = z.object({
  text: z.string().trim().min(1, 'Teks Mandarin wajib diisi.').max(600, 'Teks terlalu panjang untuk audio.'),
  voiceName: z.enum(['Kore', 'Aoede', 'Puck', 'Charon']).optional(),
});

const serverTtsCache = new Map<string, { mimeType: string; audioBase64: string }>();

let sharedTtsClient: GoogleGenAI | null = null;
let sharedTtsApiKey = '';

function getTtsClient(apiKey: string): GoogleGenAI {
  if (!sharedTtsClient || sharedTtsApiKey !== apiKey) {
    sharedTtsApiKey = apiKey;
    sharedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedTtsClient;
}

function wrapPcmToWavBase64(pcmBase64: string, sampleRate = 24000, channels = 1, bitsPerSample = 16): string {
  const pcmBuf = Buffer.from(pcmBase64, 'base64');
  if (pcmBuf.length >= 12 && pcmBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return pcmBase64;
  }
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]).toString('base64');
}

function setCachedTts(key: string, value: { mimeType: string; audioBase64: string }): void {
  if (serverTtsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = serverTtsCache.keys().next().value;
    if (oldestKey) serverTtsCache.delete(oldestKey);
  }
  serverTtsCache.set(key, value);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;

  const env = getServerEnv();
  if (!checkAiKillSwitch(res, env.aiEnabled)) return;

  const body = getJsonBody(req);
  if (!enforcePrivacyPayload(body, res)) return;

  const parsed = TtsRequestSchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: parsed.error.issues[0]?.message || 'Permintaan audio Mandarin tidak valid.',
    });
    return;
  }

  const cleanText = parsed.data.text.replace(/____+/g, '，').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    sendJson(res, 400, {
      code: 'invalid_input',
      message: 'Teks Mandarin tidak boleh kosong.',
    });
    return;
  }

  const voiceName = parsed.data.voiceName || 'Kore';
  const cacheKey = `v2:${voiceName}:${cleanText}`;
  const cached = serverTtsCache.get(cacheKey);
  if (cached) {
    sendJson(res, 200, cached);
    return;
  }

  const burst = await consumeRateLimit(`ai:tts:${user.id}`, 60, 45);
  if (!burst.allowed) {
    sendJson(res, 429, {
      code: 'rate_limited',
      message: 'Terlalu banyak permintaan audio. Tunggu sebentar lalu coba lagi.',
      retryAfterSec: 15,
    });
    return;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ttsAi = getTtsClient(env.geminiApiKey);

    const work = ttsAi.models.generateContent({
      model: TTS_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleanText,
              speechMetadata: {
                style: 'Clear, natural standard Putonghua Mandarin Chinese pronunciation at an articulate teaching pace',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('TTS_TIMEOUT')), TTS_TIMEOUT_MS);
    });

    const response = await Promise.race([work, timeoutPromise]);
    const inlineAudio = response.candidates?.[0]?.content?.parts?.find(
      (part) => part.inlineData?.data
    )?.inlineData;

    if (!inlineAudio?.data) {
      const errOut = formatGeminiErrorResponse(
        new Error('BAD_MODEL_OUTPUT: Layanan suara tidak mengembalikan data audio'),
        { feature: 'tts', model: TTS_MODEL }
      );
      sendJson(res, errOut.httpStatus, {
        code: errOut.code,
        message: errOut.message,
      });
      return;
    }

    const rawMime = (inlineAudio.mimeType || 'audio/wav').toLowerCase();
    const rateMatch = rawMime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
    const isRawPcm = rawMime.includes('l16') || rawMime.includes('pcm');
    const finalPayload = isRawPcm
      ? {
          mimeType: 'audio/wav',
          audioBase64: wrapPcmToWavBase64(inlineAudio.data, sampleRate),
        }
      : {
          mimeType: rawMime.startsWith('audio/') ? rawMime.split(';')[0] : 'audio/wav',
          audioBase64: inlineAudio.data,
        };

    setCachedTts(cacheKey, finalPayload);
    sendJson(res, 200, finalPayload);
  } catch (err) {
    const errOut = formatGeminiErrorResponse(err, {
      feature: 'tts',
      model: TTS_MODEL,
    });
    sendJson(res, errOut.httpStatus, {
      code: errOut.code,
      message: errOut.message,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
