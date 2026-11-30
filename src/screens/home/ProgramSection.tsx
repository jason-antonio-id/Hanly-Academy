import React, { useEffect, useRef, useState } from 'react';
import { SectionReveal } from '../../lib/motion';

interface ProgramItem {
  id: string;
  badge: string;
  status: string;
  title: string;
  level: string;
  desc: string;
  bullets: string[];
  featured: boolean;
}

const PROGRAMS: ProgramItem[] = [
  {
    id: 'dasar',
    badge: 'Dasar',
    status: 'Segera hadir',
    title: 'Mandarin Dasar',
    level: 'HSK Level 1–2',
    desc: 'Fondasi pinyin, 4 nada dasar, 300 kosakata penting, serta percakapan sehari-hari di kampus.',
    bullets: ['Pinyin & pelafalan 4 nada', 'Struktur kalimat S-P-O', 'Percakapan harian kampus'],
    featured: false,
  },
  {
    id: 'menengah',
    badge: 'Prioritas rilis pertama',
    status: 'Q4 2026',
    title: 'Mandarin Menengah',
    level: 'HSK Level 3–4',
    desc: 'Pola kalimat kompleks (把, 被, 比较), bacaan pendek, dan simulasi soal berstandar resmi.',
    bullets: ['Bedah tata bahasa sering salah', '1.200 kosakata penting', 'Modul interaktif perdana'],
    featured: true,
  },
  {
    id: 'lanjutan',
    badge: 'Lanjutan',
    status: 'Segera hadir',
    title: 'Mandarin Lanjutan',
    level: 'HSK Level 5–6',
    desc: 'Teks akademik, analisis berita, idiom Chengyu penting, dan strategi esai argumentatif.',
    bullets: ['Kosakata akademik & idiom', 'Bacaan panjang tema sosial', 'Struktur esai HSK 5'],
    featured: false,
  },
  {
    id: 'karier',
    badge: 'Peminatan',
    status: 'Segera hadir',
    title: 'Mandarin Karier',
    level: 'Karier & Kampus',
    desc: 'Korespondensi email kerja, format CV dwibahasa, serta persiapan wawancara profesional.',
    bullets: ['Template email resmi', 'Simulasi tanya-jawab kerja', 'Istilah bisnis & meeting'],
    featured: false,
  },
];

const MOBILE_ORDERED_PROGRAMS: ProgramItem[] = [
  PROGRAMS.find((p) => p.featured)!,
  ...PROGRAMS.filter((p) => !p.featured),
];

export const ProgramSection: React.FC = () => {
  const [isPhone, setIsPhone] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsPhone(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const items = isPhone ? MOBILE_ORDERED_PROGRAMS : PROGRAMS;

  const handleTrackScroll = () => {
    const track = trackRef.current;
    if (!track || !isPhone) return;
    const cards = Array.from(track.children) as HTMLElement[];
    if (cards.length === 0) return;
    const scrollCenter = track.scrollLeft + track.clientWidth * 0.4;
    let closest = 0;
    let minDiff = Infinity;
    cards.forEach((card, idx) => {
      const diff = Math.abs(card.offsetLeft - scrollCenter + card.offsetWidth * 0.35);
      if (diff < minDiff) {
        minDiff = diff;
        closest = idx;
      }
    });
    setActiveIndex(closest);
  };

  const scrollToCard = (idx: number) => {
    const track = trackRef.current;
    if (!track) return;
    const target = track.children[idx] as HTMLElement | undefined;
    if (!target) return;
    track.scrollTo({ left: target.offsetLeft - 16, behavior: 'smooth' });
    setActiveIndex(idx);
  };

  return (
    <section id="program" className="py-10 sm:py-14">
      <SectionReveal className="max-w-7xl mx-auto">
        <div className="px-4 sm:px-6 lg:px-8 text-left sm:text-center max-w-2xl sm:mx-auto mb-6 sm:mb-10">
          <div className="chinese-seal text-[12px] font-chinese mb-2">课程规划</div>
          <h2 className="text-[20px] leading-[1.3] sm:text-2xl lg:text-3xl font-semibold text-ink">
            Rencana Jenjang Belajar
          </h2>
          <p className="mt-2 text-[14px] leading-[1.65] sm:text-[15px] text-ink-muted">
            Dirancang bertahap sesuai kurikulum HSK 1–6 dengan prioritas pada level yang paling mendesak bagi mahasiswa.
          </p>
        </div>

        {/* Horizontal snap carousel on <640px; calm multi-column grid from 640px+ */}
        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          data-snap-carousel="true"
          className="flex sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 overflow-x-auto sm:overflow-visible snap-x snap-mandatory scroll-pl-4 px-4 sm:px-6 lg:px-8 no-scrollbar"
        >
          {items.map((prog) => (
            <article
              key={prog.id}
              className={`w-[82%] sm:w-auto shrink-0 snap-start bg-surface rounded-xl p-4 sm:p-5 flex flex-col justify-between ${
                prog.featured ? 'border border-primary' : 'border border-line'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[12px] mb-2">
                  <span
                    className={`font-semibold ${
                      prog.featured ? 'text-primary' : 'text-ink-muted'
                    }`}
                  >
                    {prog.badge}
                  </span>
                  <span className="text-ink-muted shrink-0">{prog.status}</span>
                </div>

                <h3 className="text-[15px] sm:text-base font-semibold text-ink leading-snug">
                  {prog.title}
                </h3>
                <div className="text-[12px] font-semibold text-primary mt-0.5">{prog.level}</div>

                <p className="text-[13px] text-ink-muted mt-2 leading-[1.55] line-clamp-2">
                  {prog.desc}
                </p>

                <ul className="mt-3 pt-3 border-t border-line space-y-1.5 text-[12.5px] text-ink-muted">
                  {prog.bullets.map((b) => (
                    <li key={b} className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[16px] text-primary shrink-0" aria-hidden="true">
                        check
                      </span>
                      <span className="truncate">{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4 pt-3 border-t border-line">
                <a
                  href="#waitlist"
                  className={`flex items-center justify-center w-full h-[44px] min-h-[44px] px-4 rounded-[10px] text-[14px] font-semibold border transition-colors tap-press ${
                    prog.featured
                      ? 'border-primary text-primary hover:bg-primary-soft'
                      : 'border-line text-ink hover:border-primary hover:text-primary'
                  }`}
                >
                  Lihat rencana materi
                </a>
              </div>
            </article>
          ))}
        </div>

        {/* Dots Indicator on Phones (<640px) */}
        <div className="flex sm:hidden items-center justify-center gap-1 mt-2" aria-label="Indikator slide program">
          {items.map((prog, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={prog.id}
                type="button"
                onClick={() => scrollToCard(idx)}
                aria-label={`Lihat ${prog.title}`}
                aria-current={isCurrent ? 'true' : undefined}
                className="min-w-[32px] min-h-[44px] flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`h-2 rounded-full transition-all duration-200 ${
                    isCurrent ? 'w-5 bg-primary' : 'w-2 bg-line-strong'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </SectionReveal>
    </section>
  );
};
