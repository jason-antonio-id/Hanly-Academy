import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useDb,
  dbActions,
  ClassEntity,
  EducationLevel,
  computeScheduledSessionCount,
  getEffectiveClassTotalSessions,
} from '../store/db';
import { ConfirmModal } from '../components/ConfirmModal';
import { ClassRosterModal } from '../components/kelas/ClassRosterModal';
import { ClassFormModal } from '../components/kelas/ClassFormModal';
import { CancelClassSheet } from '../components/kelas/CancelClassSheet';
import { getClassAiConsent, requiresParentOrSchoolConsent } from '../store/aiConsentStore';
import { addDays, formatDateID, toLocalDateStr, todayStr } from '../lib/date';
import { showToast } from '../utils/toast';
import { Badge, Button, Card, Checkbox, EmptyState, IconButton, PageHeader, Sheet, SnapRow, Switch } from '../components/ui';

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
  const [startDate, setStartDate] = useState(() => todayStr());
  const [untilDate, setUntilDate] = useState(() => toLocalDateStr(addDays(todayStr(), 84)));
  const [totalSessions, setTotalSessions] = useState(12);
  const [totalSessionsEdited, setTotalSessionsEdited] = useState(false);
  const [aiStudentFeatures, setAiStudentFeatures] = useState(true);
  const [meetingLink, setMeetingLink] = useState('');
  const [capacity, setCapacity] = useState(15);
  const [status, setStatus] = useState<'aktif' | 'arsip'>('aktif');
  const [joinCode, setJoinCode] = useState('');
  const [joinMode, setJoinMode] = useState<'auto' | 'approval'>('auto');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [classToDelete, setClassToDelete] = useState<ClassEntity | null>(null);
  const [classToCancel, setClassToCancel] = useState<ClassEntity | null>(null);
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

  const recomputeAutoTotal = (days: number[], sDate: string, uDate: string) => {
    if (totalSessionsEdited) return;
    const count = computeScheduledSessionCount(days, sDate, uDate);
    if (count > 0) setTotalSessions(count);
  };

  const openCreateModal = () => {
    const tStr = todayStr();
    const defaultUntil = toLocalDateStr(addDays(tStr, 84));
    const defaultDays = [1, 3];
    const autoCount = computeScheduledSessionCount(defaultDays, tStr, defaultUntil) || 12;
    setEditingClassId(null);
    setName('');
    setCode('');
    setLevel('HSK 4');
    setEducationLevel('mahasiswa');
    setScheduleText('Senin & Rabu 14:00 - 16:00 WIB');
    setRecurrenceDays(defaultDays);
    setStartTime('14:00');
    setEndTime('16:00');
    setStartDate(tStr);
    setUntilDate(defaultUntil);
    setTotalSessions(autoCount);
    setTotalSessionsEdited(false);
    setAiStudentFeatures(true);
    setMeetingLink(db.teacherProfile?.defaultMeetingLink || '');
    setCapacity(15);
    setStatus('aktif');
    setJoinCode(makeJoinCode('HNL'));
    setJoinMode('auto');
    setSelectedStudentIds([]);
    setShowClassModal(true);
  };

  const openEditModal = (cls: ClassEntity) => {
    const tStr = todayStr();
    setEditingClassId(cls.id);
    setName(cls.name);
    setCode(cls.code);
    setLevel(cls.level);
    setEducationLevel(cls.educationLevel || 'mahasiswa');
    setScheduleText(cls.scheduleText);
    setRecurrenceDays(cls.recurrence?.days || [1, 3]);
    setStartTime(cls.recurrence?.start || '14:00');
    setEndTime(cls.recurrence?.end || '16:00');
    setStartDate(cls.recurrence?.startDate || tStr);
    setUntilDate(cls.recurrence?.until || toLocalDateStr(addDays(tStr, 84)));
    setTotalSessions(getEffectiveClassTotalSessions(db, cls));
    setTotalSessionsEdited(Boolean(cls.progress?.customTotal));
    setAiStudentFeatures(cls.aiStudentFeatures !== false);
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
    if (startDate && untilDate && untilDate < startDate) {
      showToast('Tanggal selesai tidak boleh lebih awal dari tanggal mulai');
      return;
    }

    const finalJoinCode = (joinCode || makeJoinCode(code)).trim().toUpperCase();
    const existingCls = editingClassId ? classes.find((c) => c.id === editingClassId) : undefined;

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
        startDate: startDate || undefined,
        until: untilDate || undefined,
        excludedWeekdays: existingCls?.recurrence?.excludedWeekdays,
        excludedDates: existingCls?.recurrence?.excludedDates,
        excludedDateReasons: existingCls?.recurrence?.excludedDateReasons,
      },
      meetingLink: meetingLink.trim(),
      status,
      cancelled: existingCls?.cancelled,
      cancelReason: existingCls?.cancelReason,
      cancelledAt: existingCls?.cancelledAt,
      joinCode: finalJoinCode,
      joinMode,
      studentIds: selectedStudentIds,
      capacity: Number(capacity) || 15,
      aiStudentFeatures,
      progress: {
        done: existingCls?.progress?.done ?? 0,
        total: Math.max(1, Number(totalSessions) || 1),
        customTotal: totalSessionsEdited,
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

  const toggleRecurrenceDay = (dayIndex: number) => {
    let nextDays: number[] = recurrenceDays;
    if (recurrenceDays.includes(dayIndex)) {
      if (recurrenceDays.length > 1) {
        nextDays = recurrenceDays.filter((d) => d !== dayIndex);
      }
    } else {
      nextDays = [...recurrenceDays, dayIndex].sort();
    }
    setRecurrenceDays(nextDays);
    recomputeAutoTotal(nextDays, startDate, untilDate);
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
                        {cls.cancelled ? (
                          <Badge tone="danger" dot>Dibatalkan</Badge>
                        ) : (
                          <Badge tone={aiConsent.enabled ? 'success' : 'neutral'}>
                            {aiConsent.enabled ? 'AI Aktif' : 'AI Nonaktif'}
                          </Badge>
                        )}
                        {pendingCount > 0 && (
                          <Badge tone="warning">{pendingCount} Menunggu</Badge>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-ink mt-1.5 truncate">{cls.name}</h3>
                    </div>

                    <Badge tone="neutral" className="shrink-0">{enrolledCount}/{cls.capacity}</Badge>
                  </div>

                  {cls.cancelled && (
                    <div className="p-2.5 rounded-lg bg-danger-soft border border-danger/30 text-xs text-danger">
                      Kelas dibatalkan sementara{cls.cancelReason ? `: ${cls.cancelReason}` : '.'}
                    </div>
                  )}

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
                    {(cls.recurrence?.startDate || cls.recurrence?.until) && (
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-[18px] text-primary shrink-0">date_range</span>
                        <span className="truncate">
                          {cls.recurrence?.startDate ? formatDateID(cls.recurrence.startDate, { withDayName: false, shortMonth: true }) : 'Sekarang'}
                          {' – '}
                          {cls.recurrence?.until ? formatDateID(cls.recurrence.until, { withDayName: false, shortMonth: true }) : 'Seterusnya'}
                        </span>
                      </div>
                    )}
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

                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs pt-1 text-ink-muted">
                    <div className="flex flex-wrap items-center gap-1">
                      <Button size="sm" variant="ghost" icon="edit" onClick={() => openEditModal(cls)}>
                        Edit
                      </Button>
                      {cls.cancelled ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="refresh"
                          onClick={() => {
                            dbActions.restoreClass(cls.id);
                            showToast(`Kelas ${cls.code} diaktifkan kembali.`);
                          }}
                        >
                          Aktifkan
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="cancel"
                          onClick={() => setClassToCancel(cls)}
                        >
                          Batalkan
                        </Button>
                      )}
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
                        {cls.status === 'aktif' ? 'Arsip' : 'Aktif'}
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

      <ClassFormModal
        isOpen={showClassModal}
        editingClassId={editingClassId}
        name={name}
        code={code}
        level={level}
        educationLevel={educationLevel}
        meetingLink={meetingLink}
        capacity={capacity}
        status={status}
        recurrenceDays={recurrenceDays}
        startTime={startTime}
        endTime={endTime}
        startDate={startDate}
        untilDate={untilDate}
        totalSessions={totalSessions}
        aiStudentFeatures={aiStudentFeatures}
        joinCode={joinCode}
        joinMode={joinMode}
        onClose={() => setShowClassModal(false)}
        onSubmit={handleSaveClass}
        onChangeName={setName}
        onChangeCode={setCode}
        onChangeLevel={setLevel}
        onChangeEducationLevel={setEducationLevel}
        onChangeMeetingLink={setMeetingLink}
        onChangeCapacity={setCapacity}
        onChangeStatus={setStatus}
        onToggleRecurrenceDay={toggleRecurrenceDay}
        onChangeStartTime={setStartTime}
        onChangeEndTime={setEndTime}
        onChangeStartDate={(v) => {
          setStartDate(v);
          recomputeAutoTotal(recurrenceDays, v, untilDate);
        }}
        onChangeUntilDate={(v) => {
          setUntilDate(v);
          recomputeAutoTotal(recurrenceDays, startDate, v);
        }}
        onChangeTotalSessions={(v) => {
          setTotalSessions(v);
          setTotalSessionsEdited(true);
        }}
        onChangeAiStudentFeatures={setAiStudentFeatures}
        onChangeJoinCode={setJoinCode}
        onRandomizeJoinCode={() => setJoinCode(makeJoinCode(code || 'HNL'))}
        onChangeJoinMode={setJoinMode}
      />

      <CancelClassSheet
        cls={classToCancel}
        onClose={() => setClassToCancel(null)}
        onConfirm={(classId, reason) => {
          dbActions.cancelClass(classId, reason);
          showToast('Kelas dibatalkan dan siswa telah diberi tahu.');
          setClassToCancel(null);
        }}
      />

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
