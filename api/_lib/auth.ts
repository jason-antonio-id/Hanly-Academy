import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getServiceClient } from './supabase.js';
import { sendJson } from './http.js';

export interface VerifiedUser {
  id: string;
  email: string;
  role: 'siswa' | 'guru';
  fullName: string;
}

export function hashClientIp(req: VercelRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  const ip = Array.isArray(fwd)
    ? fwd[0]
    : typeof fwd === 'string'
    ? fwd.split(',')[0].trim()
    : req.socket?.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(ip).digest('hex').slice(0, 24);
}

export async function requireAuthUser(
  req: VercelRequest,
  res: VercelResponse
): Promise<VerifiedUser | null> {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match?.[1]) {
    sendJson(res, 401, { code: 'unapproved_mode', error: 'Token autentikasi diperlukan.', message: 'Token autentikasi diperlukan.' });
    return null;
  }

  try {
    const client = getServiceClient();
    const { data: userRes, error: authErr } = await client.auth.getUser(match[1].trim());
    if (authErr || !userRes.user) {
      sendJson(res, 401, { code: 'unapproved_mode', error: 'Sesi tidak valid atau telah berakhir.', message: 'Sesi tidak valid atau telah berakhir.' });
      return null;
    }

    const { data: profile, error: profErr } = await client
      .from('profiles')
      .select('id, role, full_name, email')
      .eq('id', userRes.user.id)
      .maybeSingle();

    if (profErr) {
      const detail = profErr.message || profErr.code || 'unknown error';
      const msg = `Gagal membaca profil autentikasi: ${detail}`;
      sendJson(res, 500, { code: 'model_error', error: msg, message: msg });
      return null;
    }

    return {
      id: userRes.user.id,
      email: (profile?.email || userRes.user.email || '').toLowerCase(),
      role: profile?.role === 'guru' ? 'guru' : 'siswa',
      fullName: profile?.full_name || '',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memverifikasi sesi server.';
    sendJson(res, 500, { code: 'model_error', error: msg, message: msg });
    return null;
  }
}
