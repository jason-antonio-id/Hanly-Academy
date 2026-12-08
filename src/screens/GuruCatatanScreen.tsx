import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDb, dbActions, TeacherNoteEntity } from '../store/db';
import { Avatar } from '../components/Branding';
import { ConfirmModal } from '../components/ConfirmModal';
import { RichTextEditor } from '../components/RichTextEditor';
import { RichText } from '../components/RichText';
import { showToast } from '../utils/toast';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormField,
  ListRow,
  PageHeader,
  Select,
  Sheet,
  Switch,
} from '../components/ui';

function stripHtmlPreview(raw: string): string {
  return (raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const GuruCatatanScreen: React.FC = () => {
  const { db } = useDb();
  const teacherNotes = db.teacherNotes;
  const students = db.students;
  const classes = db.classes;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(students[0]?.id || '');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [detailNoteId, setDetailNoteId] = useState<string | null>(null);
  const handledBukaRef = useRef<string | null>(null);

  const [noteStudentId, setNoteStudentId] = useState<string>(students[0]?.id || '');
  const [category, setCategory] = useState('Akademik');
  const [body, setBody] = useState('');
  const [visibleToStudent, setVisibleToStudent] = useState(true);
  const [noteToDelete, setNoteToDelete] = useState<TeacherNoteEntity | null>(null);

  const bukaId = searchParams.get('buka');
  useEffect(() => {
    if (!bukaId || handledBukaRef.current === bukaId) return;
    const match = teacherNotes.find((n) => n.id === bukaId);
    if (match) {
      handledBukaRef.current = bukaId;
      setSelectedStudentId(match.studentId);
      setDetailNoteId(match.id);
    }
  }, [bukaId, teacherNotes]);

  const closeDetailSheet = () => {
    setDetailNoteId(null);
    handledBukaRef.current = null;
    if (searchParams.has('buka')) {
      const next = new URLSearchParams(searchParams);
      next.delete('buka');
      setSearchParams(next, { replace: true });
    }
  };

  const detailNote = useMemo(
    () => (detailNoteId ? teacherNotes.find((n) => n.id === detailNoteId) || null : null),
    [detailNoteId, teacherNotes]
  );

  const detailStudent = useMemo(
    () => (detailNote ? students.find((s) => s.id === detailNote.studentId) || null : null),
    [detailNote, students]
  );

  const pinyinChars = [
    'ā',
    'á',
    'ǎ',
    'à',
    'ō',
    'ó',
    'ǒ',
    'ò',
    'ē',
    'é',
    'ě',
    'è',
    'ī',
    'í',
    'ǐ',
    'ì',
    'ū',
    'ú',
    'ǔ',
    'ù',
    'ǖ',
    'ǘ',
    'ǚ',
    'ǜ',
    '把字句',
    '被字句',
  ];

  const filteredStudents = students.filter((s) => {
    if (selectedClassFilter === 'ALL') return true;
    const cls = classes.find((c) => c.id === selectedClassFilter);
    return cls ? cls.studentIds.includes(s.id) : true;
  });

  const activeStudent = students.find((s) => s.id === selectedStudentId) || students[0];
  const activeStudentNotes = teacherNotes.filter((n) => n.studentId === activeStudent?.id);

  const openCreateModal = () => {
    setEditingNoteId(null);
    setNoteStudentId(activeStudent?.id || students[0]?.id || '');
    setCategory('Akademik');
    setBody('');
    setVisibleToStudent(true);
    setShowAddModal(true);
  };

  const openEditModal = (note: TeacherNoteEntity) => {
    setEditingNoteId(note.id);
    setNoteStudentId(note.studentId);
    setCategory(note.category);
    setBody(note.body);
    setVisibleToStudent(note.visibleToStudent);
    setShowAddModal(true);
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) {
      showToast('Harap isi catatan evaluasi');
      return;
    }

    dbActions.saveTeacherNote({
      id: editingNoteId || undefined,
      studentId: noteStudentId,
      category,
      body,
      visibleToStudent,
    });

    const targetStudent = students.find((s) => s.id === noteStudentId) || activeStudent;
    showToast(`Catatan evaluasi untuk ${targetStudent?.name || 'siswa'} disimpan`);
    setShowAddModal(false);
  };

  const handleDeleteConfirm = () => {
    if (noteToDelete) {
      if (detailNoteId === noteToDelete.id) closeDetailSheet();
      dbActions.deleteTeacherNote(noteToDelete.id);
      showToast('Catatan siswa telah dihapus.');
      setNoteToDelete(null);
    }
  };

  const insertPinyinChar = (ch: string) => {
    setBody((prev) => prev + ch);
  };

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Catatan Bimbingan Siswa"
        subtitle={`${teacherNotes.length} catatan tersimpan · Catatan publik langsung tampil di portal siswa.`}
        actions={
          <Button icon="add" onClick={openCreateModal}>
            Tambah Catatan
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-start">
        <Card padding="none" className="overflow-hidden">
          <div className="p-3.5 border-b border-line flex items-center justify-between gap-2 bg-canvas">
            <h2 className="text-sm font-semibold text-ink">Siswa Binaan</h2>
            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              aria-label="Filter kelas siswa"
              className="min-h-[38px] px-2.5 rounded-lg bg-surface border border-line text-base sm:text-xs font-medium text-ink focus:outline-none focus:border-primary"
            >
              <option value="ALL">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-line max-h-64 lg:max-h-[480px] overflow-y-auto custom-scrollbar">
            {filteredStudents.map((st) => {
              const isSelected = st.id === activeStudent?.id;
              const noteCount = teacherNotes.filter((n) => n.studentId === st.id).length;

              return (
                <ListRow
                  key={st.id}
                  active={isSelected}
                  onClick={() => setSelectedStudentId(st.id)}
                  leading={<Avatar name={st.name} size="sm" />}
                  title={st.name}
                  subtitle={st.univ}
                  trailing={noteCount > 0 ? <Badge tone="primary">{noteCount}</Badge> : undefined}
                />
              );
            })}
          </div>
        </Card>

        <div className="lg:col-span-2">
          {activeStudent && (
            <Card padding="md" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={activeStudent.name} size="md" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-ink truncate">
                        {activeStudent.name}
                      </h2>
                      {activeStudent.hanzi && (
                        <span className="font-chinese text-sm text-ink-muted">
                          ({activeStudent.hanzi})
                        </span>
                      )}
                    </div>
                    {activeStudent.univ && (
                      <p className="text-xs text-ink-muted truncate mt-0.5">{activeStudent.univ}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="chat"
                    onClick={() => navigate(`/guru/chat/${activeStudent.id}`)}
                    className="flex-1 sm:flex-initial"
                  >
                    Pesan
                  </Button>
                  <Button
                    size="sm"
                    icon="add"
                    onClick={openCreateModal}
                    className="flex-1 sm:flex-initial"
                  >
                    Tulis Catatan
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                {activeStudentNotes.length === 0 ? (
                  <EmptyState
                    icon="edit_note"
                    title="Belum ada catatan evaluasi"
                    description={`Belum ada catatan bimbingan untuk ${activeStudent.name}.`}
                    action={
                      <Button variant="secondary" size="sm" onClick={openCreateModal}>
                        Tulis catatan pertama
                      </Button>
                    }
                  />
                ) : (
                  activeStudentNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-4 rounded-xl bg-canvas border border-line space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="primary">{note.category}</Badge>
                          {note.visibleToStudent && (
                            <Badge tone="neutral">Tampak di Portal Siswa</Badge>
                          )}
                        </div>
                        <span className="text-xs text-ink-subtle tabular-nums">{note.createdAt}</span>
                      </div>

                      <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
                        {stripHtmlPreview(note.body)}
                      </p>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="visibility"
                          onClick={() => setDetailNoteId(note.id)}
                        >
                          Lihat Detail
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => openEditModal(note)}>
                          Edit
                        </Button>
                        <Button variant="danger" size="sm" onClick={() => setNoteToDelete(note)}>
                          Hapus
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      <Sheet
        isOpen={Boolean(detailNote)}
        onClose={closeDetailSheet}
        title={detailStudent ? `Catatan · ${detailStudent.name}` : 'Detail Catatan Bimbingan'}
        subtitle={detailNote ? `${detailNote.category} · ${detailNote.createdAt}` : undefined}
        maxWidth="max-w-lg"
        footer={
          detailNote ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon="edit"
                  onClick={() => {
                    closeDetailSheet();
                    openEditModal(detailNote);
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon="delete"
                  onClick={() => setNoteToDelete(detailNote)}
                >
                  Hapus
                </Button>
              </div>
              <Button size="sm" variant="ghost" onClick={closeDetailSheet}>
                Tutup
              </Button>
            </div>
          ) : undefined
        }
      >
        {detailNote && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="primary">{detailNote.category}</Badge>
              <Badge tone={detailNote.visibleToStudent ? 'success' : 'neutral'}>
                {detailNote.visibleToStudent ? 'Tampak di Portal Siswa' : 'Catatan Privat Guru'}
              </Badge>
              <span className="text-ink-muted ml-auto">{detailNote.createdAt}</span>
            </div>

            <div className="p-4 rounded-xl bg-canvas border border-line text-sm text-ink leading-relaxed">
              <RichText html={detailNote.body} />
            </div>
          </div>
        )}
      </Sheet>

      <Sheet
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={editingNoteId ? 'Edit Catatan Bimbingan' : 'Tambah Catatan Siswa'}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowAddModal(false)}>
              Batal
            </Button>
            <Button type="submit" form="teacher-note-form" icon="check">
              Simpan Catatan
            </Button>
          </>
        }
      >
        <form id="teacher-note-form" onSubmit={handleSaveNote} className="space-y-4">
          <FormField label="Pilih Siswa">
            <Select
              value={noteStudentId}
              onChange={(e) => setNoteStudentId(e.target.value)}
              className="text-base sm:text-sm"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.univ ? ` (${s.univ})` : ''}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Kategori Bimbingan">
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="text-base sm:text-sm"
            >
              <option value="Akademik">Akademik &amp; Tata Bahasa</option>
              <option value="Beasiswa">Konsultasi Beasiswa Studi Lanjut</option>
              <option value="Pelafalan">Pelafalan Nada &amp; Pinyin</option>
              <option value="Evaluasi Ujian">Evaluasi Hasil Ujian</option>
            </Select>
          </FormField>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-ink-muted">Karakter Pinyin cepat</p>
            <div className="flex flex-wrap gap-1.5 p-2.5 bg-canvas rounded-xl border border-line">
              {pinyinChars.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => insertPinyinChar(ch)}
                  className="min-w-[36px] min-h-[36px] px-2.5 py-1 rounded-lg bg-surface hover:bg-primary hover:text-white border border-line text-xs font-medium text-ink transition-colors cursor-pointer tap-press"
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <RichTextEditor
            label="Isi Catatan Evaluasi"
            value={body}
            onChange={setBody}
            placeholder="Tuliskan catatan evaluasi personal untuk siswa ini..."
            minHeight="130px"
          />

          <div className="px-3.5 py-1 bg-canvas rounded-xl border border-line">
            <Switch
              checked={visibleToStudent}
              onChange={setVisibleToStudent}
              label="Tampilkan di Portal Siswa"
              description="Kirim notifikasi langsung agar siswa dapat membaca evaluasi ini."
            />
          </div>
        </form>
      </Sheet>

      <ConfirmModal
        isOpen={!!noteToDelete}
        title="Hapus Catatan Bimbingan?"
        message="Apakah Anda yakin ingin menghapus catatan evaluasi ini?"
        confirmLabel="Hapus"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setNoteToDelete(null)}
      />
    </div>
  );
};
