import { downloadPrivateFileBlob } from '../supabase/repos/storageRepo';
import type { FileAttachment } from '../../store/types';
import { openOfflineDb, STORE_MATERIALS_CACHE, updateOfflineQueueCounts } from './outboxIdb';

export interface OfflineMaterialRecord {
  id: string;
  title: string;
  hanzi: string;
  level: string;
  category: string;
  description: string;
  createdAt: string;
  authorName: string;
  attachments: FileAttachment[];
  savedAt: number;
}

const FALLBACK_KEY = 'hanly.offline.materials.v1';
let memoryMaterials: OfflineMaterialRecord[] = [];

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function readFallback(): OfflineMaterialRecord[] {
  if (typeof localStorage === 'undefined') return memoryMaterials;
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return memoryMaterials;
    const parsed = JSON.parse(raw) as OfflineMaterialRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return memoryMaterials;
  }
}

function writeFallback(items: OfflineMaterialRecord[]): void {
  memoryMaterials = items;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(items));
    } catch {}
  }
  updateOfflineQueueCounts({ cachedMaterialsCount: items.length });
}

export async function listOfflineMaterials(): Promise<OfflineMaterialRecord[]> {
  if (!hasIndexedDb()) {
    const items = readFallback();
    updateOfflineQueueCounts({ cachedMaterialsCount: items.length });
    return items;
  }
  try {
    const db = await openOfflineDb();
    const items = await new Promise<OfflineMaterialRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_MATERIALS_CACHE, 'readonly');
      const req = tx.objectStore(STORE_MATERIALS_CACHE).getAll();
      req.onsuccess = () => resolve((req.result as OfflineMaterialRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    updateOfflineQueueCounts({ cachedMaterialsCount: items.length });
    return items;
  } catch {
    return readFallback();
  }
}

export async function saveMaterialOffline(record: Omit<OfflineMaterialRecord, 'savedAt'>): Promise<void> {
  // Ensure attachment blobs stay cached in IndexedDB as well
  for (const att of record.attachments || []) {
    if (att.blobKey) {
      try {
        await downloadPrivateFileBlob(att.blobKey, att.name, 'materials').catch(() => null);
      } catch {}
    }
  }

  const fullRecord: OfflineMaterialRecord = {
    ...record,
    savedAt: Date.now(),
  };

  const current = readFallback().filter((m) => m.id !== fullRecord.id);
  writeFallback([fullRecord, ...current]);

  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MATERIALS_CACHE, 'readwrite');
      const req = tx.objectStore(STORE_MATERIALS_CACHE).put(fullRecord);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export async function removeMaterialOffline(id: string): Promise<void> {
  const next = readFallback().filter((m) => m.id !== id);
  writeFallback(next);
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MATERIALS_CACHE, 'readwrite');
      const req = tx.objectStore(STORE_MATERIALS_CACHE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export async function clearOfflineMaterialsCache(): Promise<void> {
  writeFallback([]);
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MATERIALS_CACHE, 'readwrite');
      const req = tx.objectStore(STORE_MATERIALS_CACHE).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}
