import React, { useEffect, useState } from 'react';
import { Badge, Button, Card } from '../ui';
import { ConfirmModal } from '../ConfirmModal';
import {
  getClassAiConsent,
  requiresParentOrSchoolConsent,
  revokeClassAiConsent,
  saveClassAiConsent,
} from '../../store/aiConsentStore';
import { EDUCATION_LEVEL_LABELS, type ClassAiConsent, type ClassEntity } from '../../store/types';
import { useDb } from '../../store/db';
import { showToast } from '../../utils/toast';

interface ClassAiConsentPanelProps {
  classes: ClassEntity[];
  teacherName: string;
}

export const ClassAiConsentPanel: React.FC<ClassAiConsentPanelProps> = ({ classes, teacherName }) => {
  const { db } = useDb();
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const selectedClass = classes.find((c) => c.id === selectedClassId) || classes[0];
  const [draft, setDraft] = useState<ClassAiConsent>(() =>
    getClassAiConsent(selectedClass?.id || 'cls-1')
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  useEffect(() => {
    if (selectedClass) {
      setDraft(getClassAiConsent(selectedClass.id));
      setErrorMsg(null);
    }
  }, [selectedClass?.id, db.classAiConsents]);

  if (!selectedClass) {
    return (
      <Card padding="md">
        <p className="text-sm text-ink-muted">Belum ada kelas terdaftar untuk mengatur izin AI siswa.</p>
      </Card>
    );
  }

  const needSchoolOrParent = requiresParentOrSchoolConsent(selectedClass.educationLevel);
  const eduLabel = EDUCATION_LEVEL_LABELS[selectedClass.educationLevel || 'mahasiswa'];

  const handleSave = () => {
    setErrorMsg(null);
    try {
      const saved = saveClassAiConsent(selectedClass, draft, teacherName);
      setDraft(saved);
      showToast(saved.enabled ? `Fitur AI siswa diaktifkan untuk ${selectedClass.code}.` : 'Pengaturan izin disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan izin.');
    }
  };

  return (
    <div className="space-y-4">
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink">Persetujuan Fitur AI untuk Siswa per Kelas</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Secara bawaan fitur AI siswa berstatus AKTIF agar AI Speaking Coach, Tutor Xiao Bao, dan Foto Kata langsung siap dipakai. Anda tetap dapat menonaktifkannya kapan saja per kelas.
            </p>
          </div>
          <Badge tone={draft.enabled ? 'success' : 'neutral'}>
            {draft.enabled ? 'Aktif untuk kelas' : 'Dinonaktifkan'}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          {classes.map((cls) => {
            const cConsent = getClassAiConsent(cls.id);
            const active = cls.id === selectedClass.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClassId(cls.id)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                  active ? 'bg-primary-soft border-primary-border text-ink' : 'bg-canvas border-line text-ink-muted hover:border-line-strong'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span>{cls.code}</span>
                  <span className={`w-2 h-2 rounded-full ${cConsent.enabled ? 'bg-success' : 'bg-ink-subtle'}`} />
                </div>
                <p className="text-xs text-ink-muted truncate max-w-[160px]">{cls.name}</p>
              </button>
            );
          })}
        </div>

        <div className="p-3.5 rounded-xl bg-canvas border border-line flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-ink">{selectedClass.code} — {selectedClass.name}</p>
            <p className="text-xs text-ink-muted">Jenjang: {eduLabel} · {selectedClass.studentIds.length} siswa</p>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-ink min-h-[44px]">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
              className="w-4 h-4 accent-primary"
            />
            <span>Fitur AI untuk siswa</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-surface border border-line space-y-1">
            <p className="font-semibold text-ink">AI Speaking Coach</p>
            <p className="text-ink-muted leading-relaxed">
              Latihan pelafalan dan nada dengan perkiraan rentang skor (bukan penilaian resmi).
            </p>
          </div>
          <div className="p-3 rounded-xl bg-surface border border-line space-y-1">
            <p className="font-semibold text-ink">Tutor Xiao Bao</p>
            <p className="text-ink-muted leading-relaxed">
              Tanya jawab Socratic terpandu berbasis materi kelas yang disetujui pengajar.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-surface border border-line space-y-1">
            <p className="font-semibold text-ink">Foto Kata</p>
            <p className="text-ink-muted leading-relaxed">
              Mengenali benda sehari-hari di foto menjadi kosakata Hanzi &amp; pinyin (foto tidak disimpan).
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-2.5">
          <p className="text-xs font-semibold text-ink">Daftar Periksa Wajib Sebelum Mengaktifkan</p>
          {needSchoolOrParent && (
            <label className="flex items-start gap-2.5 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={draft.teacherChecklist.parentOrSchoolInformed}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    teacherChecklist: { ...d.teacherChecklist, parentOrSchoolInformed: e.target.checked },
                  }))
                }
                className="w-4 h-4 mt-0.5 accent-primary shrink-0"
              />
              <span>Sekolah dan/atau orang tua siswa ({eduLabel}) telah mendapat pemberitahuan mengenai penggunaan AI pembelajaran.</span>
            </label>
          )}
          <label className="flex items-start gap-2.5 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={draft.teacherChecklist.privacyReviewed}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  teacherChecklist: { ...d.teacherChecklist, privacyReviewed: e.target.checked },
                }))
              }
              className="w-4 h-4 mt-0.5 accent-primary shrink-0"
            />
            <span>Saya telah meninjau bahwa identitas siswa dikirim memakai ID samaran dan rekaman audio opsional terhapus otomatis dalam 30 hari.</span>
          </label>
          <label className="flex items-start gap-2.5 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={draft.teacherChecklist.humanOversightAgreed}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  teacherChecklist: { ...d.teacherChecklist, humanOversightAgreed: e.target.checked },
                }))
              }
              className="w-4 h-4 mt-0.5 accent-primary shrink-0"
            />
            <span>Saya memahami skor AI bersifat perkiraan latihan dan penilaian resmi tetap berada di tangan pengajar.</span>
          </label>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-danger-soft border border-danger-border text-danger text-xs font-medium">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
          {draft.enabled ? (
            <Button variant="ghost" size="sm" icon="block" onClick={() => setConfirmRevoke(true)}>
              Cabut Izin Kelas
            </Button>
          ) : (
            <span className="text-xs text-ink-subtle">Versi pemberitahuan: {draft.noticeVersion}</span>
          )}
          <Button icon="verified_user" onClick={handleSave}>
            Simpan Pengaturan Izin
          </Button>
        </div>
      </Card>

      <ConfirmModal
        isOpen={confirmRevoke}
        title="Cabut Izin AI Kelas"
        message={`Fitur AI siswa untuk kelas ${selectedClass.code} akan langsung dinonaktifkan bagi seluruh siswa. Lanjutkan?`}
        confirmLabel="Cabut Izin"
        onCancel={() => setConfirmRevoke(false)}
        onConfirm={() => {
          const revoked = revokeClassAiConsent(selectedClass, teacherName);
          setDraft(revoked);
          setConfirmRevoke(false);
          showToast(`Izin AI kelas ${selectedClass.code} dicabut.`);
        }}
      />
    </div>
  );
};
