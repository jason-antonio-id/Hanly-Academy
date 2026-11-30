import type { VercelRequest, VercelResponse } from '@vercel/node';
import { methodNotAllowed, sendJson } from './_lib/http.js';
import { getServerEnv, getServiceClient } from './_lib/supabase.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET') {
    methodNotAllowed(res, ['GET']);
    return;
  }

  const env = getServerEnv();
  let supabaseReachable = false;

  try {
    const client = getServiceClient();
    const { error } = await client.from('profiles').select('id', { head: true, count: 'exact' });
    supabaseReachable = !error;
  } catch {
    supabaseReachable = false;
  }

  sendJson(res, 200, {
    ok: supabaseReachable,
    supabaseReachable,
    aiEnabled: Boolean(env.aiEnabled && env.geminiApiKey),
    teacherInviteConfigured: Boolean(env.teacherInviteCode),
    model: env.geminiModel,
    modelLite: env.geminiModelLite,
    timestamp: new Date().toISOString(),
  });
}
