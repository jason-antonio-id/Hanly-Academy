import { supabase } from '../../lib/supabase/client';
import type { MediaMetadata } from '../wave2Types';
import type { MediaRepo } from './types';

function bucketForMediaType(type: MediaMetadata['recordType']): string {
  if (type === 'chat') return 'chat-media';
  if (type === 'material') return 'materials';
  return 'class-files';
}

export const supabaseMediaRepo: MediaRepo = {
  async put(key: string, blob: Blob, metadata: MediaMetadata): Promise<string> {
    if (!supabase) throw new Error('Supabase Storage belum dikonfigurasi.');
    const bucket = bucketForMediaType(metadata.recordType);
    const safeName = (metadata.filename || key).replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectPath = `${metadata.ownerId}/${safeName}`;
    const { error } = await supabase.storage
      .from(bucket)
      .upload(objectPath, blob, { contentType: metadata.contentType, upsert: true });
    if (error) throw new Error(error.message || 'Gagal mengunggah media ke Supabase Storage.');

    await supabase.from('files').upsert(
      {
        owner_id: metadata.ownerId,
        bucket,
        object_path: objectPath,
        file_name: metadata.filename || safeName,
        mime_type: metadata.contentType,
        size_bytes: blob.size,
      },
      { onConflict: 'bucket,object_path' }
    );

    return `${bucket}:${objectPath}`;
  },

  async get(key: string): Promise<{ blob: Blob; metadata?: MediaMetadata } | null> {
    if (!supabase || !key.includes(':')) return null;
    const [bucket, ...rest] = key.split(':');
    const objectPath = rest.join(':');
    const { data, error } = await supabase.storage.from(bucket).download(objectPath);
    if (error || !data) return null;
    return { blob: data };
  },

  async getUrl(key: string): Promise<string | null> {
    if (!supabase) return null;
    if (!key.includes(':')) return null;
    const [bucket, ...rest] = key.split(':');
    const objectPath = rest.join(':');
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objectPath, 3600);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  },

  async remove(key: string): Promise<void> {
    if (!supabase || !key.includes(':')) return;
    const [bucket, ...rest] = key.split(':');
    const objectPath = rest.join(':');
    await supabase.storage.from(bucket).remove([objectPath]);
    await supabase.from('files').delete().eq('bucket', bucket).eq('object_path', objectPath);
  },

  async listMetadata() {
    if (!supabase) return [];
    const { data } = await supabase
      .from('files')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    return (data || []).map((row) => ({
      key: `${row.bucket}:${row.object_path}`,
      metadata: {
        contentType: row.mime_type,
        size: row.size_bytes,
        ownerId: row.owner_id,
        createdAtMs: Date.parse(row.created_at) || Date.now(),
        recordType:
          row.bucket === 'chat-media'
            ? ('chat' as const)
            : row.bucket === 'materials'
            ? ('material' as const)
            : ('speaking' as const),
        filename: row.file_name,
      },
    }));
  },

  async purgeExpired(): Promise<string[]> {
    return [];
  },
};
