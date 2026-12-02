import React from 'react';
import { EDUCATION_LEVEL_LABELS, EducationLevel } from '../../store/db';
import { Button, FormField, Input, Select, Sheet, Switch } from '../ui';

interface ClassFormModalProps {
  isOpen: boolean;
  editingClassId: string | null;
  name: string;
  code: string;
  level: string;
  educationLevel: EducationLevel;
  meetingLink: string;
  capacity: number;
  status: 'aktif' | 'arsip';
  recurrenceDays: number[];
  startTime: string;
  endTime: string;
  startDate: string;
  untilDate: string;
  totalSessions: number;
  aiStudentFeatures: boolean;
  joinCode: string;
  joinMode: 'auto' | 'approval';
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onChangeName: (v: string) => void;
  onChangeCode: (v: string) => void;
  onChangeLevel: (v: string) => void;
  onChangeEducationLevel: (v: EducationLevel) => void;
  onChangeMeetingLink: (v: string) => void;
  onChangeCapacity: (v: number) => void;
  onChangeStatus: (v: 'aktif' | 'arsip') => void;
  onToggleRecurrenceDay: (dayIndex: number) => void;
  onChangeStartTime: (v: string) => void;
  onChangeEndTime: (v: string) => void;
  onChangeStartDate: (v: string) => void;
  onChangeUntilDate: (v: string) => void;
  onChangeTotalSessions: (v: number) => void;
  onChangeAiStudentFeatures: (v: boolean) => void;
  onChangeJoinCode: (v: string) => void;
  onRandomizeJoinCode: () => void;
  onChangeJoinMode: (v: 'auto' | 'approval') => void;
}

const DAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const ClassFormModal: React.FC<ClassFormModalProps> = ({
  isOpen,
  editingClassId,
  name,
  code,
  level,
  educationLevel,
  meetingLink,
  capacity,
  status,
  recurrenceDays,
  startTime,
  endTime,
  startDate,
  untilDate,
  totalSessions,
  aiStudentFeatures,
  joinCode,
  joinMode,
  onClose,
  onSubmit,
  onChangeName,
  onChangeCode,
  onChangeLevel,
  onChangeEducationLevel,
  onChangeMeetingLink,
  onChangeCapacity,
  onChangeStatus,
  onToggleRecurrenceDay,
  onChangeStartTime,
  onChangeEndTime,
  onChangeStartDate,
  onChangeUntilDate,
  onChangeTotalSessions,
  onChangeAiStudentFeatures,
  onChangeJoinCode,
  onRandomizeJoinCode,
  onChangeJoinMode,
}) => {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingClassId ? 'Edit Pengaturan Kelas' : 'Buka Kelas Binaan Baru'}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Nama Kelas" required>
            <Input
              type="text"
              value={name}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Mandarin Tingkat Menengah A"
              required
            />
          </FormField>
          <FormField label="Kode Kelas" required>
            <Input
              type="text"
              value={code}
              onChange={(e) => onChangeCode(e.target.value)}
              placeholder="HSK4-A"
              required
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <FormField label="Tingkat HSK">
            <Select value={level} onChange={(e) => onChangeLevel(e.target.value)}>
              <option value="HSK 1">HSK 1</option>
              <option value="HSK 2">HSK 2</option>
              <option value="HSK 3">HSK 3</option>
              <option value="HSK 4">HSK 4</option>
              <option value="HSK 5">HSK 5</option>
              <option value="HSK 6">HSK 6</option>
            </Select>
          </FormField>
          <FormField label="Jenjang">
            <Select
              value={educationLevel}
              onChange={(e) => onChangeEducationLevel(e.target.value as EducationLevel)}
            >
              {(Object.keys(EDUCATION_LEVEL_LABELS) as EducationLevel[]).map((k) => (
                <option key={k} value={k}>
                  {EDUCATION_LEVEL_LABELS[k]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Kapasitas Maksimal" required>
            <Input
              type="number"
              value={capacity}
              onChange={(e) => onChangeCapacity(Number(e.target.value))}
              min={1}
              max={50}
              required
            />
          </FormField>
          <FormField label="Status Kelas">
            <Select value={status} onChange={(e) => onChangeStatus(e.target.value as 'aktif' | 'arsip')}>
              <option value="aktif">Aktif Berjalan</option>
              <option value="arsip">Arsip / Selesai</option>
            </Select>
          </FormField>
        </div>

        <FormField label="Tautan Ruang Live (Opsional)">
          <Input
            type="url"
            value={meetingLink}
            onChange={(e) => onChangeMeetingLink(e.target.value)}
            placeholder="https://meet.google.com/... atau tautan video kelas"
          />
        </FormField>

        <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-3">
          <label className="block text-xs font-semibold text-ink">Pola Hari Perkuliahan Rutin</label>
          <div className="grid grid-cols-7 gap-1 sm:flex sm:gap-2">
            {DAY_LABELS.map((day, idx) => {
              const isSelected = recurrenceDays.includes(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onToggleRecurrenceDay(idx)}
                  className={`min-h-[40px] sm:px-3 rounded-lg text-xs font-medium transition-colors tap-press cursor-pointer ${
                    isSelected
                      ? 'bg-primary text-white font-semibold'
                      : 'bg-surface text-ink-muted border border-line'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <FormField label="Jam Mulai (WIB)">
              <Input type="time" value={startTime} onChange={(e) => onChangeStartTime(e.target.value)} />
            </FormField>
            <FormField label="Jam Selesai (WIB)">
              <Input type="time" value={endTime} onChange={(e) => onChangeEndTime(e.target.value)} />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <FormField label="Tanggal Mulai Kelas">
              <Input type="date" value={startDate} onChange={(e) => onChangeStartDate(e.target.value)} />
            </FormField>
            <FormField label="Tanggal Selesai Kelas">
              <Input
                type="date"
                value={untilDate}
                min={startDate || undefined}
                onChange={(e) => onChangeUntilDate(e.target.value)}
              />
            </FormField>
            <FormField label="Jumlah Sesi (Pertemuan)" required hint="Ditampilkan di Ruang Kelas">
              <Input
                type="number"
                min={1}
                max={120}
                value={totalSessions}
                onChange={(e) => onChangeTotalSessions(Math.max(1, Number(e.target.value) || 1))}
                required
              />
            </FormField>
          </div>
        </div>

        <div className="px-3.5 py-2 rounded-xl bg-canvas border border-line">
          <Switch
            checked={aiStudentFeatures}
            onChange={onChangeAiStudentFeatures}
            label="Aktifkan Fitur AI Siswa (Gemini)"
            description="Mengizinkan Tutor Xiao Bao, AI Speaking Coach, dan Foto Kata untuk kelas ini."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-canvas border border-line">
          <FormField label="Kode Gabung Kelas" hint="Dibagikan kepada siswa">
            <div className="flex gap-2">
              <Input
                type="text"
                value={joinCode}
                onChange={(e) => onChangeJoinCode(e.target.value.toUpperCase())}
                className="font-mono uppercase"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onRandomizeJoinCode}
              >
                Acak
              </Button>
            </div>
          </FormField>

          <FormField label="Mode Bergabung Siswa">
            <Select value={joinMode} onChange={(e) => onChangeJoinMode(e.target.value as 'auto' | 'approval')}>
              <option value="auto">Otomatis Masuk dengan Kode</option>
              <option value="approval">Perlu Persetujuan Pengajar</option>
            </Select>
          </FormField>
        </div>

        <div className="p-3.5 rounded-xl bg-primary-soft/50 border border-primary-border text-xs text-ink-muted">
          Setelah kelas dibuat, bagikan <strong className="text-ink">Kode Gabung</strong> kepada siswa atau buka menu{' '}
          <strong className="text-ink">Siswa</strong> untuk menambahkan akun siswa menggunakan email terdaftar.
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-line">
          <Button type="button" variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit">{editingClassId ? 'Simpan Perubahan' : 'Buat Kelas'}</Button>
        </div>
      </form>
    </Sheet>
  );
};
