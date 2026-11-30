import React from 'react';
import { Avatar } from '../Branding';
import { Card, FormField, Input } from '../ui';

interface ProfileTabProps {
  name: string;
  setName: (v: string) => void;
  hanzi: string;
  setHanzi: (v: string) => void;
  univ: string;
  setUniv: (v: string) => void;
  email: string;
  phone: string;
  setPhone: (v: string) => void;
}

export const StudentProfileTab: React.FC<ProfileTabProps> = ({
  name,
  setName,
  hanzi,
  setHanzi,
  univ,
  setUniv,
  email,
  phone,
  setPhone,
}) => (
  <Card padding="lg" className="space-y-5">
    <div className="pb-3 border-b border-line">
      <h2 className="text-base font-semibold text-ink flex items-center gap-2">
        <span className="material-symbols-outlined text-primary text-[20px]">badge</span>
        <span>Informasi Profil Siswa</span>
      </h2>
      <p className="text-xs text-ink-muted mt-0.5">
        Identitas yang tampil pada kartu peserta kelas dan sertifikat penyelesaian kelas.
      </p>
    </div>

    <div className="p-4 rounded-xl bg-canvas border border-line flex flex-col sm:flex-row items-center gap-4">
      <Avatar name={name || 'Siswa'} size="lg" />
      <div className="flex-1 text-center sm:text-left space-y-1">
        <h3 className="text-sm font-semibold text-ink">Inisial Profil</h3>
        <p className="text-xs text-ink-muted">
          Avatar dihasilkan otomatis dari inisial nama lengkap Anda.
        </p>
      </div>
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <FormField label="Nama Lengkap" required>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Masukkan nama lengkap"
        />
      </FormField>

      <FormField label="Nama Mandarin & Pinyin" hint="Opsional">
        <Input
          value={hanzi}
          onChange={(e) => setHanzi(e.target.value)}
          placeholder="Opsional"
        />
      </FormField>

      <FormField label="Asal Universitas / Institusi" className="md:col-span-2">
        <Input
          value={univ}
          onChange={(e) => setUniv(e.target.value)}
          placeholder="Nama kampus atau institusi"
        />
      </FormField>

      <FormField label="Email Akun" hint="Terhubung dengan login akun">
        <Input readOnly type="email" value={email} className="bg-canvas text-ink-muted cursor-not-allowed" />
      </FormField>

      <FormField label="Nomor WhatsApp / Telepon">
        <Input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="081234567890"
        />
      </FormField>
    </div>
  </Card>
);
