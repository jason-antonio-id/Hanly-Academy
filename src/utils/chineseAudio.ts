import { getAccessToken } from '../lib/supabase/client';
import { isUseServerTtsEnabled } from '../services/ai/health';
import type { QuizQuestion } from '../types';
import { showToast } from './toast';

export type QuestionAudioPhase = 'exam' | 'review';

export function getSpeechTextForQuestion(
  question: Pick<
    QuizQuestion,
    | 'questionKind'
    | 'sentenceChinese'
    | 'stemHanzi'
    | 'fullSentenceSpeech'
    | 'ttsText'
    | 'arrangedWords'
  >,
  phase: QuestionAudioPhase
): string | null {
  const kind = question.questionKind || 'multiple_choice';

  if (phase === 'exam') {
    if (kind === 'arrange_words' || kind === 'pinyin_type') {
      return null;
    }
    if (kind === 'listening') {
      const rawListening = (
        question.ttsText ||
        question.sentenceChinese ||
        question.stemHanzi ||
        ''
      )
        .replace(/_{2,}/g, '，')
        .replace(/\s+/g, ' ')
        .trim();
      return rawListening || null;
    }
    const rawStem = (question.sentenceChinese || question.stemHanzi || '')
      .replace(/_{2,}/g, '，')
      .replace(/\s+/g, ' ')
      .trim();
    return rawStem || null;
  }

  if (kind === 'listening') {
    const rawListening = (
      question.ttsText ||
      question.fullSentenceSpeech ||
      question.sentenceChinese ||
      question.stemHanzi ||
      ''
    )
      .replace(/_{2,}/g, '，')
      .replace(/\s+/g, ' ')
      .trim();
    return rawListening || null;
  }

  const rawReview = (
    question.fullSentenceSpeech ||
    question.ttsText ||
    question.sentenceChinese ||
    question.stemHanzi ||
    (Array.isArray(question.arrangedWords) ? question.arrangedWords.join('') : '') ||
    ''
  )
    .replace(/_{2,}/g, '，')
    .replace(/\s+/g, ' ')
    .trim();
  return rawReview || null;
}

export function shouldShowSentencePinyinForQuestion(
  question: Pick<QuizQuestion, 'questionKind'>,
  phase: QuestionAudioPhase
): boolean {
  if (phase === 'review') return true;
  const kind = question.questionKind || 'multiple_choice';
  return kind !== 'pinyin_type' && kind !== 'arrange_words';
}

export function getDisplayTranslationForQuestion(
  question: Pick<QuizQuestion, 'questionKind' | 'translation' | 'sentencePinyin' | 'acceptedPinyin'>,
  phase: QuestionAudioPhase
): string | null {
  const raw = (question.translation || '').trim();
  if (!raw) return null;
  if (phase === 'review') return raw;

  const kind = question.questionKind || 'multiple_choice';
  // Saat ujian berlangsung, hanya soal Ketik Pinyin yang boleh menampilkan instruksi makna;
  // soal isian, susun kalimat, dan menyimak menyembunyikan terjemahan penuh agar tidak membocorkan jawaban.
  if (kind !== 'pinyin_type') {
    return null;
  }

  const forbiddenTokens = [
    question.sentencePinyin || '',
    ...(question.acceptedPinyin || []),
  ]
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 2);

  const lowerRaw = raw.toLowerCase();
  if (forbiddenTokens.some((tok) => lowerRaw.includes(tok))) {
    return null;
  }
  return raw;
}

export interface SpeakChineseOptions {
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
  preferServerTts?: boolean;
  silent?: boolean;
}

const CLIENT_AUDIO_CACHE_MAX = 64;
const AUDIO_GAIN_STORAGE_KEY = 'hanly.audio_gain.v1';
const DEFAULT_AUDIO_GAIN = 2.0;

const clientTtsUrlCache = new Map<string, string>();
const inFlightTtsRequests = new Map<string, Promise<string | null>>();
const voiceChangeListeners = new Set<() => void>();
const gainListeners = new Set<(gain: number) => void>();

let cachedVoices: SpeechSynthesisVoice[] = [];
let activeHtmlAudio: HTMLAudioElement | null = null;
let activePlaySession = 0;
let activeWatchdogTimer: number | null = null;
let activeKeepaliveTimer: number | null = null;
let lastAudioBackend: 'speech' | 'htmlaudio' | null = null;

// Web Audio API amplification nodes tracked per HTMLAudioElement so re-plays reuse the same source node cleanly
let sharedAudioContext: AudioContext | null = null;
const elementAudioNodes = new WeakMap<
  HTMLAudioElement,
  { ctx: AudioContext; gain: GainNode; compressor: DynamicsCompressorNode }
