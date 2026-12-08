import { isSupabaseConfigured, supabase } from '../client';
import { getBlob, getOrCreatePdfBlob, putBlob, deleteBlob } from '../../../utils/idb';
import { isOnlineNow, isUuid } from './shared';

export type PrivateBucket = 'materials' | 'chat-media' | 'class-files' | 'avatars';

interface PendingUploadEntry {
  blobKey: string;
  bucket: PrivateBucket;
  objectPath: string;
  fileName: string;
  mimeType: string;
  ownerId: string;
  classId?: string | null;
  enqueuedAt: number;
}

const PENDING_UPLOADS_KEY = 'hanly.pending_uploads.v1';
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function readPendingUploads(): PendingUploadEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_UPLOADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingUploadEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePendingUploads(items: PendingUploadEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PENDING_UPLOADS_KEY, JSON.stringify(items));
  } catch {}
}

export function sanitizeStorageFileName(name: string): string {
  return (name || 'berkas').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

export function parseBucketAndPath(
  blobKey: string,
  fallbackBucket: PrivateBucket = 'class-files'
): { bucket: PrivateBucket; objectPath: string } {
  const colonIdx = blobKey.indexOf(':');
  if (colonIdx > 0) {
    const maybeBucket = blobKey.slice(0, colonIdx) as PrivateBucket;
    if (
      maybeBucket === 'materials' ||
      maybeBucket === 'chat-media' ||
      maybeBucket === 'class-files' ||
      maybeBucket === 'avatars'
    ) {
      return { bucket: maybeBucket, objectPath: blobKey.slice(colonIdx + 1) };
    }
  }
  return { bucket: fallbackBucket, objectPath: blobKey };
}

async function performUpload(entry: PendingUploadEntry, blob: Blob): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.storage.from(entry.bucket).upload(entry.objectPath, blob, {
    contentType: entry.mimeType || 'application/octet-stream',
    upsert: true,
  });
  if (error) {
    throw new Error(error.message || 'Gagal mengunggah berkas ke penyimpanan.');
  }

  const { error: fileMetaErr } = await supabase.from('files').upsert(
    {
      owner_id: entry.ownerId,
      class_id: entry.classId && isUuid(entry.classId) ? entry.classId : null,
      bucket: entry.bucket,
      object_path: entry.objectPath,
      file_name: entry.fileName,
      mime_type: entry.mimeType || 'application/octet-stream',
      size_bytes: blob.size,
    },
    { onConflict: 'bucket,object_path' }
  );
  if (fileMetaErr) {
    console.warn('File metadata upsert note:', fileMetaErr.message);
  }
}

/**
 * Ensures uploaded attachments in `public.files` have a valid `class_id` set so
 * enrolled students immediately satisfy storage & metadata RLS policies.
 */
export async function linkFilesToClasses(
  attachments: Array<{ blobKey?: string }> | undefined,
  classIds: string[] | undefined
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || !isOnlineNow()) return;
  if (!attachments || attachments.length === 0) return;
  const primaryClassId = (classIds || []).find((cid) => isUuid(cid));
  if (!primaryClassId) return;

  for (const att of attachments) {
    if (!att.blobKey) continue;
    const { bucket, objectPath } = parseBucketAndPath(att.blobKey, 'materials');
    if (!objectPath.includes('/')) continue;
    await supabase
      .from('files')
      .update({ class_id: primaryClassId })
      .eq('bucket', bucket)
      .eq('object_path', objectPath)
      .then(() => undefined, () => undefined);
  }
}

export async function uploadPrivateFile(options: {
  bucket: PrivateBucket;
  blob: Blob;
  fileName: string;
  ownerId: string;
  classId?: string | null;
  customBlobKey?: string;
}): Promise<{ blobKey: string; uploaded: boolean }> {
  const safeName = sanitizeStorageFileName(options.fileName);
  const uniquePrefix =
    typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Date.now().toString(36);
  const objectPath = `${options.ownerId}/${uniquePrefix}_${safeName}`;
  const blobKey = options.customBlobKey || `${options.bucket}:${objectPath}`;

  // Always cache locally in IndexedDB first for instant rendering and offline availability
  await putBlob(blobKey, options.blob, options.fileName);

  if (!isSupabaseConfigured || !supabase || !isUuid(options.ownerId)) {
    return { blobKey, uploaded: false };
  }

  const parsed = parseBucketAndPath(blobKey, options.bucket);
  const entry: PendingUploadEntry = {
    blobKey,
    bucket: parsed.bucket,
    objectPath: parsed.objectPath,
    fileName: options.fileName,
    mimeType: options.blob.type || 'application/octet-stream',
    ownerId: options.ownerId,
    classId: options.classId,
    enqueuedAt: Date.now(),
  };

  if (!isOnlineNow()) {
    const queue = readPendingUploads().filter((q) => q.blobKey !== blobKey);
    queue.push(entry);
    writePendingUploads(queue);
    return { blobKey, uploaded: false };
  }

  try {
    await performUpload(entry, options.blob);
    return { blobKey, uploaded: true };
  } catch {
    const queue = readPendingUploads().filter((q) => q.blobKey !== blobKey);
    queue.push(entry);
    writePendingUploads(queue);
    return { blobKey, uploaded: false };
  }
}

