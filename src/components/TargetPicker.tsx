import React, { useState, useMemo } from 'react';
import { useDb, TargetSpec } from '../store/db';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Branding';
import { Input, Select } from './ui';

interface TargetPickerProps {
  value: TargetSpec;
  onChange: (target: TargetSpec) => void;
  label?: string;
  className?: string;
}

const LAST_TARGET_KEY = 'hanly.last_target.v1';

export function saveLastTargetSpec(spec: TargetSpec): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_TARGET_KEY, JSON.stringify(spec));
  } catch {}
}

export function loadLastTargetSpec(availableClassIds: string[]): TargetSpec | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_TARGET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TargetSpec;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.mode === 'classes') {
      const validIds = (parsed.classIds || []).filter((id) => availableClassIds.includes(id));
      if (validIds.length === 0) return null;
      return { mode: 'classes', classIds: validIds, studentIds: [] };
    }
    if (parsed.mode === 'all' || parsed.mode === 'students') {
      return {
        mode: parsed.mode,
        classIds: Array.isArray(parsed.classIds) ? parsed.classIds : [],
        studentIds: Array.isArray(parsed.studentIds) ? parsed.studentIds : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}

export const TargetPicker: React.FC<TargetPickerProps> = ({
  value,
  onChange,
  label = 'Target Penerima Siswa',
  className = '',
}) => {
  const { user } = useAuth();
  const { db } = useDb();
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [draftClassIds, setDraftClassIds] = useState<string[]>(value.classIds || []);
  const [draftStudentIds, setDraftStudentIds] = useState<string[]>(value.studentIds || []);

  // Only list classes owned by this teacher (or all loaded in store if id matches) and students enrolled in them
  const myClasses = useMemo(() => {
    const teacherId = user?.teacherId || user?.id;
    if (!teacherId) return db.classes;
    const owned = db.classes.filter((c) => !c.teacherId || c.teacherId === teacherId || c.teacherId === 'guru');
    return owned.length > 0 ? owned : db.classes;
  }, [db.classes, user]);

  const myEnrolledStudents = useMemo(() => {
    const memberIds = new Set<string>();
    myClasses.forEach((c) => c.studentIds.forEach((sid) => memberIds.add(sid)));
    return db.students.filter((s) => memberIds.has(s.id));
  }, [myClasses, db.students]);

  const recipientCount = useMemo(() => {
    if (value.mode === 'all') {
      return myEnrolledStudents.length;
    }
    if (value.mode === 'classes') {
      const studentIdSet = new Set<string>();
      myClasses
        .filter((c) => value.classIds.includes(c.id))
        .forEach((c) => c.studentIds.forEach((sid) => studentIdSet.add(sid)));
      return studentIdSet.size;
    }
    if (value.mode === 'students') {
      const allowedSet = new Set(myEnrolledStudents.map((s) => s.id));
      return value.studentIds.filter((id) => allowedSet.has(id)).length;
    }
    return 0;
  }, [value, myEnrolledStudents, myClasses]);

  const filteredStudents = useMemo(() => {
    return myEnrolledStudents.filter((s) => {
      const matchSearch =
        !searchQuery ||
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.email.toLowerCase().includes(searchQuery.toLowerCase());

      let matchClass = true;
      if (classFilter !== 'all') {
        const cls = myClasses.find((c) => c.id === classFilter);
        matchClass = cls ? cls.studentIds.includes(s.id) : false;
      }

      return matchSearch && matchClass;
    });
  }, [myEnrolledStudents, myClasses, searchQuery, classFilter]);

  const handleModeChange = (mode: 'all' | 'classes' | 'students') => {
    if (value.mode === 'classes' && value.classIds.length > 0) {
      setDraftClassIds(value.classIds);
    }
    if (value.mode === 'students' && value.studentIds.length > 0) {
      setDraftStudentIds(value.studentIds);
    }

    if (mode === 'all') {
      onChange({ mode: 'all', classIds: [], studentIds: [] });
    } else if (mode === 'classes') {
      const restored = value.classIds.length > 0 ? value.classIds : draftClassIds;
      onChange({ mode: 'classes', classIds: restored, studentIds: [] });
    } else {
      const restored = value.studentIds.length > 0 ? value.studentIds : draftStudentIds;
      onChange({ mode: 'students', classIds: [], studentIds: restored });
    }
  };

  const toggleClass = (classId: string) => {
    const nextClassIds = value.classIds.includes(classId)
      ? value.classIds.filter((id) => id !== classId)
      : [...value.classIds, classId];
    setDraftClassIds(nextClassIds);
    onChange({
      mode: 'classes',
      classIds: nextClassIds,
      studentIds: [],
    });
  };

  const toggleAllClasses = () => {
    const nextClassIds =
      value.classIds.length === myClasses.length ? [] : myClasses.map((c) => c.id);
    setDraftClassIds(nextClassIds);
    onChange({ mode: 'classes', classIds: nextClassIds, studentIds: [] });
  };

  const toggleStudent = (studentId: string) => {
    const nextStudentIds = value.studentIds.includes(studentId)
      ? value.studentIds.filter((id) => id !== studentId)
      : [...value.studentIds, studentId];
    setDraftStudentIds(nextStudentIds);
    onChange({
      mode: 'students',
      classIds: [],
      studentIds: nextStudentIds,
    });
  };

  const toggleAllFilteredStudents = () => {
    const filteredIds = filteredStudents.map((s) => s.id);
    const allSelected = filteredIds.every((id) => value.studentIds.includes(id));
    const nextStudentIds = allSelected
      ? value.studentIds.filter((id) => !filteredIds.includes(id))
      : Array.from(new Set([...value.studentIds, ...filteredIds]));
    setDraftStudentIds(nextStudentIds);
    onChange({
      mode: 'students',
      classIds: [],
      studentIds: nextStudentIds,
    });
  };

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
        <label className="text-sm font-medium text-ink">{label}</label>
        <div className="flex items-center gap-1.5 text-xs">
          <span className="font-semibold text-ink tabular-nums">{recipientCount} siswa</span>
          <span className="text-ink-muted">di kelas Anda akan menerima</span>
        </div>
      </div>

      {recipientCount === 0 && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-primary-soft border border-primary-border text-xs text-primary">
          <span className="material-symbols-outlined text-[16px]">warning</span>
          <span>Belum ada siswa aktif di kelas target saat ini.</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5 p-1 bg-canvas border border-line rounded-xl">
        <button
          type="button"
          onClick={() => handleModeChange('all')}
          className={`min-h-[44px] py-2 px-2 sm:px-3 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer tap-press ${
            value.mode === 'all'
              ? 'bg-primary text-white'
              : 'text-ink-muted hover:text-primary hover:bg-primary-soft'
          }`}
        >
          <span className="material-symbols-outlined text-[16px] shrink-0">public</span>
          <span className="truncate">Semua Kelas Saya</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeChange('classes')}
          className={`min-h-[44px] py-2 px-2 sm:px-3 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer tap-press ${
            value.mode === 'classes'
              ? 'bg-primary text-white'
              : 'text-ink-muted hover:text-primary hover:bg-primary-soft'
          }`}
        >
          <span className="material-symbols-outlined text-[16px] shrink-0">school</span>
          <span className="truncate">Per Kelas</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeChange('students')}
          className={`min-h-[44px] py-2 px-2 sm:px-3 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer tap-press ${
            value.mode === 'students'
              ? 'bg-primary text-white'
              : 'text-ink-muted hover:text-primary hover:bg-primary-soft'
          }`}
        >
          <span className="material-symbols-outlined text-[16px] shrink-0">person_search</span>
          <span className="truncate">Per Siswa</span>
        </button>
      </div>

      {value.mode === 'all' && (
        <div className="p-3.5 bg-surface border border-line rounded-xl text-xs text-ink-muted flex items-start gap-2.5">
          <span className="material-symbols-outlined text-[18px] text-primary shrink-0 mt-0.5">info</span>
          <div>
            <p className="font-medium text-ink">Target Dinamis Semua Siswa di Kelas Anda</p>
            <p className="mt-0.5 leading-relaxed text-ink-muted">
              Semua {myEnrolledStudents.length} siswa aktif di kelas binaan Anda saat ini dan siswa baru yang bergabung ke kelas Anda akan otomatis menerima konten ini.
            </p>
          </div>
        </div>
      )}

      {value.mode === 'classes' && (
        <div className="p-3.5 bg-surface border border-line rounded-xl space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-ink-muted">Pilih kelas binaan Anda:</span>
            <button
              type="button"
              onClick={toggleAllClasses}
              className="text-primary font-medium hover:underline cursor-pointer py-1"
            >
              {value.classIds.length === myClasses.length ? 'Batal Semua' : 'Pilih Semua'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {myClasses.map((cls) => {
              const isSelected = value.classIds.includes(cls.id);
              return (
                <button
                  type="button"
                  key={cls.id}
                  onClick={() => toggleClass(cls.id)}
                  className={`min-h-[56px] p-3 rounded-xl border text-left flex items-start justify-between gap-2 transition-colors cursor-pointer tap-press ${
                    isSelected
                      ? 'border-primary bg-primary-soft'
                      : 'border-line bg-surface hover:border-primary/50'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-ink">{cls.code}</span>
                      <span className="text-xs text-ink-muted">({cls.level})</span>
                    </div>
                    <p className="text-xs text-ink-muted truncate">{cls.name}</p>
                    <p className="text-xs text-ink-subtle tabular-nums">{cls.studentIds.length} siswa</p>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors shrink-0 ${
                      isSelected
                        ? 'bg-primary border-primary text-white'
                        : 'border-line bg-surface'
                    }`}
                  >
                    {isSelected && (
                      <span className="material-symbols-outlined text-[14px] leading-none">check</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {value.mode === 'students' && (
        <div className="p-3.5 bg-surface border border-line rounded-xl space-y-3">
          <div className="space-y-2">
            <Input
              type="text"
              icon="search"
              placeholder="Cari nama atau email siswa di kelas Anda..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="text-base sm:text-xs"
            />

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="w-auto max-w-[220px] text-base sm:text-xs"
              >
                <option value="all">Semua Kelas</option>
                {myClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} - {c.name}
                  </option>
                ))}
              </Select>

              <div className="ml-auto flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={toggleAllFilteredStudents}
                  className="text-primary font-medium hover:underline cursor-pointer py-1.5"
                >
                  Pilih Semua
                </button>
              </div>
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-line border border-line rounded-xl custom-scrollbar">
            {filteredStudents.length === 0 ? (
              <div className="p-4 text-center text-xs text-ink-muted">
                Tidak ada siswa terdaftar di kelas Anda yang cocok.
              </div>
            ) : (
              filteredStudents.map((student) => {
                const isSelected = value.studentIds.includes(student.id);
                return (
                  <button
                    type="button"
                    key={student.id}
                    onClick={() => toggleStudent(student.id)}
                    className={`w-full min-h-[52px] p-3 text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected ? 'bg-primary-soft' : 'hover:bg-canvas'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={student.name} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-ink truncate">{student.name}</p>
                        <p className="text-xs text-ink-subtle truncate">{student.email}</p>
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded flex items-center justify-center border transition-colors shrink-0 ml-2 ${
                        isSelected
                          ? 'bg-primary border-primary text-white'
                          : 'border-line bg-surface'
                      }`}
                    >
                      {isSelected && (
                        <span className="material-symbols-outlined text-[14px] leading-none">check</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
