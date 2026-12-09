import type { VercelRequest, VercelResponse } from '@vercel/node';
import { methodNotAllowed, sendJson } from './_lib/http.js';
import { getServerEnv, getServiceClient } from './_lib/supabase.js';

function isServiceRoleKeyValid(key: string): boolean {
  if (!key || key.startsWith('sb_publishable_')) return false;
  if (key.split('.').length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(key.split('.')[1], 'base64url').toString('utf8')
      ) as { role?: string };
      if (payload.role === 'anon') return false;
    } catch {
      return true;
    }
  }
  return true;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') {
    methodNotAllowed(res, ['GET']);
    return;
  }

  const env = getServerEnv();
  const geminiKeyConfigured = Boolean(env.geminiApiKey);
  const supabaseUrlConfigured = Boolean(env.supabaseUrl);
  const serviceRoleKeyConfigured = isServiceRoleKeyValid(env.supabaseServiceRoleKey);
  const demoMode = String(process.env.VITE_DEMO_MODE ?? '').toLowerCase() === 'true';

  let supabaseReachable = false;
  let supabaseError: string | null = null;

  try {
    const client = getServiceClient();
    const { error } = await client.from('profiles').select('id', { head: true, count: 'exact' });
    supabaseReachable = !error;
    supabaseError = error ? error.message : null;
  } catch (err) {
    supabaseReachable = false;
    supabaseError = err instanceof Error ? err.message : 'Unknown Supabase error';
  }

  sendJson(res, 200, {
    ok: supabaseReachable,
    supabaseReachable,
    ...(supabaseError ? { supabaseError } : {}),
    aiEnabled: Boolean(env.aiEnabled && env.geminiApiKey),
    geminiKeyConfigured,
    supabaseUrlConfigured,
    serviceRoleKeyConfigured,
    demoMode,
    teacherInviteConfigured: Boolean(env.teacherInviteCode),
    model: env.geminiModel,
    modelLite: env.geminiModelLite,
    timestamp: new Date().toISOString(),
  });
}
