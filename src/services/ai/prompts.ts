import {
  AiGatewayError,
  AiLessonInput,
  AiQuestionInput,
  AiRefineLessonSectionInput,
  AiReviewInput,
} from './types';

export const PROMPT_VERSION = '2026.11-wave1';
export const MAX_FREE_TEXT_CHARS = 6000;

export const FORBIDDEN_PRIVACY_KEYS = new Set([
  'student',
  'students',
  'studentid',
  'studentname',
  'studentemail',
  'nim',
  'email',
  'phone',
  'address',
  'score',
  'scores',
  'grade',
  'grades',
  'attempt',
  'attempts',
  'chat',
  'messages',
]);

/**
 * Recursively asserts that no student privacy fields (student, email, score, attempt, chat, messages)
 * are attached anywhere inside AI request payloads before transmission or prompt construction.
 */
export function assertNoStudentPrivacyLeak(payload: unknown, path = 'input'): void {
  if (!payload || typeof payload !== 'object') return;
  if (Array.isArray(payload)) {
    payload.forEach((item, idx) => assertNoStudentPrivacyLeak(item, `${path}[${idx}]`));
    return;
  }
  const record = payload as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (FORBIDDEN_PRIVACY_KEYS.has(key.toLowerCase())) {
      throw new AiGatewayError(
        'invalid_input',
        `Data pribadi siswa ("${key}") tidak diperbolehkan dikirim ke layanan AI.`
      );
    }
    assertNoStudentPrivacyLeak(record[key], `${path}.${key}`);
  }
}

/**
 * Strips any accidental email patterns and truncates teacher-provided free text to MAX_FREE_TEXT_CHARS.
 */
export function sanitizeFreeTextForPrompt(text: string | undefined): string {
  if (!text) return '';
  const withoutEmails = text.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    '[redacted-email]'
  );
  const trimmed = withoutEmails.trim();
  if (trimmed.length <= MAX_FREE_TEXT_CHARS) return trimmed;
  return trimmed.slice(0, MAX_FREE_TEXT_CHARS);
}

export const LESSON_SYSTEM_PROMPT = [
  'Anda adalah co-designer rencana pengajaran bahasa Mandarin profesional bagi guru di Indonesia (Hanly Academy).',
  'Prinsip utama: AI hanya menyusun draf terstruktur untuk ditinjau dan disetujui guru.',
  'Kaidah bahasa wajib:',
  '1. Seluruh karakter Mandarin WAJIB menggunakan Hanzi Sederhana (Simplified Chinese / 简体字).',
  '2. Seluruh pinyin WAJIB memakai tanda nada diakritik yang akurat (ā, á, ǎ, à, dll), JANGAN gunakan angka nada seperti ni3 hao3.',
  '3. Penjelasan, instruksi langkah guru, dan aktivitas siswa ditulis dalam Bahasa Indonesia yang ringkas, jelas, dan alami.',
  '4. Rancang 4 sampai 5 fase belajar (Pembukaan, Inti/Pemodelan, Latihan Terbimbing, Aktivitas Komunikatif, Penutup) dengan TOTAL durationMinutes tiap fase HARUS SAMA PERSIS dengan target durationMinutes kelas.',
  '5. Tiap fase menandai peran: "A" (Guru aktif memimpin), "I" (Siswa mandiri/berpasangan), atau "AI" (Dukungan alat bantu latihan/pelafalan).',
  '6. Keluarkan HANYA JSON valid sesuai skema tanpa markdown atau teks tambahan.',
].join('\n');

export const QUESTIONS_SYSTEM_PROMPT = [
  'Anda adalah penulis soal evaluasi HSK resmi yang mendampingi guru Mandarin di Indonesia.',
  'Prinsip utama: Setiap butir soal akan melewati tahap QA dan persetujuan guru sebelum sampai ke siswa.',
  'Kaidah soal wajib:',
  '1. Gunakan Hanzi Sederhana (Simplified Chinese / 简体字) yang alami, jelas, dan mudah dipahami siswa sesuai level HSK, serta pinyin bertanda nada diakritik akurat (tanpa angka nada pada tampilan pinyin).',
  '2. Untuk soal pilihan ganda / menyimak rumpang: kalimat stem WAJIB memiliki tepat 1 bagian rumpang "____" (empat garis bawah), menyediakan tepat 4 opsi masuk akal dan setara panjangnya, dengan correctIndex angka 0-3 yang tersebar bervariasi antar soal (jangan selalu 0!).',
  '3. Untuk soal Menyimak (section="Mendengar", questionKind="listening"): sertakan ttsText berisi kalimat penuh berbahasa Mandarin.',
  '4. Untuk soal Susun Kalimat (questionKind="arrange_words"): sertakan array arrangedWords (3-8 potongan kata urutan benar).',
  '5. Untuk soal Ketik Pinyin (questionKind="pinyin_type"): sertakan array acceptedPinyin berisi varian pinyin bertanda nada maupun angka nada (mis. ["túshūguǎn", "tu2shu1guan3"]).',
  '6. Pastikan kunci jawaban (options[correctIndex]) 100% cocok dengan pembahasan (explanation) dan terjemahan. Field translation hanya ditampilkan pada pembahasan setelah ujian selesai, jadi kalimat stem Mandarin harus dapat dipahami mandiri tanpa perlu membaca translation.',
  '7. Setiap soal dalam 1 paket WAJIB memiliki kalimat dan kosakata yang unik serta tidak berulang dengan daftar soal yang sudah ada.',
  '8. Keluarkan HANYA JSON valid sesuai skema tanpa teks pembuka atau penutup.',
].join('\n');

