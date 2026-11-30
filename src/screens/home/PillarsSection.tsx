import React from 'react';
import { SectionReveal } from '../../lib/motion';

const PILLARS = [
  {
    icon: 'fact_check',
    title: 'Latihan Interaktif HSK',
    desc: 'Kuis bertahap tata bahasa & kosakata HSK 1–6 dengan pembahasan ringkas berbahasa Indonesia.',
  },
  {
    icon: 'graphic_eq',
    title: 'Pinyin & Nada',
    desc: 'Panduan nada ke-1 sampai ke-4 serta kombinasi nada agar pelafalan lebih natural.',
  },
  {
    icon: 'groups',
    title: 'Komunitas Kampus',
    desc: 'Ruang diskusi mahasiswa lintas kampus untuk bedah soal dan belajar bareng.',
  },
  {
    icon: 'work_outline',
    title: 'Jalur Karier & Beasiswa',
    desc: 'Kiat CV dwibahasa, persiapan beasiswa Tiongkok/Taiwan, dan kosakata kerja.',
  },
];

export const PillarsSection: React.FC = () => {
  return (
    <section className="py-10 sm:py-14 bg-surface border-y border-line">
      <SectionReveal className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-left sm:text-center max-w-2xl sm:mx-auto mb-6 sm:mb-10">
          <div className="chinese-seal text-[12px] font-chinese mb-2">教学特色</div>
          <h2 className="text-[20px] leading-[1.3] sm:text-2xl lg:text-3xl font-semibold text-ink text-balance">
            Dirancang untuk Kebutuhan Nyata Mahasiswa
          </h2>
          <p className="mt-2 text-[14px] leading-[1.65] sm:text-[15px] text-ink-muted">
            Fokus pada kendala yang paling sering ditemui saat belajar Mandarin secara mandiri.
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {PILLARS.map((item) => (
            <div
              key={item.title}
              className="bg-canvas rounded-xl p-4 sm:p-5 border border-line"
            >
              <div className="w-8 h-8 rounded-lg bg-primary-soft border border-primary-border text-primary flex items-center justify-center mb-2.5">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {item.icon}
                </span>
              </div>
              <h3 className="text-[14px] sm:text-[15px] font-semibold text-ink leading-snug mb-1">
                {item.title}
              </h3>
              <p className="text-[12.5px] sm:text-[13px] text-ink-muted leading-[1.55] line-clamp-3">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </SectionReveal>
    </section>
  );
};
