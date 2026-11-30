import React from 'react';
import { SectionReveal } from '../../lib/motion';

export const AboutSection: React.FC = () => {
  return (
    <section id="tentang" className="py-10 sm:py-14">
      <SectionReveal className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div>
          <div className="flex items-center gap-2 mb-2.5">
            <span className="chinese-seal text-[12px] font-chinese">创立初衷</span>
            <span className="text-[13px] font-semibold text-ink-muted">Catatan pembuat</span>
          </div>

          <h2 className="text-[20px] leading-[1.3] sm:text-2xl lg:text-3xl font-semibold text-ink">
            Kenapa Hanly Academy Dibuat?
          </h2>

          <div className="mt-4 space-y-3.5 text-[14px] leading-[1.65] sm:text-[15px] text-ink-muted">
            <p>
              Saya mahasiswa di <span className="font-semibold text-ink">BINUS University</span> dengan sertifikasi <span className="font-semibold text-ink">HSK 5</span>. Saat belajar Mandarin otodidak di kampus, saya sering kesulitan mencari sumber belajar berbahasa Indonesia.
            </p>
            <p>
              Sebagian besar aplikasi memakai bahasa pengantar Inggris atau penjelasan yang terlalu kaku untuk kebutuhan ujian dan percakapan mahasiswa sehari-hari.
            </p>
            <p>
              Hanly Academy dibuat agar materi tata bahasa bisa dipahami secara ringkas, lengkap dengan konteks kampus dan persiapan beasiswa.
            </p>
          </div>
        </div>

        {/* Quiet Founder Note Block with Left Border */}
        <blockquote className="border-l-2 border-primary/50 pl-3.5 sm:pl-4 py-0.5 text-[14px] leading-[1.65] text-ink">
          Saat ini Hanly masih berada di tahap survei dan validasi awal (early access, 0 pengguna berbayar) — murni inisiatif mandiri tanpa klaim kelulusan palsu. Masukanmu menentukan modul mana yang kami selesaikan lebih dulu.
        </blockquote>
      </SectionReveal>
    </section>
  );
};
