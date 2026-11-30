import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Logo } from './Branding';
import { BRAND } from '../config/brand';
import { StudentCareActions } from '../config/contact';
import { PrivacyPolicySheet } from './PrivacyPolicySheet';

export const Footer: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [disclaimerOpen, setDisclaimerOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const isHomePage = location.pathname === '/';

  const scrollToSection = (sectionId: string) => {
    const run = () => {
      const el = document.getElementById(sectionId);
      if (!el) return;
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 64);
      window.scrollTo({ top, behavior: 'smooth' });
    };

    if (location.pathname === '/') {
      run();
      return;
    }
    navigate(`/#${sectionId}`);
    window.setTimeout(run, 160);
  };

  return (
    <footer className={`bg-surface border-t border-line py-8 sm:py-10 ${isHomePage ? 'pb-20 md:pb-10' : ''}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Compact Single Column on Phones, Calm Multi-Column on Tablet/Desktop */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5 pb-5 border-b border-line">
          <div className="space-y-2.5 max-w-md">
            <Link to="/" onClick={() => scrollToSection('beranda')} className="inline-flex items-center min-h-[44px]">
              <Logo size="sm" showSubtext={false} />
            </Link>
            <p className="text-[12px] sm:text-[13px] text-ink-muted leading-relaxed">
              Platform latihan mandiri bahasa Mandarin HSK 1–6 untuk mahasiswa Indonesia.
            </p>
            <div className="pt-0.5 space-y-1">
              <p className="text-[12px] font-medium text-ink">Student Care</p>
              <StudentCareActions compact />
            </div>
          </div>

          {/* 3 calm navigation links on mobile; full links on sm+ */}
          <nav aria-label="Tautan Footer" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-muted">
            <button
              type="button"
              onClick={() => scrollToSection('program')}
              className="min-h-[44px] px-1 inline-flex items-center hover:text-primary font-medium cursor-pointer"
            >
              Program
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('latihan')}
              className="min-h-[44px] px-1 inline-flex items-center hover:text-primary font-medium cursor-pointer"
            >
              Latihan
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('faq')}
              className="hidden sm:inline-flex min-h-[44px] px-1 items-center hover:text-primary font-medium cursor-pointer"
            >
              FAQ
            </button>
            {user ? (
              <Link
                to={user.role === 'guru' ? '/guru' : '/siswa'}
                className="min-h-[44px] px-1 inline-flex items-center text-primary font-semibold hover:underline"
              >
                Portal {user.role === 'guru' ? 'Guru' : 'Siswa'}
              </Link>
            ) : (
              <Link
                to="/login"
                className="min-h-[44px] px-1 inline-flex items-center hover:text-primary font-medium"
              >
                Masuk
              </Link>
            )}
          </nav>
        </div>

        {/* Independent Disclaimer: Collapsed Disclosure on Phones, Always Open on sm+ */}
        <div className="pt-4 border-b border-line pb-4">
          <div className="sm:hidden">
            <button
              type="button"
              onClick={() => setDisclaimerOpen((prev) => !prev)}
              aria-expanded={disclaimerOpen}
              className="w-full min-h-[44px] flex items-center justify-between text-[12px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              <span>Pernyataan independen</span>
              <span
                className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${
                  disclaimerOpen ? 'rotate-180 text-primary' : ''
                }`}
              >
                expand_more
              </span>
            </button>
            {disclaimerOpen && (
              <p className="mt-1.5 text-[12px] text-ink-muted leading-relaxed">
                {BRAND.en} bukan lembaga resmi penyelenggara HSK dan tidak berafiliasi dengan Chinese Testing International (CTI) maupun Kemendikbud. Nama tingkatan HSK digunakan hanya sebagai referensi materi kurikulum.
              </p>
            )}
          </div>

          <p className="hidden sm:block text-[12px] text-ink-muted leading-relaxed">
            <span className="font-semibold text-ink">Pernyataan independen:</span> {BRAND.en} bukan lembaga resmi penyelenggara HSK dan tidak berafiliasi dengan Chinese Testing International (CTI) maupun Kemendikbud. Nama tingkatan HSK digunakan hanya sebagai referensi materi kurikulum.
          </p>
        </div>

        <div className="pt-4 pb-safe flex flex-wrap items-center justify-between text-[12px] text-ink-muted gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span>&copy; 2026 {BRAND.en}</span>
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="min-h-[44px] px-1 inline-flex items-center hover:text-primary font-medium underline cursor-pointer"
            >
              Kebijakan Privasi
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="min-h-[44px] px-1 inline-flex items-center hover:text-primary font-medium cursor-pointer"
          >
            Kembali ke atas
          </button>
        </div>
      </div>
      <PrivacyPolicySheet isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </footer>
  );
};
