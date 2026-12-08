import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useDb,
  FileAttachment,
  isVisibleTo,
  isAgendaVisibleToStudent,
  normalizeTargetSpec,
} from '../store/db';
import { useAuth } from '../context/AuthContext';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { RichText } from '../components/RichText';
import { formatPostedAt } from '../lib/date';
import { downloadPrivateFileBlob } from '../lib/supabase/repos/storageRepo';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Sheet,
  Toolbar,
} from '../components/ui';
import { AiBadge, AiTransparencySheet } from '../components/ai/AiTransparencySheet';
import { XiaoBaoFab } from '../components/ai/XiaoBaoFab';
import { SaveFlashcardModal } from '../components/quiz/SaveFlashcardModal';
import { useConnectivity } from '../lib/sync/connectivity';
import {
  listOfflineMaterials,
  removeMaterialOffline,
  saveMaterialOffline,
} from '../lib/sync/offlineMaterials';
import { showToast } from '../utils/toast';

interface UnifiedMaterialCard {
  id: string;
  source: 'materi' | 'kalender';
  title: string;
  hanzi: string;
  level: string;
  category: string;
  description: string;
  createdAt: string;
  authorName: string;
  attachments: FileAttachment[];
  scheduleBadge?: string;
  aiAssisted?: boolean;
  aiRunId?: string;
}

