import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { hashClientIp, requireAuthUser } from '../_lib/auth.js';
import { getJsonBody, methodNotAllowed, sendJson } from '../_lib/http.js';
import { consumeRateLimit } from '../_lib/rateLimit.js';
import { getServerEnv, getServiceClient } from '../_lib/supabase.js';
import { ClaimTeacherSchema } from '../_lib/validation.js';

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  try {
    if (req.method !== 'POST') {
      methodNotAllowed(res, ['POST']);
      return;
    }

    const user = await requireAuthUser(req, res);
    if (!user) return;

    const ipHash = hashClientIp(req);
    const [userLimit, ipLimit] = await Promise.all([
      consumeRateLimit(`claim-teacher:user:${user.id}`, 900, 5),
      consumeRateLimit(`claim-teacher:ip:${ipHash}`, 900, 10),
    ]);

    if (!userLimit.allowed || !ipLimit.allowed) {
      sendJson(res, 429, {
        ok: false,
        error: 'Terlalu banyak percobaan aktivasi kode undangan. Coba lagi dalam 15 menit.',
      });
      return;
    }

    const parsed = ClaimTeacherSchema.safeParse(getJsonBody(req));
    if (!parsed.success) {
      sendJson(res, 400, { ok: false, error: 'Masukkan kode undangan pengajar yang valid.' });
      return;
    }

    const env = getServerEnv();
    if (!env.teacherInviteCode) {
      sendJson(res, 503, {
        ok: false,
        error: 'TEACHER_INVITE_CODE belum dikonfigurasi pada server.',
      });
      return;
    }

    if (!timingSafeMatch(parsed.data.inviteCode.trim(), env.teacherInviteCode)) {
      sendJson(res, 403, { ok: false, error: 'Kode undangan pengajar tidak cocok.' });
      return;
    }

    const client = getServiceClient();
    const { error } = await client
      .from('profiles')
      .update({ role: 'guru', onboarding_completed: true })
      .eq('id', user.id);

    if (error) {
      sendJson(res, 500, {
        ok: false,
        error: `Gagal memperbarui peran akun menjadi pengajar: ${error.message}`,
      });
      return;
    }

    sendJson(res, 200, { ok: true, role: 'guru' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Terjadi kesalahan internal server.';
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: msg });
    }
  }
}
