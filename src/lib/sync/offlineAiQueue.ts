import { useSyncExternalStore } from 'react';
import { createUniqueId } from '../id';
import { aiGateway, type AiTutorContextChunk, type AiVisionOutput } from '../../services/ai';
import { dbActions } from '../../store/db';
import { showToast } from '../../utils/toast';
import { openOfflineDb, STORE_AI_QUEUE, updateOfflineQueueCounts } from './outboxIdb';

export const MAX_OFFLINE_TUTOR_PROMPTS = 3;
export const MAX_OFFLINE_MEDIA_ITEMS = 3;
export const MAX_OFFLINE_MEDIA_BYTES = 1024 * 1024; // < 1 MB

export const LAST_OFFLINE_FOTOKATA_KEY = 'hanly.offline.fotokata.last.v1';

export type OfflineAiItemType = 'tutor' | 'speaking' | 'vision';

export interface OfflineAiQueueItem {
  id: string;
  type: OfflineAiItemType;
  createdAt: number;
  payload: Record<string, unknown>;
  blob?: Blob;
  mimeType?: string;
  sizeBytes?: number;
}

let cachedItems: OfflineAiQueueItem[] = [];
const queueListeners = new Set<() => void>();
let flushingQueue = false;

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function notifyQueueListeners(): void {
  updateOfflineQueueCounts({ pendingAiCount: cachedItems.length });
  queueListeners.forEach((l) => l());
}

export function useOfflineAiQueue(): OfflineAiQueueItem[] {
  return useSyncExternalStore(
    (cb) => {
      queueListeners.add(cb);
      return () => queueListeners.delete(cb);
    },
    () => cachedItems,
    () => cachedItems
  );
}

export async function listOfflineAiQueue(): Promise<OfflineAiQueueItem[]> {
  if (!hasIndexedDb()) {
    return [...cachedItems];
  }
  try {
    const db = await openOfflineDb();
    const items = await new Promise<OfflineAiQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_AI_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_AI_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result as OfflineAiQueueItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    items.sort((a, b) => a.createdAt - b.createdAt);
    cachedItems = items;
    notifyQueueListeners();
    return items;
  } catch {
    return [...cachedItems];
  }
}

async function putQueueItem(item: OfflineAiQueueItem): Promise<void> {
  cachedItems = [...cachedItems, item].sort((a, b) => a.createdAt - b.createdAt);
  notifyQueueListeners();
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AI_QUEUE, 'readwrite');
      const req = tx.objectStore(STORE_AI_QUEUE).put(item);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export async function removeOfflineAiQueueItem(id: string): Promise<void> {
  cachedItems = cachedItems.filter((item) => item.id !== id);
  notifyQueueListeners();
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AI_QUEUE, 'readwrite');
      const req = tx.objectStore(STORE_AI_QUEUE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export async function clearOfflineAiQueue(): Promise<void> {
  cachedItems = [];
  notifyQueueListeners();
  if (!hasIndexedDb()) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AI_QUEUE, 'readwrite');
      const req = tx.objectStore(STORE_AI_QUEUE).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

export async function queueOfflineTutorPrompt(payload: {
  sessionId: string;
  ownerId: string;
  role: 'siswa' | 'guru';
  pseudonymId: string;
  classId?: string;
  hskLevel: string;
  message: string;
  mode: 'chat' | 'quiz_me';
  turns: Array<{ role: 'user' | 'assistant'; text: string }>;
  contextChunks: AiTutorContextChunk[];
}): Promise<OfflineAiQueueItem> {
  const current = await listOfflineAiQueue();
  const tutorCount = current.filter((i) => i.type === 'tutor').length;
  if (tutorCount >= MAX_OFFLINE_TUTOR_PROMPTS) {
    throw new Error(`Antrean pesan offline maksimal ${MAX_OFFLINE_TUTOR_PROMPTS} pertanyaan.`);
  }
  const item: OfflineAiQueueItem = {
    id: createUniqueId('aiq'),
    type: 'tutor',
    createdAt: Date.now(),
    payload,
  };
  await putQueueItem(item);
  return item;
}

export async function queueOfflineSpeaking(payload: {
  studentId: string;
  pseudonymId: string;
  classId?: string;
  hskLevel: string;
  targetText: string;
  targetPinyin: string;
  audioBlob: Blob;
}): Promise<OfflineAiQueueItem> {
  if (payload.audioBlob.size >= MAX_OFFLINE_MEDIA_BYTES) {
    throw new Error('Ukuran rekaman audio melebihi batas antrean offline (< 1 MB).');
  }
  const current = await listOfflineAiQueue();
  const mediaCount = current.filter((i) => i.type === 'speaking' || i.type === 'vision').length;
  if (mediaCount >= MAX_OFFLINE_MEDIA_ITEMS) {
    throw new Error(`Antrean media offline maksimal ${MAX_OFFLINE_MEDIA_ITEMS} item.`);
  }
  const item: OfflineAiQueueItem = {
    id: createUniqueId('aiq'),
    type: 'speaking',
    createdAt: Date.now(),
    payload: {
      studentId: payload.studentId,
      pseudonymId: payload.pseudonymId,
      classId: payload.classId,
      hskLevel: payload.hskLevel,
      targetText: payload.targetText,
      targetPinyin: payload.targetPinyin,
    },
    blob: payload.audioBlob,
    mimeType: payload.audioBlob.type || 'audio/webm',
    sizeBytes: payload.audioBlob.size,
  };
  await putQueueItem(item);
  return item;
}

export async function queueOfflineVision(payload: {
  studentId: string;
  pseudonymId: string;
  classId?: string;
  hskLevel: string;
  imageBase64: string;
  mimeType: string;
  hintLabel?: string;
}): Promise<OfflineAiQueueItem> {
  const approxBytes = Math.round((payload.imageBase64.length * 3) / 4);
  if (approxBytes >= MAX_OFFLINE_MEDIA_BYTES) {
    throw new Error('Ukuran foto terkompresi melebihi batas antrean offline (< 1 MB).');
  }
  const current = await listOfflineAiQueue();
  const mediaCount = current.filter((i) => i.type === 'speaking' || i.type === 'vision').length;
  if (mediaCount >= MAX_OFFLINE_MEDIA_ITEMS) {
    throw new Error(`Antrean media offline maksimal ${MAX_OFFLINE_MEDIA_ITEMS} item.`);
  }
  const item: OfflineAiQueueItem = {
    id: createUniqueId('aiq'),
    type: 'vision',
    createdAt: Date.now(),
    payload,
    mimeType: payload.mimeType,
    sizeBytes: approxBytes,
  };
  await putQueueItem(item);
  return item;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const s = String(reader.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.onerror = () => reject(new Error('Gagal membaca blob antrean offline.'));
    reader.readAsDataURL(blob);
  });
}

