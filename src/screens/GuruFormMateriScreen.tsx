import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDb, dbActions, FileAttachment, TargetSpec, normalizeTargetSpec } from '../store/db';
import { FileUploader } from '../components/FileUploader';
import { TargetPicker, loadLastTargetSpec, saveLastTargetSpec } from '../components/TargetPicker';
import { RichTextEditor } from '../components/RichTextEditor';
import { showToast } from '../utils/toast';
import { Button, Card, FormField, IconButton, Input, PageHeader, Select } from '../components/ui';

export const GuruFormMateriScreen: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const { db } = useDb();
  const navigate = useNavigate();

  const existingMat = id ? db.materials.find((m) => m.id === id) : null;
  const prefillState = (location.state as {
    prefillMaterial?: {
      title?: string;
      hanzi?: string;
      level?: string;
      category?: string;
      description?: string;
      aiAssisted?: boolean;
      aiRunId?: string;
      classId?: string;
    };
  } | null)?.prefillMaterial;

  const [title, setTitle] = useState('');
  const [hanzi, setHanzi] = useState('');
  const [level, setLevel] = useState('HSK 4');
  const [category, setCategory] = useState('Tata Bahasa');
  const [type, setType] = useState('PDF Guide');
  const [description, setDescription] = useState('');
  const [target, setTarget] = useState<TargetSpec>(() => {
    const remembered = loadLastTargetSpec(db.classes.map((c) => c.id));
    if (remembered) return remembered;
    return {
      mode: 'classes',
      classIds: db.classes.length > 0 ? [db.classes[0].id] : [],
      studentIds: [],
    };
  });
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [status, setStatus] = useState<'draft' | 'published'>('published');
  const [aiAssisted, setAiAssisted] = useState(false);
  const [aiRunId, setAiRunId] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (existingMat) {
      setTitle(existingMat.title);
      setHanzi(existingMat.hanzi);
      setLevel(existingMat.level);
      setCategory(existingMat.category);
      setType(existingMat.type);
      setDescription(existingMat.description);
      setTarget(normalizeTargetSpec(existingMat.target, existingMat.classIds, existingMat.studentIds));
      setAttachments(existingMat.attachments || []);
      setStatus(existingMat.status);
      setAiAssisted(Boolean(existingMat.aiAssisted));
      setAiRunId(existingMat.aiRunId);
    } else if (prefillState) {
      if (prefillState.title) setTitle(prefillState.title);
      if (prefillState.hanzi) setHanzi(prefillState.hanzi);
      if (prefillState.level) setLevel(prefillState.level);
      if (prefillState.category) setCategory(prefillState.category);
      if (prefillState.description) setDescription(prefillState.description);
      if (prefillState.classId) {
        setTarget({ mode: 'classes', classIds: [prefillState.classId], studentIds: [] });
      }
      setAiAssisted(Boolean(prefillState.aiAssisted));
      setAiRunId(prefillState.aiRunId);
    }
  }, [existingMat, prefillState]);

  const saveMaterialWithSpec = (specToSave: TargetSpec, publishStatus: 'draft' | 'published') => {
    if (!title.trim() || !description.trim()) {
      showToast('Harap lengkapi judul dan deskripsi materi');
      return;
    }

    const norm = normalizeTargetSpec(specToSave);
    if (norm.mode === 'classes' && norm.classIds.length === 0) {
      showToast('Pilih minimal satu kelas penerima');
      return;
    }
    if (norm.mode === 'students' && norm.studentIds.length === 0) {
      showToast('Pilih minimal satu siswa penerima');
      return;
    }

    saveLastTargetSpec(norm);
    dbActions.saveMaterial({
      id: existingMat?.id,
      title,
      hanzi: hanzi || '汉语学习指南',
      level,
      category,
      type,
      description,
      target: norm,
      classIds: norm.classIds,
      studentIds: norm.studentIds,
      attachments,
      status: publishStatus,
      aiAssisted,
      aiRunId,
    });

    showToast(`Materi "${title}" berhasil ${existingMat ? 'diperbarui' : publishStatus === 'published' ? 'diterbitkan & dikirim ke kelas' : 'disimpan'}!`);
    navigate('/guru/materi');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMaterialWithSpec(target, status);
  };

  const quickLastTarget = loadLastTargetSpec(db.classes.map((c) => c.id));
  const quickLastLabel = quickLastTarget?.classIds?.length
    ? quickLastTarget.classIds
        .map((cid) => db.classes.find((c) => c.id === cid)?.code || db.classes.find((c) => c.id === cid)?.name)
        .filter(Boolean)
        .slice(0, 2)
        .join(', ')
    : '';

  return (
    <div className="space-y-4 sm:space-y-6 max-w-3xl pb-8 sm:pb-10">
      <PageHeader
        title={existingMat ? 'Edit Modul Pembelajaran' : 'Unggah Materi Pembelajaran Baru'}
        subtitle="Materi yang diterbitkan akan langsung terdistribusi ke portal siswa terkait."
        actions={
          <IconButton icon="close" label="Tutup form materi" onClick={() => navigate('/guru/materi')} />
        }
      />

      <Card padding="lg">
        <form onSubmit={handleSubmit} className="space-y-5">
          <FileUploader
            files={attachments}
            onChange={setAttachments}
            classId={target.classIds[0]}
            label="Lampiran Berkas PDF / Audio Pembelajaran (Maks. 20 MB)"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Judul Materi / Modul" required className="sm:col-span-2">
              <Input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Strategi Menguasai Tata Bahasa HSK 4 Bab 9"
                required
              />
            </FormField>

            <FormField label="Karakter Hanzi Baku">
              <Input
                type="text"
                value={hanzi}
                onChange={(e) => setHanzi(e.target.value)}
                placeholder="HSK 4 语法指南"
                className="font-chinese"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <FormField label="Tingkat HSK">
              <Select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="HSK 3">HSK 3</option>
                <option value="HSK 4">HSK 4</option>
                <option value="HSK 5">HSK 5</option>
                <option value="HSK 6">HSK 6</option>
              </Select>
            </FormField>

            <FormField label="Kategori">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="Tata Bahasa">Tata Bahasa</option>
                <option value="Kosakata">Kosakata</option>
                <option value="Menyimak">Menyimak (Listening)</option>
                <option value="Membaca">Membaca (Reading)</option>
              </Select>
            </FormField>

            <FormField label="Tipe Media">
              <Select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="PDF Guide">PDF Guide</option>
                <option value="Flashcards">Flashcards</option>
                <option value="Audio MP3">Audio MP3</option>
              </Select>
            </FormField>
          </div>

          <div className="pt-2 border-t border-line">
            <TargetPicker value={target} onChange={setTarget} label="Target Penerima Materi" />
          </div>

          <div className="space-y-1.5 pt-2 border-t border-line">
            <label className="block text-xs font-semibold text-ink">
              Deskripsi Silabus &amp; Panduan Belajar
            </label>
            <p className="text-xs text-ink-muted">
              Format penjelasan dengan tebal, miring, atau daftar poin.
            </p>
            <RichTextEditor
              value={description}
              onChange={setDescription}
              placeholder="Jelaskan ringkasan materi, poin tata bahasa penting, atau instruksi pengerjaan latihan..."
              minHeight="140px"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-canvas rounded-xl border border-line">
            <div>
              <p className="font-semibold text-xs text-ink">Status Publikasi</p>
              <p className="text-xs text-ink-muted">Terbitkan langsung ke beranda materi siswa</p>
            </div>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}
              className="sm:w-52"
            >
              <option value="published">Langsung Terbitkan</option>
              <option value="draft">Simpan Sebagai Draf</option>
            </Select>
          </div>

          <div className="pt-3 border-t border-line flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <Button type="button" variant="secondary" onClick={() => navigate('/guru/materi')}>
              Batal
            </Button>
            {quickLastTarget && quickLastTarget.classIds.length > 0 && (
              <Button
                type="button"
                variant="soft"
                icon="send"
                onClick={() => saveMaterialWithSpec(quickLastTarget, 'published')}
              >
                Kirim ke kelas{quickLastLabel ? ` (${quickLastLabel})` : ''}
              </Button>
            )}
            <Button type="submit">
              {existingMat ? 'Simpan Perubahan' : 'Terbitkan Modul'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
};
