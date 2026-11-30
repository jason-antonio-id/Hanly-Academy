import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { dbActions } from '../store/db';
import { resetOnboardingSeen } from '../utils/prefs';
import { showToast } from '../utils/toast';
import {
  Button,
  Card,
  FormField,
  Input,
  PageHeader,
  Section,
  Select,
  Textarea,
} from '../components/ui';
import { ScrollChips } from '../components/mobile/ActionBars';
import { StudentCareActions } from '../config/contact';

interface HelpFaq {
  id: string;
  topic: string;
  question: string;
  answer: string;
}

const HELP_FAQS: HelpFaq[] = [
  {
    id: 'faq-1',
    topic: 'Akun & Kelas',
    question: 'Bagaimana cara melihat kode kelas dan jadwal pertemuan rutin?',
    answer:
      'Buka menu Kelas Saya (untuk siswa) atau Kelas Binaan (untuk pengajar). Pilih kelas untuk melihat jadwal mingguan, tautan ruang belajar daring, dan progres bab.',
  },
  {
    id: 'faq-2',
    topic: 'Jadwal & Live Class',
    question: 'Mengapa tombol Masuk Ruang Kelas baru aktif menjelang sesi dimulai?',
    answer:
      'Untuk menjaga ketertiban presensi otomatis, ruang kelas terbuka mulai 15 menit sebelum sesi dimulai hingga 2 jam setelah jadwal mulai.',
  },
  {
    id: 'faq-3',
    topic: 'Kuis & Ujian',
    question: 'Bagaimana format jawaban soal ketik pinyin?',
    answer:
      'Anda dapat mengetik pinyin dengan tanda nada (misalnya nǐ hǎo) maupun angka nada (misalnya ni3 hao3 atau nv3). Spasi diabaikan secara otomatis.',
  },
  {
    id: 'faq-4',
    topic: 'Kuis & Ujian',
    question: 'Apakah jawaban kuis tersimpan jika halaman tertutup mendadak?',
    answer:
      'Ya, setiap jawaban tersimpan otomatis secara berkala. Selama waktu ujian belum habis, Anda dapat melanjutkan kembali.',
  },
  {
    id: 'faq-5',
    topic: 'Sertifikat & Nilai',
    question: 'Apa syarat untuk mendapatkan sertifikat penyelesaian kelas Hanly Academy?',
    answer:
      'Kehadiran minimal 75% (sesuai pengaturan kelas), menyelesaikan evaluasi utama, dan mencapai rata-rata nilai minimal 70%. Sertifikat diterbitkan oleh pengajar kelas sebagai bukti penyelesaian kelas.',
  },
];

