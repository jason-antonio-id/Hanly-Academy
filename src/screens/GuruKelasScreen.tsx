import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDb, dbActions, ClassEntity, EDUCATION_LEVEL_LABELS, EducationLevel } from '../store/db';
import { ConfirmModal } from '../components/ConfirmModal';
import { ClassRosterModal } from '../components/kelas/ClassRosterModal';
import { getClassAiConsent, requiresParentOrSchoolConsent } from '../store/aiConsentStore';
import { showToast } from '../utils/toast';
import { Badge, Button, Card, Checkbox, EmptyState, FormField, IconButton, Input, PageHeader, Select, Sheet, SnapRow, Switch } from '../components/ui';

export const GuruKelasScreen: React.FC = () => {
  const { db } = useDb();
  const classes = db.classes;
  const students = db.students;
  const navigate = useNavigate();

  const [selectedClassRoster, setSelectedClassRoster] = useState<ClassEntity | null>(null);
  const [showClassModal, setShowClassModal] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [level, setLevel] = useState('HSK 4');
  const [educationLevel, setEducationLevel] = useState<EducationLevel>('mahasiswa');
  const [scheduleText, setScheduleText] = useState('Senin & Rabu 14:00 - 16:00 WIB');
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([1, 3]);
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('16:00');
  const [meetingLink, setMeetingLink] = useState('');
  const [capacity, setCapacity] = useState(15);
  const [status, setStatus] = useState<'aktif' | 'arsip'>('aktif');
  const [joinCode, setJoinCode] = useState('');
  const [joinMode, setJoinMode] = useState<'auto' | 'approval'>('auto');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [classToDelete, setClassToDelete] = useState<ClassEntity | null>(null);
  const [aiConsentClass, setAiConsentClass] = useState<ClassEntity | null>(null);
  const [aiConsentEnabled, setAiConsentEnabled] = useState(false);
  const [checkParent, setCheckParent] = useState(false);
  const [checkPrivacy, setCheckPrivacy] = useState(true);
  const [checkHuman, setCheckHuman] = useState(true);

  const makeJoinCode = (prefix = 'HNL') => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const clean = prefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'HNL';
    return `${clean}-${suffix}`;
  };

  const openCreateModal = () => {
    setEditingClassId(null);
    setName('');
    setCode('');
    setLevel('HSK 4');
    setEducationLevel('mahasiswa');
    setScheduleText('Senin & Rabu 14:00 - 16:00 WIB');
    setRecurrenceDays([1, 3]);
    setStartTime('14:00');
    setEndTime('16:00');
    setMeetingLink(db.teacherProfile?.defaultMeetingLink || '');
    setCapacity(15);
    setStatus('aktif');
    setJoinCode(makeJoinCode('HNL'));
    setJoinMode('auto');
    setSelectedStudentIds([]);
    setShowClassModal(true);
  };

  const openEditModal = (cls: ClassEntity) => {
    setEditingClassId(cls.id);
    setName(cls.name);
    setCode(cls.code);
    setLevel(cls.level);
    setEducationLevel(cls.educationLevel || 'mahasiswa');
    setScheduleText(cls.scheduleText);
    setRecurrenceDays(cls.recurrence?.days || [1, 3]);
    setStartTime(cls.recurrence?.start || '14:00');
    setEndTime(cls.recurrence?.end || '16:00');
    setMeetingLink(cls.meetingLink);
    setCapacity(cls.capacity || 15);
    setStatus(cls.status);
    setJoinCode(cls.joinCode || makeJoinCode(cls.code));
    setJoinMode(cls.joinMode || 'auto');
    setSelectedStudentIds([...cls.studentIds]);
    setShowClassModal(true);
  };

  const handleSaveClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) {
      showToast('Harap isi Nama Kelas dan Kode Kelas');
      return;
    }

    const finalJoinCode = (joinCode || makeJoinCode(code)).trim().toUpperCase();

    dbActions.saveClass({
      id: editingClassId || undefined,
      code,
      name,
      level,
      educationLevel,
      teacherId: db.teacherProfile?.id || 'guru',
      scheduleText,
      recurrence: {
        days: recurrenceDays,
        start: startTime,
        end: endTime,
        until: '2027-06-30',
      },
      meetingLink: meetingLink.trim(),
      status,
      joinCode: finalJoinCode,
      joinMode,
      studentIds: selectedStudentIds,
      capacity: Number(capacity) || 15,
      progress: {
        done: 0,
        total: 12,
      },
    });

    showToast(`Kelas "${code} - ${name}" berhasil disimpan! Kode gabung: ${finalJoinCode}`);
    setShowClassModal(false);
  };

  const handleDeleteConfirm = () => {
    if (classToDelete) {
      dbActions.deleteClass(classToDelete.id);
      showToast(`Kelas "${classToDelete.name}" telah dihapus.`);
      setClassToDelete(null);
    }
  };

  const dayLabels = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  const toggleRecurrenceDay = (dayIndex: number) => {
    if (recurrenceDays.includes(dayIndex)) {
      if (recurrenceDays.length > 1) {
        setRecurrenceDays(recurrenceDays.filter((d) => d !== dayIndex));
      }
    } else {
      setRecurrenceDays([...recurrenceDays, dayIndex].sort());
    }
  };

  const openAiConsentModal = (cls: ClassEntity) => {
    const existing = getClassAiConsent(cls.id);
    setAiConsentClass(cls);
    setAiConsentEnabled(existing.enabled);
    setCheckParent(existing.teacherChecklist.parentOrSchoolInformed);
    setCheckPrivacy(existing.teacherChecklist.privacyReviewed || true);
    setCheckHuman(existing.teacherChecklist.humanOversightAgreed || true);
  };

  const handleSaveAiConsent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiConsentClass) return;
    try {
      dbActions.saveClassAiConsent(aiConsentClass, {
        enabled: aiConsentEnabled,
        teacherChecklist: {
          parentOrSchoolInformed: checkParent,
          privacyReviewed: checkPrivacy,
          humanOversightAgreed: checkHuman,
        },
      });
      showToast(
        aiConsentEnabled
          ? `Fitur AI siswa diaktifkan untuk kelas ${aiConsentClass.code}.`
          : `Fitur AI siswa dinonaktifkan untuk kelas ${aiConsentClass.code}.`
      );
      setAiConsentClass(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan izin AI kelas.');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-8 sm:pb-10">
      <PageHeader
        title="Daftar Kelas & Roster Mahasiswa"
        subtitle={`Total ${classes.length} kelas terdaftar · Kelola kapasitas dan penempatan mahasiswa.`}
        actions={
          <Button icon="add" onClick={openCreateModal}>
            Buat Kelas Baru
          </Button>
        }
      />

      {classes.length === 0 ? (
        <EmptyState
          icon="school"
          title="Belum ada kelas binaan"
          description="Buat kelas pertama Anda untuk mendapatkan kode gabung unik yang bisa dibagikan ke siswa."
          action={
            <Button icon="add" onClick={openCreateModal}>
              Buat Kelas Pertama
            </Button>
          }
        />
      ) : (
        <SnapRow
          ariaLabel="Daftar Kelas Binaan"
          desktopGridClassName="sm:grid sm:grid-cols-2 xl:grid-cols-3 sm:gap-4 sm:overflow-visible sm:mx-0 sm:px-0"
        >
          {classes.map((cls) => {
            const enrolledCount = cls.studentIds.length;
            const pendingCount = cls.pendingMembers?.length || 0;
            const aiConsent = getClassAiConsent(cls.id);
            return (
              <Card key={cls.id} padding="md" className="w-[88vw] max-w-[360px] shrink-0 snap-start sm:w-auto sm:max-w-none flex flex-col justify-between space-y-4 min-w-0 overflow-hidden">
                <div className="space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="primary">{cls.code} · {cls.level}</Badge>
                        <Badge tone={aiConsent.enabled ? 'success' : 'neutral'}>
                          {aiConsent.enabled ? 'AI Aktif' : 'AI Nonaktif'}
                        </Badge>
                        {pendingCount > 0 && (
                          <Badge tone="warning">{pendingCount} Menunggu</Badge>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-ink mt-1.5 truncate">{cls.name}</h3>
                    </div>

                    <Badge tone="neutral" className="shrink-0">{enrolledCount}/{cls.capacity}</Badge>
                  </div>

                  <div className="space-y-1.5 text-xs text-ink-muted bg-canvas p-3 rounded-xl border border-line min-w-0">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="truncate">Kode Gabung: <strong className="font-mono text-ink">{cls.joinCode || cls.code}</strong></span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(cls.joinCode || cls.code).catch(() => {});
                          showToast(`Kode ${cls.joinCode || cls.code} disalin.`);
                        }}
                        className="text-primary font-medium hover:underline shrink-0 cursor-pointer"
                      >
                        Salin
                      </button>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="material-symbols-outlined text-[18px] text-primary shrink-0">schedule</span>
                      <span className="truncate">{cls.scheduleText}</span>
                    </div>
                    {cls.meetingLink && (
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-[18px] text-primary shrink-0">video_call</span>
                        <a
                          href={cls.meetingLink}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary font-medium hover:underline truncate"
                        >
                          {cls.meetingLink}
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-line">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="soft"
                      icon="groups"
                      className="flex-1 min-w-0"
                      onClick={() => setSelectedClassRoster(cls)}
                    >
                      Siswa ({enrolledCount})
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="auto_awesome"
                      onClick={() => openAiConsentModal(cls)}
                    >
                      Izin AI
                    </Button>
                    <IconButton
                      icon="videocam"
                      label={`Masuk ruang live ${cls.name}`}
                      variant="primary"
                      onClick={() => navigate(`/guru/ruang/live-${cls.id}`)}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 text-ink-muted">
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="ghost" icon="edit" onClick={() => openEditModal(cls)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          dbActions.saveClass({
                            ...cls,
                            status: cls.status === 'aktif' ? 'arsip' : 'aktif',
                          });
                          showToast(`Status kelas ${cls.code} diubah`);
                        }}
                      >
                        {cls.status === 'aktif' ? 'Arsipkan' : 'Aktifkan'}
                      </Button>
                    </div>

                    <Button
                      size="sm"
                      variant="ghost"
                      icon="delete"
                      className="text-danger hover:bg-danger-soft"
                      onClick={() => setClassToDelete(cls)}
                    >
                      Hapus
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </SnapRow>
      )}

      <ClassRosterModal
        cls={selectedClassRoster}
        students={students}
        onClose={() => setSelectedClassRoster(null)}
        onUpdateClass={setSelectedClassRoster}
        onEditRoster={openEditModal}
      />

      <Sheet
        isOpen={showClassModal}
        onClose={() => setShowClassModal(false)}
        title={editingClassId ? 'Edit Pengaturan Kelas' : 'Buka Kelas Binaan Baru'}
      >
        <form onSubmit={handleSaveClass} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nama Kelas" required>
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mandarin Tingkat Menengah A"
                required
              />
            </FormField>
            <FormField label="Kode Kelas" required>
              <Input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="HSK4-A"
                required
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <FormField label="Tingkat HSK">
              <Select value={level} onChange={(e) => setLevel(e.target.value)}>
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
                onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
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
                onChange={(e) => setCapacity(Number(e.target.value))}
                min={1}
                max={50}
                required
              />
            </FormField>
            <FormField label="Status Kelas">
              <Select value={status} onChange={(e) => setStatus(e.target.value as 'aktif' | 'arsip')}>
                <option value="aktif">Aktif Berjalan</option>
                <option value="arsip">Arsip / Selesai</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Tautan Ruang Live (Opsional)">
            <Input
              type="url"
              value={meetingLink}
              onChange={(e) => setMeetingLink(e.target.value)}
              placeholder="https://meet.google.com/... atau tautan video kelas"
            />
          </FormField>

          <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-3">
            <label className="block text-xs font-semibold text-ink">Pola Hari Perkuliahan Rutin</label>
            <div className="grid grid-cols-7 gap-1 sm:flex sm:gap-2">
              {dayLabels.map((day, idx) => {
                const isSelected = recurrenceDays.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleRecurrenceDay(idx)}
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
                <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </FormField>
              <FormField label="Jam Selesai (WIB)">
                <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </FormField>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-canvas border border-line">
            <FormField label="Kode Gabung Kelas" hint="Dibagikan kepada siswa">
              <div className="flex gap-2">
                <Input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="font-mono uppercase"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setJoinCode(makeJoinCode(code || 'HNL'))}
                >
                  Acak
                </Button>
              </div>
            </FormField>

            <FormField label="Mode Bergabung Siswa">
              <Select value={joinMode} onChange={(e) => setJoinMode(e.target.value as 'auto' | 'approval')}>
                <option value="auto">Otomatis Masuk dengan Kode</option>
                <option value="approval">Perlu Persetujuan Pengajar</option>
              </Select>
            </FormField>
          </div>

          <div className="p-3.5 rounded-xl bg-primary-soft/50 border border-primary-border text-xs text-ink-muted">
            Setelah kelas dibuat, bagikan <strong className="text-ink">Kode Gabung</strong> kepada siswa atau buka menu <strong className="text-ink">Siswa</strong> untuk menambahkan akun siswa menggunakan email terdaftar.
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setShowClassModal(false)}>
              Batal
            </Button>
            <Button type="submit">{editingClassId ? 'Simpan Perubahan' : 'Buat Kelas'}</Button>
          </div>
        </form>
      </Sheet>

      <ConfirmModal
        isOpen={!!classToDelete}
        title="Hapus Kelas Binaan?"
        message={`Apakah Anda yakin ingin menghapus kelas "${classToDelete?.name}" (${classToDelete?.code})? Seluruh agenda perkuliahan kelas ini akan otomatis ditarik dari kalender.`}
        confirmLabel="Hapus Kelas"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setClassToDelete(null)}
      />

      <Sheet
        isOpen={Boolean(aiConsentClass)}
        onClose={() => setAiConsentClass(null)}
        title={`Izin Fitur AI Siswa · ${aiConsentClass?.code || ''}`}
        subtitle="Mengatur akses Speaking Coach, Foto Kata, dan Tutor Xiao Bao untuk siswa kelas ini."
      >
        {aiConsentClass && (
          <form onSubmit={handleSaveAiConsent} className="space-y-4">
            <div className="px-3.5 py-1 rounded-xl bg-canvas border border-line">
              <Switch
                checked={aiConsentEnabled}
                onChange={setAiConsentEnabled}
                label="Fitur AI untuk siswa"
                description="Izinkan siswa di kelas ini mengakses AI Speaking Coach, Foto Kata, dan Tutor Xiao Bao."
              />
            </div>

            <div className="p-3.5 rounded-xl bg-surface border border-line space-y-2.5">
              <p className="text-xs font-semibold text-ink">Daftar Periksa Kepatuhan Guru</p>
              <Checkbox
                checked={checkPrivacy}
                onChange={setCheckPrivacy}
                label="Saya telah meninjau kebijakan privasi (ID samaran, tanpa PII siswa ke AI)."
              />
              <Checkbox
                checked={checkHuman}
                onChange={setCheckHuman}
                label="Saya memahami keluaran AI bersifat latihan dan tetap memerlukan arahan guru."
              />
              {requiresParentOrSchoolConsent(aiConsentClass.educationLevel) && (
                <Checkbox
                  checked={checkParent}
                  onChange={setCheckParent}
                  label="Sekolah / orang tua kelas ini telah diinformasikan mengenai penggunaan fitur AI."
                />
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button type="button" variant="secondary" onClick={() => setAiConsentClass(null)}>
                Batal
              </Button>
              <Button type="submit" icon="check">
                Simpan Izin AI
              </Button>
            </div>
          </form>
        )}
      </Sheet>
    </div>
  );
};
