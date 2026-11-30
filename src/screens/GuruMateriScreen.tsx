import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDb, dbActions, MaterialEntity, FileAttachment } from '../store/db';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { RichText } from '../components/RichText';
import { showToast } from '../utils/toast';
import { formatPostedAt } from '../lib/date';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Toolbar } from '../components/ui';
import { ScrollChips } from '../components/mobile/ActionBars';
import { AiBadge } from '../components/ai/AiTransparencySheet';

export const GuruMateriScreen: React.FC = () => {
  const { db } = useDb();
  const materials = db.materials;
  const classes = db.classes;
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [matToDelete, setMatToDelete] = useState<MaterialEntity | null>(null);

  const filteredMaterials = materials.filter((m) => {
    const matchSearch =
      m.title.toLowerCase().includes(search.toLowerCase()) ||
      m.description.toLowerCase().includes(search.toLowerCase()) ||
      m.hanzi.includes(search);
    const matchCategory = selectedCategory === 'ALL' || m.category === selectedCategory;
    return matchSearch && matchCategory;
  });

  const getTargetClassCodes = (classIds: string[]) => {
    if (!classIds || classIds.length === 0) return 'Semua Kelas';
    return classes
      .filter((c) => classIds.includes(c.id))
      .map((c) => c.code)
      .join(', ');
  };

  const handleTogglePublish = (mat: MaterialEntity) => {
    const nextStatus = mat.status === 'published' ? 'draft' : 'published';
    dbActions.saveMaterial({
      ...mat,
      status: nextStatus,
    });
    showToast(`Status materi "${mat.title}" diubah menjadi ${nextStatus === 'published' ? 'Terbit' : 'Draf'}`);
  };

  const handleDeleteConfirm = () => {
    if (matToDelete) {
      dbActions.deleteMaterial(matToDelete.id);
      showToast(`Materi "${matToDelete.title}" telah dihapus.`);
      setMatToDelete(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 sm:pb-10">
      <PageHeader
        title="Kelola Materi & Modul Belajar"
        subtitle={`Total ${materials.length} modul aktif · Unggah dokumen PDF dan kelola akses per kelas.`}
        actions={
          <Button icon="cloud_upload" onClick={() => navigate('/guru/materi/baru')}>
            Unggah Materi Baru
          </Button>
        }
      />

      <Toolbar className="flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle text-[18px] pointer-events-none">
            search
          </span>
          <Input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari modul, hanzi, topik..."
            className="pl-10"
          />
        </div>

        <ScrollChips
          items={[
            { id: 'ALL', label: 'Semua Kategori' },
            { id: 'Tata Bahasa', label: 'Tata Bahasa' },
            { id: 'Kosakata', label: 'Kosakata' },
            { id: 'Menyimak', label: 'Menyimak' },
          ]}
          value={selectedCategory}
          onChange={setSelectedCategory}
        />
      </Toolbar>

      {filteredMaterials.length === 0 ? (
        <EmptyState
          icon="library_books"
          title="Tidak ada materi ditemukan"
          description="Ubah kata kunci pencarian atau unggah modul baru untuk siswa."
          action={{ label: 'Unggah Materi', onClick: () => navigate('/guru/materi/baru') }}
        />
      ) : (
        <div className="space-y-4">
          {filteredMaterials.map((mat) => {
            const targetClasses = getTargetClassCodes(mat.classIds);
            return (
              <Card key={mat.id} padding="md" className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="primary">{mat.level} · {mat.category}</Badge>
                      <span className="text-xs font-medium text-ink-muted">
                        Kelas: <span className="font-semibold text-ink">{targetClasses}</span>
                      </span>
                      <Badge tone={mat.status === 'published' ? 'success' : 'warning'}>
                        {mat.status === 'published' ? 'Terbit' : 'Draf'}
                      </Badge>
                      {mat.aiAssisted && (
                        <AiBadge
                          label="Dibantu AI, dicek guru"
                          variant="approved"
                          onClick={() => navigate('/guru/ai/riwayat')}
                        />
                      )}
                    </div>

                    <h3 className="font-semibold text-base text-ink pt-0.5">{mat.title}</h3>
                    <p className="font-chinese text-sm text-primary font-medium">{mat.hanzi}</p>
                    <div className="text-xs text-ink-muted leading-relaxed pt-1">
                      <RichText html={mat.description} />
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant={mat.status === 'published' ? 'secondary' : 'primary'}
                    onClick={() => handleTogglePublish(mat)}
                    className="self-start shrink-0"
                  >
                    {mat.status === 'published' ? 'Tarik ke Draf' : 'Terbitkan'}
                  </Button>
                </div>

                {mat.attachments && mat.attachments.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-line">
                    <p className="text-xs font-semibold text-ink-muted">
                      Berkas Terlampir ({mat.attachments.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {mat.attachments.map((file) => (
                        <div
                          key={file.id}
                          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-canvas border border-line text-xs max-w-full min-w-0"
                        >
                          <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
                            {file.name.endsWith('.pdf') ? 'picture_as_pdf' : 'description'}
                          </span>
                          <span className="font-medium text-ink min-w-0 truncate">{file.name}</span>
                          <Button size="sm" variant="ghost" onClick={() => setPreviewFile(file)}>
                            Pratinjau
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line text-xs text-ink-muted">
                  <div className="flex flex-wrap items-center gap-3 sm:gap-4 tabular-nums">
                    <span>Dilihat {mat.views}x</span>
                    <span>Disukai {mat.likes}x</span>
                    <span className="inline-flex items-center gap-1">
                      <span className="material-symbols-outlined text-[15px]">schedule</span>
                      <span>Diposting: {formatPostedAt(mat.createdAt)}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="edit"
                      onClick={() => navigate(`/guru/materi/${mat.id}/edit`)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="delete"
                      className="text-danger hover:bg-danger-soft"
                      onClick={() => setMatToDelete(mat)}
                    >
                      Hapus
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <FilePreviewModal
        isOpen={!!previewFile}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />

      <ConfirmModal
        isOpen={!!matToDelete}
        title="Hapus Dokumen Materi?"
        message={`Apakah Anda yakin ingin menghapus "${matToDelete?.title}"? Mahasiswa tidak akan dapat mengakses modul ini lagi.`}
        confirmLabel="Hapus Materi"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setMatToDelete(null)}
      />
    </div>
  );
};
