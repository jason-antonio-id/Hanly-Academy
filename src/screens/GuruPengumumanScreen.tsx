import React, { useState } from 'react';
import {
  useDb,
  dbActions,
  AnnouncementEntity,
  FileAttachment,
  TargetSpec,
  normalizeTargetSpec,
} from '../store/db';
import { FileUploader } from '../components/FileUploader';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { TargetPicker } from '../components/TargetPicker';
import { RichTextEditor } from '../components/RichTextEditor';
import { RichText } from '../components/RichText';
import { ConfirmModal } from '../components/ConfirmModal';
import { showToast } from '../utils/toast';
import { todayStr, formatPostedAt } from '../lib/date';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormField,
  Input,
  PageHeader,
  Select,
  Sheet,
  Tabs,
} from '../components/ui';

type AnnouncementTab = 'Semua' | 'sent' | 'scheduled' | 'draft';

export const GuruPengumumanScreen: React.FC = () => {
  const { db } = useDb();
  const announcements = db.announcements;

  const [activeTab, setActiveTab] = useState<AnnouncementTab>('Semua');
  const [showModal, setShowModal] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('Akademik');
  const [priority, setPriority] = useState<AnnouncementEntity['priority']>('Normal');
  const [target, setTarget] = useState<TargetSpec>({
    mode: 'all',
    classIds: [],
    studentIds: [],
  });
  const [sendSchedule, setSendSchedule] = useState<'now' | 'later'>('now');
  const [scheduleDate, setScheduleDate] = useState(() => todayStr());
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);

  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [annToDelete, setAnnToDelete] = useState<AnnouncementEntity | null>(null);

  const openCreateModal = () => {
    setEditingAnnId(null);
    setTitle('');
    setBody('');
    setCategory('Akademik');
    setPriority('Normal');
    setTarget({ mode: 'all', classIds: [], studentIds: [] });
    setSendSchedule('now');
    setScheduleDate(todayStr());
    setAttachments([]);
    setShowModal(true);
  };

  const openEditModal = (ann: AnnouncementEntity) => {
    setEditingAnnId(ann.id);
    setTitle(ann.title);
    setBody(ann.body);
    setCategory(ann.category);
    setPriority(ann.priority);
    setTarget(ann.target || { mode: 'all', classIds: [], studentIds: [] });
    setSendSchedule(ann.status === 'scheduled' ? 'later' : 'now');
    setScheduleDate(ann.sendAt || todayStr());
    setAttachments([...(ann.attachments || [])]);
    setShowModal(true);
  };

  const handleSaveAnnouncement = (e: React.FormEvent, forceStatus?: 'draft' | 'sent') => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      showToast('Harap lengkapi judul dan isi pengumuman');
      return;
    }

    let finalStatus: AnnouncementEntity['status'] = 'sent';
    if (forceStatus) {
      finalStatus = forceStatus;
    } else if (sendSchedule === 'later') {
      finalStatus = 'scheduled';
    }

    const norm = normalizeTargetSpec(target);
    dbActions.saveAnnouncement({
      id: editingAnnId || undefined,
      title,
      body,
      category,
      priority,
      target: norm,
      channels: ['Portal Web', 'Notifikasi Broadcast'],
      sendAt: sendSchedule === 'now' ? todayStr() : scheduleDate,
      status: finalStatus,
      attachments,
    });

    showToast(`Pengumuman "${title}" ${finalStatus === 'sent' ? 'diterbitkan' : 'disimpan'}.`);
    setShowModal(false);
  };

  const handleDeleteConfirm = () => {
    if (annToDelete) {
      dbActions.deleteAnnouncement(annToDelete.id);
      showToast(`Pengumuman "${annToDelete.title}" telah dihapus.`);
      setAnnToDelete(null);
    }
  };

  const filteredAnnouncements = announcements.filter((a) => {
    if (activeTab === 'Semua') return true;
    return a.status === activeTab;
  });

  const statusLabel: Record<AnnouncementEntity['status'], string> = {
    sent: 'Terkirim',
    scheduled: 'Terjadwal',
    draft: 'Draf',
    archived: 'Diarsipkan',
  };

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Pengumuman & Broadcast"
        subtitle={`${announcements.length} siaran · Tersinkron langsung ke beranda dan notifikasi siswa.`}
        actions={
          <Button icon="campaign" onClick={openCreateModal}>
            Buat Pengumuman
          </Button>
        }
      />

      <Tabs
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'Semua', label: 'Semua', count: announcements.length },
          { id: 'sent', label: 'Terkirim', count: announcements.filter((a) => a.status === 'sent').length },
          { id: 'scheduled', label: 'Terjadwal', count: announcements.filter((a) => a.status === 'scheduled').length },
          { id: 'draft', label: 'Draf', count: announcements.filter((a) => a.status === 'draft').length },
        ]}
      />

      {filteredAnnouncements.length === 0 ? (
        <EmptyState
          icon="campaign"
          title="Belum ada pengumuman pada status ini"
          description="Buat pengumuman baru untuk menyampaikan jadwal, tugas, atau informasi beasiswa."
          action={
            <Button variant="secondary" icon="add" onClick={openCreateModal}>
              Buat Pengumuman
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredAnnouncements.map((ann) => {
            const reach =
              ann.target?.mode === 'all'
                ? 'Semua Siswa'
                : ann.target?.mode === 'classes'
                ? `Kelas (${ann.target.classIds.length})`
                : `${ann.target?.studentIds?.length || 0} Siswa Spesifik`;

            return (
              <Card key={ann.id} padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="primary">{ann.category}</Badge>
                    <Badge tone={ann.priority === 'High' ? 'danger' : 'neutral'}>
                      Prioritas: {ann.priority}
                    </Badge>
                    <Badge tone={ann.status === 'sent' ? 'success' : ann.status === 'scheduled' ? 'warning' : 'neutral'}>
                      {statusLabel[ann.status]}
                    </Badge>
                  </div>
                  <span className="text-xs text-ink-subtle inline-flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">schedule</span>
                    <span>{formatPostedAt(ann.createdAt || ann.sendAt)}</span>
                  </span>
                </div>

                <div>
                  <h3 className="font-semibold text-base text-ink">{ann.title}</h3>
                  <div className="text-sm text-ink-muted leading-relaxed mt-1">
                    <RichText html={ann.body} />
                  </div>
                </div>

                {ann.attachments && ann.attachments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {ann.attachments.map((file) => (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => setPreviewFile(file)}
                        className="px-3 min-h-[40px] max-w-full rounded-lg bg-canvas border border-line text-primary font-medium text-xs inline-flex items-center gap-1.5 hover:bg-primary-soft transition-colors cursor-pointer tap-press"
                      >
                        <span className="material-symbols-outlined text-[16px] shrink-0">picture_as_pdf</span>
                        <span className="truncate">{file.name}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                  <span>
                    Sasaran: <span className="font-medium text-ink">{reach}</span>
                  </span>

                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" icon="edit" onClick={() => openEditModal(ann)}>
                      Edit
                    </Button>
                    <Button variant="danger" size="sm" icon="delete" onClick={() => setAnnToDelete(ann)}>
                      Hapus
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Sheet
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingAnnId ? 'Edit Pengumuman' : 'Buat Pengumuman Baru'}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={(e) => handleSaveAnnouncement(e, 'draft')}>
              Simpan Draf
            </Button>
            <Button type="submit" form="announcement-form" icon="send">
              Terbitkan
            </Button>
          </>
        }
      >
        <form id="announcement-form" onSubmit={handleSaveAnnouncement} className="space-y-4">
          <FormField label="Judul Pengumuman" required>
            <Input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Jadwal Ujian Tryout HSK 4 Semester Ganjil"
              className="text-base sm:text-sm"
              required
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Kategori">
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="text-base sm:text-sm"
              >
                <option value="Akademik">Akademik</option>
                <option value="Beasiswa">Beasiswa</option>
                <option value="Ujian">Ujian &amp; Tryout</option>
                <option value="Pengumuman Umum">Pengumuman Umum</option>
              </Select>
            </FormField>

            <FormField label="Prioritas">
              <Select
                value={priority}
                onChange={(e) => setPriority(e.target.value as AnnouncementEntity['priority'])}
                className="text-base sm:text-sm"
              >
                <option value="Normal">Normal</option>
                <option value="Medium">Medium</option>
                <option value="High">Tinggi</option>
              </Select>
            </FormField>
          </div>

          <div className="pt-2 border-t border-line">
            <TargetPicker
              value={target}
              onChange={setTarget}
              label="Target Penerima Pengumuman"
            />
          </div>

          <div className="pt-2 border-t border-line">
            <RichTextEditor
              label="Isi Pesan Broadcast"
              value={body}
              onChange={setBody}
              placeholder="Tuliskan detail pengumuman yang akan dikirim ke dashboard siswa..."
              minHeight="140px"
            />
          </div>

          <FileUploader
            files={attachments}
            onChange={setAttachments}
            label="Lampiran Berkas PDF Pengumuman"
          />

          <div className="space-y-2 pt-2 border-t border-line">
            <p className="text-sm font-medium text-ink">Waktu Pengiriman</p>
            <div className="flex flex-wrap items-center gap-4 text-sm text-ink">
              <label className="flex items-center gap-2 min-h-[44px] cursor-pointer">
                <input
                  type="radio"
                  name="sendSchedule"
                  checked={sendSchedule === 'now'}
                  onChange={() => setSendSchedule('now')}
                  className="w-4 h-4 accent-primary"
                />
                <span>Kirim Langsung Sekarang</span>
              </label>
              <label className="flex items-center gap-2 min-h-[44px] cursor-pointer">
                <input
                  type="radio"
                  name="sendSchedule"
                  checked={sendSchedule === 'later'}
                  onChange={() => setSendSchedule('later')}
                  className="w-4 h-4 accent-primary"
                />
                <span>Jadwalkan Tanggal Tertentu</span>
              </label>
            </div>

            {sendSchedule === 'later' && (
              <Input
                type="date"
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className="w-full sm:w-52 text-base sm:text-sm"
              />
            )}
          </div>
        </form>
      </Sheet>

      <FilePreviewModal
        isOpen={!!previewFile}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />

      <ConfirmModal
        isOpen={!!annToDelete}
        title="Hapus Pengumuman Broadcast?"
        message={`Apakah Anda yakin ingin menghapus "${annToDelete?.title}"? Pengumuman dan notifikasinya juga akan otomatis hilang dari layar siswa.`}
        confirmLabel="Hapus Broadcast"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setAnnToDelete(null)}
      />
    </div>
  );
};
