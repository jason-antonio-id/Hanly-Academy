import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSupabaseState = {
  updateResult: { count: 1 as number | null, error: null as { message: string } | null },
  capturedUpdateOptions: undefined as { count?: string } | undefined,
  capturedEqArgs: null as { col: string; val: string } | null,
  selectCalled: false,
};

vi.mock('../lib/supabase/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/supabase/client')>();
  return {
    ...actual,
    supabase: {
      from: () => ({
        update: (_payload: Record<string, unknown>, options?: { count?: string }) => {
          mockSupabaseState.capturedUpdateOptions = options;
          return {
            eq: (col: string, val: string) => {
              mockSupabaseState.capturedEqArgs = { col, val };
              const builder = {
                select: () => {
                  mockSupabaseState.selectCalled = true;
                  throw new Error('BUG: .select() tidak boleh dipanggil setelah soft-delete update');
                },
                then: (
                  onFulfilled?: (val: typeof mockSupabaseState.updateResult) => unknown,
                  onRejected?: (err: unknown) => unknown
                ) => Promise.resolve(mockSupabaseState.updateResult).then(onFulfilled, onRejected),
              };
              return builder;
            },
          };
        },
      }),
    },
  };
});

import { toPgUuid } from '../lib/supabase/repos/shared';
import { softDeleteClassInSupabase } from '../lib/supabase/repos/classesRepo';
import { formatDeleteErrorReason } from '../lib/supabase/repos/syncBridge';

describe('softDeleteClassInSupabase & formatDeleteErrorReason', () => {
  beforeEach(() => {
    mockSupabaseState.selectCalled = false;
    mockSupabaseState.capturedUpdateOptions = undefined;
    mockSupabaseState.capturedEqArgs = null;
    mockSupabaseState.updateResult = { count: 1, error: null };
  });

  it('memakai { count: "exact" } tanpa .select() saat soft delete kelas dan berhasil jika count >= 1', async () => {
    await expect(softDeleteClassInSupabase('cls-1')).resolves.toBeUndefined();
    expect(mockSupabaseState.selectCalled).toBe(false);
    expect(mockSupabaseState.capturedUpdateOptions).toEqual({ count: 'exact' });
    expect(mockSupabaseState.capturedEqArgs).toEqual({ col: 'id', val: toPgUuid('cls-1') });
  });

  it('melempar error spesifik jika 0 baris terpengaruh agar penolakan aturan atau non-pemilik tidak dianggap sukses', async () => {
    mockSupabaseState.updateResult = { count: 0, error: null };
    await expect(softDeleteClassInSupabase('cls-1')).rejects.toThrow(
      'Kelas tidak ditemukan atau Anda bukan pemiliknya.'
    );
  });

  it('mengubah error RLS PostgreSQL menjadi alasan singkat tidak punya izin', async () => {
    mockSupabaseState.updateResult = {
      count: null,
      error: { message: 'new row violates row-level security policy for table "classes"' },
    };
    await expect(softDeleteClassInSupabase('cls-1')).rejects.toThrow(/tidak punya izin/i);

    expect(
      formatDeleteErrorReason(new Error('new row violates row-level security policy'))
    ).toBe('tidak punya izin');
    expect(
      formatDeleteErrorReason(new Error('Kelas tidak ditemukan atau Anda bukan pemiliknya.'))
    ).toBe('kelas tidak ditemukan atau Anda bukan pemiliknya');
  });
});