export async function flushPendingStorageUploads(ownerId?: string): Promise<number> {
  if (!isSupabaseConfigured || !supabase || !isOnlineNow()) return 0;
  const queue = readPendingUploads();
  if (queue.length === 0) return 0;

  let flushed = 0;
  const remaining: PendingUploadEntry[] = [];

  for (const entry of queue) {
    if (ownerId && entry.ownerId !== ownerId) {
      remaining.push(entry);
      continue;
    }
    const blob = await getBlob(entry.blobKey).catch(() => null);
    if (!blob) continue; // blob discarded locally
    try {
      await performUpload(entry, blob);
      flushed += 1;
    } catch {
      remaining.push(entry);
    }
  }

  writePendingUploads(remaining);
  return flushed;
}

export async function resolveSignedFileUrl(
  blobKey: string,
  fallbackBucket: PrivateBucket = 'materials'
): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase || !blobKey) return null;
  const cached = signedUrlCache.get(blobKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }
  const { bucket, objectPath } = parseBucketAndPath(blobKey, fallbackBucket);
  if (!objectPath.includes('/')) return null;

  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objectPath, 3600);
  if (error || !data?.signedUrl) return null;

  signedUrlCache.set(blobKey, {
    url: data.signedUrl,
    expiresAt: Date.now() + 50 * 60 * 1000,
  });
  return data.signedUrl;
}

export async function downloadPrivateFileBlob(
  blobKey: string,
  fallbackName = 'dokumen.pdf',
  fallbackBucket: PrivateBucket = 'materials'
): Promise<Blob | null> {
  const localBlob = await getBlob(blobKey).catch(() => null);
  if (localBlob) return localBlob;

  const isRemotePath = blobKey.includes(':') || blobKey.includes('/');

  if (isSupabaseConfigured && supabase && isOnlineNow()) {
    const { bucket, objectPath } = parseBucketAndPath(blobKey, fallbackBucket);
    if (objectPath.includes('/')) {
      const { data, error } = await supabase.storage.from(bucket).download(objectPath);
      if (!error && data) {
        await putBlob(blobKey, data, fallbackName).catch(() => {});
        return data;
      }

      const signedUrl = await resolveSignedFileUrl(blobKey, fallbackBucket).catch(() => null);
      if (signedUrl && typeof fetch !== 'undefined') {
        try {
          const resp = await fetch(signedUrl);
          if (resp.ok) {
            const downloaded = await resp.blob();
            await putBlob(blobKey, downloaded, fallbackName).catch(() => {});
            return downloaded;
          }
        } catch {}
      }
    }
  }

  // Only generate local fallback PDF for standalone non-remote keys, never mask missing remote uploads
  if (!isRemotePath && fallbackName.toLowerCase().endsWith('.pdf')) {
    return getOrCreatePdfBlob(blobKey, fallbackName).catch(() => null);
  }
  return null;
}

export async function deletePrivateFile(
  blobKey: string,
  fallbackBucket: PrivateBucket = 'class-files'
): Promise<void> {
  await deleteBlob(blobKey).catch(() => {});
  const remaining = readPendingUploads().filter((q) => q.blobKey !== blobKey);
  writePendingUploads(remaining);

  if (!isSupabaseConfigured || !supabase || !isOnlineNow()) return;
  const { bucket, objectPath } = parseBucketAndPath(blobKey, fallbackBucket);
  if (!objectPath.includes('/')) return;
  await supabase.storage.from(bucket).remove([objectPath]).catch(() => {});
  await supabase.from('files').delete().eq('bucket', bucket).eq('object_path', objectPath);
}

export async function deleteAllGuruStorageFilesInSupabase(guruId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  if (!guruId) return;

  const { data: fileRows, error: fetchErr } = await supabase
    .from('files')
    .select('bucket, object_path')
    .eq('owner_id', guruId);

  if (fetchErr) {
    throw new Error(`Gagal membaca daftar berkas penyimpanan: ${fetchErr.message}`);
  }

  const pathsByBucket = new Map<PrivateBucket, Set<string>>();
  for (const b of ['materials', 'chat-media', 'class-files', 'avatars'] as PrivateBucket[]) {
    pathsByBucket.set(b, new Set());
  }

  for (const row of fileRows || []) {
    const b = (row.bucket as PrivateBucket) || 'materials';
    if (!pathsByBucket.has(b)) pathsByBucket.set(b, new Set());
    if (row.object_path) pathsByBucket.get(b)!.add(row.object_path);
  }

  // Also list any files directly under <guruId>/ folder in each bucket
  for (const bucket of ['materials', 'chat-media', 'class-files', 'avatars'] as PrivateBucket[]) {
    const { data: listed } = await supabase.storage.from(bucket).list(guruId, { limit: 500 });
    for (const obj of listed || []) {
      if (obj.name && obj.id !== null) {
        pathsByBucket.get(bucket)!.add(`${guruId}/${obj.name}`);
      }
    }
  }

  for (const [bucket, pathSet] of pathsByBucket.entries()) {
    const paths = Array.from(pathSet);
    if (paths.length === 0) continue;
    const { error: removeErr } = await supabase.storage.from(bucket).remove(paths);
    if (removeErr) {
      throw new Error(`Gagal menghapus berkas di bucket ${bucket}: ${removeErr.message}`);
    }
  }

  const { error: delMetaErr } = await supabase.from('files').delete().eq('owner_id', guruId);
  if (delMetaErr) {
    throw new Error(`Gagal menghapus metadata berkas: ${delMetaErr.message}`);
  }

  writePendingUploads([]);
  signedUrlCache.clear();
}
