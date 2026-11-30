import React from 'react';
import { BRAND } from '../config/brand';
import { CONTACT, StudentCareActions } from '../config/contact';
import { Button, Sheet } from './ui';

interface PrivacyPolicySheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyPolicySheet: React.FC<PrivacyPolicySheetProps> = ({ isOpen, onClose }) => {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={`Ketentuan Layanan & Kebijakan Privasi ${BRAND.en}`}
      maxWidth="max-w-lg"
      footer={<Button onClick={onClose}>Saya Mengerti</Button>}
    >
      <div className="space-y-4 text-xs sm:text-sm text-ink-muted leading-relaxed">
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-ink">1. Data yang Dikumpulkan</h3>
          <p>
            {BRAND.en} menyimpan informasi akun (nama lengkap, alamat email, nomor WhatsApp opsional, universitas/institusi opsional), keanggotaan kelas, nilai kuis, catatan belajar pribadi, pesan bimbingan dengan pengajar, serta riwayat fitur AI yang Anda aktifkan secara sadar.
          </p>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-ink">2. Perlindungan Privasi &amp; Fitur AI</h3>
          <p>
            Identitas pribadi siswa (nama lengkap, email, nomor telepon, nilai ujian, dan riwayat percakapan pribadi) tidak dikirimkan ke model AI. Fitur AI siswa aktif hanya setelah disetujui pengajar kelas dan Anda dapat mencabut persetujuan atau menghapus data AI kapan saja di menu Pengaturan &gt; Privasi AI.
          </p>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold text-ink">3. Permintaan Penghapusan Data</h3>
          <p>
            Anda dapat menghapus akun dan seluruh data Anda secara langsung melalui menu{' '}
            <span className="font-medium text-ink">Pengaturan Akun &gt; Hapus akun dan data saya</span>, atau mengajukan permintaan penghapusan data ke Tim Student Care kami:
          </p>
          <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-2">
            <p className="text-xs font-semibold text-ink">
              Student Care ({CONTACT.email} · {CONTACT.phoneDisplay})
            </p>
            <StudentCareActions compact />
          </div>
        </div>
      </div>
    </Sheet>
  );
};
