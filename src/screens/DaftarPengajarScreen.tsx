import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getAccessToken } from '../lib/supabase/client';
import { AuthShell } from '../components/AuthShell';
import { SupabaseConfigErrorScreen } from '../components/SystemScreens';
import { Button, FormField, Input } from '../components/ui';
import { showToast } from '../utils/toast';
import { GoogleIcon } from '../config/socialIcons';

export const DaftarPengajarScreen: React.FC = () => {
  const {
    user,
    isConfigured,
    signInWithPassword,
    signUpWithPassword,
    signInWithGoogle,
    refreshProfile,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState('');

  useEffect(() => {
    if (user?.role === 'guru') {
      navigate('/guru', { replace: true });
    }
  }, [user, navigate]);

  if (!isConfigured) {
    return <SupabaseConfigErrorScreen />;
  }

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const logged = await signInWithPassword(email.trim(), password);
        if (logged.role === 'guru') {
          navigate('/guru', { replace: true });
        }
      } else {
        if (!name.trim()) throw new Error('Nama lengkap wajib diisi.');
        if (password.length < 8) throw new Error('Kata sandi minimal 8 karakter.');
        const res = await signUpWithPassword({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (res.needsEmailConfirmation) {
          setConfirmationEmail(email.trim().toLowerCase());
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses autentikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaimTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) {
      setErrorMsg('Masukkan kode undangan pengajar terlebih dahulu.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        throw new Error('Sesi akun tidak aktif. Silakan masuk kembali.');
      }
      const res = await fetch('/api/auth/claim-teacher', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ inviteCode: inviteCode.trim() }),
      });
      const rawText = await res.text();
      let payload: { ok?: boolean; error?: string; message?: string } = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
      } catch {
        const snippet = rawText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
        throw new Error(
          `Endpoint /api/auth/claim-teacher tidak merespons JSON (HTTP ${res.status})${snippet ? `: ${snippet}` : '.'}`
        );
      }
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || payload.message || `Aktivasi gagal (HTTP ${res.status}).`);
      }

      const updated = await refreshProfile();
      showToast('Akun pengajar berhasil diaktifkan!');
      if (updated?.role === 'guru') {
        navigate('/guru', { replace: true });
      } else {
        navigate('/guru', { replace: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengaktifkan akses pengajar.';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      activeTab="login"
      heroKicker="Portal Aktivasi Pengajar Hanly Academy"
      heroTitle={
        <>
          Portal Pengajar &amp; Laoshi <br />
          <span className="text-primary font-chinese font-semibold text-4xl sm:text-5xl tracking-wide inline-block mt-2">
            老师入口
          </span>
        </>
      }
      heroSubtitle="Aktifkan akun Anda sebagai pengajar menggunakan kode undangan resmi Hanly Academy untuk mengelola kelas dan kurikulum."
      cardTitle="Aktivasi Akun Pengajar"
      cardSubtitle={
        user
          ? 'Masukkan kode undangan pengajar resmi untuk membuka akses Portal Guru.'
          : 'Masuk atau daftar akun terlebih dahulu, lalu masukkan kode undangan pengajar.'
      }
    >
      {confirmationEmail ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-success-soft border border-success-border text-xs space-y-1">
            <p className="font-semibold text-success">Konfirmasi Email Terkirim</p>
            <p className="text-ink-muted">
              Verifikasi email <strong>{confirmationEmail}</strong> melalui tautan di kotak masuk Anda, lalu kembali ke halaman ini untuk memasukkan kode undangan pengajar.
            </p>
          </div>
          <Button fullWidth onClick={() => setConfirmationEmail('')}>
            Sudah Verifikasi, Masuk Sekarang
          </Button>
        </div>
      ) : user ? (
        <form onSubmit={handleClaimTeacher} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-canvas border border-line text-xs flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-ink-muted">Masuk sebagai:</p>
              <p className="font-semibold text-ink truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="text-xs font-medium text-primary hover:underline cursor-pointer shrink-0"
            >
              Ganti akun
            </button>
          </div>

          {errorMsg && (
            <div role="alert" className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger text-xs font-medium">
              {errorMsg}
            </div>
          )}

          <FormField
            label="Kode Undangan Pengajar"
            required
            hint="Diperoleh dari administrator Hanly Academy."
          >
            <Input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Masukkan kode undangan pengajar"
              required
            />
          </FormField>

          <Button type="submit" fullWidth loading={submitting} disabled={submitting} icon="verified_user">
            Aktifkan Akses Pengajar
          </Button>

          <div className="text-center pt-1">
            <Link to="/siswa" className="text-xs text-ink-muted hover:text-primary">
              Kembali ke Portal Siswa
            </Link>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 p-1 rounded-lg bg-canvas border border-line text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
              className={`flex-1 py-2 rounded-md font-medium cursor-pointer ${
                mode === 'login' ? 'bg-surface text-primary border border-line' : 'text-ink-muted'
              }`}
            >
              Sudah Punya Akun
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg('');
              }}
              className={`flex-1 py-2 rounded-md font-medium cursor-pointer ${
                mode === 'signup' ? 'bg-surface text-primary border border-line' : 'text-ink-muted'
              }`}
            >
              Daftar Akun Baru
            </button>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void signInWithGoogle('/daftar-pengajar')}
            className="w-full min-h-[48px] px-4 rounded-lg bg-surface border border-line hover:border-line-strong text-ink font-medium text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <GoogleIcon />
            <span>Lanjutkan dengan Google</span>
          </button>

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            {errorMsg && (
              <div role="alert" className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {mode === 'signup' && (
              <FormField label="Nama Lengkap" required>
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama lengkap pengajar"
                  required
                />
              </FormField>
            )}

            <FormField label="Alamat Email" required>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="pengajar@hanly.id"
                required
              />
            </FormField>

            <FormField label="Kata Sandi" required>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                required
              />
            </FormField>

            <Button type="submit" fullWidth loading={submitting} disabled={submitting}>
              {mode === 'login' ? 'Masuk & Lanjut Aktivasi' : 'Daftar & Lanjut Aktivasi'}
            </Button>
          </form>
        </div>
      )}
    </AuthShell>
  );
};
