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

export function getServerEnv(): ServerEnv {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    supabaseUrl,
    supabaseServiceRoleKey,
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim(),
    geminiModelLite: (process.env.GEMINI_MODEL_LITE || 'gemini-3.1-flash-lite').trim(),
    aiEnabled: process.env.AI_ENABLED !== 'false',
    aiSpeechEnabled: process.env.AI_SPEECH_ENABLED !== 'false',
    aiTutorEnabled: process.env.AI_TUTOR_ENABLED !== 'false',
    aiVisionEnabled: process.env.AI_VISION_ENABLED !== 'false',
    aiDailyPerTeacher: Math.max(1, Number(process.env.AI_DAILY_PER_TEACHER || 60)),
    aiDailyPerStudent: Math.max(1, Number(process.env.AI_DAILY_PER_STUDENT || 40)),
    aiDailyPerClass: Math.max(1, Number(process.env.AI_DAILY_PER_CLASS || 250)),
    teacherInviteCode: (process.env.TEACHER_INVITE_CODE || process.env.VITE_TEACHER_INVITE_CODE || '').trim(),
    cronSecret: (process.env.CRON_SECRET || '').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    contactEmail: (process.env.VITE_CONTACT_EMAIL || 'antoniojason212@gmail.com').trim(),
  };
}

let cachedServiceClient: SupabaseClient | null = null;
let cachedKeySignature = '';

export function getServiceClient(): SupabaseClient {
  const env = getServerEnv();
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error('SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi pada server.');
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
