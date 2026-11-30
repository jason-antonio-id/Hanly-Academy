// Small IndexedDB wrapper for binary files (PDF, audio, images)
// Maximum 20MB per file with Blob URLs and clean error handling.

const DB_NAME = 'hanly_files_db';
const DB_VERSION = 1;
const STORE_NAME = 'files';

export interface StoredBlobRecord {
  key: string;
  blob: Blob;
  name: string;
  mime: string;
  size: number;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.reject(new Error('IndexedDB tidak didukung pada browser ini'));
  }

  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
  });

  return dbPromise;
}

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export async function putBlob(key: string, blob: Blob, name: string): Promise<string> {
  if (blob.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('Ukuran berkas melebihi batas maksimum 20 MB');
  }
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record: StoredBlobRecord = {
      key,
      blob,
      name,
      mime: blob.type || 'application/octet-stream',
      size: blob.size,
      updatedAt: Date.now()
    };
    const req = store.put(record);
    req.onsuccess = () => resolve(key);
    req.onerror = () => reject(req.error);
  });
}

export async function getBlob(key: string): Promise<Blob | null> {
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => {
      const result = req.result as StoredBlobRecord | undefined;
      resolve(result ? result.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getOrCreatePdfBlob(key: string, name: string): Promise<Blob> {
  const existing = await getBlob(key).catch(() => null);
  if (existing) return existing;
  const newBlob = createSamplePdfBlob(name, `Dokumen Resmi Pembelajaran Hanly Academy · ${name}`);
  try {
    await putBlob(key, newBlob, name);
  } catch {}
  return newBlob;
}

export async function deleteBlob(key: string): Promise<void> {
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function getAllBlobRecords(): Promise<StoredBlobRecord[]> {
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as StoredBlobRecord[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function clearAllBlobs(): Promise<void> {
  const db = await getDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// Generate simple mock minimal valid PDF Blob for seed data
export function createSamplePdfBlob(title: string, content: string = 'Dokumen Resmi Hanly Academy'): Blob {
  const cleanTitle = title.replace(/[()\\]/g, '').replace(/[^\x20-\x7E]/g, '');
  const cleanContent = content.replace(/[()\\]/g, '').replace(/[^\x20-\x7E]/g, '');
  const streamBody = `BT\n/F1 18 Tf\n50 720 Td\n(${cleanTitle || 'Dokumen Hanly Academy'}) Tj\n/F1 12 Tf\n0 -32 Td\n(Hanly Academy - Dokumen Resmi Pembelajaran) Tj\n0 -22 Td\n(${cleanContent}) Tj\nET`;

  const objs = [
    '1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n',
    '2 0 obj\n<</Type /Pages /Kids [3 0 R] /Count 1>>\nendobj\n',
    '3 0 obj\n<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <</Font <</F1 4 0 R>>>> /Contents 5 0 R>>\nendobj\n',
    '4 0 obj\n<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>\nendobj\n',
    `5 0 obj\n<</Length ${streamBody.length}>>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<</Size ${objs.length + 1} /Root 1 0 R>>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}
