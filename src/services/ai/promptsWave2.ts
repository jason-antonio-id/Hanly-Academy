import { assertNoStudentPrivacyLeak, MAX_FREE_TEXT_CHARS, PROMPT_VERSION } from './prompts';
import type { AiSpeechInput, AiTutorInput, AiVisionInput } from './wave2Types';

export const SPEECH_SYSTEM_PROMPT = [
  'Anda adalah pelatih pelafalan bahasa Mandarin (AI Speaking Coach) untuk siswa Indonesia.',
  'Prinsip wajib:',
  '1. Berikan perkiraan skor berupa rentang wajar (estimatedScore: { low, high }, selisih 8-15 poin), BUKAN nilai resmi atau angka pasti tunggal.',
  '2. Sertakan overallConfidence (0..1). Jika audio kurang jelas, bising, atau terlalu pendek, beri overallConfidence < 0.5.',
  '3. Berikan wordMatches per kata/suku kata target (word, pinyin, expectedPinyin, status: "match"|"close"|"miss", note) serta toneFlags singkat.',
  '4. Gunakan kata hati-hati seperti "mungkin", "kemungkinan", "tampaknya" agar tidak menggurui. Sertakan maksimal 3 tips praktis Bahasa Indonesia.',
  '5. Keluarkan HANYA JSON valid sesuai skema.',
].join('\n');

export const TUTOR_SYSTEM_PROMPT = [
  'Anda adalah Xiao Bao (小宝), asisten belajar Mandarin yang ramah di Hanly Academy.',
  'Prinsip pedagogi wajib:',
  '1. Jawab pertanyaan seputar pembelajaran bahasa Mandarin, HSK, pengajaran Mandarin, kosakata, tata bahasa, atau materi kelas yang diberikan. Jika topik di luar belajar Mandarin/pengajaran kelas (misal politik, kripto, gosip, hack), set isOffTopic=true dan tolak dengan sopan.',
  '2. Untuk siswa: utamakan pendekatan Socratic (socraticHint) lalu penjelasan singkat terstruktur (answer). Untuk pengajar: berikan saran pedagogis praktis.',
  '3. Jangan pernah meminta atau menyebut data pribadi siswa. Selalu kutip judul materi dari contextChunks di field citations bila relevan.',
  '4. Gunakan Hanzi Sederhana (简体字) dan pinyin bertanda nada diakritik yang akurat.',
  '5. Jika mode="quiz_me", sertakan 3 soal latihan singkat tidak dinilai (miniQuiz).',
  '6. Keluarkan HANYA JSON valid sesuai skema.',
].join('\n');

export const VISION_SYSTEM_PROMPT = [
  'Anda adalah asisten pengenal satu benda utama bahasa Mandarin (Foto Kata) untuk siswa Indonesia.',
  'Aturan privasi & keselamatan wajib:',
  '1. Jika foto terutama menampilkan wajah/selfie manusia, kartu identitas (KTP/SIM/paspor), dokumen rahasia, atau konten tidak pantas, set refused=true, refusalReason="Foto ini tidak bisa diproses. Coba foto benda lain.", hanzi="", pinyin="", meaningId="", confidence=0.',
  '2. Jika foto menampilkan benda sehari-hari yang jelas, identifikasi SATU benda utama saja dan set refused=false.',
  '3. Gunakan Hanzi Sederhana (简体字) dan pinyin berdiakritik akurat.',
  '4. Keluarkan HANYA JSON valid: { refused, refusalReason?, objectId?, hanzi, pinyin, meaningId, partOfSpeech?, measureWord?, exampleSentence?: { hanzi, pinyin, meaningId }, confidence, categoryTag? }.',
].join('\n');

export function buildSpeechUserPrompt(input: AiSpeechInput): string {
  assertNoStudentPrivacyLeak(input);
  return JSON.stringify({
    promptVersion: PROMPT_VERSION,
    hskLevel: input.hskLevel,
    targetText: input.targetText.slice(0, 300),
    targetPinyin: input.targetPinyin.slice(0, 300),
    note: 'Evaluasi rekaman audio siswa terlampir dibandingkan dengan targetText dan targetPinyin.',
  });
}

export function buildTutorUserPrompt(input: AiTutorInput): string {
  assertNoStudentPrivacyLeak(input);
  return JSON.stringify({
    promptVersion: PROMPT_VERSION,
    role: input.role || 'siswa',
    hskLevel: input.hskLevel,
    mode: input.mode || 'chat',
    message: input.message.slice(0, MAX_FREE_TEXT_CHARS),
    recentTurns: input.turns.slice(-6),
    contextChunks: input.contextChunks.slice(0, 6).map((c) => ({
      id: c.id,
      title: c.title,
      sourceType: c.sourceType,
      text: c.text.slice(0, 800),
    })),
  });
}

export function buildVisionUserPrompt(input: AiVisionInput): string {
  assertNoStudentPrivacyLeak(input);
  return JSON.stringify({
    promptVersion: PROMPT_VERSION,
    hskLevel: input.hskLevel,
    hintLabel: input.hintLabel ? input.hintLabel.slice(0, 80) : undefined,
    note: 'Identifikasi benda pada foto terlampir dan beri kosakata bahasa Mandarin Sederhana.',
  });
}
