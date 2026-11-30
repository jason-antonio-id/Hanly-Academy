import React, { useState, useEffect } from 'react';
import { useDb, dbActions, DEFAULT_TEACHER_PROFILE } from '../store/db';
import { useAuth } from '../context/AuthContext';
import { Avatar } from '../components/Branding';
import { showToast } from '../utils/toast';
import { Badge, Button, Card, FormField, Input, PageHeader, Sheet, Textarea } from '../components/ui';

export const GuruProfilScreen: React.FC = () => {
  const { user } = useAuth();
  const { db } = useDb();
  const profile = db.teacherProfile || DEFAULT_TEACHER_PROFILE;

  const [showEditModal, setShowEditModal] = useState(false);

  const [name, setName] = useState(profile.name || user?.name || '');
  const [email, setEmail] = useState(profile.email || user?.email || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [titleRole, setTitleRole] = useState(profile.titleRole || '');
  const [univBg, setUnivBg] = useState(profile.univBg || '');
  const [certifications, setCertifications] = useState(profile.certifications || '');
  const [bio, setBio] = useState(profile.bio || '');

  useEffect(() => {
    setName(profile.name || user?.name || '');
    setEmail(profile.email || user?.email || '');
    setPhone(profile.phone || '');
    setTitleRole(profile.titleRole || '');
    setUnivBg(profile.univBg || '');
    setCertifications(profile.certifications || '');
    setBio(profile.bio || '');
  }, [profile, user]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    dbActions.updateTeacherProfile({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      titleRole: titleRole.trim(),
      univBg: univBg.trim(),
      certifications: certifications.trim(),
      bio: bio.trim(),
    });
    showToast('Profil pengajar diperbarui.');
    setShowEditModal(false);
  };

  return (
    <div className="space-y-5 max-w-4xl pb-8">
      <PageHeader
        title={`Profil Pengajar${name ? ` · ${name}` : ''}`}
        subtitle="Informasi pengajar yang tampil di ruang kelas dan sertifikat penyelesaian kelas."
        actions={
          <Button icon="edit" onClick={() => setShowEditModal(true)}>
            Edit Profil Pengajar
          </Button>
        }
      />

      <Card padding="lg" className="space-y-6">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 pb-5 border-b border-line">
          <Avatar name={name || 'Pengajar'} size="xl" />

          <div className="text-center sm:text-left space-y-2 min-w-0 flex-1">
            {titleRole && <Badge tone="primary">{titleRole}</Badge>}
            <h2 className="text-xl font-semibold text-ink">{name || 'Belum ada nama tampilan'}</h2>
            <p className="text-sm text-ink-muted max-w-xl leading-relaxed">
              {bio || 'Tambahkan biografi singkat agar siswa mengenal latar belakang mengajar Anda.'}
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-1 text-xs text-primary font-medium">
              {email && <span className="break-all">{email}</span>}
              {email && phone && <span className="hidden sm:inline text-ink-subtle">·</span>}
              {phone && <span>{phone}</span>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2 p-4 bg-canvas rounded-xl border border-line">
            <h3 className="font-semibold text-ink text-sm border-b border-line pb-2">
              Latar Belakang Akademik
            </h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              {univBg || 'Belum diisi. Klik Edit Profil Pengajar untuk melengkapi.'}
            </p>
          </div>

          <div className="space-y-2 p-4 bg-canvas rounded-xl border border-line">
            <h3 className="font-semibold text-ink text-sm border-b border-line pb-2">
              Kualifikasi &amp; Pengalaman Mengajar
            </h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              {certifications || 'Belum diisi. Tambahkan kualifikasi atau fokus pengajaran Anda.'}
            </p>
          </div>
        </div>
      </Card>

      <Sheet
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Edit Profil Pengajar"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowEditModal(false)}>
              Batal
            </Button>
            <Button type="submit" form="edit-teacher-profile-form" icon="check">
              Simpan Perubahan
            </Button>
          </>
        }
      >
        <form id="edit-teacher-profile-form" onSubmit={handleSaveProfile} className="space-y-3.5">
          <FormField label="Nama Lengkap / Panggilan Mengajar" required>
            <Input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Nama Anda (Laoshi)"
              className="text-base sm:text-sm"
              required
            />
          </FormField>

          <FormField label="Email Pengajar" required>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@domain.com"
              className="text-base sm:text-sm"
              required
            />
          </FormField>

          <FormField label="Nomor Kontak / Telepon">
            <Input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="081234567890"
              className="text-base sm:text-sm"
            />
          </FormField>

          <FormField label="Peran / Jabatan Mengajar">
            <Input
              type="text"
              value={titleRole}
              onChange={(e) => setTitleRole(e.target.value)}
              placeholder="Contoh: Pengajar Bahasa Mandarin"
              className="text-base sm:text-sm"
            />
          </FormField>

          <FormField label="Latar Belakang Akademik">
            <Input
              type="text"
              value={univBg}
              onChange={(e) => setUnivBg(e.target.value)}
              placeholder="Pendidikan atau pengalaman mengajar"
              className="text-base sm:text-sm"
            />
          </FormField>

          <FormField label="Kualifikasi Keahlian">
            <Input
              type="text"
              value={certifications}
              onChange={(e) => setCertifications(e.target.value)}
              placeholder="Opsional"
              className="text-base sm:text-sm"
            />
          </FormField>

          <FormField label="Biografi Ringkas">
            <Textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Ceritakan pendekatan mengajar Anda secara singkat..."
              className="text-base sm:text-sm"
            />
          </FormField>
        </form>
      </Sheet>
    </div>
  );
};
