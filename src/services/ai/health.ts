import type { AiMode } from './types';

export const DEFAULT_AI_MODEL = 'gemini-4-hydrogen';

let serverHealthyCache: boolean | null = null;
let serverHealthModel: string | null = null;
let serverHealthAiEnabled: boolean | null = null;
let serverHealthProbing: Promise<ServerHealthProbeResult> | null = null;

export interface ServerHealthProbeResult {
  configured: boolean;
  ok: boolean;
  aiEnabled: boolean;
  model?: string;
  latencyMs?: number;
  error?: string;
}

export function isAiDemoMode(): boolean {
  return String(import.meta.env?.VITE_DEMO_MODE ?? '').toLowerCase() === 'true';
}

export function isUseServerTtsEnabled(): boolean {
  return !isAiDemoMode() && String(import.meta.env?.VITE_USE_SERVER_TTS ?? '').toLowerCase() === 'true';
}

export function getConfiguredAiModeRaw(): string {
  return isAiDemoMode() ? 'demo' : 'server';
}

export function hasClientDirectKey(): boolean {
  return false;
}

export function isProdDirectGuardBlocked(): boolean {
  return false;
}

export async function probeAiServerHealth(force = false): Promise<ServerHealthProbeResult> {
  if (isAiDemoMode()) {
    serverHealthyCache = true;
    serverHealthAiEnabled = true;
    serverHealthModel = `${DEFAULT_AI_MODEL} (simulasi)`;
    return {
      configured: true,
      ok: true,
      aiEnabled: true,
      model: serverHealthModel,
      latencyMs: 0,
    };
  }
  if (!force && serverHealthProbing) {
    return serverHealthProbing;
  }

  const run = (async (): Promise<ServerHealthProbeResult> => {
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('/api/health', { signal: controller.signal });
      clearTimeout(timer);
      const latencyMs = Date.now() - started;
      if (!res.ok) {
        serverHealthyCache = false;
        return { configured: true, ok: false, aiEnabled: false, latencyMs, error: `HTTP ${res.status}` };
      }
      const ctype = res.headers?.get?.('content-type') || '';
      if (ctype.includes('text/html')) {
        serverHealthyCache = false;
        return { configured: true, ok: false, aiEnabled: false, latencyMs, error: 'HTML fallback returned instead of JSON' };
      }
      const data = (await res.json()) as { ok?: boolean; aiEnabled?: boolean; model?: string };
      const ok = Boolean(data?.ok);
      serverHealthyCache = ok;
      serverHealthAiEnabled = Boolean(data?.aiEnabled);
      serverHealthModel = data?.model || null;
      return {
        configured: true,
        ok,
        aiEnabled: Boolean(data?.aiEnabled),
        model: data?.model,
        latencyMs,
      };
    } catch (err) {
      serverHealthyCache = false;
      return {
        configured: true,
        ok: false,
        aiEnabled: false,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : 'Gagal menghubungi /api/health',
      };
    } finally {
      serverHealthProbing = null;
    }
  })();

  serverHealthProbing = run;
  return run;
}

export function getCachedServerHealth(): { healthy: boolean | null; aiEnabled: boolean | null; model: string | null } {
  return {
    healthy: serverHealthyCache,
    aiEnabled: serverHealthAiEnabled,
    model: serverHealthModel,
  };
}

export function resolveAiMode(): AiMode {
  return 'server';
}
