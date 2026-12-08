import type { AiFeatureKind, AiRunEntity, LessonPlanSnapshot } from '../../store/types';
import { getDbSnapshot, persistDb } from '../../store/persistence';
import { nowDateTimeStr, todayStr } from '../../lib/date';
import { createUniqueId } from '../../lib/id';
import {
  buildAiCacheKey,
  deterministicHash,
  getCachedAiResult,
  saveCachedAiResult,
} from './cache';
import { assertNoStudentPrivacyLeak, PROMPT_VERSION } from './prompts';
import {
  AiCallMeta,
  AiCallResult,
  AiGateway,
  AiGatewayError,
  AiLessonInput,
  AiMode,
  AiQuestionBatchOutput,
  AiQuestionInput,
  AiRefineLessonSectionInput,
  AiReviewInput,
  AiReviewOutput,
} from './types';
import {
  attachReviewMetadataToQuestions,
  normalizeQuestionStem,
  parseAndValidateLessonPlan,
  parseAndValidateQuestionsBatch,
  parseAndValidateReviewOutput,
} from './validators';
import { createWave2GatewayMethods } from './gatewayWave2';
import { getAccessToken } from '../../lib/supabase/client';
import {
  DEFAULT_AI_MODEL,
  getCachedServerHealth,
  getConfiguredAiModeRaw,
  isAiDemoMode,
  isProdDirectGuardBlocked,
  probeAiServerHealth,
  resolveAiMode,
  type ServerHealthProbeResult,
} from './health';
import {
  runSimulatedLessonPlan,
  runSimulatedLessonRefinement,
  runSimulatedQuestionsBatch,
} from './gatewaySimulation';

export {
  DEFAULT_AI_MODEL,
  getCachedServerHealth,
  getConfiguredAiModeRaw,
  isAiDemoMode,
  isProdDirectGuardBlocked,
  probeAiServerHealth,
  resolveAiMode,
  type ServerHealthProbeResult,
};

const REQUEST_TIMEOUT_MS = 25_000;

export function isDirectModeBannerVisible(): boolean {
  return false;
}

export function isMockModeNoticeVisible(): boolean {
  return isAiDemoMode();
}

async function getBearerToken(): Promise<string> {
  return (await getAccessToken()) || '';
}

function checkTeacherDailyQuota(teacherId: string): void {
  const db = getDbSnapshot();
  const enabled = db.aiSettings?.enabled ?? true;
  if (!enabled) {
    throw new AiGatewayError(
      'invalid_input',
      'Asisten AI sedang dinonaktifkan pada Pengaturan Portal Guru.',
      { recoverable: false }
    );
  }
  const quota = db.aiSettings?.dailyQuota ?? 30;
  const today = todayStr();
  const todayCount = (db.aiRuns || []).filter(
    (r) =>
      r.teacherId === teacherId &&
      r.createdAt.startsWith(today) &&
      r.status === 'success' &&
      r.feature !== 'question_review' &&
      !r.id.startsWith('sim-run-')
  ).length;
  if (todayCount >= quota) {
    throw new AiGatewayError(
      'quota_exceeded',
      `Kuota harian Asisten AI (${quota} permintaan/hari) telah tercapai. Gunakan mode bank manual atau lanjutkan besok.`,
      { recoverable: false }
    );
  }
}

export function getTodayAiUsageCount(teacherId = ''): number {
  const db = getDbSnapshot();
  const today = todayStr();
  return (db.aiRuns || []).filter(
    (r) =>
      (!teacherId || r.teacherId === teacherId) &&
      r.createdAt.startsWith(today) &&
      r.status === 'success' &&
      r.feature !== 'question_review' &&
      !r.id.startsWith('sim-run-')
  ).length;
}