function stripHtmlPreview(raw: string): string {
  return (raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const SiswaMateriScreen: React.FC = () => {
  const { user } = useAuth();
  const db = useDb((state) => state);
  const { materials, agendas, classes, students, teacherProfile } = db;
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedLevel, setSelectedLevel] = useState('ALL');
  const [detailMatId, setDetailMatId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<FileAttachment | null>(null);
  const [showTransparency, setShowTransparency] = useState(false);
  const [flashcardMat, setFlashcardMat] = useState<UnifiedMaterialCard | null>(null);
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const connectivity = useConnectivity();
  const handledBukaRef = useRef<string | null>(null);

  useEffect(() => {
    void listOfflineMaterials().then((list) => {
      setOfflineIds(new Set(list.map((item) => item.id)));
    });
  }, []);

  const toggleOfflineMaterial = async (mat: UnifiedMaterialCard) => {
    if (offlineIds.has(mat.id)) {
      await removeMaterialOffline(mat.id);
      setOfflineIds((prev) => {
        const next = new Set(prev);
        next.delete(mat.id);
        return next;
      });
      showToast('Materi dihapus dari cache offline.');
    } else {
      await saveMaterialOffline({
        id: mat.id,
        title: mat.title,
        hanzi: mat.hanzi,
        level: mat.level,
        category: mat.category,
        description: mat.description,
        createdAt: mat.createdAt,
        authorName: mat.authorName,
        attachments: mat.attachments,
      });
      setOfflineIds((prev) => new Set(prev).add(mat.id));
      showToast('Materi disimpan untuk diakses offline.');
    }
  };

  const handleDownloadAttachment = async (file: FileAttachment) => {
    const blob = await downloadPrivateFileBlob(file.blobKey, file.name, 'materials');
    if (!blob) {
      showToast('Berkas belum tersedia untuk diunduh.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Mengunduh ${file.name}`);
  };

  const studentEmail = user?.email || '';
  const currentStudent = students.find(
    (s) => (user?.studentId && s.id === user.studentId) || s.email.toLowerCase() === studentEmail.toLowerCase()
  );
  const visibilityStudent =
    currentStudent || (user?.id ? { id: user.studentId || user.id } : null);
  const defaultTeacherName = teacherProfile?.name || 'Pengajar';

  const unifiedMaterials = useMemo<UnifiedMaterialCard[]>(() => {
    const moduleItems: UnifiedMaterialCard[] = materials
      .filter((m) => {
        if (m.status !== 'published') return false;
        const target = m.target || normalizeTargetSpec(undefined, m.classIds, m.studentIds);
        return isVisibleTo(target, visibilityStudent, db);
      })
      .map((m) => ({
        id: m.id,
        source: 'materi',
        title: m.title,
        hanzi: m.hanzi,
        level: m.level,
        category: m.category,
        description: m.description,
        createdAt: m.createdAt,
        authorName: m.authorName || defaultTeacherName,
        attachments: m.attachments || [],
        aiAssisted: m.aiAssisted,
        aiRunId: m.aiRunId,
      }));

    const calendarItems: UnifiedMaterialCard[] = agendas
      .filter((ag) => {
        if (ag.cancelled) return false;
        if (!ag.attachments || ag.attachments.length === 0) return false;
        return isAgendaVisibleToStudent(ag, visibilityStudent, db);
      })
      .map((ag) => {
        const linkedClasses = classes.filter((c) => ag.classIds.includes(c.id));
        const levelLabel =
          linkedClasses.map((c) => c.level).filter(Boolean).join(', ') || 'Semua HSK';
        return {
          id: `cal-${ag.id}`,
          source: 'kalender',
          title: ag.title,
          hanzi: ag.topic || '日程讲义',
          level: levelLabel,
          category: 'Kalender Kelas',
          description: ag.topic
            ? `Materi sesi kalender: ${ag.topic} (${ag.date}, ${ag.start} - ${ag.end} WIB).`
            : `Lampiran materi sesi terjadwal pada ${ag.date} pukul ${ag.start} - ${ag.end} WIB.`,
          createdAt: ag.date,
          authorName: ag.createdBy || defaultTeacherName,
          attachments: ag.attachments,
          scheduleBadge: `${ag.date} · ${ag.start}–${ag.end} WIB`,
        };
      });

    return [...moduleItems, ...calendarItems];
  }, [materials, agendas, classes, visibilityStudent, db, defaultTeacherName]);

  const bukaId = searchParams.get('buka');
  useEffect(() => {
    if (!bukaId || handledBukaRef.current === bukaId) return;
    const match = unifiedMaterials.find((m) => m.id === bukaId || m.id === `cal-${bukaId}`);
    if (match) {
      handledBukaRef.current = bukaId;
      setDetailMatId(match.id);
    }
  }, [bukaId, unifiedMaterials]);

  const closeDetailSheet = () => {
    setDetailMatId(null);
    handledBukaRef.current = null;
    if (searchParams.has('buka')) {
      const next = new URLSearchParams(searchParams);
      next.delete('buka');
      setSearchParams(next, { replace: true });
    }
  };

  const detailMat = useMemo(
    () => (detailMatId ? unifiedMaterials.find((m) => m.id === detailMatId) || null : null),
    [detailMatId, unifiedMaterials]
  );

  const filteredMaterials = unifiedMaterials.filter((m) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      m.title.toLowerCase().includes(q) ||
      stripHtmlPreview(m.description).toLowerCase().includes(q) ||
      m.hanzi.toLowerCase().includes(q) ||
      m.authorName.toLowerCase().includes(q) ||
      m.attachments.some((a) => a.name.toLowerCase().includes(q));
    const matchCat = selectedCategory === 'ALL' || m.category === selectedCategory;
    const matchLvl = selectedLevel === 'ALL' || m.level.includes(selectedLevel);
    return matchSearch && matchCat && matchLvl;
  });

  return (
    <div className="space-y-4 sm:space-y-5 max-w-6xl mx-auto pb-8">
      <PageHeader
        title="Materi & Modul Pelajaran"
        subtitle={`${unifiedMaterials.length} modul & lampiran kalender tersedia untuk kelasmu.${
          connectivity !== 'online' && offlineIds.size > 0
            ? ` ${offlineIds.size} materi tersimpan offline.`
            : ''
        }`}
      />

      <Toolbar
        search={
          <Input
            icon="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul materi, PDF, atau pengajar..."
          />
        }
        filters={
          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <Select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter kategori materi"
              className="sm:w-44"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="Tata Bahasa">Tata Bahasa</option>
              <option value="Kosakata">Kosakata</option>
              <option value="Menyimak">Menyimak</option>
              <option value="Kalender Kelas">Kalender Kelas</option>
            </Select>

            <Select
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(e.target.value)}
              aria-label="Filter level HSK materi"
              className="sm:w-36"
            >
              <option value="ALL">Semua HSK</option>
              <option value="HSK 1">HSK 1</option>
              <option value="HSK 2">HSK 2</option>
              <option value="HSK 3">HSK 3</option>
              <option value="HSK 4">HSK 4</option>
              <option value="HSK 5">HSK 5</option>
            </Select>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredMaterials.length === 0 ? (
          <div className="md:col-span-2">
            <EmptyState
              icon="menu_book"
              title="Belum ada modul tersedia"
              description="Belum ada modul yang cocok dengan filter pencarian atau yang ditugaskan kepadamu."
            />
          </div>
        ) : (
          filteredMaterials.map((mat) => {
            const snippet = stripHtmlPreview(mat.description);
            const attachmentCount = mat.attachments?.length || 0;
            return (
              <Card key={mat.id} padding="md" className="flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="primary">
                          {mat.level} · {mat.category}
                        </Badge>
                        {mat.source === 'kalender' && (
                          <Badge tone="neutral" dot>
                            Kalender
                          </Badge>
                        )}
                        {offlineIds.has(mat.id) && (
                          <Badge tone="success">Offline</Badge>
                        )}
                        {mat.aiAssisted && (
                          <AiBadge
                            label="Dibantu AI, dicek guru"
                            variant="subtle"
                            onClick={() => setShowTransparency(true)}
                          />
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-ink pt-0.5 line-clamp-2">
                        {mat.title}
                      </h3>
                      {mat.hanzi && <p className="font-chinese text-sm text-primary">{mat.hanzi}</p>}
                    </div>
                    <span className="text-xs text-ink-subtle shrink-0">
                      {formatPostedAt(mat.createdAt)}
                    </span>
                  </div>

                  {snippet && (
                    <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">{snippet}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line text-xs text-ink-muted">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="truncate">{mat.scheduleBadge || `Oleh: ${mat.authorName}`}</span>
                    {attachmentCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-primary font-medium shrink-0">
                        <span className="material-symbols-outlined text-[15px]">attach_file</span>
                        <span>{attachmentCount} berkas</span>
                      </span>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="visibility"
                    onClick={() => setDetailMatId(mat.id)}
                  >
                    Lihat Detail
                  </Button>
                </div>
              </Card>
            );
          })
        )}
      </div>

      <Sheet
        isOpen={Boolean(detailMat)}
        onClose={closeDetailSheet}
        title={detailMat?.title || 'Detail Materi'}
        subtitle={detailMat ? `${detailMat.level} · ${detailMat.category}` : undefined}
        maxWidth="max-w-2xl"
        footer={
          detailMat ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={offlineIds.has(detailMat.id) ? 'soft' : 'secondary'}
                  icon={offlineIds.has(detailMat.id) ? 'offline_pin' : 'download_for_offline'}
                  onClick={() => void toggleOfflineMaterial(detailMat)}
                >
                  {offlineIds.has(detailMat.id) ? 'Tersimpan offline' : 'Simpan offline'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="bookmark_add"
                  onClick={() => setFlashcardMat(detailMat)}
                >
                  Simpan ke Flashcard
                </Button>
              </div>
              <Button size="sm" variant="ghost" onClick={closeDetailSheet}>
                Tutup
              </Button>
            </div>
          ) : undefined
        }
      >
        {detailMat && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="primary">
                {detailMat.level} · {detailMat.category}
              </Badge>
              {detailMat.source === 'kalender' && <Badge tone="neutral">Kalender</Badge>}
              {detailMat.aiAssisted && (
                <AiBadge
                  label="Dibantu AI, dicek guru"
                  variant="subtle"
                  onClick={() => setShowTransparency(true)}
                />
              )}
              <span className="text-ink-muted ml-auto">
                {detailMat.scheduleBadge || `Oleh ${detailMat.authorName}`} ·{' '}
                {formatPostedAt(detailMat.createdAt)}
              </span>
            </div>

            {detailMat.hanzi && (
              <p className="font-chinese text-lg font-medium text-primary">{detailMat.hanzi}</p>
            )}

            <div className="p-4 rounded-xl bg-canvas border border-line text-sm text-ink leading-relaxed">
              <RichText html={detailMat.description} />
            </div>

            {detailMat.attachments && detailMat.attachments.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-muted">
                  Lampiran Berkas ({detailMat.attachments.length})
                </p>
                <div className="space-y-2">
                  {detailMat.attachments.map((file) => (
                    <div
                      key={file.id}
                      className="px-3 py-2.5 rounded-xl bg-canvas border border-line flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
                          {file.name.toLowerCase().endsWith('.pdf') ? 'picture_as_pdf' : 'description'}
                        </span>
                        <span className="text-xs font-medium text-ink truncate">{file.name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button size="sm" variant="secondary" onClick={() => setPreviewFile(file)}>
                          Pratinjau
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="download"
                          onClick={() => void handleDownloadAttachment(file)}
                        >
                          Unduh
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Sheet>

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />

      <AiTransparencySheet
        isOpen={showTransparency}
        onClose={() => setShowTransparency(false)}
        viewerRole="siswa"
      />

      <SaveFlashcardModal
        isOpen={Boolean(flashcardMat)}
        studentId={currentStudent?.id}
        initialType="kosakata"
        initialHanzi={flashcardMat?.hanzi || flashcardMat?.title || ''}
        initialMeaning={flashcardMat?.title || ''}
        initialExample={stripHtmlPreview(flashcardMat?.description || '')}
        initialSourceLabel={flashcardMat ? `Materi: ${flashcardMat.title}` : undefined}
        onClose={() => setFlashcardMat(null)}
      />

      <XiaoBaoFab />
    </div>
  );
};
