import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, useMotionSafe } from '../lib/motion';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../utils/toast';
import { AuthShell } from '../components/AuthShell';
import { SupabaseConfigErrorScreen } from '../components/SystemScreens';
import { Sheet, Button, FormField, Input } from '../components/ui';

interface LocationFromState {
  from?: {
    pathname?: string;
    search?: string;
  };
}

const GoogleIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M21.8 10.23h-.8V10H12v4h5.65c-.82 2.33-3.04 4-5.65 4a6 6 0 1 1 0-12c1.53 0 2.93.58 4 1.52l2.83-2.83A9.96 9.96 0 0 0 12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c5.52 0 10-4.48 10-10 0-.67-.07-1.32-.2-1.77Z"
    />
  </svg>
);

export const LoginScreen: React.FC = () => {
  const {
    user,
    authLoading,
    isConfigured,
    signInWithPassword,
    signInWithGoogle,
    sendPasswordReset,
    resendConfirmation,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const shouldReduceMotion = useMotionSafe();

  const fromLocation = (location.state as LocationFromState | null)?.from;
  const fromPath = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showResend, setShowResend] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const resolvePostLoginTarget = (userRole: 'siswa' | 'guru'): string => {
    if (fromPath) {
      if (
        userRole === 'guru' &&
        (fromPath.startsWith('/guru') || fromPath.startsWith('/bantuan') || fromPath.startsWith('/daftar-pengajar'))
      ) {
        return fromPath;
      }
      if (
        userRole === 'siswa' &&
        (fromPath.startsWith('/siswa') ||
          fromPath.startsWith('/join/') ||
          fromPath.startsWith('/bantuan') ||
          fromPath.startsWith('/daftar-pengajar'))
      ) {
        return fromPath;
      }
    }
    return userRole === 'guru' ? '/guru' : '/siswa';
  };

  useEffect(() => {
    if (!authLoading && user) {
      navigate(resolvePostLoginTarget(user.role || 'siswa'), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user]);

  if (!isConfigured) {
    return <SupabaseConfigErrorScreen />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setAuthError('Masukkan alamat email terlebih dahulu.');
      return;
    }
    if (!password) {
      setAuthError('Masukkan kata sandi akun Anda.');
      return;
    }
    setAuthError('');
    setShowResend(false);
    setIsSubmitting(true);
    try {
      const userSession = await signInWithPassword(email.trim(), password);
      setIsSuccess(true);
      showToast(`Selamat datang kembali, ${userSession.name}!`);
      const target = resolvePostLoginTarget(userSession.role || 'siswa');
      navigate(target, { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk ke akun.';
      setAuthError(msg);
      if (msg.toLowerCase().includes('konfirmasi')) {
        setShowResend(true);
      }
      showToast(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!email.trim()) return;
    try {
      await resendConfirmation(email.trim());
      showToast('Email verifikasi telah dikirim ulang. Periksa kotak masuk atau folder spam.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim ulang email verifikasi.');
    }
  };

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true);
    setAuthError('');
    try {
      await signInWithGoogle(fromPath || undefined);
    } catch (err) {
      setIsGoogleLoading(false);
      const msg = err instanceof Error ? err.message : 'Gagal memulai login Google.';
      setAuthError(msg);
      showToast(msg);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = (resetEmail || email).trim();
    if (!targetEmail) {
      showToast('Masukkan alamat email akun Anda.');
      return;
    }
    setResetSending(true);
    try {
      await sendPasswordReset(targetEmail);
      setResetSent(true);
      showToast('Tautan atur ulang kata sandi telah dikirim ke email Anda.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim tautan atur ulang kata sandi.');
    } finally {
      setResetSending(false);
    }
  };

  return (
    <AuthShell
      activeTab="login"
      heroKicker="Platform Pembelajaran Mandarin Mahasiswa"
      heroTitle={
        <>
          Selamat Datang Kembali <br />
          <span className="text-primary font-chinese font-semibold text-4xl sm:text-5xl tracking-wide inline-block mt-2">
            欢迎回来
          </span>
        </>
      }
      heroSubtitle="Lanjutkan perjalanan belajar Mandarin, latihan kuis HSK interaktif, dan pendampingan kelas bersama pengajar."
      cardTitle="Masuk ke Hanly Academy"
      cardSubtitle="Masuk dengan akun terdaftar untuk mengakses kelas, materi, dan evaluasi belajar."
    >
      <div className="space-y-4">
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={isGoogleLoading || isSubmitting}
          className="w-full min-h-[48px] px-4 rounded-lg bg-surface border border-line hover:border-line-strong text-ink font-medium text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
        >
          <GoogleIcon />
          <span>{isGoogleLoading ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}</span>
        </button>

        <div className="flex items-center gap-3 text-xs text-ink-subtle">
          <div className="h-px bg-line flex-1" />
          <span>atau masuk dengan email</span>
          <div className="h-px bg-line flex-1" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {authError && (
            <div role="alert" className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger text-xs font-medium space-y-2">
              <p>{authError}</p>
              {showResend && (
                <button
                  type="button"
                  onClick={handleResendConfirmation}
                  className="text-xs font-semibold underline text-primary cursor-pointer"
                >
                  Kirim ulang email konfirmasi
                </button>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink" htmlFor="email">
              Alamat Email
            </label>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3.5 text-ink-subtle pointer-events-none text-[18px]">
                mail
              </span>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@kampus.ac.id"
                className="w-full h-12 pl-10 pr-4 rounded-lg bg-canvas border border-line text-ink text-base sm:text-sm placeholder:text-ink-subtle focus:bg-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-ink" htmlFor="password">
                Kata Sandi
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetEmail(email);
                  setResetSent(false);
                  setResetOpen(true);
                }}
                className="text-xs font-medium text-primary hover:underline cursor-pointer"
              >
                Lupa kata sandi?
              </button>
            </div>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3.5 text-ink-subtle pointer-events-none text-[18px]">
                lock
              </span>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="w-full h-12 pl-10 pr-12 rounded-lg bg-canvas border border-line text-ink text-base sm:text-sm placeholder:text-ink-subtle focus:bg-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label="Tampilkan atau sembunyikan kata sandi"
                className="absolute right-1 min-w-[44px] min-h-[44px] flex items-center justify-center text-ink-muted hover:text-ink rounded-lg cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          <motion.button
            whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
            type="submit"
            disabled={isSubmitting || isGoogleLoading}
            className="w-full h-12 mt-1 rounded-lg bg-primary hover:bg-primary-dark text-surface font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-70"
          >
            {isSubmitting ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-surface/30 border-t-surface rounded-full animate-spin" />
                <span>Memverifikasi...</span>
              </span>
            ) : isSuccess ? (
              <span className="inline-flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">check_circle</span>
                <span>Berhasil Masuk!</span>
              </span>
            ) : (
              <>
                <span>Masuk Sekarang</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </>
            )}
          </motion.button>
        </form>

        <div className="pt-3 border-t border-line text-center">
          <Link
            to="/daftar-pengajar"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-primary transition-colors min-h-[40px]"
          >
            <span className="material-symbols-outlined text-[16px]">school</span>
            <span>Masuk sebagai Pengajar / Laoshi</span>
          </Link>
        </div>
      </div>

      <Sheet
        isOpen={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Atur Ulang Kata Sandi"
        subtitle="Masukkan email terdaftar untuk menerima tautan pemulihan kata sandi."
      >
        {resetSent ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-success-soft border border-success-border text-xs text-ink space-y-1">
              <p className="font-semibold text-success">Tautan Pemulihan Terkirim</p>
              <p className="text-ink-muted">
                Periksa kotak masuk email <strong>{resetEmail || email}</strong> dan ikuti tautan untuk membuat kata sandi baru.
              </p>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setResetOpen(false)}>Tutup</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <FormField label="Alamat Email Terdaftar" required>
              <Input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="nama@kampus.ac.id"
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setResetOpen(false)}>
                Batal
              </Button>
              <Button type="submit" loading={resetSending} disabled={resetSending} icon="send">
                Kirim Tautan Reset
              </Button>
            </div>
          </form>
        )}
      </Sheet>
    </AuthShell>
  );
};
