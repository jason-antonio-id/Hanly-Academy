import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase/client';
import { SupabaseConfigErrorScreen } from '../components/SystemScreens';
import { Button, Card, FormField, Input } from '../components/ui';
import { Logo } from '../components/Branding';
import { showToast } from '../utils/toast';

export const AuthResetScreen: React.FC = () => {
  const { user, updatePassword, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) {
        setReady(true);
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  if (!isSupabaseConfigured) {
    return <SupabaseConfigErrorScreen />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setErrorMsg('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak sama.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      await updatePassword(password);
      const updated = await refreshProfile();
      showToast('Kata sandi berhasil diperbarui.');
      navigate(updated?.role === 'guru' ? '/guru' : '/siswa', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-4">
      <Card padding="lg" className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Logo size="sm" showSubtext={false} />
          <Link to="/login" className="text-xs font-medium text-primary hover:underline">
            Ke Halaman Masuk
          </Link>
        </div>

        <div className="space-y-1">
          <h1 className="text-lg font-semibold text-ink">Buat Kata Sandi Baru</h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            Masukkan kata sandi baru minimal 8 karakter untuk akun Anda{user?.email ? ` (${user.email})` : ''}.
          </p>
        </div>

        {!ready && !user ? (
          <div className="p-4 rounded-xl bg-canvas border border-line text-xs text-ink-muted space-y-3">
            <p>
              Tautan pemulihan kata sandi tidak ditemukan atau sudah kedaluwarsa. Silakan minta tautan reset baru dari halaman Masuk.
            </p>
            <Button fullWidth onClick={() => navigate('/login')}>
              Kembali ke Halaman Masuk
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div role="alert" className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger text-xs font-medium">
                {errorMsg}
              </div>
            )}
            <FormField label="Kata Sandi Baru" required>
              <Input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
              />
            </FormField>
            <FormField label="Ulangi Kata Sandi Baru" required>
              <Input
                type="password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang kata sandi"
              />
            </FormField>
            <Button type="submit" fullWidth loading={saving} disabled={saving} icon="check">
              Simpan Kata Sandi Baru
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
};
