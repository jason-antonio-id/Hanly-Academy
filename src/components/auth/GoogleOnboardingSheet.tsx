import React, { useState, useEffect } from 'react';
import { Sheet, Button, FormField, Input } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../utils/toast';

export const GoogleOnboardingSheet: React.FC = () => {
  const { user, needsOnboarding, completeOnboarding } = useAuth();
  const [fullName, setFullName] = useState(user?.name || '');
  const [whatsapp, setWhatsapp] = useState(user?.whatsapp || '');
  const [university, setUniversity] = useState(user?.university || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.name || '');
      setWhatsapp(user.whatsapp || '');
      setUniversity(user.university || '');
    }
  }, [user]);

  if (!needsOnboarding || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showToast('Nama lengkap wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      await completeOnboarding({
        fullName: fullName.trim(),
        whatsapp: whatsapp.trim() || undefined,
        university: university.trim() || undefined,
      });
      showToast('Profil awal berhasil dilengkapi!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      isOpen={needsOnboarding}
      onClose={() => {}}
      title="Lengkapi Data Profil Anda"
      subtitle="Selamat datang di Hanly Academy! Lengkapi data singkat berikut sebelum mulai belajar."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Nama Lengkap" required>
          <Input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Masukkan nama lengkap Anda"
            required
          />
        </FormField>

        <FormField label="No. WhatsApp" hint="Opsional">
          <Input
            type="tel"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="081234567890"
          />
        </FormField>

        <FormField label="Universitas / Institusi" hint="Opsional">
          <Input
            type="text"
            value={university}
            onChange={(e) => setUniversity(e.target.value)}
            placeholder="Nama kampus atau sekolah"
          />
        </FormField>

        <div className="flex justify-end pt-2 border-t border-line">
          <Button type="submit" loading={saving} disabled={saving} icon="check">
            Simpan &amp; Lanjutkan
          </Button>
        </div>
      </form>
    </Sheet>
  );
};
