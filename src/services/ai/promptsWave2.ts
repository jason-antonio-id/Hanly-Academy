import { TUTOR_SYSTEM_PROMPT } from '../../lib/xiaoBaoGuard';
import { assertNoStudentPrivacyLeak, MAX_FREE_TEXT_CHARS, PROMPT_VERSION } from './prompts';
import type { AiSpeechInput, AiTutorInput, AiVisionInput } from './wave2Types';

export { TUTOR_SYSTEM_PROMPT };

export const SPEECH_SYSTEM_PROMPT = [
  'Anda adalah pelatih pelafalan bahasa Mandarin (AI Speaking Coach) untuk siswa Indonesia.',
  'Prinsip wajib:',
  '1. Berikan perkiraan skor berupa rentang wajar (estimatedScore: { low, high }, selisih 8-15 poin), BUKAN nilai resmi atau angka pasti tunggal.',
  '2. Sertakan overallConfidence (0..1). Jika audio kurang jelas, bising, atau terlalu pendek, beri overallConfidence < 0.5.',
  '3. Berikan wordMatches per kata/suku kata target (word, pinyin, expectedPinyin, status: "match"|"close"|"miss", note) serta toneFlags singkat.',
  '4. Gunakan kata hati-hati seperti "mungkin", "kemungkinan", "tampaknya" agar tidak menggurui. Sertakan maksimal 3 tips praktis Bahasa Indonesia.',
  '5. Keluarkan HANYA JSON valid sesuai skema.',
].join('\n');

export const VISION_SYSTEM_PROMPT = [
  'Anda adalah asisten pengenal satu benda utama bahasa Mandarin (Foto Kata) untuk siswa Indonesia.',
  'Aturan privasi & keselamatan wajib:',
  '1. Tolak foto HANYA jika wajah/selfie manusia, KTP/SIM/paspor, dokumen rahasia, atau konten tidak pantas menjadi objek UTAMA foto. Tangan yang memegang benda atau latar belakang TIDAK membuat foto ditolak. Jika ditolak, set refused=true, refusalReason="Foto ini tidak bisa diproses. Coba foto benda lain.", hanzi="", pinyin="", meaningId="", confidence=0.',
  '2. Jika foto menampilkan benda sehari-hari (termasuk yang dipegang tangan atau dengan orang/benda di latar), identifikasi SATU benda utama saja dan set refused=false.',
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
  const cleanHint = input.hintLabel ? input.hintLabel.trim().slice(0, 80) : '';
  return cleanHint
    ? `Lihat foto ini. Sebutkan satu benda utama yang paling jelas dan beri kosakata Mandarin Sederhananya (level ${input.hskLevel}). Petunjuk dari siswa: ${cleanHint}.`
    : `Lihat foto ini. Sebutkan satu benda utama yang paling jelas dan beri kosakata Mandarin Sederhananya (level ${input.hskLevel}).`;
}