export const REVIEW_SYSTEM_PROMPT = [
  'Anda adalah penelaah kualitas pedagogis HSK berbahasa Mandarin & Indonesia.',
  'Periksa daftar soal berikut secara ketat: akurasi tata bahasa Mandarin, kesesuaian level HSK, keberadaan tepat 1 kunci jawaban tanpa ambiguitas pengecoh, tanda nada pinyin akurat, dan pembahasan Bahasa Indonesia < 70 kata.',
  'Keluarkan status per soal ("ok", "warning", atau "error"), daftar alasan spesifik bila ada, saran perbaikan singkat, dan skor keyakinan 0-1.',
  'Keluarkan HANYA JSON valid sesuai skema.',
].join('\n');

export function buildLessonUserPrompt(input: AiLessonInput): string {
  assertNoStudentPrivacyLeak(input);
  const cleanNotes = sanitizeFreeTextForPrompt(input.sourceNotes);
  return JSON.stringify({
    promptVersion: PROMPT_VERSION,
    topic: input.topic.trim(),
    hskLevel: input.hskLevel,
    educationLevel: input.educationLevel,
    durationMinutes: input.durationMinutes,
    teachingStyle: input.teachingStyle,
    focusSkills: input.focusSkills,
    language: input.language || 'Indonesia',
    sourceNotes: cleanNotes || undefined,
  });
}

export function buildRefineSectionUserPrompt(input: AiRefineLessonSectionInput): string {
  assertNoStudentPrivacyLeak(input);
  return JSON.stringify({
    promptVersion: PROMPT_VERSION,
    action: input.action,
    section: input.section,
    phaseId: input.phaseId,
    instruction: sanitizeFreeTextForPrompt(input.instruction),
    lessonContext: {
      topic: input.snapshot.topic,
      hskLevel: input.snapshot.hskLevel,
      educationLevel: input.snapshot.educationLevel,
      durationMinutes: input.snapshot.durationMinutes,
    },
    currentSnapshot: input.snapshot,
  });
}

export function buildQuestionsUserPrompt(input: AiQuestionInput): string {
  assertNoStudentPrivacyLeak(input);
  const cleanMaterial = sanitizeFreeTextForPrompt(input.sourceMaterialText);
  return JSON.stringify({
    promptVersion: PROMPT_VERSION,
    topic: input.topic.trim(),
    hskLevel: input.hskLevel,
    educationLevel: input.educationLevel,
    count: input.count,
    sections: input.sections,
    allowedKinds: input.allowedKinds,
    difficultyMix: input.difficultyMix,
    includePinyin: input.includePinyin,
    includeExplanation: input.includeExplanation,
    language: input.language || 'Indonesia',
    sourceMaterialText: cleanMaterial || undefined,
    avoidDuplicateStems: (input.existingStems || []).slice(0, 20),
  });
}

export function buildReviewUserPrompt(input: AiReviewInput): string {
  assertNoStudentPrivacyLeak(input);
  return JSON.stringify({
    promptVersion: PROMPT_VERSION,
    hskLevel: input.hskLevel,
    educationLevel: input.educationLevel,
    questions: input.questions.map((q, index) => ({
      index,
      section: q.section,
      questionKind: q.questionKind || 'multiple_choice',
      sentenceChinese: q.sentenceChinese,
      sentencePinyin: q.sentencePinyin,
      translation: q.translation,
      options: q.options,
      correctIndex: q.correctIndex,
      arrangedWords: q.arrangedWords,
      acceptedPinyin: q.acceptedPinyin,
      explanation: q.explanation,
    })),
  });
}
