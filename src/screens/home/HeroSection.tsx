import React from 'react';
import { BRAND } from '../../config/brand';

export const HeroSection: React.FC = () => {
  return (
    <section id="beranda" className="relative pt-6 pb-10 sm:py-12 lg:py-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
          {/* Left Column: Value Proposition & CTAs */}
          <div className="lg:col-span-7 text-left">
            <div className="mb-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary-soft border border-primary-border text-primary text-[12px] font-medium whitespace-nowrap max-w-full">
                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 motion-safe:animate-pulse" aria-hidden="true" />
                <span className="truncate">Early Access · Tahap pengembangan</span>
              </span>
            </div>

            <div className="font-chinese text-[14px] sm:text-base text-primary font-medium mb-1.5">
              学中文 · 看更大的世界
            </div>

            <h1 className="text-[26px] leading-[1.2] sm:text-4xl lg:text-[46px] font-semibold tracking-tight text-ink text-balance">
              Latihan Mandarin Mandiri untuk Mahasiswa Indonesia.
            </h1>

            <p className="mt-3 text-[14px] leading-[1.65] sm:text-base text-ink-muted max-w-xl">
              Kuasai pola kalimat, kosakata HSK 1–6, dan pelafalan nada tanpa rumus kaku. Disusun dari sudut pandang mahasiswa yang belajar mandiri dari nol.
            </p>

            {/* Stacked full-width CTAs on mobile; inline on sm+ */}
            <div className="mt-5 sm:mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
              <a
                href="#waitlist"
                className="w-full sm:w-auto h-[44px] min-h-[44px] inline-flex items-center justify-center px-4 rounded-[10px] font-semibold text-[14px] bg-primary text-surface hover:bg-primary-dark transition-colors tap-press"
              >
                Gabung Waitlist
              </a>
              <a
                href="#latihan"
                className="w-full sm:w-auto h-[44px] min-h-[44px] inline-flex items-center justify-center px-4 rounded-[10px] font-semibold text-[14px] bg-transparent text-ink border border-line hover:border-primary hover:text-primary transition-colors tap-press"
              >
                Coba latihan gratis
              </a>
            </div>

            {/* Three trust facts: compact vertical list with 20px icons (no tiles) on mobile */}
            <ul className="mt-6 pt-5 border-t border-line flex flex-col sm:grid sm:grid-cols-3 gap-3 sm:gap-4 text-left">
              <li className="flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5" aria-hidden="true">
                  school
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink leading-snug">Inisiatif Mandiri</div>
                  <div className="text-[12px] text-ink-muted leading-snug">Dibuat mahasiswa BINUS</div>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5" aria-hidden="true">
                  menu_book
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink leading-snug">Fokus HSK 1–6</div>
                  <div className="text-[12px] text-ink-muted leading-snug">Kurikulum standar resmi</div>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5" aria-hidden="true">
                  redeem
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink leading-snug">100% Terbuka</div>
                  <div className="text-[12px] text-ink-muted leading-snug">Gratis selama early access</div>
                </div>
              </li>
            </ul>
          </div>

          {/* Right Column: Contoh Kalimat Harian Card (appears after CTAs on mobile) */}
          <div className="lg:col-span-5">
            <div className="w-full max-w-md mx-auto lg:ml-auto bg-surface rounded-xl border border-line p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="chinese-seal text-[12px] font-chinese shrink-0">{BRAND.shortZh} · 每日</span>
                  <span className="text-[13px] font-semibold text-ink-muted truncate">
                    Contoh kalimat harian
                  </span>
                </div>
              </div>

              <div className="mt-3.5 rounded-xl p-4 border border-primary-border bg-canvas">
                <div className="flex items-center justify-between gap-2 text-[12px] mb-2">
                  <span className="font-semibold text-primary">HSK 3 · Tata Bahasa</span>
                  <span className="text-ink-muted shrink-0">
                    Pola: <span className="font-chinese font-medium">把字句</span>
                  </span>
                </div>
                <div className="font-chinese text-[20px] sm:text-2xl font-semibold text-ink leading-snug">
                  请把这本书给老师。
                </div>
                <div className="text-[12px] sm:text-[13px] font-medium text-primary mt-1">
                  Qǐng bǎ zhè běn shū gěi lǎoshī.
                </div>
                <div className="text-[13px] sm:text-sm text-ink-muted mt-1.5">
                  &ldquo;Tolong berikan buku ini kepada guru.&rdquo;
                </div>
              </div>

              {/* Single-line merged info summary on mobile; 2 structured rows on sm+ */}
              <div className="mt-3 pt-3 border-t border-line sm:hidden flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-muted">
                <span>
                  Target: <span className="font-semibold text-ink">50 pendaftar</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Biaya: <span className="font-semibold text-primary">Rp0 (Early access)</span>
                </span>
              </div>

              <div className="hidden sm:block mt-4 space-y-2 text-[12px]">
                <div className="px-3 py-2.5 rounded-lg bg-surface-muted flex items-center justify-between gap-2 text-ink-muted">
                  <span className="font-medium">Target validasi</span>
                  <span className="font-semibold text-ink">50 pendaftar pertama</span>
                </div>
                <div className="px-3 py-2.5 rounded-lg bg-surface-muted flex items-center justify-between gap-2 text-ink-muted">
                  <span className="font-medium">Biaya akses</span>
                  <span className="font-semibold text-primary">Rp0 (Survei terbuka)</span>
                </div>
              </div>

              <p className="mt-3 pt-3 border-t border-line text-[12px] text-ink-muted leading-relaxed">
                <span className="font-semibold text-ink">Komitmen kejujuran:</span> Semua materi disusun dari catatan belajar HSK 1–6 nyata tanpa klaim palsu.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