function recordAiRun(run: AiRunEntity): void {
  const db = getDbSnapshot();
  const existing = db.aiRuns || [];
  const nextRuns = [run, ...existing].slice(0, 120);
  persistDb({ ...db, aiRuns: nextRuns });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new AiGatewayError('timeout', 'Permintaan AI dibatalkan oleh pengguna.', { recoverable: false });
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new AiGatewayError('timeout', 'Permintaan AI dibatalkan.', { recoverable: false });
    }
    if (err instanceof Error && (err.name === 'AbortError' || err.message === 'timeout')) {
      throw new AiGatewayError('timeout', 'Waktu tunggu AI habis (25 detik).', { recoverable: true });
    }
    throw new AiGatewayError('offline', 'Tidak dapat terhubung ke server AI.', { recoverable: true });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => resolve(), ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          reject(new AiGatewayError('timeout', 'Permintaan AI dibatalkan.', { recoverable: false }));
        },
        { once: true }
      );
    }
  });
}

async function invokeTransportWithRetries<T>(
  runner: () => Promise<T>,
  validateFn: (raw: unknown) => T,
  signal?: AbortSignal
): Promise<T> {
  const backoffs = [400, 900];
  let jsonRetried = false;
  let attempt = 0;

  while (true) {
    try {
      const raw = await runner();
      return validateFn(raw);
    } catch (err) {
      if (err instanceof AiGatewayError) {
        if (!err.recoverable && err.code !== 'model_error') {
          throw err;
        }
        if (err.code === 'model_error' && !jsonRetried) {
          jsonRetried = true;
          continue;
        }
        if (err.recoverable && attempt < backoffs.length && err.code !== 'rate_limited') {
          await sleep(backoffs[attempt], signal);
          attempt++;
          continue;
        }
        throw err;
      }
      throw new AiGatewayError('model_error', err instanceof Error ? err.message : 'Kesalahan layanan AI.');
    }
  }
}

async function postToProxyWithRole(
  path: string,
  payload: unknown,
  _auth: { role: 'guru' | 'siswa'; userId: string; classId?: string },
  signal?: AbortSignal
): Promise<unknown> {
  assertNoStudentPrivacyLeak(payload);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new AiGatewayError('offline', 'Perangkat sedang offline.', { recoverable: true });
  }
  const token = await getBearerToken();
  const res = await fetchWithTimeout(
    path,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    },
    REQUEST_TIMEOUT_MS,
    signal
  );
  const contentType = res.headers?.get?.('content-type') || '';
  if (!res.ok) {
    let bodyErr: { code?: string; message?: string; error?: string; retryAfterSec?: number } = {};
    try {
      const rawText = await res.text();
      if (rawText && !rawText.trimStart().startsWith('<')) {
        bodyErr = JSON.parse(rawText) as typeof bodyErr;
      }
    } catch {}
    const code = (bodyErr.code || (res.status === 429 ? 'rate_limited' : 'model_error')) as AiGatewayError['code'];
    throw new AiGatewayError(
      code,
      bodyErr.message || bodyErr.error || `Server AI mengembalikan status ${res.status}.`,
      {
        retryAfterSec: bodyErr.retryAfterSec,
        recoverable: code === 'timeout' || code === 'model_error' || res.status >= 500,
      }
    );
  }
  const rawBody = await res.text();
  const trimmed = rawBody.trimStart();
  if (contentType.includes('text/html') || trimmed.startsWith('<!') || trimmed.startsWith('<html')) {
    throw new AiGatewayError(
      'model_error',
      'Layanan Gemini API belum terhubung (server mengembalikan HTML, bukan JSON).',
      { recoverable: true }
    );
  }
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new AiGatewayError('model_error', 'Respons dari server AI tidak berbentuk JSON yang valid.');
  }
}

const postToProxy = (path: string, payload: unknown, teacherId: string, signal?: AbortSignal) =>
  postToProxyWithRole(path, payload, { role: 'guru', userId: teacherId }, signal);

