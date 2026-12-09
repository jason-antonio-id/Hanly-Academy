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
  geminiKeyConfigured?: boolean;
  supabaseUrlConfigured?: boolean;
  serviceRoleKeyConfigured?: boolean;
  demoMode?: boolean;
  model?: string;
  modelLite?: string;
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
  if (!force && serverHealthProbing) {
    return serverHealthProbing;
  }

  const run = (async (): Promise<ServerHealthProbeResult> => {
    const started = Date.now();
    const demoFlag = isAiDemoMode();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('/api/health', { signal: controller.signal });
      clearTimeout(timer);
      const latencyMs = Date.now() - started;
      if (!res.ok) {
        serverHealthyCache = demoFlag;
        return {
          configured: true,
          ok: demoFlag,
          aiEnabled: demoFlag,
          demoMode: demoFlag,
          model: demoFlag ? `${DEFAULT_AI_MODEL} (simulasi)` : undefined,
          latencyMs,
          error: `HTTP ${res.status}`,
        };
      }
      const ctype = res.headers?.get?.('content-type') || '';
      if (ctype.includes('text/html')) {
        serverHealthyCache = demoFlag;
        return {
          configured: true,
          ok: demoFlag,
          aiEnabled: demoFlag,
          demoMode: demoFlag,
          model: demoFlag ? `${DEFAULT_AI_MODEL} (simulasi)` : undefined,
          latencyMs,
          error: 'HTML fallback returned instead of JSON',
        };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        aiEnabled?: boolean;
        geminiKeyConfigured?: boolean;
        supabaseUrlConfigured?: boolean;
        serviceRoleKeyConfigured?: boolean;
        demoMode?: boolean;
        model?: string;
        modelLite?: string;
      };
      const ok = demoFlag || Boolean(data?.ok);
      serverHealthyCache = ok;
      serverHealthAiEnabled = Boolean(data?.aiEnabled);
      serverHealthModel = data?.model || null;
      return {
        configured: true,
        ok,
        aiEnabled: Boolean(data?.aiEnabled),
        geminiKeyConfigured: Boolean(data?.geminiKeyConfigured),
        supabaseUrlConfigured: Boolean(data?.supabaseUrlConfigured),
        serviceRoleKeyConfigured: Boolean(data?.serviceRoleKeyConfigured),
        demoMode: demoFlag || Boolean(data?.demoMode),
        model: data?.model || (demoFlag ? `${DEFAULT_AI_MODEL} (simulasi)` : undefined),
        modelLite: data?.modelLite,
        latencyMs,
      };
    } catch (err) {
      serverHealthyCache = demoFlag;
      return {
        configured: true,
        ok: demoFlag,
        aiEnabled: demoFlag,
        demoMode: demoFlag,
        model: demoFlag ? `${DEFAULT_AI_MODEL} (simulasi)` : undefined,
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
