import type { AiCacheEntry, AiFeatureKind } from '../../store/types';
import { getDbSnapshot, persistDb } from '../../store/persistence';
import { nowDateTimeStr } from '../../lib/date';

function stableStringify(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map((item) => stableStringify(item)).join(',')}]`;
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/**
 * Deterministic 32-bit FNV-1a + DJB2 combined hex hash string (no Node crypto dependency).
 */
export function deterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2, 33) ^ ch;
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildAiCacheKey(feature: AiFeatureKind, normalizedInput: unknown, model: string): string {
  const payload = `${feature}|${model}|${stableStringify(normalizedInput)}`;
  return `aicache-${feature}-${deterministicHash(payload)}`;
}

export function getCachedAiResult<T>(key: string): AiCacheEntry | undefined {
  const db = getDbSnapshot();
  const list = db.aiCache || [];
  return list.find((c) => c.key === key) as (AiCacheEntry & { output: T }) | undefined;
}

export function findLatestCachedByFeature<T>(feature: AiFeatureKind): (AiCacheEntry & { output: T }) | undefined {
  const db = getDbSnapshot();
  const list = db.aiCache || [];
  return list.find((c) => c.feature === feature) as (AiCacheEntry & { output: T }) | undefined;
}

export function saveCachedAiResult(
  key: string,
  feature: AiFeatureKind,
  model: string,
  output: unknown
): void {
  const db = getDbSnapshot();
  const existing = db.aiCache || [];
  const nextEntry: AiCacheEntry = {
    key,
    feature,
    model,
    output,
    createdAt: nowDateTimeStr(),
  };
  const filtered = existing.filter((c) => c.key !== key);
  const nextCache = [nextEntry, ...filtered].slice(0, 40);
  persistDb({ ...db, aiCache: nextCache });
}
