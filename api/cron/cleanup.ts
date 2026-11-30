import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { methodNotAllowed, sendJson } from '../_lib/http.js';
import { getServerEnv, getServiceClient } from '../_lib/supabase.js';

function verifyCronBearer(req: VercelRequest, secret: string): boolean {
  if (!secret) return false;
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match?.[1]) return false;
  const bufA = Buffer.from(match[1].trim(), 'utf8');
  const bufB = Buffer.from(secret, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    methodNotAllowed(res, ['GET', 'POST']);
    return;
  }

  const env = getServerEnv();
  if (!verifyCronBearer(req, env.cronSecret)) {
    sendJson(res, 401, { ok: false, error: 'Token cron tidak valid.' });
    return;
  }

  const client = getServiceClient();
  const nowIso = new Date().toISOString();
  const cutoff30dIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  let purgedRateLimits = false;
  let purgedLiveSessions = 0;
  let purgedAudioFiles = 0;

  try {
    const { error: rlErr } = await client.from('rate_limits').delete().lt('expires_at', nowIso);
    purgedRateLimits = !rlErr;

    const { data: oldLives } = await client
      .from('live_sessions')
      .delete()
      .eq('status', 'ended')
      .lt('ended_at', cutoff30dIso)
      .select('id');
    purgedLiveSessions = oldLives?.length || 0;

    const { data: oldAudios } = await client
      .from('files')
      .select('id, bucket, object_path')
      .like('mime_type', 'audio/%')
      .lt('created_at', cutoff30dIso);

    if (oldAudios && oldAudios.length > 0) {
      const byBucket = new Map<string, string[]>();
      for (const row of oldAudios) {
        const list = byBucket.get(row.bucket) || [];
        list.push(row.object_path);
        byBucket.set(row.bucket, list);
      }
      for (const [bucket, paths] of byBucket.entries()) {
        await client.storage.from(bucket).remove(paths).catch(() => {});
      }
      const ids = oldAudios.map((a) => a.id);
      await client.from('files').delete().in('id', ids);
      purgedAudioFiles = ids.length;
    }

    sendJson(res, 200, {
      ok: true,
      purgedRateLimits,
      purgedLiveSessions,
      purgedAudioFiles,
      timestamp: nowIso,
    });
  } catch {
    sendJson(res, 500, { ok: false, error: 'Gagal menjalankan tugas pembersihan terjadwal.' });
  }
}
