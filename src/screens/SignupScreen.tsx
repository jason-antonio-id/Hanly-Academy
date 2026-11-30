import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useMotionSafe } from '../lib/motion';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../utils/toast';
import { AuthShell } from '../components/AuthShell';
import { BRAND } from '../config/brand';
import { PrivacyPolicySheet } from '../components/PrivacyPolicySheet';
import { SupabaseConfigErrorScreen } from '../components/SystemScreens';
import { Button } from '../components/ui';

const GoogleIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M21.8 10.23h-.8V10H12v4h5.65c-.82 2.33-3.04 4-5.65 4a6 6 0 1 1 0-12c1.53 0 2.93.58 4 1.52l2.83-2.83A9.96 9.96 0 0 0 12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c5.52 0 10-4.48 10-10 0-.67-.07-1.32-.2-1.77Z"
    />
  </svg>
);

export const SignupScreen: React.FC = () => {
  const {
    user,
    authLoading,
    isConfigured,
    signUpWithPassword,
    signInWithGoogle,
    resendConfirmation,
  } = useAuth();
  const navigate = useNavigate();
  const shouldReduceMotion = useMotionSafe();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [terms, setTerms] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState('');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!authLoading && user) {
      navigate(user.role === 'guru' ? '/guru' : '/siswa', { replace: true });
    }
  }, [authLoading, user, navigate]);

  if (!isConfigured) {
    return <SupabaseConfigErrorScreen />;
  }

  const getPasswordStrength = () => {
    if (!password) return { score: 0, label: 'Lemah', color: 'bg-danger' };
    let score = 0;
    if (password.length >= 8) score++;
    if (/\d/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;

    if (score <= 1) return { score: 1, label: 'Lemah', color: 'bg-danger' };
    if (score <= 3) return { score: 2, label: 'Sedang', color: 'bg-warning' };
    return { score: 3, label: 'Kuat', color: 'bg-success' };
  };

  const strength = getPasswordStrength();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Masukkan nama lengkap Anda.');
      return;
    }
    if (!email.trim()) {
      setFormError('Masukkan alamat email yang valid.');
      return;
    }
    if (password.length < 8) {
      setFormError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (!terms) {
      setFormError('Harap setujui Ketentuan Layanan & Kebijakan Privasi untuk melanjutkan.');
      return;
    }
    setFormError('');
    setIsSubmitting(true);

    try {
      const result = await signUpWithPassword({
        name: name.trim(),
        email: email.trim(),
        whatsapp: whatsapp.trim() || undefined,
        password,
      });

      if (result.needsEmailConfirmation) {
        setConfirmationEmail(email.trim().toLowerCase());
        showToast('Pendaftaran berhasil! Periksa email Anda untuk verifikasi.');
      } else if (result.user) {
        showToast(`Akun berhasil dibuat! Selamat datang, ${result.user.name}`);
        navigate('/siswa', { replace: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mendaftarkan akun.';
      setFormError(msg);
      showToast(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignup = async () => {
    setIsGoogleLoading(true);
    setFormError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setIsGoogleLoading(false);
      const msg = err instanceof Error ? err.message : 'Gagal memulai pendaftaran Google.';
      setFormError(msg);
      showToast(msg);
    }
  };

  const handleResend = async () => {
    if (!confirmationEmail) return;
    setResending(true);
    try {
      await resendConfirmation(confirmationEmail);
      showToast('Email verifikasi telah dikirim ulang.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim ulang email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell
      activeTab="signup"
      heroKicker={`Pendaftaran Siswa Baru ${BRAND.en}`}
      heroTitle={
        <>
          Mulai Perjalanan Belajar <br />
          <span className="text-primary font-chinese font-semibold text-4xl sm:text-5xl tracking-wide inline-block mt-2">
            千里之行
          </span>
        </>
      }
      heroSubtitle="Perjalanan seribu mil dimulai dari langkah pertama. Gabung kelas terstruktur, latihan kuis HSK, dan catat kemajuan belajarmu."
      cardTitle="Daftar Akun Baru"
      cardSubtitle="Lengkapi data diri Anda untuk mulai bergabung dengan kelas bahasa Mandarin."
    >
      {confirmationEmail ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-success-soft border border-success-border space-y-2">
            <div className="flex items-center gap-2 text-success font-semibold text-sm">
              <span className="material-symbols-outlined text-[20px]">mark_email_read</span>
              <span>Konfirmasi Email Diperlukan</span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Kami telah mengirimkan tautan aktivasi ke <strong className="text-ink">{confirmationEmail}</strong>. Klik tautan pada email tersebut untuk mengaktifkan akun dan masuk ke portal siswa.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Button
              variant="secondary"
              loading={resending}
              disabled={resending}
              onClick={handleResend}
              className="flex-1"
              icon="forward_to_inbox"
            >
              Kirim Ulang Email
            </Button>
            <Button onClick={() => navigate('/login')} className="flex-1" icon="login">
              Ke Halaman Masuk
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleGoogleSignup}
            disabled={isGoogleLoading || isSubmitting}
            className="w-full min-h-[48px] px-4 rounded-lg bg-surface border border-line hover:border-line-strong text-ink font-medium text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <GoogleIcon />
            <span>{isGoogleLoading ? 'Menghubungkan ke Google...' : 'Daftar dengan Google'}</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-ink-subtle">
            <div className="h-px bg-line flex-1" />
            <span>atau daftar dengan email</span>
            <div className="h-px bg-line flex-1" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {formError && (
              <div role="alert" className="p-3 rounded-lg bg-danger-soft border border-danger-border text-danger text-xs font-medium">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink" htmlFor="reg-name">
                Nama Lengkap *
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute left-3.5 text-ink-subtle pointer-events-none text-[18px]">
                  person
                </span>
                <input
                  id="reg-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masukkan nama lengkap"
                  className="w-full h-12 pl-10 pr-4 rounded-lg bg-canvas border border-line text-ink text-base sm:text-sm placeholder:text-ink-subtle focus:bg-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink" htmlFor="reg-email">
                Alamat Email *
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute left-3.5 text-ink-subtle pointer-events-none text-[18px]">
                  mail
                </span>
                <input
                  id="reg-email"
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
              <label className="block text-xs font-semibold text-ink" htmlFor="reg-wa">
                No. WhatsApp (Opsional)
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute left-3.5 text-ink-subtle pointer-events-none text-[18px]">
                  chat
                </span>
                <input
                  id="reg-wa"
                  type="tel"
                  autoComplete="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="081234567890"
                  className="w-full h-12 pl-10 pr-4 rounded-lg bg-canvas border border-line text-ink text-base sm:text-sm placeholder:text-ink-subtle focus:bg-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink" htmlFor="reg-password">
                Kata Sandi *
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute left-3.5 text-ink-subtle pointer-events-none text-[18px]">
                  lock
                </span>
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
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

              {password && (
                <div className="pt-1.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted">Kekuatan Sandi:</span>
                    <span className="font-semibold text-ink">{strength.label}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 h-1.5 rounded-full overflow-hidden bg-canvas">
                    <div className={`h-full rounded-full transition-colors ${strength.score >= 1 ? strength.color : 'bg-transparent'}`} />
                    <div className={`h-full rounded-full transition-colors ${strength.score >= 2 ? strength.color : 'bg-transparent'}`} />
                    <div className={`h-full rounded-full transition-colors ${strength.score >= 3 ? strength.color : 'bg-transparent'}`} />
                  </div>
                </div>
              )}
            </div>

            <div className="pt-1">
              <label className="flex items-start gap-2.5 min-h-[44px] py-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => setTerms(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-line text-primary focus:ring-primary/20 accent-primary cursor-pointer"
                />
                <span className="text-xs text-ink-muted leading-snug">
                  Saya menyetujui{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setPrivacyOpen(true);
                    }}
                    className="text-primary underline font-medium cursor-pointer"
                  >
                    Ketentuan Layanan &amp; Kebijakan Privasi
                  </button>{' '}
                  {BRAND.en} <span className="font-chinese">{BRAND.zh}</span>.
                </span>
              </label>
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
                  <span>Mendaftarkan Akun...</span>
                </span>
              ) : (
                <>
                  <span>Daftar Sekarang</span>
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
              <span>Daftar sebagai Pengajar / Laoshi</span>
            </Link>
          </div>
        </div>
      )}
      <PrivacyPolicySheet isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </AuthShell>
  );
};