>();
const activeGainNodes = new Set<GainNode>();

function loadPersistedGain(): number {
  if (typeof window === 'undefined') return DEFAULT_AUDIO_GAIN;
  try {
    const raw = window.localStorage.getItem(AUDIO_GAIN_STORAGE_KEY);
    if (raw === null) return DEFAULT_AUDIO_GAIN;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_AUDIO_GAIN;
    return Math.max(0, Math.min(3, parsed));
  } catch {
    return DEFAULT_AUDIO_GAIN;
  }
}

let currentAudioGain = loadPersistedGain();

export function getAudioGain(): number {
  return currentAudioGain;
}

export function setAudioGain(nextGain: number): number {
  const clamped = Math.max(0, Math.min(3, Math.round(nextGain * 100) / 100));
  currentAudioGain = clamped;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AUDIO_GAIN_STORAGE_KEY, String(clamped));
    } catch {}
  }
  activeGainNodes.forEach((node) => {
    try {
      node.gain.value = clamped;
    } catch {}
  });
  gainListeners.forEach((listener) => listener(clamped));
  return clamped;
}

export function subscribeAudioGain(listener: (gain: number) => void): () => void {
  gainListeners.add(listener);
  return () => {
    gainListeners.delete(listener);
  };
}

export function getLastAudioBackend(): 'speech' | 'htmlaudio' | null {
  return lastAudioBackend;
}

function refreshVoicesCache(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const list = window.speechSynthesis.getVoices();
    if (Array.isArray(list) && list.length > 0) {
      cachedVoices = list;
    }
    return cachedVoices.length > 0 ? cachedVoices : list || [];
  } catch {
    return cachedVoices;
  }
}

// Pre-warm speech synthesis voice list immediately on module load
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoicesCache();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      refreshVoicesCache();
      voiceChangeListeners.forEach((cb) => cb());
    });
  } catch {}
}

export function subscribeVoicesChanged(listener: () => void): () => void {
  voiceChangeListeners.add(listener);
  return () => {
    voiceChangeListeners.delete(listener);
  };
}

function clearTimers(): void {
  if (typeof window === 'undefined') return;
  if (activeWatchdogTimer !== null) {
    window.clearTimeout(activeWatchdogTimer);
    activeWatchdogTimer = null;
  }
  if (activeKeepaliveTimer !== null) {
    window.clearInterval(activeKeepaliveTimer);
    activeKeepaliveTimer = null;
  }
}

export function stopChineseAudio(): void {
  activePlaySession += 1;
  clearTimers();

  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {}
    activeHtmlAudio = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

function scoreMandarinVoice(voice: SpeechSynthesisVoice): number {
  const lang = (voice.lang || '').toLowerCase();
  const name = (voice.name || '').toLowerCase();
  if (/cantonese|yue|hong kong|zh[-_]hk/.test(lang) || /cantonese|sin[-_ ]?ji/i.test(name)) {
    return -1;
  }
  const isZhCn = /^zh([-_]cn|[-_]hans)?$/.test(lang);
  const isZhTw = /^zh[-_]tw$/.test(lang);
  const isZhAny = /^zh([-_]|$)/.test(lang) || /chinese|mandarin|putonghua|普通话|中文/.test(name);
  if (!isZhAny) return -1;

  let score = isZhCn ? 100 : isZhTw ? 60 : 40;
  if (/natural|neural|online|google\s*普通话/i.test(name)) {
    score += 40;
  }
  if (/xiaoxiao|yunxi|yunjian|tingting|meijia/i.test(name)) {
    score += 20;
  }
  if (/compact|espeak/i.test(name)) {
    score -= 25;
  }
  return score;
}

export function findBestChineseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const voice of voices) {
    const score = scoreMandarinVoice(voice);
    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }
  return bestScore >= 0 ? best : null;
}

export function hasMandarinVoiceAvailable(): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const voices = refreshVoicesCache();
  // If browser hasn't populated voices yet (returns empty), do not falsely alarm user as 0-voice setup failed yet
  if (voices.length === 0) return true;
  return findBestChineseVoice(voices) !== null;
}

export function getKnownVoiceCount(): number {
  return refreshVoicesCache().length;
}

