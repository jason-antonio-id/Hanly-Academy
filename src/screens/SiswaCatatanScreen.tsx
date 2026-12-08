import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDb, dbActions, StudentNoteEntity, TeacherNoteEntity } from '../store/db';
import { useAuth } from '../context/AuthContext';
import { ConfirmModal } from '../components/ConfirmModal';
import { SaveFlashcardModal } from '../components/quiz/SaveFlashcardModal';
import { RichText } from '../components/RichText';
import { showToast } from '../utils/toast';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormField,
  Input,
  PageHeader,
  Section,
  Select,
  Sheet,
  Textarea,
  Toolbar,
} from '../components/ui';
import { FAB, ScrollChips } from '../components/mobile/ActionBars';

function stripHtmlPreview(raw: string): string {
  return (raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type NoteDetailSelection =
  | { kind: 'student'; id: string }
  | { kind: 'teacher'; id: string };

export const SiswaCatatanScreen: React.FC = () => {
  const { user } = useAuth();
  const studentNotes = useDb((db) => db.studentNotes);
  const teacherNotes = useDb((db) => db.teacherNotes);
  const students = useDb((db) => db.students);
  const [searchParams, setSearchParams] = useSearchParams();

  const studentEmail = user?.email || '';
  const currentStudent =
    students.find(
      (s) => (user?.studentId && s.id === user.studentId) || s.email.toLowerCase() === studentEmail.toLowerCase()
    ) || students[0];

  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [detailSelection, setDetailSelection] = useState<NoteDetailSelection | null>(null);
  const handledBukaRef = useRef<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tagsInput, setTagsInput] = useState('Tata Bahasa, HSK 4');
  const [level, setLevel] = useState('HSK 4');

  const [isFlashcardOpen, setIsFlashcardOpen] = useState(false);
  const [flashcardIdx, setFlashcardIdx] = useState(0);
  const [showFlashcardAnswer, setShowFlashcardAnswer] = useState(false);

  const [noteToDelete, setNoteToDelete] = useState<StudentNoteEntity | null>(null);
  const [flashcardDraftNote, setFlashcardDraftNote] = useState<StudentNoteEntity | null>(null);

  const myNotes = useMemo(
    () => studentNotes.filter((n) => currentStudent && n.studentId === currentStudent.id),
    [studentNotes, currentStudent]
  );
  const myTeacherNotes = useMemo(
    () =>
      teacherNotes.filter(
        (n) => currentStudent && n.studentId === currentStudent.id && n.visibleToStudent
      ),
    [teacherNotes, currentStudent]
  );

  const bukaId = searchParams.get('buka');
  useEffect(() => {
    if (!bukaId || handledBukaRef.current === bukaId) return;
    const sNote = myNotes.find((n) => n.id === bukaId);
    if (sNote) {
      handledBukaRef.current = bukaId;
      setDetailSelection({ kind: 'student', id: sNote.id });
      return;
    }
    const tNote = myTeacherNotes.find((n) => n.id === bukaId);
    if (tNote) {
      handledBukaRef.current = bukaId;
      setDetailSelection({ kind: 'teacher', id: tNote.id });
    }
  }, [bukaId, myNotes, myTeacherNotes]);

  const closeDetailSheet = () => {
    setDetailSelection(null);
    handledBukaRef.current = null;
    if (searchParams.has('buka')) {
      const next = new URLSearchParams(searchParams);
      next.delete('buka');
      setSearchParams(next, { replace: true });
    }
  };

  const detailStudentNote = useMemo<StudentNoteEntity | null>(() => {
    if (detailSelection?.kind !== 'student') return null;
    return myNotes.find((n) => n.id === detailSelection.id) || null;
  }, [detailSelection, myNotes]);

  const detailTeacherNote = useMemo<TeacherNoteEntity | null>(() => {
    if (detailSelection?.kind !== 'teacher') return null;
    return myTeacherNotes.find((n) => n.id === detailSelection.id) || null;
  }, [detailSelection, myTeacherNotes]);

  const filteredNotes = myNotes.filter((n) => {
    const matchSearch =
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.body.toLowerCase().includes(search.toLowerCase());
    const matchTag = selectedTag === 'ALL' || n.tags.includes(selectedTag);
    return matchSearch && matchTag;
  });

  const openCreateModal = () => {
    setEditingNoteId(null);
    setTitle('');
    setBody('');
    setTagsInput('Tata Bahasa, HSK 4');
    setLevel('HSK 4');
    setShowAddModal(true);
  };

  const openEditModal = (note: StudentNoteEntity) => {
    if (note.readOnly) return;
    setEditingNoteId(note.id);
    setTitle(note.title);
    setBody(note.body);
    setTagsInput(note.tags.join(', '));
    setLevel(note.level);
    setShowAddModal(true);
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      showToast('Harap lengkapi judul dan isi catatan');
      return;
    }

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    dbActions.saveStudentNote({
      id: editingNoteId || undefined,
      studentId: currentStudent.id,
      title,
      body,
      tags: tags.length > 0 ? tags : ['Catatan'],
      level,
      done: false,
    });

    showToast(`Catatan "${title}" berhasil disimpan`);
    setShowAddModal(false);
  };

  const handleToggleDone = (note: StudentNoteEntity) => {
    dbActions.saveStudentNote({
      ...note,
      done: !note.done,
    });
    showToast(note.done ? 'Ditandai belum selesai' : 'Ditandai selesai');
  };

  const handleDeleteConfirm = () => {
    if (noteToDelete) {
      if (detailSelection?.kind === 'student' && detailSelection.id === noteToDelete.id) {
        closeDetailSheet();
      }
      dbActions.deleteStudentNote(noteToDelete.id);
      showToast('Catatan dihapus.');
      setNoteToDelete(null);
    }
  };

  const tagItems = [
    { id: 'ALL', label: 'Semua' },
    { id: 'Tata Bahasa', label: 'Tata Bahasa' },
    { id: 'Kosakata', label: 'Kosakata' },
    { id: 'Chengyu', label: 'Chengyu' },
    { id: 'Rumus', label: 'Rumus' },
    { id: 'Dari Chat Laoshi', label: 'Dari Chat' },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 max-w-6xl mx-auto pb-20 lg:pb-8">
      <PageHeader
        title="Catatan Belajar Saya"
        subtitle={`${myNotes.length} catatan pribadi · ${myTeacherNotes.length} catatan bimbingan Laoshi.`}
        actions={
          <>
            {myNotes.length > 0 && (
              <Button
                variant="secondary"
                icon="style"
                onClick={() => {
                  setFlashcardIdx(0);
                  setShowFlashcardAnswer(false);
                  setIsFlashcardOpen(true);
                }}
              >
                Ulas Cepat
              </Button>
            )}
            <Button icon="add" onClick={openCreateModal} className="hidden lg:inline-flex">
              Catatan Baru
            </Button>
          </>
        }
      />

      {myTeacherNotes.length > 0 && (
        <Section title="Catatan Evaluasi Pengajar">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myTeacherNotes.map((n) => (
              <Card key={n.id} tone="soft" padding="md" className="space-y-2.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <Badge tone="primary">{n.category}</Badge>
                  <span className="text-ink-muted">{n.createdAt}</span>
                </div>
                <p className="text-sm text-ink leading-relaxed line-clamp-2">
                  {stripHtmlPreview(n.body)}
                </p>
                <div className="flex justify-end pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="visibility"
                    onClick={() => setDetailSelection({ kind: 'teacher', id: n.id })}
                  >
                    Lihat Detail
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </Section>
      )}

      <Toolbar
        search={
          <Input
            icon="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari rumus, chengyu, kosakata..."
          />
        }
        filters={
          <ScrollChips items={tagItems} value={selectedTag} onChange={setSelectedTag} />
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredNotes.length === 0 ? (
          <div className="md:col-span-2">
            <EmptyState
              icon="edit_note"
              title="Belum ada catatan"
              description="Buat catatan baru atau teruskan pesan penting dari Chat Laoshi."
              action={
                <Button icon="add" onClick={openCreateModal}>
                  Catatan Baru
                </Button>
              }
            />
          </div>
        ) : (
          filteredNotes.map((note) => (
            <Card
              key={note.id}
              padding="md"
              className={`flex flex-col justify-between space-y-3 ${
                note.done ? 'border-success-border bg-success-soft/30' : ''
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {note.readOnly && <Badge tone="neutral">Dari Chat</Badge>}
                    {note.tags.map((t, idx) => (
                      <Badge key={idx} tone="primary">
                        {t}
                      </Badge>
                    ))}
                  </div>
                  <span className="text-xs text-ink-subtle shrink-0">{note.createdAt}</span>
                </div>

                <h3
                  className={`text-base font-semibold ${
                    note.done ? 'line-through text-ink-muted' : 'text-ink'
                  }`}
                >
                  {note.title}
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
                  {note.body}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line text-xs">
                <button
                  type="button"
                  onClick={() => handleToggleDone(note)}
                  className={`min-h-[40px] px-1 font-medium flex items-center gap-1.5 cursor-pointer ${
                    note.done ? 'text-success' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {note.done ? 'check_box' : 'check_box_outline_blank'}
                  </span>
                  <span>{note.done ? 'Selesai' : 'Tandai Selesai'}</span>
                </button>

                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="visibility"
                    onClick={() => setDetailSelection({ kind: 'student', id: note.id })}
                  >
                    Lihat Detail
                  </Button>
                  {!note.readOnly && (
                    <Button size="sm" variant="ghost" onClick={() => openEditModal(note)}>
                      Edit
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setNoteToDelete(note)}>
                    Hapus
                  </Button>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      <FAB icon="add" label="Catatan Baru" onClick={openCreateModal} className="lg:hidden" />

      <Sheet
        isOpen={Boolean(detailStudentNote || detailTeacherNote)}
        onClose={closeDetailSheet}
        title={
          detailStudentNote
            ? detailStudentNote.title
            : detailTeacherNote
            ? `Catatan Evaluasi · ${detailTeacherNote.category}`
            : 'Detail Catatan'
        }
        subtitle={
          detailStudentNote
            ? `${detailStudentNote.level} · ${detailStudentNote.createdAt}`
            : detailTeacherNote
            ? `Dibuat: ${detailTeacherNote.createdAt}`
            : undefined
        }
        maxWidth="max-w-lg"
        footer={
          detailStudentNote ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  icon="bookmark_add"
                  onClick={() => setFlashcardDraftNote(detailStudentNote)}
                >
                  Flashcard
                </Button>
                {!detailStudentNote.readOnly && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="edit"
                    onClick={() => {
                      closeDetailSheet();
                      openEditModal(detailStudentNote);
                    }}
                  >
                    Edit
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="danger"
                  icon="delete"
                  onClick={() => setNoteToDelete(detailStudentNote)}
                >
                  Hapus
                </Button>
              </div>
              <Button size="sm" variant="ghost" onClick={closeDetailSheet}>
                Tutup
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={closeDetailSheet}>
              Tutup
            </Button>
          )
        }
      >
        {detailStudentNote && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">{detailStudentNote.level}</Badge>
              {detailStudentNote.readOnly && <Badge tone="neutral">Dari Chat</Badge>}
              {detailStudentNote.tags.map((t, idx) => (
                <Badge key={idx} tone="primary">
                  {t}
                </Badge>
              ))}
              {detailStudentNote.done && <Badge tone="success">Selesai</Badge>}
            </div>

            <div className="p-4 rounded-xl bg-canvas border border-line text-sm text-ink leading-relaxed whitespace-pre-line">
              {detailStudentNote.body}
            </div>
          </div>
        )}

        {detailTeacherNote && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="primary">{detailTeacherNote.category}</Badge>
              <span className="text-ink-muted ml-auto">{detailTeacherNote.createdAt}</span>
            </div>

            <div className="p-4 rounded-xl bg-canvas border border-line text-sm text-ink leading-relaxed">
              <RichText html={detailTeacherNote.body} />
            </div>
          </div>
        )}
      </Sheet>

      <Sheet
        isOpen={isFlashcardOpen && myNotes.length > 0}
        onClose={() => setIsFlashcardOpen(false)}
        title="Ulas Cepat Catatan"
        subtitle={`Kartu ${flashcardIdx + 1} dari ${myNotes.length}`}
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <Button
              variant="secondary"
              disabled={flashcardIdx === 0}
              onClick={() => {
                setFlashcardIdx((prev) => Math.max(0, prev - 1));
                setShowFlashcardAnswer(false);
              }}
            >
              Sebelumnya
            </Button>
            <Button
              disabled={flashcardIdx === myNotes.length - 1}
              onClick={() => {
                setFlashcardIdx((prev) => Math.min(myNotes.length - 1, prev + 1));
                setShowFlashcardAnswer(false);
              }}
            >
              Berikutnya
            </Button>
          </div>
        }
      >
        <button
          type="button"
          onClick={() => setShowFlashcardAnswer(!showFlashcardAnswer)}
          className="w-full min-h-[180px] p-6 rounded-xl bg-canvas border border-line flex flex-col items-center justify-center text-center cursor-pointer hover:border-primary/60 transition-colors space-y-2"
        >
          <p className="text-base font-semibold text-ink">{myNotes[flashcardIdx]?.title}</p>
          {showFlashcardAnswer ? (
            <p className="text-sm text-ink-muted whitespace-pre-line leading-relaxed">
              {myNotes[flashcardIdx]?.body}
            </p>
          ) : (
            <p className="text-xs text-ink-subtle">Ketuk kartu untuk melihat isi catatan</p>
          )}
        </button>
      </Sheet>

      <Sheet
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={editingNoteId ? 'Edit Catatan' : 'Tambah Catatan Baru'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowAddModal(false)}>
              Batal
            </Button>
            <Button type="submit" form="student-note-form">
              Simpan Catatan
            </Button>
          </>
        }
      >
        <form id="student-note-form" onSubmit={handleSaveNote} className="space-y-4">
          <FormField label="Judul / Topik Catatan" required>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Rumus Kalimat 把字句"
              required
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Tag (pisahkan koma)">
              <Input
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Tata Bahasa, HSK 4"
              />
            </FormField>
            <FormField label="Tingkat Level">
              <Select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="HSK 3">HSK 3</option>
                <option value="HSK 4">HSK 4</option>
                <option value="HSK 5">HSK 5</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Isi Catatan / Ringkasan" required>
            <Textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Tuliskan catatan, rumus tata bahasa, atau contoh kalimat..."
              required
            />
          </FormField>
        </form>
      </Sheet>

      <ConfirmModal
        isOpen={Boolean(noteToDelete)}
        title="Hapus Catatan Belajar?"
        message={`Apakah Anda yakin ingin menghapus catatan "${noteToDelete?.title}"?`}
        confirmLabel="Hapus"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setNoteToDelete(null)}
      />

      <SaveFlashcardModal
        isOpen={Boolean(flashcardDraftNote)}
        studentId={currentStudent?.id}
        initialType="kalimat"
        initialHanzi={flashcardDraftNote?.title || ''}
        initialMeaning={flashcardDraftNote?.body.slice(0, 120) || ''}
        initialExample={flashcardDraftNote?.body || ''}
        initialSourceLabel="Catatan Belajar"
        onClose={() => setFlashcardDraftNote(null)}
      />
    </div>
  );
};
