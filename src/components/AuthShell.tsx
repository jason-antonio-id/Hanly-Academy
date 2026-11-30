import React from 'react';
import { Link } from 'react-router-dom';
import { motion, useMotionSafe, calmTransition } from '../lib/motion';
import { Logo } from './Branding';
import { CONTACT, StudentCareActions } from '../config/contact';

interface AuthShellProps {
  activeTab: 'login' | 'signup';
  heroKicker: string;
  heroTitle: React.ReactNode;
  heroSubtitle: string;
  cardTitle: string;
  cardSubtitle: string;
  headerContent?: React.ReactNode;
  children: React.ReactNode;
}

export const AuthShell: React.FC<AuthShellProps> = ({
  activeTab,
  heroKicker,
  heroTitle,
  heroSubtitle,
  cardTitle,
  cardSubtitle,
  headerContent,
  children,
}) => {
  const shouldReduceMotion = useMotionSafe();

  return (
    <div className="min-h-dvh flex flex-col font-sans bg-canvas text-ink selection:bg-primary-soft selection:text-primary antialiased">
      <main className="flex-1 w-full min-h-dvh flex flex-col lg:flex-row relative overflow-x-clip">
        {/* MOBILE MINIMALIST BRAND HEADER (< 1024px) */}
        <header className="lg:hidden relative bg-gradient-to-b from-primary to-primary-dark pt-safe px-4 pt-3 pb-14 text-surface shrink-0">
          <div className="flex items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 bg-surface text-ink rounded-lg px-3.5 py-2 min-h-[44px] text-xs font-semibold tap-press"
            >
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
              <span>Beranda</span>
            </Link>
            <Link to="/" className="bg-surface/95 rounded-lg px-3 py-1.5 min-h-[44px] flex items-center">
              <Logo size="sm" showSubtext={false} />
            </Link>
          </div>
          <div className="mt-4 px-1">
            <h1 className="text-xl font-semibold tracking-tight leading-snug text-surface">
              {cardTitle}
            </h1>
            <p className="text-xs text-surface/85 mt-1 leading-relaxed line-clamp-2">
              {cardSubtitle}
            </p>
          </div>
        </header>

        {/* DESKTOP LEFT SHOWCASE / BRAND HERO SECTION (>= 1024px) */}
        <section className="hidden lg:flex lg:w-1/2 relative bg-surface-muted/60 p-14 xl:p-16 flex-col justify-between border-r border-line overflow-hidden">
          <div
            className={`absolute -right-10 top-10 select-none pointer-events-none opacity-[0.05] text-primary font-chinese text-[11rem] leading-none z-0 ${
              shouldReduceMotion ? '' : 'animate-[pulse_8s_ease-in-out_infinite]'
            }`}
          >
            {activeTab === 'login' ? '学无止境' : '千里之行'}
          </div>
          <div className="absolute left-8 bottom-16 select-none pointer-events-none opacity-[0.04] text-primary font-chinese text-[9rem] leading-none z-0">
            {activeTab === 'login' ? '汉字之美' : '始于足下'}
          </div>

          <div className="relative z-10">
            <Link to="/" className="inline-block group">
              <Logo size="md" />
            </Link>
          </div>

          <div className="relative z-10 py-10 my-auto max-w-xl space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-surface border border-line text-primary text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-primary" />
                <span>{heroKicker}</span>
              </div>
              <h1 className="text-4xl xl:text-5xl font-semibold text-ink tracking-tight leading-[1.18]">
                {heroTitle}
              </h1>
              <p className="text-ink-muted text-sm xl:text-base leading-relaxed pt-1">
                {heroSubtitle}
              </p>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between text-xs text-ink-muted pt-4 border-t border-line">
            <span className="flex items-center gap-1.5">
              <span className="font-chinese font-semibold text-primary text-sm">温故知新</span>
              <span>• Mengulang yang lama, menguasai yang baru</span>
            </span>
            <span className="font-mono text-xs text-ink-subtle">Kurikulum HSK 1–6</span>
          </div>
        </section>

        {/* RIGHT AUTHENTICATION CARD / FORM */}
        <section className="flex-1 lg:w-1/2 flex flex-col justify-between bg-canvas px-4 pb-8 -mt-8 lg:mt-0 lg:p-14 relative z-10 overflow-y-auto pb-safe">
          <div className="hidden lg:flex items-center justify-between w-full max-w-md mx-auto mb-6">
            <Link
              className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted hover:text-primary transition-colors group"
              to="/"
            >
              <span className="w-8 h-8 rounded-lg bg-surface border border-line flex items-center justify-center text-ink group-hover:bg-primary group-hover:text-surface group-hover:border-primary transition-colors">
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
              </span>
              <span>Kembali ke Beranda</span>
            </Link>
          </div>

          <div className="w-full max-w-md mx-auto bg-surface rounded-sheet p-5 sm:p-7 lg:p-8 border border-line relative">
            <div className="p-1 rounded-xl bg-primary-soft border border-primary-border flex items-center mb-5 lg:mb-6 relative">
              <Link
                to="/login"
                className={`flex-1 relative min-h-[44px] py-2 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'login' ? 'text-primary' : 'text-ink-muted hover:text-primary'
                }`}
              >
                {activeTab === 'login' && (
                  <motion.div
                    layoutId="auth-tab-pill"
                    className="absolute inset-0 bg-surface rounded-lg border border-line"
                    transition={shouldReduceMotion ? { duration: 0.01 } : calmTransition}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <span>Masuk</span>
                  {activeTab === 'login' && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
                </span>
              </Link>

              <Link
                to="/daftar"
                className={`flex-1 relative min-h-[44px] py-2 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'signup' ? 'text-primary' : 'text-ink-muted hover:text-primary'
                }`}
              >
                {activeTab === 'signup' && (
                  <motion.div
                    layoutId="auth-tab-pill"
                    className="absolute inset-0 bg-surface rounded-lg border border-line"
                    transition={shouldReduceMotion ? { duration: 0.01 } : calmTransition}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <span>Daftar Akun Baru</span>
                  {activeTab === 'signup' && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
                </span>
              </Link>
            </div>

            {headerContent}

            <div className="hidden lg:block space-y-1 mb-6">
              <h2 className="text-[22px] font-semibold text-ink tracking-tight">{cardTitle}</h2>
              <p className="text-xs text-ink-muted leading-relaxed">{cardSubtitle}</p>
            </div>

            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={shouldReduceMotion ? { duration: 0.01 } : calmTransition}
            >
              {children}
            </motion.div>
          </div>

          <div className="w-full max-w-md mx-auto mt-6 space-y-2 text-center">
            <p className="text-xs text-ink-subtle flex items-center justify-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">verified_user</span>
              <span>Koneksi Terenkripsi TLS • Autentikasi Aman</span>
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
              <span>Bantuan:</span>
              <StudentCareActions compact />
              <span className="sr-only">{CONTACT.email}</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