export function createAiGateway(forcedMode?: AiMode): AiGateway {
  const getMode = (): AiMode => forcedMode || resolveAiMode();

  const executeTracked = async <T>(
    feature: AiFeatureKind,
    normalizedCacheInput: unknown,
    inputSummary: string,
    teacherId: string,
    signal: AbortSignal | undefined,
    work: (runId: string, mode: AiMode) => Promise<T>
  ): Promise<AiCallResult<T>> => {
    assertNoStudentPrivacyLeak(normalizedCacheInput);
    checkTeacherDailyQuota(teacherId);

    const mode = getMode();
    const model = DEFAULT_AI_MODEL;
    const cacheKey = buildAiCacheKey(feature, normalizedCacheInput, `${mode}:${model}:${PROMPT_VERSION}`);
    const runId = createUniqueId('airun');
    const startedAt = Date.now();

    const cached = getCachedAiResult<T>(cacheKey);
    if (cached && cached.output) {
      const outputHash = deterministicHash(JSON.stringify(cached.output));
      const meta: AiCallMeta = {
        runId,
        mode,
        model,
        promptVersion: PROMPT_VERSION,
        outputHash,
        fromCache: true,
        durationMs: Date.now() - startedAt,
      };
      recordAiRun({
        id: runId,
        feature,
        mode,
        model,
        promptVersion: PROMPT_VERSION,
        inputSummary,
        outputHash,
        status: 'cached',
        durationMs: meta.durationMs,
        teacherId,
        createdAt: nowDateTimeStr(),
      });
      return { data: cached.output as T, meta };
    }

    try {
      const data = await work(runId, mode);
      const outputHash = deterministicHash(JSON.stringify(data));
      const durationMs = Date.now() - startedAt;

      saveCachedAiResult(cacheKey, feature, model, data);
      recordAiRun({
        id: runId,
        feature,
        mode,
        model,
        promptVersion: PROMPT_VERSION,
        inputSummary,
        outputHash,
        status: 'success',
        durationMs,
        teacherId,
        createdAt: nowDateTimeStr(),
      });

      return {
        data,
        meta: {
          runId,
          mode,
          model,
          promptVersion: PROMPT_VERSION,
          outputHash,
          fromCache: false,
          durationMs,
        },
      };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const errCode = err instanceof AiGatewayError ? err.code : 'model_error';
      const errMessage = err instanceof Error ? err.message : 'Gagal memproses AI';
      recordAiRun({
        id: runId,
        feature,
        mode,
        model,
        promptVersion: PROMPT_VERSION,
        inputSummary,
        outputHash: 'error',
        status: 'error',
        errorCode: errCode,
        errorMessage: errMessage,
        durationMs,
        teacherId,
        createdAt: nowDateTimeStr(),
      });
      throw err;
    }
  };

  const wave2 = createWave2GatewayMethods({
    getMode,
    defaultModel: DEFAULT_AI_MODEL,
    postToProxyWithRole,
    checkTeacherQuota: checkTeacherDailyQuota,
  });

  const gateway: AiGateway = {
    getMode,
    ...wave2,

    async generateLessonPlan(input: AiLessonInput, options) {
      if (isAiDemoMode()) {
        return runSimulatedLessonPlan(input, { teacherId: options?.teacherId });
      }
      const teacherId = options?.teacherId || 'guru';
      return executeTracked<LessonPlanSnapshot>(
        'lesson_generate',
        input,
        `Pelajaran ${input.hskLevel} (${input.durationMinutes} mnt): ${input.topic}`,
        teacherId,
        options?.signal,
        async () =>
          invokeTransportWithRetries<LessonPlanSnapshot>(
            async () =>
              postToProxy('/api/ai/lesson', input, teacherId, options?.signal) as Promise<LessonPlanSnapshot>,
            (raw) => parseAndValidateLessonPlan(raw, input),
            options?.signal
          )
      );
    },

    async refineLessonSection(input: AiRefineLessonSectionInput, options) {
      if (isAiDemoMode()) {
        return runSimulatedLessonRefinement(input, { teacherId: options?.teacherId });
      }
      const teacherId = options?.teacherId || 'guru';
      return executeTracked<Partial<LessonPlanSnapshot>>(
        'lesson_refine',
        input,
        `Perbarui bagian ${input.section} (${input.action}): ${input.snapshot.topic}`,
        teacherId,
        options?.signal,
        async () =>
          invokeTransportWithRetries<Partial<LessonPlanSnapshot>>(
            async () =>
              postToProxy(
                '/api/ai/lesson',
                {
                  refine: input,
                  topic: input.snapshot.topic,
                  hskLevel: input.snapshot.hskLevel,
                  educationLevel: input.snapshot.educationLevel,
                  durationMinutes: input.snapshot.durationMinutes,
                  teachingStyle: input.snapshot.teachingStyle,
                  focusSkills: input.snapshot.focusSkills,
                },
                teacherId,
                options?.signal
              ) as Promise<Partial<LessonPlanSnapshot>>,
            (raw) => {
              if (!raw || typeof raw !== 'object') {
                throw new AiGatewayError('model_error', 'Pembaruan bagian AI tidak valid.');
              }
              return raw as Partial<LessonPlanSnapshot>;
            },
            options?.signal
          )
      );
    },

    async reviewQuestions(input: AiReviewInput, options) {
      if (isAiDemoMode()) {
        const items = input.questions.map((q, idx) => ({
          index: idx,
          severity: (q.aiIssues?.length ? 'warning' : 'ok') as 'warning' | 'ok',
          reasons: q.aiIssues || [],
          confidence: 0.95,
        }));
        const startedAt = Date.now();
        const data: AiReviewOutput = {
          items,
          overallSummary: `${input.questions.length} soal diperiksa pada mode demo lokal.`,
        };
        return {
          data,
          meta: {
            runId: createUniqueId('sim-review'),
            mode: 'server',
            model: `${DEFAULT_AI_MODEL} (simulasi)`,
            promptVersion: PROMPT_VERSION,
            outputHash: deterministicHash(JSON.stringify(data)),
            fromCache: false,
            durationMs: Date.now() - startedAt,
          },
        };
      }
      const teacherId = options?.teacherId || 'guru';
      return executeTracked<AiReviewOutput>(
        'question_review',
        input,
        `Telaah kualitas ${input.questions.length} soal ${input.hskLevel}`,
        teacherId,
        options?.signal,
        async () =>
          invokeTransportWithRetries<AiReviewOutput>(
            async () =>
              postToProxy('/api/ai/review', input, teacherId, options?.signal) as Promise<AiReviewOutput>,
            (raw) => parseAndValidateReviewOutput(raw, input.questions.length),
            options?.signal
          )
      );
    },

    async generateQuestions(input: AiQuestionInput, options) {
      if (isAiDemoMode()) {
        return runSimulatedQuestionsBatch(input, { teacherId: options?.teacherId });
      }
      const teacherId = options?.teacherId || 'guru';
      return executeTracked<AiQuestionBatchOutput>(
        'question_generate',
        input,
        `Buat ${input.count} soal ${input.hskLevel}: ${input.topic}`,
        teacherId,
        options?.signal,
        async (runId) => {
          const questions = await invokeTransportWithRetries<import('../../types').QuizQuestion[]>(
            async () =>
              postToProxy('/api/ai/questions', input, teacherId, options?.signal) as Promise<
                import('../../types').QuizQuestion[]
              >,
            (raw) => parseAndValidateQuestionsBatch(raw, runId, input.existingStems || []),
            options?.signal
          );

          const existingSet = new Set(
            (input.existingStems || []).map(normalizeQuestionStem).filter(Boolean)
          );
          const deduped = questions.filter((q) => {
            const norm = normalizeQuestionStem(q.sentenceChinese || q.stemHanzi);
            if (!norm) return true;
            if (existingSet.has(norm)) return false;
            existingSet.add(norm);
            return true;
          });

          const reviewRes = await gateway.reviewQuestions(
            {
              hskLevel: input.hskLevel,
              educationLevel: input.educationLevel,
              questions: deduped,
            },
            options
          );

          return {
            questions: attachReviewMetadataToQuestions(deduped, reviewRes.data),
            review: reviewRes.data,
          };
        }
      );
    },
  };

  return gateway;
}

export const aiGateway = createAiGateway();
