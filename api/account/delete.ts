import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuthUser } from '../_lib/auth.js';
import { methodNotAllowed, sendJson } from '../_lib/http.js';
import { getServiceClient } from '../_lib/supabase.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  const user = await requireAuthUser(req, res);
  if (!user) return;

  const client = getServiceClient();

  try {
    const { data: userFiles } = await client
      .from('files')
      .select('bucket, object_path')
      .eq('owner_id', user.id);

    if (userFiles && userFiles.length > 0) {
      const byBucket = new Map<string, string[]>();
      for (const file of userFiles) {
        const list = byBucket.get(file.bucket) || [];
        list.push(file.object_path);
        byBucket.set(file.bucket, list);
      }
      for (const [bucket, paths] of byBucket.entries()) {
        await client.storage.from(bucket).remove(paths).catch(() => {});
      }
    }

    const { error } = await client.auth.admin.deleteUser(user.id);
    if (error) {
      sendJson(res, 500, { ok: false, error: 'Gagal menghapus akun pengguna dari autentikasi.' });
      return;
    }

    sendJson(res, 200, { ok: true });
  } catch {
    sendJson(res, 500, { ok: false, error: 'Terjadi kesalahan saat menghapus akun dan data.' });
  }
}