export function chunkMandarinText(cleanText: string, maxLen = 75): string[] {
  const normalized = cleanText.replace(/____+/g, '，').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const rawParts = normalized
    .split(/(?<=[。！？!?；;\n])/u)
    .map((part) => part.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const part of rawParts) {
    if (part.length <= maxLen) {
      chunks.push(part);
      continue;
    }
    const subParts = part
      .split(/(?<=[，,、])/u)
      .map((s) => s.trim())
      .filter(Boolean);
    let buffer = '';
    for (const sub of subParts) {
      if ((buffer + sub).length <= maxLen) {
        buffer += sub;
      } else {
        if (buffer) chunks.push(buffer);
        if (sub.length <= maxLen) {
          buffer = sub;
        } else {
          for (let i = 0; i < sub.length; i += maxLen) {
            chunks.push(sub.slice(i, i + maxLen));
          }
          buffer = '';
        }
      }
    }
    if (buffer) chunks.push(buffer);
  }
  return chunks.length > 0 ? chunks : [normalized];
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

export function connectElementToBoostedAudio(audio: HTMLAudioElement): void {
  try {
    const existing = elementAudioNodes.get(audio);
    if (existing) {
      existing.gain.gain.value = currentAudioGain;
      if (existing.ctx.state === 'suspended') {
        void existing.ctx.resume().catch(() => {});
      }
      return;
    }

    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    const source = ctx.createMediaElementSource(audio);
    const gain = ctx.createGain();
    gain.gain.value = currentAudioGain;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.2;

    source.connect(gain);
    gain.connect(compressor);
    compressor.connect(ctx.destination);

    elementAudioNodes.set(audio, { ctx, gain, compressor });
    activeGainNodes.add(gain);

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Clean fallback to native HTMLAudioElement output without crashing
  }
}

function decodeBase64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

export function getCachedChineseTtsBlobUrl(text: string): string | null {
  const clean = text.replace(/____+/g, '，').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return clientTtsUrlCache.get(clean) || null;
}

export async function fetchChineseTtsBlobUrl(text: string): Promise<string | null> {
  if (!isUseServerTtsEnabled()) return null;
  const clean = text.replace(/____+/g, '，').replace(/\s+/g, ' ').trim();
  if (!clean || typeof fetch === 'undefined') return null;

  const cached = clientTtsUrlCache.get(clean);
  if (cached) return cached;

  const existingFlight = inFlightTtsRequests.get(clean);
  if (existingFlight) return existingFlight;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const requestPromise = (async (): Promise<string | null> => {
    try {
      const token = await getAccessToken();
      if (!token) return null;

      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: clean }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64) return null;

      const blob = decodeBase64ToBlob(data.audioBase64, data.mimeType || 'audio/wav');
      const url = URL.createObjectURL(blob);

      if (clientTtsUrlCache.size >= CLIENT_AUDIO_CACHE_MAX) {
        const oldestKey = clientTtsUrlCache.keys().next().value;
        if (oldestKey) {
          const oldestUrl = clientTtsUrlCache.get(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          clientTtsUrlCache.delete(oldestKey);
        }
      }
      clientTtsUrlCache.set(clean, url);
      return url;
    } catch {
      return null;
    } finally {
      inFlightTtsRequests.delete(clean);
    }
  })();

  inFlightTtsRequests.set(clean, requestPromise);
  return requestPromise;
}

async function playViaServerTts(
  cleanText: string,
  rate: number,
  sessionId: number,
  opts: SpeakChineseOptions
): Promise<boolean> {
  if (!isUseServerTtsEnabled()) return false;
  const url = await fetchChineseTtsBlobUrl(cleanText);
  if (sessionId !== activePlaySession) return true;
  if (!url) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const audio = new Audio(url);
      audio.playbackRate = Math.max(0.75, Math.min(1.25, rate));
      connectElementToBoostedAudio(audio);
      activeHtmlAudio = audio;
      lastAudioBackend = 'htmlaudio';
      let started = false;

      audio.onplay = () => {
        if (sessionId !== activePlaySession) return;
        started = true;
        opts.onStart?.();
      };
      audio.onended = () => {
        if (activeHtmlAudio === audio) activeHtmlAudio = null;
        if (sessionId === activePlaySession) opts.onEnd?.();
        resolve(true);
      };
      audio.onerror = () => {
        if (activeHtmlAudio === audio) activeHtmlAudio = null;
        resolve(started);
      };

      void audio.play().catch(() => {
        if (activeHtmlAudio === audio) activeHtmlAudio = null;
        resolve(false);
      });
    } catch {
      resolve(false);
    }
  });
}

