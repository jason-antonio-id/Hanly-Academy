import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  useDb,
  dbActions,
  DEFAULT_TEACHER_PROFILE,
  QuickReplyTemplate,
  EDUCATION_LEVEL_LABELS,
  EducationLevel,
} from '../store/db';
import { wipeAllHanlyData } from '../store/persistence';
import { AccessibilitySettingsCard } from '../components/settings/AccessibilitySettingsCard';
import { AiDiagnosticsPanel } from '../components/ai/AiDiagnosticsPanel';
import { AiSimulationBanner } from '../components/ai/AiSimulationBanner';
import { ConfirmModal } from '../components/ConfirmModal';
import { StudentCareActions } from '../config/contact';
import { showToast } from '../utils/toast';
import { createUniqueId } from '../lib/id';
import { getAccessToken } from '../lib/supabase/client';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormField,
  IconButton,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  Switch,
  Tabs,
  Textarea,
} from '../components/ui';

type GuruSettingsTab =
  | 'penilaian'
  | 'pesan'
  | 'live_class'
  | 'ai'
  | 'aksesibilitas'
  | 'akun'
  | 'masukan';

export const GuruPengaturanScreen: React.FC = () => {
  const { user, logout } = useAuth();
  const { db } = useDb();
  const profile = db.teacherProfile || DEFAULT_TEACHER_PROFILE;
  const feedbacks = db.feedbacks || [];

  const [activeTab, setActiveTab] = useState<GuruSettingsTab>('penilaian');

  const [passingGradeHsk4, setPassingGradeHsk4] = useState(70);
  const [minAttendance, setMinAttendance] = useState(db.settings?.minAttendancePercent ?? 75);
  const [autoGradingMC, setAutoGradingMC] = useState(true);
  const [allowLateSubmission, setAllowLateSubmission] = useState(false);

  const [consultEnabled, setConsultEnabled] = useState(profile.consultationHours?.enabled ?? true);
  const [consultStart, setConsultStart] = useState(profile.consultationHours?.startHour ?? '08:00');
  const [consultEnd, setConsultEnd] = useState(profile.consultationHours?.endHour ?? '20:00');
  const [consultSummary, setConsultSummary] = useState(
    profile.consultationHours?.summaryText ?? 'Senin - Sabtu, 08:00 - 20:00 WIB'
  );
  const [quickReplies, setQuickReplies] = useState<QuickReplyTemplate[]>(profile.quickReplies || []);
  const [newShortcut, setNewShortcut] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');

  const [defaultMeetingUrl, setDefaultMeetingUrl] = useState(profile.defaultMeetingLink || '');

  const aiCfg = db.aiSettings || {
    enabled: true,
    dailyQuota: 30,
    language: 'Indonesia' as const,
    defaultEducationLevel: 'sma' as EducationLevel,
  };
  const [aiEnabled, setAiEnabled] = useState(aiCfg.enabled);
  const [aiQuota, setAiQuota] = useState(aiCfg.dailyQuota);
  const [aiLanguage, setAiLanguage] = useState<'Indonesia' | 'Bilingual'>(aiCfg.language);
  const [aiDefaultEdu, setAiDefaultEdu] = useState<EducationLevel>(aiCfg.defaultEducationLevel);
  const [aiSubTab, setAiSubTab] = useState<'pengaturan' | 'diagnostik'>('pengaturan');

  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [confirmWipeAll, setConfirmWipeAll] = useState(false);
  const [wipingAllData, setWipingAllData] = useState(false);

  const userKey = user?.email || user?.id || 'default';

  useEffect(() => {
    setMinAttendance(db.settings?.minAttendancePercent ?? 75);
    if (db.teacherProfile) {
      setConsultEnabled(db.teacherProfile.consultationHours?.enabled ?? true);
      setConsultStart(db.teacherProfile.consultationHours?.startHour ?? '08:00');
      setConsultEnd(db.teacherProfile.consultationHours?.endHour ?? '20:00');
      setConsultSummary(
        db.teacherProfile.consultationHours?.summaryText ?? 'Senin - Sabtu, 08:00 - 20:00 WIB'
      );
      setQuickReplies(db.teacherProfile.quickReplies || []);
      setDefaultMeetingUrl(db.teacherProfile.defaultMeetingLink || '');
    }
  }, [db.settings?.minAttendancePercent, db.teacherProfile]);

  const handleAddQuickReply = () => {
    const cleanShortcut = newShortcut.trim().replace(/^\/+/, '').toLowerCase();
    if (!cleanShortcut || !newTitle.trim() || !newBody.trim()) {
      showToast('Lengkapi kode pintasan, judul, dan isi balasan cepat.');
      return;
    }
    const created: QuickReplyTemplate = {
      id: createUniqueId('qr'),
      shortcut: cleanShortcut,
      title: newTitle.trim(),
      body: newBody.trim(),
    };
    const nextReplies = [...quickReplies, created];
    setQuickReplies(nextReplies);
    dbActions.updateTeacherProfile({ quickReplies: nextReplies });
    setNewShortcut('');
    setNewTitle('');
    setNewBody('');
    showToast(`Balasan cepat /${cleanShortcut} ditambahkan.`);
  };

  const handleDeleteQuickReply = (id: string) => {
    const nextReplies = quickReplies.filter((r) => r.id !== id);
    setQuickReplies(nextReplies);
    dbActions.updateTeacherProfile({ quickReplies: nextReplies });
    showToast('Balasan cepat dihapus.');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    dbActions.updateAppSettings(minAttendance);
    dbActions.updateTeacherProfile({
      consultationHours: {
        enabled: consultEnabled,
        startHour: consultStart,
        endHour: consultEnd,
        days: profile.consultationHours?.days || [1, 2, 3, 4, 5, 6],
        summaryText: consultSummary.trim() || `Setiap hari ${consultStart} - ${consultEnd} WIB`,
      },
      quickReplies,
      defaultMeetingLink: defaultMeetingUrl.trim(),
    });
    showToast('Konfigurasi portal guru disimpan.');
  };

  const handleDeleteFeedback = (feedbackId: string) => {
    dbActions.deleteFeedback(feedbackId);
    showToast('Laporan masukan ditandai selesai & dihapus.');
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

  const handleWipeAllData = async () => {
    setWipingAllData(true);
    try {
      await wipeAllHanlyData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus semua data.');
      setWipingAllData(false);
      setConfirmWipeAll(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl pb-8">
      <PageHeader
        title="Pengaturan Portal Guru"
        subtitle="Atur penilaian, jam konsultasi, integrasi ruang kelas daring, Asisten AI, aksesibilitas, dan akun."
      />

      <Tabs
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'penilaian', icon: 'tune', label: 'Penilaian' },
          { id: 'pesan', icon: 'chat', label: 'Pesan' },
          { id: 'live_class', icon: 'videocam', label: 'Integrasi Live Class' },
          { id: 'ai', icon: 'auto_awesome', label: 'Asisten AI' },
          { id: 'aksesibilitas', icon: 'accessibility_new', label: 'Aksesibilitas' },
          { id: 'akun', icon: 'manage_accounts', label: 'Akun & Keamanan' },
          { id: 'masukan', icon: 'feedback', label: 'Masukan', count: feedbacks.length },
        ]}
      />

      {activeTab === 'ai' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <SegmentedControl
              items={[
                { id: 'pengaturan', label: 'Pengaturan AI' },
                { id: 'diagnostik', label: 'Diagnostik' },
              ]}
              value={aiSubTab}
              onChange={setAiSubTab}
            />
          </div>

          {aiSubTab === 'diagnostik' ? (
            <AiDiagnosticsPanel />
          ) : (
            <div className="space-y-4">
              <AiSimulationBanner role="guru" userId={user?.id || 'guru'} compact />
              <Card padding="lg" className="space-y-5">
              <h2 className="text-base font-semibold text-ink border-b border-line pb-3">
                Pengaturan Asisten AI Guru
              </h2>

              <div className="px-3.5 py-1 bg-canvas rounded-xl border border-line">
                <Switch
                  checked={aiEnabled}
                  onChange={setAiEnabled}
                  label="Aktifkan Asisten AI di Portal Guru"
                  description="Menyediakan penyusun draf rencana pelajaran dan generator soal dengan persetujuan wajib guru."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="Kuota Harian Guru" hint="Batas permintaan AI per hari (5–100)">
                  <Input
                    type="number"
                    min={5}
                    max={100}
                    value={aiQuota}
                    onChange={(e) => setAiQuota(Math.max(5, Math.min(100, Number(e.target.value) || 30)))}
                  />
                </FormField>

                <FormField label="Bahasa Penjelasan AI">
                  <Select
                    value={aiLanguage}
                    onChange={(e) => setAiLanguage(e.target.value as 'Indonesia' | 'Bilingual')}
                  >
                    <option value="Indonesia">Bahasa Indonesia</option>
                    <option value="Bilingual">Bilingual (Indonesia + Mandarin)</option>
                  </Select>
                </FormField>

                <FormField label="Jenjang Bawaan Kelas">
                  <Select
                    value={aiDefaultEdu}
                    onChange={(e) => setAiDefaultEdu(e.target.value as EducationLevel)}
                  >
                    {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((k) => (
                      <option key={k} value={k}>
                        {EDUCATION_LEVEL_LABELS[k]}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <div className="p-3.5 rounded-xl bg-primary-soft border border-primary-border text-xs text-ink-muted space-y-1">
                <p className="font-semibold text-ink">Jaminan Privasi &amp; Kendali Guru</p>
                <p>
                  Data pribadi siswa (nama, email, nilai, jawaban kuis, maupun isi chat) tidak dikirim ke model AI. AI hanya menyusun draf dan tidak pernah mempublikasikan konten ke siswa tanpa persetujuan Anda.
                </p>
              </div>

              <div className="pt-3 border-t border-line flex justify-end">
                <Button
                  icon="check"
                  onClick={() => {
                    dbActions.updateTeacherAiSettings({
                      enabled: aiEnabled,
                      dailyQuota: aiQuota,
                      language: aiLanguage,
                      defaultEducationLevel: aiDefaultEdu,
                    });
                    showToast('Pengaturan Asisten AI diperbarui.');
                  }}
                >
                  Simpan Pengaturan AI
                </Button>
              </div>
            </Card>
            </div>
          )}
        </div>
      )}

      {activeTab === 'aksesibilitas' && <AccessibilitySettingsCard role="guru" userKey={userKey} />}

      {activeTab === 'akun' && (
        <div className="space-y-4">
          <Card padding="lg" className="space-y-3">
            <h2 className="text-base font-semibold text-ink">Informasi Akun &amp; Bantuan</h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              Email pengajar terdaftar: <span className="font-medium text-ink">{profile.email || user?.email || '-'}</span>.
            </p>
            <StudentCareActions compact />
          </Card>

          <Card padding="lg" className="space-y-3 border-danger-border bg-danger-soft/30">
            <div className="flex items-start gap-3">
              <span className="material-symbols-outlined text-[20px] text-danger shrink-0 mt-0.5">warning</span>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-ink">Hapus Akun &amp; Data Saya</h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Menghapus akun pengajar Anda secara permanen dari sistem beserta data terkait. Tindakan ini tidak dapat dibatalkan.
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

      {activeTab === 'masukan' && (
        <div className="space-y-3">
          {feedbacks.length === 0 ? (
            <EmptyState
              icon="mark_chat_read"
              title="Belum ada masukan masuk"
              description="Masukan dan laporan kendala dari siswa melalui Pusat Bantuan akan tampil di sini."
            />
          ) : (
            feedbacks.map((fb) => (
              <Card key={fb.id} padding="md" className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{fb.userName}</span>
                    <Badge tone={fb.role === 'guru' ? 'primary' : 'neutral'}>
                      {fb.role === 'guru' ? 'Guru' : 'Siswa'}
                    </Badge>
                    <Badge tone="warning">{fb.category}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink-subtle tabular-nums">{fb.createdAt}</span>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="check"
                      onClick={() => handleDeleteFeedback(fb.id)}
                    >
                      Tandai Selesai
                    </Button>
                  </div>
                </div>

                <p className="text-sm text-ink leading-relaxed bg-canvas p-3.5 rounded-lg border border-line whitespace-pre-wrap">
                  {fb.message}
                </p>

                {fb.screenshotDataUrl && (
                  <div className="pt-1">
                    <p className="text-xs text-ink-muted mb-1.5">Lampiran tangkapan layar:</p>
                    <img
                      src={fb.screenshotDataUrl}
                      alt={`Lampiran masukan dari ${fb.userName}`}
                      className="max-h-56 rounded-lg border border-line object-contain bg-canvas"
                    />
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {(activeTab === 'penilaian' || activeTab === 'pesan' || activeTab === 'live_class') && (
        <form onSubmit={handleSave}>
          <Card padding="lg" className="space-y-6">
            {activeTab === 'penilaian' && (
              <div className="space-y-5">
                <h2 className="text-base font-semibold text-ink border-b border-line pb-3">
                  Parameter Penilaian &amp; Kehadiran Minimum
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField label="Ambang Kelulusan Standar (%)">
                    <Select
                      value={passingGradeHsk4}
                      onChange={(e) => setPassingGradeHsk4(Number(e.target.value))}
                      className="text-base sm:text-sm"
                    >
                      <option value={60}>60% (Standar Dasar)</option>
                      <option value={70}>70% (Standar Menengah)</option>
                      <option value={80}>80% (Standar Lanjutan)</option>
                    </Select>
                  </FormField>

                  <FormField label="Syarat Kehadiran Minimum (%)">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={minAttendance}
                      onChange={(e) => setMinAttendance(Number(e.target.value))}
                      className="text-base sm:text-sm"
                    />
                  </FormField>
                </div>

                <div className="divide-y divide-line border-t border-b border-line">
                  <Switch
                    checked={autoGradingMC}
                    onChange={setAutoGradingMC}
                    label="Auto-Grading Pilihan Ganda"
                    description="Kuis pilihan ganda dan ketik pinyin otomatis dikoreksi saat siswa mengumpulkan."
                  />
                  <Switch
                    checked={allowLateSubmission}
                    onChange={setAllowLateSubmission}
                    label="Izinkan Pengumpulan Susulan"
                    description="Mahasiswa dapat mengerjakan kuis setelah tenggat berakhir."
                  />
                </div>
              </div>
            )}

            {activeTab === 'live_class' && (
              <div className="space-y-4">
                <h2 className="text-base font-semibold text-ink border-b border-line pb-3">
                  Integrasi Live Class
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Masukkan tautan rapat video bawaan Anda (Zoom, Google Meet, atau platform lain) sebagai nilai awal saat membuat kelas atau agenda baru. Biarkan kosong jika setiap kelas memiliki tautan berbeda.
                </p>
                <FormField label="Tautan Ruang Kelas Daring Bawaan" hint="Opsional, kosong secara bawaan">
                  <Input
                    type="url"
                    value={defaultMeetingUrl}
                    onChange={(e) => setDefaultMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="text-base sm:text-sm"
                  />
                </FormField>
              </div>
            )}

            {activeTab === 'pesan' && (
              <div className="space-y-6">
                <div className="space-y-4">
                  <h2 className="text-base font-semibold text-ink border-b border-line pb-3">
                    Jam Konsultasi Chat Pengajar
                  </h2>

                  <div className="px-3.5 py-1 bg-canvas rounded-xl border border-line">
                    <Switch
                      checked={consultEnabled}
                      onChange={setConsultEnabled}
                      label="Balasan Otomatis di Luar Jam Konsultasi"
                      description="Mengirim catatan otomatis maks. 1 kali per hari jika siswa mengirim pesan di luar jadwal."
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    <FormField label="Jam Mulai (WIB)">
                      <Input
                        type="time"
                        value={consultStart}
                        onChange={(e) => setConsultStart(e.target.value)}
                        className="text-base sm:text-sm"
                      />
                    </FormField>
                    <FormField label="Jam Selesai (WIB)">
                      <Input
                        type="time"
                        value={consultEnd}
                        onChange={(e) => setConsultEnd(e.target.value)}
                        className="text-base sm:text-sm"
                      />
                    </FormField>
                    <FormField label="Label Ringkasan Jam">
                      <Input
                        type="text"
                        value={consultSummary}
                        onChange={(e) => setConsultSummary(e.target.value)}
                        className="text-base sm:text-sm"
                      />
                    </FormField>
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-line">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Template Balasan Cepat (Ketik &ldquo;/&rdquo; di Chat)
                    </h3>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Memudahkan pengajar membalas pertanyaan umum dengan mengetik garis miring di kolom pesan.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {quickReplies.map((qr) => (
                      <div
                        key={qr.id}
                        className="p-3.5 rounded-xl bg-canvas border border-line flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="px-2 py-0.5 rounded bg-primary-soft text-primary font-semibold">
                              /{qr.shortcut}
                            </code>
                            <span className="font-semibold text-ink">{qr.title}</span>
                          </div>
                          <p className="text-ink-muted text-sm">{qr.body}</p>
                        </div>
                        <IconButton
                          icon="delete"
                          label={`Hapus template ${qr.shortcut}`}
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteQuickReply(qr.id)}
                          className="text-danger hover:bg-danger-soft"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="p-4 rounded-xl bg-primary-soft border border-primary-border space-y-3">
                    <p className="text-sm font-semibold text-primary-dark">Tambah Template Balasan Cepat</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        type="text"
                        value={newShortcut}
                        onChange={(e) => setNewShortcut(e.target.value)}
                        placeholder="Kode pintasan (misal: materi)"
                        className="text-base sm:text-sm"
                      />
                      <Input
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="Judul singkat template"
                        className="text-base sm:text-sm"
                      />
                    </div>
                    <Textarea
                      rows={2}
                      value={newBody}
                      onChange={(e) => setNewBody(e.target.value)}
                      placeholder="Isi pesan template..."
                      className="text-base sm:text-sm"
                    />
                    <Button variant="secondary" size="sm" icon="add" onClick={handleAddQuickReply}>
                      Tambah Template
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-line flex justify-end">
              <Button type="submit" icon="check">
                Simpan Konfigurasi Portal
              </Button>
            </div>
          </Card>
        </form>
      )}

      <Card padding="lg" className="space-y-3 border-danger-border bg-danger-soft/30">
        <div className="flex items-start gap-3">
          <span className="material-symbols-outlined text-[20px] text-danger shrink-0 mt-0.5">
            delete_sweep
          </span>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-ink">Zona Bahaya: Hapus Semua Data</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Membersihkan seluruh kelas, jadwal, materi, kuis, nilai, notifikasi, pesan chat, dan cache offline hingga aplikasi kembali ke keadaan kosong bersih. Akun login Anda tetap aman.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <Button
            variant="danger"
            icon="delete_forever"
            disabled={wipingAllData}
            onClick={() => setConfirmWipeAll(true)}
          >
            {wipingAllData ? 'Menghapus...' : 'Hapus Semua Data'}
          </Button>
        </div>
      </Card>

      <ConfirmModal
        isOpen={confirmDeleteAccount}
        title="Hapus Akun & Data Secara Permanen?"
        message="Seluruh data akun pengajar Anda akan dihapus permanen dan Anda akan keluar dari aplikasi."
        confirmLabel={deletingAccount ? 'Menghapus...' : 'Ya, Hapus Akun Saya'}
        confirming={deletingAccount}
        variant="danger"
        onCancel={() => setConfirmDeleteAccount(false)}
        onConfirm={handleDeleteAccount}
      />

      <ConfirmModal
        isOpen={confirmWipeAll}
        title="Hapus Semua Data Aplikasi?"
        message="Seluruh kelas, jadwal, materi, kuis, riwayat percobaan, pesan, notifikasi, serta berkas penyimpanan milik pengajar akan dihapus permanen dan aplikasi akan dimuat ulang ke keadaan kosong."
        confirmLabel={wipingAllData ? 'Menghapus Semua Data...' : 'Hapus Semua Data'}
        confirming={wipingAllData}
        requireTypedText="HAPUS"
        variant="danger"
        onCancel={() => setConfirmWipeAll(false)}
        onConfirm={handleWipeAllData}
      />
    </div>
  );
};
