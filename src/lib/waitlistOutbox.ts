import { nowDateTimeStr } from './date';

export const WAITLIST_OUTBOX_KEY = 'hanly_waitlist_outbox';

export interface WaitlistPayload {
  name: string;
  email: string;
  whatsapp?: string;
  university: string;
  hsk_level: string;
  consent: boolean;
  website?: string;
  fillDurationMs?: number;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  ref?: string;
  queuedAt?: string;
}

export function readWaitlistOutbox(): WaitlistPayload[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WAITLIST_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WaitlistPayload[]) : [];
  } catch {
    return [];
  }
}

export function enqueueWaitlistOutbox(payload: WaitlistPayload): number {
  if (typeof localStorage === 'undefined') return 0;
  const list = readWaitlistOutbox();
  const normalizedEmail = payload.email.trim().toLowerCase();
  const deduped = list.filter((item) => item.email.trim().toLowerCase() !== normalizedEmail);
  deduped.push({ ...payload, email: normalizedEmail, queuedAt: nowDateTimeStr() });
  try {
    localStorage.setItem(WAITLIST_OUTBOX_KEY, JSON.stringify(deduped));
  } catch {}
  return deduped.length;
}

export async function flushWaitlistOutbox(
  fetcher: typeof fetch = fetch
): Promise<{ sent: number; remaining: number }> {
  if (typeof localStorage === 'undefined') return { sent: 0, remaining: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sent: 0, remaining: readWaitlistOutbox().length };
  }

  const queue = readWaitlistOutbox();
  if (queue.length === 0) return { sent: 0, remaining: 0 };

  const remaining: WaitlistPayload[] = [];
  let sent = 0;

  for (const entry of queue) {
    try {
      const { queuedAt: _queuedAt, ...body } = entry;
      void _queuedAt;
      const res = await fetcher('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body,
          fillDurationMs: Math.max(1500, body.fillDurationMs || 2500),
        }),
      });
      if (res.ok) {
        sent += 1;
      } else if (res.status >= 500) {
        remaining.push(entry);
      }
    } catch {
      remaining.push(entry);
    }
  }

  try {
    if (remaining.length === 0) {
      localStorage.removeItem(WAITLIST_OUTBOX_KEY);
    } else {
      localStorage.setItem(WAITLIST_OUTBOX_KEY, JSON.stringify(remaining));
    }
  } catch {}

  return { sent, remaining: remaining.length };
}