function speakSynchronouslyWithWebSpeech(
  cleanText: string,
  synthRate: number,
  sessionId: number,
  opts: SpeakChineseOptions
): Promise<boolean> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve(false);
  }

  const synth = window.speechSynthesis;
  const voices = refreshVoicesCache();
  const zhVoice = findBestChineseVoice(voices);
  const chunks = chunkMandarinText(cleanText);
  if (chunks.length === 0) return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    let resolved = false;
    let didStartAny = false;
    let chunkIndex = 0;

    const finishSuccess = () => {
      clearTimers();
      if (resolved) return;
      resolved = true;
      if (sessionId === activePlaySession) {
        opts.onEnd?.();
      }
      resolve(true);
    };

    const finishFail = () => {
      clearTimers();
      if (resolved) return;
      resolved = true;
      resolve(false);
    };

    // Chrome/Desktop keepalive: periodically pause/resume long utterances so synthesis never stalls at ~15s
    activeKeepaliveTimer = window.setInterval(() => {
      if (sessionId !== activePlaySession) {
        clearTimers();
        return;
      }
      try {
        if (synth.speaking && !synth.paused) {
          synth.pause();
          synth.resume();
        }
      } catch {}
    }, 10000);

    const speakChunk = (idx: number) => {
      if (sessionId !== activePlaySession) {
        finishFail();
        return;
      }
      if (idx >= chunks.length) {
        finishSuccess();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      if (zhVoice) {
        utterance.voice = zhVoice;
        utterance.lang = zhVoice.lang || 'zh-CN';
      } else {
        utterance.lang = 'zh-CN';
      }
      utterance.volume = 1.0;
      utterance.rate = synthRate;
      utterance.pitch = 1.0;

      let chunkStarted = false;

      utterance.onstart = () => {
        if (sessionId !== activePlaySession) return;
        chunkStarted = true;
        if (activeWatchdogTimer !== null) {
          window.clearTimeout(activeWatchdogTimer);
          activeWatchdogTimer = null;
        }
        if (!didStartAny) {
          didStartAny = true;
          lastAudioBackend = 'speech';
          opts.onStart?.();
        }
      };

      utterance.onend = () => {
        if (sessionId !== activePlaySession) {
          finishFail();
          return;
        }
        chunkIndex += 1;
        speakChunk(chunkIndex);
      };

      utterance.onerror = () => {
        if (didStartAny && chunkIndex < chunks.length - 1) {
          chunkIndex += 1;
          speakChunk(chunkIndex);
        } else {
          finishFail();
        }
      };

      try {
        if (synth.paused) synth.resume();
        synth.speak(utterance);

        if (idx === 0) {
          activeWatchdogTimer = window.setTimeout(() => {
            if (!chunkStarted && !resolved && sessionId === activePlaySession) {
              try {
                synth.cancel();
              } catch {}
              finishFail();
            }
          }, 900);
        }
      } catch {
        finishFail();
      }
    };

    // CRITICAL: Must invoke synth.speak() synchronously within the user click call stack
    speakChunk(0);
  });
}

export async function speakChineseText(
  text: string,
  opts: SpeakChineseOptions = {}
): Promise<boolean> {
  const cleanText = text.replace(/____+/g, '，').replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    opts.onError?.('Teks audio kosong.');
    opts.onEnd?.();
    return false;
  }

  stopChineseAudio();
  const sessionId = activePlaySession;
  const wavRate = Math.max(0.75, Math.min(1.25, opts.rate ? Math.max(0.9, opts.rate) : 1.0));
  const synthRate = Math.max(0.8, Math.min(1.25, opts.rate ?? 0.92));

  // Primary: built-in Web Speech API (invoked synchronously inside click gesture)
  const webSpeechPromise = speakSynchronouslyWithWebSpeech(cleanText, synthRate, sessionId, opts);
  const webSpeechOk = await webSpeechPromise;
  if (webSpeechOk || sessionId !== activePlaySession) {
    return webSpeechOk;
  }

  // Optional fallback ONLY when explicitly enabled via VITE_USE_SERVER_TTS=true and non-demo
  if (opts.preferServerTts !== false && isUseServerTtsEnabled()) {
    const serverOk = await playViaServerTts(cleanText, wavRate, sessionId, opts);
    if (serverOk || sessionId !== activePlaySession) return serverOk;
  }

  const msg = 'Audio Mandarin tidak tersedia di browser ini. Pastikan suara Chinese (zh-CN) aktif di pengaturan perangkat.';
  opts.onError?.(msg);
  opts.onEnd?.();
  if (!opts.silent) {
    showToast(msg);
  }
  return false;
}

export function pickSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {}
  }
  return '';
}
