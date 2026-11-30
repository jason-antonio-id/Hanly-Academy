import { z } from 'zod';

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

export function findForbiddenPrivacyKey(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const hit = findForbiddenPrivacyKey(item);
      if (hit) return hit;
    }
    return null;
  }
  const obj = payload as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_PRIVACY_KEYS.has(key.toLowerCase())) {
      return key;
    }
    const nested = findForbiddenPrivacyKey(obj[key]);
    if (nested) return nested;
  }
  return null;
}

export const WaitlistRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    whatsapp: z.string().trim().max(40).optional().default(''),
    university: z.string().trim().min(2).max(160),
    hsk_level: z.string().trim().min(1).max(40),
    consent: z.literal(true),
    utm_source: z.string().trim().max(80).optional().nullable(),
    utm_medium: z.string().trim().max(80).optional().nullable(),
    utm_campaign: z.string().trim().max(80).optional().nullable(),
    ref: z.string().trim().max(120).optional().nullable(),
    website: z.string().optional().default(''),
    startedAt: z.number().optional(),
    fillDurationMs: z.number().optional(),
  })
  .strict();

export const ClaimTeacherSchema = z.object({
  inviteCode: z.string().trim().min(4).max(120),
});

export const LessonRequestSchema = z.object({
  topic: z.string().trim().min(1).max(300),
  hskLevel: z.string().trim().min(1).max(32),
  educationLevel: z.string().trim().max(32).optional(),
  durationMinutes: z.number().min(15).max(240).optional(),
  teachingStyle: z.string().trim().max(120).optional(),
  focusSkills: z.array(z.string().max(48)).max(10).optional(),
  sourceNotes: z.string().max(6000).optional(),
  language: z.enum(['Indonesia', 'Bilingual']).optional(),
  refine: z.record(z.string(), z.unknown()).optional(),
});

export const QuestionsRequestSchema = z.object({
  topic: z.string().trim().min(1).max(300),
  hskLevel: z.string().trim().min(1).max(32),
  educationLevel: z.string().trim().max(32).optional(),
  count: z.number().int().min(1).max(20),
  sections: z.array(z.enum(['Mendengar', 'Membaca', 'Menulis'])).min(1).max(3),
  allowedKinds: z.array(z.string()).min(1).max(6).optional(),
  difficultyMix: z
    .object({
      easy: z.number().min(0).max(100),
      medium: z.number().min(0).max(100),
      hard: z.number().min(0).max(100),
    })
    .optional(),
  includePinyin: z.boolean().optional(),
  includeExplanation: z.boolean().optional(),
  existingStems: z.array(z.string()).max(30).optional(),
  sourceMaterialText: z.string().max(6000).optional(),
  language: z.enum(['Indonesia', 'Bilingual']).optional(),
});

export const ReviewRequestSchema = z.object({
  hskLevel: z.string().trim().min(1).max(32),
  educationLevel: z.string().trim().max(32).optional(),
  questions: z.array(z.record(z.string(), z.unknown())).min(1).max(25),
});

export const SpeechRequestSchema = z.object({
  pseudonymId: z.string().trim().min(1).max(64),
  classId: z.string().trim().max(64).optional(),
  hskLevel: z.string().trim().min(1).max(32),
  targetText: z.string().trim().min(1).max(300),
  targetPinyin: z.string().trim().max(300).default(''),
  audioBase64: z.string().max(1_500_000).default(''),
  mimeType: z.string().trim().max(64).default('audio/webm'),
});

export const VisionRequestSchema = z.object({
  pseudonymId: z.string().trim().min(1).max(64),
  classId: z.string().trim().max(64).optional(),
  hskLevel: z.string().trim().min(1).max(32).default('HSK 2'),
  imageBase64: z.string().max(2_500_000).default(''),
  mimeType: z
    .string()
    .trim()
    .max(64)
    .refine((m) => !m || m.startsWith('image/'), { message: 'Format gambar tidak valid.' })
    .default('image/jpeg'),
  hintLabel: z.string().trim().max(80).optional(),
});

export const ChatRequestSchema = z.object({
  pseudonymId: z.string().trim().min(1).max(64),
  role: z.enum(['siswa', 'guru']).default('siswa'),
  classId: z.string().trim().max(64).optional(),
  hskLevel: z.string().trim().max(32).default('HSK 3'),
  message: z.string().trim().min(1).max(2000),
  mode: z.enum(['chat', 'quiz_me']).default('chat'),
  stream: z.boolean().default(false),
  turns: z
    .array(
      z.object({
        role: z.enum(['siswa', 'tutor', 'guru', 'user', 'assistant']),
        text: z.string().max(2000),
      })
    )
    .max(12)
    .default([]),
  contextChunks: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        sourceType: z.enum(['lesson', 'material']),
        text: z.string().max(1000),
      })
    )
    .max(6)
    .default([]),
});

export const ChatTitleRequestSchema = z.object({
  firstMessage: z.string().trim().min(1).max(400),
  role: z.enum(['siswa', 'guru']).default('siswa'),
});