export async function flushOfflineAiQueue(): Promise<number> {
  if (flushingQueue) return 0;
  const items = await listOfflineAiQueue();
  if (items.length === 0) return 0;
  flushingQueue = true;
  let processed = 0;

  try {
    for (const item of items) {
      try {
        if (item.type === 'tutor') {
          const p = item.payload as {
            sessionId: string;
            ownerId: string;
            role: 'siswa' | 'guru';
            pseudonymId: string;
            classId?: string;
            hskLevel: string;
            message: string;
            mode: 'chat' | 'quiz_me';
            turns: Array<{ role: 'user' | 'assistant'; text: string }>;
            contextChunks: Array<{ id: string; title: string; sourceType: 'lesson' | 'material'; text: string; score: number }>;
          };
          const res = await aiGateway.askTutor(
            {
              pseudonymId: p.pseudonymId,
              role: p.role,
              classId: p.classId,
              hskLevel: p.hskLevel,
              mode: p.mode,
              message: p.message,
              turns: p.turns,
              contextChunks: p.contextChunks,
            },
            { studentId: p.role === 'siswa' ? p.ownerId : undefined }
          );
          dbActions.saveTutorMessage({
            sessionId: p.sessionId,
            ownerId: p.ownerId,
            role: 'assistant',
            text: res.data.answer,
            socraticHint: res.data.socraticHint,
            grounded: res.data.grounded,
            isOffTopic: res.data.isOffTopic,
            topicTag: res.data.topicTag,
          });
          await removeOfflineAiQueueItem(item.id);
          processed++;
        } else if (item.type === 'speaking') {
          const p = item.payload as {
            studentId: string;
            pseudonymId: string;
            classId?: string;
            hskLevel: string;
            targetText: string;
            targetPinyin: string;
          };
          const base64 = item.blob ? await blobToBase64(item.blob) : '';
          const res = await aiGateway.analyzeSpeech(
            {
              classId: p.classId,
              pseudonymId: p.pseudonymId,
              hskLevel: p.hskLevel,
              targetText: p.targetText,
              targetPinyin: p.targetPinyin,
              mimeType: item.mimeType || 'audio/webm',
              audioBase64: base64,
            },
            { studentId: p.studentId }
          );
          dbActions.saveSpeakingPracticeRecord({
            studentId: p.studentId,
            pseudonymId: p.pseudonymId,
            classId: p.classId,
            targetText: p.targetText,
            targetPinyin: p.targetPinyin,
            transcript: res.data.transcriptHanzi || res.data.transcript,
            transcriptPinyin: res.data.transcriptPinyin || res.data.pinyinGuess,
            wordMatches: res.data.wordMatches,
            rangeScore: res.data.estimatedScore || res.data.rangeScore,
            confidence: res.data.overallConfidence ?? res.data.confidence,
            toneFlags: res.data.toneFlags || res.data.toneNotes,
            fluencyNote: res.data.fluencyNote,
            tips: res.data.tips,
            suggestion: res.data.suggestion,
            requestedTeacherReview: false,
          });
          await removeOfflineAiQueueItem(item.id);
          processed++;
        } else if (item.type === 'vision') {
          const p = item.payload as {
            studentId: string;
            pseudonymId: string;
            classId?: string;
            hskLevel: string;
            imageBase64: string;
            mimeType: string;
            hintLabel?: string;
          };
          const res = await aiGateway.analyzePhoto(
            {
              classId: p.classId,
              pseudonymId: p.pseudonymId,
              hskLevel: p.hskLevel,
              imageBase64: p.imageBase64,
              mimeType: p.mimeType,
              hintLabel: p.hintLabel,
            },
            { studentId: p.studentId }
          );
          if (typeof localStorage !== 'undefined') {
            try {
              localStorage.setItem(LAST_OFFLINE_FOTOKATA_KEY, JSON.stringify(res.data));
            } catch {}
          }
          await removeOfflineAiQueueItem(item.id);
          processed++;
          if (!res.data.refused && res.data.hanzi) {
            showToast(`Foto Kata antrean selesai: ${res.data.hanzi} (${res.data.meaningId})`);
          }
        }
      } catch {
        // Leave remaining items if network drops again
        break;
      }
    }
    if (processed > 0) {
      showToast(`${processed} antrean AI offline selesai disinkronkan.`);
    }
  } finally {
    flushingQueue = false;
  }
  return processed;
}

export function readLastOfflineFotoKataResult(): AiVisionOutput | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_OFFLINE_FOTOKATA_KEY);
    if (!raw) return null;
    localStorage.removeItem(LAST_OFFLINE_FOTOKATA_KEY);
    return JSON.parse(raw) as AiVisionOutput;
  } catch {
    return null;
  }
}
