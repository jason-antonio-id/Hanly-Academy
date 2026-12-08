import type {
  EducationLevel,
  LessonPhaseActivityRole,
  LessonPlanPhase,
  LessonPlanSnapshot,
  LessonVocabItem,
} from '../../store/types';
import type { QuestionKind, QuizOption, QuizQuestion } from '../../types';
import { AiGatewayError, AiLessonInput, AiReviewIssue, AiReviewOutput } from './types';

const VALID_ROLES = new Set<LessonPhaseActivityRole>(['A', 'I', 'AI']);
const VALID_KINDS = new Set<QuestionKind>([
  'multiple_choice',
  'arrange_words',
  'pinyin_type',
  'listening',
]);
const VALID_ED_LEVELS = new Set<EducationLevel>([
  'preschool',
  'sd',
  'smp',
  'sma',
  'mahasiswa',
  'dewasa',
  'general',
]);

export const PINYIN_TONE_MARKS_RE = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]/;
export const PINYIN_DIGIT_RE = /[a-züA-ZÜ]+[1-5]\b/;

export function normalizeQuestionStem(text: string | undefined): string {
  return (text || '')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

export function countWords(text: string | undefined): number {
  const clean = (text || '').replace(/<[^>]+>/g, ' ').trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export function checkPinyinHasToneMarksNoDigits(pinyin: string | undefined): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = (pinyin || '').trim();
  if (!trimmed) return { valid: true };
  if (PINYIN_DIGIT_RE.test(trimmed)) {
    return { valid: false, reason: 'Pinyin masih memakai angka nada; gunakan tanda nada diakritik.' };
  }
  if (!PINYIN_TONE_MARKS_RE.test(trimmed)) {
    // Allow neutral-tone-only particles like "de", "ma", "le", "ne", "ba", "____"
    const stripped = trimmed.replace(/____|[.,?!;:'"()\-\s]/g, '').toLowerCase();
    const neutralOnly = new Set(['de', 'ma', 'le', 'ne', 'ba', 'ge', 'me', 'zhe', 'guo']);
    const words = trimmed
      .replace(/____|[.,?!;:'"()\-]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (stripped.length > 0 && !words.every((w) => neutralOnly.has(w.toLowerCase()))) {
      return { valid: false, reason: 'Pinyin belum memiliki tanda nada (diakritik).' };
    }
  }
  return { valid: true };
}

export function checkLessonDurationSum(
  phases: Pick<LessonPlanPhase, 'durationMinutes'>[],
  targetMinutes: number
): { valid: boolean; totalMinutes: number; diff: number } {
  const totalMinutes = phases.reduce((sum, p) => sum + (Number(p.durationMinutes) || 0), 0);
  const diff = totalMinutes - targetMinutes;
  return {
    valid: totalMinutes === targetMinutes,
    totalMinutes,
    diff,
  };
}

export function parseAndValidateLessonPlan(
  raw: unknown,
  fallbackMeta?: Partial<AiLessonInput>
): LessonPlanSnapshot {
  if (!raw || typeof raw !== 'object') {
    throw new AiGatewayError('model_error', 'Format JSON rencana pelajaran dari AI tidak valid.');
  }
  const obj = raw as Record<string, unknown>;

  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : '';
  const topic =
    typeof obj.topic === 'string' && obj.topic.trim()
      ? obj.topic.trim()
      : fallbackMeta?.topic || '';

  if (!title || !topic) {
    throw new AiGatewayError('model_error', 'Draf rencana pelajaran tidak memiliki judul atau topik.');
  }

  const edRaw = String(obj.educationLevel || fallbackMeta?.educationLevel || 'general') as EducationLevel;
  const educationLevel: EducationLevel = VALID_ED_LEVELS.has(edRaw) ? edRaw : 'general';
  const durationMinutes = Math.max(
    15,
    Math.min(240, Number(obj.durationMinutes || fallbackMeta?.durationMinutes || 60) || 60)
  );

  const rawObjectives = Array.isArray(obj.objectives) ? obj.objectives : [];
  const objectives = rawObjectives
    .map((o) => String(o || '').trim())
    .filter(Boolean);
  if (objectives.length === 0) {
    throw new AiGatewayError('model_error', 'Tujuan pembelajaran wajib tersedia pada draf pelajaran.');
  }

  const rawVocab = Array.isArray(obj.vocabulary) ? obj.vocabulary : [];
  const vocabulary: LessonVocabItem[] = rawVocab
    .map((v): LessonVocabItem | null => {
      if (!v || typeof v !== 'object') return null;
      const item = v as Record<string, unknown>;
      const hanzi = String(item.hanzi || '').trim();
      const pinyin = String(item.pinyin || '').trim();
      const meaning = String(item.meaning || '').trim();
      if (!hanzi || !meaning) return null;
      return {
        hanzi,
        pinyin,
        meaning,
        exampleHanzi: typeof item.exampleHanzi === 'string' ? item.exampleHanzi.trim() : undefined,
        examplePinyin: typeof item.examplePinyin === 'string' ? item.examplePinyin.trim() : undefined,
        exampleMeaning: typeof item.exampleMeaning === 'string' ? item.exampleMeaning.trim() : undefined,
      };
    })
    .filter((v): v is LessonVocabItem => Boolean(v));

  const rawPhases = Array.isArray(obj.phases) ? obj.phases : [];
  if (rawPhases.length === 0) {
    throw new AiGatewayError('model_error', 'Tahapan aktivitas pembelajaran tidak ditemukan.');
  }

  const phases: LessonPlanPhase[] = rawPhases.map((p, idx) => {
    const item = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    const roleRaw = String(item.role || 'A').toUpperCase() as LessonPhaseActivityRole;
    const role: LessonPhaseActivityRole = VALID_ROLES.has(roleRaw) ? roleRaw : 'A';
    const phaseTitle = String(item.title || `Fase ${idx + 1}`).trim();
    const mins = Math.max(1, Math.round(Number(item.durationMinutes || 10)));
    return {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `phase-${idx + 1}`,
      title: phaseTitle,
      durationMinutes: mins,
      role,
      teacherSteps: String(item.teacherSteps || '').trim(),
      studentActivity: String(item.studentActivity || '').trim(),
      targetMandarin: String(item.targetMandarin || '').trim(),
      notes: typeof item.notes === 'string' ? item.notes.trim() : undefined,
    };
  });

  const durationCheck = checkLessonDurationSum(phases, durationMinutes);
  if (!durationCheck.valid && phases.length > 0) {
    // Adjust final phase or scale cleanly if AI deviated slightly, or reject huge deviations
    const absDiff = Math.abs(durationCheck.diff);
    if (absDiff <= 15 && phases[phases.length - 1].durationMinutes - durationCheck.diff >= 5) {
      phases[phases.length - 1] = {
        ...phases[phases.length - 1],
        durationMinutes: phases[phases.length - 1].durationMinutes - durationCheck.diff,
      };
    } else {
      throw new AiGatewayError(
        'model_error',
        `Total durasi fase (${durationCheck.totalMinutes} menit) tidak sesuai target (${durationMinutes} menit).`
      );
    }
  }

  return {
    title,
    topic,
    hskLevel: String(obj.hskLevel || fallbackMeta?.hskLevel || 'HSK 3').trim(),
    educationLevel,
    durationMinutes,
    teachingStyle: String(obj.teachingStyle || fallbackMeta?.teachingStyle || 'Komunikatif').trim(),
    focusSkills: Array.isArray(obj.focusSkills)
      ? obj.focusSkills.map((s) => String(s)).filter(Boolean)
      : fallbackMeta?.focusSkills || ['Membaca', 'Kosakata'],
    objectives,
    vocabulary,
    grammarFocus: String(obj.grammarFocus || '').trim(),
    phases,
    closingReflection: String(obj.closingReflection || '').trim(),
    homeworkSuggestion: String(obj.homeworkSuggestion || '').trim(),
  };
}

export interface QuestionQualityResult {
  passed: boolean;
  issues: string[];
}

export function checkQuestionQualityGates(
  q: QuizQuestion,
  seenStems: Set<string>
): QuestionQualityResult {
  const issues: string[] = [];
  const kind = (q.questionKind || 'multiple_choice') as QuestionKind;

  const stem = (q.sentenceChinese || q.stemHanzi || '').trim();
  if (!stem) {
    issues.push('Kalimat atau prompt Mandarin kosong.');
  } else {
    const norm = normalizeQuestionStem(stem);
    if (norm && seenStems.has(norm)) {
      issues.push('Kalimat soal terdeteksi duplikat dengan soal lain.');
    }
    if (norm) seenStems.add(norm);
  }

  if (kind === 'multiple_choice' || kind === 'listening') {
    const opts = q.options || [];
    if (opts.length !== 4) {
      issues.push(`Jumlah opsi harus 4 (saat ini ${opts.length}).`);
    } else {
      const uniqueTexts = new Set(opts.map((o) => o.text.trim()).filter(Boolean));
      if (uniqueTexts.size !== 4) {
        issues.push('Opsi jawaban harus berbeda dan tidak boleh kosong.');
      }
      const lengths = opts.map((o) => o.text.trim().length);
      const minLen = Math.min(...lengths);
      const maxLen = Math.max(...lengths);
      if (minLen > 0 && maxLen > minLen * 4 + 4) {
        issues.push('Panjang opsi jawaban kurang seimbang.');
      }
      opts.forEach((o, i) => {
        if (o.pinyin) {
          const pyCheck = checkPinyinHasToneMarksNoDigits(o.pinyin);
          if (!pyCheck.valid) {
            issues.push(`Opsi ${String.fromCharCode(65 + i)}: ${pyCheck.reason}`);
          }
        }
      });
    }

    if (typeof q.correctIndex !== 'number' || q.correctIndex < 0 || q.correctIndex >= (q.options?.length || 0)) {
      issues.push('Kunci jawaban tidak valid.');
    }

    if (kind === 'multiple_choice' && stem.includes('____')) {
      const blanks = stem.match(/____/g) || [];
      if (blanks.length !== 1) {
        issues.push('Kalimat rumpang harus memiliki tepat satu tanda ____.');
      }
    }

    const correctOpt = opts[q.correctIndex];
    const explText = (q.explanation || '').trim();
    if (correctOpt && explText) {
      const expectedLetter = String.fromCharCode(65 + q.correctIndex);
      const letterMatches = Array.from(explText.matchAll(/\b(?:opsi|pilihan|jawaban)\s+([A-D])\b/gi)).map((m) =>
        m[1].toUpperCase()
      );
      if (letterMatches.length > 0 && !letterMatches.includes(expectedLetter)) {
        issues.push(`Pembahasan merujuk ke Opsi ${letterMatches[0]}, bukan kunci Opsi ${expectedLetter}.`);
      }

      const correctKey = correctOpt.text.trim();
      const mentionsCorrect = correctKey.length >= 2 && explText.toLowerCase().includes(correctKey.toLowerCase());
      if (correctKey.length >= 2 && !mentionsCorrect) {
        const wrongCited = opts.find((opt, idx) => {
          if (idx === q.correctIndex) return false;
          const candidate = opt.text.trim();
          if (candidate.length < 2 || candidate === correctKey) return false;
          const isCjk = /[\u4e00-\u9fff]/.test(candidate);
          if (isCjk) return explText.includes(candidate);
          return (
            explText.includes(`"${candidate}"`) ||
            explText.includes(`'${candidate}'`)
          );
        });
        if (wrongCited) {
          issues.push('Pembahasan tidak selaras dengan kunci jawaban yang dipilih.');
        }
      }
    }
  } else if (kind === 'arrange_words') {
    if (!q.arrangedWords || q.arrangedWords.length < 3) {
      issues.push('Soal susun kalimat memerlukan minimal 3 potongan kata.');
    }
  } else if (kind === 'pinyin_type') {
    if (!q.acceptedPinyin || q.acceptedPinyin.length === 0) {
      issues.push('Soal ketik pinyin wajib memiliki daftar pinyin yang diterima.');
    }
  }

  if (q.sentencePinyin) {
    const pyCheck = checkPinyinHasToneMarksNoDigits(q.sentencePinyin);
    if (!pyCheck.valid) {
      issues.push(pyCheck.reason || 'Format pinyin belum memenuhi kaidah tanda nada.');
    }
  }

  const explWords = countWords(q.explanation);
  if (explWords === 0) {
    issues.push('Pembahasan Bahasa Indonesia belum diisi.');
  } else if (explWords >= 70) {
    issues.push(`Pembahasan terlalu panjang (${explWords} kata, maks 70 kata).`);
  }

  return {
    passed: issues.length === 0,
    issues,
  };
}

function resolveCorrectIndex(item: Record<string, unknown>, options: QuizOption[]): number {
  if (options.length === 0) return 0;
  const maxIdx = options.length - 1;

  const raw = item.correctIndex;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const rounded = Math.round(raw);
    if (rounded >= 0 && rounded <= maxIdx) return rounded;
    return Math.max(0, Math.min(maxIdx, rounded));
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim().toUpperCase();
    const letterMatch = trimmed.match(/^(?:OPSI\s+|PILIHAN\s+)?([A-D])$/);
    if (letterMatch) {
      const idx = letterMatch[1].charCodeAt(0) - 65;
      if (idx >= 0 && idx <= maxIdx) return idx;
    }
    if (/^-?\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (parsed >= 0 && parsed <= maxIdx) return parsed;
      if (parsed === options.length) return maxIdx;
      return Math.max(0, Math.min(maxIdx, parsed));
    }
  }

  const ansRaw = typeof item.correctAnswer === 'string' ? item.correctAnswer.trim() : '';
  if (ansRaw) {
    const ansUpper = ansRaw.toUpperCase();
    const ansLetter = ansUpper.match(/^(?:OPSI\s+|PILIHAN\s+)?([A-D])$/);
    if (ansLetter) {
      const idx = ansLetter[1].charCodeAt(0) - 65;
      if (idx >= 0 && idx <= maxIdx) return idx;
    }
    const ansLower = ansRaw.toLowerCase();
    const matchedIdx = options.findIndex(
      (o) =>
        o.text.trim().toLowerCase() === ansLower ||
        o.pinyin.trim().toLowerCase() === ansLower
    );
    if (matchedIdx >= 0) return matchedIdx;
  }

  return 0;
}

export function parseAndValidateQuestionsBatch(
  raw: unknown,
  aiRunId: string,
  existingStems: string[] = []
): QuizQuestion[] {
  const listRaw = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).questions)
    ? ((raw as Record<string, unknown>).questions as unknown[])
    : null;

  if (!listRaw || listRaw.length === 0) {
    throw new AiGatewayError('model_error', 'AI tidak mengembalikan daftar butir soal yang valid.');
  }

  const seenStems = new Set(existingStems.map((s) => normalizeQuestionStem(s)).filter(Boolean));
  const normalized: QuizQuestion[] = [];

  for (const itemRaw of listRaw) {
    if (!itemRaw || typeof itemRaw !== 'object') {
      throw new AiGatewayError('model_error', 'Struktur salah satu butir soal AI tidak valid.');
    }
    const item = itemRaw as Record<string, unknown>;
    const kindRaw = String(item.questionKind || 'multiple_choice') as QuestionKind;
    const questionKind: QuestionKind = VALID_KINDS.has(kindRaw) ? kindRaw : 'multiple_choice';
    const sectionRaw = String(item.section || (questionKind === 'listening' ? 'Mendengar' : 'Membaca'));
    const section: 'Mendengar' | 'Membaca' | 'Menulis' =
      sectionRaw === 'Mendengar' || sectionRaw === 'Membaca' || sectionRaw === 'Menulis'
        ? sectionRaw
        : 'Membaca';

    const rawOpts = Array.isArray(item.options) ? item.options : [];
    const options: QuizOption[] = rawOpts
      .map((o): QuizOption | null => {
        if (!o || typeof o !== 'object') return null;
        const opt = o as Record<string, unknown>;
        const text = String(opt.text || '').trim();
        const pinyin = String(opt.pinyin || '').trim();
        const meaning = typeof opt.meaning === 'string' ? opt.meaning.trim() : undefined;
        return text ? { text, pinyin, meaning } : null;
      })
      .filter((o): o is QuizOption => Boolean(o));

    const correctIndex = resolveCorrectIndex(item, options);
    const sentencePinyin = String(item.sentencePinyin || item.stemPinyin || '').trim();
    let acceptedPinyin = Array.isArray(item.acceptedPinyin)
      ? item.acceptedPinyin.map((p) => String(p).trim()).filter(Boolean)
      : undefined;
    if (questionKind === 'pinyin_type' && (!acceptedPinyin || acceptedPinyin.length === 0) && sentencePinyin) {
      acceptedPinyin = Array.from(new Set([sentencePinyin, sentencePinyin.replace(/\s+/g, '')])).filter(Boolean);
    }

    const question: QuizQuestion = {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : undefined,
      section,
      type: String(item.type || (questionKind === 'listening' ? 'Menyimak' : 'Tata Bahasa')).trim(),
      questionKind,
      sentenceChinese: String(item.sentenceChinese || item.stemHanzi || '').trim(),
      sentencePinyin,
      fullSentenceSpeech: typeof item.fullSentenceSpeech === 'string' ? item.fullSentenceSpeech.trim() : undefined,
      ttsText: typeof item.ttsText === 'string' ? item.ttsText.trim() : undefined,
      translation: typeof item.translation === 'string' ? item.translation.trim() : '',
      options,
      correctIndex,
      arrangedWords: Array.isArray(item.arrangedWords)
        ? item.arrangedWords.map((w) => String(w).trim()).filter(Boolean)
        : undefined,
      acceptedPinyin,
      points: Math.max(5, Math.min(50, Number(item.points || 10))),
      difficulty: typeof item.difficulty === 'string' ? item.difficulty.trim() : 'medium',
      explanation: String(item.explanation || '').trim(),
      tags: Array.isArray(item.tags) ? item.tags.map((t) => String(t).trim()).filter(Boolean) : undefined,
      source: 'ai',
      reviewStatus: 'draft',
      aiRunId,
      editedFromAi: false,
    };

    if ((questionKind === 'multiple_choice' || questionKind === 'listening') && options.length < 2) {
      throw new AiGatewayError('model_error', 'Soal pilihan ganda AI tidak memiliki cukup opsi jawaban.');
    }

    const quality = checkQuestionQualityGates(question, seenStems);
    if (!quality.passed) {
      question.aiIssues = quality.issues;
    }
    normalized.push(question);
  }

  return normalized;
}

export function parseAndValidateReviewOutput(
  raw: unknown,
  questionCount: number
): AiReviewOutput {
  if (!raw || typeof raw !== 'object') {
    throw new AiGatewayError('model_error', 'Hasil telaah QA AI tidak valid.');
  }
  const obj = raw as Record<string, unknown>;
  const itemsRaw = Array.isArray(obj.items) ? obj.items : [];
  const items: AiReviewIssue[] = [];

  for (let i = 0; i < questionCount; i++) {
    const found = itemsRaw.find(
      (x) => x && typeof x === 'object' && Number((x as Record<string, unknown>).index) === i
    ) as Record<string, unknown> | undefined;

    if (found) {
      const sevRaw = String(found.severity || 'ok');
      const severity: AiReviewIssue['severity'] =
        sevRaw === 'error' || sevRaw === 'warning' || sevRaw === 'ok' ? sevRaw : 'ok';
      const reasons = Array.isArray(found.reasons)
        ? found.reasons.map((r) => String(r).trim()).filter(Boolean)
        : [];
      const confidence = Math.max(0, Math.min(1, Number(found.confidence ?? 0.9)));
      items.push({
        index: i,
        severity,
        reasons,
        suggestion: typeof found.suggestion === 'string' ? found.suggestion.trim() : undefined,
        confidence,
      });
    } else {
      items.push({ index: i, severity: 'ok', reasons: [], confidence: 0.92 });
    }
  }

  return {
    items,
    overallSummary:
      typeof obj.overallSummary === 'string' && obj.overallSummary.trim()
        ? obj.overallSummary.trim()
        : 'Seluruh butir soal telah diperiksa kaidah bahasa dan kesesuaian tingkatnya.',
  };
}

/**
 * Merges deterministic quality gate checks and second-pass review issues onto questions.
 */
export function attachReviewMetadataToQuestions(
  questions: QuizQuestion[],
  review: AiReviewOutput
): QuizQuestion[] {
  return questions.map((q, idx) => {
    const rev = review.items.find((it) => it.index === idx);
    const mergedIssues = Array.from(
      new Set([...(q.aiIssues || []), ...(rev?.reasons || [])])
    );
    return {
      ...q,
      aiIssues: mergedIssues.length > 0 ? mergedIssues : undefined,
      aiConfidence: rev?.confidence ?? 0.92,
    };
  });
}

/**
 * Computes normalized edit distance ratio (0..1) between two strings using token + character comparison.
 */
export function computeTextEditRatio(before: string, after: string): number {
  const a = (before || '').replace(/\s+/g, ' ').trim();
  const b = (after || '').replace(/\s+/g, ' ').trim();
  if (a === b) return 0;
  if (!a || !b) return 1;

  const tokensA = a.split(' ');
  const tokensB = b.split(' ');
  const m = tokensA.length;
  const n = tokensB.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = tokensA[i - 1] === tokensB[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }

  const distance = dp[n];
  return Number(Math.min(1, distance / Math.max(m, n, 1)).toFixed(3));
}

export function computeLessonEditRatio(
  initial: LessonPlanSnapshot | undefined,
  current: LessonPlanSnapshot
): number {
  if (!initial) return 0;
  const flatten = (s: LessonPlanSnapshot) =>
    [
      s.title,
      s.grammarFocus,
      ...s.objectives,
      ...s.phases.map((p) => `${p.title} ${p.durationMinutes} ${p.role} ${p.teacherSteps} ${p.studentActivity} ${p.targetMandarin}`),
      s.closingReflection,
      s.homeworkSuggestion,
    ].join(' ');
  return computeTextEditRatio(flatten(initial), flatten(current));
}
