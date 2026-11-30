import { isSupabaseConfigured } from '../../lib/supabase/client';
import { localLiveRepo, localMediaRepo } from './localLiveRepo';
import { supabaseLiveRepo } from './supabaseLiveRepo';
import { supabaseMediaRepo } from './supabaseMediaRepo';
import type { LiveRepo, MediaRepo } from './types';

export type BackendMode = 'local' | 'supabase';

export function resolveBackendMode(): BackendMode {
  return isSupabaseConfigured ? 'supabase' : 'local';
}

export function getLiveRepo(forced?: BackendMode): LiveRepo {
  const mode = forced || resolveBackendMode();
  return mode === 'supabase' ? supabaseLiveRepo : localLiveRepo;
}

export function getMediaRepo(forced?: BackendMode): MediaRepo {
  const mode = forced || resolveBackendMode();
  return mode === 'supabase' ? supabaseMediaRepo : localMediaRepo;
}

export * from './types';
export * from './utils';
export * from './localLiveRepo';
export * from './supabaseLiveRepo';
export * from './supabaseMediaRepo';
export * from './hooks';
