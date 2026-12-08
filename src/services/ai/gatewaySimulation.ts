import { nowDateTimeStr } from '../../lib/date';
import { getDbSnapshot, persistDb } from '../../store/persistence';
import type { AiFeatureKind, AiRunEntity, LessonPlanSnapshot } from '../../store/types';
import { deterministicHash } from './cache';
import { DEFAULT_AI_MODEL } from './health';
import { PROMPT_VERSION } from './prompts';
import {
  buildSimulatedLessonPlan,
  buildSimulatedLessonRefinement,
  buildSimulatedQuestionsBatch,
  buildSimulatedSpeechEvaluation,
  buildSimulatedTutorReply,
  buildSimulatedVisionVocab,
} from './simulationData';
import type {
  AiCallResult,
  AiLessonInput,
  AiQuestionBatchOutput,
  AiQuestionInput,
  AiRefineLessonSectionInput,
} from './types';
import { parseAndValidateLessonPlan } from './validators';
import {
  parseAndValidateSpeechOutput,
  parseAndValidateTutorOutput,
  parseAndValidateVisionOutput,
} from './validatorsWave2';
import type {
  AiSpeechInput,
  AiSpeechOutput,
  AiTutorInput,
  AiTutorOutput,
  AiVisionInput,
  AiVisionOutput,
} from './wave2Types';

export const SIM_RUN_PREFIX = 'sim-run-';

function recordSimulatedRun<T>(params: {
  feature: AiFeatureKind;
  scope?: 'guru' | 'siswa';
  classId?: string;
  pseudonymId?: string;
  teacherId: string;
  inputSummary: string;
  data: T;
}): AiCallResult<T> {
  const runId = `${SIM_RUN_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const outputHash = deterministicHash(JSON.stringify(params.data));
  const run: AiRunEntity = {
    id: runId,
    feature: params.feature,
    scope: params.scope,
    classId: params.classId,
    pseudonymId: params.pseudonymId,
    mode: 'server',
    model: `${DEFAULT_AI_MODEL} (simulasi)`,
    promptVersion: PROMPT_VERSION,
    inputSummary: `[Simulasi] ${params.inputSummary}`,
    outputHash,
    status: 'success',
    durationMs: 120,
    teacherId: params.teacherId,
    createdAt: nowDateTimeStr(),
  };

  const db = getDbSnapshot();
  persistDb({
    ...db,
    aiRuns: [run, ...(db.aiRuns || [])].slice(0, 120),
  });

  return {
    data: params.data,
    meta: {
      runId,
      mode: 'server',
      model: `${DEFAULT_AI_MODEL} (simulasi)`,
      promptVersion: PROMPT_VERSION,
      outputHash,
      fromCache: false,
      durationMs: 120,
    },
  };
}

export async function runSimulatedLessonPlan(
  input: AiLessonInput,
  options?: { teacherId?: string }
): Promise<AiCallResult<LessonPlanSnapshot>> {
  const snapshot = parseAndValidateLessonPlan(buildSimulatedLessonPlan(input), input);
  return recordSimulatedRun({
    feature: 'lesson_generate',
    scope: 'guru',
    classId: input.classId,
    teacherId: options?.teacherId || 'guru',
    inputSummary: `Pelajaran ${input.hskLevel} (${input.durationMinutes} mnt): ${input.topic}`,
    data: snapshot,
  });
}

export async function runSimulatedLessonRefinement(
  input: AiRefineLessonSectionInput,
  options?: { teacherId?: string }
): Promise<AiCallResult<Partial<LessonPlanSnapshot>>> {
  const patch = buildSimulatedLessonRefinement(input);
  return recordSimulatedRun({
    feature: 'lesson_refine',
    scope: 'guru',
    teacherId: options?.teacherId || 'guru',
    inputSummary: `Perbarui bagian ${input.section} (${input.action}): ${input.snapshot.topic}`,
    data: patch,
  });
}

export async function runSimulatedQuestionsBatch(
  input: AiQuestionInput,
  options?: { teacherId?: string }
): Promise<AiCallResult<AiQuestionBatchOutput>> {
  const batch = buildSimulatedQuestionsBatch(input);
  return recordSimulatedRun({
    feature: 'question_generate',
    scope: 'guru',
    teacherId: options?.teacherId || 'guru',
    inputSummary: `Buat ${input.count} soal ${input.hskLevel}: ${input.topic}`,
    data: batch,
  });
}

export async function streamSimulatedAiChat(params: {
  input: AiTutorInput;
  signal?: AbortSignal;
  onToken?: (accumulatedText: string) => void;
}): Promise<AiTutorOutput> {
  const citations = params.input.contextChunks.map((c) => c.title);
  const raw = buildSimulatedTutorReply(params.input);
  const validated = parseAndValidateTutorOutput(raw, citations);

  if (params.onToken) {
    const words = validated.answer.split(' ');
    const chunkSize = Math.max(4, Math.ceil(words.length / 8));
    for (let i = chunkSize; i < words.length; i += chunkSize) {
      if (params.signal?.aborted) break;
      params.onToken(words.slice(0, i).join(' '));
      await new Promise((r) => setTimeout(r, 25));
    }
    if (!params.signal?.aborted) {
      params.onToken(validated.answer);
    }
  }

  recordSimulatedRun({
    feature: 'tutor_chat',
    scope: params.input.role === 'guru' ? 'guru' : 'siswa',
    classId: params.input.classId,
    pseudonymId: params.input.pseudonymId,
    teacherId: params.input.pseudonymId,
    inputSummary: `${params.input.role === 'guru' ? 'Asisten Guru' : 'Tutor Xiao Bao'} (${params.input.hskLevel}): ${params.input.message.slice(0, 50)}`,
    data: validated,
  });

  return validated;
}

export async function runSimulatedSpeechAnalysis(
  input: AiSpeechInput,
  options?: { teacherId?: string }
): Promise<AiCallResult<AiSpeechOutput>> {
  const validated = parseAndValidateSpeechOutput(buildSimulatedSpeechEvaluation(input));
  return recordSimulatedRun({
    feature: 'speech_analyze',
    scope: 'siswa',
    classId: input.classId,
    pseudonymId: input.pseudonymId,
    teacherId: options?.teacherId || input.pseudonymId,
    inputSummary: `Latihan ucap (${input.hskLevel}): ${input.targetText.slice(0, 40)}`,
    data: validated,
  });
}

export async function runSimulatedVisionAnalysis(
  input: AiVisionInput,
  options?: { teacherId?: string }
): Promise<AiCallResult<AiVisionOutput>> {
  const validated = parseAndValidateVisionOutput(buildSimulatedVisionVocab(input));
  return recordSimulatedRun({
    feature: 'vision_analyze',
    scope: 'siswa',
    classId: input.classId,
    pseudonymId: input.pseudonymId,
    teacherId: options?.teacherId || input.pseudonymId,
    inputSummary: `Foto Kata (${input.hskLevel})${input.hintLabel ? `: ${input.hintLabel.slice(0, 40)}` : ''}`,
    data: validated,
  });
}
