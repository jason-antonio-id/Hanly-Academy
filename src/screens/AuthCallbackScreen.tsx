import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { consumeOAuthReturnPath, useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase, translateSupabaseAuthError } from '../lib/supabase/client';
import { LoadingScreen, SupabaseConfigErrorScreen } from '../components/SystemScreens';
import { Button, Card } from '../components/ui';
import { Logo } from '../components/Branding';

export const AuthCallbackScreen: React.FC = () => {
  const { refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let active = true;
    const client = supabase;
    const handleCallback = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const errDesc = params.get('error_description') || params.get('error');
        if (errDesc) {
          throw new Error(translateSupabaseAuthError(errDesc));
        }

        const code = params.get('code');
        if (code) {
          const { error } = await client.auth.exchangeCodeForSession(code);
          if (error) {
            throw new Error(translateSupabaseAuthError(error));
          }
        }

        const profileUser = await refreshProfile();
        if (!active) return;

        if (!profileUser) {
          navigate('/login', { replace: true });
          return;
        }

        const returnPath = consumeOAuthReturnPath();
        if (returnPath && returnPath.startsWith('/')) {
          navigate(returnPath, { replace: true });
          return;
        }

        navigate(profileUser.role === 'guru' ? '/guru' : '/siswa', { replace: true });
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menyelesaikan autentikasi.');
      }
    };

    void handleCallback();
    return () => {
      active = false;
    };
  }, [navigate, refreshProfile]);

  if (!isConfiguredCheck()) {
    return <SupabaseConfigErrorScreen />;
  }

  if (errorMsg) {
    return (
      <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-4">
        <Card padding="lg" className="w-full max-w-md space-y-4 text-center">
          <div className="flex justify-center">
            <Logo size="md" showSubtext={false} />
          </div>
          <div className="w-12 h-12 rounded-xl bg-danger-soft text-danger border border-danger-border flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-[22px]">error_outline</span>
          </div>
          <h1 className="text-lg font-semibold text-ink">Autentikasi Gagal</h1>
          <p className="text-xs text-ink-muted leading-relaxed">{errorMsg}</p>
          <Button fullWidth onClick={() => navigate('/login', { replace: true })}>
            Kembali ke Halaman Masuk
          </Button>
        </Card>
      </div>
    );
  }

  return <LoadingScreen message="Menyelesaikan proses masuk akun Anda..." />;
};

function isConfiguredCheck(): boolean {
  return isSupabaseConfigured;
}
