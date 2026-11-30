import React, { useState } from 'react';
import { useDb, dbActions } from '../store/db';
import { Avatar } from './Branding';
import { showToast } from '../utils/toast';
import { Badge, Button, Card, FormField, Input, Select } from './ui';

interface StudentPickerProps {
  selectedStudentIds: string[];
  onChange: (ids: string[]) => void;
  targetClassId?: string;
  allowAddNew?: boolean;
}

export const StudentPicker: React.FC<StudentPickerProps> = ({
  selectedStudentIds,
  onChange,
  allowAddNew = true,
}) => {
  const students = useDb((db) => db.students);
  const classes = useDb((db) => db.classes);

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newHanzi, setNewHanzi] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newUniv, setNewUniv] = useState('Universitas Indonesia');
  const [newLevel] = useState('HSK 4');

  const filteredStudents = students.filter((s) => {
    const matchSearch =
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase()) ||
      s.nim.includes(search) ||
      s.univ.toLowerCase().includes(search.toLowerCase());
    const matchLevel = levelFilter === 'ALL' || s.hskLevel === levelFilter;
    return matchSearch && matchLevel;
  });

  const toggleStudent = (id: string) => {
    if (selectedStudentIds.includes(id)) {
      onChange(selectedStudentIds.filter((sid) => sid !== id));
    } else {
      onChange([...selectedStudentIds, id]);
    }
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredStudents.map((s) => s.id);
    const combined = Array.from(new Set([...selectedStudentIds, ...allFilteredIds]));
    onChange(combined);
  };

  const handleClearSelection = () => {
    onChange([]);
  };

  const handleCreateStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) {
      showToast('Harap isi Nama dan Email mahasiswa');
      return;
    }

    const created = dbActions.registerOrGetStudent({
      name: newName,
      hanzi: newHanzi || '新学生',
      email: newEmail,
      univ: newUniv,
      hskLevel: newLevel,
    });

    onChange([...selectedStudentIds, created.id]);
    showToast(`Mahasiswa "${created.name}" berhasil didaftarkan.`);
    setNewName('');
    setNewHanzi('');
    setNewEmail('');
    setShowAddForm(false);
  };

  const getStudentClassCode = (studentId: string) => {
    const enrolled = classes.filter((c) => c.studentIds.includes(studentId));
    if (enrolled.length === 0) return 'Belum Ada Kelas';
    return enrolled.map((c) => c.code).join(', ');
  };

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="font-semibold text-sm text-ink">Pilih Mahasiswa Peserta</h4>
          <p className="text-xs text-ink-muted">
            Terpilih: <span className="font-semibold text-primary tabular-nums">{selectedStudentIds.length}</span> dari{' '}
            <span className="tabular-nums">{students.length}</span> mahasiswa aktif
          </p>
        </div>

        {allowAddNew && (
          <Button
            variant="secondary"
            size="sm"
            icon={showAddForm ? 'close' : 'person_add'}
            onClick={() => setShowAddForm(!showAddForm)}
          >
            {showAddForm ? 'Tutup Form' : 'Tambah Mahasiswa'}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="sm:col-span-2">
          <Input
            type="text"
            icon="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, email, NIM, atau universitas..."
            className="text-base sm:text-xs"
          />
        </div>

        <Select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          className="text-base sm:text-xs"
        >
          <option value="ALL">Semua Level HSK</option>
          <option value="HSK 3">HSK 3</option>
          <option value="HSK 4">HSK 4</option>
          <option value="HSK 5">HSK 5</option>
        </Select>
      </div>

      {showAddForm && (
        <form onSubmit={handleCreateStudent} className="p-4 bg-canvas rounded-xl border border-line space-y-3">
          <h5 className="font-semibold text-xs text-ink">Pendaftaran Cepat Mahasiswa Baru</h5>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Nama Mahasiswa" required>
              <Input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Rian Pratama"
                className="text-base sm:text-xs"
                required
              />
            </FormField>
            <FormField label="Karakter Hanzi">
              <Input
                type="text"
                value={newHanzi}
                onChange={(e) => setNewHanzi(e.target.value)}
                placeholder="Contoh: 刘浩宇"
                className="text-base sm:text-xs"
              />
            </FormField>
            <FormField label="Email Mahasiswa" required>
              <Input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="rian@kampus.ac.id"
                className="text-base sm:text-xs"
                required
              />
            </FormField>
            <FormField label="Universitas Asal">
              <Input
                type="text"
                value={newUniv}
                onChange={(e) => setNewUniv(e.target.value)}
                placeholder="Universitas Indonesia"
                className="text-base sm:text-xs"
              />
            </FormField>
          </div>
          <div className="flex justify-end pt-1">
            <Button type="submit" size="sm">
              Simpan &amp; Pilih Mahasiswa
            </Button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-subtle border-b border-line pb-2">
        <span>Menampilkan {filteredStudents.length} Mahasiswa</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSelectAllFiltered}
            className="min-h-[36px] px-2 text-primary font-medium hover:underline cursor-pointer"
          >
            Pilih Semua Filter
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={handleClearSelection}
            className="min-h-[36px] px-2 text-primary-dark font-medium hover:underline cursor-pointer"
          >
            Batal Semua
          </button>
        </div>
      </div>

      <div className="max-h-60 overflow-y-auto divide-y divide-line border border-line rounded-xl custom-scrollbar">
        {filteredStudents.map((st) => {
          const isSelected = selectedStudentIds.includes(st.id);
          const enrolledClass = getStudentClassCode(st.id);
          return (
            <div
              key={st.id}
              onClick={() => toggleStudent(st.id)}
              className={`p-3 min-h-[52px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                isSelected ? 'bg-primary-soft' : 'hover:bg-canvas'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleStudent(st.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="w-5 h-5 accent-primary cursor-pointer shrink-0"
                />
                <Avatar name={st.name} size="sm" variant={isSelected ? 'terracotta' : 'neutral'} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-medium text-xs text-ink truncate">{st.name}</p>
                    <span className="text-xs text-ink-subtle font-chinese">({st.hanzi})</span>
                    <span className="text-xs font-medium text-primary">{st.hskLevel}</span>
                    {st.placementResult && !st.placementResult.skipped && (
                      <span className="text-xs text-ink-subtle tabular-nums">
                        · Tes: {st.placementResult.score}/{st.placementResult.maxScore}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-subtle truncate">
                    {st.univ} · NIM: {st.nim}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <Badge tone="neutral">{enrolledClass}</Badge>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
};
