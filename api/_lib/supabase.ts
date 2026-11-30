import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface ServerEnv {
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  geminiApiKey: string;
  geminiModel: string;
  geminiModelLite: string;
  aiEnabled: boolean;
  aiSpeechEnabled: boolean;
  aiTutorEnabled: boolean;
  aiVisionEnabled: boolean;
  aiDailyPerTeacher: number;
  aiDailyPerStudent: number;
  aiDailyPerClass: number;
  teacherInviteCode: string;
  cronSecret: string;
  resendApiKey: string;
  contactEmail: string;
}

function cleanEnv(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getServerEnv(): ServerEnv {
  const supabaseUrl = cleanEnv(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
  const supabaseServiceRoleKey = cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    supabaseUrl,
    supabaseServiceRoleKey,
    geminiApiKey: cleanEnv(process.env.GEMINI_API_KEY),
    geminiModel: cleanEnv(process.env.GEMINI_MODEL) || 'gemini-4-hydrogen',
    geminiModelLite: cleanEnv(process.env.GEMINI_MODEL_LITE) || 'gemini-3.1-flash-lite',
    aiEnabled: process.env.AI_ENABLED !== 'false',
    aiSpeechEnabled: process.env.AI_SPEECH_ENABLED !== 'false',
    aiTutorEnabled: process.env.AI_TUTOR_ENABLED !== 'false',
    aiVisionEnabled: process.env.AI_VISION_ENABLED !== 'false',
    aiDailyPerTeacher: Math.max(1, Number(process.env.AI_DAILY_PER_TEACHER || 60)),
    aiDailyPerStudent: Math.max(1, Number(process.env.AI_DAILY_PER_STUDENT || 40)),
    aiDailyPerClass: Math.max(1, Number(process.env.AI_DAILY_PER_CLASS || 250)),
    teacherInviteCode: cleanEnv(process.env.TEACHER_INVITE_CODE),
    cronSecret: cleanEnv(process.env.CRON_SECRET),
    resendApiKey: cleanEnv(process.env.RESEND_API_KEY),
    contactEmail: cleanEnv(process.env.VITE_CONTACT_EMAIL) || 'antoniojason212@gmail.com',
  };
}

let cachedServiceClient: SupabaseClient | null = null;
let cachedKeySignature = '';

export function getServiceClient(): SupabaseClient {
  const env = getServerEnv();
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi pada server.');
  }
  if (env.supabaseServiceRoleKey.startsWith('sb_publishable_')) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY keliru diisi dengan Publishable/Anon key. Gunakan Secret / service_role key dari Supabase.'
    );
  }
  if (env.supabaseServiceRoleKey.split('.').length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(env.supabaseServiceRoleKey.split('.')[1], 'base64url').toString('utf8')
      ) as { role?: string };
      if (payload.role === 'anon') {
        throw new Error(
          'SUPABASE_SERVICE_ROLE_KEY keliru diisi dengan Anon key. Gunakan service_role / Secret key dari Supabase.'
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('SUPABASE_SERVICE_ROLE_KEY')) throw err;
    }
  }
  const sig = `${env.supabaseUrl}::${env.supabaseServiceRoleKey.slice(0, 8)}`;
  if (!cachedServiceClient || cachedKeySignature !== sig) {
    cachedServiceClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedKeySignature = sig;
  }
  return cachedServiceClient;
}