export const BantuanScreen: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const role: 'siswa' | 'guru' = user?.role === 'guru' ? 'guru' : 'siswa';

  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('Semua');
  const [openFaqId, setOpenFaqId] = useState<string>('faq-1');

  const [category, setCategory] = useState('Pertanyaan Umum');
  const [message, setMessage] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | undefined>(undefined);

  const topics = ['Semua', 'Akun & Kelas', 'Jadwal & Live Class', 'Kuis & Ujian', 'Sertifikat & Nilai'];

  const filteredFaqs = useMemo(() => {
    return HELP_FAQS.filter((f) => {
      const matchTopic = topic === 'Semua' || f.topic === topic;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q || f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q);
      return matchTopic && matchSearch;
    });
  }, [topic, search]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran tangkapan layar maksimal 2 MB.');
      return;
    }
    setScreenshotName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      showToast('Silakan tulis pesan masukan atau kendala terlebih dahulu.');
      return;
    }
    dbActions.saveFeedback({
      userId: user?.studentId || user?.teacherId || user?.id || 'guest',
      userName: user?.name || 'Pengguna',
      role,
      category,
      message,
      screenshotDataUrl,
    });
    setMessage('');
    setScreenshotName('');
    setScreenshotDataUrl(undefined);
    showToast('Masukan berhasil dikirim dan tersimpan.');
  };

  const handleReplayOnboarding = () => {
    const uid = user?.studentId || user?.teacherId || user?.id || 'default';
    resetOnboardingSeen(role, uid);
    showToast('Panduan singkat diaktifkan kembali untuk halaman Beranda.');
    navigate(role === 'guru' ? '/guru' : '/siswa');
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <PageHeader
        title="Pusat Bantuan"
        subtitle="Jawaban pertanyaan umum, kontak Student Care, serta formulir masukan aplikasi."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon="chat"
            onClick={() => navigate(role === 'guru' ? '/guru/chat' : '/siswa/chat')}
          >
            {role === 'guru' ? 'Buka Pesan Siswa' : 'Hubungi Pengajar'}
          </Button>
        }
      />

      {/* Student Care Direct Contact */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-start gap-3">
          <span className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5">
            support_agent
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink">Hubungi Student Care</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Butuh bantuan akun, penghapusan data, atau kendala teknis? Hubungi tim Student Care kami secara langsung.
            </p>
          </div>
        </div>
        <StudentCareActions />
      </Card>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Panduan Pertama Kali</p>
            <p className="text-xs text-ink-muted mt-0.5">Tampilkan kembali tur 3 langkah Beranda.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={handleReplayOnboarding}>
            Putar Ulang
          </Button>
        </Card>

        <Card className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Aksesibilitas Tampilan</p>
            <p className="text-xs text-ink-muted mt-0.5">Atur ukuran font dan pengurangan gerakan animasi.</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate(role === 'guru' ? '/guru/pengaturan' : '/siswa/pengaturan')}
          >
            Pengaturan
          </Button>
        </Card>
      </div>

      {/* FAQ Accordion */}
      <Section title="Pertanyaan yang Sering Diajukan">
        <div className="space-y-3">
          <Input
            icon="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari topik bantuan..."
          />
          <ScrollChips
            items={topics.map((t) => ({ id: t, label: t }))}
            value={topic}
            onChange={setTopic}
          />
          <div className="bg-surface rounded-xl border border-line divide-y divide-line overflow-hidden">
            {filteredFaqs.length === 0 ? (
              <div className="p-6 text-center text-sm text-ink-muted">
                Tidak ada FAQ yang cocok dengan pencarian Anda.
              </div>
            ) : (
              filteredFaqs.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div key={faq.id}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                      className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-canvas transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="text-xs text-primary font-medium">{faq.topic}</span>
                        <p className="text-sm font-medium text-ink mt-0.5">{faq.question}</p>
                      </div>
                      <span className="material-symbols-outlined text-[20px] text-ink-muted shrink-0">
                        {isOpen ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 text-sm text-ink-muted leading-relaxed">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Section>

      {/* Feedback Form */}
      <Section
        title="Kirim Masukan atau Laporkan Kendala"
        description="Pesan akan masuk ke daftar masukan pengajar di Pengaturan."
      >
        <Card>
          <form onSubmit={handleSubmitFeedback} className="space-y-4">
            <FormField label="Kategori">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="Pertanyaan Umum">Pertanyaan Umum</option>
                <option value="Kendala Teknis">Kendala Teknis</option>
                <option value="Saran Materi & Kuis">Saran Materi &amp; Kuis</option>
                <option value="Sertifikat">Sertifikat</option>
              </Select>
            </FormField>

            <FormField label="Detail Pesan" required>
              <Textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Jelaskan kendala atau saran Anda..."
              />
            </FormField>

            <FormField label="Tangkapan Layar (Opsional)" hint="Format gambar PNG/JPG maksimal 2 MB">
              <label className="min-h-[44px] px-3 py-2 rounded-lg border border-line bg-canvas text-sm text-ink-muted inline-flex items-center gap-2 cursor-pointer hover:border-primary/60">
                <span className="material-symbols-outlined text-[18px] text-primary">attach_file</span>
                <span className="truncate max-w-[220px]">
                  {screenshotName || 'Pilih gambar tangkapan layar'}
                </span>
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            </FormField>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" icon="send">
                Kirim Masukan
              </Button>
            </div>
          </form>
        </Card>
      </Section>
    </div>
  );
};
