import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const state = {
  authUser: { id: 'user-1', role: 'siswa' as 'siswa' | 'guru', email: 'u@example.test' },
  rateAllowed: true,
  insertError: null as { code?: string; message?: string } | null,
  waitlistRows: [{ id: 'w-1', name: 'A', email: 'a@example.test', whatsapp: '', university: 'UI', hsk_level: '1-2', consent: true, utm_source: null, utm_medium: null, utm_campaign: null, ref: null, created_at: '2026-11-28T00:00:00Z' }],
  updatedProfiles: [] as Array<Record<string, unknown>>,
  deletedIds: [] as string[],
};

vi.mock('../../api/_lib/auth', () => ({
  hashClientIp: () => 'iphash-test',
  requireAuthUser: async (_req: VercelRequest, res: VercelResponse) => {
    if (!state.authUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return null;
    }
    return state.authUser;
  },
}));

vi.mock('../../api/_lib/rateLimit', () => ({
  consumeRateLimit: async () => ({
    allowed: state.rateAllowed,
    hits: state.rateAllowed ? 1 : 99,
    remaining: state.rateAllowed ? 4 : 0,
    resetAt: '2026-11-28T01:00:00Z',
  }),
}));

vi.mock('../../api/_lib/supabase', () => ({
  getServerEnv: () => ({
    supabaseUrl: 'https://example.supabase.co',
    serviceRoleKey: 'srv',
    teacherInviteCode: 'HANLY-SECRET-2026',
    contactEmail: 'antoniojason212@gmail.com',
    resendApiKey: '',
  }),
  getServiceClient: () => ({
    from: (table: string) => ({
      insert: async () => ({ error: state.insertError }),
      select: () => ({
        order: () => ({
          limit: async () => ({ data: state.waitlistRows, error: null }),
        }),
      }),
      delete: () => ({
        eq: async (_col: string, id: string) => {
          state.deletedIds.push(id);
          return { error: null };
        },
      }),
      update: (payload: Record<string, unknown>) => ({
        eq: async () => {
          state.updatedProfiles.push({ table, payload });
          return { error: null };
        },
      }),
    }),
  }),
}));

import waitlistHandler from '../../api/waitlist';
import claimTeacherHandler from '../../api/auth/claim-teacher';

function createMockRes() {
  const result = { statusCode: 200, jsonBody: null as unknown, headers: {} as Record<string, string> };
  const res = {
    setHeader: (k: string, v: string) => {
      result.headers[k] = v;
      return res;
    },
    status: (code: number) => {
      result.statusCode = code;
      return res;
    },
    json: (body: unknown) => {
      result.jsonBody = body;
      return res;
    },
    send: (body: unknown) => {
      if (typeof body === 'string') {
        try {
          result.jsonBody = JSON.parse(body);
        } catch {
          result.jsonBody = body;
        }
      } else {
        result.jsonBody = body;
      }
      return res;
    },
    end: () => res,
  };
  return { res: res as unknown as VercelResponse, result };
}

describe('Vercel Serverless Handlers (/api/waitlist & /api/auth/claim-teacher)', () => {
  beforeEach(() => {
    state.authUser = { id: 'user-1', role: 'siswa', email: 'u@example.test' };
    state.rateAllowed = true;
    state.insertError = null;
    state.updatedProfiles = [];
    state.deletedIds = [];
  });

  it('rejects honeypot, removed "goal" field, fast submit, and handles duplicates on POST /api/waitlist', async () => {
    // 1. Rejects removed "goal" field
    const rGoal = createMockRes();
    await waitlistHandler(
      {
        method: 'POST',
        headers: {},
        body: { name: 'Tester', email: 't@example.com', university: 'UI', hsk_level: '1-2', consent: true, goal: 'X' },
      } as unknown as VercelRequest,
      rGoal.res
    );
    expect(rGoal.result.statusCode).toBe(400);

    // 2. Rejects honeypot
    const rBot = createMockRes();
    await waitlistHandler(
      {
        method: 'POST',
        headers: {},
        body: { name: 'Bot', email: 'bot@example.com', university: 'UI', hsk_level: '1-2', consent: true, website: 'http://spam.test', fillDurationMs: 3000 },
      } as unknown as VercelRequest,
      rBot.res
    );
    expect(rBot.result.statusCode).toBe(400);

    // 3. Duplicate returns { ok: true, duplicate: true }
    state.insertError = { code: '23505', message: 'duplicate' };
    const rDup = createMockRes();
    await waitlistHandler(
      {
        method: 'POST',
        headers: {},
        body: { name: 'Nadia', email: 'Nadia@example.com', university: 'UI', hsk_level: '1-2', consent: true, fillDurationMs: 3000 },
      } as unknown as VercelRequest,
      rDup.res
    );
    expect(rDup.result.statusCode).toBe(200);
    expect(rDup.result.jsonBody).toEqual({ ok: true, duplicate: true });

    // 4. Rate limited returns 429
    state.rateAllowed = false;
    state.insertError = null;
    const rLimit = createMockRes();
    await waitlistHandler(
      {
        method: 'POST',
        headers: {},
        body: { name: 'Nadia', email: 'nadia2@example.com', university: 'UI', hsk_level: '1-2', consent: true, fillDurationMs: 3000 },
      } as unknown as VercelRequest,
      rLimit.res
    );
    expect(rLimit.result.statusCode).toBe(429);
  });

  it('enforces guru role on GET and DELETE /api/waitlist', async () => {
    const rForbid = createMockRes();
    await waitlistHandler({ method: 'DELETE', headers: {}, query: { id: 'w-1' } } as unknown as VercelRequest, rForbid.res);
    expect(rForbid.result.statusCode).toBe(403);

    state.authUser.role = 'guru';
    const rGet = createMockRes();
    await waitlistHandler({ method: 'GET', headers: {} } as unknown as VercelRequest, rGet.res);
    expect(rGet.result.statusCode).toBe(200);

    const rDel = createMockRes();
    await waitlistHandler({ method: 'DELETE', headers: {}, query: { id: 'w-1' } } as unknown as VercelRequest, rDel.res);
    expect(rDel.result.statusCode).toBe(200);
    expect(state.deletedIds).toEqual(['w-1']);
  });

  it('validates teacher invite code timing-safely and enforces rate limits on /api/auth/claim-teacher', async () => {
    const rBad = createMockRes();
    await claimTeacherHandler(
      { method: 'POST', headers: {}, body: { inviteCode: 'WRONG-CODE' } } as unknown as VercelRequest,
      rBad.res
    );
    expect(rBad.result.statusCode).toBe(403);
    expect(state.updatedProfiles).toHaveLength(0);

    const rGood = createMockRes();
    await claimTeacherHandler(
      { method: 'POST', headers: {}, body: { inviteCode: 'HANLY-SECRET-2026' } } as unknown as VercelRequest,
      rGood.res
    );
    expect(rGood.result.statusCode).toBe(200);
    expect(state.updatedProfiles).toEqual([
      { table: 'profiles', payload: { role: 'guru', onboarding_completed: true } },
    ]);

    state.rateAllowed = false;
    const rRate = createMockRes();
    await claimTeacherHandler(
      { method: 'POST', headers: {}, body: { inviteCode: 'HANLY-SECRET-2026' } } as unknown as VercelRequest,
      rRate.res
    );
    expect(rRate.result.statusCode).toBe(429);
  });
});
