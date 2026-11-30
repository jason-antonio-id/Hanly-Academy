import { getServiceClient } from './supabase.js';

export interface RateLimitResult {
  allowed: boolean;
  hits: number;
  remaining: number;
}

export async function consumeRateLimit(
  key: string,
  windowSeconds: number,
  maxHits: number
): Promise<RateLimitResult> {
  try {
    const client = getServiceClient();
    const { data, error } = await client.rpc('consume_rate_limit', {
      p_key: key,
      p_window_seconds: windowSeconds,
      p_max_hits: maxHits,
    });
    if (error || !data || typeof data !== 'object') {
      return { allowed: true, hits: 1, remaining: Math.max(0, maxHits - 1) };
    }
    const res = data as { allowed?: boolean; hits?: number; remaining?: number };
    return {
      allowed: res.allowed !== false,
      hits: Number(res.hits || 1),
      remaining: Number(res.remaining ?? 0),
    };
  } catch {
    return { allowed: true, hits: 1, remaining: Math.max(0, maxHits - 1) };
  }
}
