import { FeaturePillar, FAQItem } from '../types';

export const featurePillars: FeaturePillar[] = [
  {
    icon: 'fa-list-check',
    title: 'Latihan Interaktif HSK',
    description: 'Kuis bertahap per topik tata bahasa dan kosakata HSK 1–6 lengkap dengan pembahasan ringkas dalam bahasa Indonesia.'
  },
  {
    icon: 'fa-wave-square',
    title: 'Pinyin & Nada',
    description: 'Panduan pembedaan nada ke-1 hingga nada ke-4 serta kombinasi nada yang sering membuat pelafalan terasa kaku.'
  },
  {
    icon: 'fa-users',
    title: 'Komunitas Kampus',
    description: 'Ruang diskusi sesama mahasiswa dari berbagai kampus di Indonesia untuk bedah soal, saling koreksi, dan belajar bareng.'
  },
  {
    icon: 'fa-briefcase',
    title: 'Jalur Karier & Beasiswa',
    description: 'Kiat praktis menyusun CV dwibahasa, persiapan syarat beasiswa Tiongkok/Taiwan, dan kosakata profesional kantor.'
  }
];

export const faqItems: FAQItem[] = [
  {
    id: 'faq-1',
    question: 'Apakah Hanly Academy gratis?',
    answer: 'Ya, selama fase early access dan survei validasi ini, seluruh materi latihan dan bank soal yang kami sediakan dapat diakses 100% gratis oleh mahasiswa.'
  },
  {
    id: 'faq-2',
    question: 'Apakah platform ini resmi atau terakreditasi penyelenggara ujian?',
    answer: 'Tidak. Hanly Academy adalah platform latihan dan media belajar independen yang dibuat oleh mahasiswa. Kami bukan lembaga ujian resmi dan tidak menyelenggarakan tes resmi HSK. Untuk pendaftaran ujian HSK resmi, silakan mendaftar melalui lembaga pusat bahasa atau penyelenggara resmi yang ditunjuk oleh CTI/Hanban.'
  },
  {
    id: 'faq-3',
    question: 'Kapan versi lengkap akan dirilis?',
    answer: 'Kami menargetkan perilisan modul uji coba pertama (HSK 3–4) pada kuartal akhir tahun ini. Kami mengembangkan modul ini secara bertahap bersamaan dengan masukan dari mahasiswa pendaftar waitlist.'
  },
  {
    id: 'faq-4',
    question: 'Level apa saja yang dicakup?',
    answer: 'Kami memfokuskan konten pada kurikulum standar HSK 1 sampai HSK 6. Prioritas pengembangan awal adalah level HSK 3 dan HSK 4 karena merupakan syarat kelulusan dan persyaratan beasiswa yang paling umum dibutuhkan mahasiswa.'
  },
  {
    id: 'faq-5',
    question: 'Bagaimana data saya di formulir waitlist digunakan?',
    answer: 'Data namamu, email, universitas, dan level HSK hanya digunakan untuk validasi riset produk dan pengiriman undangan akses pertama saat fitur baru siap. Kami tidak akan menjual atau membagikan datamu ke pihak ketiga.'
  }
];
