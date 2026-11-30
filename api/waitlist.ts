import type { VercelRequest, VercelResponse } from '@vercel/node';
import { hashClientIp, requireAuthUser } from './_lib/auth.js';
import { getJsonBody, methodNotAllowed, sendJson } from './_lib/http.js';
import { consumeRateLimit } from './_lib/rateLimit.js';
import { getServerEnv, getServiceClient } from './_lib/supabase.js';
import { WaitlistRequestSchema } from './_lib/validation.js';

async function sendOptionalResendEmails(params: {
  name: string;
  email: string;
  university: string;
  hskLevel: string;
}): Promise<void> {
  const env = getServerEnv();
  if (!env.resendApiKey) return;

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Hanly Academy <noreply@hanlyacademy.id>',
        to: [env.contactEmail],
        subject: `Pendaftar Waitlist Baru: ${params.name}`,
        text: `Nama: ${params.name}\nEmail: ${params.email}\nUniversitas: ${params.university}\nLevel HSK: ${params.hskLevel}`,
      }),
    });

    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Hanly Academy <noreply@hanlyacademy.id>',
        to: [params.email],
        subject: 'Konfirmasi Waitlist Hanly Academy',
        text: `Halo ${params.name},\n\nTerima kasih telah mendaftar waitlist Hanly Academy (${params.university}, HSK ${params.hskLevel}). Kami akan mengabari Anda saat akses awal dibuka.\n\nSalam hangat,\nTim Hanly Academy`,
      }),
    });
  } catch {
    // Email notification is best-effort after confirmed DB insert
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === 'GET') {
    const user = await requireAuthUser(req, res);
    if (!user) return;
    if (user.role !== 'guru') {
      sendJson(res, 403, { error: 'Hanya pengajar yang dapat melihat daftar waitlist.' });
      return;
    }
    const client = getServiceClient();
    const { data, error } = await client
      .from('waitlist')
      .select('id, name, email, whatsapp, university, hsk_level, consent, utm_source, utm_medium, utm_campaign, ref, created_at')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) {
      sendJson(res, 500, { error: 'Gagal memuat data waitlist.' });
      return;
    }
    sendJson(res, 200, { ok: true, items: data || [] });
    return;
  }

  if (req.method === 'DELETE') {
    const user = await requireAuthUser(req, res);
    if (!user) return;
    if (user.role !== 'guru') {
      sendJson(res, 403, { error: 'Hanya pengajar yang dapat menghapus entri waitlist.' });
      return;
    }
    const rawId =
      typeof req.query?.id === 'string'
        ? req.query.id
        : (getJsonBody(req) as { id?: unknown } | null)?.id;
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id) {
      sendJson(res, 400, { ok: false, error: 'Parameter id waitlist wajib diisi.' });
      return;
    }
    const client = getServiceClient();
    const { error } = await client.from('waitlist').delete().eq('id', id);
    if (error) {
      sendJson(res, 500, { ok: false, error: 'Gagal menghapus entri waitlist.' });
      return;
    }
    sendJson(res, 200, { ok: true, id });
    return;
  }

  if (req.method !== 'POST') {
    methodNotAllowed(res, ['GET', 'POST', 'DELETE']);
    return;
  }

  const body = getJsonBody(req);
  if (!body || typeof body !== 'object') {
    sendJson(res, 400, { ok: false, error: 'Format JSON permintaan tidak valid.' });
    return;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'goal')) {
    sendJson(res, 400, { ok: false, error: 'Kolom tidak dikenal pada formulir waitlist.' });
    return;
  }

  const parsed = WaitlistRequestSchema.safeParse(body);
  if (!parsed.success) {
    sendJson(res, 400, {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Data formulir waitlist belum lengkap atau tidak valid.',
    });
    return;
  }

  const data = parsed.data;
  if (data.website && data.website.trim().length > 0) {
    sendJson(res, 400, { ok: false, error: 'Permintaan ditolak oleh pemeriksaan keamanan formulir.' });
    return;
  }

  const elapsedMs =
    typeof data.fillDurationMs === 'number'
      ? data.fillDurationMs
      : typeof data.startedAt === 'number'
      ? Date.now() - data.startedAt
      : 5000;

  if (elapsedMs < 1000) {
    sendJson(res, 400, { ok: false, error: 'Pengisian formulir terlalu cepat. Silakan kirim ulang.' });
    return;
  }

  const ipHash = hashClientIp(req);
  const limit = await consumeRateLimit(`waitlist:ip:${ipHash}`, 900, 8);
  if (!limit.allowed) {
    sendJson(res, 429, {
      ok: false,
      error: 'Terlalu banyak percobaan pendaftaran. Silakan tunggu beberapa menit.',
    });
    return;
  }

  const normalizedEmail = data.email.trim().toLowerCase();
  try {
    const client = getServiceClient();
    const { error } = await client.from('waitlist').insert({
      name: data.name.trim(),
      email: normalizedEmail,
      whatsapp: data.whatsapp.trim(),
      university: data.university.trim(),
      hsk_level: data.hsk_level.trim(),
      consent: true,
      utm_source: data.utm_source || null,
      utm_medium: data.utm_medium || null,
      utm_campaign: data.utm_campaign || null,
      ref: data.ref || null,
    });

    if (error) {
      if (error.code === '23505') {
        sendJson(res, 200, { ok: true, duplicate: true });
        return;
      }
      sendJson(res, 500, { ok: false, error: 'Gagal menyimpan data waitlist ke database.' });
      return;
    }

    await sendOptionalResendEmails({
      name: data.name.trim(),
      email: normalizedEmail,
      university: data.university.trim(),
      hskLevel: data.hsk_level.trim(),
    });

    sendJson(res, 201, { ok: true, duplicate: false });
  } catch {
    sendJson(res, 500, { ok: false, error: 'Layanan database waitlist belum tersedia.' });
  }
}
