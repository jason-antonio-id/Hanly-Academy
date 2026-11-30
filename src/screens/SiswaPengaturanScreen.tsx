import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useDb, dbActions } from '../store/db';
import { Avatar } from '../components/Branding';
import { showToast } from '../utils/toast';
import { StudentProfileTab } from '../components/settings/StudentSettingsTabs';
import { AccessibilitySettingsCard } from '../components/settings/AccessibilitySettingsCard';
import { StudentAiPrivacyCard } from '../components/settings/StudentAiPrivacyCard';
import { StudentSupportModal } from '../components/settings/StudentSettingsModals';
import { ConfirmModal } from '../components/ConfirmModal';
import { Badge, Button, Card, PageHeader, Tabs } from '../components/ui';
import { StudentCareActions } from '../config/contact';
import { getAccessToken } from '../lib/supabase/client';

type SettingsTab = 'profil' | 'privasi_ai' | 'aksesibilitas' | 'akun';

export const SiswaPengaturanScreen: React.FC = () => {
  const { user, logout } = useAuth();
  const { db } = useDb();

  const currentStudent = user
    ? db.students.find(
        (s) =>
          (user.studentId && s.id === user.studentId) ||
          s.email.toLowerCase() === user.email.toLowerCase()
      )
    : undefined;

  const [activeTab, setActiveTab] = useState<SettingsTab>('profil');

  const [name, setName] = useState(currentStudent?.name || user?.name || '');
  const [hanzi, setHanzi] = useState(currentStudent?.hanzi || '');
  const [univ, setUniv] = useState(currentStudent?.univ || user?.university || '');
  const [email] = useState(currentStudent?.email || user?.email || '');
  const [phone, setPhone] = useState(currentStudent?.whatsapp || user?.whatsapp || '');

  const [showSupportModal, setShowSupportModal] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const userKey = user?.email || user?.id || 'default';

  useEffect(() => {
    if (currentStudent) {
      setName(currentStudent.name);
      setHanzi(currentStudent.hanzi || '');
      setUniv(currentStudent.univ || '');
      setPhone(currentStudent.whatsapp || '');
    } else if (user) {
      setName(user.name || '');
      setUniv(user.university || '');
      setPhone(user.whatsapp || '');
    }
  }, [currentStudent, user]);

  const handleSaveAll = () => {
    if (currentStudent) {
      dbActions.updateStudentProfile(currentStudent.id, {
        name: name.trim(),
        hanzi: hanzi.trim(),
        univ: univ.trim(),
        whatsapp: phone.trim(),
      });
    }
    showToast('Perubahan profil disimpan.');
  };

  const handleReset = () => {
    if (currentStudent) {
      setName(currentStudent.name);
      setHanzi(currentStudent.hanzi || '');
      setUniv(currentStudent.univ || '');
      setPhone(currentStudent.whatsapp || '');
    }
    showToast('Dikembalikan ke data tersimpan.');
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        throw new Error('Sesi akun tidak aktif. Silakan masuk ulang.');
      }
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal menghapus akun.');
      }
      showToast('Akun dan data Anda telah dihapus.');
      await logout();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setDeletingAccount(false);
      setConfirmDeleteAccount(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-8">
      <PageHeader
        title="Pengaturan Akun"
        subtitle="Kelola profil siswa, privasi fitur AI, aksesibilitas tampilan, dan keamanan akun."
      />

      <Tabs
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'profil', icon: 'account_circle', label: 'Profil' },
          { id: 'privasi_ai', icon: 'verified_user', label: 'Privasi AI' },
          { id: 'aksesibilitas', icon: 'accessibility_new', label: 'Aksesibilitas' },
          { id: 'akun', icon: 'manage_accounts', label: 'Akun & Keamanan' },
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-5">
          {activeTab === 'profil' && (
            <>
              <StudentProfileTab
                name={name}
                setName={setName}
                hanzi={hanzi}
                setHanzi={setHanzi}
                univ={univ}
                setUniv={setUniv}
                email={email}
                phone={phone}
                setPhone={setPhone}
              />
              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
                <Button variant="secondary" onClick={handleReset}>
                  Batal
                </Button>
                <Button icon="check" onClick={handleSaveAll}>
                  Simpan Perubahan
                </Button>
              </div>
            </>
          )}

          {activeTab === 'privasi_ai' && (
            <StudentAiPrivacyCard studentId={currentStudent?.id || user?.studentId || user?.id || ''} />
          )}

          {activeTab === 'aksesibilitas' && (
            <AccessibilitySettingsCard role="siswa" userKey={userKey} />
          )}

          {activeTab === 'akun' && (
            <div className="space-y-4">
              <Card padding="lg" className="space-y-3">
                <h2 className="text-base font-semibold text-ink">Informasi Akun &amp; Bantuan</h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Email terdaftar: <span className="font-medium text-ink">{email || '-'}</span>. Untuk permintaan bantuan atau penghapusan data manual, Anda juga dapat menghubungi Student Care.
                </p>
                <StudentCareActions compact />
              </Card>

              <Card padding="lg" className="space-y-3 border-danger-border bg-danger-soft/30">
                <div className="flex items-start gap-3">
                  <span className="material-symbols-outlined text-[20px] text-danger shrink-0 mt-0.5">
                    warning
                  </span>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">Hapus Akun &amp; Data Saya</h3>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      Menghapus akun Anda secara permanen beserta catatan pribadi, flashcard, riwayat chat, data AI, dan file yang Anda unggah. Tindakan ini tidak dapat dibatalkan.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="secondary"
                    icon="delete_forever"
                    disabled={deletingAccount}
                    onClick={() => setConfirmDeleteAccount(true)}
                  >
                    Hapus akun dan data saya
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-4">
          <Card padding="md" className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
              <span className="text-xs font-medium text-primary">Kartu Peserta Kelas</span>
              <Badge tone="success" dot>
                Aktif
              </Badge>
            </div>

            <div className="flex items-center gap-3">
              <Avatar name={name || 'Siswa'} size="md" />
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-ink truncate">{name || 'Belum diisi'}</h4>
                {hanzi && <p className="text-xs text-primary font-chinese truncate">{hanzi}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-line text-xs">
              <div>
                <p className="text-ink-subtle">ID Peserta</p>
                <p className="font-mono font-medium text-ink mt-0.5 truncate">
                  {user?.id?.slice(0, 8) || '-'}
                </p>
              </div>
              <div>
                <p className="text-ink-subtle">Institusi</p>
                <p className="font-medium text-ink truncate mt-0.5">{univ || '-'}</p>
              </div>
            </div>
          </Card>

          <Card tone="soft" padding="md" className="space-y-2.5">
            <div className="flex items-center gap-2 text-primary">
              <span className="material-symbols-outlined text-[20px]">support_agent</span>
              <h4 className="text-sm font-semibold text-ink">Butuh Bantuan Akun?</h4>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Tim Student Care Hanly Academy siap membantu kendala akun dan permintaan penghapusan data.
            </p>
            <Button size="sm" variant="secondary" onClick={() => setShowSupportModal(true)}>
              Hubungi Student Care
            </Button>
          </Card>
        </div>
      </div>

      <StudentSupportModal
        isOpen={showSupportModal}
        onClose={() => setShowSupportModal(false)}
        onConfirm={() => setShowSupportModal(false)}
      />

      <ConfirmModal
        isOpen={confirmDeleteAccount}
        title="Hapus Akun & Data Secara Permanen?"
        message="Seluruh data akun, profil, catatan, flashcard, riwayat chat, dan data AI Anda akan dihapus permanen dan Anda akan keluar dari sistem."
        confirmLabel={deletingAccount ? 'Menghapus...' : 'Ya, Hapus Akun Saya'}
        variant="danger"
        onCancel={() => setConfirmDeleteAccount(false)}
        onConfirm={handleDeleteAccount}
      />
    </div>
  );
};
