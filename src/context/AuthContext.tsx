import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Session, User as SupabaseAuthUser } from '@supabase/supabase-js';
import { User } from '../types';
import { dbActions } from '../store/db';
import { getAccessibilityPrefs, applyAccessibilityPrefs } from '../utils/prefs';
import {
  isSupabaseConfigured,
  requireSupabase,
  supabase,
  translateSupabaseAuthError,
} from '../lib/supabase/client';
import type { Database } from '../lib/supabase/database.types';
import {
  startSupabaseSyncForUser,
  stopSupabaseSyncAndClearCache,
} from '../lib/supabase/repos/syncBridge';
import { clearAllPersistentDrafts } from '../hooks/usePersistentDraft';

type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export interface SignUpParams {
  name: string;
  email: string;
  password: string;
  whatsapp?: string;
  university?: string;
}

export interface OnboardingParams {
  fullName: string;
  whatsapp?: string;
  university?: string;
}

interface AuthContextType {
  user: User | null;
  authLoading: boolean;
  isConfigured: boolean;
  needsOnboarding: boolean;
  signInWithPassword: (email: string, password: string) => Promise<User>;
  signUpWithPassword: (
    params: SignUpParams
  ) => Promise<{ needsEmailConfirmation: boolean; user: User | null }>;
  resendConfirmation: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  signInWithGoogle: (nextPath?: string) => Promise<void>;
  completeOnboarding: (params: OnboardingParams) => Promise<User>;
  refreshProfile: () => Promise<User | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const OAUTH_RETURN_KEY = 'hanly_oauth_return';

export function saveOAuthReturnPath(path: string): void {
  try {
    sessionStorage.setItem(OAUTH_RETURN_KEY, path);
  } catch {
    // ignore storage quota errors
  }
}

export function consumeOAuthReturnPath(): string | null {
  try {
    const val = sessionStorage.getItem(OAUTH_RETURN_KEY);
    if (val) sessionStorage.removeItem(OAUTH_RETURN_KEY);
    return val;
  } catch {
    return null;
  }
}

function buildInitials(name: string, email: string): string {
  const source = (name || email || 'HA').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function mapProfileToUser(profile: ProfileRow | null, authUser: SupabaseAuthUser): User {
  const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
  const fallbackName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    (authUser.email ? authUser.email.split('@')[0] : 'Pengguna');

  const name = profile?.full_name?.trim() || fallbackName;
  const email = profile?.email?.trim() || authUser.email || '';
  const role: 'siswa' | 'guru' = profile?.role === 'guru' ? 'guru' : 'siswa';

  return {
    id: authUser.id,
    studentId: role === 'siswa' ? authUser.id : undefined,
    teacherId: role === 'guru' ? authUser.id : undefined,
    name,
    email,
    role,
    whatsapp: profile?.phone || (typeof meta.whatsapp === 'string' ? meta.whatsapp : ''),
    hskLevel: profile?.hsk_level || '',
    university: profile?.university || '',
    avatarInitials: buildInitials(name, email),
    onboardingCompleted: profile ? profile.onboarding_completed : true,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean>(false);

  const loadUserFromSession = useCallback(async (session: Session | null): Promise<User | null> => {
    if (!session?.user || !supabase) {
      setUser(null);
      setNeedsOnboarding(false);
      return null;
    }

    const authUser = session.user;
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error) {
      // Fall back to auth user with safe siswa default if profile query briefly fails while offline
      const fallback = mapProfileToUser(null, authUser);
      setUser(fallback);
      setNeedsOnboarding(false);
      return fallback;
    }

    const mapped = mapProfileToUser(profile, authUser);
    setUser(mapped);

    const provider = authUser.app_metadata?.provider;
    const isGoogleFirstTime =
      provider === 'google' && profile !== null && profile.onboarding_completed === false;
    setNeedsOnboarding(isGoogleFirstTime);

    if (mapped.role === 'guru') {
      dbActions.updateTeacherProfile({
        id: authUser.id,
        name: mapped.name,
        email: mapped.email,
        phone: mapped.whatsapp || '',
      });
    } else {
      dbActions.registerOrGetStudent({
        id: authUser.id,
        name: mapped.name,
        email: mapped.email,
        whatsapp: mapped.whatsapp,
        univ: mapped.university,
        hskLevel: mapped.hskLevel || '',
      });
    }

    await startSupabaseSyncForUser(mapped).catch(() => {});
    return mapped;
  }, []);

  useEffect(() => {
    const prefs = getAccessibilityPrefs(user?.email || 'guest');
    applyAccessibilityPrefs(prefs);
  }, [user?.email]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        await loadUserFromSession(data.session);
      })
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT') {
        setUser(null);
        setNeedsOnboarding(false);
        void stopSupabaseSyncAndClearCache();
        return;
      }
      void loadUserFromSession(session);
    });

    // Multi-tab sign-out & session change sync
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || !event.key.includes('auth-token')) return;
      if (event.newValue === null) {
        setUser(null);
        setNeedsOnboarding(false);
      } else if (supabase) {
        void supabase.auth.getSession().then(({ data }) => {
          if (mounted) void loadUserFromSession(data.session);
        });
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
      window.removeEventListener('storage', handleStorage);
    };
  }, [loadUserFromSession]);

  const signInWithPassword = async (email: string, password: string): Promise<User> => {
    const client = requireSupabase();
    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await client.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data.session) {
      throw new Error(translateSupabaseAuthError(error));
    }
    const loaded = await loadUserFromSession(data.session);
    if (!loaded) {
      throw new Error('Gagal memuat profil pengguna.');
    }
    return loaded;
  };

  const signUpWithPassword = async (
    params: SignUpParams
  ): Promise<{ needsEmailConfirmation: boolean; user: User | null }> => {
    const client = requireSupabase();
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim();
    const redirectTo = `${window.location.origin}/auth/callback`;

    const { data, error } = await client.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          full_name: cleanName,
          phone: params.whatsapp?.trim() || '',
          university: params.university?.trim() || '',
        },
      },
    });

    if (error) {
      throw new Error(translateSupabaseAuthError(error));
    }

    if (data.session) {
      const loaded = await loadUserFromSession(data.session);
      return { needsEmailConfirmation: false, user: loaded };
    }

    return { needsEmailConfirmation: true, user: null };
  };

  const resendConfirmation = async (email: string): Promise<void> => {
    const client = requireSupabase();
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await client.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      throw new Error(translateSupabaseAuthError(error));
    }
  };

  const sendPasswordReset = async (email: string): Promise<void> => {
    const client = requireSupabase();
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/auth/reset`,
    });
    if (error) {
      throw new Error(translateSupabaseAuthError(error));
    }
  };

  const updatePassword = async (newPassword: string): Promise<void> => {
    const client = requireSupabase();
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(translateSupabaseAuthError(error));
    }
  };

  const signInWithGoogle = async (nextPath?: string): Promise<void> => {
    const client = requireSupabase();
    if (nextPath) {
      saveOAuthReturnPath(nextPath);
    }
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      throw new Error(translateSupabaseAuthError(error));
    }
  };

  const completeOnboarding = async (params: OnboardingParams): Promise<User> => {
    const client = requireSupabase();
    const { data: sessionData } = await client.auth.getSession();
    const authUser = sessionData.session?.user;
    if (!authUser) {
      throw new Error('Sesi autentikasi tidak ditemukan.');
    }

    const { error } = await client
      .from('profiles')
      .update({
        full_name: params.fullName.trim(),
        phone: params.whatsapp?.trim() || '',
        university: params.university?.trim() || '',
        onboarding_completed: true,
      })
      .eq('id', authUser.id);

    if (error) {
      throw new Error(translateSupabaseAuthError(error));
    }

    const updated = await loadUserFromSession(sessionData.session);
    setNeedsOnboarding(false);
    if (!updated) {
      throw new Error('Gagal memperbarui profil.');
    }
    return updated;
  };

  const refreshProfile = async (): Promise<User | null> => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return loadUserFromSession(data.session);
  };

  const logout = async (): Promise<void> => {
    const prevUserId = user?.id;
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    await stopSupabaseSyncAndClearCache();
    clearAllPersistentDrafts(prevUserId);
    setUser(null);
    setNeedsOnboarding(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        isConfigured: isSupabaseConfigured,
        needsOnboarding,
        signInWithPassword,
        signUpWithPassword,
        resendConfirmation,
        sendPasswordReset,
        updatePassword,
        signInWithGoogle,
        completeOnboarding,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
