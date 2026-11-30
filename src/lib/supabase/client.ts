import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let clientInstance: SupabaseClient<Database> | null = null;

if (isSupabaseConfigured) {
  clientInstance = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
}

export const supabase = clientInstance;

export function requireSupabase(): SupabaseClient<Database> {
  if (!clientInstance) {
    throw new Error(
      'Konfigurasi Supabase belum lengkap. Atur VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY terlebih dahulu.'
    );
  }
  return clientInstance;
}

export async function getAccessToken(): Promise<string> {
  if (!clientInstance) return '';
  try {
    const { data } = await clientInstance.auth.getSession();
    return data.session?.access_token || '';
  } catch {
    return '';
  }
}

export function translateSupabaseAuthError(err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err && 'message' in err
      ? String((err as { message: unknown }).message)
      : String(err || '');
  const lower = msg.toLowerCase();

  if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return 'Email atau kata sandi salah. Periksa kembali dan coba lagi.';
  }
  if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
    return 'Email Anda belum dikonfirmasi. Buka kotak masuk email Anda atau kirim ulang tautan verifikasi.';
  }
  if (lower.includes('already registered') || lower.includes('user already registered')) {
    return 'Alamat email ini sudah terdaftar. Silakan masuk atau gunakan "Lupa kata sandi".';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('over_email_send_rate_limit')) {
    return 'Terlalu banyak percobaan dalam waktu singkat. Mohon tunggu beberapa menit sebelum mencoba lagi.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak_password')) {
    return 'Kata sandi terlalu lemah. Gunakan minimal 8 karakter dengan kombinasi huruf dan angka.';
  }
  if (lower.includes('invalid email')) {
    return 'Format alamat email tidak valid.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Tidak dapat terhubung ke server autentikasi. Periksa koneksi internet Anda.';
  }
  return msg || 'Terjadi kendala autentikasi. Silakan coba lagi.';
}
